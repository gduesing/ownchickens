// Coop Lab shared models: hens, chicks, predators, a coop you can resize,
// a run, waterers, feeders and eggs. Every animal faces +z. One unit is one foot.

import { THREE, COLORS, mat, ownMat, box, ellipsoid, cone, cyl, meshPanel, lerpAngle, rand, clamp } from "./engine.js";

/* ------------------------------------------------------------------ */
/* Hens                                                                */
/* ------------------------------------------------------------------ */

export const HEN_COLORS = [0xc7782f, 0x2e2b29, 0xf1ebdf, 0x8a4a2a, 0xd9b26a, 0x6d5a48, 0x9c9a93, 0xb5602f, 0x4c3a2c, 0xe9d8b4, 0x7d4a2f, 0x3b3a36];

export function makeHen(color = HEN_COLORS[0], opts = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const torso = ellipsoid(0.42, 1, 0.9, 1.25, color, 0, 0.62, 0);
  body.add(torso);
  const tail = cone(0.24, 0.6, color, 0, 0.95, -0.48, -0.7);
  body.add(tail);

  // wings hinge at the shoulder so a hot hen can hold them out
  const wings = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 0.78, 0.1);
    const w = ellipsoid(0.3, 0.25, 0.7, 1.3, opts.wingColor ?? color, side * 0.04, -0.12, -0.12);
    pivot.add(w);
    body.add(pivot);
    return { pivot, side };
  });

  const head = new THREE.Group();
  head.position.set(0, 1.08, 0.42);
  body.add(head);
  head.add(ellipsoid(0.2, 1, 1.05, 1, color, 0, 0, 0));
  head.add(cone(0.06, 0.12, COLORS.beak, 0, 0.0, 0.24, Math.PI / 2));
  const lowerBeak = cone(0.045, 0.1, 0xc98f22, 0, -0.04, 0.22, Math.PI / 2);
  head.add(lowerBeak);
  const combMat = ownMat(COLORS.comb);
  const combSize = opts.comb ?? 1;
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14 * combSize, 0.22 * Math.max(1, combSize * 0.9)), combMat);
  comb.position.set(0, 0.2 + 0.03 * combSize, 0.03);
  comb.castShadow = true;
  head.add(comb);
  const wattle = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), combMat);
  wattle.scale.set(1, 1.4 * combSize, 1);
  wattle.position.set(0, -0.17, 0.14);
  head.add(wattle);
  [-0.09, 0.09].forEach((x) => head.add(ellipsoid(0.025, 1, 1, 1, 0x111111, x * 1.9, 0.04, 0.12, 0)));
  const legs = [-0.13, 0.13].map((x) => {
    const l = box(0.05, 0.34, 0.05, COLORS.beak, x, 0.17, 0.05);
    g.add(l);
    return l;
  });

  g.userData = {
    hen: true,
    body,
    torso,
    head,
    tail,
    wings,
    legs,
    comb,
    combMat,
    lowerBeak,
    color,
    phase: Math.random() * 10,
    mode: "idle",
    speed: 1.4,
    pause: 0,
    target: new THREE.Vector3(),
    pant: 0,
    wingsOut: 0,
    lie: 0,
    limp: 0,
    hunch: 0,
    fluff: 0,
  };
  return g;
}

export function setCombColor(hen, color) {
  hen.userData.combMat.color.set(color);
}

const _v = new THREE.Vector3();

// Animate one hen. bounds = { x0, x1, z0, z1, y } for wandering.
export function updateHen(h, dt, t, bounds) {
  const u = h.userData;
  if (!h.visible) return;
  if (u.mode === "wander" && bounds) {
    if (u.pause > 0) {
      u.pause -= dt;
      u.head.rotation.x = Math.max(0, Math.sin(t * 6 + u.phase)) * 0.9 * (1 - u.pant);
    } else {
      _v.subVectors(u.target, h.position);
      _v.y = 0;
      const d = _v.length();
      if (d < 0.1 || !isFinite(d)) {
        u.pause = 1 + Math.random() * 3;
        u.target.set(rand(bounds.x0, bounds.x1), bounds.y ?? 0, rand(bounds.z0, bounds.z1));
      } else {
        const sp = u.speed * (1 - 0.6 * u.limp) * (1 - 0.7 * u.lie);
        h.position.addScaledVector(_v, Math.min(1, (sp * dt) / d));
        h.rotation.y = lerpAngle(h.rotation.y, Math.atan2(_v.x, _v.z), Math.min(1, dt * 8));
        u.head.rotation.x = 0;
      }
    }
  }
  const walking = u.mode === "walk" || (u.mode === "wander" && u.pause <= 0);
  let bob = walking ? Math.abs(Math.sin(t * 12 + u.phase)) * 0.06 : 0;
  if (walking && u.limp > 0) bob += Math.max(0, Math.sin(t * 6 + u.phase)) * 0.14 * u.limp;
  u.body.position.y = bob - u.lie * 0.3 - u.hunch * 0.05;
  u.body.rotation.z = walking && u.limp > 0 ? Math.sin(t * 6 + u.phase) * 0.12 * u.limp : 0;
  u.body.rotation.x = u.hunch * 0.25;
  u.tail.rotation.x = -0.7 + u.hunch * 0.9;
  u.legs.forEach((l) => (l.visible = u.lie < 0.6));
  if (u.mode === "roost") u.head.rotation.x = 0.25 + Math.sin(t * 0.8 + u.phase) * 0.05;
  if (u.hunch > 0) u.head.rotation.x = 0.35 * u.hunch;
  const f = 1 + u.fluff * 0.18;
  u.torso.scale.set(f, 0.9 * f, 1.25 * f);
  u.wings.forEach(({ pivot, side }) => (pivot.rotation.z = side * (0.05 + u.wingsOut * 0.75)));
  u.lowerBeak.rotation.x = Math.PI / 2 + (u.pant > 0 ? (0.5 + 0.5 * Math.sin(t * 22 + u.phase)) * 0.55 * u.pant : 0);
}

export function wanderIn(h, bounds) {
  const u = h.userData;
  u.mode = "wander";
  u.pause = Math.random() * 2;
  u.target.set(rand(bounds.x0, bounds.x1), bounds.y ?? 0, rand(bounds.z0, bounds.z1));
}

/* ------------------------------------------------------------------ */
/* Chicks                                                              */
/* ------------------------------------------------------------------ */

export function makeChick(color = 0xf2d36b) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  body.add(ellipsoid(0.13, 1, 0.9, 1.1, color, 0, 0.15, 0));
  const head = new THREE.Group();
  head.position.set(0, 0.29, 0.09);
  body.add(head);
  head.add(ellipsoid(0.085, 1, 1, 1, color, 0, 0, 0));
  head.add(cone(0.025, 0.06, COLORS.beak, 0, -0.01, 0.1, Math.PI / 2));
  [-0.05, 0.05].forEach((x) => head.add(ellipsoid(0.014, 1, 1, 1, 0x111111, x * 1.1, 0.02, 0.06, 0)));
  [-0.045, 0.045].forEach((x) => g.add(box(0.02, 0.07, 0.02, COLORS.beak, x, 0.035, 0.02)));
  g.userData = { chick: true, body, head, phase: Math.random() * 10, target: new THREE.Vector3(), speed: 0.9 };
  return g;
}

/* ------------------------------------------------------------------ */
/* Predators                                                           */
/* ------------------------------------------------------------------ */

export function makeRaccoon() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.45;
  g.add(body);
  body.add(ellipsoid(0.5, 0.95, 0.85, 1.45, 0x7f7c77, 0, 0.1, 0));
  const head = new THREE.Group();
  head.position.set(0, 0.35, 0.78);
  body.add(head);
  head.add(ellipsoid(0.33, 1.1, 0.9, 1, 0x8b8882, 0, 0, 0));
  head.add(ellipsoid(0.2, 1.9, 0.55, 0.6, 0x2a2826, 0, 0.04, 0.2, 0));
  head.add(cone(0.15, 0.36, 0xd8d4cc, 0, -0.06, 0.38, Math.PI / 2));
  head.add(ellipsoid(0.05, 1, 1, 1, 0x111111, 0, -0.04, 0.56, 0));
  head.add(cone(0.1, 0.2, 0x55524d, -0.2, 0.3, -0.05));
  head.add(cone(0.1, 0.2, 0x55524d, 0.2, 0.3, -0.05));
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.17 - i * 0.012, 0.18 - i * 0.012, 0.2, 8), mat(i % 2 ? 0x2a2826 : 0x9b978f));
    seg.rotation.x = -1.1;
    seg.position.set(0, 0.06 + i * 0.07, -0.72 - i * 0.16);
    seg.castShadow = true;
    body.add(seg);
  }
  [[-0.28, 0.45], [0.28, 0.45], [-0.28, -0.45], [0.28, -0.45]].forEach(([x, z]) => body.add(box(0.14, 0.4, 0.14, 0x2a2826, x, -0.3, z)));
  g.userData = { body, head, kind: "raccoon" };
  g.visible = false;
  return g;
}

export function makeFox() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  g.add(body);
  body.add(ellipsoid(0.45, 0.8, 0.8, 1.6, 0xc8642a, 0, 0, 0));
  body.add(ellipsoid(0.3, 0.9, 0.8, 1, 0xf1e6d6, 0, -0.12, 0.45));
  const head = new THREE.Group();
  head.position.set(0, 0.35, 0.85);
  body.add(head);
  head.add(ellipsoid(0.28, 1, 0.9, 1, 0xc8642a, 0, 0, 0));
  head.add(cone(0.14, 0.5, 0xc8642a, 0, -0.06, 0.38, Math.PI / 2));
  head.add(ellipsoid(0.05, 1, 1, 1, 0x111111, 0, -0.06, 0.64, 0));
  head.add(cone(0.11, 0.3, 0x3a2416, -0.15, 0.3, -0.02));
  head.add(cone(0.11, 0.3, 0x3a2416, 0.15, 0.3, -0.02));
  const tail = new THREE.Group();
  tail.position.set(0, 0.05, -0.75);
  tail.rotation.x = -2.6;
  body.add(tail);
  tail.add(ellipsoid(0.22, 1, 1, 2.6, 0xc8642a, 0, 0, 0.45));
  tail.add(ellipsoid(0.13, 1, 1, 1.4, 0xf4efe6, 0, 0, 1.0));
  [[-0.2, 0.45], [0.2, 0.45], [-0.2, -0.45], [0.2, -0.45]].forEach(([x, z]) => body.add(box(0.12, 0.85, 0.12, 0x2e1c12, x, -0.55, z)));
  g.userData = { body, head, kind: "fox" };
  g.visible = false;
  return g;
}

export function makeWeasel() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.2;
  g.add(body);
  body.add(ellipsoid(0.16, 1, 1, 4.2, 0x7a5130, 0, 0.04, 0));
  body.add(ellipsoid(0.12, 1, 0.8, 3.4, 0xefe0bf, 0, -0.04, 0.05));
  const head = new THREE.Group();
  head.position.set(0, 0.08, 0.72);
  body.add(head);
  head.add(ellipsoid(0.15, 1, 0.85, 1.3, 0x7a5130, 0, 0, 0));
  head.add(ellipsoid(0.03, 1, 1, 1, 0x111111, 0, 0, 0.2, 0));
  body.add(ellipsoid(0.07, 1, 1, 3, 0x4a2f1b, 0, 0.06, -0.85));
  g.userData = { body, head, kind: "weasel" };
  g.visible = false;
  return g;
}

export function makeHawk() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  body.add(ellipsoid(0.35, 0.9, 0.8, 1.6, 0x6e4b2e, 0, 0, 0));
  body.add(ellipsoid(0.26, 0.8, 0.6, 1.3, 0xe9dcc4, 0, -0.12, 0.1));
  body.add(ellipsoid(0.22, 1, 1, 1.1, 0x5b3d25, 0, 0.12, 0.58));
  body.add(cone(0.07, 0.2, COLORS.beak, 0, 0.08, 0.86, Math.PI / 2));
  const tailShape = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 3), mat(0x8a3f22));
  tailShape.rotation.x = -Math.PI / 2;
  tailShape.scale.set(1, 1, 0.2);
  tailShape.position.set(0, 0, -0.85);
  body.add(tailShape);
  const wings = [];
  [-1, 1].forEach((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.25, 0.08, 0.05);
    const wing = box(1.7, 0.06, 0.75, 0x6e4b2e, side * 0.85, 0, 0);
    const tip = box(0.7, 0.05, 0.5, 0x4a311e, side * 1.9, 0, -0.1);
    pivot.add(wing, tip);
    body.add(pivot);
    wings.push({ pivot, side });
  });
  g.userData = { body, wings, kind: "hawk", flap: 0.5 };
  g.visible = false;
  return g;
}

export function makeSnake() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const segs = [];
  for (let i = 0; i < 14; i++) {
    const s = ellipsoid(0.09 - i * 0.003, 1, 0.8, 1.6, i % 3 ? 0x4b5a32 : 0x2f3a20, 0, 0.08, -i * 0.24, 0);
    body.add(s);
    segs.push(s);
  }
  const head = ellipsoid(0.1, 1.1, 0.7, 1.4, 0x3d4a28, 0, 0.09, 0.22, 0);
  body.add(head);
  g.userData = { body, head, segs, kind: "snake" };
  g.visible = false;
  return g;
}

export function makeRat() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.12;
  g.add(body);
  body.add(ellipsoid(0.14, 1, 0.8, 1.7, 0x5e5650, 0, 0, 0));
  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.24);
  body.add(head);
  head.add(cone(0.08, 0.2, 0x5e5650, 0, 0, 0.06, Math.PI / 2));
  head.add(ellipsoid(0.05, 1, 1, 0.5, 0x9b8d84, -0.06, 0.08, -0.02, 0));
  head.add(ellipsoid(0.05, 1, 1, 0.5, 0x9b8d84, 0.06, 0.08, -0.02, 0));
  const tail = cyl(0.015, 0.03, 0.55, 0xc9a99a, 0, 0, -0.45, 6);
  tail.rotation.x = Math.PI / 2 - 0.2;
  body.add(tail);
  g.userData = { body, head, kind: "rat" };
  g.visible = false;
  return g;
}

// Idle motion for predators that are on screen.
export function animatePredator(p, t) {
  if (!p.visible) return;
  const u = p.userData;
  if (u.kind === "hawk") {
    const amp = u.flap ?? 0.5;
    u.wings.forEach(({ pivot, side }) => (pivot.rotation.z = side * (Math.sin(t * (6 + amp * 6)) * 0.55 * amp + 0.08)));
    u.body.rotation.z = Math.sin(t * 1.3) * 0.12;
  } else if (u.kind === "snake") {
    u.segs.forEach((s, i) => (s.position.x = Math.sin(t * 5 - i * 0.7) * 0.12 * (p.userData.moving ? 1 : 0.4)));
    u.head.position.x = Math.sin(t * 5 + 0.7) * 0.1;
  } else {
    if (u.digging) u.body.position.x = Math.sin(t * 30) * 0.05;
    else u.body.position.x = 0;
    if (u.head) u.head.rotation.y = Math.sin(t * 2 + 1) * 0.25;
  }
}

/* ------------------------------------------------------------------ */
/* A coop you can resize                                               */
/* ------------------------------------------------------------------ */

// opts: w (length along x), d (depth along z), h (wall height), floorY,
// x, z, color, window, popDoor, roosts [{ y, z, len }], nests { count, y }
export function makeCoop(opts = {}) {
  const o = { w: 6, d: 4, h: 4, floorY: 2, x: 0, z: 0, color: COLORS.coop, window: true, popDoor: true, ramp: true, ...opts };
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  const top = o.floorY + o.h;
  const parts = {};
  const t = 0.12; // wall thickness

  // legs and floor
  const legs = new THREE.Group();
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => legs.add(box(0.3, o.floorY, 0.3, COLORS.woodDark, sx * (o.w / 2 - 0.2), o.floorY / 2, sz * (o.d / 2 - 0.2))));
  g.add(legs);
  parts.legs = legs;
  const floor = box(o.w, 0.16, o.d, COLORS.wood, 0, o.floorY - 0.08, 0);
  g.add(floor);
  parts.floor = floor;
  const bedding = box(o.w - 0.3, 0.12, o.d - 0.3, COLORS.shavings, 0, o.floorY + 0.06, 0);
  g.add(bedding);
  parts.bedding = bedding;

  // walls: back, left, right are fixed; the front can be hidden for a cutaway
  const back = box(o.w, o.h, t, o.color, 0, o.floorY + o.h / 2, -o.d / 2 + t / 2);
  const left = box(t, o.h, o.d, o.color, -o.w / 2 + t / 2, o.floorY + o.h / 2, 0);
  const right = new THREE.Group();
  // right wall with a pop door opening
  const doorW = 1.2;
  const doorH = 1.3;
  const sideD = (o.d - doorW) / 2;
  right.add(box(t, o.h, sideD, o.color, o.w / 2 - t / 2, o.floorY + o.h / 2, -o.d / 2 + sideD / 2));
  right.add(box(t, o.h, sideD, o.color, o.w / 2 - t / 2, o.floorY + o.h / 2, o.d / 2 - sideD / 2));
  right.add(box(t, o.h - doorH, doorW, o.color, o.w / 2 - t / 2, o.floorY + doorH + (o.h - doorH) / 2, 0));
  const walls = new THREE.Group();
  walls.add(back, left, right);
  g.add(walls);
  parts.walls = walls;

  const front = new THREE.Group();
  const frontWall = box(o.w, o.h, t, o.color, 0, o.floorY + o.h / 2, o.d / 2 - t / 2);
  front.add(frontWall);
  // trim
  front.add(box(o.w + 0.1, 0.16, 0.06, COLORS.trim, 0, o.floorY + 0.08, o.d / 2 + 0.02));
  front.add(box(o.w + 0.1, 0.16, 0.06, COLORS.trim, 0, top - 0.08, o.d / 2 + 0.02));
  g.add(front);
  parts.front = front;

  if (o.window) {
    const win = new THREE.Group();
    const ww = Math.min(2, o.w * 0.3);
    const wx = -o.w / 2 + ww / 2 + 0.6;
    const wy = o.floorY + o.h * 0.62;
    win.add(box(ww, 1.1, 0.04, 0x1d1a16, wx, wy, o.d / 2 + 0.01));
    const m = meshPanel(ww, 1.1);
    m.position.set(wx, wy, o.d / 2 + 0.05);
    win.add(m);
    win.add(box(ww + 0.2, 0.12, 0.08, COLORS.trim, wx, wy + 0.6, o.d / 2 + 0.05));
    win.add(box(ww + 0.2, 0.12, 0.08, COLORS.trim, wx, wy - 0.6, o.d / 2 + 0.05));
    front.add(win);
    parts.window = win;
  }

  // high vents under the eaves, front and back
  const vents = new THREE.Group();
  const ventCovers = [];
  [1, -1].forEach((side) => {
    const z = side * (o.d / 2 + 0.03);
    const strip = box(o.w - 0.6, 0.32, 0.03, 0x1d1a16, 0, top - 0.32, z);
    const m = meshPanel(o.w - 0.6, 0.32);
    m.position.set(0, top - 0.32, z + side * 0.03);
    m.rotation.y = side > 0 ? 0 : Math.PI;
    const cover = box(o.w - 0.5, 0.38, 0.06, o.color, 0, top - 0.32, z + side * 0.06);
    cover.visible = false;
    ventCovers.push(cover);
    (side > 0 ? front : g).add(strip, m, cover);
    vents.add(new THREE.Object3D());
  });
  // a pickable stand-in for the vents
  const ventPick = box(o.w - 0.6, 0.34, o.d + 0.2, 0x000000, 0, top - 0.32, 0);
  ventPick.material = new THREE.MeshBasicMaterial({ visible: false });
  ventPick.castShadow = false;
  vents.add(ventPick);
  g.add(vents);
  parts.vents = vents;

  // low openings near the floor (drafty if left open in winter)
  const lowVents = new THREE.Group();
  const lowCovers = [];
  [1, -1].forEach((side) => {
    const z = side * (o.d / 2 + 0.03);
    const hole = box(1.4, 0.5, 0.03, 0x1d1a16, o.w / 2 - 1.6, o.floorY + 0.55, z);
    const cover = box(1.5, 0.6, 0.06, o.color, o.w / 2 - 1.6, o.floorY + 0.55, z + side * 0.05);
    lowCovers.push(cover);
    (side > 0 ? front : g).add(hole, cover);
    lowVents.add(new THREE.Object3D());
  });
  const lowPick = box(1.4, 0.5, o.d + 0.2, 0x000000, o.w / 2 - 1.6, o.floorY + 0.55, 0);
  lowPick.material = new THREE.MeshBasicMaterial({ visible: false });
  lowPick.castShadow = false;
  lowVents.add(lowPick);
  g.add(lowVents);
  parts.lowVents = lowVents;

  // gable roof
  const rise = Math.min(1.6, o.d * 0.38);
  const halfD = o.d / 2 + 0.45;
  const slope = Math.hypot(halfD, rise);
  const ang = Math.atan2(rise, halfD);
  const roof = new THREE.Group();
  const roofFront = box(o.w + 0.9, 0.14, slope, COLORS.roof, 0, top + rise / 2, halfD / 2);
  roofFront.rotation.x = ang;
  const roofBack = box(o.w + 0.9, 0.14, slope, COLORS.roof, 0, top + rise / 2, -halfD / 2);
  roofBack.rotation.x = -ang;
  roof.add(roofFront, roofBack);
  [-1, 1].forEach((sx) => {
    const shape = new THREE.Shape();
    shape.moveTo(-o.d / 2, 0);
    shape.lineTo(o.d / 2, 0);
    shape.lineTo(0, rise);
    shape.closePath();
    const gab = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(o.color, { side: THREE.DoubleSide }));
    gab.rotation.y = Math.PI / 2;
    gab.position.set(sx * (o.w / 2 - 0.06), top, 0);
    gab.castShadow = true;
    roof.add(gab);
  });
  g.add(roof);
  parts.roof = roof;
  parts.roofFront = roofFront;
  // the underside of the roof, where frost shows up in a damp coop
  const ceiling = new THREE.Group();
  [1, -1].forEach((side) => {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(o.w - 0.3, slope - 0.5), ownMat(0xffffff, { transparent: true, opacity: 0, side: THREE.DoubleSide }));
    c.position.set(0, top + rise / 2 - 0.1, (side * halfD) / 2);
    c.rotation.x = side > 0 ? Math.PI / 2 + ang : Math.PI / 2 - ang;
    c.userData.noPick = true;
    ceiling.add(c);
  });
  g.add(ceiling);
  parts.ceiling = ceiling;

  // pop door and ramp on the right wall
  if (o.popDoor) {
    const pop = new THREE.Group();
    const panel = box(0.08, doorH, doorW, 0xd8cdb3, o.w / 2 + 0.06, o.floorY + doorH / 2, 0);
    pop.add(panel);
    pop.userData.panel = panel;
    g.add(pop);
    parts.popdoor = pop;
    if (o.ramp) {
      const ramp = new THREE.Group();
      const len = Math.hypot(o.floorY + 0.1, o.floorY * 1.6);
      const r = box(len, 0.08, 0.9, COLORS.wood, o.w / 2 + (o.floorY * 1.6) / 2, (o.floorY + 0.02) / 2, 0);
      r.rotation.z = -Math.atan2(o.floorY, o.floorY * 1.6);
      ramp.add(r);
      for (let i = 1; i < 5; i++) {
        const k = i / 5;
        const cleat = box(0.06, 0.06, 0.8, COLORS.woodDark, o.w / 2 + o.floorY * 1.6 * k, o.floorY * (1 - k) + 0.07, 0);
        ramp.add(cleat);
      }
      g.add(ramp);
      parts.ramp = ramp;
      parts.rampTop = new THREE.Vector3(o.w / 2 + 0.1, o.floorY + 0.06, 0);
      parts.rampBottom = new THREE.Vector3(o.w / 2 + o.floorY * 1.6 + 0.3, 0.02, 0);
    }
  }

  // cleanout door on the back wall
  const clean = new THREE.Group();
  clean.add(box(o.w * 0.55, 0.9, 0.06, 0xd8cdb3, 0.4, o.floorY + 0.5, -o.d / 2 - 0.04));
  clean.add(box(0.2, 0.08, 0.08, COLORS.metal, 0.4 + o.w * 0.22, o.floorY + 0.55, -o.d / 2 - 0.09));
  g.add(clean);
  parts.cleanout = clean;

  const roostGroup = new THREE.Group();
  const nestGroup = new THREE.Group();
  g.add(roostGroup, nestGroup);
  parts.roost = roostGroup;
  parts.nests = nestGroup;

  const coop = {
    group: g,
    parts,
    o,
    top,
    rise,
    roosts: [],
    nestSlots: [],
    worldPoint(x, y, z) {
      return new THREE.Vector3(x, y, z).applyMatrix4(g.matrixWorld);
    },
    setCutaway(on) {
      front.visible = !on;
      roofFront.visible = !on;
    },
    setVents(open) {
      ventCovers.forEach((c) => (c.visible = !open));
    },
    setLowVents(open) {
      lowCovers.forEach((c) => (c.visible = !open));
    },
    setDoor(open) {
      if (parts.popdoor) parts.popdoor.userData.panel.position.y = o.floorY + doorH / 2 + (open ? doorH - 0.05 : 0);
    },
    // bars: [{ y (height above floor), z, len }]
    setRoosts(bars) {
      roostGroup.clear();
      coop.roosts = [];
      bars.forEach((b) => {
        const len = Math.min(b.len ?? o.w - 0.6, o.w - 0.4);
        const y = o.floorY + b.y;
        const x0 = -o.w / 2 + 0.2 + (o.w - 0.4 - len) / 2;
        roostGroup.add(box(len, 0.15, 0.3, COLORS.wood, x0 + len / 2, y, b.z ?? 0));
        roostGroup.add(box(0.12, b.y, 0.12, COLORS.woodDark, x0 + 0.1, o.floorY + b.y / 2, b.z ?? 0));
        roostGroup.add(box(0.12, b.y, 0.12, COLORS.woodDark, x0 + len - 0.1, o.floorY + b.y / 2, b.z ?? 0));
        coop.roosts.push({ x0, len, y: y + 0.08, z: b.z ?? 0 });
      });
    },
    // nest boxes along the back wall: count, y (height of box floor above coop floor)
    setNests(count, y = 0.6, curtains = false) {
      nestGroup.clear();
      coop.nestSlots = [];
      const bw = 1.05;
      const start = -o.w / 2 + 0.25;
      for (let i = 0; i < count; i++) {
        const cx = start + bw / 2 + i * (bw + 0.05);
        if (cx + bw / 2 > o.w / 2 - 0.2) break;
        const by = o.floorY + y;
        const zc = -o.d / 2 + 0.12 + 0.55;
        const nb = new THREE.Group();
        nb.add(box(bw, 0.08, 1.1, COLORS.woodDark, cx, by, zc));
        nb.add(box(0.06, 1, 1.1, COLORS.wood, cx - bw / 2, by + 0.5, zc));
        nb.add(box(0.06, 1, 1.1, COLORS.wood, cx + bw / 2, by + 0.5, zc));
        nb.add(box(bw, 0.06, 1.1, COLORS.wood, cx, by + 1, zc));
        nb.add(box(bw, 0.28, 0.06, COLORS.wood, cx, by + 0.14, zc + 0.55));
        nb.add(box(bw - 0.12, 0.08, 0.95, 0xe2cf8f, cx, by + 0.08, zc));
        if (curtains) {
          const cur = box(bw - 0.1, 0.62, 0.02, 0x8a3f22, cx, by + 0.66, zc + 0.56);
          nb.add(cur);
        }
        nestGroup.add(nb);
        coop.nestSlots.push({ x: cx, y: by + 0.12, z: zc, group: nb });
      }
    },
    setColor(c) {
      [back, left, frontWall, ...right.children].forEach((m) => (m.material = mat(c)));
    },
  };
  if (o.roosts) coop.setRoosts(o.roosts);
  if (o.nests) coop.setNests(o.nests.count, o.nests.y);
  coop.setDoor(true);
  return coop;
}

/* ------------------------------------------------------------------ */
/* A run                                                               */
/* ------------------------------------------------------------------ */

// gapLeft: [za, zb] leaves an opening in the left side (where a coop's pop door meets the run).
export function makeRun({ x0, x1, z0, z1, h = 6, roof = true, skip = [], gapLeft = null }) {
  const g = new THREE.Group();
  const posts = new THREE.Group();
  const panels = new THREE.Group();
  g.add(posts, panels);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat(COLORS.dirt));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
  floor.receiveShadow = true;
  g.add(floor);
  const sides = {
    front: { a: [x0, z1], b: [x1, z1] },
    back: { a: [x0, z0], b: [x1, z0] },
    left: { a: [x0, z0], b: [x0, z1] },
    right: { a: [x1, z0], b: [x1, z1] },
  };
  const sidePanels = {};
  if (gapLeft) {
    skip = [...skip, "left"];
    sides.leftA = { a: [x0, z0], b: [x0, gapLeft[0]] };
    sides.leftB = { a: [x0, gapLeft[1]], b: [x0, z1] };
  }
  Object.entries(sides).forEach(([name, { a, b }]) => {
    if (skip.includes(name)) return;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / 4));
    const group = new THREE.Group();
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      posts.add(box(0.3, h, 0.3, COLORS.wood, a[0] + (b[0] - a[0]) * k, h / 2, a[1] + (b[1] - a[1]) * k));
    }
    const p = meshPanel(len, h - 0.2);
    p.position.set((a[0] + b[0]) / 2, h / 2, (a[1] + b[1]) / 2);
    p.rotation.y = Math.abs(b[0] - a[0]) > 0.01 ? 0 : Math.PI / 2;
    group.add(p);
    group.add(box(Math.abs(b[0] - a[0]) + 0.2, 0.16, Math.abs(b[1] - a[1]) + 0.2, COLORS.wood, (a[0] + b[0]) / 2, h, (a[1] + b[1]) / 2));
    panels.add(group);
    sidePanels[name] = group;
  });
  let roofMesh = null;
  if (roof) {
    roofMesh = meshPanel(x1 - x0, z1 - z0);
    roofMesh.rotation.x = -Math.PI / 2;
    roofMesh.position.set((x0 + x1) / 2, h + 0.05, (z0 + z1) / 2);
    g.add(roofMesh);
  }
  return { group: g, posts, panels, sidePanels, roof: roofMesh, floor, bounds: { x0: x0 + 0.6, x1: x1 - 0.6, z0: z0 + 0.6, z1: z1 - 0.6, y: 0 } };
}

/* ------------------------------------------------------------------ */
/* Waterer, feeder, eggs                                               */
/* ------------------------------------------------------------------ */

export function makeWaterer(color = 0xd94a3a) {
  const g = new THREE.Group();
  const base = cyl(0.62, 0.66, 0.16, 0xeeeeea, 0, 0.08, 0, 24);
  g.add(base);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.08, 24), ownMat(COLORS.water, { transparent: true, opacity: 0.85, roughness: 0.2 }));
  water.position.y = 0.14;
  g.add(water);
  const ice = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.1, 24), ownMat(COLORS.ice, { transparent: true, opacity: 0, roughness: 0.15 }));
  ice.position.y = 0.17;
  g.add(ice);
  const tank = cyl(0.42, 0.46, 1.1, 0xf2f1ec, 0, 0.75, 0, 24, { transparent: true, opacity: 0.92 });
  g.add(tank);
  const level = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1, 20), ownMat(COLORS.water, { transparent: true, opacity: 0.7 }));
  level.position.y = 0.25 + 0.5;
  g.add(level);
  g.add(cyl(0.2, 0.42, 0.22, color, 0, 1.4, 0, 20));
  g.add(cyl(0.05, 0.05, 0.25, color, 0, 1.6, 0, 8));
  g.userData = { water, ice, level, tankH: 1 };
  return g;
}

// fill from 0 to 1
export function setWatererLevel(w, fill) {
  const f = clamp(fill, 0, 1);
  const u = w.userData;
  u.level.visible = f > 0.01;
  u.level.scale.y = Math.max(0.01, f);
  u.level.position.y = 0.25 + (u.tankH * Math.max(0.01, f)) / 2;
  u.water.visible = f > 0.0;
}

export function makeHeatedBase() {
  const g = new THREE.Group();
  g.add(cyl(0.78, 0.82, 0.22, 0x5f5f5a, 0, 0.11, 0, 24));
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.03, 6, 32), ownMat(0xff8a3d, { emissive: 0xff5a1a, emissiveIntensity: 0 }));
  glow.rotation.x = Math.PI / 2;
  glow.position.y = 0.23;
  g.add(glow);
  g.userData = { glow };
  return g;
}

export function makeFeeder() {
  const g = new THREE.Group();
  g.add(cyl(0.7, 0.62, 0.14, 0xb9b6ad, 0, 0.07, 0, 24));
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 24), mat(COLORS.feed));
  tray.position.y = 0.15;
  g.add(tray);
  const tube = cyl(0.36, 0.36, 1.4, 0xe6e4dc, 0, 0.9, 0, 20, { transparent: true, opacity: 0.55 });
  g.add(tube);
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1, 18), mat(COLORS.feed));
  g.add(fill);
  g.add(cyl(0.4, 0.4, 0.1, 0x9d9a91, 0, 1.65, 0, 20));
  g.userData = { tray, fill, tubeH: 1.3 };
  setFeederLevel(g, 1);
  return g;
}

export function setFeederLevel(f, fill) {
  const k = clamp(fill, 0, 1);
  const u = f.userData;
  u.fill.visible = k > 0.01;
  u.fill.scale.y = Math.max(0.01, k);
  u.fill.position.y = 0.22 + (u.tubeH * Math.max(0.01, k)) / 2;
  u.tray.visible = k > 0.01;
}

// Egg outline: blunt end up. Returns a LatheGeometry about 0.2 ft tall at scale 1.
export function eggGeometry(r = 0.075, h = 0.1, seg = 24) {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = -1 + (2 * i) / 24;
    const rr = r * Math.sqrt(Math.max(0, 1 - t * t)) * (1 + 0.16 * t);
    pts.push(new THREE.Vector2(Math.max(0.0001, rr), t * h));
  }
  return new THREE.LatheGeometry(pts, seg);
}

export function makeEgg(color = 0xd9a777) {
  const m = new THREE.Mesh(eggGeometry(), mat(color, { flatShading: false, roughness: 0.6 }));
  m.castShadow = true;
  return m;
}

export function makeBulb() {
  const g = new THREE.Group();
  g.add(cyl(0.02, 0.02, 0.5, 0x222222, 0, 0.25, 0, 6));
  const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), ownMat(0xfff1c2, { emissive: 0xffd36b, emissiveIntensity: 0 }));
  g.add(bulb);
  const light = new THREE.PointLight(0xffd88a, 0, 12, 1.6);
  g.add(light);
  g.userData = { bulb, light };
  return g;
}

export function setBulb(b, on) {
  b.userData.bulb.material.emissiveIntensity = on ? 1.6 : 0;
  b.userData.light.intensity = on ? 7 : 0;
}

/* ------------------------------------------------------------------ */
/* A see-through hen for the "inside the hen" lessons                  */
/* ------------------------------------------------------------------ */

// Returns the usual hen with its own see-through materials. Organs added to
// hen.userData.body line up with the hen's shape at any scale.
export function makeGhostHen(color = 0xd9a777, opacity = 0.2) {
  const h = makeHen(color);
  h.traverse((m) => {
    if (!m.isMesh) return;
    m.material = m.material.clone();
    m.material.transparent = true;
    m.material.opacity = opacity;
    m.material.depthWrite = false;
    m.castShadow = false;
    m.renderOrder = 2;
  });
  h.userData.ghost = true;
  return h;
}

/* ------------------------------------------------------------------ */
/* Extra coop gear, used by the coop builder                          */
/* ------------------------------------------------------------------ */

// An automatic door kit: a motor box above the pop door and two side rails.
// x, y, z is the middle of the door opening on the outside of the wall; the
// door slides up between the rails. Faces +x.
export function makeAutoDoorKit(doorH = 1.3, doorW = 1.2) {
  const g = new THREE.Group();
  const railH = doorH * 2 + 0.1;
  [-1, 1].forEach((s) => g.add(box(0.1, railH, 0.08, 0x8f8b82, 0.05, railH / 2 - doorH / 2, s * (doorW / 2 + 0.04))));
  const motor = box(0.32, 0.42, doorW + 0.3, 0x3d3f3c, 0.14, doorH * 1.5 + 0.3, 0);
  g.add(motor);
  // a little status light on the front of the motor box
  const led = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 0), ownMat(0x6ccf6a, { emissive: 0x3fbf3a, emissiveIntensity: 0.8 }));
  led.position.set(0.31, doorH * 1.5 + 0.38, doorW / 2 - 0.1);
  g.add(led);
  // a small solar panel tilted on top
  const panel = box(0.5, 0.04, 0.7, 0x24324a, 0.2, doorH * 1.5 + 0.62, 0);
  panel.rotation.z = 0.5;
  g.add(panel);
  g.userData = { motor, led };
  return g;
}

// A flat radiant panel heater for a coop wall. Faces +x.
export function makePanelHeater() {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 1.05), ownMat(0xcfc9bb, { emissive: 0xff6a2a, emissiveIntensity: 0 }));
  face.castShadow = true;
  g.add(face);
  g.add(box(0.1, 0.08, 1.1, 0x6b6860, 0.01, 0.78, 0));
  g.add(box(0.1, 0.08, 1.1, 0x6b6860, 0.01, -0.78, 0));
  g.userData = { face };
  return g;
}

export function setHeater(h, on) {
  h.userData.face.material.emissiveIntensity = on ? 0.55 : 0;
}

// A treadle feeder: a hopper with a step plate that opens the lid. Faces +z.
export function makeTreadleFeeder() {
  const g = new THREE.Group();
  g.add(box(1.0, 1.3, 0.9, 0x9fa3a0, 0, 0.85, -0.1, { metalness: 0.4, roughness: 0.5 }));
  g.add(box(1.04, 0.08, 0.94, 0x7d817e, 0, 1.54, -0.1));
  const trough = box(0.9, 0.18, 0.35, 0x8a8e8b, 0, 0.3, 0.45);
  g.add(trough);
  const feed = box(0.8, 0.04, 0.28, COLORS.feed, 0, 0.4, 0.45);
  g.add(feed);
  const lid = box(0.92, 0.04, 0.38, 0x8a8e8b, 0, 0.44, 0.45);
  g.add(lid);
  g.add(box(0.9, 0.05, 0.6, 0x8a8e8b, 0, 0.06, 1.0));
  [-0.42, 0.42].forEach((x) => g.add(box(0.05, 0.5, 0.05, 0x6f736f, x, 0.25, 0.7)));
  g.userData = { lid, feed };
  return g;
}

// A weatherproof outlet on a short post, with a cord running toward the coop.
export function makeOutletPost(to) {
  const g = new THREE.Group();
  g.add(box(0.25, 2.2, 0.25, COLORS.woodDark, 0, 1.1, 0));
  g.add(box(0.32, 0.45, 0.2, 0x3b5a7a, 0, 1.7, 0.2));
  g.add(box(0.2, 0.12, 0.04, 0xe6e2d6, 0, 1.75, 0.31));
  if (to) {
    const end = to.clone();
    const mid = new THREE.Vector3(end.x / 2, 0.05, end.z / 2);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.55, 0.25), new THREE.Vector3(0, 0.08, 0.35), mid, new THREE.Vector3(end.x, 0.08, end.z), end]);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.035, 6, false), mat(0x2b2b2b));
    cord.castShadow = true;
    g.add(cord);
  }
  return g;
}
