# nrupalakolkar.com

Personal site for Nrupal Akolkar, P.Eng. Deployed as a **Cloudflare Worker + Static Assets** — git is the source of truth, and a GitHub Actions workflow (`.github/workflows/deploy.yml`) runs `wrangler deploy` via cloudflare/wrangler-action@v3 on every push to `main`.

Replaces the previous directly-deployed `nrupalakolkar-site` Worker (which embedded the pages as a hex-gzip blob with no repo). Same Worker name, so the git-driven deploy is a clean cutover.

## Structure

```
public/             static pages, served directly
  index.html        home / profile (terminal-style accordion)
  links.html        all platforms
  hiking.html       hiking journal
  photography.html  photography
  books.html        Outcome Convergence Systems -- book page + order/notify forms
  town.html         Town referral page -- showcases Milo, links to the personal Town invite
  assets/milo.jpg   Milo avatar (~15 KB, 320px) used by town.html
src/index.ts        Worker: serves assets + handles POST /contact, /api/notify, /api/book-order
apps-script/Code.gs Google Apps Script Web App (Sheet append + email) -- deploy separately
wrangler.toml       Worker + Static Assets + KV + Apps Script config
scripts/            repo tooling: inline_script_check.py (inline-script parse gate,
                    with --self-test) and deploy_signed_client.py (signed-deploy
                    certificate client for the site-integrity Worker)
tools/              page generators: build-bench-page.py renders public/bench,
                    build-ops-log-page.py renders public/ops-log
```

The remaining public pages are served the same way from `public/`: `credentials.html`,
`selected-works.html`, `consulting.html`, `partner.html`, `changelog.html`,
`privacy.html`, `terms.html`, `card/`, `companylogs/`, `oid-course/`, `selfcare/`,
`bench/`, `ops-log/`, and the `blog/` tree (each blog post folder may carry a
companion check script, e.g. `deploy_touch_check.py`, documented by its own
module docstring).

`html_handling` maps clean paths to files: `/` -> `index.html`, `/books` -> `books.html`, `/town` -> `town.html`, etc.

## /town — Town referral page

`/town` is served natively from `public/town.html` — a self-contained referral landing page in the site's terminal theme. It introduces Milo (Nrupal's Town assistant, avatar served same-origin from `/assets/milo.jpg`), lists what the assistant does, and links to the personal Town invite:

```
https://www.town.com/?invite=bab6b4a21870
```

A short disclosure notes the link is a personal referral (costs the visitor nothing; may credit Nrupal's account). The homepage sitemap links to it ("Town — my AI assistant"). Liveness and referral-link integrity are watched by the `devinfo-monitor` Worker (fingerprint = the invite code).

The same referral page also runs at `devinfo.dev/town`, `aimlds.org/town`, and `blog.thinkwithfinance.com/town` — but those are served by **their own Workers**, not this repo. Only `nrupalakolkar.com/town` is a native asset here.

## Form handling (email + Google Sheet, resilient)

On submit, every form (`/contact`, `/api/notify`, `/api/book-order`):
1. Is written to the **`SUBMISSIONS` KV namespace first (durable)** — nothing is ever silently lost.
2. Is then forwarded (best-effort) to a **Google Apps Script Web App** that appends a row to the linked **Google Sheet** (a tab per form type) **and emails Nrupal**.

The contact form carries two behaviours the other forms do not:

- **Spam trap (no third-party service):** a honeypot field plus a submission-timing
  check. Suspected bots are silently dropped while being told the submission
  succeeded; only likely-human submissions reach KV. A missing timestamp is
  accepted — the honeypot remains the trap in that case.
- **Optional attachments:** the browser base64-encodes up to 3 files into the same
  JSON body (no separate endpoint). The Worker stores the bytes in KV under
  `contact-file:<ref>:<n>` keys; the submission record and the forwarded copy
  carry only file names and sizes, with a note appended to the message.

The email + Sheet live in Apps Script (Gmail-backed), so there is no dependency on the dead free-tier MailChannels path. The forward is best-effort: until `APPSCRIPT_URL` / `APPSCRIPT_SECRET` are set (or if the forward ever fails), the submission is still safely in KV —

```
wrangler kv key list --binding SUBMISSIONS
wrangler kv key get  --binding SUBMISSIONS "order:<ref>"
```

> `nrupalakolkar.com/books` is native to this Worker. The `devinfo.dev/books` and `aimlds.org/books` pages are served by a **separate `ocs-books-preview` Worker** with its own KV-first capture (its `OCS_BOOKS` namespace), not by this repo.

## Deploy — GitHub Actions

Deploys are git-driven: `.github/workflows/deploy.yml` runs `wrangler deploy` via cloudflare/wrangler-action@v3 on every push to `main` (serialized through a concurrency group; `workflow_dispatch` is available for manual re-deploys). It requires the `CLOUDFLARE_API_TOKEN` repo secret (Settings → Secrets and variables → Actions); the workflow fails loudly with setup instructions if the secret is missing.

One-time setup:

1. **KV namespace** — id is set in `wrangler.toml`:
   ```
   wrangler kv namespace create nk-submissions
   ```
2. **Google Sheet + Apps Script:**
   - Create a Google Sheet.
   - Extensions -> Apps Script, paste `apps-script/Code.gs`, set `NOTIFY_EMAIL` and a long random `SHARED_SECRET`.
   - Deploy -> New deployment -> Web app: *Execute as: Me*, *Who has access: Anyone*. Copy the `/exec` URL.
3. **Worker secrets** (set once; capture is durable in KV even before these exist):
   ```
   wrangler secret put APPSCRIPT_URL      # the Apps Script /exec URL
   wrangler secret put APPSCRIPT_SECRET   # same value as SHARED_SECRET
   ```

On push to `main`, Workers Builds runs `wrangler deploy` and the site goes live.

## Backups

The account-wide Worker backup automation (`nrupala/milo-automations`) snapshots this Worker's source + settings daily to its `backup` branch.
