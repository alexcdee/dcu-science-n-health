export const OPEN_STATUSES = ["requested", "reserved", "agreed", "paid", "transferred"] as const;
export const HOLDING_STATUSES = ["reserved", "agreed", "paid", "transferred"] as const;
export type DealStatus =
  | (typeof OPEN_STATUSES)[number]
  | "completed"
  | "cancelled"
  | "expired";
export type Role = "buyer" | "seller";
export type Action = "accept" | "agree" | "paid" | "received" | "got" | "cancel";

type Rule = { from: readonly DealStatus[]; roles: readonly Role[]; to: DealStatus };

/** The only legal moves. `agree` reaches `agreed` only once both sides have agreed. */
export const RULES: Record<Action, Rule> = {
  accept: { from: ["requested"], roles: ["seller"], to: "reserved" },
  agree: { from: ["reserved"], roles: ["buyer", "seller"], to: "agreed" },
  paid: { from: ["agreed"], roles: ["buyer"], to: "paid" },
  received: { from: ["paid"], roles: ["seller"], to: "transferred" },
  got: { from: ["transferred"], roles: ["buyer"], to: "completed" },
  cancel: { from: OPEN_STATUSES, roles: ["buyer", "seller"], to: "cancelled" },
};

/** How long a deal may sit in a status before it expires. */
export const EXPIRY_HOURS: Partial<Record<DealStatus, number>> = {
  requested: 7 * 24,
  reserved: 48,
  agreed: 7 * 24,
  paid: 7 * 24,
  transferred: 7 * 24,
};

export const canAct = (status: DealStatus, role: Role, action: Action): boolean =>
  RULES[action].from.includes(status) && RULES[action].roles.includes(role);

export const nextStatus = (action: Action, otherAgreed: boolean, status: DealStatus): DealStatus =>
  action === "agree" && !otherAgreed ? status : RULES[action].to;

export const actionsFor = (status: DealStatus, role: Role, youAgreed: boolean): Action[] =>
  (Object.keys(RULES) as Action[]).filter(
    (action) => canAct(status, role, action) && !(action === "agree" && youAgreed),
  );

export const STATUS_LABEL: Record<DealStatus, string> = {
  requested: "Requested",
  reserved: "Reserved",
  agreed: "Agreed",
  paid: "Paid",
  transferred: "Ticket sent",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
};
