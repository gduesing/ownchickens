// Own Chicken Simulator: coop builder.
// Copied from coop-lab/coop-builder.js and adapted. The original runs on page
// load and looks up fixed page elements; this copy is a plain function the
// game calls whenever the coop changes. It builds the same coop, run and
// parts (from builder-parts.js) into a group, and returns the same checks.
// Hens, eggs, "Play a day", the share link and the cost tab were taken out;
// the game does those itself.

import { THREE } from "./engine.js";
import { makeCoop, makeRun, makeOutletPost } from "./models.js";
import { PARTS, COOPS, RUNS, setupChecks, gearSpots } from "./builder-parts.js";

// The choices the builder understands, with the game's defaults.
export const DEFAULTS = { hens: 4, climate: "freezing", coop: "medium", run: "medium", nests: 1, light: false, door: false, water: "none", feed: "none", heater: false };

// Which parts' checks count for a coop design. Feed, water and the door are
// bought in the shop, so they are checked there instead.
const DESIGN_PARTS = ["nests"];

function makeContext(v, parent) {
  return {
    v: { ...DEFAULTS, ...v },
    objects: {},
    scene: { add: (o) => parent.add(o) },
  };
}

function coopOpts(c, extra = {}) {
  const o = { w: c.w, d: c.d, h: c.h, floorY: 2, x: -c.w / 2, z: 0, roosts: c.bars, window: true };
  Object.entries(extra).forEach(([k, val]) => {
    if (val !== undefined) o[k] = val;
  });
  return o;
}

// Build the coop and run into a new group. Returns everything the game needs
// to place hens, gear and the keeper. Coop space starts at x = -coop width.
export function buildCoop(values, opts = {}) {
  const group = new THREE.Group();
  const ctx = makeContext(values, group);
  const v = ctx.v;
  const c = COOPS[v.coop];
  const r = RUNS[v.run];

  const coop = makeCoop(coopOpts(c, { color: opts.color }));
  group.add(coop.group);
  coop.group.updateMatrixWorld(true);
  ctx.coop = coop;

  let run = null;
  let bounds;
  if (r.l) {
    const gap = Math.min(c.d, r.d) / 2;
    run = makeRun({ x0: 0, x1: r.l, z0: -r.d / 2, z1: r.d / 2, h: 6, gapLeft: [-gap, gap] });
    group.add(run.group);
    bounds = run.bounds;
  } else {
    bounds = { x0: 1.2, x1: 12, z0: -6, z1: 6, y: 0 };
  }
  ctx.run = run;
  ctx.spots = gearSpots(ctx);

  ctx.powerParts = [];
  PARTS.forEach((p) => {
    p.place(ctx);
    if (p.power?.(ctx)) ctx.powerParts.push(p.name.toLowerCase());
  });
  ctx.needsPower = ctx.powerParts.length > 0;
  if (ctx.needsPower) {
    const post = makeOutletPost(new THREE.Vector3(2.2, 2.0, 1.5));
    post.position.set(-c.w - 1.6, 0, -c.d / 2 - 1.6);
    group.add(post);
  }
  coop.setCutaway(false);
  coop.setDoor(true);
  return { group, coop, run, bounds, ctx, spots: ctx.spots };
}

// The checks for a design: space, roost, run and nest boxes, in the same
// { tone, title, text } shape the original builder's Check tab uses.
export function designChecks(values) {
  const group = new THREE.Group();
  const ctx = makeContext(values, group);
  const c = COOPS[ctx.v.coop];
  ctx.coop = makeCoop(coopOpts(c));
  group.add(ctx.coop.group);
  group.updateMatrixWorld(true);
  ctx.run = null;
  ctx.spots = gearSpots(ctx);
  PARTS.forEach((p) => DESIGN_PARTS.includes(p.key) && p.place(ctx));
  const out = [...setupChecks(ctx)];
  PARTS.forEach((p) => {
    if (DESIGN_PARTS.includes(p.key)) out.push(...p.check(ctx));
  });
  return out;
}

// The ground the coop and run cover, in feet (same sums as the original).
export function footprint(values) {
  const v = { ...DEFAULTS, ...values };
  const c = COOPS[v.coop];
  const r = RUNS[v.run];
  const half = Math.max(c.d, r.l ? r.d : 0) / 2 + 0.5;
  const x0 = -c.w - 0.5;
  const x1 = r.l ? r.l + 0.5 : 3;
  return { l: x1 - x0, w: half * 2 };
}
