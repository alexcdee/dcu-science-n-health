# Ticket board v2

Resale of tickets between students, with sign-in, private deals, live chat and committee
checks. A separate Next.js app, served under `/tickets`; the society website in the parent
folder is unaffected.

**The site never handles money.** People pay each other off-site (Revolut and so on) and only
press buttons to record what they say happened. Vercel Hobby is non-commercial, so keep it so.

Setting up the accounts (Neon, Gmail, Ably, Google Sheets, Auth.js): see [SETUP-GUIDE.md](SETUP-GUIDE.md).

## How a sale works

1. Anyone signs in with an emailed link (any address, no password) and lists a ticket: event,
   date, the name and email it was bought under, and their price (sellers can change it while the listing is live). A row is added to the
   committee's Google Sheet straight away, as `Unverified`.
2. The committee gets one email with **Accept** and **Reject** links (or uses `/tickets/committee`).
   Only verified listings are shown. `REQUIRE_VERIFICATION=false` shows them at once.
3. A signed-in buyer requests the ticket. That opens a private deal with chat.
4. The seller accepts: reserved for 48 hours. Both press **Agree to sale**; the committee is
   emailed both names and emails.
5. Buyer **I've paid** → seller **I received payment and sent the ticket** → buyer **Got the
   ticket** → `completed`. Either side can cancel before that. The same Sheet row is updated at
   every step (matched on `ticket_id`).

Deal states: `requested → reserved → agreed → paid → transferred → completed`, plus `cancelled`
and `expired`. The rules are one table in `src/lib/deal-machine.ts`; every move is a single
conditional `UPDATE` (`src/lib/deals-repo.ts`), and unique indexes in `db/schema.sql` stop a
ticket being reserved twice or listed twice.

## Run it locally

```bash
npm install
npm run db:local          # terminal 1: in-memory Postgres, resets when stopped
```

```bash
# terminal 2
export DATABASE_URL=postgres://postgres@127.0.0.1:54329/postgres
npm run db:migrate
AUTH_SECRET=any-long-random-string AUTH_URL=http://localhost:3000 \
  COMMITTEE_NOTIFY_EMAILS=me@example.com npm run dev
```

Open http://localhost:3000/tickets. Real sign-in needs the Gmail variables. To skip email while developing,
make a session directly and paste the printed cookie into your browser's dev tools
(Application → Cookies → localhost):

```bash
node scripts/dev-login.mjs me@example.com "My Name"
```

Use a different private window and email for the other side of a deal. Emails to the committee,
the Sheet and Ably are skipped quietly when not configured (Sheet writes wait in the queue).

## Checks

```bash
npm test              # unit, database and route tests, 80% coverage gate
npm run typecheck
npm run lint
npm run build
```

Tests run against an in-process Postgres (PGlite), including the race where two buyers are
accepted for one ticket at the same moment.

## Behaviour worth knowing

- **Expiry:** requests 7 days, reservations 48 hours, agreed/paid/transferred 7 days since the
  last step. Hobby cron runs once a day, so every page that lists deals also expires overdue ones.
- **Sheet:** the database is the truth. A failed Sheet write is retried 3 times, then queued in
  `sheet_sync_queue` and retried by the daily cron. Two writes racing could land out of order for
  a moment; the next change or cron run fixes the row. Looking up a row and appending are not
  atomic, so two first writes for one ticket at the exact same moment could append twice.
- **Chat:** plain text, 1000 characters, 20 messages a minute. With `ABLY_API_KEY` set, clients
  get a one-hour token that can only *subscribe* to their own deal's channel, and the server
  publishes after saving. Without it, the page polls every 5 seconds. Message text is never in
  an email or a log. Committee sees text only after a message is reported.
- **Retention:** 30 days after the event the daily cron blanks the personal columns in the
  Sheet, then deletes the ticket (deals, messages and audit log cascade) and any orphaned account.
  A ticket whose Sheet row could not be blanked is kept until the next run.
- **Committee email links** open a confirm page; the decision needs a button press, so link
  scanners cannot decide by accident. A visitor without a committee session picks their name
  from `COMMITTEE_NOTIFY_EMAILS`, which is self-declared.
- **v1 board removed:** the old posts, interest and contact-reveal pages and APIs are gone. Its
  tables are left alone; the cron deletes any remaining expired posts.
- Magic links are single-use. A mail scanner that opens the link first can use it up; ask for a new one.

Pages: `/tickets`, `/sell`, `/my`, `/deal/[id]`, `/committee`, `/admin`, `/privacy`.
