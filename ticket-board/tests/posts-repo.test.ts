import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as repo from "@/lib/posts-repo";
import { createTestDb } from "./helpers/db";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(async () => {
  await db.query("DELETE FROM posts");
});
afterAll(async () => {
  await db.close();
});

const create = (type: "buy" | "sell", tokenHash: string) =>
  repo.createPost(db, { type, contact: `${tokenHash}@example.com`, tokenHash });

const expire = (id: string) =>
  db.query("UPDATE posts SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);

describe("posts repository", () => {
  it("creates a post that expires after 3 days", async () => {
    const post = await create("sell", "a");
    const [listed] = await repo.listPosts(db);
    const days = (Date.parse(listed.expiresAt) - Date.parse(listed.createdAt)) / 86_400_000;
    expect(listed.id).toBe(post.id);
    expect(days).toBeCloseTo(3, 3);
  });

  it("never returns contact details in the list", async () => {
    await create("sell", "secret");
    expect(JSON.stringify(await repo.listPosts(db))).not.toContain("example.com");
  });

  it("hides expired posts everywhere", async () => {
    const { id } = await create("sell", "a");
    await expire(id);
    expect(await repo.listPosts(db)).toEqual([]);
    expect(await repo.revealContact(db, id)).toBeNull();
    expect(await repo.addInterest(db, id, "b@example.com")).toBe(false);
    expect(await repo.findByTokenHash(db, "a")).toBeNull();
  });

  it("counts interest once per contact", async () => {
    const { id } = await create("sell", "a");
    expect(await repo.addInterest(db, id, "b@example.com")).toBe(true);
    expect(await repo.addInterest(db, id, "b@example.com")).toBe(true);
    expect((await repo.listPosts(db))[0].interestCount).toBe(1);
  });

  it("refuses interest on a buying post", async () => {
    const { id } = await create("buy", "a");
    expect(await repo.addInterest(db, id, "b@example.com")).toBe(false);
  });

  it("reveals one contact", async () => {
    const { id } = await create("buy", "a");
    expect(await repo.revealContact(db, id)).toBe("a@example.com");
  });

  it("shows the owner their interested buyers", async () => {
    const { id } = await create("sell", "hash");
    await repo.addInterest(db, id, "b@example.com");
    const owned = await repo.findByTokenHash(db, "hash");
    expect(owned?.interests.map((i) => i.contact)).toEqual(["b@example.com"]);
  });

  it("deletes by token and cascades to interests", async () => {
    const { id } = await create("sell", "hash");
    await repo.addInterest(db, id, "b@example.com");
    expect(await repo.deleteByTokenHash(db, "wrong")).toBe(false);
    expect(await repo.deleteByTokenHash(db, "hash")).toBe(true);
    expect((await db.query("SELECT * FROM interests")).rows).toEqual([]);
  });

  it("lets admin list everything and delete a post or one interest", async () => {
    const { id } = await create("sell", "a");
    await repo.addInterest(db, id, "b@example.com");
    const [post] = await repo.listForAdmin(db);
    expect(post.contact).toBe("a@example.com");
    expect(await repo.deleteInterest(db, post.interests[0].id)).toBe(true);
    expect(await repo.deletePost(db, id)).toBe(true);
    expect(await repo.deletePost(db, id)).toBe(false);
  });

  it("deletes only expired posts", async () => {
    const old = await create("sell", "old");
    await create("sell", "new");
    await expire(old.id);
    expect(await repo.deleteExpired(db)).toBe(1);
    expect(await repo.listPosts(db)).toHaveLength(1);
  });
});
