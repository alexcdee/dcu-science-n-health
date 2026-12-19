import { notFound, redirect } from "next/navigation";
import { Chat, DealActions } from "@/components/DealRoom";
import { ReadOnlyChat } from "@/components/ReadOnlyChat";
import { WarningBanner } from "@/components/WarningBanner";
import { listMessages } from "@/lib/chat-repo";
import { getDb } from "@/lib/db";
import { actionsFor, OPEN_STATUSES, STATUS_LABEL } from "@/lib/deal-machine";
import { loadDeal, roleOf } from "@/lib/deals-repo";
import { expireOverdue } from "@/lib/expiry";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { requireUuid } from "@/lib/http";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const HINT: Record<string, string> = {
  requested: "Waiting for the seller to accept. Chat in the meantime.",
  reserved: "The ticket is reserved for this buyer. Both of you must press Agree to sale.",
  agreed: "Agreed, and the committee has been told. Pay the seller directly (for example by Revolut), then press I've paid. This site never handles the money.",
  paid: "The buyer says they have paid. The seller presses the button once the money has arrived and the ticket has been sent.",
  transferred: "The seller says the ticket has been sent. Check it, then press Got the ticket.",
  completed: "Done. Enjoy the event.",
  cancelled: "This deal was cancelled. The ticket is available again.",
  expired: "This deal ran out of time. The ticket is available again.",
};

export default async function DealPage({ params }: { params: Promise<{ id: string }> }) {
  const id = requireUuid((await params).id);
  const user = await currentUser();
  if (!user) redirect(`/signin?next=/deal/${id}`);

  const db = getDb();
  await expireOverdue(db);
  const deal = await loadDeal(db, id);
  if (!deal) notFound();
  const role = roleOf(deal, user.id);
  // Committee may look, read-only. Anyone else gets the same page as a missing deal.
  if (!role && !user.committee) notFound();

  const open = (OPEN_STATUSES as readonly string[]).includes(deal.status);
  const other = role === "seller" ? deal.buyerName : deal.sellerName;
  const youAgreed = role === "seller" ? deal.sellerAgreed : deal.buyerAgreed;
  const messages = role || deal.reported ? await listMessages(db, deal) : [];

  return (
    <div className="grid gap-5">
      <WarningBanner />
      <div className="card grid gap-2">
        <h1 className="text-2xl">{deal.event}</h1>
        <p className="text-ink-soft">
          {formatDate(deal.eventDate)} · {formatMoney(deal.askingCents)} (face value{" "}
          {formatMoney(deal.faceValueCents)})
        </p>
        <p>
          <strong>Status: {STATUS_LABEL[deal.status]}</strong>
          {deal.status === "reserved" && ` · reserved until ${formatDateTime(deal.expiresAt)}`}
        </p>
        <p>{HINT[deal.status]}</p>
        {role ? (
          <p className="text-sm text-ink-soft">
            You are the {role}. The {role === "seller" ? "buyer" : "seller"} is {other ?? "not named yet"}.
            {deal.status === "reserved" && ` ${deal.sellerAgreed ? "Seller has agreed." : ""} ${deal.buyerAgreed ? "Buyer has agreed." : ""}`}
          </p>
        ) : (
          <p className="text-sm">
            Seller: {deal.sellerName} ({deal.sellerEmail}) · Buyer: {deal.buyerName} ({deal.buyerEmail})
            {deal.reported ? " · REPORTED" : ""}
          </p>
        )}
      </div>
      {role && <DealActions dealId={deal.id} actions={actionsFor(deal.status, role, youAgreed)} />}
      {role ? (
        <Chat dealId={deal.id} role={role} initial={messages} open={open} />
      ) : deal.reported ? (
        <ReadOnlyChat messages={messages} />
      ) : (
        <p className="text-ink-soft">The chat is private unless a message has been reported.</p>
      )}
    </div>
  );
}
