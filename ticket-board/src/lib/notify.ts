import { INSTAGRAM_URL, NOTIFY_GAP_MINUTES, ONLINE_WINDOW_SECONDS } from "./config";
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
      `Asking price: ${euros(ticket.askingCents)}`,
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
  // One email each: the two people never see each other's address.
  for (const email of [deal.sellerEmail, deal.buyerEmail]) {
    await sendEmailQuietly({
      to: [email],
      subject: `Ticket sale agreed: ${deal.event}`,
      text: [
        `The sale for ${deal.event} (${deal.eventDate}) is agreed at ${euros(deal.askingCents)}.`,
        "",
        "Never send money before you've checked the other person. The committee never asks for money.",
        "",
        `Deal: ${pageUrl(`/deal/${deal.id}`)}`,
      ].join("\n"),
    });
  }
  if (to.length === 0) return void console.error("COMMITTEE_EMAIL is not set; no agreement email sent");
  await sendEmailQuietly({
    to,
    subject: `Ticket sale agreed: ${deal.event}`,
    text: [
      "A buyer and a seller have agreed a sale.",
      "",
      `Event: ${deal.event} (${deal.eventDate})`,
      `Price agreed: ${euros(deal.askingCents)}`,
      `Seller: ${deal.sellerName ?? "(no name)"} <${deal.sellerEmail}>`,
      `Buyer: ${deal.buyerName ?? "(no name)"} <${deal.buyerEmail}>`,
      "",
      `Deal: ${pageUrl(`/deal/${deal.id}`)}`,
    ].join("\n"),
  });
}

/** A listing was removed or rejected: tell the seller, every buyer who lost a deal, and the committee. */
export async function notifyRemoval(db: Db, ticketId: string, cancelledDealIds: string[]): Promise<void> {
  const ticket = await getTicketForDecision(db, ticketId);
  if (!ticket) return;
  const what = `${ticket.event} (${ticket.eventDate})`;
  const subject = `Ticket listing removed: ${ticket.event}`;
  const help = `Questions, or money already sent? Message the committee: ${INSTAGRAM_URL}`;

  await sendEmailQuietly({
    to: [ticket.sellerEmail],
    subject,
    text: `Your listing for ${what} has been removed by the committee. Any open deal on it is cancelled.\n\n${help}`,
  });

  const lines: string[] = [];
  for (const dealId of cancelledDealIds) {
    const deal = await loadDeal(db, dealId);
    if (!deal) continue;
    const { rows } = await db.query<{ from_status: string }>(
      "SELECT from_status FROM deal_events WHERE deal_id = $1 AND type = 'cancel'",
      [dealId],
    );
    lines.push(`Cancelled deal: ${deal.buyerEmail} (was ${rows[0]?.from_status ?? "open"})`);
    await sendEmailQuietly({
      to: [deal.buyerEmail],
      subject,
      text: `The listing for ${what} has been removed, so your deal is cancelled. Do not send any money for it.\n\n${help}`,
    });
  }

  const to = agreementRecipients();
  if (to.length === 0) return void console.error("COMMITTEE_EMAIL is not set; no removal email sent");
  await sendEmailQuietly({
    to,
    subject,
    text: [`Removed: ${what}`, `Seller: ${ticket.sellerEmail}`, ...(lines.length ? lines : ["No open deals."])].join("\n"),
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
