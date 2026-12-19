import Link from "next/link";
import { redirect } from "next/navigation";
import { CommitteeButtons } from "@/components/CommitteeButtons";
import { CommitteeRemove } from "@/components/CommitteeRemove";
import { listActive, listAllDeals, listPending } from "@/lib/committee-repo";
import { getDb } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/deal-machine";
import { expireOverdue } from "@/lib/expiry";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function CommitteePage() {
  const user = await currentUser();
  if (!user) redirect("/signin?next=/committee");
  if (!user.committee) {
    return <p className="card max-w-md">This page is for committee members only.</p>;
  }
  const db = getDb();
  await expireOverdue(db);
  const [pending, active, deals] = await Promise.all([listPending(db), listActive(db), listAllDeals(db)]);

  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h1 className="text-3xl">Listings to check ({pending.length})</h1>
        <p className="text-ink-soft">Check each one against the master ticket list.</p>
        {pending.map((ticket) => (
          <div key={ticket.id} className="card grid gap-2">
            <p>
              <strong>{ticket.event}</strong> · {formatDate(ticket.eventDate)} · asking{" "}
              {formatMoney(ticket.askingCents)} (face {formatMoney(ticket.faceValueCents)})
            </p>
            <p className="text-sm">
              Seller {ticket.sellerEmail} · original holder {ticket.holderName}
            </p>
            <CommitteeButtons ticketId={ticket.id} />
          </div>
        ))}
      </section>

      <section className="grid gap-3">
        <h2 className="text-2xl">Listings on the board ({active.length})</h2>
        <p className="text-ink-soft">Remove an old or mistaken listing. Its open deals are cancelled.</p>
        {active.map((ticket) => (
          <div key={ticket.id} className="card flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              <strong>{ticket.event}</strong> · {formatDate(ticket.eventDate)} · {formatMoney(ticket.askingCents)} ·{" "}
              {ticket.sellerEmail} · {ticket.verification}
            </p>
            <CommitteeRemove ticketId={ticket.id} />
          </div>
        ))}
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl">All deals ({deals.length})</h2>
          <a href="/tickets/api/committee/export" className="btn btn-outline">
            Download CSV
          </a>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b-2 border-navy/20">
                <th className="py-2">Event</th>
                <th>Status</th>
                <th>Seller</th>
                <th>Buyer</th>
                <th>Updated</th>
                <th>Chat</th>
              </tr>
            </thead>
            <tbody>
              {deals.map((deal) => (
                <tr key={deal.id} className="border-b border-navy/10 align-top">
                  <td className="py-2">{deal.event}</td>
                  <td>{STATUS_LABEL[deal.status]}</td>
                  <td>{deal.sellerName} {deal.sellerEmail}</td>
                  <td>{deal.buyerName} {deal.buyerEmail}</td>
                  <td>{formatDateTime(deal.updatedAt)}</td>
                  <td>
                    <Link href={`/deal/${deal.id}`}>{deal.reported ? "Reported: read" : "Details"}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
