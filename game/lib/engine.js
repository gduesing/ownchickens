// Own Chicken Simulator engine.
// Copied from coop-lab/engine.js and adapted for the game. The mesh helpers
// are the same. createLab (which looked up fixed lesson-page elements) is
// replaced by createTicker, a frame loop shared by the 3D and 2D views, and
// createWorld, a phone-friendly 3D view: fixed camera, 30 fps cap, renders
// only when something moves, pauses when the tab is hidden, and a low-end
// mode (lower resolution, no shadows, no antialiasing).
// Plain ES module, no build step. three.js is the site's vendored copy.
// One unit in every scene is one foot.

import * as THREE from "../../assets/vendor/three/three.module.min.js";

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

// The game's own bright, low-poly palette (the Coop Lab copy used earthier colors).
export const COLORS = {
  grass: 0x86d35b,
  grassDark: 0x63b244,
  dirt: 0xe3c58d,
  wood: 0xc98d55,
  woodDark: 0x8a5a33,
  coop: 0x2fa39a,
  trim: 0xfff6df,
  roof: 0xff7a59,
  metal: 0xc3ccd2,
  shavings: 0xf3dd9c,
  comb: 0xe8342f,
  beak: 0xffb52e,
  water: 0x5fc4e8,
  ice: 0xe6f2f7,
  feed: 0xe8b65a,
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
/* The ticker: a frame loop with small promise-based animations        */
/* ------------------------------------------------------------------ */

// Shared by the 3D view and the 2D fallback. Runs at most 30 frames a
// second, stops while the tab is hidden, and only asks for a redraw when a
// task or a frame function says something moved.
export function createTicker(draw) {
  const FRAME = 1000 / 30;
  const t = { elapsed: 0, running: false, dirty: true };
  let tasks = [];
  const frameFns = [];
  let raf = 0;
  let last = 0;
  let run = 0;

  t.addTask = (step) => {
    const runId = run;
    const p = new Promise((resolve, reject) => tasks.push({ step, resolve, reject, runId }));
    p.catch(() => {});
    t.wake();
    return p;
  };
  t.cancelAll = () => {
    run++;
    const old = tasks;
    tasks = [];
    old.forEach((x) => x.reject(CANCELLED));
  };
  t.busy = () => tasks.length > 0;
  t.wait = (seconds) => {
    let s = 0;
    return t.addTask((dt) => (s += dt) >= seconds);
  };
  t.tween = (seconds, fn) => {
    let s = 0;
    return t.addTask((dt) => {
      s = Math.min(seconds, s + dt);
      const k = seconds > 0 ? s / seconds : 1;
      fn(k * k * (3 - 2 * k), k);
      return s >= seconds;
    });
  };
  // Walk an object (anything with position {x, y, z} and rotation.y) along points.
  t.moveTo = (obj, points, speed, face = true) => {
    let i = 0;
    const pts = points.map((p) => ({ x: p.x ?? p[0], y: p.y ?? p[1] ?? 0, z: p.z ?? p[2] }));
    if (obj.userData) obj.userData.moving = true;
    return t.addTask((dt) => {
      let budget = speed * dt;
      while (budget > 0 && i < pts.length) {
        const dx = pts[i].x - obj.position.x;
        const dy = pts[i].y - obj.position.y;
        const dz = pts[i].z - obj.position.z;
        const d = Math.hypot(dx, dy, dz);
        if (face && Math.hypot(dx, dz) > 0.02) obj.rotation.y = lerpAngle(obj.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 10));
        if (d <= budget) {
          obj.position.x = pts[i].x;
          obj.position.y = pts[i].y;
          obj.position.z = pts[i].z;
          budget -= d;
          i++;
        } else {
          const k = budget / d;
          obj.position.x += dx * k;
          obj.position.y += dy * k;
          obj.position.z += dz * k;
          budget = 0;
        }
      }
      if (i >= pts.length) {
        if (obj.userData) obj.userData.moving = false;
        return true;
      }
      return false;
    });
  };
  // fn(dt, elapsed) returns true while it is moving something.
  t.onFrame = (fn) => {
    frameFns.push(fn);
    t.wake();
  };
  t.invalidate = () => {
    t.dirty = true;
    t.wake();
  };

  function step(now) {
    raf = 0;
    if (document.hidden) return;
    if (now - last < FRAME - 2) {
      raf = requestAnimationFrame(step);
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000 || FRAME / 1000);
    last = now;
    t.elapsed += dt;
    let moving = false;
    const list = tasks.slice();
    for (const x of list) {
      if (x.runId !== run) continue;
      let done = false;
      try {
        done = x.step(dt);
      } catch (err) {
        tasks.splice(tasks.indexOf(x), 1);
        x.reject(err);
        continue;
      }
      moving = true;
      if (done) {
        tasks.splice(tasks.indexOf(x), 1);
        x.resolve();
      }
    }
    frameFns.forEach((fn) => {
      if (fn(dt, t.elapsed)) moving = true;
    });
    if (moving || t.dirty) {
      draw(dt);
      t.dirty = false;
    }
    // keep going only while something moves; otherwise sleep until woken
    if (moving || tasks.length) raf = requestAnimationFrame(step);
    else t.running = false;
  }

  t.wake = () => {
    if (raf || document.hidden) return;
    t.running = true;
    last = performance.now() - FRAME;
    raf = requestAnimationFrame(step);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    } else {
      t.dirty = true;
      t.wake();
    }
  });
  // Hens wander on their own, so look again now and then even when idle.
  setInterval(() => t.wake(), 1500);
  return t;
}

/* ------------------------------------------------------------------ */
/* The 3D world                                                        */
/* ------------------------------------------------------------------ */

// Returns null when WebGL can't start, so the caller can use the 2D view.
export function createWorld(canvas, opts = {}) {
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.lowEnd, powerPreference: "low-power" });
    if (!renderer.getContext()) throw new Error("no context");
  } catch (err) {
    return null;
  }
  const world = { THREE, canvas, renderer, lowEnd: !!opts.lowEnd };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.3, 300);
  world.scene = scene;
  world.camera = camera;

  const hemi = new THREE.HemisphereLight(0xf2fbff, 0x6b8f3a, 1.35);
  const sun = new THREE.DirectionalLight(0xfff3d9, 2.3);
  sun.position.set(18, 30, 16);
  const sr = 34;
  Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: 1, far: 90 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);
  world.hemi = hemi;
  world.sun = sun;

  const ticker = createTicker(() => renderer.render(scene, camera));
  world.ticker = ticker;

  world.setLowEnd = (on) => {
    world.lowEnd = on;
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(on ? Math.min(1, dpr) * 0.7 : Math.min(dpr, 1.75));
    renderer.shadowMap.enabled = !on;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = !on;
    sun.shadow.mapSize.set(1024, 1024);
    scene.traverse((m) => {
      if (m.material) m.material.needsUpdate = true;
    });
    resize();
  };

  /* ----- sky and light by the hour ----- */
  const SKY_DAY = new THREE.Color(0xa8e3f0);
  const SKY_NIGHT = new THREE.Color(0x24305a);
  const SKY_DUSK = new THREE.Color(0xffb27a);
  const sky = new THREE.Color();
  scene.background = sky;
  world.setHour = (h) => {
    h = ((h % 24) + 24) % 24;
    const day = smooth(5.6, 7.4, h) * (1 - smooth(19.2, 20.8, h));
    const dusk = Math.exp(-((h - 20) ** 2) / 0.6) + Math.exp(-((h - 6.4) ** 2) / 0.5);
    sky.copy(SKY_NIGHT).lerp(SKY_DAY, day).lerp(SKY_DUSK, Math.min(0.5, dusk * 0.5));
    hemi.intensity = 0.45 + 0.95 * day;
    sun.intensity = 0.35 + 2.0 * day;
    world.dayFactor = day;
    ticker.invalidate();
  };

  /* ----- fixed camera, with a few set views ----- */
  // fitW: the width in feet that must stay in view, so a tall phone screen
  // backs the camera up instead of cutting off the sides.
  const view = { target: new THREE.Vector3(0, 2, 0), radius: 60, theta: 0.5, phi: 1.0, fitW: 0 };
  function applyView() {
    const s = Math.sin(view.phi);
    const halfH = Math.tan((camera.fov * Math.PI) / 360);
    const need = view.fitW ? view.fitW / 2 / Math.max(0.05, halfH * camera.aspect) : 0;
    const radius = Math.max(view.radius, need);
    camera.position.set(view.target.x + radius * s * Math.sin(view.theta), view.target.y + radius * Math.cos(view.phi), view.target.z + radius * s * Math.cos(view.theta));
    camera.lookAt(view.target);
  }
  world.setView = (v, seconds = 0.8) => {
    const from = { target: view.target.clone(), radius: view.radius, theta: view.theta, phi: view.phi, fitW: view.fitW };
    const to = { target: new THREE.Vector3(...v.target), radius: v.radius, theta: v.theta ?? from.theta, phi: v.phi ?? from.phi, fitW: v.fitW ?? 0 };
    if (!seconds) {
      Object.assign(view, { target: to.target, radius: to.radius, theta: to.theta, phi: to.phi, fitW: to.fitW });
      applyView();
      ticker.invalidate();
      return Promise.resolve();
    }
    return ticker.tween(seconds, (k) => {
      view.target.lerpVectors(from.target, to.target, k);
      view.radius = from.radius + (to.radius - from.radius) * k;
      view.theta = lerpAngle(from.theta, to.theta, k);
      view.phi = from.phi + (to.phi - from.phi) * k;
      view.fitW = from.fitW + (to.fitW - from.fitW) * k;
      applyView();
    });
  };

  /* ----- size ----- */
  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole yard in view on a tall phone screen
    camera.fov = w / h < 0.9 ? 52 : 40;
    camera.updateProjectionMatrix();
    applyView();
    ticker.invalidate();
  }
  world.resize = resize;
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentElement);
  else window.addEventListener("resize", resize);

  /* ----- tapping things in the yard ----- */
  const ray = new THREE.Raycaster();
  world.pickables = [];
  canvas.addEventListener("click", (e) => {
    if (!world.onPick || !world.pickables.length) return;
    const r = canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(p, camera);
    const hit = ray.intersectObjects(world.pickables, true)[0];
    if (!hit) return;
    let o = hit.object;
    while (o && !o.userData.pick) o = o.parent;
    if (o) world.onPick(o.userData.pick);
  });

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    opts.onLost?.();
  });

  world.setLowEnd(world.lowEnd);
  applyView();
  return world;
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
