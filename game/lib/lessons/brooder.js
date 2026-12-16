// Own Chicken Simulator: brooder lesson pieces.
// Copied from coop-lab/brooder.js ("Chicks in the brooder") and adapted. The
// brooder box, the heat math and what the chicks say are the same; the
// lesson page wiring (createLab, controls, challenges) was taken out so the
// game's brooder can use them day by day.

import { THREE, rand, clamp, box, cyl, ownMat } from "../engine.js";
import { makeWaterer, setWatererLevel, makeFeeder, setFeederLevel } from "../models.js";

export const ROOM = 70;
export const SIZES = {
  roomy: { name: "Roomy", w: 4.2, d: 2.6, L: 0.85 },
  cramped: { name: "Cramped", w: 2, d: 1.5, L: 1.5 }, // a small box traps the heat
};
// About 95°F the first week, 5°F less each week after, down to room temperature.
export const target = (week) => Math.max(ROOM, 95 - 5 * (week - 1));

// The brooder box: bedding, walls, a heat plate at one end and food and
// water at the cool end. Returns the group and the bits that change.
export function buildBrooder(size = "roomy") {
  const s = SIZES[size];
  const hw = s.w / 2;
  const hd = s.d / 2;
  const wallH = 1.3;
  const wallMat = 0xf0d9a6;
  const g = new THREE.Group();
  g.add(box(s.w + 0.1, 0.05, s.d + 0.1, 0xc9a46a, 0, 0.025, 0));
  const bedding = box(s.w, 0.06, s.d, 0xf3e3a4, 0, 0.08, 0);
  g.add(bedding);
  const walls = new THREE.Group();
  walls.add(box(s.w + 0.1, wallH, 0.05, wallMat, 0, wallH / 2, -hd - 0.025));
  walls.add(box(0.05, wallH, s.d + 0.1, wallMat, -hw - 0.025, wallH / 2, 0));
  walls.add(box(0.05, wallH, s.d + 0.1, wallMat, hw + 0.025, wallH / 2, 0));
  walls.add(box(s.w + 0.1, 0.35, 0.05, wallMat, 0, 0.175, hd + 0.025));
  g.add(walls);
  const plateX = -hw + 0.6;
  const plate = new THREE.Group();
  plate.add(box(0.9, 0.06, 0.9, 0x3c3f44, 0, 0.42, 0));
  const glowMat = ownMat(0x7a2b1a, { emissive: 0xff5a2a, emissiveIntensity: 0.4 });
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.02, 0.82), glowMat);
  glow.position.y = 0.38;
  plate.add(glow);
  [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].forEach(([x, z]) => plate.add(cyl(0.025, 0.025, 0.4, 0x8a8f96, x, 0.2, z, 6)));
  plate.position.set(plateX, 0.1, 0);
  g.add(plate);
  const waterer = makeWaterer(0x2fa39a);
  waterer.scale.setScalar(0.38);
  waterer.position.set(hw - 0.45, 0.11, hd > 1 ? -0.55 : -0.35);
  setWatererLevel(waterer, 0.8);
  g.add(waterer);
  const feeder = makeFeeder();
  feeder.scale.setScalar(0.35);
  feeder.position.set(hw - 0.45, 0.11, hd > 1 ? 0.55 : 0.4);
  setFeederLevel(feeder, 0.8);
  g.add(feeder);
  const B = { s, hw, hd, plateX, food: [new THREE.Vector3(hw - 0.45, 0.11, waterer.position.z + 0.35), new THREE.Vector3(hw - 0.45, 0.11, feeder.position.z - 0.32)] };
  return { group: g, plate, glowMat, waterer, feeder, B };
}

export function setPlateGlow(glowMat, heat) {
  glowMat.emissiveIntensity = heat <= ROOM ? 0 : 0.3 + ((heat - ROOM) / 35) * 1.6;
}

// The temperature at distance d from the middle of the heat plate.
export function tempAt(B, d, heat) {
  if (heat <= ROOM) return ROOM;
  return ROOM + (heat - ROOM) * Math.exp(-Math.max(0, d - 0.42) / B.s.L);
}
export function maxDist(B) {
  const corners = [[B.hw, B.hd], [B.hw, -B.hd]];
  return Math.max(...corners.map(([x, z]) => Math.hypot(x - 0.12 - B.plateX, Math.abs(z) - 0.12)));
}
// A point about d from the plate's center, inside the walls.
export function spotAt(B, d) {
  for (let tries = 0; tries < 40; tries++) {
    const a = rand(-Math.PI * 0.75, Math.PI * 0.75);
    const x = B.plateX + Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (Math.abs(x) < B.hw - 0.12 && Math.abs(z) < B.hd - 0.12) return new THREE.Vector3(x, 0.11, z);
  }
  return new THREE.Vector3(B.hw - 0.14, 0.11, rand(-B.hd + 0.15, B.hd - 0.15));
}

// What the chicks are telling you: "cold", "hot", "warm" or "right".
// Works without the 3D box too (the 2D view uses the roomy size).
export function verdict(heat, week, size = "roomy") {
  const s = SIZES[size];
  const B = { s, hw: s.w / 2, hd: s.d / 2, plateX: -s.w / 2 + 0.6 };
  const t = target(week);
  const far = tempAt(B, maxDist(B), heat);
  if (heat < t - 2) return "cold";
  if (far > t + 3) return "hot";
  if (heat > t + 12) return "warm";
  return "right";
}

// Where a chick goes for a given heat (lesson's playHour, one chick at a time).
export function chickSpot(B, heat, week, i) {
  const t = target(week);
  const want = t + rand(-3, 3);
  const md = maxDist(B);
  let d;
  let mood = "ok";
  if (heat <= want) {
    d = rand(0, 0.28);
    mood = heat < t - 2 ? "cold" : "ok";
  } else {
    d = 0.42 + B.s.L * Math.log((heat - ROOM) / Math.max(1, want - ROOM));
    if (d > md - 0.1) {
      d = md;
      mood = "hot";
    }
  }
  let p = spotAt(B, clamp(d, 0, md));
  if (mood === "ok" && i % 3 === 0) p = B.food[i % 2].clone().add(new THREE.Vector3(rand(-0.15, 0.15), 0, rand(-0.12, 0.12)));
  if (mood === "hot") p = new THREE.Vector3(B.hw - 0.14 - rand(0, 0.12), 0.11, rand(-B.hd + 0.14, B.hd - 0.14));
  return { p, mood };
}

export const SAY = {
  cold: ["Too cold. They're piled up under the heat, peeping loudly.", "bad"],
  hot: ["Too hot. They're pressed against the far wall with beaks open and nowhere cooler to go.", "bad"],
  warm: ["A bit warm. They're avoiding the heat and staying near the far end. Still, turn it down.", ""],
  right: ["Just right. Some rest at the edge of the heat, others eat and drink, and they're quietly peeping.", "good"],
};

export const PARTS = {
  plate: "A radiant heat plate warms chicks from above, like a hen. It's much safer than a heat lamp, which can start a fire. Raise it as they grow.",
  thermo: "Measure at chick height, right at the edge of the heat. Then let the chicks tell you if it's right.",
  water: "Shallow, so chicks can't drown. Keep it away from the heat and raise it a little as they grow so it stays clean.",
  feeder: "Chick starter feed only for the first weeks. Keep it at the cool end so they leave the heat to eat.",
  bedding: "Pine shavings. For the first few days, paper towels over the shavings stop chicks from eating bedding. Avoid slick newspaper, which can hurt their legs.",
  walls: "Tall enough to keep drafts off and stop jumpers. A lid with mesh keeps out pets and older chicks who learn to fly.",
  room: "In a small brooder there's no cool side to escape to. Give chicks room to move away from the heat.",
};
