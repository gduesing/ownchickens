// Own Chicken Simulator: achievements.
// Each one is earned once and saved with the day it was earned.

import { dayOf } from "./util.js";

export const ACHIEVEMENTS = [
  { id: "rules", icon: "📍", name: "Know the rules", text: "Looked up what your ZIP allows." },
  { id: "practice", icon: "🧪", name: "Practice run", text: "Started a practice yard where hens aren't allowed." },
  { id: "permit", icon: "📝", name: "Paperwork done", text: "Got your permit, or checked that you don't need one." },
  { id: "legal", icon: "📏", name: "Legal spot", text: "Designed a coop that fits your yard's rules." },
  { id: "built", icon: "🔨", name: "Coop built", text: "Finished the coop." },
  { id: "budget", icon: "💵", name: "Set a budget", text: "Decided what you can spend." },
  { id: "thrifty", icon: "♻️", name: "Thrifty", text: "Bought something used." },
  { id: "hatched", icon: "🐣", name: "It's hatching", text: "Hatched chicks in an incubator." },
  { id: "chicks", icon: "🐥", name: "Birds are home", text: "Brought home chicks or pullets." },
  { id: "pasty", icon: "🧽", name: "Pasty butt patrol", text: "Cleaned a chick's pasty butt." },
  { id: "heat", icon: "🌡️", name: "Just right", text: "Got the brooder heat right three weeks running." },
  { id: "moved", icon: "🏠", name: "Moving day", text: "Moved your flock into the coop." },
  { id: "firstEgg", icon: "🥚", name: "First egg", text: "Collected your first egg." },
  { id: "dozen", icon: "🧺", name: "A full dozen", text: "Collected 12 eggs." },
  { id: "sold", icon: "🤝", name: "First dozen sold", text: "Sold a dozen eggs to the neighbors." },
  { id: "underBudget", icon: "📊", name: "Under budget", text: "Sold your first dozen without going over your budget." },
  { id: "lockup", icon: "🌙", name: "Locked up tight", text: "Closed the coop door at dusk, or set an automatic door." },
  { id: "streak", icon: "⭐", name: "Three good days", text: "Did every chore three days in a row." },
];

// Returns the achievement if it was newly earned.
export function earn(s, id) {
  if (s.ach[id]) return null;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return null;
  s.ach[id] = dayOf(s.hours);
  return a;
}
