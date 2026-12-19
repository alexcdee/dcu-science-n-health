import Link from "next/link";
import { RequestTicket } from "@/components/RequestTicket";
import { WarningBanner } from "@/components/WarningBanner";
import { getDb } from "@/lib/db";
import { expireOverdue } from "@/lib/expiry";
import { formatDate, formatMoney } from "@/lib/format";
import { currentUser } from "@/lib/session";
import { requireVerification } from "@/lib/settings";
import { listPublic } from "@/lib/tickets-repo";

export const dynamic = "force-dynamic";

async function load() {
  try {
    const db = getDb();
    await expireOverdue(db);
    return await listPublic(db, requireVerification());
  } catch (error) {
    console.error("Could not list tickets:", (error as Error).message);
    return null;
  }
}

export default async function TicketsPage() {
  const [tickets, user] = await Promise.all([load(), currentUser().catch(() => null)]);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-3xl sm:text-4xl">Tickets for sale</h1>
        <p className="mt-3 max-w-xl text-ink-soft">
          Students reselling tickets they can no longer use. Every listing is checked by the
          committee. You pay each other directly; this site never handles money.
        </p>
      </div>
      <WarningBanner />
      {!tickets && (
        <p className="error" role="alert">
          The tickets could not be loaded. Refresh the page in a minute.
        </p>
      )}
      {tickets?.length === 0 && <p className="text-ink-soft">No tickets for sale right now.</p>}
      <ul className="grid gap-4 md:grid-cols-2">
        {tickets?.map((ticket) => (
          <li key={ticket.id} className="card grid gap-3">
            <div>
              <h2 className="text-xl">{ticket.event}</h2>
              <p className="text-sm text-ink-soft">{formatDate(ticket.eventDate)}</p>
            </div>
            <p>
              <strong>{formatMoney(ticket.askingCents)}</strong>{" "}
              <span className="text-sm text-ink-soft">(face value {formatMoney(ticket.faceValueCents)})</span>
            </p>
            {ticket.reserved ? (
              <p className="font-bold text-navy">Reserved. Check back if the sale falls through.</p>
            ) : user ? (
              <RequestTicket ticketId={ticket.id} defaultName={user.name ?? ""} />
            ) : (
              <Link href="/signin" className="btn btn-outline">
                Sign in to request
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
