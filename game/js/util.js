// Own Chicken Simulator: small shared helpers.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const money = (n) => {
  const v = Math.round(n * 100) / 100;
  const whole = Number.isInteger(v);
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mid = (r) => Math.round((r[0] + r[1]) / 2);
export const pickIn = (r) => Math.round(r[0] + Math.random() * (r[1] - r[0]));

// Game time: hours since the start. Day 1 starts at midnight.
export const dayOf = (hours) => Math.floor(hours / 24) + 1;
export const hourOf = (hours) => ((hours % 24) + 24) % 24;
export function clockText(hours) {
  const h = hourOf(hours);
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  const ap = hh < 12 ? "AM" : "PM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${ap}`;
}
export const dayPart = (hours) => {
  const h = hourOf(hours);
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
};
// The next 6 AM, in game hours (today's if it's still before 6).
export const nextMorning = (hours) => (dayOf(hours) - 1) * 24 + (hourOf(hours) < 6 ? 6 : 30);
