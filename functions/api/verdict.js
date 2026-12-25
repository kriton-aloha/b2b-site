// /api/verdict : the team's own verdict on an enquiry (Good, Too small, Not relevant).
// The enquiry email carries three links here. Each holds a sealed ticket (the client's email and company, encrypted
// with a key made from HUBSPOT_TOKEN), so only someone holding that email can set a verdict, and no address shows in the link.
// GET only shows a page (a mail scanner opening the link changes nothing); the page then sends the choice by POST,
// which writes the contact's b2b_lead_verdict in HubSpot. The verdict can be changed at any time.

export const VERDICTS = { good: "Good", too_small: "Too small", not_relevant: "Not relevant" };

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const keyFrom = async (secret) =>
  crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("soab-lead-verdict:" + secret)), "AES-GCM", false, ["encrypt", "decrypt"]);

// Seals { e: email, c: company } into a ticket for the links. Returns "" without a secret.
export async function sealTicket(secret, data) {
  if (!secret) return "";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(secret), enc.encode(JSON.stringify(data))));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return b64(out);
}

// Opens a ticket. Returns null if it was not made here or was altered.
export async function openTicket(secret, ticket) {
  if (!secret || !ticket || ticket.length > 2000) return null;
  try {
    const raw = unb64(ticket);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await keyFrom(secret), raw.slice(12));
    const data = JSON.parse(dec.decode(plain));
    return data && typeof data.e === "string" ? data : null;
  } catch { return null; }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function page({ title, note, ticket, chosen, send, status = 200 }) {
  const buttons = ticket
    ? Object.entries(VERDICTS).map(([v, label]) =>
        `<form method="post" action="/api/verdict" id="f-${v}"><input type="hidden" name="t" value="${esc(ticket)}"><input type="hidden" name="v" value="${v}"><button class="${v === chosen ? "on" : ""}">${label}</button></form>`).join("")
    : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Lead verdict</title>
<style>body{margin:0;background:#f6f3ee;font-family:Helvetica,Arial,sans-serif;color:#1d1d16}main{max-width:440px;margin:12vh auto;padding:32px 28px;background:#fff;border-radius:6px;border-top:3px solid #bfa582;text-align:center}
h1{font-size:22px;margin:0 0 8px}p{font-size:15px;line-height:22px;color:#7a7466;margin:0 0 20px}form{display:inline-block;margin:4px}
button{font:bold 14px Helvetica,Arial,sans-serif;padding:12px 18px;border-radius:3px;border:1px solid #1d1d16;background:#fff;color:#1d1d16;cursor:pointer}button.on{background:#bfa582;border-color:#bfa582;color:#fff}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(note)}</p>${buttons}</main>${send ? `<script>document.getElementById("f-${send}").submit()</script>` : ""}</body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}

const bad = () => page({ title: "This link does not work", note: "Open the enquiry email again and use its buttons, or set the verdict on the contact in HubSpot.", status: 400 });

// The link in the email: shows the page, which sends the choice by itself.
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const ticket = q.get("t") || "", v = q.get("v") || "";
  const data = await openTicket(env.HUBSPOT_TOKEN, ticket);
  if (!data || !VERDICTS[v]) return bad();
  return page({ title: data.c || "Lead verdict", note: `Saving "${VERDICTS[v]}"… If nothing happens, press the button.`, ticket, chosen: v, send: v });
}

// The choice itself: writes the verdict on the contact.
export async function onRequestPost({ request, env }) {
  let form;
  try { form = await request.formData(); } catch { return bad(); }
  const ticket = String(form.get("t") || ""), v = String(form.get("v") || "");
  const data = await openTicket(env.HUBSPOT_TOKEN, ticket);
  if (!data || !VERDICTS[v]) return bad();
  const name = data.c || "This lead";
  try {
    const r = await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(data.e)}?idProperty=email`, {
      method: "PATCH",
      headers: { Authorization: "Bearer " + env.HUBSPOT_TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify({ properties: { b2b_lead_verdict: v } }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404) return page({ title: "Contact not found", note: "HubSpot has no contact for this enquiry yet. Try again in a minute.", ticket, status: 404 });
    if (!r.ok) throw new Error("update " + r.status);
  } catch (e) {
    console.error("verdict", e && e.name === "TimeoutError" ? "timeout" : String(e && e.message).slice(0, 60));
    return page({ title: "Not saved", note: "HubSpot did not answer. Press the button to try again.", ticket, status: 502 });
  }
  return page({ title: name, note: `Saved: ${VERDICTS[v]}. You can change it here or in HubSpot.`, ticket, chosen: v });
}
