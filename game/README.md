# Own Chicken Simulator

An unlisted backyard chicken-keeping game at `/game/`. It is static HTML and
JavaScript, reuses the site's vendored three.js, and changes nothing outside
this folder.

## Files

- `index.html`, `game.css`: the page (noindex, not in the menu or sitemap).
- `js/main.js`: the panel steps, clock, saves and end screen.
- `js/rules.js`: turns a ZIP into hen limit, roosters, permit, fee, setbacks and the law page link.
- `js/sim.js`: game hours, deliveries, the permit decision, hatching, brooder weeks, laying and catch-up.
- `js/shop.js`: gear, supplies, coop sources, birds and the Amazon links (new gear only).
- `js/achievements.js`: the achievement list.
- `js/state.js`: the versioned save in localStorage and the export/import code.
- `js/view3d.js`, `js/view2d.js`, `js/yard.js`, `js/keeper.js`: the 3D yard, the 2D fallback, the yard layout and the keeper.
- `data/permit-fees.js`, `data/game-prices.js`: fees read from the city law pages and game-only prices.

## Copied from Coop Lab

These started as copies; the originals in `coop-lab/` are untouched.

- `lib/engine.js` from `coop-lab/engine.js`: new palette, a 30 fps render-on-demand ticker and a fixed-camera world.
- `lib/models.js`, `lib/builder-parts.js`: unchanged copies.
- `lib/coop-builder.js` from `coop-lab/coop-builder.js`: no page lookups on load; builds a coop from values.
- `lib/coop-yard.js` from `coop-lab/coop-yard.js`: the ZIP lookup and yard rules, without the page code.
- `lib/lessons/brooder.js`, `daily-check.js`, `feed-water.js`, `lock-up.js`: the lesson models and tips, without the page code.

The first commit on the branch is the plain copies, so `git diff` against it shows every change.

## Data

Rules come from `../data/coop-rules.json`, city summaries and law page links
from `../data/local-laws.json`, and prices from `../data/cost-assumptions.js`.
The data has no permit review times, so the game picks 2 to 5 days.
