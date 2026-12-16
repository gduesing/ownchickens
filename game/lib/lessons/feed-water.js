// Own Chicken Simulator: feed and water lesson text.
// Copied from coop-lab/feed-water.js ("A week of feed and water") and trimmed
// to the notes the game shows when the keeper fills the feeder and waterer.

export const TIPS = {
  feeder: "Hang it so the tray is about level with the hens' backs. Less spilled feed, less dirt in it, and fewer rats.",
  waterer: "Bigger lasts longer, but still check it every day. Scrub it weekly so it doesn't grow slime.",
  stand: "A block or stand keeps bedding and dirt from being kicked into the water.",
  first: "Water usually runs out before feed does.",
  hot: "Hot weather nearly doubles how much they drink. Check water every day in summer.",
  ground: "On the ground, hens scratch feed out and kick dirt in. Hang it at about back height.",
};

// Daily use per hen, from the Coop Lab builder's numbers (builder-parts.js RULES).
export const PER_HEN = { feedLb: 0.25, waterPints: 1 };
