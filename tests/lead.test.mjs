// Run with: node --test tests/
// The qualified-lead rule (assets/lead.js) and what the server does with an enquiry (functions/api/enquiry.js).
// Nothing here reaches HubSpot or Brevo: fetch is replaced by a recorder.
import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost, _hubspot } from "../functions/api/enquiry.js";
import * as verdictApi from "../functions/api/verdict.js";

const { qualification, enquiryType } = globalThis.SOAB;
const H = "Hospitality Contact Form";

test("qualified rule: hospitality", () => {
  for (const type of ["Hotel", "Resort", "Boutique hotel"]) {
    assert.equal(qualification(H, { property_type: type, property_size: "1–19 rooms" })[0], false);
    for (const size of ["20–29 rooms", "30–49 rooms", "50–99 rooms", "100+ rooms"]) assert.equal(qualification(H, { property_type: type, property_size: size })[0], true);
  }
  assert.deepEqual(["1 villa", "2–4 villas", "5–10 villas", "10+ villas"].map((s) => qualification(H, { property_type: "Villas", property_size: s })[0]), [false, false, true, true]);
  assert.deepEqual(["Under 50 sunbeds", "50–100 sunbeds", "100–200 sunbeds", "200+ sunbeds"].map((s) => qualification(H, { property_type: "Beach club", property_size: s })[0]), [false, true, true, true]);
  assert.deepEqual(["1 yacht", "2–5 yachts", "6+ yachts"].map((s) => qualification(H, { property_type: "Yacht", property_size: s })[0]), [false, true, true]);
  for (const type of ["Rooms to let / apartments", "Other"]) for (const size of ["1–5 units", "6–19 units", "20+ units"]) assert.equal(qualification(H, { property_type: type, property_size: size })[0], false);
  assert.equal(qualification(H, {})[0], false);
});

test("qualified rule: gifts, events and the general form", () => {
  assert.deepEqual(["20 – 100", "100 – 250", "250 – 500", "500 +"].map((n) => qualification("Welcome Gifts Contact Form", { number_gifts: n })[0]), [false, true, true, true]);
  assert.deepEqual(["Under 100", "100 – 300", "300 – 1,000", "1,000 +"].map((n) => qualification("Corporate Gifts Contact Form", { estim_num_gifts: n })[0]), [false, true, true, true]);
  assert.deepEqual(["Under 50", "50 – 100", "100 – 300", "300 +"].map((n) => qualification("Social Events Contact Form", { attending_guests: n })[0]), [false, false, true, true]);
  assert.equal(qualification("Generic Contact Form", { property_type: "Hotel", property_size: "100+ rooms" })[0], false);
  assert.equal(enquiryType("Welcome Gifts Contact Form"), "welcome_gifts");
  assert.equal(enquiryType("something else"), "general");
});

// ---- the server ----
function world({ contact = null, createStatus = 201, hubspotDown = false } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), method: init.method || "GET", body });
    const reply = (status, obj = {}) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
    if (String(url).includes("api.brevo.com")) return reply(201);
    if (hubspotDown) return reply(500);
    if (init.method === "GET") return contact ? reply(200, contact) : reply(404);
    if (init.method === "POST") return reply(createStatus, { id: "999" });
    return reply(200, { id: "1" });
  };
  return calls;
}
const post = (d, env = { BREVO_API_KEY: "test", HUBSPOT_TOKEN: "test" }) =>
  onRequestPost({ request: new Request("https://preview.example/api/enquiry", { method: "POST", body: JSON.stringify({ _t: Date.now() - 60000, ...d }) }), env }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const base = { "full name": "Test Person", "company name": "TEST", email: "test@example.com", _form: H, _page: "/hospitality/" };
const emails = (calls) => calls.filter((c) => c.url.includes("brevo"));
const hub = (calls) => calls.filter((c) => c.url.includes("hubapi"));

test("an existing contact gets the fields; a qualified enquiry sets an empty lead status to NEW", async () => {
  const calls = world({ contact: { id: "55", properties: { hs_lead_status: null } } });
  const r = await post({ ...base, property_type: "Hotel", property_size: "50–99 rooms", _qualified: "No",
    _attr: { utm_source: "linkedin", utm_medium: "paid_social", utm_campaign: "c1", utm_content: "ad9", utm_term: "t", li_fat_id: "abc-123", landing_page: "/hospitality/", referrer: "https://www.linkedin.com/" } });
  assert.equal(r.status, 200); assert.equal(r.hubspot, "updated"); assert.equal(emails(calls).length, 2);
  const patch = hub(calls).find((c) => c.method === "PATCH");
  assert.ok(patch.url.endsWith("/crm/v3/objects/contacts/55"));
  const p = patch.body.properties;
  assert.equal(p.b2b_qualified, "yes"); // decided on the server: the browser said "No"
  assert.equal(p.b2b_qualified_reason, "Hotel, 50–99 rooms");
  assert.equal(p.b2b_enquiry_type, "hospitality"); assert.equal(p.b2b_property_type, "Hotel"); assert.equal(p.b2b_size, "50–99 rooms");
  assert.equal(p.b2b_enquiry_page, "/hospitality/"); assert.ok(p.b2b_last_enquiry_at);
  assert.equal(p.b2b_utm_source, "linkedin"); assert.equal(p.b2b_utm_medium, "paid_social"); assert.equal(p.b2b_utm_campaign, "c1");
  assert.equal(p.b2b_utm_content, "ad9"); assert.equal(p.b2b_utm_term, "t"); assert.equal(p.b2b_li_fat_id, "abc-123");
  assert.equal(p.b2b_gclid, ""); assert.equal(p.b2b_landing_page, "/hospitality/"); assert.equal(p.b2b_referrer, "https://www.linkedin.com/");
  assert.equal(p.hs_lead_status, "NEW");
  assert.equal(p.email, undefined); assert.equal(p.firstname, undefined); // an existing contact's own details are left alone
});

test("an existing lead status is never overwritten", async () => {
  const calls = world({ contact: { id: "55", properties: { hs_lead_status: "IN_PROGRESS" } } });
  await post({ ...base, property_type: "Hotel", property_size: "1–19 rooms" });
  const p = hub(calls).find((c) => c.method === "PATCH").body.properties;
  assert.equal(p.b2b_qualified, "no"); assert.equal("hs_lead_status" in p, false);
});

test("no contact yet: it is created, unqualified ones as UNQUALIFIED", async () => {
  const calls = world();
  const r = await post({ ...base, _form: "Corporate Gifts Contact Form", estim_num_gifts: "Under 100", phone: "210" });
  assert.equal(r.hubspot, "created");
  const p = hub(calls).find((c) => c.method === "POST").body.properties;
  assert.equal(p.email, "test@example.com"); assert.equal(p.firstname, "Test Person"); assert.equal(p.company, "TEST"); assert.equal(p.phone, "210");
  assert.equal(p.b2b_enquiry_type, "corporate_gifts"); assert.equal(p.b2b_size, "Under 100"); assert.equal(p.hs_lead_status, "UNQUALIFIED");
});

test("created by the form call in the meantime: no duplicate, the fields go on that contact", async () => {
  const calls = world({ createStatus: 409 });
  const r = await post(base);
  assert.equal(r.hubspot, "updated");
  const last = hub(calls).at(-1);
  assert.equal(last.method, "PATCH"); assert.ok(last.url.includes("test%40example.com?idProperty=email"));
});

test("a HubSpot error never stops the emails", async () => {
  const calls = world({ hubspotDown: true });
  const r = await post(base);
  assert.equal(r.status, 200); assert.equal(r.ok, true); assert.equal(r.hubspot, "failed"); assert.equal(emails(calls).length, 2);
});

test("without a HubSpot token only the emails go out", async () => {
  const calls = world();
  const r = await post(base, { BREVO_API_KEY: "test" });
  assert.equal(r.hubspot, "off"); assert.equal(hub(calls).length, 0); assert.equal(emails(calls).length, 2);
});

test("an Events enquiry without a company sends both emails, with the person's name in the subject", async () => {
  const calls = world();
  const r = await post({ ...base, "company name": "", _form: "Social Events Contact Form", attending_guests: "100 – 300" });
  assert.equal(r.status, 200); assert.equal(emails(calls).length, 2);
  assert.match(emails(calls)[0].body.subject, /^Social Events - Business Enquiry from Test Person - /);
  const other = await post({ ...base, "company name": "" });
  assert.equal(other.status, 400); // every other form still needs a company
});

test("a presentation enquiry carries the sales ref; bots reach neither HubSpot nor email", async () => {
  let calls = world();
  await post({ ...base, _page: "/hotels-resorts/lookbook/", _ref: "lala-xenia", property_type: "Villas", property_size: "5–10 villas" });
  const p = hub(calls).find((c) => c.method === "POST").body.properties;
  assert.equal(p.b2b_sales_ref, "lala-xenia"); assert.equal(p.b2b_enquiry_page, "/hotels-resorts/lookbook/"); assert.equal(p.b2b_qualified, "yes");
  calls = world(); await post({ ...base, hpname: "x" }); assert.equal(calls.length, 0);
  calls = world(); await post({ ...base, _t: Date.now() }); assert.equal(calls.length, 0);
});

test("an odd page address is not stored", () => {
  const f = _hubspot.contactFields({ formName: H, d: { _page: "javascript:x" }, isQualified: false, qualifiedReason: "x" });
  assert.equal(f.b2b_enquiry_page, ""); assert.equal(f.b2b_qualified, "no");
});

test("cookie wall counter: counts by day and kind, refuses anything else", async () => {
  const { onRequestPost: post, onRequestGet: get } = await import("../functions/api/consent.js");
  const store = new Map();
  const COUNTS = {
    put: async (k, v) => { store.set(k, v); },
    list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
  const send = (e) => post({ request: new Request("https://x/api/consent", { method: "POST", body: JSON.stringify({ e }) }), env: { COUNTS } });
  assert.equal((await send("shown")).status, 204);
  assert.equal((await send("shown")).status, 204);
  assert.equal((await send("accepted")).status, 204);
  assert.equal((await send("anything")).status, 400);
  const out = await (await get({ env: { COUNTS } })).json();
  assert.deepEqual(Object.values(out.days), [{ shown: 2, accepted: 1 }]);
  assert.equal((await post({ request: new Request("https://x", { method: "POST", body: "{}" }), env: {} })).status, 204); // no store: does nothing
});

test("lead verdict: the email carries three links; opening one changes nothing, choosing writes the verdict", async () => {
  const calls = world({ contact: { id: "55", properties: {} } });
  await post({ ...base, property_type: "Hotel", property_size: "50–99 rooms" });
  const team = emails(calls)[0].body;
  const links = [...team.htmlContent.matchAll(/href="([^"]*\/api\/verdict[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  assert.equal(links.length, 3);
  assert.ok(!links.join(" ").includes("test@example.com")); // no address in the link
  assert.equal(hub(calls).find((c) => c.method === "PATCH").body.properties.b2b_lead_verdict, ""); // a new enquiry waits for a verdict
  const env = { HUBSPOT_TOKEN: "test" };
  const url = new URL(links.find((l) => l.includes("v=too_small")));

  calls.length = 0;
  const shown = await verdictApi.onRequestGet({ request: new Request(url), env });
  assert.equal(shown.status, 200); assert.equal(calls.length, 0); // a mail scanner opening the link writes nothing
  assert.match(await shown.text(), /f-too_small"\)\.submit/);

  const choose = (t, v) => verdictApi.onRequestPost({ request: new Request("https://preview.example/api/verdict", { method: "POST", body: new URLSearchParams({ t, v }) }), env });
  const saved = await choose(url.searchParams.get("t"), "too_small");
  assert.equal(saved.status, 200);
  assert.ok(calls[0].url.includes("/contacts/test%40example.com?idProperty=email"));
  assert.deepEqual(calls[0].body, { properties: { b2b_lead_verdict: "too_small" } });

  calls.length = 0;
  assert.equal((await choose("made-up", "good")).status, 400);
  assert.equal((await choose(url.searchParams.get("t"), "great")).status, 400);
  assert.equal((await verdictApi.onRequestGet({ request: new Request("https://preview.example/api/verdict?v=good&t=" + url.searchParams.get("t")), env: { HUBSPOT_TOKEN: "other" } })).status, 400);
  assert.equal(calls.length, 0);
});

test("without a HubSpot token the email has no verdict links", async () => {
  const calls = world();
  await post(base, { BREVO_API_KEY: "test" });
  assert.ok(!emails(calls)[0].body.htmlContent.includes("/api/verdict"));
});
