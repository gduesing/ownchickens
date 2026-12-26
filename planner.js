// Coop and budget planner (cost-calculator.html).
//
// The ZIP results and the city law pages link here with ?zip= and ?city=.
// This fills in what the local rules decide: the hen limit, the permit note,
// and a 3D coop that keeps the city's distances. calculator.js does the
// costs. This is the one page on the site that shows the 3D coop, and
// three.js loads only when that part of the page is close to view.
//
// City rules come from data/coop-rules.json. A ZIP that isn't in it is
// turned into a city name with Zippopotam.us, like the home page lookup.
import { loadData, mountCoop } from "./coop-lab/prebuilt-coop.js";
import { hensFor } from "./coop-lab/hen-limit.js";

const $ = (id) => document.getElementById(id);
const form = $("costForm");
const zipInput = $("planZip");
const cityPick = $("planCityPick");
const citySelect = $("planCity");
const zipNote = $("planZipNote");
const hensNote = $("planHensNote");
const permitNote = $("planPermitNote");
const coopTitle = $("coopTitle");
const coopIntro = $("coopIntro");
const coopBox = $("planCoop");

const DEFAULT_ZIP_NOTE = zipNote.textContent;
const DEFAULT_TITLE = coopTitle.textContent;
const DEFAULT_INTRO = coopIntro.textContent;
// Lot sizes in square feet that the 3D yard tries, smallest first (LOTS in
// coop-lab/coop-yard.js): typical, large, half an acre, one acre.
const LOT_SQFT = [60 * 130, 80 * 150, 99 * 220, 150 * 291];

let city = null;
let hensTouched = false;
let coopNear = false;
let drawTimer = 0;
let lookupTurn = 0;

const whose = (name) => (name.endsWith("s") ? `${name}'` : `${name}'s`);
const norm = (v) =>
  String(v || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^st /, "saint ")
    .replace(/^city of /, "");

// The most hens the city allows on the smallest lot where it allows any:
// a number, null when it sets no number, or 0 when no lot up to an acre works.
function limitFor(c) {
  for (const lot of LOT_SQFT) {
    const hens = hensFor(c, lot);
    if (hens !== 0) return hens;
  }
  return 0;
}

const birds = () => Math.max(1, Math.min(30, parseInt(form.birds.value, 10) || 1));

function setHens(n) {
  if (birds() === n) return;
  form.birds.value = String(n);
  // calculator.js listens for this
  form.dispatchEvent(new Event("input", { bubbles: true }));
}

function pageLink(c, text) {
  const a = document.createElement("a");
  a.href = c.page;
  a.textContent = text;
  return a;
}

function showHensNote() {
  const limit = city ? limitFor(city) : null;
  hensNote.classList.toggle("is-over", limit != null && birds() > limit);
  if (!city) hensNote.textContent = "";
  else if (limit === 0) hensNote.textContent = `${city.city} doesn't allow hens on a typical home lot.`;
  else if (limit == null) hensNote.textContent = `The ${city.city} rules we read don't set one number.`;
  else if (birds() > limit) hensNote.textContent = `That's more than ${city.city} allows. The limit is ${limit}, so the coop is drawn for ${limit}.`;
  else hensNote.textContent = `${city.city} allows up to ${limit}.`;
  // The number above is for one lot size, so say so when it changes with the lot.
  if (city && limit && city.hens?.tiers?.length) hensNote.textContent += " It depends on your lot size, so check the city's rules.";
}

function draw() {
  if (!coopNear) return;
  if (city && limitFor(city) === 0) return;
  const drawn = city;
  mountCoop(coopBox, { city, hens: birds() })
    .then((d) => {
      // Sized to the limit, but no lot we tried has a legal spot for it.
      if (d && drawn && drawn === city && !d.spot) coopTitle.textContent = `A coop sized for ${whose(city.city)} hen limit`;
    })
    .catch(() => {});
}

function drawSoon() {
  window.clearTimeout(drawTimer);
  drawTimer = window.setTimeout(draw, 350);
}

function setCity(next) {
  city = next;
  permitNote.textContent = "";
  if (!city) {
    coopTitle.textContent = DEFAULT_TITLE;
    coopIntro.textContent = DEFAULT_INTRO;
    coopBox.hidden = false;
  } else {
    const limit = limitFor(city);
    const none = limit === 0;
    coopBox.hidden = none;
    coopTitle.textContent = none ? `No coop to plan inside ${city.city}` : `A coop that fits ${whose(city.city)} rules`;
    coopIntro.textContent = none
      ? `${city.city} doesn't allow hens on a typical home lot, so check your address before you spend anything. Outside city limits, county or township rules may be different. `
      : `Sized for your flock. In the yard view, the green area is where ${whose(city.city)} distances allow a coop. `;
    coopIntro.append(pageLink(city, `See all ${city.city} rules`), ".");
    if (city.permit?.src && !none) {
      const src = city.permit.src;
      permitNote.textContent = `${city.city}: ${src}${/[.!?]$/.test(src) ? "" : "."}${city.permit.rule === "no" ? "" : " Add any fee above."}`;
    }
    if (!hensTouched && limit) setHens(Math.min(4, limit));
  }
  showHensNote();
  draw();
}

function setUrl(zip) {
  const url = new URL(window.location.href);
  // Keep the ZIP out of the address bar. GoatCounter would otherwise store it.
  url.searchParams.delete("zip");
  if (city) url.searchParams.set("city", city.id);
  else url.searchParams.delete("city");
  try {
    history.replaceState(null, "", url.toString());
  } catch (err) {
    /* the address bar just doesn't update */
  }
}

function offerCities(found) {
  cityPick.hidden = found.length < 2;
  citySelect.replaceChildren(
    ...found.map((c) => {
      const o = document.createElement("option");
      o.value = c.id;
      o.textContent = `${c.city}, ${c.state}`;
      return o;
    })
  );
}

async function placesFor(zip) {
  const r = await fetch(`https://api.zippopotam.us/us/${zip}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error("lookup failed");
  const data = await r.json();
  return (data.places || []).map((p) => ({ city: p["place name"], state: p["state abbreviation"] }));
}

async function lookup(zip, wantedCity = "") {
  const turn = ++lookupTurn;
  const data = await loadData();
  if (turn !== lookupTurn) return;
  if (!data) {
    zipNote.textContent = "We couldn't load the city rules just now. The costs below still work.";
    return;
  }
  const found = zip ? data.cities.filter((c) => c.zips.includes(zip)) : [];
  const wanted = data.cities.find((c) => c.id === wantedCity);
  if (wanted && !found.includes(wanted)) found.unshift(wanted);
  let place = null;
  if (zip && !found.length) {
    try {
      const places = await placesFor(zip);
      if (turn !== lookupTurn) return;
      if (!places.length) {
        offerCities([]);
        setCity(null);
        setUrl("");
        zipNote.textContent = `We couldn't find ZIP code ${zip}. Check the number and try again.`;
        return;
      }
      place = places[0];
      places.forEach((p) => {
        data.cities.filter((c) => c.state === p.state && c.names.map(norm).includes(norm(p.city)) && !found.includes(c)).forEach((c) => found.push(c));
      });
    } catch (err) {
      if (turn !== lookupTurn) return;
      offerCities([]);
      setCity(null);
      zipNote.textContent = "We couldn't reach the ZIP lookup just now. The coop below uses common distances.";
      return;
    }
  }
  offerCities(found);
  // Most hens-limited city first, like the home page's starter ideas.
  const rank = (c) => limitFor(c) ?? 99;
  const pick = wanted || [...found].sort((a, b) => rank(a) - rank(b))[0] || null;
  if (pick) citySelect.value = pick.id;
  setCity(pick);
  setUrl(zip);
  if (pick) zipNote.textContent = found.length > 1 ? "This ZIP matches more than one city. Pick yours." : `Using ${pick.city}, ${pick.state} rules.`;
  else if (place) zipNote.textContent = `We haven't verified ${place.city}, ${place.state} yet. The coop below uses common distances, so check your city's rules first.`;
}

zipInput.addEventListener("input", () => {
  const zip = zipInput.value.trim();
  if (/^\d{5}$/.test(zip)) {
    lookup(zip);
  } else if (!zip) {
    lookupTurn++;
    offerCities([]);
    setCity(null);
    setUrl("");
    zipNote.textContent = DEFAULT_ZIP_NOTE;
  }
});

citySelect.addEventListener("change", async () => {
  const data = await loadData();
  setCity(data?.cities.find((c) => c.id === citySelect.value) || null);
  setUrl(zipInput.value.trim());
});

form.addEventListener("input", (event) => {
  if (event.target === form.birds) hensTouched = true;
  if (event.target === form.birds || event.target === form) {
    showHensNote();
    drawSoon();
  }
});

const start = new URLSearchParams(window.location.search);
const startZipRaw = window.OWN_CHICKENS_ZIP || start.get("zip") || "";
const startZip = /^\d{5}$/.test(startZipRaw) ? startZipRaw : "";
const startCity = start.get("city") || "";
if (startZip) zipInput.value = startZip;
const ready = startZip || startCity ? lookup(startZip, startCity) : Promise.resolve();

// Wait for the city first, so the coop isn't drawn twice.
ready.finally(() => {
  if (typeof IntersectionObserver === "undefined") {
    coopNear = true;
    draw();
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      coopNear = true;
      draw();
    },
    { rootMargin: "300px" }
  );
  io.observe(coopBox);
});
