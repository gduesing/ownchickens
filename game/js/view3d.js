// Own Chicken Simulator: the 3D backyard.
// A fixed camera with a few set views, low-poly models, 30 fps at most, and a
// frame only when something moves (the ticker in lib/engine.js). Low-end mode
// lowers the resolution, turns shadows off and draws fewer hens.

import { THREE, COLORS, createWorld, box, cyl, cone, makeTree, makeShrub, canvasTexture, rand } from "../lib/engine.js";
import { makeHen, updateHen, wanderIn, makeChick, makeFeeder, setFeederLevel, makeWaterer, setWatererLevel, makeEgg, makeAutoDoorKit } from "../lib/models.js";
import { buildCoop } from "../lib/coop-builder.js";
import { buildBrooder, setPlateGlow, chickSpot } from "../lib/lessons/brooder.js";
import { makeKeeper, updateKeeper } from "./keeper.js";
import { FENCE, HOUSE, BACK_DOOR, HOME, TABLE, COOP_AT, STAND, coopLayout, spotsFor, routeTo, designOf } from "./yard.js";
import { GEAR } from "./shop.js";
import { hourOf } from "./util.js";

// Rhode Island Red, Barred Rock and Australorp: the site's starter breeds.
const BREEDS = [
  { color: 0x9a3f1c, wing: 0x7a2f14 },
  { color: 0x8f9296, wing: 0x55585c },
  { color: 0x23262b, wing: 0x1a1d21 },
];
const COOP_COLORS = { prebuilt: 0xf3efe2, lumber: COLORS.coop, used: 0xb79b74, shed: 0x8fbf8a };
const WALK = 10; // feet per second; a little brisk, it's a game


export function createView3D(canvas, opts = {}) {
  const world = createWorld(canvas, { lowEnd: opts.lowEnd, onLost: opts.onLost });
  if (!world) return null;
  const { scene, ticker } = world;
  const view = { kind: "3d", world };
  let lowEnd = !!opts.lowEnd;

  /* ----- the yard ----- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 170), new THREE.MeshStandardMaterial({ color: COLORS.grassDark, flatShading: true }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(FENCE.x1 - FENCE.x0, FENCE.z1 - FENCE.z0), new THREE.MeshStandardMaterial({ color: COLORS.grass, flatShading: true }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set((FENCE.x0 + FENCE.x1) / 2, 0.01, (FENCE.z0 + FENCE.z1) / 2);
  lawn.receiveShadow = true;
  scene.add(lawn);
  // stepping-stone path from the back door toward the coop
  for (let i = 0; i < 9; i++) {
    const k = i / 8;
    const st = cyl(0.9, 0.9, 0.08, 0xe9e2cf, BACK_DOOR.x + (COOP_AT.x - 10 - BACK_DOOR.x) * k, 0.05, BACK_DOOR.z + 2 + (8 - BACK_DOOR.z - 2) * Math.sin(k * 1.4), 7);
    st.receiveShadow = true;
    st.castShadow = false;
    scene.add(st);
  }
  scene.add(makeFence());
  scene.add(makeHouse(HOUSE, 0xffd9a0, 0x4f7cc9, true));
  // neighbors across the street and next door
  [[-30, 46], [0, 48], [32, 46]].forEach(([x, z], i) => scene.add(makeHouse({ x, z, w: 16, d: 11, h: 9 }, [0xbfe4f2, 0xf6c3d0, 0xd9ef9f][i], [0xff9a5a, 0x7b6fd6, 0x40a7b7][i], false, Math.PI)));
  const street = new THREE.Mesh(new THREE.PlaneGeometry(220, 9), new THREE.MeshStandardMaterial({ color: 0x9aa3ab, flatShading: true }));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, 0.02, 33);
  scene.add(street);
  [[-31, -21, 1.2], [31, -20, 1.4], [-32, 18, 1], [14, -22, 1.1], [34, 2, 0.9]].forEach(([x, z, sc]) => scene.add(makeTree(x, z, sc)));
  [[-8, -12], [-4, 20], [30, -10], [12, 21]].forEach(([x, z]) => scene.add(makeShrub(x, z, 1.1)));

  /* ----- the brooder table ----- */
  const table = makeTable();
  table.position.set(TABLE.x, 0, TABLE.z);
  scene.add(table);
  const brooder = buildBrooder("roomy");
  brooder.group.position.set(TABLE.x - 0.6, TABLE.h, TABLE.z);
  brooder.group.visible = false;
  brooder.group.userData.pick = "brooder";
  scene.add(brooder.group);
  world.pickables.push(brooder.group);
  const incubator = makeIncubator();
  incubator.position.set(TABLE.x + 2.2, TABLE.h, TABLE.z - 0.4);
  incubator.visible = false;
  scene.add(incubator);
  const chicks = [];
  const chickGroup = new THREE.Group();
  brooder.group.add(chickGroup);

  /* ----- the farm stand ----- */
  const stand = makeStand();
  stand.position.set(STAND.x, 0, STAND.z);
  stand.userData.pick = "stand";
  scene.add(stand);
  world.pickables.push(stand);

  /* ----- the keeper ----- */
  const keeper = makeKeeper();
  keeper.position.set(HOME.x, 0, HOME.z);
  scene.add(keeper);
  let keeperAt = null; // the spot the keeper last walked to

  /* ----- the coop, rebuilt when the design changes ----- */
  const coopRoot = new THREE.Group();
  coopRoot.position.set(COOP_AT.x, 0, COOP_AT.z);
  scene.add(coopRoot);
  let built = null; // buildCoop result
  let coopKey = "";
  let L = coopLayout({ coop: "medium", run: "medium" });
  let spots = spotsFor({ coop: "medium", run: "medium" });
  const site = new THREE.Group(); // stakes and string before the coop goes up
  scene.add(site);
  const pile = new THREE.Group(); // lumber or boxes while building
  scene.add(pile);
  let feeder = null;
  let waterer = null;
  let doorKit = null;
  const eggs = [];
  const hens = [];
  const henGroup = new THREE.Group();
  scene.add(henGroup);
  let henBounds = null;

  function rebuildCoop(s) {
    const d = designOf(s);
    const key = `${d.coop}|${d.run}|${d.nests}|${s.coop.source || ""}`;
    if (key === coopKey) return;
    coopKey = key;
    coopRoot.clear();
    built = buildCoop(d, { color: COOP_COLORS[s.coop.source] });
    coopRoot.add(built.group);
    built.coop.group.userData.pick = "nest";
    world.pickables = world.pickables.filter((p) => !p.userData.coopPart);
    built.coop.group.userData.coopPart = true;
    world.pickables.push(built.coop.group);
    L = coopLayout(d);
    spots = spotsFor(d);
    keeperAt = null;
    henBounds = built.bounds && built.run ? { ...built.bounds, x0: built.bounds.x0 + COOP_AT.x, x1: built.bounds.x1 + COOP_AT.x, z0: built.bounds.z0 + COOP_AT.z, z1: built.bounds.z1 + COOP_AT.z, y: 0 } : null;
    // gear sits inside the run, so it moves with the run
    feeder = makeFeeder();
    feeder.position.set(L.feeder.x - COOP_AT.x, 0, L.feeder.z - COOP_AT.z);
    feeder.userData.pick = "feeder";
    feeder.visible = false;
    coopRoot.add(feeder);
    waterer = makeWaterer(0x2fa39a);
    waterer.position.set(L.waterer.x - COOP_AT.x, 0.35, L.waterer.z - COOP_AT.z);
    waterer.add(box(1.3, 0.35, 1.3, 0xb8b2a6, 0, -0.18, 0)); // on a block
    waterer.userData.pick = "waterer";
    waterer.visible = false;
    coopRoot.add(waterer);
    feeder.userData.coopPart = waterer.userData.coopPart = true;
    world.pickables.push(feeder, waterer);
    doorKit = makeAutoDoorKit();
    const o = built.coop.o;
    doorKit.position.set(o.w / 2 + 0.04, o.floorY + 0.65, 0);
    doorKit.visible = false;
    built.coop.group.add(doorKit);
    eggs.length = 0;
    // stakes and string at the corners of the footprint
    site.clear();
    const corners = [[L.x0 - 0.5, L.z0 - 0.5], [L.x1 + 0.5, L.z0 - 0.5], [L.x1 + 0.5, L.z1 + 0.5], [L.x0 - 0.5, L.z1 + 0.5]];
    corners.forEach(([x, z], i) => {
      site.add(box(0.2, 1.4, 0.2, COLORS.wood, x, 0.7, z));
      const [nx, nz] = corners[(i + 1) % 4];
      const len = Math.hypot(nx - x, nz - z);
      const str = box(len, 0.05, 0.05, 0xff7a59, (x + nx) / 2, 1.2, (z + nz) / 2);
      str.rotation.y = -Math.atan2(nz - z, nx - x);
      str.castShadow = false;
      site.add(str);
    });
    pile.clear();
    pile.position.set(L.x0 - 4, 0, L.z1 + 2.5);
  }

  function setPile(kind) {
    pile.clear();
    if (kind === "boxes") {
      pile.add(box(4, 1.4, 3, 0xd9b27c, 0, 0.7, 0), box(3, 1.2, 2.4, 0xcfa46b, 0.3, 2, 0.1), box(2, 0.9, 1.6, 0xe3c08c, -0.2, 3.05, 0));
    } else if (kind === "lumber") {
      for (let i = 0; i < 6; i++) pile.add(box(6, 0.3, 0.6, i % 2 ? COLORS.wood : 0xd9a066, 0, 0.15 + i * 0.3, -1 + (i % 3) * 0.7));
    } else if (kind === "shed") {
      pile.add(box(3, 0.3, 3, 0x9a7a55, 0, 0.15, 0));
    }
  }

  function showBuild(s) {
    const st = s.coop.status;
    const parts = built.coop.parts;
    const frac = st === "built" ? 1 : st === "building" ? 1 - s.coop.sessionsLeft / Math.max(1, s.coop.sessionsTotal) : 0;
    const planned = st === "none" ? !!s.coop.source : true;
    const shown = st === "built" || st === "building";
    site.visible = planned && st !== "built";
    const stage = st === "built" ? 3 : !shown ? 0 : frac >= 0.66 ? 2 : frac >= 0.33 ? 1 : 0;
    const set = (list, on) => list.forEach((p) => p && (p.visible = on));
    // a plan shows as a faint preview; building shows what's done so far
    coopRoot.visible = st === "built" || st === "building" || planned;
    set([parts.legs, parts.floor, parts.bedding], stage >= 1 || st === "none");
    set([parts.walls, parts.front, parts.vents, parts.lowVents, parts.cleanout, parts.popdoor, parts.ramp, parts.roost, parts.nests], stage >= 1 || st === "none");
    set([parts.roof, parts.roofFront, parts.ceiling], stage >= 2 || st === "none");
    if (built.run) built.run.group.visible = stage >= 2 || st === "none";
    setGhost(built.group, st === "none" || st === "ordered");
    if (st === "building" || st === "ordered") setPile(st === "ordered" ? null : s.coop.source === "prebuilt" ? "boxes" : s.coop.source === "shed" ? "shed" : "lumber");
    else pile.clear();
  }

  function setGhost(group, on) {
    if (group.userData.ghost === on) return;
    group.userData.ghost = on;
    group.traverse((m) => {
      if (!m.isMesh) return;
      if (on) {
        if (!m.userData.realMat) m.userData.realMat = m.material;
        const g = m.userData.realMat.clone();
        g.transparent = true;
        g.opacity = 0.35;
        g.depthWrite = false;
        m.material = g;
        m.castShadow = false;
      } else if (m.userData.realMat) {
        m.material = m.userData.realMat;
        m.castShadow = true;
      }
    });
  }

  /* ----- hens ----- */
  function syncHens(s) {
    const want = s.flock.stage === "coop" && s.coop.status === "built" ? Math.min(s.flock.count, lowEnd ? 4 : 10) : 0;
    while (hens.length > want) henGroup.remove(hens.pop());
    while (hens.length < want) {
      const b = BREEDS[hens.length % BREEDS.length];
      const h = makeHen(b.color, { wingColor: b.wing });
      h.scale.setScalar(1.15);
      henGroup.add(h);
      hens.push(h);
      if (henBounds) {
        h.position.set(rand(henBounds.x0, henBounds.x1), 0, rand(henBounds.z0, henBounds.z1));
        wanderIn(h, henBounds);
      }
    }
    const hr = hourOf(s.hours);
    const night = hr >= 20.5 || hr < 6;
    hens.forEach((h, i) => {
      if (night && built?.coop.roosts.length) {
        // inside on the roost
        const r = built.coop.roosts[i % built.coop.roosts.length];
        const n = Math.ceil(hens.length / built.coop.roosts.length);
        const k = Math.floor(i / built.coop.roosts.length);
        const local = new THREE.Vector3(r.x0 + 0.4 + ((r.len - 0.8) * (k + 0.5)) / Math.max(1, n), r.y, r.z);
        built.coop.group.updateMatrixWorld(true);
        h.position.copy(local.applyMatrix4(built.coop.group.matrixWorld));
        h.rotation.y = 0;
        h.userData.mode = "roost";
      } else if (h.userData.mode !== "wander" && henBounds) {
        h.position.set(rand(henBounds.x0, henBounds.x1), 0, rand(henBounds.z0, henBounds.z1));
        wanderIn(h, henBounds);
      }
    });
  }

  /* ----- chicks in the brooder ----- */
  let chickKey = "";
  function syncChicks(s) {
    const f = s.flock;
    const inBrooder = f.stage === "brooder";
    brooder.group.visible = inBrooder || !!s.gear.brooder;
    incubator.visible = f.stage === "incubating" || (!!s.gear.incubator && f.stage === "none");
    incubator.userData.eggs.visible = f.stage === "incubating";
    setPlateGlow(brooder.glowMat, inBrooder ? f.heat : 70);
    setWatererLevel(brooder.waterer, inBrooder ? s.levels.chickWater : 0);
    setFeederLevel(brooder.feeder, inBrooder ? s.levels.chickFeed : 0);
    const want = inBrooder ? Math.min(f.count, lowEnd ? 6 : 12) : 0;
    const key = `${want}|${f.heat}|${f.week}`;
    if (key === chickKey) return;
    chickKey = key;
    while (chicks.length > want) chickGroup.remove(chicks.pop());
    while (chicks.length < want) {
      const c = makeChick(chicks.length % 3 === 2 ? 0x4a3a2c : chicks.length % 3 === 1 ? 0xd9c27a : 0xf2d36b);
      chickGroup.add(c);
      chicks.push(c);
      c.position.set(rand(-1, 1), 0.11, rand(-0.8, 0.8));
    }
    const grow = 1 + (Math.min(f.week, 8) - 1) * 0.16;
    chicks.forEach((c, i) => {
      c.scale.setScalar(grow);
      const { p, mood } = chickSpot(brooder.B, f.heat, f.week, i);
      c.userData.target.copy(p);
      c.userData.mood = mood;
      c.userData.walk = true;
    });
  }

  /* ----- gear, eggs and the door ----- */
  function syncGear(s) {
    const has = (id) => !!s.gear[id] && s.gear[id].at <= s.hours;
    const builtNow = s.coop.status === "built";
    feeder.visible = builtNow && has("feeder");
    waterer.visible = builtNow && has("waterer");
    if (feeder.visible) setFeederLevel(feeder, s.levels.feeder / (GEAR.feeder.cap[s.gear.feeder.cond] || 15));
    if (waterer.visible) setWatererLevel(waterer, s.levels.waterer / (GEAR.waterer.cap[s.gear.waterer.cond] || 3));
    doorKit.visible = builtNow && has("autoDoor");
    built.coop.setDoor(s.door.open);
    // eggs in the nest boxes
    const slots = built.coop.nestSlots;
    const n = builtNow ? Math.min(s.eggs.nest, slots.length * 3) : 0;
    while (eggs.length > n) built.coop.group.remove(eggs.pop());
    while (eggs.length < n) {
      const i = eggs.length;
      const slot = slots[i % slots.length];
      const e = makeEgg(i % 2 ? 0xc98a55 : 0xb5703d);
      e.scale.setScalar(1.6);
      e.position.set(slot.x - 0.25 + (Math.floor(i / slots.length) % 3) * 0.25, slot.y + 0.14, slot.z + 0.1);
      e.rotation.z = 1.2;
      built.coop.group.add(e);
      eggs.push(e);
    }
    stand.userData.eggs.visible = s.eggs.carton > 0;
  }

  view.sync = (s) => {
    rebuildCoop(s);
    showBuild(s);
    syncGear(s);
    syncChicks(s);
    syncHens(s);
    world.setHour(hourOf(s.hours));
    ticker.invalidate();
  };

  /* ----- views ----- */
  const VIEWS = {
    yard: () => ({ target: [0, 0, 2], radius: 78, theta: 0.3, phi: 0.98, fitW: 70 }),
    coop: () => ({ target: [(L.x0 + L.x1) / 2, 2, COOP_AT.z + 1], radius: 34, theta: 0.25, phi: 1.0, fitW: L.x1 - L.x0 + 8 }),
    brooder: () => ({ target: [TABLE.x, TABLE.h + 0.6, TABLE.z], radius: 9.5, theta: 0.2, phi: 0.82, fitW: 6.5 }),
    stand: () => ({ target: [STAND.x - 2, 1.5, STAND.z], radius: 20, theta: -0.2, phi: 1.05, fitW: 14 }),
  };
  let current = "yard";
  view.setView = (name, seconds = 0.8) => {
    current = VIEWS[name] ? name : "yard";
    return world.setView(VIEWS[current](), seconds);
  };
  view.currentView = () => current;
  view.setView("yard", 0);

  /* ----- the keeper's chores ----- */
  async function walkTo(name) {
    const spot = spots[name];
    if (keeperAt !== spot) {
      const route = routeTo({ x: keeper.position.x, z: keeper.position.z }, spot, keeperAt);
      keeperAt = spot;
      keeper.userData.basket.visible = name === "nest" || name === "stand";
      await ticker.moveTo(keeper, route.map((p) => ({ x: p.x, y: 0, z: p.z })), WALK);
    }
    const f = spot.face;
    keeper.rotation.y = Math.atan2(f.x - keeper.position.x, f.z - keeper.position.z);
  }
  async function act(kind, seconds, during) {
    keeper.userData.act = kind;
    keeper.userData.actT = 0;
    ticker.wake();
    if (during) await ticker.tween(seconds, during);
    else await ticker.wait(seconds);
    keeper.userData.act = null;
  }

  // Runs one chore's walk and animation. The promise resolves only when the
  // animation is finished; the caller counts the chore then.
  view.doChore = async (id, s, after) => {
    const where = { chickFeed: "brooder", chickWater: "brooder", heat: "brooder", pasty: "brooder", feed: "feeder", water: "waterer", door: "door", eggs: "nest" }[id] || "home";
    const camFor = { brooder: "brooder", feeder: "coop", waterer: "coop", door: "coop", nest: "coop" }[where];
    if (camFor && current !== camFor && current !== "yard") view.setView(camFor);
    await walkTo(where);
    if (camFor && current === "yard") view.setView(camFor);
    if (id === "feed" && feeder) {
      const from = s.levels.feeder / (GEAR.feeder.cap[s.gear.feeder?.cond] || 15);
      await act("pour", 2, (k) => setFeederLevel(feeder, from + (after.fill - from) * k));
    } else if (id === "water" && waterer) {
      const from = s.levels.waterer / (GEAR.waterer.cap[s.gear.waterer?.cond] || 3);
      await act("pour", 2, (k) => setWatererLevel(waterer, from + (after.fill - from) * k));
    } else if (id === "chickFeed") {
      await act("pour", 1.6, (k) => setFeederLevel(brooder.feeder, s.levels.chickFeed + (1 - s.levels.chickFeed) * k));
    } else if (id === "chickWater") {
      await act("pour", 1.6, (k) => setWatererLevel(brooder.waterer, s.levels.chickWater + (1 - s.levels.chickWater) * k));
    } else if (id === "door") {
      await act("tap", 1.4);
      if (built) built.coop.setDoor(after.open);
      await ticker.wait(0.4);
    } else if (id === "eggs") {
      await act("reach", 1.2);
      while (eggs.length) built.coop.group.remove(eggs.pop());
      ticker.invalidate();
      await act("carry", 0.6);
    } else if (id === "heat") {
      await act("look", 2.2);
    } else if (id === "pasty") {
      await act("reach", 2.4);
    } else {
      await act("look", 1.5);
    }
  };

  view.buildSession = async () => {
    view.setView("coop");
    await walkTo("build");
    await act("hammer", 3.2);
  };

  view.sellEggs = async () => {
    view.setView("stand");
    await walkTo("stand");
    await act("wave", 1.6);
    keeper.userData.basket.visible = false;
  };

  view.goHome = () => walkTo("home");

  // Settle the chicks after a heat change, then look at them.
  view.lookAtChicks = () => view.setView("brooder");

  /* ----- per-frame animation ----- */
  ticker.onFrame((dt, t) => {
    let moving = updateKeeper(keeper, dt, t);
    hens.forEach((h) => {
      if (h.userData.mode === "roost") return;
      updateHen(h, dt, t, henBounds);
      if (h.userData.pause <= 0) moving = true;
    });
    chicks.forEach((c) => {
      const u = c.userData;
      if (!u.walk) return;
      const dx = u.target.x - c.position.x;
      const dz = u.target.z - c.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.02) {
        u.walk = false;
        return;
      }
      const step = Math.min(d, dt * 1.2);
      c.position.x += (dx / d) * step;
      c.position.z += (dz / d) * step;
      c.rotation.y = Math.atan2(dx, dz);
      u.body.position.y = Math.abs(Math.sin(t * 18 + u.phase)) * 0.03;
      moving = true;
    });
    return moving;
  });

  world.onPick = (what) => opts.onPick?.(what);

  view.setLowEnd = (on) => {
    lowEnd = on;
    world.setLowEnd(on);
    chickKey = "";
  };
  view.resize = () => world.resize();
  view.wake = () => ticker.invalidate();
  view.busy = () => ticker.busy();
  return view;
}

/* ------------------------------------------------------------------ */
/* Scenery made for the game                                          */
/* ------------------------------------------------------------------ */

function makeFence() {
  const g = new THREE.Group();
  const H = 4;
  const C = 0xfffaf0;
  // a straight run of fence from (ax, az) to (bx, bz), along x or along z
  const run = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 6));
    for (let i = 0; i <= n; i++) g.add(box(0.35, H, 0.35, C, ax + ((bx - ax) * i) / n, H / 2, az + ((bz - az) * i) / n));
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    [1.2, 3.2].forEach((y) => g.add(box(alongX ? len : 0.15, 0.25, alongX ? 0.15 : len, C, (ax + bx) / 2, y, (az + bz) / 2)));
  };
  run(FENCE.x0, FENCE.z0, FENCE.x1, FENCE.z0);
  run(FENCE.x0, FENCE.z0, FENCE.x0, FENCE.z1);
  run(FENCE.x1, FENCE.z0, FENCE.x1, FENCE.z1);
  run(FENCE.x0, FENCE.z1, 13, FENCE.z1); // a gate gap toward the street
  run(19, FENCE.z1, FENCE.x1, FENCE.z1);
  g.traverse((m) => m.isMesh && (m.castShadow = false));
  return g;
}

function makeHouse(h, wall, roof, door, rotY = 0) {
  const g = new THREE.Group();
  g.add(box(h.w, h.h, h.d, wall, 0, h.h / 2, 0));
  // a simple gable roof: two tilted slabs
  const pitch = 0.55;
  const half = h.d / 2 + 1;
  const slab = half / Math.cos(pitch);
  [-1, 1].forEach((sd) => {
    const r = box(h.w + 1.6, 0.5, slab, roof, 0, h.h + Math.sin(pitch) * slab * 0.5, (sd * half) / 2);
    r.rotation.x = sd * pitch;
    g.add(r);
  });
  // windows facing the yard
  [-h.w / 3, h.w / 3].forEach((x) => g.add(box(2.6, 2.4, 0.2, 0x5aa6c8, x, h.h * 0.55, h.d / 2 + 0.05), box(3, 0.3, 0.3, 0xffffff, x, h.h * 0.55 - 1.3, h.d / 2 + 0.1)));
  if (door) g.add(box(3, 6.5, 0.2, 0x8a5a33, h.w / 2 - 6, 3.25, h.d / 2 + 0.05), box(5, 0.3, 3, 0xd8cdb3, h.w / 2 - 6, 0.15, h.d / 2 + 1.4));
  g.position.set(h.x, 0, h.z);
  g.rotation.y = rotY;
  return g;
}

function makeTable() {
  const g = new THREE.Group();
  const T = TABLE;
  g.add(box(T.w, 0.25, T.d, COLORS.wood, 0, T.h - 0.12, 0));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => g.add(box(0.25, T.h - 0.25, 0.25, COLORS.woodDark, sx * (T.w / 2 - 0.3), (T.h - 0.25) / 2, sz * (T.d / 2 - 0.3))));
  // a little canopy so the brooder spot reads as "sheltered"
  [[-1, -1], [1, -1]].forEach(([sx, sz]) => g.add(box(0.2, 7, 0.2, 0xfffaf0, sx * (T.w / 2 + 0.4), 3.5, sz * (T.d / 2 + 0.4))));
  const roof = box(T.w + 1.6, 0.2, T.d + 2, 0xff7a59, 0, 7, -0.2);
  roof.rotation.x = -0.18;
  g.add(roof);
  return g;
}

function makeIncubator() {
  const g = new THREE.Group();
  g.add(box(1.8, 0.9, 1.3, 0xf4f4ef, 0, 0.45, 0));
  g.add(box(1.4, 0.06, 0.9, 0x9fd3e6, 0, 0.92, 0));
  g.add(box(0.4, 0.2, 0.05, 0x2fa39a, 0.55, 0.6, 0.66));
  const eggs = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const e = makeEgg(i % 2 ? 0xc98a55 : 0xe9d8b4);
    e.scale.setScalar(1.8);
    e.position.set(-0.5 + (i % 4) * 0.33, 0.72, -0.2 + Math.floor(i / 4) * 0.38);
    e.rotation.z = Math.PI / 2;
    eggs.add(e);
  }
  g.add(eggs);
  g.userData.eggs = eggs;
  return g;
}

function makeStand() {
  const g = new THREE.Group();
  g.add(box(5, 0.3, 2.4, COLORS.wood, 0, 3, 0));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => g.add(box(0.25, 3, 0.25, COLORS.woodDark, sx * 2.2, 1.5, sz * 1)));
  [-1, 1].forEach((sx) => g.add(box(0.25, 3.4, 0.25, COLORS.woodDark, sx * 2.2, 4.6, -1)));
  const awning = box(5.8, 0.2, 2.8, 0x2fa39a, 0, 6.3, -0.1);
  awning.rotation.x = 0.2;
  g.add(awning);
  const tex = canvasTexture(
    256,
    96,
    (c, w, h) => {
      c.fillStyle = "#fff6df";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#e0553a";
      c.font = "700 44px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("FRESH EGGS", w / 2, h / 2 + 2);
    },
    false
  );
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.5), new THREE.MeshStandardMaterial({ map: tex }));
  sign.position.set(0, 5, -0.85);
  g.add(sign);
  const eggs = new THREE.Group();
  eggs.add(box(1.6, 0.35, 0.9, 0xd8cdb3, -0.8, 3.33, 0.2));
  for (let i = 0; i < 6; i++) {
    const e = makeEgg(i % 2 ? 0xc98a55 : 0xb5703d);
    e.scale.setScalar(1.8);
    e.position.set(-1.35 + (i % 3) * 0.55, 3.6, 0.0 + Math.floor(i / 3) * 0.4);
    eggs.add(e);
  }
  eggs.visible = false;
  g.add(eggs);
  g.add(cone(0.6, 0.9, 0xffc83d, 1.4, 3.6, 0.2, 0, 0, 8)); // a basket for the money, sort of
  g.userData.eggs = eggs;
  return g;
}
