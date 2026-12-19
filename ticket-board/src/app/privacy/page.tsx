import type { Metadata } from "next";
import Link from "next/link";
import { INSTAGRAM_URL, MAX_ACTIVE_LISTINGS, RETENTION_DAYS } from "@/lib/config";

export const metadata: Metadata = { title: "Privacy · Ticket board" };

export default function PrivacyPage() {
  return (
    <article className="prose-page mx-auto max-w-2xl">
      <h1 className="text-3xl">Privacy</h1>
      <p>The ticket board is run by the DCU Science &amp; Health Society.</p>

      <h2>What is stored</h2>
      <ul>
        <li>Your email address and the name you give us, when you sign in (by emailed link, with no password).</li>
        <li>
          Each ticket you list: the event and date, the price and face value, and the name and email
          the ticket was bought under.
        </li>
        <li>Each deal you take part in, its steps and times, and a log of who pressed which button.</li>
        <li>Your chat messages. Only the other person in the deal can read them.</li>
        <li>For a few minutes, a scrambled form of your IP address and email, to limit spam.</li>
      </ul>
      <p>
        We never take, see or store payment details, and never store ticket files, QR codes or
        barcodes. You pay each other outside this site, and we only record what you tell us
        happened.
      </p>

      <h2>Why</h2>
      <p>
        To let you resell a ticket safely and to let the committee check each listing against its
        own ticket records, so the same ticket is not sold twice. You consent when you list a ticket
        or open a chat.
      </p>

      <h2>Who can see it</h2>
      <ul>
        <li>The public list shows only the event, date and price. No names or emails.</li>
        <li>The other person in your deal sees your name and your messages, not your email.</li>
        <li>
          The committee sees every listing and deal, both people&apos;s names and emails, and the
          deal status. They see chat messages only if someone reports a message in that chat.
        </li>
        <li>
          The committee keeps a Google Sheet with one row per ticket (event, seller email, the
          original holder&apos;s name and email, status, and the buyer once there is one).
        </li>
      </ul>
      <p>
        The site uses Vercel (hosting), Neon (database), Google (Gmail, for sending emails), Ably (delivering live chat
        messages), Google (the committee&apos;s Sheet), Upstash (spam limits) and Cloudflare
        Turnstile (human check). They process data on our behalf and may keep technical logs.
      </p>

      <h2>For how long</h2>
      <p>
        {RETENTION_DAYS} days after the event date we delete the ticket, its deals, all chat
        messages and the audit log from the database, and blank the personal columns in the
        committee&apos;s Sheet. This runs in a daily clean-up, so allow about a day. Accounts with
        nothing left to show are deleted at the same time. Sign-in sessions last 30 days. A deal
        that nobody finishes expires on its own (a reservation after 48 hours).
      </p>

      <h2>Getting it removed</h2>
      <p>
        You can have up to {MAX_ACTIVE_LISTINGS} live listings. To have a listing, a deal or your
        account removed earlier, or to ask for a copy of what we hold about you, message us on{" "}
        <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
          Instagram
        </a>
        . If you are unhappy with how your data is handled, you can complain to Ireland&apos;s Data
        Protection Commission.
      </p>
      <p>
        <Link href="/">Back to the board</Link>
      </p>
    </article>
  );
}
