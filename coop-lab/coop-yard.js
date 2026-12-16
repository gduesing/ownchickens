// Coop builder: "Your yard".
// Enter a ZIP and answer a few questions about the lot, and the 3D view
// draws your house, the neighbors' houses, the lot lines and a green area
// where your city's rules let the coop go. The coop and run are placed in
// that area, and the hen slider stops at the local limit.
//
// The rules come from data/coop-rules.json, which tools/build_coop_rules.py
// builds from the site's local laws data. Every number there keeps the
// sentence it came from, and the panel shows those sentences. ZIPs outside
// the cities we track get typical numbers, labeled as such.
//
// One unit is one foot. In lot coordinates u runs across the lot (0 is the
// middle) and v runs from the street (0) to the back lot line (D).

import { THREE, mat, box, makeLabel } from "./engine.js";

const $ = (id) => document.getElementById(id);
const ACRE = 43560;

/* ------------------------------------------------------------------ */
/* Questions                                                           */
/* ------------------------------------------------------------------ */

export const LOTS = {
  small: { w: 40, d: 110, label: "Small city lot", detail: "40 x 110 ft", noun: "small city lot" },
  typical: { w: 60, d: 130, label: "Typical", detail: "60 x 130 ft", noun: "typical lot" },
  large: { w: 80, d: 150, label: "Large", detail: "80 x 150 ft", noun: "large lot" },
  half: { w: 99, d: 220, label: "About ½ acre", detail: "99 x 220 ft", noun: "half-acre lot" },
  acre: { w: 150, d: 291, label: "1 acre", detail: "150 x 291 ft", noun: "1-acre lot" },
};

const HOUSE = {
  front: { label: "Near the street" },
  middle: { label: "Middle of the lot" },
  back: { label: "Toward the back" },
};

const GAPS = {
  close: { side: 5, rear: 15, label: "Close (5 ft)" },
  typical: { side: 10, rear: 30, label: "Typical (10 ft)" },
  far: { side: 25, rear: 50, label: "Far (25 ft)" },
};

const RENT = {
  own: { label: "I own it" },
  rent: { label: "I rent" },
};

const QUESTIONS = [
  { key: "lot", name: "Lot size", options: LOTS, note: (v) => `${LOTS[v].detail}, about ${sqft(LOTS[v].w * LOTS[v].d)} sq ft.` },
  { key: "house", name: "Where your house sits", options: HOUSE },
  { key: "gap", name: "Neighbors' houses from your lot lines", options: GAPS },
  { key: "rent", name: "Your home", options: RENT },
];

const sqft = (n) => Math.round(n).toLocaleString("en-US");
const ftText = (n) => `${Number.isInteger(n) ? n : n.toFixed(1)} ft`;

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

let dataPromise = null;
function loadRules() {
  if (!dataPromise) {
    dataPromise = fetch("../data/coop-rules.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return dataPromise;
}

const norm = (v) =>
  String(v || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^st /, "saint ")
    .replace(/^city of /, "");

async function placesForZip(zip) {
  try {
    const r = await fetch(`https://api.zippopotam.us/us/${zip}`);
    if (!r.ok) return [];
    const data = await r.json();
    return (data.places || []).map((p) => ({ city: p["place name"], state: p["state abbreviation"] }));
  } catch (err) {
    return [];
  }
}

async function lookup(zip) {
  const data = await loadRules();
  if (!data) return { error: "We couldn't load the rules just now. Try again in a moment." };
  const found = data.cities.filter((c) => c.zips.includes(zip));
  let places = [];
  if (!found.length) {
    places = await placesForZip(zip);
    places.forEach((p) => {
      data.cities
        .filter((c) => c.state === p.state && c.names.map(norm).includes(norm(p.city)))
        .forEach((c) => {
          if (!found.includes(c)) found.push(c);
        });
    });
  }
  return { data, found, place: places[0] || null };
}

// Hens allowed on a lot of this size: a number, null (no cap stated) or 0.
export function hensFor(city, lotSqft) {
  const h = city.hens;
  if (!h.tiers) return h.max;
  let tier = h.tiers[0];
  h.tiers.forEach((t) => {
    if (lotSqft >= t.minSqft) tier = t;
  });
  if (tier.perAcre) {
    const n = Math.floor((lotSqft / ACRE) * tier.perAcre);
    return tier.cap ? Math.min(tier.cap, n) : n;
  }
  return tier.hens;
}

// The numbers the yard is drawn from, with where each came from.
export function activeRules(state) {
  const c = state.city;
  const lot = LOTS[state.ans.lot];
  const lotSqft = lot.w * lot.d;
  if (!c) {
    const f = state.data.fallback;
    return {
      typical: true,
      name: state.place ? `${state.place.city}, ${state.place.state}` : `ZIP ${state.zip}`,
      hens: f.hens,
      roosters: "unclear",
      permit: "unclear",
      nb: { ft: f.nb, typical: true },
      line: { ft: f.line, typical: true },
      rear: null,
      own: { ft: 4, ours: true },
      yard: { rule: "rear", typical: true },
      closer: false,
      owner: false,
      lotSqft,
    };
  }
  return {
    typical: false,
    name: `${c.city}, ${c.state}`,
    hens: hensFor(c, lotSqft),
    roosters: c.roosters.rule,
    permit: c.permit.rule,
    nb: c.nb ? { ft: c.nb.ft } : null,
    line: c.line ? { ft: c.line.ft } : { ft: 3, ours: true },
    rear: c.rear ? { ft: c.rear.ft } : null,
    own: c.own ? { ft: c.own.ft } : { ft: 4, ours: true },
    yard: c.yard?.rule ? { rule: c.yard.rule } : { rule: "notFront", ours: true },
    closer: !!c.closer,
    owner: !!c.owner,
    lotSqft,
  };
}

/* ------------------------------------------------------------------ */
/* The yard: houses, lines and where the coop may go                   */
/* ------------------------------------------------------------------ */

function rectDist(u, v, r) {
  const du = Math.max(r.u0 - u, 0, u - r.u1);
  const dv = Math.max(r.v0 - v, 0, v - r.v1);
  return Math.hypot(du, dv);
}

export function layout(ans) {
  const lot = LOTS[ans.lot];
  const W = lot.w;
  const D = lot.d;
  const side = Math.max(5, Math.round(W * 0.12));
  const hw = Math.min(56, W - 2 * side);
  const hd = 30;
  const front = ans.house === "front" ? 20 : ans.house === "middle" ? Math.round((D - hd) / 2) : Math.max(20, D - hd - 22);
  const house = { u0: -hw / 2, u1: hw / 2, v0: front, v1: front + hd };
  const g = GAPS[ans.gap];
  const nw = 36;
  const neighbors = [
    { u0: W / 2 + g.side, u1: W / 2 + g.side + nw, v0: 25, v1: 55, label: "Neighbor's house" },
    { u0: -W / 2 - g.side - nw, u1: -W / 2 - g.side, v0: 25, v1: 55, label: "Neighbor's house" },
    { u0: -22, u1: 22, v0: D + g.rear, v1: D + g.rear + 30, label: "Neighbor's house" },
  ];
  return { W, D, house, neighbors };
}

export function zone(rules, lay) {
  const { W, D, house, neighbors } = lay;
  const side = rules.line.ft;
  const back = rules.rear ? rules.rear.ft : side;
  const nb = rules.nb ? rules.nb.ft : 0;
  const own = rules.own.ft;
  const minV = rules.yard.rule === "rear" ? house.v1 : house.v0;
  const grid = new Uint8Array(W * D);
  for (let j = 0; j < D; j++) {
    const v = j + 0.5;
    for (let i = 0; i < W; i++) {
      const u = -W / 2 + i + 0.5;
      let ok = Math.abs(u) <= W / 2 - side && v <= D - back && v >= minV;
      if (ok) {
        const dOwn = rectDist(u, v, house);
        ok = dOwn >= own;
        if (ok && (nb || rules.closer)) {
          const dN = Math.min(...neighbors.map((n) => rectDist(u, v, n)));
          if (dN < nb) ok = false;
          if (rules.closer && dOwn >= dN) ok = false;
        }
      }
      grid[j * W + i] = ok ? 1 : 0;
    }
  }
  return grid;
}

// Where the coop and run fit, preferring a spot with room around it and
// close to the house. fp is the footprint size in feet: { l, w }.
export function place(grid, lay, fp) {
  const { W, D, house } = lay;
  const S = new Int32Array((W + 1) * (D + 1));
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      S[(j + 1) * (W + 1) + i + 1] = grid[j * W + i] + S[j * (W + 1) + i + 1] + S[(j + 1) * (W + 1) + i] - S[j * (W + 1) + i];
    }
  }
  const all = (i0, j0, a, b) => {
    if (i0 < 0 || j0 < 0 || i0 + a > W || j0 + b > D) return false;
    const s = S[(j0 + b) * (W + 1) + i0 + a] - S[j0 * (W + 1) + i0 + a] - S[(j0 + b) * (W + 1) + i0] + S[j0 * (W + 1) + i0];
    return s === a * b;
  };
  const hu = (house.u0 + house.u1) / 2;
  let best = null;
  [0, 1].forEach((rot) => {
    const a = Math.ceil(rot ? fp.w : fp.l);
    const b = Math.ceil(rot ? fp.l : fp.w);
    for (let j0 = 0; j0 + b <= D; j0++) {
      for (let i0 = 0; i0 + a <= W; i0++) {
        if (!all(i0, j0, a, b)) continue;
        const cu = -W / 2 + i0 + a / 2;
        const cv = j0 + b / 2;
        let score = -Math.hypot(cu - hu, cv - house.v1) * 0.05;
        if (all(i0 - 3, j0 - 3, a + 6, b + 6)) score += 4;
        if (all(i0 - 6, j0 - 6, a + 12, b + 12)) score += 2;
        if (rot === 0) score += 0.2;
        if (!best || score > best.score) best = { rot, cu, cv, score, rect: { u0: cu - a / 2, u1: cu + a / 2, v0: cv - b / 2, v1: cv + b / 2 } };
      }
    }
  });
  return best;
}

/* ------------------------------------------------------------------ */
/* 3D                                                                  */
/* ------------------------------------------------------------------ */

function makeHouse(r, color, roofColor, h = 11) {
  const g = new THREE.Group();
  const w = r.u1 - r.u0;
  const d = r.v1 - r.v0;
  const body = box(w, h, d, color, (r.u0 + r.u1) / 2, h / 2, (r.v0 + r.v1) / 2);
  g.add(body);
  // a four-sided cone turned square to the walls, then stretched to fit
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), mat(roofColor));
  roof.scale.set(w + 2, 7, d + 2);
  roof.position.set((r.u0 + r.u1) / 2, h + 3.5, (r.v0 + r.v1) / 2);
  roof.castShadow = true;
  g.add(roof);
  // a door and windows facing the street
  g.add(box(3, 7, 0.2, 0x6b4a32, (r.u0 + r.u1) / 2, 3.5, r.v0 - 0.1));
  [-0.3, 0.3].forEach((k) => g.add(box(4, 3.5, 0.2, 0xcfe0ea, (r.u0 + r.u1) / 2 + k * w, 6, r.v0 - 0.1)));
  return g;
}

function zoneMesh(grid, W, D) {
  const px = Math.max(1, Math.min(4, Math.floor(1400 / Math.max(W, D))));
  const canvas = document.createElement("canvas");
  canvas.width = W * px;
  canvas.height = D * px;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.fillStyle = "rgba(76, 175, 80, 0.55)";
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      if (grid[j * W + i]) g.fillRect(i * px, j * px, px, px);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  // the canvas runs top to bottom with v; the plane's top edge is -z
  m.position.set(0, 0.05, D / 2);
  m.renderOrder = 2;
  return m;
}

function line3(a, b, color, w = 0.35, y = 0.12) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const m = box(len, 0.12, w, color, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
  m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  m.castShadow = false;
  return m;
}

let labelScale = 1;
function label(text, u, y, v, size = 1.6, bg) {
  const l = makeLabel(text, { size: size * labelScale, bg });
  l.position.set(u, y, v);
  return l;
}

function nearest(r1, r2) {
  // closest points between two rectangles (u, v)
  const cu = (a0, a1, b0, b1) => (a1 < b0 ? [a1, b0] : b1 < a0 ? [a0, b1] : [Math.max(a0, b0), Math.max(a0, b0)]);
  const [u1, u2] = cu(r1.u0, r1.u1, r2.u0, r2.u1);
  const [v1, v2] = cu(r1.v0, r1.v1, r2.v0, r2.v1);
  return { a: [u1, v1], b: [u2, v2], d: Math.hypot(u2 - u1, v2 - v1) };
}

export function buildYard3D(view) {
  const { lay, grid, spot, rules, fpRect } = view;
  const { W, D, house, neighbors } = lay;
  const g = new THREE.Group();
  g.name = "yard";
  labelScale = Math.max(1, Math.max(W, D) / 110);

  // street and sidewalk
  g.add(box(W + 160, 0.1, 22, 0x8a8f8c, 0, 0.03, -18));
  g.add(box(W + 160, 0.14, 5, 0xd3d1c8, 0, 0.05, -4));
  g.add(label("Street", 0, 2, -18, 1.8));

  // your lot lines (white), dashed along the street
  const white = 0xf6f3ea;
  g.add(line3([-W / 2, 0], [-W / 2, D], white));
  g.add(line3([W / 2, 0], [W / 2, D], white));
  g.add(line3([-W / 2, D], [W / 2, D], white));
  for (let u = -W / 2; u < W / 2; u += 6) g.add(line3([u, 0], [Math.min(u + 3, W / 2), 0], white));
  [[-W / 2, 0], [W / 2, 0], [-W / 2, D], [W / 2, D]].forEach(([u, v]) => g.add(box(0.4, 1.6, 0.4, 0xe8763a, u, 0.8, v)));

  const zm = zoneMesh(grid, W, D);
  if (zm) g.add(zm);

  g.add(makeHouse(house, 0xe8dcc3, 0x7d5a46));
  g.add(label("Your house", (house.u0 + house.u1) / 2, 22, (house.v0 + house.v1) / 2, 2));
  neighbors.forEach((n) => {
    g.add(makeHouse(n, 0xc9ccc4, 0x5d6660));
    g.add(label(n.label, (n.u0 + n.u1) / 2, 22, (n.v0 + n.v1) / 2, 1.8));
  });

  // measure from the coop to what limits it
  const marks = [];
  if (spot && rules.nb) {
    const best = neighbors.map((n) => nearest(fpRect, n)).sort((a, b) => a.d - b.d)[0];
    marks.push({ ...best, text: `${Math.round(best.d)} ft to the nearest neighbor's house (rule: ${ftText(rules.nb.ft)})` });
  }
  if (spot) {
    const lines = [
      { a: [fpRect.u0, (fpRect.v0 + fpRect.v1) / 2], b: [-W / 2, (fpRect.v0 + fpRect.v1) / 2] },
      { a: [fpRect.u1, (fpRect.v0 + fpRect.v1) / 2], b: [W / 2, (fpRect.v0 + fpRect.v1) / 2] },
      { a: [(fpRect.u0 + fpRect.u1) / 2, fpRect.v1], b: [(fpRect.u0 + fpRect.u1) / 2, D] },
    ].map((m) => ({ ...m, d: Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) }));
    const close = lines.sort((a, b) => a.d - b.d)[0];
    marks.push({ ...close, text: `${Math.round(close.d)} ft to your lot line (rule: ${rules.line.ours ? "not stated" : ftText(rules.line.ft)})` });
  }
  marks.forEach((m) => {
    if (m.d < 0.5) return;
    g.add(line3(m.a, m.b, 0x1f6feb, 0.25, 0.3));
    g.add(label(m.text, (m.a[0] + m.b[0]) / 2, 3, (m.a[1] + m.b[1]) / 2, 1.1));
  });

  if (!spot) {
    // show the footprint where we tried it, outlined in red
    const r = fpRect;
    const red = 0xd64545;
    g.add(line3([r.u0, r.v0], [r.u1, r.v0], red, 0.4, 0.2));
    g.add(line3([r.u0, r.v1], [r.u1, r.v1], red, 0.4, 0.2));
    g.add(line3([r.u0, r.v0], [r.u0, r.v1], red, 0.4, 0.2));
    g.add(line3([r.u1, r.v0], [r.u1, r.v1], red, 0.4, 0.2));
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

const ROOSTER_TEXT = { no: "Not allowed", yes: "Allowed", limited: "Allowed in some cases", unclear: "Not stated; ask your city" };
const PERMIT_TEXT = { yes: "Needed", no: "No chicken permit stated", sometimes: "Needed in some cases", unclear: "Ask your city" };
const YARD_TEXT = { rear: "Back yard only", rearOrSide: "Back or side yard", notFront: "Not in the front yard" };

function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text != null) e.textContent = text;
  return e;
}

function hensText(rules) {
  if (rules.hens === 0) return "Not allowed here";
  if (rules.hens == null) return "No number stated";
  return `Up to ${rules.hens}`;
}

export function initYard({ lab, onChange }) {
  const state = {
    data: null,
    zip: "",
    city: null,
    place: null,
    choices: [],
    active: false,
    ans: { lot: "typical", house: "front", gap: "typical", rent: "own" },
    group: null,
    view: null,
  };

  /* ----- questions ----- */
  const qList = $("yardQuestions");
  function renderQuestions() {
    qList.innerHTML = "";
    QUESTIONS.forEach((q) => {
      const li = el("li", { class: "lab-ctl-choice", "data-yard": q.key });
      const name = el("span", { class: "lab-ctl-name", id: `yq-${q.key}` }, q.name);
      const seg = el("div", { class: "lab-seg", role: "radiogroup", "aria-labelledby": `yq-${q.key}` });
      const keys = Object.keys(q.options);
      keys.forEach((k, i) => {
        const b = el("button", { type: "button", role: "radio", "data-value": k, "data-lab-lock": "" }, q.options[k].label);
        const on = state.ans[q.key] === k;
        b.setAttribute("aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
        b.addEventListener("click", () => setAnswer(q.key, k));
        b.addEventListener("keydown", (e) => {
          let j = null;
          if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % keys.length;
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + keys.length) % keys.length;
          if (j === null) return;
          e.preventDefault();
          setAnswer(q.key, keys[j]);
          qList.querySelector(`[data-yard="${q.key}"] [data-value="${keys[j]}"]`)?.focus();
        });
        seg.append(b);
      });
      li.append(name, seg);
      if (q.note) li.append(el("span", { class: "lab-ctl-note" }, q.note(state.ans[q.key])));
      qList.append(li);
    });
  }

  function setAnswer(key, value) {
    if (lab.state.busy) return;
    state.ans[key] = value;
    renderQuestions();
    showRules();
    onChange("answer");
  }

  /* ----- rules card ----- */
  function rulesRows(rules) {
    const rows = [
      ["Hens", rules.hens === 0 ? "Not allowed on this lot" : hensText(rules) + (rules.hens ? ` on a ${LOTS[state.ans.lot].noun}` : "")],
      ["Roosters", ROOSTER_TEXT[rules.roosters]],
      ["Permit", PERMIT_TEXT[rules.permit]],
      ["From a neighbor's house", rules.nb ? `${ftText(rules.nb.ft)} or more` : "No distance stated"],
      ["From your lot lines", rules.line.ours ? "Not stated (we used 3 ft)" : rules.rear ? `${ftText(rules.line.ft)} side, ${ftText(rules.rear.ft)} back` : `${ftText(rules.line.ft)} or more`],
      ["From your house", rules.own.ours ? "Not stated (we used 4 ft)" : `${ftText(rules.own.ft)} or more`],
      ["Where in the yard", rules.yard.ours ? "Not stated (we kept it out of the front yard)" : YARD_TEXT[rules.yard.rule]],
    ];
    if (rules.closer) rows.push(["Also", "Closer to your house than to a neighbor's"]);
    if (rules.owner) rows.push(["Who can keep them", "Owners who live there"]);
    return rows;
  }

  function sourceItems(c) {
    const items = [];
    const add = (what, src, note) => src && items.push({ what, src, note });
    add("Hens", c.hens.src, c.hens.note);
    add("Roosters", c.roosters.src);
    add("Permit", c.permit.src);
    add("Neighbor's house", c.nb?.src, c.nb?.note);
    add("Lot lines", c.line?.src, c.line?.note);
    add("Back lot line", c.rear?.src, c.rear?.note);
    add("Your house", c.own?.src, c.own?.note);
    add("Where in the yard", c.yard?.src, c.yard?.note);
    add("Closer to your house", c.closer?.src);
    add("Owners only", c.owner?.src);
    add("Renters", c.renters?.src);
    // the same sentence often covers several numbers: show it once
    const seen = new Map();
    items.forEach((it) => {
      if (seen.has(it.src)) seen.get(it.src).what.push(it.what);
      else seen.set(it.src, { ...it, what: [it.what], notes: [] });
      if (it.note) seen.get(it.src).notes.push(it.note);
    });
    return [...seen.values()];
  }

  function showRules() {
    const box = $("yardRules");
    box.innerHTML = "";
    if (!state.active) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const rules = activeRules(state);
    const head = el("div", { class: "lab-yard-head" });
    head.append(el("h3", {}, rules.typical ? `Typical rules for ${rules.name}` : `${rules.name} rules`));
    if (rules.typical) {
      head.append(
        el(
          "p",
          { class: "lab-small" },
          `We don't have this city's rules yet, so these are the most common numbers from the ${state.data.fallback.basis} cities we track. Check with your city or county before you build.`
        )
      );
    }
    box.append(head);
    const dl = el("dl", { class: "lab-yard-rules" });
    rulesRows(rules).forEach(([k, v]) => {
      const row = el("div");
      row.append(el("dt", {}, k), el("dd", {}, v));
      dl.append(row);
    });
    box.append(dl);
    if (state.city) {
      const c = state.city;
      const notes = [c.hens.note, c.nb?.note, c.line?.note, c.own?.note, c.yard?.note].filter(Boolean);
      if (notes.length) {
        const ul = el("ul", { class: "lab-yard-notes" });
        notes.forEach((n) => ul.append(el("li", {}, n)));
        box.append(ul);
      }
      const det = el("details", { class: "lab-yard-sources" });
      det.append(el("summary", {}, "Where these numbers come from"));
      sourceItems(c).forEach((it) => {
        const p = el("p");
        p.append(el("strong", {}, `${it.what.join(", ")}: `), el("q", {}, it.src));
        det.append(p);
      });
      const more = el("p", { class: "lab-small" });
      const a = el("a", { href: `../${c.page}` }, `All of ${c.city}'s rules, with links to the city's own pages`);
      more.append(a, document.createTextNode(`. Last checked ${c.checked}.`));
      det.append(more);
      box.append(det);
    }
  }

  /* ----- ZIP ----- */
  const status = $("yardStatus");
  const pick = $("yardPick");

  function useCity(city) {
    state.city = city;
    state.active = true;
    pick.hidden = true;
    qList.hidden = false;
    $("yardClear").hidden = false;
    renderQuestions();
    showRules();
    status.textContent = city ? `Using ${city.city}, ${city.state} rules.` : "Using typical rules.";
    onChange("rules");
  }

  async function runZip(zip, preferId) {
    state.zip = zip;
    status.textContent = "Looking up your rules…";
    const res = await lookup(zip);
    if (res.error) {
      status.textContent = res.error;
      return;
    }
    state.data = res.data;
    state.place = res.place;
    const found = res.found;
    if (preferId) {
      const c = found.find((x) => x.id === preferId) || res.data.cities.find((x) => x.id === preferId && x.zips.includes(zip));
      if (c) return useCity(c);
      if (preferId === "typical") return useCity(null);
    }
    if (found.length === 1) return useCity(found[0]);
    if (!found.length) return useCity(null);
    // more than one city uses this ZIP
    status.textContent = "This ZIP covers more than one city. Which one are you in?";
    pick.innerHTML = "";
    pick.hidden = false;
    found.forEach((c) => {
      const b = el("button", { type: "button", class: "lab-chip" }, `${c.city}, ${c.state}`);
      b.addEventListener("click", () => useCity(c));
      pick.append(b);
    });
    const other = el("button", { type: "button", class: "lab-chip" }, "Somewhere else");
    other.addEventListener("click", () => useCity(null));
    pick.append(other);
  }

  $("yardForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const zip = $("yardZip").value.trim();
    if (!/^\d{5}$/.test(zip)) {
      status.textContent = "Enter a 5-digit ZIP code.";
      return;
    }
    runZip(zip);
  });

  $("yardClear").addEventListener("click", () => {
    state.active = false;
    state.city = null;
    state.zip = "";
    $("yardZip").value = "";
    qList.hidden = true;
    pick.hidden = true;
    $("yardClear").hidden = true;
    status.textContent = "";
    showRules();
    onChange("rules");
  });

  /* ----- scene ----- */
  function clear3D() {
    if (state.group) {
      lab.scene.remove(state.group);
      state.group = null;
    }
  }

  // fp: the coop and run's footprint in the builder's own coordinates
  // { x0, x1, z0, z1 }, with the coop near the origin.
  function update(fp) {
    clear3D();
    state.view = null;
    $("yardFit").textContent = "";
    $("yardFit").className = "lab-yard-fit";
    if (!state.active) return;
    const rules = activeRules(state);
    const lay = layout(state.ans);
    const grid = zone(rules, lay);
    const size = { l: fp.x1 - fp.x0, w: fp.z1 - fp.z0 };
    const spot = place(grid, lay, size);
    let rot = 0;
    let cu = 0;
    let cv = (lay.house.v1 + lay.D) / 2;
    let fpRect;
    if (spot) {
      ({ rot, cu, cv } = spot);
      fpRect = spot.rect;
    } else {
      fpRect = { u0: cu - size.l / 2, u1: cu + size.l / 2, v0: cv - size.w / 2, v1: cv + size.w / 2 };
    }
    const view = { lay, grid, spot, rules, fpRect, rot };
    const g = buildYard3D(view);
    const cx = (fp.x0 + fp.x1) / 2;
    const cz = (fp.z0 + fp.z1) / 2;
    if (rot) {
      g.rotation.y = Math.PI / 2;
      g.position.set(cx - cv, 0, cz + cu);
    } else {
      g.position.set(cx - cu, 0, cz - cv);
    }
    lab.scene.add(g);
    state.group = g;
    state.view = view;
    const fit = $("yardFit");
    const green = grid.some((x) => x);
    if (spot) {
      fit.textContent = "Your coop and run fit in the green area, where these rules allow a coop.";
      fit.classList.add("is-good");
    } else if (!green) {
      fit.textContent = "Nowhere on this lot meets every distance. A different lot size or house position may open up room, or ask your city about exceptions.";
      fit.classList.add("is-bad");
    } else {
      fit.textContent = "Your coop and run don't fit in the green area. Try a smaller run or coop in the Build tab.";
      fit.classList.add("is-bad");
    }
  }

  // the middle of the lot, how far to stand back and which way the street is
  function lotView() {
    if (!state.group || !state.view) return null;
    const { W, D } = state.view.lay;
    state.group.updateMatrixWorld(true);
    const c = state.group.localToWorld(new THREE.Vector3(0, 0, D / 2));
    const theta = state.view.rot ? -Math.PI / 2 + 0.35 : Math.PI - 0.35;
    const far = Math.hypot(c.x, c.z) + Math.max(W, D) / 2 + 80;
    return { target: [c.x, 4, c.z], radius: Math.max(W, D) * 1.15 + 25, theta, phi: 0.92, extent: far };
  }

  /* ----- checks for the Check tab ----- */
  function checks(v) {
    if (!state.active) return [];
    const rules = activeRules(state);
    const out = [];
    const where = rules.typical ? "Typical rules" : rules.name.split(",")[0];
    const whose = where.endsWith("s") ? `${where}'` : `${where}'s`;
    if (rules.typical) {
      out.push({ tone: "warn", title: "Check your local rules", text: `We don't have rules for ${rules.name} yet, so the yard uses typical numbers. Call your city or county before you build.` });
    }
    if (rules.hens === 0) {
      out.push({ tone: "bad", title: "Chickens not allowed", text: `${whose} rules don't allow chickens on a lot like this. See the Your yard tab for why.` });
    } else if (rules.hens != null && v.hens > rules.hens) {
      out.push({ tone: "bad", title: "Over the hen limit", text: `${where} allows up to ${rules.hens} hens on this lot. You have ${v.hens}.` });
    } else if (rules.hens != null) {
      out.push({ tone: "good", title: "Within the hen limit", text: `${v.hens} of ${rules.hens} hens allowed${rules.typical ? " (typical limit)" : ""}.` });
    }
    const view = state.view;
    if (view) {
      if (view.spot) out.push({ tone: "good", title: "Fits your yard", text: "The coop and run sit inside the area your rules allow." });
      else out.push({ tone: "bad", title: "Doesn't fit your yard", text: "No spot on this lot meets every distance with this coop and run." });
    }
    if (rules.permit === "yes") out.push({ tone: "warn", title: "Get a permit first", text: `${where} needs a permit or license before you get hens. The Your yard tab has the details.` });
    else if (rules.permit === "sometimes") out.push({ tone: "warn", title: "A permit may be needed", text: `${where} needs a permit in some cases. The Your yard tab says when.` });
    if (rules.roosters === "no") out.push({ tone: "", title: "No roosters", text: `${where} doesn't allow roosters, so buy sexed pullets.` });
    if (state.ans.rent === "rent") {
      if (rules.owner) out.push({ tone: "bad", title: "Owners only", text: `${where} only lets owners who live there keep chickens.` });
      else {
        const said = state.city?.renters ? `${whose} rules ask renters for the owner's written OK.` : "Get your landlord's OK in writing before you build.";
        out.push({ tone: "warn", title: "Ask your landlord", text: said });
      }
    }
    return out;
  }

  /* ----- share link ----- */
  function writeParams(params) {
    if (!state.active) return;
    params.set("zip", state.zip);
    params.set("city", state.city ? state.city.id : "typical");
    Object.entries(state.ans).forEach(([k, val]) => params.set(`y${k}`, val));
  }

  async function readParams(params) {
    Object.keys(state.ans).forEach((k) => {
      const val = params.get(`y${k}`);
      const q = QUESTIONS.find((x) => x.key === k);
      if (val && q.options[val]) state.ans[k] = val;
    });
    const zip = params.get("zip");
    if (zip && /^\d{5}$/.test(zip)) {
      $("yardZip").value = zip;
      await runZip(zip, params.get("city"));
    }
  }

  return {
    update,
    checks,
    writeParams,
    readParams,
    lotView,
    hensCap: () => (state.active ? activeRules(state).hens : null),
    get active() {
      return state.active;
    },
  };
}
