"""Generate one page per city in data/local-laws.json at laws/<id>.html.

Only add cities whose rules you verified on official sources, with links and
a sourceLastChecked date. This script also refreshes the city cards on
laws.html (between the city-cards markers). Then run:

  python3 tools/build_city_pages.py && python3 tools/sync_layout.py \
    && python3 tools/build_sitemap.py && python3 tools/check_site.py
"""

from __future__ import annotations

import json
import re
import os
import sys
from urllib.parse import quote_plus

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import layout  # noqa: E402
from layout import SITE, breadcrumb, esc  # noqa: E402

# Public Google Form. script.js rebuilds the same URL on click from
# data-correction plus the page canonical URL (see site-config.js corrections).
FORM = "https://docs.google.com/forms/d/e/1FAIpQLSfeKAgc_Ygk5JD1HukCmLEK2rX2bShZrj4eB3xPDtbqC4N3iA/viewform"
CITY_FIELD = "entry.2005206954"
PAGE_FIELD = "entry.921637805"


def encode_prefill(value: str) -> str:
    """Encode a form prefill value. Spaces become +, and : / , stay readable."""
    return quote_plus(value, safe=",:/")


def correction_url(rec: dict) -> str:
    place = f"{rec['city']}, {rec['state']}"
    page = f"{SITE}/{rec['page']}"
    return (
        f"{FORM}?usp=pp_url&{CITY_FIELD}={encode_prefill(place)}"
        f"&{PAGE_FIELD}={encode_prefill(page)}"
    )


_URL = re.compile(r"https?://[^\s<>\"']+")


def display_date(iso: str) -> str:
    """MM-DD-YYYY for visitors. Stored dates and schema dates stay YYYY-MM-DD."""
    match = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", iso or "")
    if not match:
        return iso
    year, month, day = match.groups()
    return f"{month}-{day}-{year}"


def card_fact(text: str) -> str:
    """One sentence for a city card. The card adds the period.

    Stripping a period that is already in the data avoids a doubled period.
    Existing records do not end these fields with a period, so their cards stay the same.
    """
    return esc(text.strip().rstrip("."))


def render_item(item: str) -> str:
    """Escape a list item. URLs already written into the text become source links.

    Items with no URL stay byte-for-byte the same as esc(item), so existing
    city pages do not change unless their data does.
    """
    if "://" not in item:
        return esc(item)
    parts: list[str] = []
    pos = 0
    for match in _URL.finditer(item):
        parts.append(esc(item[pos:match.start()]))
        raw = match.group(0)
        url = raw.rstrip(".,);")
        parts.append(f'<a href="{esc(url)}" target="_blank" rel="noopener">{esc(url)}</a>')
        parts.append(esc(raw[len(url):]))
        pos = match.end()
    parts.append(esc(item[pos:]))
    return "".join(parts)


# The biggest lot the 3D coop on the budget planner tries (coop-lab/prebuilt-coop.js).
PREBUILT_MAX_LOT_SQFT = 150 * 291


def coop_rules() -> dict[str, dict]:
    """City id -> its entry in data/coop-rules.json, or {} when the file is missing."""
    path = os.path.join(layout.ROOT_DIR, "data", "coop-rules.json")
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as fh:
        return {c["id"]: c for c in json.load(fh)["cities"]}


def allows_plan(rules: dict | None) -> bool:
    """True when the city allows hens on at least one lot the budget planner tries."""
    if not rules:
        return False
    hens = rules.get("hens", {})
    tiers = hens.get("tiers")
    if not tiers:
        return hens.get("max") != 0
    return any(t["minSqft"] <= PREBUILT_MAX_LOT_SQFT and (t.get("hens") or t.get("perAcre")) for t in tiers)


def plan_card(rec: dict) -> str:
    """The way to the budget planner, the one page with the 3D coop."""
    city = esc(rec["city"])
    return f"""
          <article class="guide-card" id="coop">
            <h2>Plan a coop for {city}</h2>
            <p>See a coop in 3D that keeps {city}'s hen limit and distances, and get a first-year cost estimate for your flock.</p>
            <p><a class="button primary" href="../cost-calculator.html?city={esc(rec['id'])}">Plan your coop and budget</a></p>
          </article>
"""


def nearby(rec: dict, all_recs: list[dict], count: int = 6) -> list[dict]:
    """Up to `count` other cities in the same state, closest ZIP codes first.

    laws.html lists every city, so each page only needs its neighbors."""
    def first_zip(r: dict) -> int:
        return int((r.get("zipCodes") or ["0"])[0])

    same = [o for o in all_recs if o["state"] == rec["state"] and o["id"] != rec["id"]]
    return sorted(same, key=lambda o: (abs(first_zip(o) - first_zip(rec)), o["city"]))[:count]


def next_steps(rec: dict, plan: bool) -> str:
    if not plan:
        return f"""<li>Live outside {esc(rec['city'])} city limits? County or township rules apply instead, so ask that zoning office.</li>
              <li>Check another address: <a href="../index.html#zip-lookup">ZIP code lookup</a>.</li>"""
    return f"""<li>Get the gear: <a href="../supplies.html">starter supplies</a>, with a ready-to-order list and a build-it-yourself list.</li>
              <li>Pick breeds that handle {esc(rec.get('stateName', rec['state']))} weather: <a href="../breeds.html">breed guide</a>.</li>
              <li>Set up the coop and run: <a href="../housing.html">housing guide</a>.</li>
              <li>Print the <a href="../checklist.html">First-Year Starter Checklist</a>.</li>"""


def city_page(rec: dict, all_recs: list[dict], rules: dict | None = None) -> str:
    path = rec["page"]
    show_coop = allows_plan(rules)
    place = f"{rec['city']}, {rec['state']}"
    title = f"{place} Backyard Chicken Laws: Limits, Roosters, Permits | Own Chickens"
    checked = rec["sourceLastChecked"]
    checked_shown = display_date(checked)
    # Meta descriptions are visitor-facing prose, so the date is MM-DD-YYYY.
    # The Article JSON-LD description and dateModified stay ISO.
    desc = f"{rec['summary']} Official sources linked; last checked {checked_shown}."
    desc_jsonld = f"{rec['summary']} Official sources linked; last checked {checked}."
    lis = lambda items: "".join(f"\n                <li>{render_item(i)}</li>" for i in items)
    links = "".join(
        f'\n                <li><a href="{esc(l["href"])}" target="_blank" rel="noopener">{esc(l["label"])}</a><br /><small>{esc(l["detail"])}</small></li>'
        for l in rec["links"]
    )
    others = "".join(
        f'\n          <a class="link-card" href="{esc(o["id"])}.html"><span>{esc(o["state"])}</span><strong>{esc(o["city"])}</strong><small>{card_fact(o["chickenLimit"])}. {card_fact(o["roosterRule"])}.</small></a>'
        for o in nearby(rec, all_recs)
    )
    main = f"""      <section class="page-hero">
        <div class="section-heading">
          <p class="eyebrow">Local laws &middot; {esc(rec.get('stateName', rec['state']))}</p>
          <h1>{esc(rec['city'])} chicken laws</h1>
          <p>{esc(rec['summary'])}</p>
          <p class="page-meta">Last checked {esc(checked_shown)} against official city sources. Rules change, so confirm with the city before buying birds.</p>
        </div>
      </section>

      <section class="section guide-layout">
        <nav class="guide-nav" aria-label="On this page">
          <a href="#facts">Quick facts</a>
          <a href="#rules">Key rules</a>
          <a href="#before">Before you apply</a>
          <a href="#sources">Official sources</a>
{'          <a href="#coop">Plan a coop</a>\n' if show_coop else ''}          <a href="#correction">Report a correction</a>
          <a href="../laws.html">All cities</a>
        </nav>
        <div class="guide-content">
          <article class="guide-card" id="facts">
            <h2>Quick facts</h2>
            <dl class="law-facts">
              <div><dt>Chicken limit</dt><dd>{esc(rec['chickenLimit'])}</dd></div>
              <div><dt>Roosters</dt><dd>{esc(rec['roosterRule'])}</dd></div>
              <div><dt>Permit or license</dt><dd>{esc(rec['permitRequired'])}</dd></div>
              <div><dt>Last checked</dt><dd>{esc(checked_shown)}</dd></div>
            </dl>
            <p class="callout">This applies inside {esc(rec['city'])} city limits. ZIP codes and mailing addresses can cross city lines, and nearby towns, villages, and counties have their own rules. HOA rules and leases can be stricter.</p>
          </article>

          <article class="guide-card" id="rules">
            <h2>Key rules</h2>
            <ul>{lis(rec['rules'])}
            </ul>
          </article>

          <article class="guide-card" id="before">
            <h2>Before you apply</h2>
            <ul>{lis(rec['prerequisites'])}
            </ul>
          </article>

          <article class="guide-card" id="sources">
            <h2>Official sources</h2>
            <p>We summarize these documents in plain language. The official text always wins.</p>
            <ul>{links}
            </ul>
          </article>

{plan_card(rec) if show_coop else ''}
          <article class="guide-card" id="correction">
            <h2>Spot something out of date?</h2>
            <p>Cities update fees and rules. If you find a change, send us the official source link and we will re-check this page.</p>
            <p><a class="button secondary-dark" href="{esc(correction_url(rec))}" data-correction="{esc(place)}" target="_blank" rel="noopener">Report a correction</a></p>
          </article>

          <article class="guide-card">
            <h2>Next steps</h2>
            <ul>
              {next_steps(rec, show_coop)}
            </ul>
          </article>

        </div>
      </section>{f"""

      <section class="section section-tight" aria-labelledby="other-cities">
        <div class="section-heading"><h2 id="other-cities">More {esc(rec.get('stateName', rec['state']))} cities</h2></div>
        <div class="card-grid" style="margin-top:20px">{others}
        </div>
        <p style="margin-top:20px"><a href="../laws.html">See every city we have checked</a></p>
      </section>""" if others else ""}"""
    url = f"{SITE}/{path}"
    article = layout.article_jsonld(f"{place} backyard chicken laws", desc_jsonld, url)
    article["dateModified"] = checked
    article["about"] = {"@type": "City", "name": rec["city"], "containedInPlace": {"@type": "State", "name": rec.get("stateName", rec["state"])}}
    return layout.page(
        path=path,
        title=title,
        description=desc,
        main=main,
        jsonlds=[
            breadcrumb([("Home", f"{SITE}/"), ("Local Laws", f"{SITE}/laws.html"), (f"{place}", url)]),
            article,
        ],
    )


def main() -> None:
    with open(os.path.join(layout.ROOT_DIR, "data", "local-laws.json"), encoding="utf-8") as fh:
        recs = json.load(fh)
    os.makedirs(os.path.join(layout.ROOT_DIR, "laws"), exist_ok=True)
    rules = coop_rules()
    for rec in recs:
        rec.setdefault("page", f"laws/{rec['id']}.html")
        with open(os.path.join(layout.ROOT_DIR, rec["page"]), "w", encoding="utf-8") as fh:
            fh.write(city_page(rec, recs, rules.get(rec["id"])))
    print(f"Built {len(recs)} city pages")
    refresh_laws_cards(recs)


def refresh_laws_cards(records) -> None:
    """Rebuild the city cards block on laws.html from the same data."""
    path = os.path.join(layout.ROOT_DIR, "laws.html")
    start, end = "<!-- city-cards:start -->", "\n          <!-- city-cards:end -->"
    with open(path, encoding="utf-8") as fh:
        html = fh.read()
    if start not in html or end not in html:
        print("laws.html: city-cards markers not found, skipped")
        return
    groups: dict[str, list[dict]] = {}
    names: dict[str, str] = {}
    for r in records:
        groups.setdefault(r["state"], []).append(r)
        names[r["state"]] = r.get("stateName", r["state"])
    biggest = max(groups, key=lambda k: len(groups[k]))
    order = sorted(groups, key=lambda k: names[k])
    parts = [
        '\n          <div class="city-filter">'
        '\n            <label for="cityFilter">Filter cities</label>'
        '\n            <input type="search" id="cityFilter" placeholder="Type a city name, e.g. Madison" autocomplete="off" />'
        f'\n            <p class="city-filter-status" id="cityFilterStatus" aria-live="polite">{len(records)} cities in {len(groups)} states</p>'
        '\n          </div>'
    ]
    for st in order:
        cities = sorted(groups[st], key=lambda r: r["city"].lower())
        n = len(cities)
        items = "".join(
            f'\n              <li data-city="{esc(r["city"].lower())}"><a class="link-card" href="{r["page"]}"><span>{r["state"]} &middot; checked {display_date(r["sourceLastChecked"])}</span>'
            f'<strong>{esc(r["city"])}</strong><small>{card_fact(r["chickenLimit"])}. {card_fact(r["roosterRule"])}. '
            f'{card_fact(r["permitRequired"].split(";")[0].split("(")[0])}.</small></a></li>'
            for r in cities
        )
        parts.append(
            f'\n          <details class="state-group" data-state="{st}"{" open" if st == biggest else ""}>'
            f'\n            <summary><span class="state-name">{esc(names[st])}</span><span class="state-count">{n} {"city" if n == 1 else "cities"}</span></summary>'
            f'\n            <ul class="state-cities">{items}\n            </ul>'
            '\n          </details>'
        )
    parts.append('\n          <p class="city-filter-empty" id="cityFilterEmpty" hidden>No verified city matches that name yet. Try the ZIP lookup above for official sources.</p>')
    cards = "".join(parts)
    html = re.sub(r"\(\d+ verified cities in \d+ states", f"({len(records)} verified cities in {len(groups)} states", html)
    a, b = html.index(start) + len(start), html.index(end)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(html[:a] + cards + html[b:])
    print(f"laws.html: {len(records)} cities in {len(groups)} state groups")


if __name__ == "__main__":
    main()
