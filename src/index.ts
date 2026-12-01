// nrupalakolkar.com -- Cloudflare Worker + Static Assets
//
// Resilient form handling. Every submission (contact, launch-notify, book
// order) is written to the SUBMISSIONS KV namespace FIRST (durable), then
// forwarded to a Google Apps Script Web App that (a) appends a row to the
// linked Google Sheet and (b) emails Nrupal. If the forward fails, the
// submission is still captured in KV -- nothing is silently lost (the failure
// mode that killed the old free-tier email path).
//
// No framework, no Docker.

export interface Env {
  ASSETS: Fetcher;
  SUBMISSIONS: KVNamespace;
  APPSCRIPT_URL?: string; // Google Apps Script Web App /exec URL (secret)
  APPSCRIPT_SECRET?: string; // shared secret echoed to Apps Script (secret)
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" } as const;

/**
 * Build a JSON Response carrying the given data, with the JSON content-type header and the given
 * HTTP status (default 200).
 */
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

/**
 * Generate a submission reference id from the current time and a random suffix, both encoded in
 * base 36.
 */
function rid(): string {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

/**
 * Coerce a form value to text, trim it, and truncate it to at most max characters (default 2000);
 * null and undefined become empty text.
 */
function clean(v: unknown, max = 2000): string {
  return String(v ?? "").trim().slice(0, max);
}

/**
 * Apply the site's loose email check: between 3 and 254 characters, contains an @ sign, and
 * contains no whitespace.
 */
function looksLikeEmail(v: string): boolean {
  return v.length >= 3 && v.length <= 254 && v.includes("@") && !/\s/.test(v);
}

/**
 * Parse the request body as a JSON object; return an empty object when the body cannot be parsed.
 */
async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// Best-effort forward to Apps Script (Sheet append + email). Never throws;
// the submission is already durable in KV.
/**
 * Forward a stored submission record to the Apps Script web app (Sheet append plus notification
 * email), adding the shared secret; do nothing when no Apps Script URL is configured, and never
 * throw, because the KV copy is already durable.
 */
async function forward(env: Env, record: Record<string, unknown>): Promise<void> {
  if (!env.APPSCRIPT_URL) return;
  try {
    await fetch(env.APPSCRIPT_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...record, secret: env.APPSCRIPT_SECRET || "" }),
    });
  } catch {
    // durable copy already in KV
  }
}

/**
 * Handle a launch-notify signup: validate the email, store the record in KV under a notify: key,
 * forward it to Apps Script, and return ok; an implausible email gets a 400 invalid_email
 * response.
 */
async function handleNotify(request: Request, env: Env): Promise<Response> {
  const b = await readJson(request);
  const email = clean(b.email, 254);
  if (!looksLikeEmail(email)) return json({ ok: false, error: "invalid_email" }, 400);
  const ref = rid();
  const rec = {
    type: "notify",
    ref,
    email,
    ts: new Date().toISOString(),
    ip: request.headers.get("cf-connecting-ip") || "",
  };
  await env.SUBMISSIONS.put(`notify:${ref}`, JSON.stringify(rec));
  await forward(env, rec);
  return json({ ok: true });
}

/**
 * Handle a book order: require a name, a plausible email, and an address, store the order in KV
 * under an order: key, forward it to Apps Script, and return ok with the reference; missing fields
 * get a 400 missing_fields response.
 */
async function handleOrder(request: Request, env: Env): Promise<Response> {
  const b = await readJson(request);
  const name = clean(b.name, 200);
  const email = clean(b.email, 254);
  const address = clean(b.address, 1000);
  const format = clean(b.format, 120);
  const quantity = clean(b.quantity, 10);
  if (!name || !looksLikeEmail(email) || !address) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }
  const ref = rid();
  const rec = {
    type: "order",
    ref,
    name,
    email,
    address,
    format,
    quantity,
    ts: new Date().toISOString(),
    ip: request.headers.get("cf-connecting-ip") || "",
  };
  await env.SUBMISSIONS.put(`order:${ref}`, JSON.stringify(rec));
  await forward(env, rec);
  return json({ ok: true, ref });
}

/**
 * Handle a contact-form submission: silently drop honeypot and timing-trap spam while reporting
 * success, validate name, email, and message, store up to three base64 attachments in KV under
 * contact-file: keys, store the record under a contact: key, forward it, and return ok.
 */
async function handleContact(request: Request, env: Env): Promise<Response> {
  const b = await readJson(request);
  const name = clean(b.name, 200);
  const email = clean(b.email, 254);
  const subject = clean(b.subject, 200);
  const message = clean(b.message, 5000);
  // Honeypot + timestamp trap (spam protection). Replaces Turnstile: zero
  // third-party scripts on the page, so content blockers have nothing to
  // break. Suspected bots are dropped silently (reported as success so they
  // learn nothing); the durable KV write only happens for likely humans.
  // Note: a missing timestamp (e.g. JS disabled) is accepted -- the honeypot
  // remains the primary trap in that case.
  const honeypot = clean(b.website, 500);
  if (honeypot !== "") return json({ ok: true });
  const tsNum = Number(clean(b.ts, 20));
  if (Number.isFinite(tsNum) && tsNum > 0) {
    const age = Date.now() - tsNum;
    if (age < 2000 || age > 86400000) return json({ ok: true });
  }
  if (!name || !looksLikeEmail(email) || !message) {
    return json({ ok: false, error: "missing_fields" }, 400);
  }
  // Optional file attachments (2026-10-28): the browser base64-encodes each
  // file into the same JSON body as the rest of the form -- no new endpoint,
  // no third-party service. The bytes are stored in KV under their own keys
  // (contact-file:<ref>:<n>); the submission record and the forwarded copy
  // carry only names and sizes, plus a note appended to the message so the
  // attachment is visible in the Sheet log and the notification email.
  const attFiles: { name: string; type: string; data: string; bytes: number }[] = [];
  if (Array.isArray(b.attachments)) {
    for (const raw of b.attachments.slice(0, 3)) {
      if (!raw || typeof raw !== "object") continue;
      const o = raw as Record<string, unknown>;
      const aName = clean(o.name, 200);
      const aType = clean(o.type, 120);
      const aData = typeof o.data === "string" ? o.data.replace(/\s+/g, "") : "";
      if (!aName || !aData || aData.length > 7000000) continue;
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(aData)) continue;
      attFiles.push({
        name: aName,
        type: aType,
        data: aData,
        bytes: Math.floor((aData.length * 3) / 4),
      });
    }
  }
  const ref = rid();
  let finalMessage = message;
  if (attFiles.length > 0) {
    const list = attFiles
      .map((f) => `${f.name} (${Math.max(1, Math.round(f.bytes / 1024))} KB)`)
      .join(", ");
    finalMessage = `${message}\n\n[Attachments stored with this submission under ref ${ref}: ${list}]`;
    for (let i = 0; i < attFiles.length; i++) {
      const f = attFiles[i];
      await env.SUBMISSIONS.put(
        `contact-file:${ref}:${i}`,
        JSON.stringify({ name: f.name, type: f.type, data: f.data })
      );
    }
  }
  const rec = {
    type: "contact",
    ref,
    name,
    email,
    subject,
    message: finalMessage,
    attachments: attFiles.map((f) => ({ name: f.name, type: f.type, bytes: f.bytes })),
    ts: new Date().toISOString(),
    ip: request.headers.get("cf-connecting-ip") || "",
  };
  await env.SUBMISSIONS.put(`contact:${ref}`, JSON.stringify(rec));
  await forward(env, rec);
  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST") {
      switch (url.pathname) {
        case "/api/notify":
          return handleNotify(request, env);
        case "/api/book-order":
          return handleOrder(request, env);
        case "/contact":
          return handleContact(request, env);
        default:
          return json({ ok: false, error: "not_found" }, 404);
      }
    }

    // Everything else -> static assets. html_handling maps /books -> books.html.
    return env.ASSETS.fetch(request);
  },
};
