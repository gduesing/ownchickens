# OwnChickens.com

The beginner's guide to backyard laying hens, written for everyday US families. It's plain-language, practical and Midwest-friendly.

Static HTML, CSS and vanilla JavaScript, hosted on GitHub Pages. There is no build step to deploy: the HTML files in the repo are the site.

## Structure

| Path | What it is |
| --- | --- |
| `index.html` | Simple landing page: ZIP code law lookup, a short how-it-works line, and four links that follow the path: rules, budget, supplies, guides |
| `zip-lookup.js` | ZIP lookup: Zippopotam.us (city/state) + FCC Census Area API (county), matches `data/local-laws.json`, otherwise official-source links and a verified state table (all 50 US states). Shareable `?zip=53703` URLs |
| `guides.html` | Guide hub |
| `housing.html`, `predators.html`, `feeding.html`, `care.html`, `health.html`, `biosecurity.html`, `flock.html` | Core guides (each with FAQ + FAQPage JSON-LD) |
| `breeds.html` | 15-breed comparison table and breed profiles |
| `breed-quiz.html`, `breed-quiz.js`, `data/breeds.js` | "Best breed for your climate" quiz and its breed data |
| `cost-calculator.html`, `calculator.js`, `data/cost-assumptions.js`, `planner.js` | Coop and budget planner. First-year costs (Budget and Premium; the middle is getting creative; editable table) plus a 3D coop that fits the city's rules. `?zip=53703&city=madison-wi` fills in the city. **The only page that shows the 3D coop** |
| `coop-lab/`, `data/coop-rules.json` | 3D code, the coop builder and 17 short lessons. Reached from the planner, not the menu. `prebuilt-coop.js` draws the planner's coop and loads three.js only when it is near view |
| `supplies.html` | Convenience List (Amazon search links) and The Budget List (`#budget-list`) |
| `reviews/` | Buying guides: coops, feeders, waterers, automatic doors, heated waterers / coop heat |
| `blog/` | Seasonal blog index and posts |
| `laws.html`, `laws/*.html`, `data/local-laws.json` | Law finder, verified city pages, and the city data |
| `checklist.html` | Printable First-Year Starter Checklist |
| `privacy.html` | Privacy, affiliate disclosure (`#affiliate-disclosure`), accuracy and corrections |
| `seasonal-jobs.html`, `seasonal-jobs.js` | Paid monthly and seasonal jobs teaser. Noindex and unlisted until launch. Blurred lorem filler only; the license key unlocks HTML that is not in this repo. `localStorage` key `ownchickens.premiumLicenseKey` |
| `worker/` | Draft Cloudflare Worker (not deployed, excluded from Jekyll). Verifies a Gumroad license. Premium HTML stays in Worker KV or a secret |
| `site-config.js` | **The one place to configure affiliates, analytics, and corrections** |
| `script.js` | Mobile nav, city filter, Amazon links, analytics loader, print buttons |
| `styles.css` | Shared styles (including print styles) |
| `tools/` | Python helpers for shared layout, city pages, sitemap and checks (see below) |
| `sitemap.xml`, `robots.txt`, `404.html`, `CNAME`, `favicon.svg`, `assets/` | Site plumbing and images |

## Configuration (`site-config.js`)

Everything is blank by default, and the site works normally while it is blank.

### Amazon Associates (TODO: add your tag once approved)

Amazon search links use `data-amazon-search="..."`, and a link to one product page uses `data-amazon-product`. When `affiliates.amazonTag` is set (for example `"ownchickens-20"`), `script.js` adds `tag=` to every Amazon link site-wide and marks it `rel="sponsored noopener"`. While it is empty, the links are plain Amazon searches. Disclosures are already on `supplies.html`, every `reviews/` page and `privacy.html#affiliate-disclosure`. Specific product picks should only be added after hands-on use. Look for the `AFFILIATE-PLACEHOLDER` comments in `reviews/*.html`.

### Analytics (GoatCounter)

GoatCounter (`https://ownchickens.goatcounter.com/count`) is a privacy-friendly, cookie-free counter. It does not use local storage, and its events do not include a license key, ZIP code, or anything a visitor typed. Its script tag is in the `<head>` of every page: new pages get it from `tools/layout.py`, and `python3 tools/sync_layout.py` adds it to any page missing it. `404.html` is the exception. GitHub Pages serves that file at the missing URL, so the sync script sets `window.goatcounter` to count those hits as `/404` with the requested path in the title. That keeps a missing URL out of the stats for a real page added later. `analytics.provider` in `site-config.js` stays empty so visits are not counted twice; the loader is only for swapping to another provider. `privacy.html` describes GoatCounter.

The site stores nothing in the browser unless a buyer unlocks premium content. Then `seasonal-jobs.js` saves the license key in `localStorage` under `ownchickens.premiumLicenseKey`. Entering a key sends it to the unlock Worker, which checks it with Gumroad. `UNLOCK_ENDPOINT` is empty until that Worker is deployed, and the paid HTML is not in this repository. See `privacy.html` and `worker/README.md`.

### Corrections

The "Report a correction" control on each city law page, on `laws.html`, on `privacy.html`, and under each verified city in the ZIP lookup results opens a Google Form prefilled with the city (or the page name, when the link is not for one city) and that page's canonical URL. City pages, `laws.html`, and `privacy.html` set `data-correction`; `script.js` builds the URL from `corrections.formUrl` (`correctionFormUrl`). ZIP results call that same helper. An unverified ZIP's "Suggest {city} for verification" button calls it too, with the city field set to `Suggest for verification: City, ST (ZIP #####)` and the page field set to the current page URL, including `?zip=` when the lookup added it. Optionally set `corrections.email` to a monitored inbox to use email instead. Visitors are not sent to GitHub.

## City suggestions and corrections workflow

The Suggest-for-verification button and the Report a correction links open the existing Google Form, not a spreadsheet and not a GitHub issue. The form is prefilled with the city (and ZIP, for a suggestion) and the page URL.

Submissions land in the Google Sheet that is linked to that form. The Chicken website bot checks those responses periodically, researches each suggested city against official source URLs, and opens a branch plus a pull request for each verified city. It does not push to `main`. A pull request is merged only after Griffin approves it.

## ZIP lookup (home page)

`zip-lookup.js` runs fully in the browser with two free, no-key, CORS-enabled APIs: `https://api.zippopotam.us/us/{zip}` (city and state) and `https://geo.fcc.gov/api/census/area` (county, optional). It shows verified records from `data/local-laws.json` first (matched by exact ZIP or by city name + state). If there is no verified record it says so plainly and lists Municode / American Legal searches, city and county website searches, the state agriculture program and extension office (the `STATES` table in `zip-lookup.js` covering all 50 US states, URLs checked 2026-10-25), a note about unincorporated areas, and a "suggest this city" link. If the ZIP API is down it falls back to exact-ZIP matches in the local data. It never generates rules. Lookups are counted in GoatCounter as the `zip-lookup` event.

To add a state, add an entry to `STATES` with official URLs only.

## Local law data

`data/local-laws.json` holds one record per city. **Only add rules verified on official sources** (the city's site, ordinance, application or fact sheet). Each record needs source links and a `sourceLastChecked` date. `laws.html` shows the current city and state count, built from this file. There are also state-level agriculture and extension links for all 50 US states.

After editing the JSON:

```sh
python3 tools/build_coop_rules.py   # data/coop-rules.json, used by the 3D coop
python3 tools/build_city_pages.py   # laws/<id>.html + the city cards on laws.html
python3 tools/sync_layout.py && python3 tools/build_sitemap.py && python3 tools/check_site.py
```

Re-check sources and update the dates at least yearly. Fees often change each January.

## Editing workflow

1. Edit page content directly in the HTML.
2. Shared navigation lives in `tools/layout.py`. After editing it, run `python3 tools/sync_layout.py`. That rewrites the header, footer, and All Guides sidebars, and makes sure `site-config.js` loads first.
   - Header: Laws, Budget, Supplies, Guides, and Check your ZIP (`MAIN_NAV` and `NAV_CTA`). Footer: `FOOTER_LINKS`.
   - All Guides sidebar: `GUIDE_NAV` is the required top-to-bottom order: All guides, Local laws, Housing, Breeds, Get Your Flock, Feeding, Daily Care, Health, Biosecurity, Seasonal blog, Predators. New guide pages must use this same order. If the order ever changes, update `GUIDE_NAV` and every page that has this sidebar in the same change, never one page alone.
3. After adding or removing pages, run `python3 tools/build_sitemap.py`. Pages marked `noindex` are skipped, except `seasonal-jobs.html`, which stays in the sitemap while it is noindex.
4. Before pushing, run `python3 tools/check_site.py`. It checks tag balance, duplicate ids, internal links and anchors, image alt text, meta/OG/canonical tags, JSON-LD, FAQPage content, data files, law records, sitemap coverage, and that every All Guides sidebar matches `GUIDE_NAV`.

New pages should copy an existing page's head: a unique title and description, canonical, OG/Twitter tags, a breadcrumb plus Article/BlogPosting JSON-LD, and a FAQPage only when the FAQ is visible on the page.

Content rules: don't invent statistics, prices or product test results. Any cost must be a conservative range labeled "typical range, check local prices". Health advice should point to a vet who treats poultry.

## Deploying

Hosted on GitHub Pages from `main`. Work happens on branches and is merged by the owner.

## Status

- Done: GoatCounter analytics, printable checklist, expanded guides with FAQs, predators/health/biosecurity guides, cost calculator, Budget List, verified city law pages, breed table and quiz, buying guides, seasonal blog.

## TODO / open decisions

- [ ] **Amazon Associates:** apply, then set `affiliates.amazonTag`. Add specific product picks only after hands-on use.
- [ ] **Ads:** hold off until traffic justifies it; ads would need a privacy/consent review.
- [ ] Optional corrections inbox (`corrections.email`).
- [ ] More verified cities and a yearly re-check of all city sources. Checked on 2026-12-24 but left out because no official text we could read settled the rules: see the list in the pull request that added 80 cities.
- [ ] A larger-flock (12–20 birds) supply list.
