# Setup guide for the ticket board

This guide is for someone who has **never used any of these services**. Follow the sections in
order. Each one ends with a check, so you know it worked before you move on.

Everything here is on free plans. Allow about 90 minutes the first time.

> **Golden rules**
> - Some values below are **secrets** (passwords, keys). Anyone who has one can act as your site.
>   Never post them in chat, email, Instagram, a screenshot, or a GitHub file. Never commit
>   them. Paste them only into Vercel's Environment Variables page, and nowhere else.
> - If you ever paste a secret somewhere public by mistake, go back to the service, delete that
>   key, and create a new one.
> - Button names on these websites change now and then. If something is labelled slightly
>   differently, look for the closest match.

## What only you (the owner) can do

I cannot do these for you. Have them ready before you start:

1. **Log in to Vercel** (the project already exists) and have permission to edit its settings.
2. **Access to the society's Gmail account** (you need to turn on 2-Step Verification and create
   an app password in section 2).
3. **Create accounts** with Ably and Google (your own email, your own phone for
   verification codes).
4. **Decide the four committee email addresses** that will receive alerts and be allowed to open
   the committee page.
5. **Add the real people** to the Google Sheet if the committee should open it (Share button).

## Before you begin: how Vercel environment variables work

Almost every step ends with "put this value in Vercel". You always do it the same way:

1. Go to https://vercel.com and open your ticket board **project**.
2. Click **Settings** (top bar), then **Environment Variables** (left side).
3. In **Key**, type the name exactly as written (capital letters, underscores).
4. In **Value**, paste the value.
5. Under **Environments**, tick **Production**. Also tick **Preview** if you want test
   deployments to work (they will then send real emails). Leave **Development** ticked off
   unless you run the site on your own computer with `vercel env pull`.
6. For secrets, switch on **Sensitive** if it is offered. That hides the value after you save.
7. Click **Save**.

> **Important:** Vercel only reads environment variables when a site is *built*. After you add
> or change one, you must **redeploy** (section 8) for it to take effect.

If you make a mistake, click the three dots next to the variable, then **Edit** or **Remove**.

---

## 1. Neon (the database)

The project already has a Neon database (from the earlier version of the board). We keep it and
add new tables. Nothing already stored is deleted.

### 1a. Find the database

1. In Vercel, open your project, click **Storage** (top bar).
2. You should see a **Neon** database. Click it, then **Open in Neon** (or "Open in Neon
   Console"). If there is no Neon database, click **Create Database**, choose **Neon**, accept
   the free plan, and use the region closest to Ireland (for example *Europe (Frankfurt)* or
   *Europe (London)*).
3. A new tab opens on neon.com showing your project.

### 1b. Create the new tables (the "migration")

1. In Neon, click your project, then **SQL Editor** (left side).
2. On your computer open the file `ticket-board/db/schema.sql` from this repository and copy
   **all** of it (select all, copy).
3. Paste it into the SQL Editor and click **Run**.
4. It is safe to run more than once. You should see a success message and no red errors.

(If you are comfortable with a terminal there is an alternative:
`DATABASE_URL='your-url' npm run db:migrate` from the `ticket-board` folder.)

### 1c. Copy `DATABASE_URL`

1. In Neon, on your project's dashboard click **Connect**.
2. Make sure **Connection pooling** is switched **on**, and choose your database and role.
3. Copy the **connection string**. It starts with `postgresql://` and contains a password.
   It is a **secret**.
4. In Vercel add `DATABASE_URL` with that value. If the Neon integration already created
   `DATABASE_URL`, check it has the pooled string (the host contains `-pooler`) and leave it.

### Check it worked

In Neon's SQL Editor run:

```sql
select table_name from information_schema.tables
where table_schema = 'public' order by 1;
```

You should see (among others): `accounts`, `deal_events`, `deals`, `messages`,
`sessions`, `sheet_sync_queue`, `tickets`, `users`, `verification_token`.

---

## 2. Gmail (the emails)

The site sends the sign-in links, the new-message notices and the committee emails through a
Gmail account. No domain is needed. Use the society's Gmail account (or any Gmail you control).
It can send to anyone, including the four committee addresses and ordinary students; the
committee list is only who receives the alerts. At most about 500 emails a day, far more than
you will use.

Emails come from that Gmail address, with the display name "Ticket board".

### 2a. Switch on 2-Step Verification (required for app passwords)

1. Sign in to the Gmail account in your browser, then go to https://myaccount.google.com/security.
2. Under "How you sign in to Google", click **2-Step Verification** and follow the steps to turn it
   on (usually a phone number or the Google app). If it is already **On**, move on.

### 2b. Create an app password

An app password is a 16-letter password that works for this one purpose only, so your real
Gmail password is never used by the site. It is a **secret**.

1. Go to https://myaccount.google.com/apppasswords. (If the page is not found, search "App
   passwords" in the search box at the top of your Google account page. It only exists once
   2-Step Verification is on.)
2. For the app name type `ticket-board` and click **Create**.
3. Google shows a 16-letter password in four groups, like `abcd efgh ijkl mnop`. Copy it now. You
   will not see it again. Spaces do not matter.

### 2c. Put it in Vercel

Add these two variables (Production, and Preview if you want):

- `GMAIL_USER` = the full Gmail address, for example `yoursociety@gmail.com`
- `GMAIL_APP_PASSWORD` = the 16-letter password (**secret**, switch Sensitive on)

If you ever want to stop it, delete the app password at the same Google page; the site's emails
stop immediately.

### Notes
- Google might show a "sign-in attempt blocked" email the first time. Open it and confirm it was you.
- Emails from a Gmail address are sometimes put in spam by DCU mailboxes. Tell the committee to
  check spam on the first listing, and mark it "not spam".
- Do not use your personal Gmail if you do not want strangers to see its address: it appears as the sender.

### Check it worked

After the test in section 8, the sent emails appear in the Gmail account's **Sent** folder, and
arrive in the committee inboxes (check spam).

---

## 3. Ably (live chat)

Ably makes messages appear instantly. It is optional: without it the chat page checks for new
messages every 5 seconds. Skip this section if you want to launch without it.

1. Go to https://ably.com and click **Sign up**. Confirm your email.
2. After signing in, click **Create new app** (or *Add new app*). Name it `ticket-board`.
   Choose the free plan if asked.
3. Open the app and click **API Keys** (in the app's menu).
4. Click **Create new API key**.
   - **Name:** `ticket-board-server`
   - **Capabilities:** tick **Publish** and **Subscribe** only. Leave everything else
     (presence, history, stats, channel metadata, push, and so on) unticked.
   - **Channel restriction:** choose *specific channels* and enter `deal:*` so the key can only
     ever touch deal chat channels.
5. Click **Create key**, then **copy** the full key. It looks like `abc123.xyz789:LongSecretPart`
   and is a **secret**. (Do not use the "Root" key that Ably creates automatically.)
6. In Vercel add `ABLY_API_KEY` = the full key.

How it stays private: the website gives each person a one-hour token that only allows
*listening* on their own deal's channel. They cannot send through Ably or listen to anyone else's
deal.

### Check it worked

After the test in section 8, open a deal in two windows: a message sent in one should appear in
the other within a second. In Ably's dashboard, the app's **Stats** page shows connections and
messages. If messages only appear after a few seconds, Ably is not active (the site fell back to
polling). See Troubleshooting.

---

## 4. Google Cloud and the committee Google Sheet

Every listing becomes **one row** in a Google Sheet. The site writes to it with a "service
account", which is a robot Google user that only you control.

### 4a. Create a project and switch on the Sheets API

1. Go to https://console.cloud.google.com and sign in with a Google account. Accept the terms
   if asked.
2. At the top, click the project picker, then **New Project**. Name it `ticket-board`. Click
   **Create**, then make sure it is selected in the picker.
3. Open the menu (☰), **APIs & Services**, **Library**.
4. Search `Google Sheets API`, click it, then **Enable**.

### 4b. Create the service account and its key

1. Menu (☰), **IAM & Admin**, **Service Accounts**, **Create service account**.
2. **Name:** `ticket-board-sheet`. Click **Create and continue**. Skip the optional "grant
   access" and "grant users access" steps (click **Continue**, then **Done**). It needs no roles.
3. Click the new account's email in the list. It looks like
   `ticket-board-sheet@ticket-board-123456.iam.gserviceaccount.com`. **Copy this email**, you need
   it twice.
4. Open the **Keys** tab, **Add key**, **Create new key**, choose **JSON**, **Create**.
5. A `.json` file downloads. Treat it like a password: it is a **secret**. Do not email or share
   it.

### 4c. Create the Google Sheet with the exact headings

1. Go to https://sheets.google.com and click **Blank spreadsheet**. Name it
   `Ticket board - committee`.
2. **The tab name:** at the bottom left there is a tab called *Sheet1*. Double-click it and
   rename it **`Tickets`** (capital T). The site finds the tab by this name. If you use a
   different name, set `GOOGLE_SHEET_TAB` to match exactly.
3. **The header row** is **row 1**, the very first row at the top. Click cell **A1** and type
   these 15 headings into A1 to O1, one per cell, with no spaces before or after, spelled exactly:

   | Cell | Heading |
   |---|---|
   | A1 | `ticket_id` |
   | B1 | `event` |
   | C1 | `listed_at` |
   | D1 | `seller_email` |
   | E1 | `original_holder_name` |
   | F1 | `original_holder_email` |
   | G1 | `face_value` |
   | H1 | `verification` |
   | I1 | `deal_status` |
   | J1 | `new_owner_name` |
   | K1 | `new_owner_email` |
   | L1 | `completed_at` |
   | M1 | `last_updated` |
   | N1 | `decided_by` |
   | O1 | `decided_at` |

   Tip: copy this line and paste it into A1, Google splits it across cells by the tabs:
   `ticket_id	event	listed_at	seller_email	original_holder_name	original_holder_email	face_value	verification	deal_status	new_owner_name	new_owner_email	completed_at	last_updated	decided_by	decided_at`
   If it all lands in one cell, type them by hand. The order matters: the site writes by column position. The last two columns record which committee member verified or rejected the listing, and when.
   Do not put anything else in column A, and do not sort or delete rows the site created.
4. **Share it with the robot:** click **Share** (top right), paste the service account email from
   step 4b, set the role to **Editor**, **untick** "Notify people", and click **Share**. If Google
   warns that the address is outside your organisation, choose to share anyway.
5. **Find the sheet ID:** look at the address bar. It looks like
   `https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit#gid=0`.
   The long part between `/d/` and `/edit` is the **sheet ID**. Copy it.
6. Share the sheet (as **Viewer** or **Editor**) with the committee members who should see it.

### 4d. Copy the values into Vercel

1. Open the downloaded `.json` file in a plain text editor. You will see fields like
   `"client_email"` and `"private_key"`.
2. In Vercel add these four:
   - `GOOGLE_SHEET_ID` = the sheet ID from 4c
   - `GOOGLE_SHEET_TAB` = `Tickets` (only needed if you named the tab something else)
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL` = the service account email (the `client_email` value)
   - `GOOGLE_PRIVATE_KEY` = the `private_key` value (**secret**), see below

**How to paste the multi-line key safely.** The key looks like this, spread over many lines:

```
-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASC...
...many more lines...
-----END PRIVATE KEY-----
```

In the JSON file it appears on one line with `\n` marks instead of line breaks. Either form
works with this site:

- **Easiest:** copy everything between the quotation marks after `"private_key":` (starting at
  `-----BEGIN` and ending at `PRIVATE KEY-----\n`), and paste it into the Vercel **Value** box.
  Leave the `\n` marks exactly as they are.
- **Or:** paste it as real multiple lines, including the BEGIN and END lines. The Value box
  accepts line breaks.

Do **not** add your own quotation marks, do not leave out the BEGIN/END lines, and do not trim
the end. When finished, **delete the downloaded JSON file** from your computer (and the Downloads
bin), so the key exists only in Vercel.

### Check it worked

The sheet's first row has the 15 headings, the robot is listed under **Share** as **Editor**,
and the four variables are in Vercel. The real check is in section 8: a listing makes a new row
within seconds.

---

## 5. Auth.js (sign-in), site address and committee settings

Sign-in uses emailed links. Anyone can sign in with any email address; there is no
university-only restriction. Trust comes from the committee checking each listing.

### 5a. Generate `AUTH_SECRET`

This is a long random string that protects sign-ins and the committee links. It is a **secret**.

- **Mac or Linux:** open **Terminal** and run:

  ```bash
  openssl rand -base64 32
  ```

- **Windows (PowerShell):**

  ```powershell
  [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
  ```

Copy the output (about 44 characters) and add it in Vercel as `AUTH_SECRET`.
**Never change it casually**: changing it invalidates any committee email links already sent.

### 5b. Set the site address (`AUTH_URL`)

1. In Vercel open your project, then **Settings → Domains**. Note the address the site is served
   from, for example `https://ticket-board.vercel.app` (or your own domain if you added one).
2. Add `AUTH_URL` = that address, with **no** path and **no** trailing slash:
   `https://ticket-board.vercel.app`. The site itself lives at `https://.../tickets`, but
   `AUTH_URL` must not include `/tickets`.

### 5c. Committee list and verification setting

1. `COMMITTEE_NOTIFY_EMAILS` = the four committee addresses, separated by commas, no spaces needed.
   Example format: `chair@example.com,secretary@example.com,treasurer@example.com,officer@example.com`.
   These people (a) get one email for each new listing with Accept/Reject links, and (b) are
   allowed to open the committee page when signed in with that exact address.
   Never put these addresses in the code or in a public file.
2. `COMMITTEE_EMAIL` (optional) = where the "sale agreed" email goes. If you leave it out, it goes
   to the same list as above.
3. `REQUIRE_VERIFICATION` = `true` (recommended). New listings stay hidden until the committee
   presses Accept/Verify. Set it to `false` only if you want listings public immediately (the
   Sheet row and committee email still happen).
4. `FACE_VALUE_CAP` = `true` (recommended, and also the default). It refuses a price above the
   ticket's face value. Set `false` to allow it.

### 5d. Choose the admin and cron secrets

If they are not already in Vercel (section 6 checks), create them with the same command as 5a:
`SESSION_SECRET`, `CRON_SECRET`, and an `ADMIN_PASSWORD` of at least 12 characters.

### Check it worked

All of these names are now visible in Vercel under Settings, Environment Variables:
`AUTH_SECRET`, `AUTH_URL`, `COMMITTEE_NOTIFY_EMAILS`, `REQUIRE_VERIFICATION`. Full proof comes in
section 8.

---

## 6. Turnstile and Upstash (re-check the existing keys)

These were set up for the first version. Confirm they are still there, because the new sign-in and
listing forms use them too.

1. Vercel, project, **Settings → Environment Variables**. Look for all of these:
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (**secret**)
   - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (**secret**), **or** the equivalent
     `KV_REST_API_URL` and `KV_REST_API_TOKEN` that the Upstash integration creates (either works)
   - `SESSION_SECRET`, `CRON_SECRET`, `ADMIN_PASSWORD`
2. Open https://dash.cloudflare.com, **Turnstile**, your widget. Under **Hostnames** check that
   your site's domain (for example `ticket-board.vercel.app`) is listed. If you use preview
   deployments or a custom domain, add those too.
3. Open https://console.upstash.com and check the Redis database still exists. Free databases can
   be deleted after long inactivity; the daily clean-up pings it to keep it awake.

If a variable is missing, you will need to re-create it from that service's dashboard (keys are
under the widget or database settings).

### Check it worked

Every name above is in Vercel, and your domain is in Turnstile's hostnames. Without Upstash the site
refuses sign-in and posting with "Too many requests" on the very first try.

---

## 7. Every environment variable

| Name | Where it comes from | Example (fake) | Secret? |
|---|---|---|---|
| `DATABASE_URL` | Neon, Connect, pooled string | `postgresql://user:pass@ep-x-pooler.eu-central-1.aws.neon.tech/db?sslmode=require` | **Yes** |
| `AUTH_SECRET` | You generate (5a) | `Zm9vYmFyLWZha2Utc2VjcmV0LWV4YW1wbGU=` | **Yes** |
| `AUTH_URL` | Your site address (5b) | `https://ticket-board.example.com` | No |
| `GMAIL_USER` | The Gmail address that sends the emails | `society@gmail.com` | No |
| `GMAIL_APP_PASSWORD` | Google account, App passwords (2b) | `abcd efgh ijkl mnop` | **Yes** |
| `COMMITTEE_NOTIFY_EMAILS` | You decide | `a@example.com,b@example.com` | No (but private) |
| `COMMITTEE_EMAIL` | You decide (optional) | `committee@example.com` | No (but private) |
| `REQUIRE_VERIFICATION` | You decide | `true` | No |
| `FACE_VALUE_CAP` | You decide | `true` | No |
| `ABLY_API_KEY` | Ably, API Keys (optional) | `abc123.def456:FakeSecretPart` | **Yes** |
| `GOOGLE_SHEET_ID` | The Sheet's address bar | `1AbCdEfGhIjKlMnOpQrStUvWxYz` | No |
| `GOOGLE_SHEET_TAB` | The tab's name | `Tickets` | No |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | JSON key, `client_email` | `robot@project-1.iam.gserviceaccount.com` | No |
| `GOOGLE_PRIVATE_KEY` | JSON key, `private_key` | `-----BEGIN PRIVATE KEY-----\nMIIFake...\n-----END PRIVATE KEY-----\n` | **Yes** |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile widget | `0x4AAAAAAAFakeKey` | No (public by design) |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile widget | `0x4AAAAAAAFakeSecret` | **Yes** |
| `UPSTASH_REDIS_REST_URL` (or `KV_REST_API_URL`) | Upstash database | `https://fake-12345.upstash.io` | No |
| `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_TOKEN`) | Upstash database | `AFakeTokenValue==` | **Yes** |
| `ADMIN_PASSWORD` | You choose, 12+ characters | `correct-horse-battery-staple` | **Yes** |
| `SESSION_SECRET` | You generate (same as 5a) | `YW5vdGhlci1mYWtlLXNlY3JldA==` | **Yes** |
| `CRON_SECRET` | You generate (same as 5a) | `b25lLW1vcmUtZmFrZS1zZWNyZXQ=` | **Yes** |

Required for a real launch: everything except `COMMITTEE_EMAIL`, `ABLY_API_KEY`, `GOOGLE_SHEET_TAB`,
`REQUIRE_VERIFICATION` and `FACE_VALUE_CAP` (those have safe defaults). Without the Google values
nothing is lost: rows wait in a queue and are written once you add them.

---

## 8. Redeploy, then test the whole thing

### 8a. Redeploy

1. In Vercel, open your project, then **Deployments**.
2. On the top (latest) deployment click the three dots **⋯**, then **Redeploy**, then
   **Redeploy** again to confirm.
3. Wait for the status to say **Ready**. If it says **Error**, click it and read the red lines
   (usually a missing variable).
4. First deploy of this version only: Settings, **Cron Jobs**, find `/tickets/api/cron/expire`
   and click **Run**. It should answer `200`.

### 8b. Test script (use two browsers: one normal, one private/incognito window)

Use **two different email addresses you can read**, plus the sale must be one the committee can
verify. Everything below happens at `https://YOUR-SITE/tickets`.

1. **Sign in as the seller (normal window).** Click **Sign in**, enter email A, tick the human
   check, click **Email me a link**. Open the email (check spam), click the link. You should land
   back on the site signed in ("Sign out" appears at the top).
2. **List a ticket.** Click **Sell a ticket**. Fill in: your name, event `Test Ball`, a future
   date, original holder name and email (any), face value `10`, price `10`. Tick the consent
   box and click **List ticket**.
3. **Check the Sheet.** Open the Google Sheet. Within a few seconds a new row appears under the
   headings, with `verification` = **Unverified** and `deal_status` = **None**.
4. **Check the committee email.** Each address in `COMMITTEE_NOTIFY_EMAILS` should have received
   **one** email "New ticket listing: Test Ball" with the details and **Accept** and **Reject**
   links.
5. **Check it is hidden.** Open the site's main page in the private window: the ticket should
   **not** be listed yet.
6. **Verify it.** As a committee member, click **Accept (verify)** in the email. A page opens;
   if you are not signed in, choose your email from the list, then click **Accept this
   listing**. The Sheet row should change to **Verified** (same row). Click the link a second
   time: it should say it was already handled, by whom and when.
7. **Sign in as the buyer (private window).** Sign in with email B. On the main page the ticket
   now shows. Click **Request this ticket**, type your name, tick the human check, and open the
   chat.
8. **Chat.** Type a message as the buyer. In the normal window go to **My tickets** → the deal,
   and the message appears (instantly with Ably, within about 5 seconds without).
9. **Reserve.** As the seller click **Accept request**. Status becomes **Reserved**. (Optional:
   a third sign-in trying to request the same ticket is told it is reserved.)
10. **Agree.** Click **Agree to sale** as the seller and then as the buyer. Status becomes
    **Agreed**. The committee address (`COMMITTEE_EMAIL`, or the notify list) gets an email
    with the ticket, **both names and emails**, and a link to the deal. It contains no ticket
    or QR code.
11. **Pay and transfer.** As the buyer click **I've paid**. As the seller click **I received
    payment and sent the ticket**. As the buyer click **Got the ticket**. Status becomes
    **Completed**. (No money moves on the site; for the test, just press the buttons.)
12. **Confirm the Sheet.** Throughout steps 6 to 11 the **same single row** changed:
    `deal_status` went Reserved, Agreed, Paid, Transferred, Completed, and `new_owner_name`,
    `new_owner_email` and `completed_at` filled in. There must still be exactly one row for the
    ticket.
13. **Committee page.** Sign in as a committee address and open **Committee**: the deal appears
    with the correct status and both people. Click **Download CSV** to confirm the export.
14. **Clean up.** Open `/tickets/admin`, sign in with `ADMIN_PASSWORD`, and remove the test
    listing if it is still active. Delete the test row in the Sheet if you like.

### Check it worked

Steps 3, 4, 10 and 12 are the proof: one row appears at once, then updates in place; the
committee gets the listing email and the agreement email.

---

## 9. Troubleshooting

**The sign-in link never arrives**
- Check spam/junk and wait two minutes.
- Open the Gmail account's **Sent** folder: is the email there? If yes, it left Gmail; look in the
  recipient's spam. If not, the site never sent it.
- The page says "We could not send the email": `GMAIL_USER` or `GMAIL_APP_PASSWORD` is missing or
  wrong. In Vercel, **Logs**, search `Email not sent`. `EAUTH` = wrong address or app password
  (create a new app password, and check 2-Step Verification is on), `ETIMEDOUT` = try again.
- Too many tries: each address gets 3 links per 15 minutes, each internet connection 5. Wait.
- The link says it did not work: links work once and expire. Some email scanners open the link
  first and use it up; request a new one. Check `AUTH_URL` has your real site address.

**Ably token errors / chat is not instant**
- The chat works without Ably (it polls every 5 seconds). Ably only makes it faster.
- Browser console errors mentioning `40101`, `40160` or "token": the key lacks the Publish or
  Subscribe capability, or its channel restriction is not `deal:*`. Recreate it as in section 3.
- `ABLY_API_KEY` must be the full `appid.keyid:secret` string, with no spaces or quotes.
- Only the two people in a deal can get a token. Anyone else sees "That deal does not exist".

**Google Sheet permission errors** (Vercel Logs, search `Sheet sync failed`)
- `Google Sheets answered 403`: the Sheet is not shared with the service account email as
  **Editor**, or the Sheets API is not enabled. Redo 4a and 4c step 4.
- `Google Sheets answered 404`: wrong `GOOGLE_SHEET_ID`.
- `Google Sheets answered 400`: usually the tab name. The tab must be called exactly as in
  `GOOGLE_SHEET_TAB` (default `Tickets`).
- `Google sign-in failed (400)` or an error about the key: `GOOGLE_PRIVATE_KEY` was pasted wrongly
  (extra quotes, missing BEGIN/END lines, or cut off). Paste it again as in 4d, then redeploy.
- Cannot create a key (Google says a policy blocks it): your Google account belongs to an
  organisation that forbids service-account keys. Use a personal Google account for the project,
  or ask the organisation's admin to allow it.
- Nothing is lost while it is broken. Failed writes wait in the `sheet_sync_queue` table (look with
  `select * from sheet_sync_queue;` in Neon's SQL Editor) and are retried by the daily job. After
  fixing the cause, Vercel → Settings → **Cron Jobs** → **Run** to retry straight away.

**I changed a variable but nothing changed**
- Variables are only read at build time. After any change: **Deployments → ⋯ → Redeploy**.
- Check you ticked the right **Environments** (Production vs Preview) for the address you are testing.

**Other common messages**
- "Too many requests" on the first try, or "The board is not fully set up yet": Upstash variables
  or `SESSION_SECRET` are missing (section 6).
- "The human check failed": your domain is not in Turnstile's hostnames, or the secret key is wrong.
- "Only the committee can do that" / the committee link is missing: you must be signed in with an
  address that is in `COMMITTEE_NOTIFY_EMAILS` (capital letters do not matter).
- Build errors after pulling new code: check section 7 for any variable you have not added yet.

---

## 10. Free-tier limits and what happens if you go over

The numbers below are from the providers' public pricing pages as I know them and **can change**.
Check each pricing page before a big event. None of them charges you automatically on a free plan
unless you add a card and upgrade.

| Service | Free plan limit (approx.) | If exceeded |
|---|---|---|
| **Vercel Hobby** | Personal, **non-commercial** use only; limited bandwidth and function time; cron jobs run at most **once a day** | The project can be paused until the limit resets; commercial use can get the account suspended. Never take payments on this site. |
| **Neon** | About 0.5 GB storage and limited compute hours; the database sleeps when idle and wakes in about a second | New writes fail when storage is full ("Something went wrong"); delete old data or upgrade. The 30-day clean-up keeps it small. |
| **Gmail** | About 500 emails a day from one account | Emails stop sending (sign-in links and notices fail) until the limit resets, usually within 24 hours. You will not get near it at a few emails a day. |
| **Ably** | About 6 million messages a month, about 200 simultaneous connections, about 200 channels | New connections or messages are refused. The site then simply keeps working over 5-second polling for people it cannot connect. |
| **Google Sheets API** | Roughly 300 requests a minute per project | Writes get `429`, are queued automatically, and the daily job retries them. Nothing is lost. |
| **Upstash Redis** | A daily/monthly command allowance | Rate limiting refuses requests ("Too many requests") until it resets; the site fails *closed* for safety. |
| **Cloudflare Turnstile** | Free for normal use | Not expected to be a problem. |

**What to do if you hit a limit:** wait for the monthly reset, upgrade only that one service, or
tell users to try again later. You never lose data from a limit being hit: the database is the
source of truth and the Sheet is a copy.
