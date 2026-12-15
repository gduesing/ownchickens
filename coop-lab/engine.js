// Coop Lab shared engine.
// Every lesson page has the same stage and panel markup (built by
// tools/build_coop_lab.py). A lesson module builds its own 3D scene with the
// helpers here, then calls lab.start() with its challenges, parts, controls
// and actions. Plain ES module, no build step. three.js is vendored because
// the site's Content-Security-Policy only allows same-origin scripts.
// One unit in every scene is one foot.

import * as THREE from "../assets/vendor/three/three.module.min.js";

export { THREE };

export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const CANCELLED = Symbol("cancelled");

export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function clockText(h) {
  const hh = Math.floor(((h % 24) + 24) % 24);
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export const COLORS = {
  grass: 0x8fae68,
  grassDark: 0x6f9150,
  dirt: 0xb9a37a,
  wood: 0x9a7650,
  woodDark: 0x6e5236,
  coop: 0xa75535,
  trim: 0xf3ead6,
  roof: 0x3f5f42,
  metal: 0xb4b0a6,
  shavings: 0xd9c393,
  comb: 0xc0392b,
  beak: 0xe0a72e,
  water: 0x6fa8c7,
  ice: 0xe6f2f7,
  feed: 0xc9a45c,
};

/* ------------------------------------------------------------------ */
/* Mesh helpers                                                        */
/* ------------------------------------------------------------------ */

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, ...opts }));
  }
  return matCache.get(key);
}

// A material that is not shared, for things whose color or opacity changes.
export function ownMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, ...opts });
}

function shadowed(m) {
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const asMat = (c, opts) => (typeof c === "number" ? mat(c, opts) : c);

export function box(w, h, d, color, x = 0, y = 0, z = 0, opts) {
  const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), asMat(color, opts)));
  m.position.set(x, y, z);
  return m;
}

export function ellipsoid(r, sx, sy, sz, color, x = 0, y = 0, z = 0, detail = 1) {
  const m = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), asMat(color)));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  return m;
}

export function cone(r, h, color, x = 0, y = 0, z = 0, rx = 0, rz = 0, seg = 6) {
  const m = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), asMat(color)));
  m.position.set(x, y, z);
  m.rotation.x = rx;
  m.rotation.z = rz;
  return m;
}

export function cyl(rTop, rBottom, h, color, x = 0, y = 0, z = 0, seg = 14, opts) {
  const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), asMat(color, opts)));
  m.position.set(x, y, z);
  return m;
}

// A tube along points, for guts, cords and hoses.
export function tube(points, radius, color, segments = 48, opts) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const m = shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 10, false), asMat(color, opts)));
  m.userData.curve = curve;
  return m;
}

export function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Hardware cloth: a fine square grid. Drawn larger than life so it reads on screen.
export const wireTexture = canvasTexture(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = "rgba(70,72,70,0.95)";
  g.lineWidth = 5;
  g.strokeRect(0, 0, w, h);
});

export function meshPanel(w, h, opacityColor = 0xd8dcd6) {
  const t = wireTexture.clone();
  t.needsUpdate = true;
  t.repeat.set(Math.max(1, w * 2.2), Math.max(1, h * 2.2));
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ color: opacityColor, map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 })
  );
  return m;
}

// A text tag that always faces the camera.
export function makeLabel(text, opts = {}) {
  const size = opts.size ?? 0.5;
  const pad = 18;
  const font = "700 44px system-ui, -apple-system, Segoe UI, sans-serif";
  const probe = document.createElement("canvas").getContext("2d");
  let width = 300;
  if (probe) {
    probe.font = font;
    const m = probe.measureText(text);
    if (m && typeof m.width === "number" && m.width > 0) width = m.width;
  }
  const w = Math.ceil(width + pad * 2);
  const h = 72;
  const tex = canvasTexture(
    w,
    h,
    (g) => {
      g.fillStyle = opts.bg ?? "rgba(30,33,28,0.82)";
      const r = 24;
      g.beginPath();
      g.moveTo(r, 0);
      g.lineTo(w - r, 0);
      g.quadraticCurveTo(w, 0, w, r);
      g.lineTo(w, h - r);
      g.quadraticCurveTo(w, h, w - r, h);
      g.lineTo(r, h);
      g.quadraticCurveTo(0, h, 0, h - r);
      g.lineTo(0, r);
      g.quadraticCurveTo(0, 0, r, 0);
      g.fill();
      g.fillStyle = opts.color ?? "#fffdf6";
      g.font = font;
      g.textBaseline = "middle";
      g.fillText(text, pad, h / 2 + 2);
    },
    false
  );
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set((size * w) / h, size, 1);
  sprite.renderOrder = 20;
  sprite.userData.label = text;
  return sprite;
}

/* ------------------------------------------------------------------ */
/* The lab                                                             */
/* ------------------------------------------------------------------ */

export function createLab(opts = {}) {
  const stage = $("labStage");
  const canvas = $("labCanvas");
  const state = { busy: false, run: 0, done: new Set(), values: {}, hour: opts.hour ?? 10 };
  const lab = { THREE, stage, canvas, state, values: state.values, partObjects: {} };

  /* ----- renderer ----- */
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
  } catch (err) {
    renderer = null;
    $("labFallback").hidden = false;
  }
  lab.renderer = renderer;
  lab.has3D = !!renderer;

  /* ----- scene, camera, light ----- */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 400);
  lab.scene = scene;
  lab.camera = camera;

  const hemi = new THREE.HemisphereLight(0xeaf4f0, 0x5d6b3e, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sr = opts.shadowSize ?? 22;
  Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: 1, far: 120 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  lab.hemi = hemi;
  lab.sun = sun;

  const env = opts.env ?? "yard";
  lab.env = env;
  let stars = null;

  if (env === "yard") {
    scene.fog = new THREE.Fog(0xcfe3e0, 70, 160);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), mat(COLORS.grass));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    lab.ground = ground;
    const trees = opts.trees ?? [[-16, -14, 1.3], [16, -16, 1.1], [-22, 6, 1.2], [21, 9, 1.0], [2, -22, 1.4], [-6, 20, 0.9]];
    trees.forEach(([x, z, s]) => scene.add(makeTree(x, z, s)));
    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = 0.25 + Math.random() * 1.1;
      starPos.push(Math.cos(a) * Math.cos(e) * 150, Math.sin(e) * 150, Math.sin(a) * Math.cos(e) * 150);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.7, transparent: true, opacity: 0, fog: false }));
    scene.add(stars);
  } else {
    // studio: a soft backdrop and a round table to stand things on
    scene.background = new THREE.Color(opts.background ?? 0xe9ede4);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(opts.floorRadius ?? 14, 48), mat(opts.floorColor ?? 0xd9dccf));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    lab.ground = floor;
    hemi.intensity = 1.25;
    sun.position.set(8, 16, 10);
    sun.intensity = 2.1;
  }

  /* ----- time of day (yard only) ----- */
  const SKY_DAY = new THREE.Color(0xcfe3e0);
  const SKY_NIGHT = new THREE.Color(0x1a2236);
  const SKY_DUSK = new THREE.Color(0xe9a56b);
  const SUN_COLOR = new THREE.Color(0xfff1d6);
  const MOON_COLOR = new THREE.Color(0x9db3ff);
  const _c = new THREE.Color();
  const sky = new THREE.Color();
  lab.dayFactor = 1;
  lab.sunrise = opts.sunrise ?? 6.4;
  lab.sunset = opts.sunset ?? 20.1;
  lab.clockFormat = opts.clockFormat ?? clockText;

  lab.setHour = (h) => {
    h = ((h % 24) + 24) % 24;
    state.hour = h;
    if (env === "yard") {
      const rise = lab.sunrise;
      const set = lab.sunset;
      const day = smooth(rise - 0.8, rise + 1, h) * (1 - smooth(set - 0.9, set + 0.9, h));
      const dusk = Math.exp(-((h - set) ** 2) / 0.5) + Math.exp(-((h - rise) ** 2) / 0.4);
      lab.dayFactor = day;
      sky.copy(SKY_NIGHT).lerp(SKY_DAY, day).lerp(SKY_DUSK, Math.min(0.55, dusk * 0.55));
      scene.background = sky;
      scene.fog.color.copy(sky);
      hemi.intensity = 0.32 + 0.95 * day;
      hemi.color.copy(_c.set(0x8ea2d0).lerp(new THREE.Color(0xeaf4f0), day));
      const ang = ((h - rise) / (set - rise)) * Math.PI;
      const sunPos = new THREE.Vector3(Math.cos(ang) * 30, Math.max(4, Math.sin(ang) * 32), 14);
      const moonPos = new THREE.Vector3(-14, 26, 16);
      sun.position.copy(moonPos.lerp(sunPos, day));
      sun.color.copy(_c.copy(MOON_COLOR).lerp(SUN_COLOR, day));
      sun.intensity = 0.55 + 1.9 * day;
      stars.material.opacity = (1 - day) * 0.9;
      stage.classList.toggle("is-night", day < 0.35);
    }
    if (opts.clock !== false) lab.hudLeft(lab.clockFormat(h));
    lab.onHour?.(h);
  };

  lab.clockTo = (h, seconds) => {
    const h0 = state.hour;
    let h1 = h;
    while (h1 < h0) h1 += 24;
    return lab.tween(seconds, (k) => lab.setHour(h0 + (h1 - h0) * k));
  };

  /* ----- HUD, toast, log, readout ----- */
  lab.hudLeft = (text) => {
    $("labClock").textContent = text;
  };
  lab.hudRight = (text, tone = "") => {
    const el = $("labHens");
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle("is-loss", tone === "bad");
  };

  let toastTimer = 0;
  lab.toast = (text, tone = "", seconds = 3.4) => {
    const el = $("labToast");
    el.textContent = text;
    el.className = `lab-toast is-on${tone ? ` is-${tone}` : ""}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = "lab-toast"), seconds * 1000);
  };

  lab.stamp = opts.stamp ?? (() => (env === "yard" && opts.clock !== false ? lab.clockFormat(state.hour) : ""));
  lab.log = (text, tone = "", stamp = lab.stamp()) => {
    const li = document.createElement("li");
    if (tone) li.className = `is-${tone}`;
    if (stamp) {
      const b = document.createElement("b");
      b.textContent = stamp + " ";
      li.append(b);
    }
    li.append(document.createTextNode(text));
    $("labLog").append(li);
    $("labLog").scrollTop = $("labLog").scrollHeight;
  };
  lab.clearLog = () => {
    $("labLog").innerHTML = "";
  };

  // A small grid of live numbers above the controls.
  lab.readout = (items) => {
    const el = $("labReadout");
    if (!el) return;
    el.hidden = !items.length;
    el.innerHTML = "";
    items.forEach((it) => {
      const d = document.createElement("div");
      if (it.tone) d.className = `is-${it.tone}`;
      const dt = document.createElement("dt");
      dt.textContent = it.label;
      const dd = document.createElement("dd");
      dd.textContent = it.value;
      d.append(dt, dd);
      el.append(d);
    });
  };

  /* ----- challenges ----- */
  let steps = [];
  lab.complete = (id) => {
    if (state.done.has(id)) return false;
    const step = steps.find((s) => s.id === id);
    if (!step) return false;
    state.done.add(id);
    const li = document.querySelector(`[data-step="${id}"]`);
    if (li) li.classList.add("is-done");
    $("stepCount").textContent = `${state.done.size}/${steps.length}`;
    setTimeout(() => lab.toast(`Challenge done: ${step.title} (${state.done.size}/${steps.length})`, "good", 3.2), 1200);
    return true;
  };
  lab.isDone = (id) => state.done.has(id);

  /* ----- particles ----- */
  const particles = [];
  lab.burst = (pos, color, count = 14, speed = 2.2, size = 0.12, gravity = 4, floor = 0.03) => {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.4, size), mat(color));
      m.position.copy(pos);
      const v = new THREE.Vector3(rand(-1, 1), Math.random() * 1.4 + 0.4, rand(-1, 1)).multiplyScalar(speed);
      scene.add(m);
      particles.push({ m, v, life: 1.4 + Math.random() * 0.6, gravity, spin: Math.random() * 6, floor });
    }
  };
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.v.y -= p.gravity * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.spin * dt;
      p.m.rotation.z += p.spin * dt;
      if (p.m.position.y < p.floor) {
        p.m.position.y = p.floor;
        p.v.multiplyScalar(0.5);
      }
      if (p.life <= 0) {
        scene.remove(p.m);
        p.m.geometry.dispose();
        particles.splice(i, 1);
      }
    }
  }

  /* ----- parts ----- */
  let parts = [];
  lab.tag = (obj, key) => {
    obj.userData.part = key;
    lab.partObjects[key] = obj;
    return obj;
  };

  const helpers = [];
  lab.flash = (target, color = 0xe8c06f, seconds = 1.6) => {
    const obj = typeof target === "string" ? lab.partObjects[target] : target;
    if (!obj) return;
    const h = new THREE.BoxHelper(obj, color);
    h.material.depthTest = false;
    h.renderOrder = 10;
    scene.add(h);
    helpers.push({ h, obj, life: seconds });
  };

  let selectedHelper = null;
  lab.clearSelection = () => {
    if (selectedHelper) scene.remove(selectedHelper);
    selectedHelper = null;
  };

  lab.selectPart = (key, fly = false) => {
    const part = parts.find((p) => p.key === key);
    if (!part) return;
    const detail = $("partDetail");
    detail.innerHTML = "";
    const h = document.createElement("h3");
    h.textContent = part.name;
    const p = document.createElement("p");
    p.textContent = typeof part.text === "function" ? part.text() : part.text;
    detail.append(h, p);
    document.querySelectorAll("#partList button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.part === key)));
    lab.clearSelection();
    const obj = lab.partObjects[key];
    if (obj) {
      selectedHelper = new THREE.BoxHelper(obj, 0xe8c06f);
      selectedHelper.material.depthTest = false;
      selectedHelper.renderOrder = 11;
      scene.add(selectedHelper);
      if (fly) {
        const b = new THREE.Box3().setFromObject(obj);
        if (!b.isEmpty()) {
          const c = b.getCenter(new THREE.Vector3());
          const size = b.getSize(new THREE.Vector3()).length();
          lab.flyTo({ target: c, radius: Math.max(lab.minRadius * 1.4, size * 2.2) });
        }
      }
    }
    lab.onSelectPart?.(key);
  };

  /* ----- tasks: tiny promise-based animation runner ----- */
  let tasks = [];
  lab.addTask = (step) => {
    const runId = state.run;
    const p = new Promise((resolve, reject) => {
      tasks.push({ step, resolve, reject, runId });
    });
    // A task that is cancelled before anyone awaits it shouldn't show up as an
    // uncaught error. Awaiting it still throws CANCELLED as usual.
    p.catch(() => {});
    return p;
  };
  lab.cancelAll = () => {
    state.run++;
    const old = tasks;
    tasks = [];
    old.forEach((t) => t.reject(CANCELLED));
  };
  function updateTasks(dt) {
    const list = tasks.slice();
    for (const t of list) {
      if (t.runId !== state.run) continue;
      let done = false;
      try {
        done = t.step(dt);
      } catch (err) {
        tasks.splice(tasks.indexOf(t), 1);
        t.reject(err);
        continue;
      }
      if (done) {
        tasks.splice(tasks.indexOf(t), 1);
        t.resolve();
      }
    }
  }
  lab.wait = (seconds) => {
    let t = 0;
    return lab.addTask((dt) => (t += dt) >= seconds);
  };
  lab.tween = (seconds, fn) => {
    let t = 0;
    return lab.addTask((dt) => {
      t = Math.min(seconds, t + dt);
      const k = seconds > 0 ? t / seconds : 1;
      fn(k * k * (3 - 2 * k), k);
      return t >= seconds;
    });
  };
  const _v = new THREE.Vector3();
  lab.moveTo = (obj, points, speed, face = true) => {
    let i = 0;
    const pts = points.map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(...p)));
    obj.userData.moving = true;
    return lab.addTask((dt) => {
      let budget = speed * dt;
      while (budget > 0 && i < pts.length) {
        _v.subVectors(pts[i], obj.position);
        const d = _v.length();
        if (face && Math.hypot(_v.x, _v.z) > 0.02) {
          const target = Math.atan2(_v.x, _v.z);
          obj.rotation.y = lerpAngle(obj.rotation.y, target, Math.min(1, dt * 10));
        }
        if (d <= budget) {
          obj.position.copy(pts[i]);
          budget -= d;
          i++;
        } else {
          obj.position.addScaledVector(_v, budget / d);
          budget = 0;
        }
      }
      if (i >= pts.length) {
        obj.userData.moving = false;
        return true;
      }
      return false;
    });
  };
  lab.faceTo = (obj, angle, seconds = 0.35) => {
    const a0 = obj.rotation.y;
    return lab.tween(seconds, (k) => (obj.rotation.y = lerpAngle(a0, angle, k)));
  };

  // Run an action: lock the controls, and swallow the cancel when Stop is pressed.
  lab.guard = async (fn) => {
    if (state.busy) return;
    lab.cancelAll();
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      if (err !== CANCELLED) {
        console.error(err);
      }
    } finally {
      setBusy(false);
    }
  };

  /* ----- camera controls ----- */
  const v0 = opts.view ?? {};
  const DEFAULT_VIEW = {
    target: new THREE.Vector3(...(v0.target ?? [0, 2, 0])),
    radius: v0.radius ?? 24,
    theta: v0.theta ?? 0.6,
    phi: v0.phi ?? 1.08,
  };
  lab.DEFAULT_VIEW = DEFAULT_VIEW;
  lab.minRadius = v0.minRadius ?? 4;
  lab.maxRadius = v0.maxRadius ?? 70;
  lab.panLimit = v0.panLimit ?? 30;
  const view = { target: DEFAULT_VIEW.target.clone(), radius: DEFAULT_VIEW.radius, theta: DEFAULT_VIEW.theta, phi: DEFAULT_VIEW.phi };
  lab.view = view;
  let flight = null;

  function applyView() {
    view.phi = clamp(view.phi, 0.12, 1.5);
    view.radius = clamp(view.radius, lab.minRadius, lab.maxRadius);
    const s = Math.sin(view.phi);
    camera.position.set(
      view.target.x + view.radius * s * Math.sin(view.theta),
      view.target.y + view.radius * Math.cos(view.phi),
      view.target.z + view.radius * s * Math.cos(view.theta)
    );
    camera.lookAt(view.target);
  }

  lab.flyTo = (v) => {
    const t = v.target ? (v.target.isVector3 ? v.target.clone() : new THREE.Vector3(...v.target)) : view.target.clone();
    flight = {
      t: 0,
      from: { target: view.target.clone(), radius: view.radius, theta: view.theta, phi: view.phi },
      to: { target: t, radius: v.radius ?? view.radius, theta: v.theta ?? view.theta, phi: v.phi ?? view.phi },
    };
  };
  lab.resetView = () => lab.flyTo(DEFAULT_VIEW);

  function updateFlight(dt) {
    if (!flight) return;
    flight.t = Math.min(1, flight.t + dt / 0.7);
    const k = flight.t * flight.t * (3 - 2 * flight.t);
    view.target.lerpVectors(flight.from.target, flight.to.target, k);
    view.radius = flight.from.radius + (flight.to.radius - flight.from.radius) * k;
    view.theta = lerpAngle(flight.from.theta, flight.to.theta, k);
    view.phi = flight.from.phi + (flight.to.phi - flight.from.phi) * k;
    if (flight.t >= 1) flight = null;
  }

  function pan(dx, dy) {
    const s = view.radius * 0.0016;
    const right = new THREE.Vector3(Math.cos(view.theta), 0, -Math.sin(view.theta));
    const fwd = new THREE.Vector3(-Math.sin(view.theta), 0, -Math.cos(view.theta));
    view.target.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s);
    view.target.x = clamp(view.target.x, -lab.panLimit, lab.panLimit);
    view.target.z = clamp(view.target.z, -lab.panLimit, lab.panLimit);
  }

  canvas.tabIndex = 0;
  const pointers = new Map();
  let dragMode = null;
  let downAt = null;
  let pinch = null;

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    canvas.focus({ preventScroll: true });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* not all browsers allow capture here */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    flight = null;
    if (pointers.size === 1) {
      dragMode = e.button === 2 || e.shiftKey ? "pan" : "orbit";
      downAt = { x: e.clientX, y: e.clientY };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      downAt = null;
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      view.radius *= pinch.d / Math.max(1, d);
      pan(mx - pinch.mx, my - pinch.my);
      pinch = { d, mx, my };
    } else if (dragMode === "orbit") {
      view.theta -= dx * 0.006;
      view.phi -= dy * 0.006;
    } else if (dragMode === "pan") {
      pan(dx, dy);
    }
  });
  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5 && e.button === 0) pick(e);
    downAt = null;
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) dragMode = null;
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      flight = null;
      view.radius *= Math.exp(e.deltaY * 0.0012);
    },
    { passive: false }
  );

  const keys = new Set();
  canvas.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "+", "-", "="].includes(k)) {
      e.preventDefault();
      keys.add(k);
      flight = null;
    }
  });
  canvas.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  canvas.addEventListener("blur", () => keys.clear());

  function updateKeys(dt) {
    if (!keys.size) return;
    const step = 420 * dt;
    if (keys.has("w") || keys.has("arrowup")) pan(0, step);
    if (keys.has("s") || keys.has("arrowdown")) pan(0, -step);
    if (keys.has("a") || keys.has("arrowleft")) pan(step, 0);
    if (keys.has("d") || keys.has("arrowright")) pan(-step, 0);
    if (keys.has("q")) view.theta += 1.6 * dt;
    if (keys.has("e")) view.theta -= 1.6 * dt;
    if (keys.has("+") || keys.has("=")) view.radius *= 1 - dt;
    if (keys.has("-")) view.radius *= 1 + dt;
  }

  // Click picking. A lesson can register extra pickable objects (like hens)
  // with lab.pickables and handle the hit in onPick.
  const raycaster = new THREE.Raycaster();
  lab.pickables = [];
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const targets = [...lab.pickables, ...Object.values(lab.partObjects)];
    const hits = raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      let o = hit.object;
      let visible = true;
      for (let p = o; p; p = p.parent) if (!p.visible) visible = false;
      if (!visible || o.userData.noPick) continue;
      while (o && !o.userData.part && !o.userData.pick) o = o.parent;
      if (!o) continue;
      if (lab.onPick && lab.onPick(o, hit) === true) return;
      if (o.userData.part) {
        lab.selectPart(o.userData.part, false);
        lab.selectTab?.("tab-parts");
      }
      return;
    }
  }

  /* ----- panel ----- */
  function setBusy(busy) {
    state.busy = busy;
    document.querySelectorAll("[data-lab-lock]").forEach((el) => (el.disabled = busy));
    const reset = $("resetBtn");
    if (reset) reset.textContent = busy ? "Stop" : "Reset";
    lab.onBusy?.(busy);
  }
  lab.setBusy = setBusy;

  function buildTabs() {
    const tabs = [...document.querySelectorAll('.lab-tabs [role="tab"]')];
    const select = (tab) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        $(t.getAttribute("aria-controls")).hidden = !on;
      });
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab));
      tab.addEventListener("keydown", (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
        if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (next) {
          e.preventDefault();
          next.focus();
          select(next);
        }
      });
    });
    lab.selectTab = (id) => {
      const t = $(id);
      if (t) select(t);
    };
  }

  const controlDefs = {};
  function syncControl(key) {
    const def = controlDefs[key];
    const v = state.values[key];
    const row = document.querySelector(`[data-ctl="${key}"]`);
    if (!row) return;
    if (def.type === "toggle") {
      row.querySelector("button").setAttribute("aria-checked", String(!!v));
      row.querySelector(".lab-defense-label span").textContent = v ? def.on : def.off;
      row.classList.toggle("is-weak", def.warnWhen !== undefined && v === def.warnWhen);
    } else if (def.type === "slider") {
      const input = row.querySelector("input");
      input.value = String(v);
      row.querySelector("output").textContent = def.format ? def.format(v) : String(v);
      if (def.note) row.querySelector(".lab-ctl-note").textContent = def.note(v);
    } else if (def.type === "choice") {
      row.querySelectorAll("[data-value]").forEach((b) => {
        const on = b.dataset.value === String(v);
        b.setAttribute("aria-checked", String(on));
        b.tabIndex = on ? 0 : -1;
      });
      if (def.note) row.querySelector(".lab-ctl-note").textContent = def.note(v);
    }
  }

  lab.set = (key, value, fire = true) => {
    state.values[key] = value;
    syncControl(key);
    if (fire) lab.onControl?.(key, value);
  };

  function buildControls(list) {
    const ul = $("controlList");
    ul.innerHTML = "";
    list.forEach((def) => {
      controlDefs[def.key] = def;
      state.values[def.key] = def.value;
      const li = document.createElement("li");
      li.dataset.ctl = def.key;
      const id = `ctl-${def.key}`;
      const lock = def.live ? "" : " data-lab-lock";
      if (def.type === "toggle") {
        li.className = "lab-defense";
        li.innerHTML = `<span class="lab-defense-label" id="${id}"><strong></strong><span></span></span>
          <button class="lab-toggle" type="button" role="switch" aria-checked="false" aria-labelledby="${id}"${lock}></button>`;
        li.querySelector("strong").textContent = def.name;
        li.querySelector("button").addEventListener("click", () => {
          if (state.busy && !def.live) return;
          lab.set(def.key, !state.values[def.key]);
        });
      } else if (def.type === "slider") {
        li.className = "lab-ctl-slider";
        li.innerHTML = `<label for="${id}"><span></span><output for="${id}"></output></label>
          <input type="range" id="${id}" min="${def.min}" max="${def.max}" step="${def.step ?? 1}"${lock} />
          ${def.note ? '<span class="lab-ctl-note"></span>' : ""}`;
        li.querySelector("label span").textContent = def.name;
        li.querySelector("input").addEventListener("input", (e) => {
          if (state.busy && !def.live) return;
          lab.set(def.key, Number(e.target.value));
        });
      } else if (def.type === "choice") {
        li.className = "lab-ctl-choice";
        const name = document.createElement("span");
        name.className = "lab-ctl-name";
        name.id = id;
        name.textContent = def.name;
        const seg = document.createElement("div");
        seg.className = "lab-seg";
        seg.setAttribute("role", "radiogroup");
        seg.setAttribute("aria-labelledby", id);
        def.options.forEach((o, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("role", "radio");
          b.dataset.value = String(o.value);
          if (!def.live) b.setAttribute("data-lab-lock", "");
          b.textContent = o.label;
          b.addEventListener("click", () => {
            if (state.busy && !def.live) return;
            lab.set(def.key, o.value);
          });
          b.addEventListener("keydown", (e) => {
            let j = null;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % def.options.length;
            if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + def.options.length) % def.options.length;
            if (j === null) return;
            e.preventDefault();
            if (state.busy && !def.live) return;
            lab.set(def.key, def.options[j].value);
            seg.children[j].focus();
          });
          seg.append(b);
        });
        li.append(name, seg);
        if (def.note) {
          const n = document.createElement("span");
          n.className = "lab-ctl-note";
          li.append(n);
        }
      }
      ul.append(li);
      syncControl(def.key);
    });
  }

  function buildActions(actions, onReset) {
    const row = $("actionRow");
    row.innerHTML = "";
    actions.forEach((a, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `button ${i === 0 ? "primary" : "secondary-dark"} lab-play`;
      b.id = a.id;
      b.textContent = a.label;
      b.setAttribute("data-lab-lock", "");
      b.addEventListener("click", () => lab.guard(() => a.run()));
      row.append(b);
    });
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "button secondary-dark";
    reset.id = "resetBtn";
    reset.textContent = "Reset";
    reset.addEventListener("click", () => {
      const wasBusy = state.busy;
      lab.cancelAll();
      setBusy(false);
      onReset?.(wasBusy);
    });
    row.append(reset);
    row.classList.toggle("has-more", actions.length > 1);
  }

  /* ----- frame loop ----- */
  const frameFns = [];
  lab.onFrame = (fn) => frameFns.push(fn);

  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    if (renderer) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(stage);
  else window.addEventListener("resize", resize);

  const clock = new THREE.Clock();
  lab.elapsed = 0;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    lab.elapsed += dt;
    updateTasks(dt);
    frameFns.forEach((fn) => fn(dt, lab.elapsed));
    updateParticles(dt);
    updateKeys(dt);
    updateFlight(dt);
    for (let i = helpers.length - 1; i >= 0; i--) {
      const f = helpers[i];
      f.life -= dt;
      f.h.update();
      f.h.visible = Math.floor(f.life * 6) % 2 === 0;
      if (f.life <= 0) {
        scene.remove(f.h);
        f.h.geometry.dispose();
        helpers.splice(i, 1);
      }
    }
    if (selectedHelper) selectedHelper.update();
    applyView();
    if (renderer) renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  /* ----- start ----- */
  // cfg: { steps, parts, controls, actions, reset, onControl, onPick, cutaway }
  lab.start = (cfg) => {
    steps = cfg.steps ?? [];
    parts = cfg.parts ?? [];
    lab.onControl = cfg.onControl;
    if (cfg.onPick) lab.onPick = cfg.onPick;
    buildTabs();

    $("stepList").innerHTML = "";
    steps.forEach((s) => {
      const li = document.createElement("li");
      li.dataset.step = s.id;
      const d = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = s.title;
      const span = document.createElement("span");
      span.textContent = s.text;
      d.append(strong, span);
      li.append(d);
      $("stepList").append(li);
    });
    $("stepCount").textContent = `0/${steps.length}`;

    const partList = $("partList");
    partList.innerHTML = "";
    parts.forEach((p) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.part = p.key;
      b.setAttribute("aria-pressed", "false");
      b.textContent = p.name;
      li.append(b);
      partList.append(li);
    });
    partList.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-part]");
      if (b) lab.selectPart(b.dataset.part, true);
    });

    buildControls(cfg.controls ?? []);
    buildActions(cfg.actions ?? [], cfg.reset);

    const cut = $("cutawayBtn");
    if (cfg.cutaway) {
      cut.hidden = false;
      cut.textContent = cfg.cutawayLabel ?? "Cutaway";
      cut.addEventListener("click", () => {
        const on = cut.getAttribute("aria-pressed") !== "true";
        cut.setAttribute("aria-pressed", String(on));
        cfg.cutaway(on);
      });
      lab.setCutaway = (on) => {
        cut.setAttribute("aria-pressed", String(on));
        cfg.cutaway(on);
      };
    } else {
      cut.hidden = true;
      lab.setCutaway = () => {};
    }
    $("viewBtn").addEventListener("click", () => lab.resetView());

    if (!renderer) {
      lab.log("The 3D view isn't running in this browser, so the lesson plays out here in words.", "", "");
    }
    lab.setHour(state.hour);
    resize();
    requestAnimationFrame(frame);
  };

  return lab;
}

/* ------------------------------------------------------------------ */
/* Shared scenery                                                      */
/* ------------------------------------------------------------------ */

export function makeTree(x, z, s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.35 * s, 0.5 * s, 4 * s, COLORS.woodDark, 0, 2 * s, 0, 7));
  g.add(cone(2.6 * s, 5 * s, 0x587d45, 0, 5.4 * s, 0, 0, 0, 7));
  g.add(cone(2.1 * s, 4 * s, 0x6a8f52, 0, 7.4 * s, 0, 0, 0, 7));
  g.position.set(x, 0, z);
  return g;
}

export function makeShrub(x, z, s = 1) {
  const g = new THREE.Group();
  g.add(ellipsoid(1, 1.2, 0.8, 1, 0x6a8f52, 0, 0.6, 0));
  g.add(ellipsoid(0.8, 1, 0.8, 1, 0x587d45, 0.7, 0.5, 0.4));
  g.scale.setScalar(s);
  g.position.set(x, 0, z);
  return g;
}
