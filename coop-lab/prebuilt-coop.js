// Coop Lab: a ready-made coop for each city we track.
//
// The ZIP lookup (zip-lookup.js) and each city law page leave an empty
// <div data-prebuilt-coop="madison-wi"></div> where the coop goes. This
// module finds those boxes, picks a flock, coop and run that fit that city's
// rules on a typical lot, and draws them in 3D: the yard, the area where the
// rules allow a coop (green), and the distances that matter.
//
// The rules are data/coop-rules.json, the same numbers the coop builder uses
// (built by tools/build_coop_rules.py from data/local-laws.json). The yard
// math is coop-yard.js, so the two never disagree. three.js only loads when
// one of these boxes is on the page, so the home page stays light.
//
// One unit is one foot.

const DATA_URL = new URL("../data/coop-rules.json", import.meta.url);
// Lots to try, smallest first. Most cities fit on the first one.
const LOT_ORDER = ["typical", "large", "half", "acre"];
const MAX_HENS = 12; // the biggest coop here holds 12
const NO_CAP_HENS = 6; // when a city sets no number
const ANSWERS = { house: "front", gap: "typical", rent: "own" };

// How each suggested breed looks in 3D. The ZIP lookup and city pages pass
// the breeds they suggest (ids from data/breeds.js) in data-breeds, and the
// flock is drawn as those breeds. Names match data/breeds.js.
export const BREED_LOOKS = {
  "rhode-island-red": { name: "Rhode Island Red", body: 0x7e2a17, wing: 0x6a2112, tail: 0x1d2420, legs: 0xd9a531, comb: 1.15 },
  "barred-rock": { name: "Barred Plymouth Rock", body: 0x55565a, barred: [0x1f2022, 0xe9e6dc], legs: 0xe2b43a, comb: 1 },
  australorp: { name: "Black Australorp", body: 0x141716, sheen: 0x10261a, legs: 0x3b3d3f, comb: 1.1 },
  "buff-orpington": { name: "Buff Orpington", body: 0xd6a04f, wing: 0xc99343, tail: 0xc28a3c, legs: 0xead2bd, comb: 0.9, size: 1.14 },
};
// Used when a box doesn't say: the beginner breeds the ZIP lookup suggests.
const DEFAULT_BREEDS = ["rhode-island-red", "barred-rock", "australorp"];

export function breedsFrom(attr) {
  const ids = String(attr || "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => BREED_LOOKS[x]);
  return ids.length ? [...new Set(ids)] : DEFAULT_BREEDS;
}

function breedName(id) {
  const list = typeof window !== "undefined" ? window.OWN_CHICKENS_BREEDS : null;
  const b = Array.isArray(list) ? list.find((x) => x.id === id) : null;
  return b?.name || BREED_LOOKS[id]?.name || id;
}

let dataPromise = null;
let libsPromise = null;

function loadData() {
  if (!dataPromise) {
    dataPromise = fetch(DATA_URL)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return dataPromise;
}

export function loadLibs() {
  if (!libsPromise) {
    libsPromise = Promise.all([import("./engine.js"), import("./models.js"), import("./coop-yard.js"), import("./builder-parts.js")]).then(
      ([engine, models, yard, parts]) => ({ engine, models, yard, parts })
    );
  }
  return libsPromise;
}

/* ------------------------------------------------------------------ */
/* Picking the coop                                                    */
/* ------------------------------------------------------------------ */

const roostIn = (c) => c.bars.reduce((s, b) => s + b.len, 0) * 12;

// The smallest coop and run that give each hen enough room.
function sizesFor(hens, parts) {
  const { COOPS, RUNS, RULES } = parts;
  const coop =
    Object.keys(COOPS).find((k) => {
      const c = COOPS[k];
      return c.w * c.d >= hens * RULES.coopSqFtPerHen && roostIn(c) >= hens * RULES.roostInPerHen;
    }) || "large";
  const run = ["small", "medium", "large"].find((k) => RUNS[k].l * RUNS[k].d >= hens * RULES.runSqFtPerHen) || "large";
  return { coop, run };
}

// The coop and run's footprint in scene coordinates: coop to the left of
// x = 0, run to the right, both centered on z = 0.
function footprint(c, r) {
  const half = Math.max(c.d, r.d) / 2 + 0.5;
  return { x0: -c.w - 0.5, x1: r.l + 0.5, z0: -half, z1: half };
}

// For one city: the lot, flock, coop and run we show, and where they sit.
// Returns null when the city doesn't allow hens on any lot we try. When
// nothing fits anywhere, returns the biggest lot tried, without a spot.
export function designFor(city, data, libs) {
  const { yard, parts } = libs;
  const { COOPS, RUNS, nestsNeeded } = parts;
  let last = null;
  for (const lot of LOT_ORDER) {
    const ans = { lot, ...ANSWERS };
    const rules = yard.activeRules({ city, ans, data, place: null, zip: "" });
    const cap = rules.hens;
    if (cap === 0) continue;
    const want = cap == null ? NO_CAP_HENS : Math.min(cap, MAX_HENS);
    // the flock the rules allow first, then smaller ones if the yard is tight
    const tries = [want, 6, 4].filter((h, i, a) => h <= want && a.indexOf(h) === i);
    const lay = yard.layout(ans);
    const grid = yard.zone(rules, lay);
    for (const hens of tries) {
      const { coop, run } = sizesFor(hens, parts);
      const c = COOPS[coop];
      const r = RUNS[run];
      const fp = footprint(c, r);
      const spot = yard.place(grid, lay, { l: fp.x1 - fp.x0, w: fp.z1 - fp.z0 });
      const d = { city, lot, ans, rules, cap, want, hens, coop, run, nests: nestsNeeded(hens), fp, lay, grid, spot, breeds: DEFAULT_BREEDS };
      if (spot) return d;
      if (!last || last.lot !== lot) last = d;
    }
  }
  return last;
}

function rectGap(a, b) {
  const du = Math.max(b.u0 - a.u1, 0, a.u0 - b.u1);
  const dv = Math.max(b.v0 - a.v1, 0, a.v0 - b.v1);
  return Math.hypot(du, dv);
}

// How far the coop and run sit from the things the rules measure from.
export function distances(d) {
  const r = d.spot?.rect;
  if (!r) return null;
  const { W, D, house, neighbors } = d.lay;
  return {
    neighbor: Math.min(...neighbors.map((n) => rectGap(r, n))),
    line: Math.min(r.u0 + W / 2, W / 2 - r.u1, D - r.v1),
    house: rectGap(r, house),
  };
}

/* ------------------------------------------------------------------ */
/* Words                                                               */
/* ------------------------------------------------------------------ */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ft = (n) => `${Math.round(n)} ft`;
const sizeText = (a, b) => `${Math.min(a, b)} x ${Math.max(a, b)} ft`;
const whose = (name) => (name.endsWith("s") ? `${name}'` : `${name}'s`);
const an = (text) => (/^(8|11|18)\b/.test(text) ? `an ${text}` : `a ${text}`);
const andList = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

const LOT_TEXT = {
  typical: "a typical 60 x 130 ft lot",
  large: "a larger 80 x 150 ft lot",
  half: "a half-acre lot (99 x 220 ft)",
  acre: "a 1-acre lot (150 x 291 ft)",
};
const YARD_TEXT = { rear: "the back yard", rearOrSide: "the back or side yard", notFront: "the side or back yard" };

export function describe(d, parts) {
  const { COOPS, RUNS } = parts;
  const city = d.city.city;
  const c = COOPS[d.coop];
  const r = RUNS[d.run];
  const rules = d.rules;
  const dist = distances(d);

  const note = d.city.hens?.note ? ` ${d.city.hens.note}` : "";
  let flock;
  if (d.cap == null) flock = `${plural(d.hens, "hen")}. ${city} doesn't set a number, so we sized it for a usual first flock.`;
  else if (d.hens === d.cap) flock = `${plural(d.hens, "hen")}, the most ${city} allows on this lot.`;
  else if (d.hens < d.want) flock = `${plural(d.hens, "hen")}. ${city} allows ${d.cap}, but a bigger coop and run don't fit the distances here.`;
  else flock = `${plural(d.hens, "hen")}. ${city} allows up to ${d.cap}; this design tops out at ${MAX_HENS}.`;
  flock += note;

  const roostFt = Math.round(roostIn(c) / 12);
  const specs = [
    ["Flock", flock],
    ["Breeds shown", `${andList(d.breeds.map(breedName))}, the beginner breeds we suggest for ${city}.`],
    ["Coop", `${sizeText(c.w, c.d)} on 2 ft legs, about ${((c.w * c.d) / d.hens).toFixed(1).replace(/\.0$/, "")} sq ft and ${Math.floor(roostIn(c) / d.hens)} inches of roost per hen (${roostFt} ft of roost).`],
    ["Nest boxes", `${d.nests}, one for every 3 to 4 hens.`],
    ["Run", `${sizeText(r.l, r.d)} with a wire roof, about ${Math.round((r.l * r.d) / d.hens)} sq ft per hen.`],
  ];

  if (dist) {
    const bits = [];
    if (rules.nb) bits.push(`${ft(dist.neighbor)} from the nearest neighbor's house (rule: ${ft(rules.nb.ft)})`);
    bits.push(`${ft(dist.line)} from your lot line (${rules.line.ours ? "no rule stated; we kept at least 3 ft" : `rule: ${ft(rules.line.ft)}`})`);
    if (!rules.own.ours) bits.push(`${ft(dist.house)} from your house (rule: ${ft(rules.own.ft)})`);
    const where = rules.yard.ours ? YARD_TEXT.notFront : YARD_TEXT[rules.yard.rule];
    specs.push(["Where it goes", `In ${where}, ${andList(bits)}.`]);
  }

  const permitSrc = d.city.permit?.src;
  if (rules.permit === "yes") specs.push(["Permit", `Needed before you get hens. ${permitSrc ? sentence(permitSrc) : ""}`.trim()]);
  else if (rules.permit === "sometimes") specs.push(["Permit", `Needed in some cases. ${permitSrc ? sentence(permitSrc) : ""}`.trim()]);
  else if (rules.permit === "no") specs.push(["Permit", "No chicken permit stated."]);
  if (rules.roosters === "no") specs.push(["Roosters", "Not allowed, so buy pullets (young hens), not straight-run chicks."]);

  const title = `${plural(d.hens, "hen")}, ${an(sizeText(c.w, c.d))} coop and ${an(sizeText(r.l, r.d))} run`;
  let fit;
  if (d.spot) {
    fit = `Shown on ${LOT_TEXT[d.lot]} with the house near the street. The green area is where ${whose(city)} distances allow a coop${d.lot !== "typical" ? "; a smaller lot doesn't leave room" : ""}.`;
  } else if (!d.grid.some((x) => x)) {
    fit =
      d.lot === "acre"
        ? `Even on ${LOT_TEXT[d.lot]}, no spot meets every one of ${whose(city)} distances, so hens likely need a bigger parcel. Ask the city about your lot.`
        : `On ${LOT_TEXT[d.lot]}, no spot meets every one of ${whose(city)} distances. A different lot or house position may open up room, so ask the city about your lot.`;
  } else {
    fit = `On ${LOT_TEXT[d.lot]}, this coop and run don't fit the area ${whose(city)} distances allow (outlined in red). A smaller run may fit; ask the city about your lot.`;
  }
  return { title, specs, fit, good: !!d.spot };
}

/* ------------------------------------------------------------------ */
/* 3D                                                                  */
/* ------------------------------------------------------------------ */

// Paint a hen as one breed. makeHen shares materials between hens of one
// color, so each hen gets its own here.
const barTextures = new Map();
function barTexture(engine, [dark, light]) {
  const key = `${dark}-${light}`;
  if (!barTextures.has(key)) {
    const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;
    const t = engine.canvasTexture(16, 64, (g, w, h) => {
      g.fillStyle = hex(light);
      g.fillRect(0, 0, w, h);
      g.fillStyle = hex(dark);
      for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 4.5);
    });
    t.repeat.set(1, 5);
    barTextures.set(key, t);
  }
  return barTextures.get(key);
}

export function dressHen(h, look, libs) {
  const { engine } = libs;
  const u = h.userData;
  const feather = (color) => {
    if (look.barred) return engine.ownMat(0xffffff, { map: barTexture(engine, look.barred) });
    return engine.ownMat(color, look.sheen ? { emissive: look.sheen, roughness: 0.55, metalness: 0.15 } : {});
  };
  u.torso.material = feather(look.body);
  u.tail.material = feather(look.tail ?? look.body);
  u.wings.forEach((w) => w.pivot.children.forEach((m) => (m.material = feather(look.wing ?? look.body))));
  const headShape = u.head.children[0];
  if (headShape) headShape.material = feather(look.body);
  const legMat = engine.mat(look.legs);
  u.legs.forEach((l) => (l.material = legMat));
  if (look.size) u.body.scale.setScalar(look.size);
  u.color = look.body;
  u.breed = look.name;
}

// Opens the builder with this coop, flock and yard already filled in.
export function builderLink(d) {
  const params = new URLSearchParams();
  const zip = (d.city.zips || [])[0];
  if (zip) {
    params.set("zip", zip);
    params.set("city", d.city.id);
  }
  Object.entries(d.ans).forEach(([k, v]) => params.set(`y${k}`, v));
  params.set("hens", String(d.hens));
  params.set("coop", d.coop);
  params.set("run", d.run);
  params.set("nests", String(d.nests));
  return `${new URL("build-your-coop.html", import.meta.url).href}#${params}`;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const makeRenderer = (THREE, canvas) => new THREE.WebGLRenderer({ canvas, antialias: true });

// newRenderer is only swapped out by tests, which have no WebGL.
export function buildScene(d, libs, canvas, newRenderer = makeRenderer) {
  const { engine, models, yard, parts } = libs;
  const { THREE, mat, COLORS, clamp, lerpAngle } = engine;
  const c = parts.COOPS[d.coop];
  const r = parts.RUNS[d.run];

  const renderer = newRenderer(THREE, canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe3e0);
  const { W, D } = d.lay;
  const extent = Math.max(W, D);
  scene.fog = new THREE.Fog(0xcfe3e0, extent * 2.2, extent * 5);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, extent * 8);

  scene.add(new THREE.HemisphereLight(0xeaf4f0, 0x5d6b3e, 1.15));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(extent * 3, 48), mat(COLORS.grass));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // the coop, with its nest boxes and roosts
  const coop = models.makeCoop({ w: c.w, d: c.d, h: c.h, floorY: 2, x: -c.w / 2, z: 0, roosts: c.bars, window: true });
  coop.setNests(d.nests, 0.45, false);
  coop.setCutaway(false);
  coop.setDoor(true);
  scene.add(coop.group);

  // the run, open to the coop's pop door
  const gap = Math.min(c.d, r.d) / 2;
  const run = models.makeRun({ x0: 0, x1: r.l, z0: -r.d / 2, z1: r.d / 2, h: 6, gapLeft: [-gap, gap] });
  scene.add(run.group);
  const waterer = models.makeWaterer();
  waterer.position.set(2.1, 0, -2);
  const feeder = models.makeFeeder();
  feeder.position.set(2.1, 0, 2);
  scene.add(waterer, feeder);

  const bounds = run.bounds;
  const hens = [];
  for (let i = 0; i < d.hens; i++) {
    const look = BREED_LOOKS[d.breeds[i % d.breeds.length]];
    const h = models.makeHen(look.body, { comb: look.comb });
    dressHen(h, look, libs);
    h.position.set(engine.rand(bounds.x0 + 1, bounds.x1), 0, engine.rand(bounds.z0, bounds.z1));
    h.rotation.y = engine.rand(0, 6);
    models.wanderIn(h, bounds);
    scene.add(h);
    hens.push(h);
  }

  // the yard, turned and moved so the footprint lands on the coop and run
  const fpRect = d.spot ? d.spot.rect : null;
  const rot = d.spot ? d.spot.rot : 0;
  let cu = 0;
  let cv = (d.lay.house.v1 + D) / 2;
  if (d.spot) ({ cu, cv } = d.spot);
  const size = { l: d.fp.x1 - d.fp.x0, w: d.fp.z1 - d.fp.z0 };
  const rect = fpRect || { u0: cu - size.l / 2, u1: cu + size.l / 2, v0: cv - size.w / 2, v1: cv + size.w / 2 };
  const g = yard.buildYard3D({ lay: d.lay, grid: d.grid, spot: d.spot, rules: d.rules, fpRect: rect, rot });
  const cx = (d.fp.x0 + d.fp.x1) / 2;
  const cz = (d.fp.z0 + d.fp.z1) / 2;
  if (rot) {
    g.rotation.y = Math.PI / 2;
    g.position.set(cx - cv, 0, cz + cu);
  } else {
    g.position.set(cx - cu, 0, cz - cv);
  }
  scene.add(g);
  g.updateMatrixWorld(true);
  const lotCenter = g.localToWorld(new THREE.Vector3(0, 0, D / 2));
  // keep the sharp shadows on the coop and run
  sun.position.set(cx + 14, 30, cz + 18);
  sun.target.position.set(cx, 0, cz);

  /* ----- camera ----- */
  const VIEWS = {
    yard: {
      target: new THREE.Vector3(lotCenter.x, 4, lotCenter.z),
      radius: extent * 1.15 + 25,
      theta: rot ? -Math.PI / 2 + 0.35 : Math.PI - 0.35,
      phi: 0.92,
    },
    coop: { target: new THREE.Vector3(cx, 2.6, cz), radius: Math.max(22, (d.fp.x1 - d.fp.x0) * 1.5), theta: 0.55, phi: 1.06 },
  };
  const view = { target: VIEWS.yard.target.clone(), radius: VIEWS.yard.radius, theta: VIEWS.yard.theta, phi: VIEWS.yard.phi };
  const minR = 6;
  const maxR = extent * 2.4 + 40;
  let flight = null;

  function applyView() {
    view.phi = clamp(view.phi, 0.15, 1.45);
    view.radius = clamp(view.radius, minR, maxR);
    const s = Math.sin(view.phi);
    camera.position.set(view.target.x + view.radius * s * Math.sin(view.theta), view.target.y + view.radius * Math.cos(view.phi), view.target.z + view.radius * s * Math.cos(view.theta));
    camera.lookAt(view.target);
  }

  function flyTo(name) {
    const to = VIEWS[name];
    flight = { t: 0, from: { target: view.target.clone(), radius: view.radius, theta: view.theta, phi: view.phi }, to };
    wake();
  }

  function stepFlight(dt) {
    if (!flight) return;
    flight.t = Math.min(1, flight.t + dt / 0.7);
    const k = flight.t * flight.t * (3 - 2 * flight.t);
    view.target.lerpVectors(flight.from.target, flight.to.target, k);
    view.radius = flight.from.radius + (flight.to.radius - flight.from.radius) * k;
    view.theta = lerpAngle(flight.from.theta, flight.to.theta, k);
    view.phi = flight.from.phi + (flight.to.phi - flight.from.phi) * k;
    if (flight.t >= 1) flight = null;
  }

  // drag to turn, wheel or pinch to zoom
  const pointers = new Map();
  let pinch = 0;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (e) => {
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* fine without capture */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    flight = null;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
    wake();
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dd = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) view.radius *= pinch / Math.max(1, dd);
      pinch = dd;
    } else {
      view.theta -= dx * 0.006;
      view.phi -= dy * 0.006;
    }
    wake();
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener(
    "wheel",
    (e) => {
      // only zoom once someone has clicked into the view, so the page still scrolls
      if (document.activeElement !== canvas) return;
      e.preventDefault();
      flight = null;
      view.radius *= Math.exp(e.deltaY * 0.0012);
      wake();
    },
    { passive: false }
  );
  canvas.tabIndex = 0;

  /* ----- size and frames ----- */
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  }
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);

  // Hens walk while the view is on screen; nothing runs when it isn't.
  let onScreen = true;
  let running = false;
  let last = 0;
  let t = 0;
  function frame(now) {
    if (!onScreen || document.hidden) {
      running = false;
      return;
    }
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    t += dt;
    hens.forEach((h) => models.updateHen(h, dt, t, bounds));
    stepFlight(dt);
    applyView();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  function wake() {
    if (running || !onScreen) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }
  if (typeof IntersectionObserver !== "undefined") {
    new IntersectionObserver((entries) => {
      onScreen = entries.some((x) => x.isIntersecting);
      wake();
    }).observe(canvas);
  }
  document.addEventListener("visibilitychange", wake);

  resize();
  applyView();
  wake();

  return {
    flyTo,
    setInside(on) {
      coop.setCutaway(on);
      wake();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Mounting                                                            */
/* ------------------------------------------------------------------ */

async function mount(box) {
  if (box.dataset.prebuiltDone) return;
  box.dataset.prebuiltDone = "1";
  const id = box.getAttribute("data-prebuilt-coop");
  const [data, libs] = await Promise.all([loadData(), loadLibs().catch(() => null)]);
  const city = data?.cities?.find((c) => c.id === id);
  if (!city || !libs) {
    box.hidden = true;
    return;
  }
  const d = designFor(city, data, libs);
  if (!d) {
    box.hidden = true;
    return;
  }
  d.breeds = breedsFrom(box.getAttribute("data-breeds"));
  const info = describe(d, libs.parts);

  box.classList.add("prebuilt-coop");
  box.innerHTML = "";
  const stage = el("div", "pc-stage");
  const canvas = el("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `3D view of a ready-made coop for ${city.city}: ${info.title}, placed in a yard where ${whose(city.city)} rules allow it. The hens are ${andList(d.breeds.map(breedName))}.`);
  const tools = el("div", "pc-tools");
  const yardBtn = el("button", "pc-chip", "Yard view");
  const coopBtn = el("button", "pc-chip", "Coop view");
  const inBtn = el("button", "pc-chip", "Look inside");
  [yardBtn, coopBtn, inBtn].forEach((b) => (b.type = "button"));
  yardBtn.setAttribute("aria-pressed", "true");
  coopBtn.setAttribute("aria-pressed", "false");
  inBtn.setAttribute("aria-pressed", "false");
  tools.append(yardBtn, coopBtn, inBtn);
  const help = el("p", "pc-help", "Drag to turn · Click the view, then scroll or pinch to zoom");
  const fallback = el("p", "pc-fallback", "Your browser couldn't start the 3D view. Turning on hardware acceleration or trying another browser usually fixes it. The coop is described below.");
  fallback.hidden = true;
  stage.append(canvas, tools, help, fallback);

  const panel = el("div", "pc-info");
  panel.append(el("p", "pc-badge", `A ready-made coop for ${whose(city.city)} rules`));
  panel.append(el("p", "pc-title", info.title));
  const dl = el("dl", "pc-specs");
  info.specs.forEach(([k, v]) => {
    const row = el("div");
    row.append(el("dt", "", k), el("dd", "", v));
    dl.append(row);
  });
  panel.append(dl);
  panel.append(el("p", `pc-fit ${info.good ? "is-good" : "is-bad"}`, info.fit));
  const more = el("p", "pc-more");
  const link = el("a", "", "Change it in the coop builder");
  link.href = builderLink(d);
  more.append(link, document.createTextNode(" to try other sizes, parts or yard answers."));
  panel.append(more);
  panel.append(el("p", "pc-small", "A starting point, not legal advice. Rules change, and HOAs, leases and county rules can add more. Check with the city before you build."));
  box.append(stage, panel);

  let scene3d = null;
  try {
    scene3d = buildScene(d, libs, canvas);
  } catch (err) {
    scene3d = null;
  }
  if (!scene3d) {
    canvas.hidden = true;
    tools.hidden = true;
    help.hidden = true;
    fallback.hidden = false;
    stage.classList.add("is-fallback");
    return;
  }
  const pick = (which) => {
    yardBtn.setAttribute("aria-pressed", String(which === "yard"));
    coopBtn.setAttribute("aria-pressed", String(which === "coop"));
    scene3d.flyTo(which);
  };
  yardBtn.addEventListener("click", () => pick("yard"));
  coopBtn.addEventListener("click", () => pick("coop"));
  inBtn.addEventListener("click", () => {
    const on = inBtn.getAttribute("aria-pressed") !== "true";
    inBtn.setAttribute("aria-pressed", String(on));
    scene3d.setInside(on);
    if (on) pick("coop");
  });
}

function scan(root = document) {
  root.querySelectorAll?.("[data-prebuilt-coop]").forEach((b) => mount(b));
}

if (typeof document !== "undefined") {
  scan();
  // the ZIP lookup adds its results after the page loads
  if (typeof MutationObserver !== "undefined") {
    new MutationObserver((list) => {
      if (list.some((m) => m.addedNodes.length)) scan();
    }).observe(document.body, { childList: true, subtree: true });
  }
}
