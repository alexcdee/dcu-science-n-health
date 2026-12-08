# Ticket board

A public board where people post that they are buying or selling a ticket. No user accounts and
no payments. A separate Next.js app, served under `/tickets`; the society website in the parent
folder is unaffected.

## Run it locally

No accounts or keys needed. In one terminal:

```bash
npm install
npm run db:local
```

In a second:

```bash
DATABASE_URL=postgres://postgres@127.0.0.1:54329/postgres npm run dev
```

Open http://localhost:3000/tickets. The local database is in memory and resets when stopped.
To try the admin page, also set `ADMIN_PASSWORD` and `SESSION_SECRET` (see `.env.example`).

## Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

## Deploy (free tiers)

1. **Vercel:** import this GitHub repository as a new project and set **Root Directory** to
   `ticket-board`. The Hobby plan is for non-commercial use only.
2. **Neon:** in the project, Storage → add Neon from the Marketplace. It sets `DATABASE_URL`.
3. **Upstash:** add Upstash Redis from the Marketplace the same way.
4. **Cloudflare Turnstile:** create a widget, add your Vercel domain to its hostnames, and set
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel.
5. Set `ADMIN_PASSWORD`, `SESSION_SECRET` and `CRON_SECRET` in Vercel (see `.env.example`). Use a
   randomly generated admin password: it unlocks every contact.
6. Create the tables once, using the `DATABASE_URL` from Neon:

   ```bash
   DATABASE_URL='paste-the-neon-url' npm run db:migrate
   ```

7. Redeploy, so the public Turnstile key is built in. The board is at
   `https://your-project.vercel.app/tickets`; admin is at `/tickets/admin`.

Then open the project's cron job settings in Vercel, run the job once and check it returns 200.
If it does not, expired contacts stay in the database.

If posting says "Too many requests" on the very first try, Upstash is not configured: the board
refuses writes rather than run without a limit. The board also needs `SESSION_SECRET`, not just the admin page: without it,
posting, interest and Show contact answer "not fully set up". Preview deployments also need the variables and a
Turnstile hostname.

## How it behaves

- Posts expire after 3 days (`EXPIRY_DAYS` in `src/lib/config.ts`). A daily cron deletes them.
- Rate limits are per IP address (`src/lib/ratelimit.ts`). Campus Wi-Fi can share one address,
  so raise them if real users hit them.
- The counter rises once per contact. That also means someone who already knows a contact could
  tell whether it had registered, by submitting it and watching the number.
- Contacts are not verified: someone can type an address that is not theirs.

## Serving it on the main site's domain

Not set up. A rewrite on the main site can forward `/tickets/*` here. If you add one, add that
domain to the Turnstile widget and check that rate limiting still sees each visitor's own IP
rather than the forwarding server's. Use the board's own domain for the admin page.
