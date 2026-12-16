// Own Chicken Simulator: where things are in the backyard, in feet.
// Shared by the 3D view and the 2D fallback so the keeper walks the same
// paths in both. +x is right, +z is toward the street (and the camera).

import { COOPS, RUNS } from "../lib/builder-parts.js";

export const FENCE = { x0: -36, x1: 36, z0: -26, z1: 24 };
export const HOUSE = { x: -22, z: -17, w: 22, d: 13, h: 11 };
export const BACK_DOOR = { x: -16, z: -10 };
export const HOME = { x: -14, z: -6 }; // where the keeper waits
export const TABLE = { x: -21, z: 7, w: 6, d: 3.6, h: 2.6 }; // the brooder table
export const COOP_AT = { x: 6, z: -8 }; // the coop's pop-door wall; coop to the left, run to the right
export const STAND = { x: 25, z: 17 }; // the farm stand by the front fence
export const LANE_Z = 9; // the keeper walks along here between places

// The coop and run the player picked. Sizes come from the copied builder.
export function coopLayout(design) {
  const c = COOPS[design.coop] || COOPS.medium;
  const r = RUNS[design.run] || RUNS.medium;
  const runD = r.l ? r.d : 6;
  const runL = r.l || 8;
  return {
    c,
    r,
    x0: COOP_AT.x - c.w, // coop's left wall
    x1: COOP_AT.x + runL, // run's right side
    z0: COOP_AT.z - Math.max(c.d, runD) / 2,
    z1: COOP_AT.z + Math.max(c.d, runD) / 2,
    coopZ0: COOP_AT.z - c.d / 2,
    coopZ1: COOP_AT.z + c.d / 2,
    runFront: COOP_AT.z + runD / 2,
    // gear just inside the run's front fence
    feeder: { x: COOP_AT.x + 2.6, z: COOP_AT.z + runD / 2 - 1.5 },
    waterer: { x: COOP_AT.x + 5.4, z: COOP_AT.z + runD / 2 - 1.5 },
  };
}

// Where the keeper stands for each chore, and the way there. Each path
// starts from the lane so the keeper never walks through the coop.
export function spotsFor(design) {
  const L = coopLayout(design);
  const front = L.runFront + 1.4;
  const left = L.x0 - 2.5;
  const behind = L.coopZ0 - 1.6;
  const lane = Math.max(LANE_Z, front + 2);
  const via = (x, z) => [{ x, z: lane }, { x, z }];
  return {
    home: { path: via(HOME.x, HOME.z), face: { x: HOME.x, z: HOME.z + 5 } },
    brooder: { path: via(TABLE.x, TABLE.z + TABLE.d / 2 + 1.2), face: { x: TABLE.x, z: TABLE.z } },
    feeder: { path: via(L.feeder.x, front), face: L.feeder },
    waterer: { path: via(L.waterer.x, front), face: L.waterer },
    door: { path: via(COOP_AT.x + 0.8, front), face: { x: COOP_AT.x, z: COOP_AT.z } },
    nest: { path: [{ x: left, z: lane }, { x: left, z: behind }, { x: L.x0 + 1.6, z: behind }], face: { x: L.x0 + 1.6, z: L.coopZ0 + 1 } },
    build: { path: via((L.x0 + COOP_AT.x) / 2, L.coopZ1 + 1.6), face: { x: (L.x0 + COOP_AT.x) / 2, z: COOP_AT.z } },
    stand: { path: via(STAND.x - 2.6, STAND.z), face: { x: STAND.x, z: STAND.z } },
  };
}

// Keeper walks: from wherever they are, out to the lane, then along the path.
// prev is the spot they're leaving; from behind the coop they go back the way they came.
export function routeTo(from, spot, prev) {
  const pts = prev && prev !== spot ? prev.path.slice(0, -1).reverse() : [];
  const start = pts.length ? pts[pts.length - 1] : from;
  const lane = spot.path[0].z;
  if (Math.abs(start.z - lane) > 0.5) pts.push({ x: start.x, z: lane });
  return [...pts, ...spot.path];
}

// The save's coop as the copied builder's values. Feed, water and the door
// are bought in the shop, so the builder doesn't place them.
export function designOf(s) {
  return { hens: Math.max(1, s.coop.hens), climate: "freezing", coop: s.coop.size, run: s.coop.run, nests: s.coop.nests, light: false, door: false, water: "none", feed: "none", heater: false };
}
