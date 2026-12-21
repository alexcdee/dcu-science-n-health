import Link from "next/link";
import { redirect } from "next/navigation";
import { EditPrice } from "@/components/EditPrice";
import { getDb } from "@/lib/db";
import { STATUS_LABEL } from "@/lib/deal-machine";
import { listDealsFor } from "@/lib/deals-repo";
import { expireOverdue } from "@/lib/expiry";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { currentUser } from "@/lib/session";
import { requireVerification } from "@/lib/settings";
import { listMine } from "@/lib/tickets-repo";

export const dynamic = "force-dynamic";

const badge = "rounded-full bg-blue-pale px-3 py-1 text-xs font-bold text-navy";

export default async function MyPage({ searchParams }: { searchParams: Promise<{ listed?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/signin?next=/my");
  const db = getDb();
  await expireOverdue(db);
  const [listings, deals, { listed }] = await Promise.all([
    listMine(db, user.id),
    listDealsFor(db, user.id),
    searchParams,
  ]);

  return (
    <div className="grid gap-8">
      {listed && (
        <p className="card" role="status">
          Listed. {requireVerification() ? "It will appear for buyers once the committee has verified it." : "It is live now."}
        </p>
      )}
      <section className="grid gap-3">
        <h1 className="text-3xl">My listings</h1>
        {listings.length === 0 && <p className="text-ink-soft">You have not listed anything.</p>}
        {listings.map((listing) => (
          <div key={listing.id} className="card flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{listing.event}</strong> · {formatDate(listing.eventDate)}
              {listing.listingState !== "active" && ` · ${formatMoney(listing.askingCents)}`}
            </span>
            {listing.listingState === "active" && <EditPrice ticketId={listing.id} currentCents={listing.askingCents} />}
            <span className="flex gap-2">
              <span className={badge}>
                {listing.listingState === "active" ? listing.verification : listing.listingState}
              </span>
              {listing.reserved && <span className={badge}>reserved</span>}
            </span>
          </div>
        ))}
        <Link href="/sell" className="btn btn-outline w-fit">
          List another ticket
        </Link>
      </section>
      <section className="grid gap-3">
        <h2 className="text-2xl">My deals</h2>
        {deals.length === 0 && <p className="text-ink-soft">No deals yet.</p>}
        {deals.map((deal) => (
          <Link key={deal.id} href={`/deal/${deal.id}`} className="card flex flex-wrap items-center justify-between gap-2 no-underline">
            <span>
              <strong>{deal.event}</strong> · you are the {deal.role}
              {deal.otherName ? ` · with ${deal.otherName}` : ""}
            </span>
            <span className="flex items-center gap-2 text-sm">
              {deal.actions.length > 0 && <span className="font-bold text-blue">Your move</span>}
              <span className={badge}>{STATUS_LABEL[deal.status]}</span>
              <span className="text-ink-soft">{formatDateTime(deal.updatedAt)}</span>
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}
