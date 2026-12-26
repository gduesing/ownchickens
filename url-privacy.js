/*
 * Keep ZIP codes out of the address bar before analytics run.
 * GoatCounter records location.search as q. zip-lookup.js and planner.js
 * read window.OWN_CHICKENS_ZIP after this file removes ?zip=.
 */
(function () {
  try {
    var url = new URL(window.location.href);
    var raw = (url.searchParams.get("zip") || "").trim();
    var zip = raw.replace(/-\d{4}$/, "");
    if (/^\d{5}$/.test(zip)) window.OWN_CHICKENS_ZIP = zip;
    if (!url.searchParams.has("zip")) return;
    url.searchParams.delete("zip");
    var next = url.pathname + url.search + url.hash;
    window.history.replaceState(null, "", next);
  } catch (err) {
    /* the lookup still works from the form */
  }
})();
