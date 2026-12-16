/*
 * Own Chicken Simulator: prices the game needs that data/cost-assumptions.js
 * doesn't have. EVERY NUMBER HERE IS AN ESTIMATE, the same way the cost
 * calculator's are: a typical range, check local prices. The game picks a
 * price inside each range. Everything else (coop, feeder, waterer, auto door,
 * brooder, chicks, pullets, feed) comes from data/cost-assumptions.js.
 */
window.OCS_PRICES = {
  label: "Game prices are estimates: a typical range, check local prices.",
  incubator: { new: [60, 150], used: [25, 60] },
  fertileEggs: { dozen: [10, 30] }, // from a local farm
  chickStarter: { bag: [18, 30] }, // 50 lb bag of chick starter
  eggsDozen: [4, 6], // what neighbors pay for a dozen backyard eggs
  shed: [100, 300], // a neighbor's small used shed, before fixing it up
  delivery: [0, 100], // delivering a prebuilt coop
};
