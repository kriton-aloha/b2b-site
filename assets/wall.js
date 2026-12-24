// Cookie wall (Kriton, 22 Dec 2026): works like the banner on sunofabeach.com. The page is dimmed and cannot be
// used until the visitor chooses: "Accept", or "Preferences", where they can reject all or pick. It changes the
// settings of the cookie banner before the banner starts. Loaded on every page except the cookie, privacy and terms
// pages. Search engines never see the banner (hide_from_bots), so they are not blocked.
// To switch the wall off: remove the <script src="/assets/wall.js"> line from the pages (or empty this file).
(function () {
  var d = window.pressidiumCCClientDetails;
  if (!d || !d.settings) return;
  var s = d.settings;
  s.force_consent = true;
  s.cookie_domain = location.hostname; // so the choice is also remembered on previews and staging
  s.gui_options = s.gui_options || {};
  s.gui_options.consent_modal = { layout: "box", position: "middle center", transition: "zoom", swap_buttons: true };
  Object.keys(s.languages || {}).forEach(function (k) {
    var m = s.languages[k].consent_modal;
    if (!m) return;
    m.title = "";
    m.description = '<svg class="wall-cookie" viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/></svg>This website uses cookies to ensure you get the best experience. <a href="/cookie-policy/" class="cc-link">Learn more</a>';
    m.primary_btn = { text: "Accept", role: "accept_all" };
    m.secondary_btn = { text: "Preferences", role: "settings" };
  });
  if (d.additional_options && d.additional_options.floating_button) d.additional_options.floating_button.enabled = false;
  // Cover the page properly and stop it scrolling while the wall is up
  var css = document.createElement("style");
  css.textContent = "html.force--consent.show--consent{overflow:hidden}" +
    "html.force--consent #cm-ov{background:#1d1d16!important;opacity:.6!important}" +
    "html.force--consent #cm{text-align:center;max-width:26em}" +
    "html.force--consent #c-ttl:empty{display:none}" +
    "html.force--consent .wall-cookie{display:block;margin:0 auto .8em}" +
    "html.force--consent #c-bns{align-items:center;gap:.5rem}html.force--consent #c-bns button{flex:1;margin:0}" +
    "html.force--consent #c-bns.swap button:first-child,html.force--consent #c-bns.swap button:first-child:hover{background:transparent;text-decoration:underline}";
  document.head.appendChild(css);

  // How many visitors see the wall and how many accept: numbers per day only, nothing about the person (functions/api/consent.js)
  function count(e) { try { navigator.sendBeacon("/api/consent", JSON.stringify({ e: e })); } catch (_) {} }
  window.addEventListener("load", function () {
    setTimeout(function () {
      if (!document.documentElement.classList.contains("show--consent")) return;
      var seen = false;
      try { seen = !!sessionStorage.getItem("soab_wall"); sessionStorage.setItem("soab_wall", "1"); } catch (_) {}
      if (!seen) count("shown");
      window.addEventListener("pressidium-cookie-consent-accepted", function () {
        var cc = window.pressidiumCookieConsent, all = false;
        try { all = cc.allowedCategory("analytics") && cc.allowedCategory("targeting"); } catch (_) {}
        count(all ? "accepted" : "limited");
      }, { once: true });
    }, 800);
  });
})();
