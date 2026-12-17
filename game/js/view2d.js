// Own Chicken Simulator: the 2D fallback.
// A flat, top-down drawing of the same backyard, used when WebGL can't start
// (or the player turns 3D off). Same interface as the 3D view, same paths
// for the keeper, same 30 fps ticker that only draws when something moves.

import { THREE, createTicker, rand } from "../lib/engine.js";
import { chickSpot, SIZES } from "../lib/lessons/brooder.js";
import { FENCE, HOUSE, HOME, TABLE, COOP_AT, STAND, coopLayout, spotsFor, routeTo, designOf } from "./yard.js";
import { GEAR } from "./shop.js";
import { hourOf } from "./util.js";

const COOP_FILL = { prebuilt: "#f3efe2", lumber: "#2fa39a", used: "#b79b74", shed: "#8fbf8a" };
const HEN_FILL = ["#9a3f1c", "#8f9296", "#23262b"];
const WALK = 10;

export function createView2D(canvas, opts = {}) {
  const g = canvas.getContext("2d");
  if (!g) return null;
  const view = { kind: "2d" };
  let S = null; // latest save
  let lowEnd = !!opts.lowEnd;
  let L = coopLayout({ coop: "medium", run: "medium" });
  let spots = spotsFor({ coop: "medium", run: "medium" });
  let key = "";
  const keeper = { position: { x: HOME.x, y: 0, z: HOME.z }, rotation: { y: 0 }, userData: { act: null, moving: false } };
  let keeperAt = null;
  const hens = [];
  const chicks = [];
  // the same roomy brooder as 3D, without the 3D box
  const bs = SIZES.roomy;
  const B = { s: bs, hw: bs.w / 2, hd: bs.d / 2, plateX: -bs.w / 2 + 0.6, food: [new THREE.Vector3(bs.w / 2 - 0.45, 0, -0.2), new THREE.Vector3(bs.w / 2 - 0.45, 0, 0.23)] };
  const anim = { feeder: null, waterer: null, chickFeed: null, chickWater: null, eggsGone: false, door: null };
  let actT = 0;

  const ticker = createTicker(draw);
  view.ticker = ticker;

  /* ----- views: which part of the yard fills the canvas ----- */
  const VIEWS = {
    yard: () => ({ x0: FENCE.x0 - 2, x1: FENCE.x1 + 2, z0: FENCE.z0 - 2, z1: FENCE.z1 + 4 }),
    coop: () => ({ x0: L.x0 - 6, x1: L.x1 + 4, z0: L.z0 - 4, z1: L.runFront + 5 }),
    brooder: () => ({ x0: TABLE.x - 3.4, x1: TABLE.x + 3.4, z0: TABLE.z - 2.4, z1: TABLE.z + 3.4 }),
    stand: () => ({ x0: STAND.x - 12, x1: STAND.x + 8, z0: STAND.z - 8, z1: STAND.z + 6 }),
  };
  let current = "yard";
  let rect = VIEWS.yard();
  let px = 1; // canvas pixels per foot
  let ox = 0;
  let oz = 0;
  function fit() {
    const r = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1 : 2);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    rect = VIEWS[current]();
    px = Math.min(canvas.width / (rect.x1 - rect.x0), canvas.height / (rect.z1 - rect.z0));
    ox = canvas.width / 2 - ((rect.x0 + rect.x1) / 2) * px;
    oz = canvas.height / 2 - ((rect.z0 + rect.z1) / 2) * px;
    ticker.invalidate();
  }
  const X = (x) => ox + x * px;
  const Z = (z) => oz + z * px;
  view.setView = (name) => {
    current = VIEWS[name] ? name : "yard";
    fit();
    return Promise.resolve();
  };
  view.currentView = () => current;
  if (window.ResizeObserver) new ResizeObserver(fit).observe(canvas.parentElement);
  else window.addEventListener("resize", fit);

  /* ----- state ----- */
  view.sync = (s) => {
    S = s;
    const d = designOf(s);
    const k = `${d.coop}|${d.run}`;
    if (k !== key) {
      key = k;
      L = coopLayout(d);
      spots = spotsFor(d);
      keeperAt = null;
      if (current !== "yard") fit();
    }
    const want = s.flock.stage === "coop" && s.coop.status === "built" ? Math.min(s.flock.count, lowEnd ? 4 : 10) : 0;
    while (hens.length > want) hens.pop();
    while (hens.length < want) hens.push({ x: rand(COOP_AT.x + 1, L.x1 - 1), z: rand(L.z0 + 1, L.runFront - 1), tx: 0, tz: 0, pause: Math.random() * 2, c: HEN_FILL[hens.length % 3] });
    const cw = s.flock.stage === "brooder" ? Math.min(s.flock.count, lowEnd ? 6 : 12) : 0;
    while (chicks.length > cw) chicks.pop();
    while (chicks.length < cw) chicks.push({ x: 0, z: 0, tx: 0, tz: 0 });
    chicks.forEach((c, i) => {
      const { p } = chickSpot(B, s.flock.heat, s.flock.week, i);
      c.tx = p.x;
      c.tz = p.z;
    });
    ticker.invalidate();
  };

  /* ----- drawing ----- */
  function rectF(x0, z0, x1, z1, fill, stroke) {
    g.fillStyle = fill;
    g.fillRect(X(x0), Z(z0), (x1 - x0) * px, (z1 - z0) * px);
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = Math.max(1, px * 0.12);
      g.strokeRect(X(x0), Z(z0), (x1 - x0) * px, (z1 - z0) * px);
    }
  }
  function dot(x, z, r, fill, stroke) {
    g.beginPath();
    g.arc(X(x), Z(z), Math.max(1.5, r * px), 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = Math.max(1, px * 0.08);
      g.stroke();
    }
  }
  function text(t, x, z, size = 1.4, color = "#24323a") {
    g.font = `700 ${Math.max(10, size * px)}px system-ui, sans-serif`;
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t, X(x), Z(z));
  }
  function level(x, z, r, k, color) {
    dot(x, z, r, "#eef0ea", "#8b8f88");
    g.beginPath();
    g.moveTo(X(x), Z(z));
    g.arc(X(x), Z(z), Math.max(1, r * px * 0.8), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, k)));
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }

  function draw() {
    const s = S;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#63b244";
    g.fillRect(0, 0, canvas.width, canvas.height);
    rectF(FENCE.x0, FENCE.z0, FENCE.x1, FENCE.z1, "#86d35b", "#fffaf0");
    rectF(-120, FENCE.z1 + 5, 120, FENCE.z1 + 14, "#9aa3ab");
    rectF(HOUSE.x - HOUSE.w / 2, HOUSE.z - HOUSE.d / 2, HOUSE.x + HOUSE.w / 2, HOUSE.z + HOUSE.d / 2, "#4f7cc9", "#2d4e86");
    text("House", HOUSE.x, HOUSE.z, 2);
    // brooder table
    rectF(TABLE.x - TABLE.w / 2, TABLE.z - TABLE.d / 2, TABLE.x + TABLE.w / 2, TABLE.z + TABLE.d / 2, "#c98d55", "#8a5a33");
    if (s && (s.flock.stage === "brooder" || s.gear.brooder)) drawBrooder(s);
    if (s && (s.flock.stage === "incubating" || (s.gear.incubator && s.flock.stage === "none"))) {
      rectF(TABLE.x + 1.3, TABLE.z - 1.05, TABLE.x + 3.1, TABLE.z + 0.25, "#f4f4ef", "#9fd3e6");
      if (s.flock.stage === "incubating") for (let i = 0; i < 6; i++) dot(TABLE.x + 1.6 + (i % 3) * 0.6, TABLE.z - 0.7 + Math.floor(i / 3) * 0.5, 0.18, "#e9d8b4");
    }
    if (current === "yard" || current === "stand") text("Brooder", TABLE.x, TABLE.z + TABLE.d / 2 + 1.2, 1.2);
    // farm stand
    rectF(STAND.x - 2.5, STAND.z - 1.2, STAND.x + 2.5, STAND.z + 1.2, "#2fa39a", "#1f6f69");
    text("Fresh eggs", STAND.x, STAND.z, 0.9, "#fff6df");
    if (s && s.eggs.carton) text(`${s.eggs.carton} 🥚`, STAND.x, STAND.z + 2.2, 1);
    if (s) drawCoop(s);
    // keeper
    const k = keeper.position;
    const bob = keeper.userData.act ? Math.sin(actT * 10) * 0.25 : 0;
    dot(k.x, k.z, 1.1 + bob * 0.3, "#ffc83d", "#7a5d14");
    dot(k.x + Math.sin(keeper.rotation.y) * 0.5, k.z + Math.cos(keeper.rotation.y) * 0.5, 0.55, "#2fa39a");
    // night
    if (s) {
      const h = hourOf(s.hours);
      const dark = h >= 20.5 || h < 5.5 ? 0.42 : h >= 19 ? (h - 19) * 0.28 : h < 7 ? (7 - h) * 0.28 : 0;
      if (dark > 0) {
        g.fillStyle = `rgba(20,28,70,${Math.min(0.42, dark)})`;
        g.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
  }

  function drawBrooder(s) {
    const cx = TABLE.x - 0.6;
    const cz = TABLE.z;
    rectF(cx - B.hw, cz - B.hd, cx + B.hw, cz + B.hd, "#f3e3a4", "#c9a46a");
    const heat = s.flock.stage === "brooder" ? s.flock.heat : 70;
    const glow = Math.max(0, (heat - 70) / 30);
    g.beginPath();
    g.arc(X(cx + B.plateX), Z(cz), Math.max(2, 1.2 * px), 0, Math.PI * 2);
    g.fillStyle = `rgba(255,${Math.round(150 - glow * 80)},60,${0.15 + glow * 0.5})`;
    g.fill();
    rectF(cx + B.plateX - 0.45, cz - 0.45, cx + B.plateX + 0.45, cz + 0.45, "#3c3f44");
    level(cx + B.hw - 0.45, cz - 0.55, 0.3, s.flock.stage === "brooder" ? anim.chickWater ?? s.levels.chickWater : 0, "#5fc4e8");
    level(cx + B.hw - 0.45, cz + 0.55, 0.3, s.flock.stage === "brooder" ? anim.chickFeed ?? s.levels.chickFeed : 0, "#e8b65a");
    const r = 0.12 + Math.min(s.flock.week, 8) * 0.02;
    chicks.forEach((c) => dot(cx + c.x, cz + c.z, r, "#f2d36b", "#b8902a"));
  }

  function drawCoop(s) {
    const st = s.coop.status;
    if (st === "none" && !s.coop.source) return;
    const ghost = st === "none" || st === "ordered";
    const frac = st === "built" ? 1 : st === "building" ? 1 - s.coop.sessionsLeft / Math.max(1, s.coop.sessionsTotal) : 0;
    g.globalAlpha = ghost ? 0.4 : 1;
    if (ghost || frac >= 0.66) {
      rectF(COOP_AT.x, L.z0, L.x1, L.runFront, "#e3c58d", "#c3ccd2");
      g.setLineDash([px * 0.6, px * 0.4]);
      g.strokeStyle = "#8b8f88";
      g.strokeRect(X(COOP_AT.x), Z(L.z0), (L.x1 - COOP_AT.x) * px, (L.runFront - L.z0) * px);
      g.setLineDash([]);
    }
    if (ghost || frac >= 0.33) {
      rectF(L.x0, L.coopZ0, COOP_AT.x, L.coopZ1, COOP_FILL[s.coop.source] || "#2fa39a", "#fff6df");
      if (ghost || frac >= 0.66) {
        g.fillStyle = "#ff7a59";
        g.fillRect(X(L.x0), Z(L.coopZ0), (COOP_AT.x - L.x0) * px, (L.coopZ1 - L.coopZ0) * px * 0.45);
      }
      // nest boxes along the back wall and the pop door on the right wall
      const nests = s.coop.nests;
      for (let i = 0; i < nests; i++) rectF(L.x0 + 0.3 + i * 1.1, L.coopZ0 + 0.1, L.x0 + 1.3 + i * 1.1, L.coopZ0 + 1.1, "#8a5a33");
      const open = anim.door ?? s.door.open;
      rectF(COOP_AT.x - 0.2, COOP_AT.z - 0.6, COOP_AT.x + 0.2, COOP_AT.z + 0.6, open ? "#1d1a16" : "#d8cdb3");
      if (s.gear.autoDoor && s.gear.autoDoor.at <= s.hours) dot(COOP_AT.x + 0.5, COOP_AT.z - 0.9, 0.3, "#6ccf6a");
      const eggs = anim.eggsGone ? 0 : s.eggs.nest;
      if (eggs && st === "built") text(`🥚 ${eggs}`, L.x0 + 1.5, L.coopZ0 + 2, 1.1);
    } else if (st === "building") {
      for (let i = 0; i < 5; i++) rectF(L.x0 - 4, L.z1 + 1.5 + i * 0.7, L.x0 + 2, L.z1 + 1.9 + i * 0.7, "#d9a066");
    }
    g.globalAlpha = 1;
    if (st !== "built") {
      g.setLineDash([px * 0.5, px * 0.5]);
      g.strokeStyle = "#ff7a59";
      g.lineWidth = Math.max(1, px * 0.1);
      g.strokeRect(X(L.x0 - 0.5), Z(L.z0 - 0.5), (L.x1 - L.x0 + 1) * px, (L.z1 - L.z0 + 1) * px);
      g.setLineDash([]);
      return;
    }
    const has = (id) => s.gear[id] && s.gear[id].at <= s.hours;
    if (has("feeder")) level(L.feeder.x, L.feeder.z, 0.8, anim.feeder ?? s.levels.feeder / (GEAR.feeder.cap[s.gear.feeder.cond] || 15), "#e8b65a");
    if (has("waterer")) level(L.waterer.x, L.waterer.z, 0.8, anim.waterer ?? s.levels.waterer / (GEAR.waterer.cap[s.gear.waterer.cond] || 3), "#5fc4e8");
    const h = hourOf(s.hours);
    const night = h >= 20.5 || h < 6;
    hens.forEach((hn, i) => {
      if (night) dot(L.x0 + 0.8 + (i % 6) * 0.8, COOP_AT.z + 0.6 + Math.floor(i / 6) * 0.8, 0.35, hn.c, "#e8342f");
      else dot(hn.x, hn.z, 0.5, hn.c, "#e8342f");
    });
  }

  /* ----- per-frame movement ----- */
  ticker.onFrame((dt) => {
    let moving = false;
    if (keeper.userData.act) {
      actT += dt;
      moving = true;
    }
    if (S && hens.length) {
      const h = hourOf(S.hours);
      if (!(h >= 20.5 || h < 6)) {
        hens.forEach((hn) => {
          if (hn.pause > 0) {
            hn.pause -= dt;
            return;
          }
          if (!hn.tx) {
            hn.tx = rand(COOP_AT.x + 1, L.x1 - 1);
            hn.tz = rand(L.z0 + 1, L.runFront - 1);
          }
          const dx = hn.tx - hn.x;
          const dz = hn.tz - hn.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.1) {
            hn.tx = 0;
            hn.pause = 1 + Math.random() * 3;
          } else {
            const st = Math.min(d, dt * 1.4);
            hn.x += (dx / d) * st;
            hn.z += (dz / d) * st;
            moving = true;
          }
        });
      }
    }
    chicks.forEach((c) => {
      const dx = c.tx - c.x;
      const dz = c.tz - c.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.02) {
        const st = Math.min(d, dt * 1.2);
        c.x += (dx / d) * st;
        c.z += (dz / d) * st;
        moving = true;
      }
    });
    return moving;
  });

  /* ----- chores (same paths and timing as 3D) ----- */
  async function walkTo(name) {
    const spot = spots[name];
    if (keeperAt !== spot) {
      const route = routeTo({ x: keeper.position.x, z: keeper.position.z }, spot, keeperAt);
      keeperAt = spot;
      await ticker.moveTo(keeper, route.map((p) => ({ x: p.x, y: 0, z: p.z })), WALK);
    }
  }
  async function act(kind, seconds, during) {
    keeper.userData.act = kind;
    actT = 0;
    if (during) await ticker.tween(seconds, during);
    else await ticker.wait(seconds);
    keeper.userData.act = null;
  }
  view.doChore = async (id, s, after) => {
    const where = { chickFeed: "brooder", chickWater: "brooder", heat: "brooder", pasty: "brooder", feed: "feeder", water: "waterer", door: "door", eggs: "nest" }[id] || "home";
    await walkTo(where);
    try {
      if (id === "feed") {
        const from = s.levels.feeder / (GEAR.feeder.cap[s.gear.feeder?.cond] || 15);
        await act("pour", 2, (k) => (anim.feeder = from + (after.fill - from) * k));
      } else if (id === "water") {
        const from = s.levels.waterer / (GEAR.waterer.cap[s.gear.waterer?.cond] || 3);
        await act("pour", 2, (k) => (anim.waterer = from + (after.fill - from) * k));
      } else if (id === "chickFeed") {
        await act("pour", 1.6, (k) => (anim.chickFeed = s.levels.chickFeed + (1 - s.levels.chickFeed) * k));
      } else if (id === "chickWater") {
        await act("pour", 1.6, (k) => (anim.chickWater = s.levels.chickWater + (1 - s.levels.chickWater) * k));
      } else if (id === "door") {
        await act("tap", 1.4);
        anim.door = after.open;
        await ticker.wait(0.4);
      } else if (id === "eggs") {
        await act("reach", 1.2);
        anim.eggsGone = true;
        await act("carry", 0.6);
      } else {
        await act("look", id === "pasty" ? 2.4 : 2.2);
      }
    } finally {
      Object.keys(anim).forEach((k) => (anim[k] = null));
      anim.eggsGone = false;
    }
  };
  view.buildSession = async () => {
    await walkTo("build");
    await act("hammer", 3.2);
  };
  view.sellEggs = async () => {
    await walkTo("stand");
    await act("wave", 1.6);
  };
  view.goHome = () => walkTo("home");
  view.lookAtChicks = () => view.setView("brooder");

  canvas.addEventListener("click", (e) => {
    if (!opts.onPick) return;
    const r = canvas.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * canvas.width;
    const sz = ((e.clientY - r.top) / r.height) * canvas.height;
    const x = (sx - ox) / px;
    const z = (sz - oz) / px;
    const near = (p, d) => Math.hypot(x - p.x, z - p.z) < d;
    if (near(L.feeder, 1.6)) opts.onPick("feeder");
    else if (near(L.waterer, 1.6)) opts.onPick("waterer");
    else if (x > L.x0 && x < COOP_AT.x && z > L.coopZ0 && z < L.coopZ1) opts.onPick("nest");
    else if (near({ x: TABLE.x, z: TABLE.z }, 3)) opts.onPick("brooder");
    else if (near(STAND, 3)) opts.onPick("stand");
  });

  view.setLowEnd = (on) => {
    lowEnd = on;
    fit();
  };
  view.resize = fit;
  view.wake = () => ticker.invalidate();
  view.busy = () => ticker.busy();
  fit();
  return view;
}
