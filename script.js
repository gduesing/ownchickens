const CONFIG = window.OWN_CHICKENS_CONFIG || {};
const navToggle = document.querySelector(".nav-toggle");
const mainNav = document.querySelector("#mainNav");

/* ---------- Mobile navigation ---------- */

if (navToggle && mainNav) {
  navToggle.addEventListener("click", () => {
    const isOpen = mainNav.classList.toggle("is-open");
    navToggle.setAttribute("aria-expanded", String(isOpen));
  });

  mainNav.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) {
      mainNav.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!mainNav.classList.contains("is-open")) return;
    mainNav.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.focus();
  });
}

/* ---------- Affiliate-ready Amazon links ----------
 * Links marked data-amazon-search="chicken feeder" are plain Amazon searches.
 * When affiliates.amazonTag is set in site-config.js the tag is appended and
 * the link is marked rel="sponsored". Links marked data-amazon-product go to one
 * product page and get the same tag. zip-lookup.js calls this again for its results.
 */

function setupAmazonLinks(root = document) {
  const tag = ((CONFIG.affiliates || {}).amazonTag || "").trim();
  root.querySelectorAll("a[data-amazon-product]").forEach((link) => {
    if (!tag) return;
    const url = new URL(link.href);
    url.searchParams.set("tag", tag);
    link.href = url.toString();
    link.rel = "sponsored noopener";
  });
  root.querySelectorAll("a[data-amazon-search]").forEach((link) => {
    const url = new URL("https://www.amazon.com/s");
    url.searchParams.set("k", link.dataset.amazonSearch);
    if (tag) {
      url.searchParams.set("tag", tag);
      link.rel = "sponsored noopener";
    }
    link.href = url.toString();
  });
}

/* ---------- Privacy-friendly analytics (off until configured) ---------- */

function setupAnalytics() {
  const analytics = CONFIG.analytics || {};
  if (!analytics.provider || !analytics.scriptSrc) {
    return;
  }
  const script = document.createElement("script");
  script.src = analytics.scriptSrc;
  script.defer = true;
  if (analytics.provider === "plausible") {
    script.dataset.domain = analytics.domain;
  } else if (analytics.provider === "goatcounter") {
    script.async = true;
    script.dataset.goatcounter = analytics.goatcounterEndpoint;
  } else if (analytics.provider === "cloudflare") {
    script.dataset.cfBeacon = JSON.stringify({ token: analytics.cloudflareToken });
  }
  document.head.append(script);
}

/* ---------- GoatCounter events ----------
 * Page visits are counted by the GoatCounter tag in each page's head.
 * These extra events use the same call as the ZIP lookup in zip-lookup.js:
 * a fixed path and title, with event: true. The events themselves are not
 * saved in the browser, and nothing the visitor typed is included (no ZIP
 * code, city, flock size, email, or license key).
 * A click on the ZIP result link to starter.html uses starter-click-zip.
 * No other starter link is counted.
 * A premium buy click uses premium-buy. A premium unlock click uses
 * premium-unlock. The license key is not part of either event.
 * The one thing this site writes to local storage is a buyer's license key
 * after a successful unlock (ownchickens.premiumLicenseKey in seasonal-jobs.js).
 * That is separate from these events. See privacy.html.
 * GoatCounter also sends the current page's query string as q. These events
 * clear q so a ?zip= in the URL is not stored with them. seasonal-jobs.js
 * removes ?key= before the GoatCounter tag runs, so a license key in the
 * address bar is not part of the page view either.
 * If count.js is still loading, wait for it once. If it never loads, skip.
 */

function countGoatcounterEvent(path, title) {
  const payload = { path: path, title: title, event: true };
  let sent = false;
  const send = () => {
    if (sent) return true;
    if (!(window.goatcounter && window.goatcounter.count)) return false;
    sent = true;
    const counter = window.goatcounter;
    const original = counter.get_data;
    if (typeof original === "function") {
      counter.get_data = function (vars) {
        const data = original.call(counter, vars);
        if (data && vars && vars.event) data.q = "";
        return data;
      };
    }
    try {
      counter.count(payload);
    } finally {
      if (typeof original === "function") counter.get_data = original;
    }
    return true;
  };
  if (send()) return;
  const script = document.querySelector("script[data-goatcounter]");
  if (script && typeof script.addEventListener === "function") {
    script.addEventListener("load", send, { once: true });
  }
  window.setTimeout(send, 0);
}

function pageFileFromHref(href, pageOrigin) {
  if (!href) return "";
  const trimmed = String(href).trim();
  if (!trimmed || /^(#|mailto:|tel:|javascript:)/i.test(trimmed)) return "";
  if (trimmed.startsWith("//")) return "";
  let path = trimmed;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    let url;
    try {
      url = new URL(trimmed);
    } catch (err) {
      return "";
    }
    if (!pageOrigin || url.origin !== pageOrigin) return "";
    path = url.pathname;
  }
  return path.split("#")[0].split("?")[0].split("/").pop().toLowerCase();
}

function isStarterHref(href, pageOrigin) {
  return pageFileFromHref(href, pageOrigin) === "starter.html";
}

function starterClickEvent(href, _pagePath, inZipResults, pageOrigin) {
  if (!isStarterHref(href, pageOrigin) || !inZipResults) return null;
  return { path: "starter-click-zip", title: "Starter link from ZIP results" };
}

function checklistDownloadEvent(pagePath) {
  if (!/(^|\/)checklist\.html$/i.test(pagePath || "")) return null;
  return { path: "checklist-download", title: "Checklist download" };
}

function premiumClickEvent(target) {
  if (!target || typeof target.closest !== "function") return null;
  const control = target.closest("[data-premium]");
  if (!control) return null;
  const kind = control.getAttribute("data-premium");
  if (kind === "buy") return { path: "premium-buy", title: "Premium buy click" };
  if (kind === "unlock") return { path: "premium-unlock", title: "Premium unlock click" };
  return null;
}

function onCountedLinkClick(event) {
  const target = event.target;
  if (!target || typeof target.closest !== "function") return;
  const premium = premiumClickEvent(target);
  if (premium) {
    countGoatcounterEvent(premium.path, premium.title);
    return;
  }
  const link = target.closest("a");
  if (!link) return;
  const href = link.getAttribute("href");
  const pagePath = window.location.pathname || "";
  const inZipResults = Boolean(link.closest("#zipResults"));
  const pageOrigin = window.location.origin || "";
  const info = starterClickEvent(href, pagePath, inZipResults, pageOrigin);
  if (!info) return;
  countGoatcounterEvent(info.path, info.title);
}

document.addEventListener("click", onCountedLinkClick);

/* ---------- Print buttons ----------
 * checklist.html's only save control is [data-print] ("Print this checklist").
 * The browser print dialog is how visitors save a PDF. Count that click only
 * on the checklist page.
 */

document.querySelectorAll("[data-print]").forEach((button) => {
  button.addEventListener("click", () => {
    const download = checklistDownloadEvent(window.location.pathname || "");
    if (download) countGoatcounterEvent(download.path, download.title);
    window.print();
  });
});

/* "Report a correction" opens the Google Form, prefilled with data-correction
 * (a city like "Madison, WI", or the page name when the link is not for one
 * city) and the page's canonical URL. Built on click so every page uses the
 * same fields. zip-lookup.js calls correctionFormUrl for verified ZIP results.
 * A configured corrections.email still switches the button to mailto. */

function encodePrefill(value) {
  return encodeURIComponent(value).replace(/%20/g, "+").replace(/%2C/gi, ",").replace(/%3A/gi, ":").replace(/%2F/gi, "/");
}

function correctionFormUrl(city, pageUrl) {
  const corrections = CONFIG.corrections || {};
  const base = corrections.formUrl || "https://docs.google.com/forms/d/e/1FAIpQLSfeKAgc_Ygk5JD1HukCmLEK2rX2bShZrj4eB3xPDtbqC4N3iA/viewform";
  const cityField = corrections.cityField || "entry.2005206954";
  const pageField = corrections.pageField || "entry.921637805";
  return `${base}?usp=pp_url&${cityField}=${encodePrefill(city)}&${pageField}=${encodePrefill(pageUrl)}`;
}

function livePageUrl() {
  const canonical = document.querySelector('link[rel="canonical"]');
  const href = canonical && canonical.getAttribute("href");
  if (href) return href;
  return window.location.href.split("#")[0];
}

function setupCorrectionLinks() {
  const email = ((CONFIG.corrections || {}).email || "").trim();
  document.querySelectorAll("a[data-correction]").forEach((link) => {
    const apply = () => {
      if (email) {
        link.href = `mailto:${email}?subject=${encodeURIComponent(`Law correction: ${link.dataset.correction}`)}`;
        link.removeAttribute("target");
        return;
      }
      link.href = correctionFormUrl(link.dataset.correction || "", livePageUrl());
      link.target = "_blank";
      if (!link.rel) link.rel = "noopener";
    };
    apply();
    link.addEventListener("click", apply);
  });
}

setupCorrectionLinks();
setupAmazonLinks();
setupAnalytics();

// Verified-city filter on laws.html: filters by city name and opens matching states.
(function () {
  var input = document.getElementById("cityFilter");
  if (!input) return;
  var groups = Array.prototype.slice.call(document.querySelectorAll(".state-group"));
  var status = document.getElementById("cityFilterStatus");
  var empty = document.getElementById("cityFilterEmpty");
  var initialOpen = groups.map(function (g) { return g.open; });
  var defaultStatus = status ? status.textContent : "";
  input.addEventListener("input", function () {
    var q = input.value.trim().toLowerCase();
    var total = 0, states = 0;
    groups.forEach(function (g, i) {
      var n = 0;
      g.querySelectorAll("li[data-city]").forEach(function (li) {
        var hit = !q || li.getAttribute("data-city").indexOf(q) !== -1;
        li.hidden = !hit;
        if (hit) n++;
      });
      g.hidden = n === 0;
      g.open = q ? n > 0 : initialOpen[i];
      if (n) { total += n; states++; }
    });
    if (empty) empty.hidden = total > 0;
    if (status) status.textContent = q ? total + (total === 1 ? " city" : " cities") + " in " + states + (states === 1 ? " state" : " states") : defaultStatus;
  });
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    countGoatcounterEvent: countGoatcounterEvent,
    isStarterHref: isStarterHref,
    starterClickEvent: starterClickEvent,
    checklistDownloadEvent: checklistDownloadEvent,
    premiumClickEvent: premiumClickEvent,
  };
}
