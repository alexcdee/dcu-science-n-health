import { cookies } from "next/headers";
import { AdminAction, AdminLogin, AdminLogout } from "@/components/Admin";
import { isAdminConfigured, isValidSession, SESSION_COOKIE } from "@/lib/admin-session";
import { getDb } from "@/lib/db";
import { listAllDeals } from "@/lib/committee-repo";
import { STATUS_LABEL } from "@/lib/deal-machine";
import { expireOverdue } from "@/lib/expiry";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!isAdminConfigured()) {
    return (
      <p className="card mx-auto max-w-md">
        Admin is switched off. Set <code>ADMIN_PASSWORD</code> (12 characters or more) and{" "}
        <code>SESSION_SECRET</code> (16 or more).
      </p>
    );
  }

  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!isValidSession(session)) return <AdminLogin />;

  const db = getDb();
  await expireOverdue(db);
  const [deals, { rows: tickets }] = await Promise.all([
    listAllDeals(db),
    db.query<{ id: string; event: string; email: string; verification: string; listing_state: string }>(
      `SELECT t.id, t.event, u.email, t.verification, t.listing_state
       FROM tickets t JOIN users u ON u.id = t.seller_id ORDER BY t.created_at DESC LIMIT 500`,
    ),
  ]);
  const open = ["requested", "reserved", "agreed", "paid", "transferred"];

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Listings ({tickets.length})</h1>
        <AdminLogout />
      </div>
      {tickets.map((ticket) => (
        <div key={ticket.id} className="card flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>{ticket.event}</strong> · {ticket.email} · {ticket.verification}, {ticket.listing_state}
          </span>
          {ticket.listing_state === "active" && <AdminAction kind="removeListing" id={ticket.id} />}
        </div>
      ))}
      <h2 className="text-2xl">Deals ({deals.length})</h2>
      {deals.map((deal) => (
        <div key={deal.id} className="card flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>{deal.event}</strong> · {STATUS_LABEL[deal.status]} · {deal.sellerEmail} to{" "}
            {deal.buyerEmail} · {formatDateTime(deal.updatedAt)}
          </span>
          {open.includes(deal.status) && <AdminAction kind="cancelDeal" id={deal.id} />}
        </div>
      ))}
    </div>
  );
}
