// Own Chicken Simulator: the keeper, a new low-poly person who does the chores.
// Faces +z like the hens. One unit is one foot.

import { THREE, box, ellipsoid, cyl, cone, lerpAngle } from "../lib/engine.js";

const SKIN = 0xe0a77d;
const SHIRT = 0xffc83d; // sunny yellow
const PANTS = 0x2f4a7a;
const BOOTS = 0x5a3b2a;
const CAP = 0x2fa39a; // teal cap, the game's own color

export function makeKeeper() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  // legs hinge at the hip
  const legs = [-0.32, 0.32].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 2.7, 0);
    pivot.add(box(0.42, 2.3, 0.45, PANTS, 0, -1.15, 0));
    pivot.add(box(0.5, 0.35, 0.75, BOOTS, 0, -2.5, 0.12));
    g.add(pivot);
    return pivot;
  });
  // chunky torso
  const torso = box(1.35, 1.9, 0.85, SHIRT, 0, 3.65, 0);
  body.add(torso);
  body.add(box(1.4, 0.25, 0.9, PANTS, 0, 2.75, 0)); // belt line
  // arms hinge at the shoulder
  const arms = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.85, 4.4, 0);
    pivot.add(box(0.36, 1.7, 0.4, SHIRT, 0, -0.85, 0));
    pivot.add(ellipsoid(0.22, 1, 1, 1, SKIN, 0, -1.8, 0, 0));
    body.add(pivot);
    return pivot;
  });
  // head with a big friendly nose and a cap
  const head = new THREE.Group();
  head.position.set(0, 5.25, 0);
  body.add(head);
  head.add(ellipsoid(0.62, 1, 1.05, 0.95, SKIN, 0, 0, 0, 0));
  head.add(ellipsoid(0.13, 1, 1, 1.2, 0xd88d68, 0, -0.05, 0.6, 0));
  [-0.22, 0.22].forEach((x) => head.add(ellipsoid(0.07, 1, 1.2, 1, 0x1c1c1c, x, 0.12, 0.55, 0)));
  head.add(cyl(0.66, 0.66, 0.32, CAP, 0, 0.45, 0, 8));
  const brim = box(0.9, 0.08, 0.6, CAP, 0, 0.32, 0.6);
  head.add(brim);
  head.add(cone(0.12, 0.15, 0xffffff, 0, 0.7, 0, 0, 0, 6));
  // a basket for eggs, shown when collecting
  const basket = new THREE.Group();
  basket.add(cyl(0.45, 0.35, 0.4, 0xb9874a, 0, 0, 0, 8));
  basket.add(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 4, 10, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true })));
  basket.children[1].position.y = 0.2;
  basket.position.set(0, -1.9, 0.2);
  basket.visible = false;
  arms[1].add(basket);

  g.userData = { body, legs, arms, head, basket, act: null, actT: 0, phase: 0, moving: false };
  g.scale.setScalar(0.62); // about 5.4 ft tall
  return g;
}

// Animate walking and the current action. Returns true while something moves.
export function updateKeeper(k, dt, t) {
  const u = k.userData;
  let moving = false;
  if (u.moving) {
    u.phase += dt * 9;
    const sw = Math.sin(u.phase) * 0.6;
    u.legs[0].rotation.x = sw;
    u.legs[1].rotation.x = -sw;
    u.arms[0].rotation.x = -sw * 0.8;
    u.arms[1].rotation.x = sw * 0.8;
    u.body.position.y = Math.abs(Math.cos(u.phase)) * 0.12;
    moving = true;
  } else if (u.act) {
    u.actT += dt;
    const a = u.act;
    const w = Math.sin(u.actT * 6);
    u.legs.forEach((l) => (l.rotation.x *= 0.8));
    if (a === "pour") {
      u.arms.forEach((p) => (p.rotation.x = -1.3 + w * 0.15));
      u.body.rotation.x = 0.2;
    } else if (a === "reach") {
      u.arms.forEach((p) => (p.rotation.x = -1.0 + w * 0.35));
      u.body.rotation.x = 0.35;
    } else if (a === "tap") {
      u.arms[1].rotation.x = -1.5 + Math.max(0, w) * 0.5;
      u.arms[0].rotation.x = 0;
    } else if (a === "hammer") {
      u.arms[1].rotation.x = -2.2 + Math.abs(w) * 1.4;
      u.arms[0].rotation.x = -0.8;
      u.body.rotation.x = 0.15;
    } else if (a === "look") {
      u.head.rotation.x = 0.4;
      u.head.rotation.y = Math.sin(u.actT * 1.5) * 0.5;
      u.body.rotation.x = 0.3;
    } else if (a === "carry") {
      u.arms.forEach((p) => (p.rotation.x = -1.1));
    } else if (a === "wave") {
      u.arms[1].rotation.z = 2.4 + w * 0.3;
    }
    moving = true;
  } else if (u.body.rotation.x || u.arms[0].rotation.x || u.legs[0].rotation.x || u.arms[1].rotation.z || u.head.rotation.x || u.head.rotation.y) {
    const k2 = Math.min(1, dt * 8);
    u.body.rotation.x = lerp(u.body.rotation.x, 0, k2);
    u.body.position.y = lerp(u.body.position.y, 0, k2);
    u.head.rotation.x = lerp(u.head.rotation.x, 0, k2);
    u.head.rotation.y = lerpAngle(u.head.rotation.y, 0, k2);
    u.arms.forEach((p) => {
      p.rotation.x = lerp(p.rotation.x, 0, k2);
      p.rotation.z = lerp(p.rotation.z, 0, k2);
    });
    u.legs.forEach((p) => (p.rotation.x = lerp(p.rotation.x, 0, k2)));
    if (Math.abs(u.body.rotation.x) + Math.abs(u.arms[0].rotation.x) + Math.abs(u.arms[1].rotation.x) + Math.abs(u.arms[1].rotation.z) + Math.abs(u.head.rotation.y) < 0.01) {
      u.body.rotation.x = 0;
      u.arms.forEach((p) => p.rotation.set(0, 0, 0));
      u.legs.forEach((p) => p.rotation.set(0, 0, 0));
      u.head.rotation.set(0, 0, 0);
    }
    moving = true;
  }
  return moving;
}

const lerp = (a, b, k) => a + (b - a) * k;
