"""Build data/coop-rules.json: each city's chicken rules as numbers the 3D
coop builder can draw (hen limit, roosters, permit, setbacks, where in the
yard), with the exact sentence from data/local-laws.json behind every value.

Run after changing data/local-laws.json or the table below:
    python3 tools/build_coop_rules.py

The build stops with an error when a value can't be found in its source
sentence, so a number never drifts away from the written rule it came from.
Values marked "assumed" have no source; the builder says so on screen.
"""

from __future__ import annotations

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAWS = os.path.join(ROOT, "data", "local-laws.json")
OUT = os.path.join(ROOT, "data", "coop-rules.json")

ACRE = 43560
HALF = ACRE // 2

# One row per city. Keys:
#   hens      number, None (no cap stated) or a list of (min lot sq ft, hens)
#             tiers; a tier's hens may be ("acre", n, cap) for n per acre
#   roosters  "no", "yes", "limited" (allowed with conditions) or "unclear"
#   permit    "yes", "no" or "sometimes"
#   nb        feet from a neighbor's house
#   line      feet from side and rear lot lines (rear overrides rear only)
#   own       feet from your own house
#   yard      "rear", "rearOrSide", "notFront" or None (not stated)
#   closer    coop must be closer to your house than to a neighbor's
#   owner     only owners who live there can keep chickens
#   minLot    smallest lot allowed, sq ft (also implied by a 0-hen tier)
#   src       {field: phrase} when the default sentence search needs help
#   note      {field: short note in our words}
#   checkHens numbers to find in the source when tiers are worked out from
#             a "per half acre" rule rather than printed
C: dict[str, dict] = {
    "madison-wi": dict(hens=8, roosters="no", permit="yes", nb=25),
    "milwaukee-wi": dict(hens=4, roosters="no", permit="yes", nb=25, yard="notFront"),
    "green-bay-wi": dict(hens=5, roosters="no", permit="yes"),
    "appleton-wi": dict(hens=6, roosters="no", permit="yes", nb=25, line=3, own=10, yard="rear",
                        src={"own": "10 feet from other structures"},
                        note={"own": "10 ft from other structures on your lot, including the house, unless attached to a garage or shed."}),
    "eau-claire-wi": dict(hens=5, roosters="no", permit="yes", nb=25, line=10, own=5, yard="rearOrSide",
                          src={"line": "10 feet from an abutting lot"},
                          note={"line": "10 ft from a lot line you share with a neighbor (2 ft from other lot lines)."}),
    "la-crosse-wi": dict(hens=8, roosters="no", permit="yes", nb=25),
    "oshkosh-wi": dict(hens=6, roosters="unclear", permit="yes"),
    "kenosha-wi": dict(hens=4, roosters="no", permit="yes", nb=25, yard="rear"),
    "columbus-wi": dict(hens=4, roosters="no", permit="yes", nb=25),
    "janesville-wi": dict(hens=4, roosters="no", permit="yes", nb=18, line=10, own=10,
                          note={"own": "10 ft from the rear wall of your house."}),
    "waukesha-wi": dict(hens=[(0, 4), (ACRE + 1, 6)], roosters="no", permit="yes", nb=25, line=25, yard="rear",
                        src={"line": "neighboring residential structures and lot lines"}),
    "sheboygan-wi": dict(hens=None, roosters="unclear", permit="sometimes",
                         note={"hens": "Up to 3 animals or fowl without a permit; more needs an Animal Fancier Permit."}),
    "wauwatosa-wi": dict(hens=4, roosters="no", permit="yes", nb=25, yard="notFront"),
    "fond-du-lac-wi": dict(hens=4, roosters="no", permit="yes", nb=15, line=15, owner=True,
                           src={"owner": "primary owner of record"}),
    "wausau-wi": dict(hens=4, roosters="no", permit="yes", nb=25, line=10, yard="rear", owner=True,
                      src={"owner": "owner-occupied residential lots zoned"}),
    "sun-prairie-wi": dict(hens=4, roosters="no", permit="yes", line=15, yard="rear"),
    "fitchburg-wi": dict(hens=[(0, ("acre", 25, None))], roosters="unclear", permit="no", line=4, yard="notFront",
                         src={"hens": "prorated at 25 chickens per acre", "yard": "forward of the front face"},
                         note={"hens": "25 chickens per acre, so about 4 on a typical city lot."}),
    "middleton-wi": dict(hens=[(0, 6), (HALF + 1, 8)], roosters="no", permit="yes", nb=25, line=2),
    "stevens-point-wi": dict(hens=5, roosters="no", permit="yes", nb=25),
    "neenah-wi": dict(hens=4, roosters="no", permit="yes", nb=25),
    "beaver-dam-wi": dict(hens=0, roosters="no", permit="no"),
    "watertown-wi": dict(hens=4, roosters="no", permit="yes", yard="rear", src={"yard": "fenced rear-yard enclosure"}),
    "beloit-wi": dict(hens=4, roosters="no", permit="yes", nb=20, line=10, own=10, yard="rear",
                      note={"line": "10 ft from lot lines, or 3 ft along an alley.", "own": "10 ft from the rear wall of your house."}),
    "de-pere-wi": dict(hens=4, roosters="no", permit="yes", nb=25, yard="rear"),
    "minneapolis-mn": dict(hens=30, roosters="limited", permit="yes", src={"hens": "16-30 birds"},
                           note={"hens": "The permit tiers go up to 30 birds."}),
    "saint-paul-mn": dict(hens=15, roosters="no", permit="yes",
                          note={"hens": "7 to 15 hens needs a Tier Two permit and a neighbor petition."}),
    "chicago-il": dict(hens=None, roosters="unclear", permit="no"),
    "evanston-il": dict(hens=6, roosters="no", permit="yes", line=3, own=10, yard="rear",
                        src={"yard": "rear-yard coop"}, note={"hens": "At least 2 and no more than 6 hens."}),
    "rochester-mn": dict(hens=3, roosters="no", permit="yes"),
    "duluth-mn": dict(hens=5, roosters="no", permit="yes", yard="rearOrSide"),
    "des-moines-ia": dict(hens=[(0, 30), (ACRE, 50)], roosters="limited", permit="no", nb=25, line=5, yard="notFront",
                          src={"yard": "never in a front or street-side yard"}),
    "cedar-rapids-ia": dict(hens=6, roosters="no", permit="yes", nb=25, line=10, yard="rear"),
    "iowa-city-ia": dict(hens=4, roosters="no", permit="yes", nb=25, line=5, own=5, yard="rear",
                         src={"line": "5 feet from property lines and the principal residence", "own": "5 feet from property lines and the principal residence"}),
    "ann-arbor-mi": dict(hens=6, roosters="no", permit="yes", nb=40, line=10, yard="rear",
                         src={"line": "10 feet from any adjacent property line", "nb": "40 feet from any residential structure on an adjacent lot", "yard": "enclosures must be in the rear yard"},
                         note={"nb": "The 40 ft can be waived with the neighbors' written consent."}),
    "grand-rapids-mi": dict(hens=[(0, 0), (3800, 4), (5001, 6)], roosters="no", permit="yes", line=10, yard="rear",
                            src={"hens": "lots 3,800"}),
    "indianapolis-in": dict(hens=12, roosters="limited", permit="no", yard="notFront"),
    "columbus-oh": dict(hens=None, roosters="no", permit="yes",
                        note={"hens": "Flock size follows coop and run space instead of a fixed number."}),
    "racine-wi": dict(hens=4, roosters="unclear", permit="yes"),
    "bloomington-mn": dict(hens=4, roosters="no", permit="yes", nb=50, line=30, yard="rearOrSide", closer=True,
                           src={"nb": "50 feet from any dwelling on an abutting parcel", "closer": "closer to your own home than to any neighbor"}),
    "dubuque-ia": dict(hens=None, roosters="no", permit="no", yard="rear", src={"yard": "back yard"}),
    "verona-wi": dict(hens=4, roosters="no", permit="yes", line=15, yard="rear",
                      src={"hens": "Up to 4"},
                      note={"hens": "City documents disagree: zoning allows 8 on lots of 1 acre or more, the license form says 4."}),
    "stoughton-wi": dict(hens=6, roosters="no", permit="yes", nb=25, yard="rearOrSide", src={"yard": "rear yard and/or side yard"}),
    "portage-wi": dict(hens=6, roosters="no", permit="yes", line=15, yard="notFront",
                       src={"line": "closer than 15 feet to any lot line unless"},
                       note={"line": "Closer than 15 ft needs your neighbors' approval."}),
    "waunakee-wi": dict(hens=4, roosters="no", permit="yes", nb=20, line=15, yard="rear", src={"yard": "allowed only in rear yards"}),
    "manitowoc-wi": dict(hens=6, roosters="no", permit="yes", nb=25),
    "west-bend-wi": dict(hens=4, roosters="no", permit="yes", nb=25, line=5, yard="rear",
                         src={"line": "minimum 5-foot setback"}),
    "baraboo-wi": dict(hens=6, roosters="no", permit="yes", line=10, closer=True,
                       src={"line": "at least 10 feet from any lot line", "closer": "closer to a neighboring residence than"}),
    "brookfield-wi": dict(hens=[(0, 0), (3 * ACRE, ("acre", 20, None))], roosters="unclear", permit="no",
                          src={"hens": "lots of at least 3 acres"}, note={"hens": "Only on R-1 lots of 3 acres or more, 20 birds per acre."}),
    "mcfarland-wi": dict(hens=4, roosters="no", permit="yes", nb=25, line=10, yard="rear"),
    "oregon-wi": dict(hens=10, roosters="no", permit="no", yard="rearOrSide"),
    "wisconsin-rapids-wi": dict(hens=[(0, 4), (HALF + 1, 8)], roosters="no", permit="no", nb=25, yard="rear"),
    "davenport-ia": dict(hens=6, roosters="no", permit="yes", nb=25, line=10, own=25, yard="rear",
                         src={"own": "25-foot setback from both the applicant"}),
    "rockford-il": dict(hens=0, roosters="no", permit="no"),
    "woodbury-mn": dict(hens=[(0, 6), (4 * ACRE, ("acre", 2, None))], roosters="unclear", permit="sometimes", nb=50, line=20, yard="rear",
                        note={"hens": "A 2026 ordinance may have changed these numbers; check with the city."}),
    "cottage-grove-wi": dict(hens=4, roosters="no", permit="no", nb=25, line=4),
    "shorewood-hills-wi": dict(hens=4, roosters="no", permit="yes", nb=25, line=3, yard="notFront",
                               src={"yard": "prohibited in any front yard"}),
    "oconomowoc-wi": dict(hens=4, roosters="no", permit="yes", line=17.5, yard="rear",
                          src={"line": "17.5 feet to any residential lot line"}),
    "elgin-il": dict(hens=4, roosters="no", permit="yes", nb=25, src={"nb": "25 feet from neighbors"},
                     note={"yard": "The coop also can't be visible from the street."}),
    "bensenville-il": dict(hens=4, roosters="no", permit="yes", line=10, yard="rear"),
    "naperville-il": dict(hens=8, roosters="no", permit="yes", nb=30),
    "eden-prairie-mn": dict(hens=4, roosters="no", permit="yes", nb=50, line=10, yard="rear", src={"yard": "only in back yards"}),
    "coon-rapids-mn": dict(hens=6, roosters="no", permit="yes", nb=30, line=10, yard="rear", src={"yard": "rear yard only"}),
    "blaine-mn": dict(hens=6, roosters="no", permit="yes", nb=30, line=5, yard="rear", src={"yard": "rear yard only"}),
    "worthington-oh": dict(hens=8, roosters="no", permit="yes", line=3, yard="rear"),
    "bexley-oh": dict(hens=5, roosters="no", permit="yes"),
    "ankeny-ia": dict(hens=[(0, 0), (10890, 6)], roosters="no", permit="yes", line=25, src={"hens": "1/4 acre"}),
    "muskego-wi": dict(hens=[(0, 4), (120001, ("acre", 20, None))], roosters="no", permit="yes", nb=25, line=10, yard="notFront",
                       src={"yard": "cannot be in a front yard"}),
    "mequon-wi": dict(hens=[(0, 0), (32670, 4)], roosters="no", permit="yes", line=50, yard="rear", closer=True,
                      src={"line": "at least 50 feet from any property line", "closer": "closer to the principal dwelling than"},
                      note={"hens": "4 hens on 0.75 acres, plus 1 for each additional acre.", "line": "Closer is allowed with the neighbor's written consent."}),
    "thiensville-wi": dict(hens=4, roosters="no", permit="yes", nb=50, line=20, yard="rear", src={"yard": "not allowed in front or side yards"}),
    "pewaukee-wi": dict(hens=[(0, 0), (10890, 4)], roosters="no", permit="yes", nb=50, yard="rear", src={"hens": "1/4 acre"}),
    "elm-grove-wi": dict(hens=4, roosters="no", permit="yes", nb=30, yard="rear", closer=True,
                         src={"yard": "prohibited in front and side yards", "closer": "closer to an adjoining principal structure"}),
    "shorewood-wi": dict(hens=4, roosters="no", permit="yes", nb=25, yard="notFront"),
    "muskegon-mi": dict(hens=[(0, 0), (3000, 6)], roosters="no", permit="yes", nb=25, line=5, own=6, yard="rear",
                        src={"hens": "at least 3,000 square feet", "yard": "50 percent of the rear yard"}),
    "wyoming-mi": dict(hens=4, roosters="no", permit="yes", line=3, own=10),
    "kentwood-mi": dict(hens=[(0, 6), (ACRE, ("acre", 6, 20))], roosters="no", permit="yes", nb=20, line=10, yard="rear",
                        note={"nb": "For more than 6 birds: 35 ft from a neighbor's house and 20 ft from lot lines."}),
    "leclaire-ia": dict(hens=4, roosters="no", permit="no", nb=25, line=10, yard="rear"),
    "waukee-ia": dict(hens=[(0, 6), (HALF + 1, 12), (ACRE + 1, 18), (ACRE + HALF + 1, 24), (2 * ACRE + 1, 30)], roosters="no", permit="yes",
                      nb=25, line=10, own=6, checkHens=[6, 30],
                      note={"hens": "6 hens per half acre, up to 30."}),
    "clive-ia": dict(hens=12, roosters="unclear", permit="no", nb=150, line=50, own=150,
                     src={"own": "within 150 feet of any human habitation"},
                     note={"nb": "150 ft from any home, your own included, on parcels under 5 acres."}),
    "downers-grove-il": dict(hens=4, roosters="no", permit="sometimes", line=7, yard="rear",
                             src={"line": "7 feet from all property lines"},
                             note={"line": "7 ft with a permit; without one, 50 ft from every property line."}),
    "lakeville-mn": dict(hens=3, roosters="no", permit="yes", line=20, yard="rear",
                         note={"hens": "The zoning code says 3; the city's 2026 permit packet says 6."}),
    "shakopee-mn": dict(hens=5, roosters="no", permit="no", nb=50, line=10, yard="rear"),
    "maplewood-mn": dict(hens=10, roosters="no", permit="yes", line=5, yard="rearOrSide"),
    "eagan-mn": dict(hens=5, roosters="no", permit="yes", nb=25, own=25, line=5, rear=10, yard="notFront",
                     src={"own": "outer perimeter of any inhabitable building", "line": "5 feet from the side lot lines", "rear": "10 feet from the rear lot line"}),
    "mendota-heights-mn": dict(hens=6, roosters="no", permit="yes", line=10, yard="rearOrSide"),
    "farmington-mn": dict(hens=4, roosters="no", permit="yes", nb=25, line=10, yard="rear",
                          src={"yard": "may not be in the front or side yard"}),
    "inver-grove-heights-mn": dict(hens=6, roosters="no", permit="yes", nb=25, line=10, yard="rear",
                                   src={"yard": "may not be in the front or side yard"}),
    "roseville-ca": dict(hens=10, roosters="yes", permit="no", line=20, own=20,
                         src={"own": "within 20 feet of any building"}),
    "folsom-ca": dict(hens=6, roosters="no", permit="no", nb=20, line=5),
    "davis-ca": dict(hens=6, roosters="no", permit="no", nb=40),
    "mountain-view-ca": dict(hens=4, roosters="no", permit="sometimes", line=10,
                             note={"line": "Closer than 10 ft to your lot line needs a permit."}),
    "san-leandro-ca": dict(hens=4, roosters="no", permit="no", nb=20, line=5, yard="rear",
                           src={"yard": "outside in the rear yard"}, note={"hens": "Parcels under 4,500 sq ft need an animal permit."}),
    "fremont-ca": dict(hens=[(0, 0), (6001, 6)], roosters="no", permit="no", line=10, yard="notFront",
                       src={"hens": "more than 6,000 square feet", "line": "10 feet for 1 to 5 chickens"},
                       note={"line": "10 ft for up to 5 hens on lots under 10,000 sq ft; more hens need more distance."}),
    "los-alamitos-ca": dict(hens=4, roosters="no", permit="no", nb=20, yard="notFront"),
    "west-hollywood-ca": dict(hens=4, roosters="no", permit="no", nb=35, own=20),
    "glendale-ca": dict(hens=12, roosters="no", permit="no", nb=50,
                        src={"nb": "at least 50 feet from such a building"},
                        note={"hens": "Only 2 may be kept within 50 ft of a home."}),
    "burbank-ca": dict(hens=25, roosters="limited", permit="no", nb=35, own=35,
                       src={"own": "within 35 feet of any inhabited structure"}),
    "escondido-ca": dict(hens=6, roosters="no", permit="no", nb=20, own=20, line=15, rear=10,
                         src={"own": "20 feet from any residence", "line": "15 feet from the side", "rear": "10 feet from the rear"}),
    "coralville-ia": dict(hens=6, roosters="no", permit="yes", line=10, yard="notFront",
                          src={"line": "10 feet of an adjoining property line", "yard": "required front or side yard"}),
    "marion-ia": dict(hens=6, roosters="no", permit="yes", nb=25, line=10, yard="rearOrSide"),
    "menasha-wi": dict(hens=6, roosters="no", permit="yes", nb=20, line=3, yard="notFront"),
    "kalamazoo-mi": dict(hens=None, roosters="no", permit="yes", nb=15, line=10, yard="rearOrSide"),
    "lakewood-co": dict(hens=6, roosters="no", permit="yes", line=5, yard="notFront",
                        src={"hens": "up to 6 hens", "line": "5 feet in R-1-12", "yard": "limited-use enclosure or fenced area cannot be in the front yard"},
                        note={"hens": "6 in the smaller-lot districts (R-1-6, R-2 and others).", "line": "5 ft in R-1-6 and similar districts; 10 to 15 ft in larger-lot districts."}),
    "lees-summit-mo": dict(hens=[(0, 6), (HALF + 1, 8)], roosters="no", permit="no", nb=40, line=10, yard="notFront",
                           src={"yard": "cannot be placed in the frontage"}),
    "kirkwood-mo": dict(hens=None, roosters="unclear", permit="no"),
    "beaverton-or": dict(hens=[(0, 0), (5000, 4)], roosters="no", permit="no", nb=20, yard="notFront",
                         src={"yard": "between the dwelling and the front property line"}),
    "cedar-park-tx": dict(hens=[(0, 0), (ACRE, 15)], roosters="limited", permit="no", line=25,
                          src={"hens": "at least 1 acre"}, note={"hens": "Only on lots of 1 acre or more in the DR, ES and SR districts."}),
    "west-linn-or": dict(hens=5, roosters="no", permit="no", nb=20),
}

# Used when a ZIP isn't one of the cities above. Typical numbers from the
# cities we track; the builder labels them as a starting point.
FALLBACK_KEYS = ("hens", "nb", "line", "own")

KIND_WORDS = {
    "nb": r"(adjacent|adjoining|abutting|neighbo|another|other|any |human habitation|inhabit|habitable)",
    "line": r"(line|boundar|abutting lot)",
    "rear": r"rear",
    "own": r"(your home|rear wall|residence|house|parcel|own|dwelling|structure|building|inhabit|habitation)",
}


def sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.;])\s+(?=[A-Z(])", text) if s.strip()]


def all_sentences(e: dict) -> list[str]:
    out = []
    for r in e["rules"] + e["prerequisites"] + [e["summary"]]:
        out += sentences(r)
    return out


def num_text(n: float) -> str:
    return str(int(n)) if float(n).is_integer() else str(n)


def find(e: dict, field: str, phrase: str | None, pattern: str | None) -> str:
    pool = all_sentences(e)
    if phrase:
        hits = [s for s in pool if phrase.lower() in s.lower()]
        if not hits:
            hits = [s for s in sentences(e["chickenLimit"]) + sentences(e["roosterRule"]) if phrase.lower() in s.lower()]
    else:
        hits = [s for s in pool if re.search(pattern, s, re.I)] if pattern else []
    if not hits:
        raise SystemExit(f"{e['id']}: no source sentence for {field} (phrase={phrase!r}, pattern={pattern!r})")
    return hits[0]


def feet_source(e: dict, field: str, n: float, phrase: str | None) -> str:
    t = num_text(n)
    if phrase:
        s = find(e, field, phrase, None)
    else:
        pool = [s for s in all_sentences(e) if re.search(rf"\b{re.escape(t)}[- ](feet|foot)", s)]
        good = [s for s in pool if re.search(rf"\b{re.escape(t)}[- ](feet|foot)[^.;]{{0,90}}{KIND_WORDS[field]}", s, re.I)]
        if not good:
            raise SystemExit(f"{e['id']}: can't find '{t} feet' for {field}; add a src phrase")
        s = good[0]
    if not re.search(rf"\b{re.escape(t)}[- ](feet|foot)", s):
        raise SystemExit(f"{e['id']}: source for {field} doesn't say {t} feet: {s}")
    return s


def hen_numbers(spec) -> list[int]:
    if spec is None:
        return []
    if isinstance(spec, int):
        return [spec]
    nums = []
    for lot, h in spec:
        if isinstance(h, tuple):
            nums.append(h[1])
        elif h:
            nums.append(h)
    return nums


def build_city(e: dict, row: dict) -> dict:
    src = row.get("src", {})
    note = row.get("note", {})
    out = {
        "id": e["id"],
        "city": e["city"],
        "state": e["state"],
        "zips": e["zipCodes"],
        "names": sorted({e["city"].lower(), *[a.lower() for a in e.get("aliases", [])]}),
        "page": e["page"],
        "checked": e["sourceLastChecked"],
    }

    # hens: the source is the chickenLimit line unless a phrase says otherwise
    spec = row["hens"]
    hen_src = find(e, "hens", src["hens"], None) if "hens" in src else e["chickenLimit"]
    for n in row.get("checkHens", hen_numbers(spec)):
        if not re.search(rf"\b{n}\b", hen_src) and not (n == 0 and re.search(r"not allowed|prohibit", hen_src, re.I)):
            # tier numbers can be on the chickenLimit line instead
            if not re.search(rf"\b{n}\b", e["chickenLimit"]):
                raise SystemExit(f"{e['id']}: hen number {n} not in its source")
    hens: dict = {"src": hen_src}
    if spec is None:
        hens["max"] = None
    elif isinstance(spec, int):
        hens["max"] = spec
    else:
        hens["tiers"] = [
            {"minSqft": lot, **({"perAcre": h[1], "cap": h[2]} if isinstance(h, tuple) else {"hens": h})} for lot, h in spec
        ]
    if spec == 0 and not re.search(r"not allowed|prohibit|0 chickens", hen_src, re.I):
        raise SystemExit(f"{e['id']}: hens 0 but source doesn't say so")
    if "hens" in note:
        hens["note"] = note["hens"]
    out["hens"] = hens

    out["roosters"] = {"rule": row["roosters"], "src": e["roosterRule"]}
    out["permit"] = {"rule": row["permit"], "src": sentences(e["permitRequired"])[0]}

    for field in ("nb", "line", "rear", "own"):
        if row.get(field) is not None:
            item = {"ft": row[field], "src": feet_source(e, field, row[field], src.get(field))}
            if field in note:
                item["note"] = note[field]
            out[field] = item

    yard = row.get("yard")
    if yard:
        pat = {
            "rear": r"(rear[- ]yard|back ?yard)",
            "rearOrSide": r"(rear or side|back or side|side or rear|rear yard and/or side)",
            "notFront": r"(front yard|front or street|front property line|frontage|front edge)",
        }[yard]
        out["yard"] = {"rule": yard, "src": find(e, "yard", src.get("yard"), None if "yard" in src else pat)}
    if "yard" in note:
        out.setdefault("yard", {"rule": None})["note"] = note["yard"]

    for flag in ("closer", "owner"):
        if row.get(flag):
            out[flag] = {"src": find(e, flag, src[flag], None)}

    rent = [s for s in all_sentences(e) if re.search(r"\b(rent|renters?|renting|landlord|tenant)", s, re.I)]
    if rent:
        out["renters"] = {"src": rent[0]}
    return out


def median(xs: list[float]) -> float:
    xs = sorted(xs)
    return xs[len(xs) // 2]


def main() -> None:
    laws = json.load(open(LAWS, encoding="utf-8"))
    ids = {e["id"] for e in laws}
    missing = ids - set(C)
    extra = set(C) - ids
    if missing or extra:
        raise SystemExit(f"table out of step with local-laws.json: missing {sorted(missing)}, extra {sorted(extra)}")
    cities = [build_city(e, C[e["id"]]) for e in laws]

    fixed = [c["hens"]["max"] for c in cities if isinstance(c["hens"].get("max"), int) and c["hens"]["max"] > 0]
    nb = [c["nb"]["ft"] for c in cities if "nb" in c]
    line = [c["line"]["ft"] for c in cities if "line" in c]
    fallback = {
        "hens": max(set(fixed), key=fixed.count),
        "nb": median(nb),
        "line": median(line),
        "yard": "rear",
        "basis": len(cities),
    }
    data = {
        "about": "Built by tools/build_coop_rules.py from data/local-laws.json. Each value keeps the sentence it came from.",
        "fallback": fallback,
        "cities": cities,
    }
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    print(f"wrote {os.path.relpath(OUT, ROOT)}: {len(cities)} cities; fallback {fallback}")
    print(f"  hen limit given: {sum(1 for c in cities if c['hens'].get('max') is not None or 'tiers' in c['hens'])}")
    print(f"  neighbor-house distance: {len(nb)}, lot-line distance: {len(line)}, own-house distance: {sum(1 for c in cities if 'own' in c)}")


if __name__ == "__main__":
    main()
