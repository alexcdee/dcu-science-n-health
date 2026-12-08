import type { Metadata } from "next";
import Link from "next/link";
import { EXPIRY_DAYS, INSTAGRAM_URL } from "@/lib/config";

export const metadata: Metadata = { title: "Privacy · Ticket board" };

export default function PrivacyPage() {
  return (
    <article className="prose-page mx-auto max-w-2xl">
      <h1 className="text-3xl">Privacy</h1>
      <p>The ticket board is run by the DCU Science &amp; Health Society.</p>

      <h2>What is stored</h2>
      <ul>
        <li>Your post: buying or selling, your email or phone number, and the dates.</li>
        <li>If you say you are interested in a ticket: your email or phone number and the date.</li>
        <li>A scrambled (hashed) copy of your private manage link, never the link itself.</li>
        <li>For a few minutes, a scrambled form of your IP address, to limit spam.</li>
      </ul>

      <h2>Why</h2>
      <p>
        So that buyers and sellers can contact each other, because you ticked the box agreeing to
        it, and to keep bots and spam off the board.
      </p>

      <h2>Who can see it</h2>
      <ul>
        <li>A poster&apos;s contact: anyone who presses Show contact and passes the human check.</li>
        <li>An interested buyer&apos;s contact: only that seller and the board admin.</li>
      </ul>
      <p>
        The site uses Vercel (hosting), Neon (database), Upstash (spam limits) and Cloudflare
        Turnstile (human check), which process data on our behalf and may keep their own technical
        logs and short-term backups.
      </p>

      <h2>For how long</h2>
      <p>
        A post and its interested list disappear from the site {EXPIRY_DAYS} days after posting. A
        daily clean-up then deletes them from the database, within about a day.
      </p>

      <h2>Getting it removed</h2>
      <ul>
        <li>Posters: open your private manage link and delete the post.</li>
        <li>
          Anyone else, or if you lost the link: message us on{" "}
          <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer">
            Instagram
          </a>{" "}
          with the contact you used. You can also ask for a copy of what we hold about you.
        </li>
      </ul>
      <p>
        If you are unhappy with how your data is handled, you can complain to Ireland&apos;s Data
        Protection Commission.
      </p>
      <p>
        <Link href="/">Back to the board</Link>
      </p>
    </article>
  );
}
