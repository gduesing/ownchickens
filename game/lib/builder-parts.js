// Coop builder: the list of setup choices and coop parts.
//
// To add a new part, add one entry to PARTS. Each entry says:
//   key, name        id (also used in the share link) and the name people see
//   control          how it is picked in the Build tab: a toggle, slider or
//                    choice, in the same format the Coop Lab engine uses
//   text(ctx)        what the part does, shown in the Parts tab
//   place(ctx)       add its 3D objects to the coop and return the object to
//                    highlight, or nothing when the part is switched off
//   check(ctx)       feedback for the Check tab: [{ tone, title, text }]
//                    where tone is "good", "warn", "bad" or "" (just a note)
//   cost(ctx)        a line for the Cost tab, or nothing
//   power(ctx)       true when this part needs an outlet at the coop
//   day              optional hooks used by "Play a day": { morning, night,
//                    midday } that log what the part did
//
// ctx carries the current choices (ctx.v), the coop and run, the scene and a
// few helpers (see makeContext in coop-builder.js). One unit is one foot.

import { THREE } from "./engine.js";
import {
  makeBulb,
  setBulb,
  makeWaterer,
  makeHeatedBase,
  makeFeeder,
  makeAutoDoorKit,
  makePanelHeater,
  setHeater,
  makeTreadleFeeder,
} from "./models.js";

/* ------------------------------------------------------------------ */
/* Setup: flock, climate, coop and run                                 */
/* ------------------------------------------------------------------ */

export const COOPS = {
  small: { w: 4, d: 4, h: 4, bars: [{ y: 1.9, z: 0.9, len: 3.4 }], label: "4 x 4 ft" },
  medium: { w: 6, d: 4, h: 4, bars: [{ y: 2.1, z: 0.9, len: 5.2 }], label: "4 x 6 ft" },
  large: { w: 8, d: 6, h: 4.4, bars: [{ y: 2.3, z: 1.6, len: 7.2 }, { y: 1.7, z: 0.3, len: 7.2 }], label: "6 x 8 ft" },
};

export const RUNS = {
  none: { l: 0, d: 0, label: "None" },
  small: { l: 8, d: 6, label: "6 x 8 ft" },
  medium: { l: 12, d: 8, label: "8 x 12 ft" },
  large: { l: 16, d: 10, label: "10 x 16 ft" },
};

export const CLIMATES = {
  mild: { label: "Mild winters", freezes: false, harsh: false },
  freezing: { label: "Freezing winters", freezes: true, harsh: false },
  harsh: { label: "Often below 0°F", freezes: true, harsh: true },
};

export const SETUP = [
  { key: "hens", type: "slider", name: "Hens", min: 1, max: 16, value: 6, format: (v) => `${v}` },
  {
    key: "climate",
    type: "choice",
    name: "Your winters",
    value: "freezing",
    options: Object.entries(CLIMATES).map(([value, c]) => ({ value, label: c.label })),
  },
  {
    key: "coop",
    type: "choice",
    name: "Coop size",
    value: "medium",
    options: Object.entries(COOPS).map(([value, c]) => ({ value, label: c.label })),
  },
  {
    key: "run",
    type: "choice",
    name: "Run",
    value: "medium",
    options: Object.entries(RUNS).map(([value, r]) => ({ value, label: r.label })),
  },
];

/* ------------------------------------------------------------------ */
/* Numbers the checks lean on. Keep them in step with the guides.      */
/* ------------------------------------------------------------------ */

export const RULES = {
  coopSqFtPerHen: 4,
  runSqFtPerHen: 10,
  roostInPerHen: 8,
  hensPerNest: 4, // 1 box per 3 to 4 hens
  lightHours: 14, // hens lay well with about 14 hours of light
  waterPintsPerHen: 1, // a day, mild weather; roughly double in heat
  feedLbPerHen: 0.25, // a day
};

export const nestsNeeded = (hens) => Math.max(1, Math.ceil(hens / RULES.hensPerNest));

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const gallons = (pints) => {
  const g = pints / 8;
  return g < 1 ? `${(Math.round(g * 4) / 4).toFixed(2).replace(/0$/, "")} gallon` : `${Math.round(g * 2) / 2} gallons`;
};

// A price line from the site's own cost calculator assumptions
// (data/cost-assumptions.js), so the two never disagree.
export function costRange(id, tiers = ["budget", "premium"]) {
  const data = window.COST_ASSUMPTIONS;
  const item = data?.items?.find((i) => i.id === id);
  if (!item) return null;
  const lows = tiers.map((t) => item[t][0]);
  const highs = tiers.map((t) => item[t][1]);
  return [Math.min(...lows), Math.max(...highs)];
}

/* ------------------------------------------------------------------ */
/* Parts                                                               */
/* ------------------------------------------------------------------ */

export const PARTS = [
  /* ----- nest boxes ----- */
  {
    key: "nests",
    name: "Nest boxes",
    control: { type: "slider", min: 0, max: 6, value: 2, format: (v) => (v ? `${v}` : "None") },
    text(ctx) {
      const need = nestsNeeded(ctx.v.hens);
      return `A dark, cozy box where hens lay. Plan on 1 box for every 3 to 4 hens, so ${ctx.v.hens} hens need about ${plural(need, "box", "boxes")}. They sit lower than the roost so nobody sleeps in them.${ctx.v.nests ? ` Yours: ${ctx.placedNests}.` : " You haven't added any yet."}`;
    },
    place(ctx) {
      ctx.coop.setNests(ctx.v.nests, 0.45, false);
      ctx.placedNests = ctx.coop.nestSlots.length;
      return ctx.v.nests ? ctx.coop.parts.nests : null;
    },
    check(ctx) {
      const need = nestsNeeded(ctx.v.hens);
      const have = ctx.placedNests;
      const out = [];
      if (ctx.v.nests > have) {
        out.push({ tone: "warn", title: `Only ${plural(have, "box", "boxes")} fit`, text: `The back wall of a ${COOPS[ctx.v.coop].label} coop has room for ${have}. Pick a bigger coop or stack them.` });
      }
      if (!have) out.push({ tone: "bad", title: "No nest boxes", text: "Hens will lay on the floor or in a corner, and floor eggs get dirty, cracked or eaten." });
      else if (have < need) out.push({ tone: "bad", title: "Not enough nest boxes", text: `${ctx.v.hens} hens need about ${need}. With ${have}, expect a line in the morning and eggs on the floor.` });
      else if (have > need + 1) out.push({ tone: "warn", title: "More boxes than you need", text: `About ${need} is plenty. Hens all pick the same favorite anyway, and empty boxes turn into sleeping spots full of droppings.` });
      else out.push({ tone: "good", title: "Nest boxes", text: `${plural(have, "box", "boxes")} for ${plural(ctx.v.hens, "hen")}. They'll still crowd into one favorite, and that's normal.` });
      return out;
    },
    cost: () => ({ note: "Easy to build from scrap wood or a plastic tote. Not in our cost estimates yet." }),
  },

  /* ----- light on a timer ----- */
  {
    key: "light",
    name: "Light on a timer",
    control: { type: "toggle", value: false, on: "Adds morning light in winter", off: "Daylight only" },
    text: () =>
      "Hens lay best with about 14 hours of light. A light on a timer adds light in the early morning so winter days feel longer. Use a secured fixture made for the job, never a heat lamp, and it needs power at the coop.",
    place(ctx) {
      if (!ctx.v.light) return null;
      const b = makeBulb();
      b.position.set(0, ctx.coop.top - 0.55, ctx.coop.o.d * 0.1);
      ctx.coop.group.add(b);
      ctx.objects.bulb = b;
      return b;
    },
    check(ctx) {
      if (!ctx.v.light) {
        return [{ tone: "", title: "No extra light", text: "Laying slows down in short winter days. Many keepers let hens rest, and that's a fine choice." }];
      }
      return [
        {
          tone: "good",
          title: "Light on a timer",
          text: "Set it to come on in the early morning, not the evening, so hens go to roost at dusk on their own. Aim for about 14 hours of light in all.",
        },
      ];
    },
    cost: () => ({ note: "A timer and a fixture rated for damp spaces. Not in our cost estimates yet." }),
    power: (ctx) => ctx.v.light,
    day: {
      lightOn(ctx, on) {
        if (ctx.objects.bulb) setBulb(ctx.objects.bulb, on);
      },
    },
  },

  /* ----- automatic door ----- */
  {
    key: "door",
    name: "Automatic door",
    control: { type: "toggle", value: true, on: "Opens and closes itself", off: "You open and close it", warnWhen: false },
    text: (ctx) =>
      ctx.v.door
        ? "A motor slides the pop door up in the morning and down after dusk, on a light sensor or a timer. It still pays to check that it closed, and to change the battery on schedule."
        : "Without an automatic door, someone has to close the pop door every night after the hens go in, and open it every morning. Nights you're late are when predators get in.",
    place(ctx) {
      if (!ctx.v.door) return ctx.coop.parts.popdoor;
      const kit = makeAutoDoorKit();
      const o = ctx.coop.o;
      kit.position.set(o.w / 2 + 0.04, o.floorY + 0.65, 0);
      ctx.coop.group.add(kit);
      ctx.objects.doorKit = kit;
      return kit;
    },
    check(ctx) {
      if (ctx.v.door) {
        return [{ tone: "good", title: "Automatic door", text: "Closes after dusk even when you're late. Check it shut now and then, and keep the battery fresh." }];
      }
      return [{ tone: "warn", title: "Door closed by hand", text: "Works if you never miss a night. Most losses happen on the one night the door stayed open." }];
    },
    cost(ctx) {
      if (!ctx.v.door) return null;
      return { range: costRange("autoDoor", ["premium"]), note: "Battery or solar kits. See the housing guide for what to look for." };
    },
  },

  /* ----- waterer ----- */
  {
    key: "water",
    name: "Waterer",
    control: {
      type: "choice",
      value: "heated",
      options: [
        { value: "none", label: "None" },
        { value: "fount", label: "Fount" },
        { value: "heated", label: "Fount + heated base" },
      ],
    },
    text(ctx) {
      const pints = ctx.v.hens * RULES.waterPintsPerHen;
      return `Clean water all day, every day. ${ctx.v.hens} hens drink about ${gallons(pints)} a day in mild weather and roughly double that in the heat. A heated base keeps it from freezing in winter.`;
    },
    place(ctx) {
      if (ctx.v.water === "none") return null;
      const g = new THREE.Group();
      const w = makeWaterer();
      if (ctx.v.water === "heated") {
        const base = makeHeatedBase();
        g.add(base);
        w.position.y = 0.22;
        ctx.objects.heatedBase = base;
      }
      g.add(w);
      g.position.copy(ctx.spots.water);
      ctx.scene.add(g);
      ctx.objects.waterer = w;
      ctx.objects.waterGroup = g;
      return g;
    },
    check(ctx) {
      const c = CLIMATES[ctx.v.climate];
      const pints = ctx.v.hens * RULES.waterPintsPerHen;
      if (ctx.v.water === "none") return [{ tone: "bad", title: "No water", text: `Hens can't go a day without it. ${ctx.v.hens} hens need about ${gallons(pints)} a day.` }];
      if (c.freezes && ctx.v.water !== "heated") {
        return [{ tone: "bad", title: "Water will freeze", text: "In freezing weather a plain fount turns to ice by morning. A heated base, or swapping in thawed water twice a day, keeps hens drinking." }];
      }
      if (!c.freezes && ctx.v.water === "heated") {
        return [{ tone: "", title: "Heated base", text: "With mild winters you can skip the heated base and save the outlet." }];
      }
      return [{ tone: "good", title: "Water", text: `About ${gallons(pints)} a day for ${plural(ctx.v.hens, "hen")}, more in hot weather. Keep it in the shade and scrub it weekly.` }];
    },
    cost(ctx) {
      if (ctx.v.water === "none") return null;
      const lines = [{ label: "Waterer", range: costRange("waterer"), note: "A DIY bucket with nipples or cups up to a large waterer." }];
      if (ctx.v.water === "heated") lines.push({ label: "Heated base", range: costRange("heatedWater"), note: "Buy a listed product made for poultry." });
      return lines;
    },
    power: (ctx) => ctx.v.water === "heated",
  },

  /* ----- feeder ----- */
  {
    key: "feed",
    name: "Feeder",
    control: {
      type: "choice",
      value: "tube",
      options: [
        { value: "none", label: "None" },
        { value: "tube", label: "Hanging tube" },
        { value: "treadle", label: "Treadle" },
      ],
    },
    text(ctx) {
      const lb = ctx.v.hens * RULES.feedLbPerHen;
      return `${ctx.v.hens} hens eat about ${lb % 1 ? lb.toFixed(1) : lb} lb of layer feed a day. A hanging tube feeder is simple and cheap. A treadle feeder only opens when a hen steps on the plate, so it keeps rats, mice and wild birds out of the feed.`;
    },
    place(ctx) {
      if (ctx.v.feed === "none") return null;
      const f = ctx.v.feed === "treadle" ? makeTreadleFeeder() : makeFeeder();
      f.position.copy(ctx.spots.feed);
      if (ctx.v.feed === "treadle") f.rotation.y = Math.PI / 2;
      ctx.scene.add(f);
      ctx.objects.feeder = f;
      return f;
    },
    check(ctx) {
      const lb = ctx.v.hens * RULES.feedLbPerHen;
      const amount = `${lb % 1 ? lb.toFixed(1) : lb} lb`;
      if (ctx.v.feed === "none") return [{ tone: "bad", title: "No feeder", text: `Feed scattered on the ground gets wet and draws rats. ${ctx.v.hens} hens eat about ${amount} a day.` }];
      if (ctx.v.feed === "tube") return [{ tone: "good", title: "Tube feeder", text: `About ${amount} a day. Hang it at the height of the hens' backs and bring it in at night if rodents find it.` }];
      return [{ tone: "good", title: "Treadle feeder", text: `About ${amount} a day, and the lid keeps pests out. Give new hens a few days to learn the step plate.` }];
    },
    cost(ctx) {
      if (ctx.v.feed === "none") return null;
      return {
        range: costRange("feeder", ctx.v.feed === "treadle" ? ["premium"] : ["budget", "premium"]),
        note: ctx.v.feed === "treadle" ? "Treadle feeders sit at the top of the range." : "A DIY bucket feeder up to a sturdier hanging feeder.",
      };
    },
  },

  /* ----- heater ----- */
  {
    key: "heater",
    name: "Heater",
    control: { type: "toggle", value: false, on: "Flat panel heater", off: "No heat" },
    text: () =>
      "Most coops don't need heat. Cold-hardy hens stay warm by fluffing their feathers, as long as the coop is dry, vented up high and free of drafts at roost level. If you do add heat, use a flat panel heater made for coops, mounted away from bedding. Heat lamps cause coop fires.",
    place(ctx) {
      if (!ctx.v.heater) return null;
      const h = makePanelHeater();
      const o = ctx.coop.o;
      h.position.set(-o.w / 2 + 0.2, o.floorY + 2.1, 0.25);
      ctx.coop.group.add(h);
      ctx.objects.heater = h;
      return h;
    },
    check(ctx) {
      const c = CLIMATES[ctx.v.climate];
      if (!ctx.v.heater) {
        if (c.harsh) return [{ tone: "", title: "No heater", text: "Even below zero, cold-hardy breeds usually do fine in a dry, draft-free coop. Small, thin-combed or feather-footed breeds may need more help in long cold snaps." }];
        return [{ tone: "good", title: "No heater", text: "Right call for most flocks. Keep the coop dry and draft-free and keep the water thawed." }];
      }
      if (!c.freezes) return [{ tone: "warn", title: "Heater not needed", text: "With mild winters, heat only adds a fire risk and an electric bill. Hens can also struggle when they go from a heated coop into the cold." }];
      return [
        {
          tone: c.harsh ? "" : "warn",
          title: "Heater",
          text: c.harsh
            ? "Can help in long stretches well below zero, mostly for small or less cold-hardy breeds. Use a panel heater made for coops, never a heat lamp, and keep bedding away from it."
            : "Usually not needed in freezing winters. Hens handle the cold better than damp air or drafts. If you keep it, use a panel heater made for coops, never a heat lamp.",
        },
      ];
    },
    cost: (ctx) => (ctx.v.heater ? { note: "Flat panel heaters made for coops. Not in our cost estimates yet, plus winter power." } : null),
    power: (ctx) => ctx.v.heater,
    day: {
      heat(ctx, on) {
        if (ctx.objects.heater) setHeater(ctx.objects.heater, on);
      },
    },
  },
];

/* ------------------------------------------------------------------ */
/* Checks that are about the setup, not one part                       */
/* ------------------------------------------------------------------ */

export function setupChecks(ctx) {
  const out = [];
  const c = COOPS[ctx.v.coop];
  const r = RUNS[ctx.v.run];
  const hens = ctx.v.hens;
  const coopFt = (c.w * c.d) / hens;
  const roostIn = (c.bars.reduce((s, b) => s + b.len, 0) * 12) / hens;
  const coopFits = Math.floor((c.w * c.d) / RULES.coopSqFtPerHen);
  if (coopFt < RULES.coopSqFtPerHen) {
    out.push({ tone: "bad", title: "Coop is too small", text: `${c.label} is ${c.w * c.d} sq ft, room for about ${plural(coopFits, "hen")} at 4 sq ft each. Pick a bigger coop or fewer hens.` });
  } else {
    out.push({ tone: "good", title: "Coop space", text: `${c.label} gives each hen ${coopFt.toFixed(1)} sq ft. Plan on about 4.` });
  }
  if (roostIn < RULES.roostInPerHen) {
    out.push({ tone: "bad", title: "Roost is too short", text: `About ${Math.floor(roostIn)} inches per hen. They need 8 to 10, or the lowest hens sleep on the floor or in the nest boxes.` });
  } else {
    out.push({ tone: "good", title: "Roost", text: `About ${Math.round(roostIn)} inches of roost per hen, above the nest boxes.` });
  }
  if (!r.l) {
    out.push({ tone: "warn", title: "No run", text: "Free-ranging works if someone is around. A covered run keeps hens safe from hawks and dogs when you aren't." });
  } else {
    const runFt = (r.l * r.d) / hens;
    if (runFt < RULES.runSqFtPerHen) out.push({ tone: "bad", title: "Run is too small", text: `${r.label} gives each hen ${runFt.toFixed(1)} sq ft. Crowded runs lead to feather pecking. Plan on about 10.` });
    else out.push({ tone: "good", title: "Run space", text: `${r.label} gives each hen ${runFt.toFixed(1)} sq ft, with a wire roof against hawks.` });
  }
  if (ctx.needsPower) {
    out.push({ tone: "", title: "Power at the coop", text: `Your ${ctx.powerParts.join(", ").replace(/, ([^,]*)$/, " and $1")} need${ctx.powerParts.length === 1 ? "s" : ""} an outdoor-rated, GFCI-protected outlet, not a long indoor extension cord.` });
  }
  return out;
}

// Where the waterer and feeder go: just outside the pop door, in the run.
export function gearSpots(ctx) {
  const inRun = RUNS[ctx.v.run].l > 0;
  return {
    water: new THREE.Vector3(inRun ? 2.1 : 2.4, 0, -2.0),
    feed: new THREE.Vector3(inRun ? 2.1 : 2.4, 0, 2.0),
  };
}

