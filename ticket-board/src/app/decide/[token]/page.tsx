import type { Metadata } from "next";
import { DecideForm } from "@/components/DecideForm";
import { getDb } from "@/lib/db";
import { readDecisionToken } from "@/lib/decision-token";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { currentUser } from "@/lib/session";
import { committeeNotifyEmails } from "@/lib/settings";
import { getTicketForDecision } from "@/lib/tickets-repo";

export const dynamic = "force-dynamic";
// The token is in the URL: keep it out of referrers and search results.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

// This page only shows a button. Deciding needs a click, so email scanners that open links
// in advance cannot verify or reject a listing by accident.
export default async function DecidePage({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const decision = readDecisionToken(token);
  const ticket = decision ? await getTicketForDecision(getDb(), decision.ticketId) : null;
  if (!decision || !ticket) {
    return <p className="card max-w-md">This link is invalid or has expired.</p>;
  }
  const user = await currentUser().catch(() => null);
  const handled = ticket.verification !== "unverified";

  return (
    <div className="card grid max-w-xl gap-3">
      <h1 className="text-2xl">{decision.decision === "verified" ? "Accept" : "Reject"} listing</h1>
      <p>
        <strong>{ticket.event}</strong> · {formatDate(ticket.eventDate)}
      </p>
      <p className="text-sm">
        Seller {ticket.sellerEmail} · original holder {ticket.holderName} · asking{" "}
        {formatMoney(ticket.askingCents)} (face {formatMoney(ticket.faceValueCents)})
      </p>
      {handled ? (
        <p>
          Already handled by {ticket.decidedBy?.replace(/^committee:/, "") ?? "someone"}
          {ticket.decidedAt ? ` at ${formatDateTime(ticket.decidedAt)}` : ""}.
        </p>
      ) : (
        <DecideForm
          token={token}
          decision={decision.decision}
          members={committeeNotifyEmails()}
          signedInAs={user?.committee ? user.email : null}
        />
      )}
    </div>
  );
}
