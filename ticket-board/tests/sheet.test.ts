import { generateKeyPairSync } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, requestTicket } from "@/lib/deals-repo";
import { decideListing } from "@/lib/tickets-repo";
import { runRetention } from "@/lib/retention";
import { buildRow, drainSheetQueue, SHEET_COLUMNS, syncTicket } from "@/lib/sheet";
import { createTestDb } from "./helpers/db";
import { addTicket, addUser, asDb } from "./helpers/seed";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

/** A tiny fake of the Google endpoints: one tab, rows keyed by column A. */
function fakeGoogle() {
  const rows: string[][] = [SHEET_COLUMNS.slice() as unknown as string[]];
  const state = { failing: false, calls: 0 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      state.calls += 1;
      if (url.includes("oauth2.googleapis.com")) {
        return Response.json({ access_token: "token", expires_in: 3600 });
      }
      if (state.failing) return new Response("{}", { status: 503 });
      const method = init?.method ?? "GET";
      if (method === "GET") return Response.json({ values: rows.map((row) => [row[0]]) });
      const values = (JSON.parse(String(init?.body)) as { values: string[][] }).values[0];
      if (method === "POST") rows.push(values);
      else rows[Number(/!A(\d+):/.exec(url)![1]) - 1] = values;
      return Response.json({});
    }),
  );
  return { rows, state };
}

let pg: PGlite;
beforeAll(async () => {
  pg = await createTestDb();
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec("TRUNCATE users CASCADE");
  vi.stubGlobal("setTimeout", (callback: () => void) => (callback(), 0));
  vi.stubEnv("GOOGLE_SHEET_ID", "sheet-id");
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "bot@project.iam.gserviceaccount.com");
  vi.stubEnv("GOOGLE_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const db = () => asDb(pg);

describe("Google Sheet mirror", () => {
  it("keeps ONE row per ticket and updates it through every stage", async () => {
    const { rows } = fakeGoogle();
    const seller = await addUser(pg, "seller@example.com");
    const buyer = await addUser(pg, "buyer@example.com", "Bea Buyer");
    const ticket = await addTicket(pg, seller, {}, false);

    expect(await syncTicket(db(), ticket)).toBe(true);
    expect(rows).toHaveLength(2);
    expect(rows[1].slice(0, 9)).toEqual([ticket, "Science Ball", expect.any(String), "seller@example.com", "Holder Name", expect.stringContaining("@example.com"), "25.00", "Unverified", "None"]);

    await decideListing(db(), ticket, "verified", "committee:chair@dcu.ie");
    await syncTicket(db(), ticket);
    expect(rows[1].slice(13)).toEqual(["chair@dcu.ie", expect.any(String)]);
    const deal = (await requestTicket(db(), { ticketId: ticket, buyerId: buyer, requireVerification: true })).id;
    const seen: string[] = [];
    for (const [action, who] of [["accept", seller], ["agree", seller], ["agree", buyer], ["paid", buyer], ["received", seller], ["got", buyer]] as const) {
      await act(db(), deal, who, action);
      await syncTicket(db(), ticket);
      seen.push(rows[1][8]);
    }
    expect(seen).toEqual(["Reserved", "Reserved", "Agreed", "Paid", "Transferred", "Completed"]);
    expect(rows).toHaveLength(2);
    expect(rows[1][7]).toBe("Verified");
    expect(rows[1][13]).toBe("chair@dcu.ie");
    expect(rows[1].slice(9, 11)).toEqual(["Bea Buyer", "buyer@example.com"]);
    expect(rows[1][11]).not.toBe("");
  });

  it("shows no new owner after a cancellation", async () => {
    const { rows } = fakeGoogle();
    const seller = await addUser(pg, "seller@example.com");
    const buyer = await addUser(pg, "buyer@example.com");
    const ticket = await addTicket(pg, seller);
    const deal = (await requestTicket(db(), { ticketId: ticket, buyerId: buyer, requireVerification: true })).id;
    await act(db(), deal, seller, "accept");
    await act(db(), deal, buyer, "cancel");
    await syncTicket(db(), ticket);
    expect(rows[1].slice(8, 11)).toEqual(["Cancelled", "", ""]);
  });

  it("queues a failed write and the cron delivers it later", async () => {
    const { rows, state } = fakeGoogle();
    const ticket = await addTicket(pg, await addUser(pg, "seller@example.com"));
    state.failing = true;
    expect(await syncTicket(db(), ticket)).toBe(false);
    const queued = await pg.query<{ attempts: number; last_error: string }>("SELECT attempts, last_error FROM sheet_sync_queue");
    expect(queued.rows).toEqual([{ attempts: 1, last_error: "Google Sheets answered 503" }]);

    state.failing = false;
    expect(await drainSheetQueue(db())).toEqual({ synced: 1, waiting: 0 });
    expect((await pg.query("SELECT 1 FROM sheet_sync_queue")).rows).toHaveLength(0);
    expect(rows).toHaveLength(2);
  });

  it("queues instead of dropping when the Sheet is not configured", async () => {
    vi.stubEnv("GOOGLE_SHEET_ID", "");
    const ticket = await addTicket(pg, await addUser(pg, "seller@example.com"));
    expect(await syncTicket(db(), ticket)).toBe(false);
    expect((await pg.query("SELECT 1 FROM sheet_sync_queue")).rows).toHaveLength(1);
    expect(await drainSheetQueue(db())).toEqual({ synced: 0, waiting: 0 });
  });

  it("blanks personal columns once the retention period has passed, then deletes", async () => {
    const { rows } = fakeGoogle();
    const seller = await addUser(pg, "seller@example.com");
    const ticket = await addTicket(pg, seller, { eventDate: "2099-01-01" });
    await syncTicket(db(), ticket);
    expect(rows[1][3]).toBe("seller@example.com");

    await pg.query("UPDATE tickets SET event_date = current_date - 31 WHERE id = $1", [ticket]);
    const row = await buildRow(db(), ticket);
    expect(row!.slice(3, 6)).toEqual(["", "", ""]);
    expect(await runRetention(db())).toMatchObject({ tickets: 1 });
    expect(rows[1].slice(3, 6)).toEqual(["", "", ""]);
    expect((await pg.query("SELECT 1 FROM tickets")).rows).toHaveLength(0);
  });

  it("keeps a ticket whose Sheet row could not be blanked", async () => {
    const { state } = fakeGoogle();
    const ticket = await addTicket(pg, await addUser(pg, "seller@example.com"));
    await pg.query("UPDATE tickets SET event_date = current_date - 31 WHERE id = $1", [ticket]);
    state.failing = true;
    expect(await runRetention(db())).toMatchObject({ tickets: 0 });
    expect((await pg.query("SELECT 1 FROM tickets")).rows).toHaveLength(1);
  });
});
