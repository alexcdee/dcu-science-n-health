import { describe, expect, it } from "vitest";
import {
  actionsFor,
  canAct,
  nextStatus,
  RULES,
  type Action,
  type DealStatus,
  type Role,
} from "@/lib/deal-machine";

const STATUSES: DealStatus[] = [
  "requested", "reserved", "agreed", "paid", "transferred", "completed", "cancelled", "expired",
];
const ROLES: Role[] = ["buyer", "seller"];

describe("deal machine", () => {
  it("allows exactly the documented moves and no others", () => {
    const allowed: string[] = [];
    for (const action of Object.keys(RULES) as Action[])
      for (const status of STATUSES)
        for (const role of ROLES) if (canAct(status, role, action)) allowed.push(`${action}:${status}:${role}`);
    expect(allowed.sort()).toEqual(
      [
        "accept:requested:seller",
        "agree:reserved:buyer",
        "agree:reserved:seller",
        "paid:agreed:buyer",
        "received:paid:seller",
        "got:transferred:buyer",
        ...["requested", "reserved", "agreed", "paid", "transferred"].flatMap((status) => [
          `cancel:${status}:buyer`,
          `cancel:${status}:seller`,
        ]),
      ].sort(),
    );
  });

  it("never lets anyone act on a finished deal", () => {
    for (const status of ["completed", "cancelled", "expired"] as const)
      expect(ROLES.flatMap((role) => actionsFor(status, role, false))).toEqual([]);
  });

  it("only moves to agreed once both sides have agreed", () => {
    expect(nextStatus("agree", false, "reserved")).toBe("reserved");
    expect(nextStatus("agree", true, "reserved")).toBe("agreed");
  });

  it("hides Agree from someone who already agreed", () => {
    expect(actionsFor("reserved", "buyer", true)).toEqual(["cancel"]);
    expect(actionsFor("reserved", "buyer", false)).toEqual(["agree", "cancel"]);
  });
});
