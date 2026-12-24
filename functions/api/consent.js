// Counts how many visitors see the cookie wall and what they choose, so the accept rate is known, not guessed.
// One empty record per event in the Cloudflare store bound as COUNTS, named by day and kind: no cookie, no IP, nothing
// about the person. Records delete themselves after 120 days. Without the store it does nothing.
//   POST {e: "shown" | "accepted" | "limited"}   from assets/wall.js
//   GET                                          totals per day for the last 30 days
const KINDS = ["shown", "accepted", "limited"];
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

export async function onRequestPost({ request, env }) {
  if (!env.COUNTS) return new Response(null, { status: 204 });
  let e = "";
  try { e = String((await request.json()).e || ""); } catch {}
  if (!KINDS.includes(e)) return new Response(null, { status: 400 });
  await env.COUNTS.put(`c:${day(Date.now())}:${e}:${crypto.randomUUID()}`, "", { expirationTtl: 120 * 86400 });
  return new Response(null, { status: 204 });
}

export async function onRequestGet({ env }) {
  if (!env.COUNTS) return Response.json({ ok: false, error: "store not connected" }, { status: 503 });
  const days = {};
  for (let i = 0; i < 30; i++) {
    const d = day(Date.now() - i * 86400000);
    for (const k of KINDS) {
      let n = 0, cursor;
      do {
        const page = await env.COUNTS.list({ prefix: `c:${d}:${k}:`, cursor });
        n += page.keys.length;
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      if (n) (days[d] = days[d] || {})[k] = n;
    }
  }
  return Response.json({ ok: true, days }, { headers: { "Cache-Control": "no-store" } });
}
