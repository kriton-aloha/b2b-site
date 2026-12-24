// Shared by every page with an enquiry form AND by the server (functions/api/enquiry.js).
// 1. The qualified-lead rule: the ONE place it lives. Change it here only.
// 2. Lead source: UTMs and click ids from the landing address, kept for the visit, and for 90 days after cookie consent (browser only).
(function (root) {
  var FORM_TYPES = {
    "Hospitality Contact Form": "hospitality",
    "Welcome Gifts Contact Form": "welcome_gifts",
    "Corporate Gifts Contact Form": "corporate_gifts",
    "Social Events Contact Form": "events",
    "Generic Contact Form": "general"
  };
  function enquiryType(formName) { return FORM_TYPES[formName] || "general"; }

  // Qualified = the kind of buyer we want Meta/LinkedIn/Google to find more of.
  // Returns [true or false, a short reason].
  //   Hotel, resort, boutique hotel: 20+ rooms. Villas 5+. Beach club 50+ sunbeds. Yachts 2+.
  //   Welcome gifts 100+. Corporate gifts 100+. Events 100+ guests.
  //   Rooms to let, "Other" and the general form: never.
  function qualification(formName, d) {
    d = d || {};
    var size = String(d.property_size || ""), type = String(d.property_type || "");
    if (formName === "Welcome Gifts Contact Form") return /^(100|250|500)/.test(d.number_gifts || "") ? [true, "Welcome gifts, " + d.number_gifts] : [false, "Welcome gifts, under 100"];
    if (formName === "Hospitality Contact Form") {
      if (/^(Hotel|Resort|Boutique hotel)$/.test(type)) return /^(20|30|50|100)/.test(size) ? [true, type + ", " + size] : [false, type + " under 20 rooms"];
      if (type === "Villas") return [/^(5|10)/.test(size), "Villas, " + size];
      if (type === "Beach club") return [/^(50|100|200)/.test(size), "Beach club, " + size];
      if (type === "Yacht") return /^(2|6)/.test(size) ? [true, "Yachts, " + size] : [false, "Single yacht"];
      return [false, type || "Property type not given"];
    }
    if (formName === "Corporate Gifts Contact Form") return /^(100|300|1,000)/.test(d.estim_num_gifts || "") ? [true, "Corporate, " + d.estim_num_gifts + " gifts"] : [false, "Corporate, under 100 gifts"];
    if (formName === "Social Events Contact Form") return /^(100|300)/.test(d.attending_guests || "") ? [true, "Event, " + d.attending_guests + " guests"] : [false, "Event, under 100 guests"];
    return [false, "General enquiry"];
  }

  // The size answer, whichever form it came from (rooms, villas, sunbeds, yachts, gifts or guests)
  function sizeOf(d) { d = d || {}; return String(d.property_size || d.number_gifts || d.estim_num_gifts || d.attending_guests || ""); }

  var UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  var CLICK_KEYS = ["gclid", "fbclid", "li_fat_id"];
  var api = { qualification: qualification, enquiryType: enquiryType, sizeOf: sizeOf, UTM_KEYS: UTM_KEYS, CLICK_KEYS: CLICK_KEYS, ATTR: {} };

  // ---------- Browser only: where this visit came from ----------
  if (typeof document !== "undefined" && typeof location !== "undefined") {
    api.ATTR = (function () {
      var q = new URLSearchParams(location.search), now = {}, has = false, saved = null;
      UTM_KEYS.forEach(function (k) { if (q.get(k)) { now[k] = q.get(k).slice(0, 200); has = true; } });
      CLICK_KEYS.forEach(function (k) { if (q.get(k)) { now[k] = q.get(k).slice(0, 500); has = true; } }); // click ids are long: keep them whole
      try { saved = JSON.parse(sessionStorage.getItem("soab_attr") || "null"); } catch (_) {}
      if (has || !saved) {
        now.landing_page = location.pathname;
        var ref = "";
        try { ref = document.referrer && new URL(document.referrer).host !== location.host ? document.referrer : ""; } catch (_) {}
        if (ref) now.referrer = ref.slice(0, 200);
        saved = now;
        try { sessionStorage.setItem("soab_attr", JSON.stringify(saved)); } catch (_) {}
      }
      return saved || {};
    })();
    // Remembered for 90 days once the visitor accepts cookies: a later visit that arrives with no tags
    // (typed address, bookmark) keeps the ad or link that brought them the last time.
    var KEEP = "soab_source", KEEP_DAYS = 90;
    function tagged(a) { return UTM_KEYS.concat(CLICK_KEYS).some(function (k) { return !!a[k]; }); }
    if (!tagged(api.ATTR)) {
      try {
        var kept = JSON.parse(localStorage.getItem(KEEP) || "null");
        var age = kept && kept.t ? Math.floor((Date.now() - kept.t) / 864e5) : -1;
        if (kept && kept.a && age >= 0 && age <= KEEP_DAYS) api.ATTR = Object.assign({}, kept.a, { days_ago: age });
        else if (kept) localStorage.removeItem(KEEP);
      } catch (_) {}
    }
    api.remember = function () {
      try {
        var cc = window.pressidiumCookieConsent;
        if (!cc || !cc.allowedCategory) return;                                   // banner not ready: change nothing
        if (!cc.allowedCategory("analytics")) { localStorage.removeItem(KEEP); return; } // no consent: keep nothing
        if (tagged(api.ATTR) && api.ATTR.days_ago === undefined) localStorage.setItem(KEEP, JSON.stringify({ a: api.ATTR, t: Date.now() }));
      } catch (_) {}
    };
    window.addEventListener("pressidium-cookie-consent-accepted", api.remember);
    window.addEventListener("pressidium-cookie-consent-changed", api.remember);
    window.addEventListener("load", function () { setTimeout(api.remember, 1500); });
    api.hasTags = function () {
      var a = api.ATTR;
      return UTM_KEYS.concat(CLICK_KEYS).some(function (k) { return !!a[k]; });
    };
    // One readable line for the team email and the HubSpot message
    api.sourceText = function () {
      var a = api.ATTR, parts = [];
      if (a.utm_source || a.utm_medium) parts.push((a.utm_source || "?") + " / " + (a.utm_medium || "?"));
      if (a.utm_campaign) parts.push("campaign: " + a.utm_campaign);
      if (a.utm_content) parts.push("ad: " + a.utm_content);
      if (a.utm_term) parts.push("keyword: " + a.utm_term);
      if (a.gclid) parts.push("Google Ads click");
      if (a.fbclid) parts.push("Meta click");
      if (a.li_fat_id) parts.push("LinkedIn click");
      if (!parts.length) parts.push(a.referrer ? "referral: " + a.referrer.replace(/^https?:\/\//, "").split("/")[0] : "direct / organic");
      if (a.landing_page) parts.push("landed on " + a.landing_page);
      if (a.days_ago !== undefined) parts.push(a.days_ago ? "first came " + a.days_ago + " day" + (a.days_ago === 1 ? "" : "s") + " ago" : "first came earlier today");
      return parts.join(", ");
    };
  }

  root.SOAB = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
