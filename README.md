# Sun of a Beach – B2B site

Static site for b2b.sunofabeach.com. No CMS, no database. Hosted on Cloudflare Pages; every push to `main` deploys in about a minute.

## Layout
- `index.html`, `hospitality/`, `corporate-gifts/`, … – one folder per page
- `project/<name>/` – project case studies
- `uploads/` – images and video
- `assets/` – styles and scripts (`assets/site.js` handles the enquiry forms, `assets/lead.js` the qualified rule and lead source)
- `_redirects`, `_headers`, `sitemap.xml`, `robots.txt`

## Enquiry forms
`assets/site.js` sends each enquiry to the matching HubSpot form (portal 143463613) and to `functions/api/enquiry.js`, which emails the team (b2b@sunofabeach.com, subject "<Form> - Business Enquiry from <Company> - <ref>", reply-to = client) and sends the client an instant branded confirmation in English or Greek.

Cloudflare Pages secret needed: `BREVO_API_KEY` (Brevo, same account as the wholesale portal; sunofabeach.com authenticated). Optional: `NOTIFY_TO`, `FROM_TEAM`, `FROM_CLIENT`, `HUBSPOT_TOKEN` (see below).

## Thank-you pages and lead source
After a successful enquiry the visitor goes to `/thank-you/<journey>/` (hospitality, welcome-gifts, corporate-gifts, events, general). Pages are `noindex` and not in the sitemap; use the URLs as conversion goals. The form also pushes `enquiry_submitted` (with `form_name`, `journey`) to the dataLayer and shows `.breakdance-form-message--success`, which the existing GTM element-visibility trigger uses.
UTMs, gclid, fbclid and li_fat_id from the landing URL are kept for the visit and added to the team email ("Source") and the HubSpot message.

## Qualified leads and lead source (one place: `assets/lead.js`)
`assets/lead.js` holds the qualified-lead rule and reads the lead source. Every page with a form loads it before its own script, and the server imports the same file, so the rule exists once. Change it there only, then run the tests.

Qualified: hotel/resort/boutique 20+ rooms, villas 5+, beach club 50+ sunbeds, yachts 2+; welcome gifts 100+; corporate 100+ gifts; events 100+ guests. Rooms to let, "Other" and the general form never qualify. Small properties see the e-shop bundle message.

Successful submissions push `enquiry_submitted` (with `qualified`) and, when qualified, `enquiry_qualified` to the dataLayer, and send Meta custom events `EnquirySubmitted` / `QualifiedEnquiry` (after cookie consent). A bot that fills the hidden field sees a plain message without the success class, so no conversion is counted.

## Softer signals
`assets/site.js` also pushes `form_started` (the visitor typed into an enquiry form) and `engaged_visit` (a second page or later, 30 seconds on screen) to the dataLayer, once per visit, and sends Meta the custom events `FormStarted` / `EngagedVisit` after cookie consent. They exist for ads to learn from when enquiries are few. Neither is a lead.

## HubSpot contact fields
With the secret `HUBSPOT_TOKEN` (a HubSpot private app token that may write contacts), `functions/api/enquiry.js` also fills these fields on the contact, found by email (created if the form call has not made it yet). The server decides "qualified" itself; it does not trust the browser. They describe the latest enquiry; the history is HubSpot's form submissions.

`b2b_qualified` (yes/no), `b2b_qualified_reason`, `b2b_enquiry_type` (hospitality, welcome_gifts, corporate_gifts, events, general), `b2b_property_type`, `b2b_size`, `b2b_enquiry_page`, `b2b_last_enquiry_at`, `b2b_utm_source`, `b2b_utm_medium`, `b2b_utm_campaign`, `b2b_utm_content`, `b2b_utm_term`, `b2b_gclid`, `b2b_fbclid`, `b2b_li_fat_id`, `b2b_landing_page`, `b2b_referrer`, `b2b_sales_ref` (the `?ref=` on a presentation link sent by sales).

`hs_lead_status` becomes NEW (qualified) or UNQUALIFIED, only when it is empty. A HubSpot error never stops the emails.

## Presentation pages
The four pages under `/hotels-resorts/` and `/villas-yachts/` have their own form script inside the page. They load `assets/lead.js` too, and the cookie banner from `assets/consent.js` + `assets/consent.css`: a copy of the main pages' banner, so tracking waits for consent there as well.

## Tests
`node --test tests/` (no install needed). They never reach HubSpot or Brevo. Previews and staging DO send to the real HubSpot and the real inbox: use "TEST" as the company.

## Adding a page or project
Copy an existing folder, edit the text and images, add the URL to `sitemap.xml`.
