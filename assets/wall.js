// Cookie wall (Kriton, 22 Dec 2026): the site cannot be used until the visitor clicks "Accept all".
// It changes the settings of the cookie banner before the banner starts: the page is covered, there is no
// "Accept necessary" button and no settings link. Loaded on every page except the cookie, privacy and terms pages,
// which must stay readable. Search engines never see the banner (hide_from_bots), so they are not blocked.
// To switch the wall off: remove the <script src="/assets/wall.js"> line from the pages (or empty this file).
(function () {
  var d = window.pressidiumCCClientDetails;
  if (!d || !d.settings) return;
  var s = d.settings;
  s.force_consent = true;
  s.cookie_domain = location.hostname; // so the choice is also remembered on previews and staging
  s.gui_options = s.gui_options || {};
  s.gui_options.consent_modal = { layout: "box", position: "middle center", transition: "zoom", swap_buttons: false };
  Object.keys(s.languages || {}).forEach(function (k) {
    var m = s.languages[k].consent_modal;
    if (!m) return;
    m.title = "Cookies";
    m.description = 'We use cookies to run this site, to measure traffic and to show you relevant ads. To continue, please accept them. <a href="/cookie-policy/" class="cc-link">Cookie policy</a>';
    m.primary_btn = { text: "Accept all", role: "accept_all" };
    delete m.secondary_btn;
  });
  if (d.additional_options && d.additional_options.floating_button) d.additional_options.floating_button.enabled = false;
  // Cover the page properly and stop it scrolling while the wall is up
  var css = document.createElement("style");
  css.textContent = "html.force--consent.show--consent{overflow:hidden}html.force--consent.show--consent #cm-ov{background:#1d1d16!important;opacity:.82!important;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}";
  document.head.appendChild(css);
})();
