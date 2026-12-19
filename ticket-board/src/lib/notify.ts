import { NOTIFY_GAP_MINUTES, ONLINE_WINDOW_SECONDS } from "./config";
import type { Db } from "./db";
import { createDecisionToken } from "./decision-token";
import { loadDeal } from "./deals-repo";
import { sendEmailQuietly } from "./email";
import { agreementRecipients, committeeNotifyEmails, pageUrl } from "./settings";
import { getTicketForDecision } from "./tickets-repo";

const euros = (cents: number) => `€${(cents / 100).toFixed(2)}`;

/** One email per listing, to the whole committee list, with one-click Accept and Reject links. */
export async function notifyNewListing(db: Db, ticketId: string): Promise<void> {
  const to = committeeNotifyEmails();
  const ticket = await getTicketForDecision(db, ticketId);
  if (!ticket) return;
  if (to.length === 0) return void console.error("COMMITTEE_NOTIFY_EMAILS is not set; no listing alert sent");

  const link = (decision: "verified" | "rejected") =>
    pageUrl(`/decide/${createDecisionToken(ticketId, decision)}`);
  await sendEmailQuietly({
    to,
    subject: `New ticket listing: ${ticket.event}`,
    text: [
      "A ticket has been listed and needs checking against the master ticket list.",
      "",
      `Event: ${ticket.event} (${ticket.eventDate})`,
      `Seller email: ${ticket.sellerEmail}`,
      `Original holder name: ${ticket.holderName}`,
      `Face value: ${euros(ticket.faceValueCents)}   Asking price: ${euros(ticket.askingCents)}`,
      "",
      `Accept (verify): ${link("verified")}`,
      `Reject: ${link("rejected")}`,
      "",
      "The first decision wins. Links work for 7 days and need no login.",
    ].join("\n"),
  });
}

/** Sent once, when both sides have agreed. No ticket file, QR code or barcode. */
export async function notifyAgreement(db: Db, dealId: string): Promise<void> {
  const deal = await loadDeal(db, dealId);
  const to = agreementRecipients();
  if (!deal) return;
  if (to.length === 0) return void console.error("COMMITTEE_EMAIL is not set; no agreement email sent");
  await sendEmailQuietly({
    to,
    subject: `Ticket sale agreed: ${deal.event}`,
    text: [
      "A buyer and a seller have agreed a sale.",
      "",
      `Event: ${deal.event} (${deal.eventDate})`,
      `Price agreed: ${euros(deal.askingCents)} (face value ${euros(deal.faceValueCents)})`,
      `Seller: ${deal.sellerName ?? "(no name)"} <${deal.sellerEmail}>`,
      `Buyer: ${deal.buyerName ?? "(no name)"} <${deal.buyerEmail}>`,
      "",
      `Deal: ${pageUrl(`/deal/${deal.id}`)}`,
    ].join("\n"),
  });
}

/**
 * Emails the other person about a new message, at most once per NOTIFY_GAP_MINUTES per deal
 * and only if they have not looked at the deal recently. The UPDATE claims the slot first,
 * so two messages at once send one email. The message text is never in the email.
 */
export async function notifyNewMessage(db: Db, dealId: string, senderRole: "buyer" | "seller"): Promise<void> {
  const recipient = senderRole === "buyer" ? "seller" : "buyer";
  const { rows } = await db.query<{ id: string }>(
    `UPDATE deals SET ${recipient}_notified_at = now()
     WHERE id = $1 AND status IN ('requested', 'reserved', 'agreed', 'paid', 'transferred')
       AND (${recipient}_notified_at IS NULL OR ${recipient}_notified_at < now() - make_interval(mins => $2::int))
       AND (${recipient}_seen_at IS NULL OR ${recipient}_seen_at < now() - make_interval(secs => $3::int))
     RETURNING id`,
    [dealId, NOTIFY_GAP_MINUTES, ONLINE_WINDOW_SECONDS],
  );
  if (!rows[0]) return;
  const deal = await loadDeal(db, dealId);
  if (!deal) return;
  await sendEmailQuietly({
    to: [recipient === "seller" ? deal.sellerEmail : deal.buyerEmail],
    subject: `New message about ${deal.event}`,
    text: `You have a new message about ${deal.event}.\n\nRead and reply: ${pageUrl(`/deal/${deal.id}`)}`,
  });
}
