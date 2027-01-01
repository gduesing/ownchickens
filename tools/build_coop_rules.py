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
    # Added 2026-12-24
    "albany-ny": dict(hens=6, roosters='no', permit='yes', nb=25, yard='notFront', src={"nb": "at least 25 feet from an occupied home on an adjoining lot", "yard": "No part of the coop or run may be in front of the front wall of a building"}, note={"nb": "Written permission from the neighboring owner can reduce this.", "hens": "2 hens need 200 square feet of lot area not covered by buildings, plus 100 square feet for each extra hen.", "yard": "Also not past a side wall that faces a street."}),
    "albuquerque-nm": dict(hens=15, roosters='limited', permit='no'),
    "asheville-nc": dict(hens=None, roosters='no', permit='yes', line=10, src={"line": "set back at least 10 feet from the lot line"}, note={"line": "The 10 feet does not apply if the pen is more than 50 feet from the nearest neighbor's household."}),
    "aurora-co": dict(hens=[(0, 6), (20000, 8)], roosters='no', permit='yes', line=15, yard='rear', src={"line": "at least 15 feet from any property line of an abutting lot", "yard": "in a rear yard fenced by an opaque fence"}, note={"line": "Can be closer if all abutting owners consent in writing."}),
    "baltimore-md": dict(hens=[(0, 4), (3000, 5), (4000, 6), (5000, 7), (6000, 8), (7000, 9), (8000, 10)], roosters='no', permit='yes', nb=15, own=15, src={"nb": "the coop may not be within 15 feet of any residence", "own": "the coop may not be within 15 feet of any residence, which includes your own home"}),
    "bellingham-wa": dict(hens=None, roosters='limited', permit='no', nb=50, own=50, src={"nb": "cannot get within 50 feet of any dwelling", "own": "makes no exception to the 50 feet for the keeper's own dwelling"}, note={"hens": "The sections we read do not state a maximum.", "nb": "The rule covers any dwelling or other building where people work or spend time."}),
    "birmingham-al": dict(hens=6, roosters='no', permit='no', nb=15, line=10, yard='rear', src={"nb": "15 feet from residential structures on adjacent lots", "line": "10 feet from property lines", "yard": "in the rear yard"}, note={"hens": "Only in the D-1, D-2, and D-3 districts. AG land has its own rules.", "line": "In the AG district it is 100 feet from adjoining property lines."}),
    "bloomington-il": dict(hens=[(0, 4), (65340, 5), (87120, 6)], roosters='no', permit='yes', line=10, yard='rear', src={"line": "at least 10 feet from all property lines", "yard": "does not allow enclosures in any front or side yard"}, note={"line": "Lots over 2 acres can have more than 6, at 1 more per half acre"}),
    "bloomington-in": dict(hens=5, roosters='no', permit='yes', nb=20, line=12, src={"nb": "at least 20 feet from any building used for human housing", "line": "at least 12 feet from the property line of any neighboring lot"}),
    "boise-id": dict(hens=6, roosters='no', permit='no', nb=10, yard='notFront', src={"nb": "10 feet from any building on an adjacent lot", "yard": "may not be in front of the primary building"}, note={"hens": "Larger flocks need at least half an acre and follow the livestock rules."}),
    "boston-ma": dict(hens=6, roosters='no', permit='yes', nb=15, line=5, yard='rear', src={"nb": "at least 15 feet from habitable structures on adjacent properties", "line": "at least 5 feet from all property lines", "yard": "Coops and runs must be in the rear yard"}, note={"nb": "In residential districts. The neighboring owner can agree in writing to less.", "line": "Does not apply where a solid barrier stands on the property line."}),
    "brooklyn-park-mn": dict(hens=0, roosters='no', permit='no'),
    "buffalo-ny": dict(hens=5, roosters='no', permit='yes', nb=20, line=5, rear=1.5, yard='rear', src={"nb": "at least 20 feet from any door or window of a dwelling", "line": "at least 5 feet from a side lot line", "rear": "18 inches (1.5 feet) from a rear lot line", "yard": "Hens must be kept in the rear or backyard"}, note={"nb": "Measured to the doors and windows of neighbors' homes, not the walls.", "rear": "5 feet where your rear line is a neighbor's side or front lot line."}),
    "burlington-vt": dict(hens=None, roosters='no', permit='sometimes', line=10, src={"line": "at least 10 feet from all property lines"}, note={"line": "5 feet with written approval from the neighboring property owner.", "hens": "Each hen needs 1.5 square feet of coop and 3 square feet of pen."}),
    "burnsville-mn": dict(hens=4, roosters='no', permit='no', nb=50, line=10, yard='rear', src={"nb": "50 feet from any residential structure on an adjacent lot", "line": "10 feet from the property line", "yard": "may not be in the front or side yard"}, note={"hens": "Ducks and quail count toward the 4."}),
    "carmel-in": dict(hens=6, roosters='limited', permit='sometimes', line=5, yard='rear', src={"line": "at least 5 feet from the side and rear lot lines", "yard": "in the back yard of a lot in a non-agricultural area"}, note={"line": "5 feet applies when the coop is more than 10 feet from the house. An easement plus 3 feet applies if that is greater. Closer to the house, the house's own side and rear yards apply."}),
    "charlotte-nc": dict(hens=[(0, ('acre', 20, None))], roosters='unclear', permit='yes', line=25, checkHens=[20], src={"line": "the coop must be a minimum of 25 feet from any property line"}),
    "cleveland-oh": dict(hens=[(0, 0), (800, ('acre', 54.45, None))], roosters='limited', permit='yes', line=5, rear=1.5, yard='notFront', checkHens=[1], src={"line": "within 5 feet of a side yard line", "rear": "18 inches (1.5 feet) of a rear", "yard": "does not allow coops or cages in front yards or side street yards"}, note={"rear": "5 feet where your rear lot line is a side or front lot line of the property behind you.", "line": "Roosters need at least 1 acre and 100 feet to all property lines."}),
    "colorado-springs-co": dict(hens=10, roosters='no', permit='no', yard='notFront', src={"yard": "not allowed in front yards"}),
    "denver-co": dict(hens=8, roosters='no', permit='yes', nb=15, yard='rear', src={"nb": "15 feet to a structure on a neighboring lot", "yard": "in the rear half of the lot depth"}, note={"hens": "Ducks count toward the 8.", "yard": "The rule is the rear 50% of the lot depth."}),
    "detroit-mi": dict(hens=8, roosters='no', permit='yes', nb=30, line=5, rear=5, yard='rear', src={"nb": "30 feet from neighbors' homes", "line": "5 feet from the side property line", "rear": "5 feet from the back property line if there is no alley", "yard": "must be in the rear of the owner's property"}, note={"rear": "The 5 feet applies where there is no alley behind the lot.", "hens": "Ducks count toward the 8."}),
    "dublin-oh": dict(hens=0, roosters='unclear', permit='no', note={"hens": "Chickens are allowed as farming only on land zoned Rural. The code states no number there."}),
    "durham-nc": dict(hens=10, roosters='no', permit='no', line=15, yard='notFront', src={"line": "the coop must be at least 15 feet from any property line", "yard": "accessory structures at single-family homes and duplexes go behind the front building line of the house"}, note={"line": "The pen can be 5 feet from the line; only the coop needs 15 feet."}),
    "eugene-or": dict(hens=[(0, 6), (20000, ('acre', 43.56, None))], roosters='no', permit='no', line=10, checkHens=[6], src={"line": "at least 10 feet from all property lines"}, note={"hens": "Up to 6 more birds under six months old are allowed on lots under 20,000 square feet. Larger lots get 1 per 1,000 square feet.", "line": "Covered runs count too. Closer is allowed with the adjacent owner's written permission."}),
    "fargo-nd": dict(hens=6, roosters='no', permit='yes', line=3, yard='notFront', src={"line": "at least 3 feet from any adjacent premises", "yard": "may not be in the front yard"}),
    "fishers-in": dict(hens=[(0, 0), (217800, 12)], roosters='unclear', permit='no', line=100, yard='notFront', src={"line": "100 feet from the property line in the ER district", "yard": "may not be in an established front yard"}, note={"hens": "Only in the AG, ER, and OS districts on 5 acres or more. 12 is the ER figure for 5 acres; AG and OS allow 15.", "line": "200 feet in the AG district."}),
    "fort-wayne-in": dict(hens=0, roosters='no', permit='no', note={"hens": "City code allows an exception only if the Department of Planning Services approves it."}),
    "fort-worth-tx": dict(hens=[(0, 12), (21781, 25), (43560, 50)], roosters='limited', permit='no', nb=50, src={"nb": "within 50 feet of any regulated structure"}, note={"nb": "Also applies to restaurants, churches, schools, hospitals, daycares, medical offices, and hotels."}),
    "fresno-ca": dict(hens=0, roosters='no', permit='no'),
    "gainesville-fl": dict(hens=10, roosters='no', permit='no', yard='rear', src={"yard": "in the rear half of the lot, behind the main house"}),
    "greensboro-nc": dict(hens=5, roosters='no', permit='yes', line=15, yard='rear', closer=True, src={"line": "must be at least 15 feet from the side and rear property lines", "yard": "The coop and pen are allowed only in the rear yard", "closer": "The coop and pen must be closer to the owner's main building than to any main building next door"}),
    "jacksonville-fl": dict(hens=[(0, 5), (43560, 10), (87120, 15)], roosters='no', permit='yes', line=5, yard='rear', src={"line": "at least 5 feet from the rear and side property lines", "yard": "coops go in the back yard"}, note={"hens": "The code counts extra hens by each half acre over 1 acre. Confirm with the city if your lot is over 1 acre."}),
    "joliet-il": dict(hens=0, roosters='no', permit='no'),
    "kansas-city-mo": dict(hens=15, roosters='limited', permit='sometimes', nb=100, line=30, own=10, yard='notFront', src={"nb": "at least 100 feet from any residence other than the dwelling of the owner or keeper", "line": "at least 30 feet from rear property lines and at least 30 feet from interior property lines", "yard": "may not be in front or street side yards", "own": "at least 10 feet from other buildings on the same lot"}, note={"nb": "A special exception with neighbor consent can allow a closer coop.", "hens": "The 15 bird limit applies within 100 feet of someone else's home. No limit is stated beyond that.", "line": "From the zoning code. Confirm with City Planning."}),
    "knoxville-tn": dict(hens=6, roosters='no', permit='yes', line=10, yard='notFront', src={"line": "at least 10 feet from any abutting property line", "yard": "does not allow henhouses or enclosures in front yards"}),
    "lansing-mi": dict(hens=5, roosters='no', permit='no', nb=40, line=10, src={"nb": "40 feet from any residential structure on an adjacent property", "line": "10 feet from the property line of any adjacent property"}, note={"nb": "Closer is allowed with the neighbor's written consent.", "line": "Closer is allowed with the neighbor's written consent."}),
    "lawrence-ks": dict(hens=[(0, 0), (500, ('acre', 87.121, 20))], roosters='no', permit='no', line=5, checkHens=[1], src={"line": "5 feet from any neighboring property line"}, note={"hens": "1 bird per 500 square feet of lot, rounded down. Ducks count too.", "line": "A coop that counts as an accessory structure must also meet the zoning setbacks. Ask the city."}),
    "lincoln-ne": dict(hens=20, roosters='no', permit='sometimes', nb=50, line=5, src={"nb": "at least 50 feet from neighbors' houses", "line": "at least 5 feet from the property line"}, note={"hens": "Birds over 5 pounds have a lower maximum of 5."}),
    "long-beach-ca": dict(hens=4, roosters='no', permit='sometimes', nb=10, yard='notFront', src={"nb": "at least 10 feet from any other person's dwelling", "yard": "may not be in the front yard"}, note={"hens": "Up to 20 with a permit and more distance from neighbors' homes.", "nb": "35 ft for 5 to 10 chickens, 50 ft for 11 to 20."}),
    "longmont-co": dict(hens=4, roosters='no', permit='yes', nb=6, line=6, own=6, yard='rear', src={"nb": "at least 6 feet from any other structure", "line": "at least 6 feet from any side or rear property line", "own": "at least 6 feet from any other structure", "yard": "bars a coop between the rear of the structure and the front lot line"}, note={"line": "Coops built before February 1, 2009 may be closer with the abutting owner's written consent."}),
    "louisville-ky": dict(hens=[(0, 5), (21780, None)], roosters='limited', permit='no'),
    "missoula-mt": dict(hens=6, roosters='no', permit='yes', nb=20, src={"nb": "at least 20 feet from any residential structure occupied by someone other than the owner"}, note={"nb": "On lots of one acre or more, housing must also be 50 feet from any property line."}),
    "nashville-tn": dict(hens=[(0, 2), (5010, 4), (10237, 6)], roosters='no', permit='yes', nb=25, line=10, yard='rearOrSide', src={"nb": "at least 25 feet from any residential structure other than the permit holder's own home", "line": "at least 10 feet from any property line", "yard": "hens must be kept in the side or rear yard and never in the front yard"}, note={"yard": "In a side yard, the coop must be screened from public streets"}),
    "new-orleans-la": dict(hens=6, roosters='no', permit='no', nb=10, line=10, own=10, yard='rear', src={"nb": "at least 10 feet from any dwelling", "line": "at least 10 feet from all lot lines", "own": "10 feet from any dwelling, including your own", "yard": "only in the rear yard"}, note={"hens": "More than 6 needs conditional use approval."}),
    "new-york-city-ny": dict(hens=None, roosters='no', permit='no', note={"hens": "The sections we read state no hen limit."}),
    "oak-park-il": dict(hens=2, roosters='unclear', permit='sometimes', line=2.5, rear=4, yard='rear', src={"line": "2.5 feet from the opposite interior side lot line", "rear": "at least 4 feet from the rear lot line", "yard": "permitted in the rear yard only"}, note={"line": "One side may be as close as 1 foot if the other side has 2.5 feet.", "rear": "1 foot is enough if there is no access on the rear side."}),
    "oklahoma-city-ok": dict(hens=6, roosters='no', permit='no', nb=30, line=5, rear=10, yard='rear', src={"nb": "at least 30 feet from an adjacent dwelling", "line": "at least 5 feet from the side property line", "rear": "at least 10 feet from the back property line", "yard": "in the backyard"}),
    "olathe-ks": dict(hens=[(0, 10), (130680, None)], roosters='limited', permit='yes', line=6, yard='rearOrSide', src={"line": "at least 6 feet from the property line", "yard": "in the side or rear yard of the main house"}, note={"hens": "10 is the total for small farm animals of that type on a lot under 3 acres. No permit is required on 3 acres or more."}),
    "orlando-fl": dict(hens=4, roosters='no', permit='yes', nb=20, line=5, own=5, yard='rear', src={"nb": "at least 20 feet from neighboring homes", "line": "at least 5 feet from the property line", "own": "at least 5 feet from your house", "yard": "behind the house in the backyard"}),
    "overland-park-ks": dict(hens=[(0, 0), (8712, 3), (21780, 6), (43560, 12), (130681, None)], roosters='limited', permit='yes', line=10, rear=25, yard='rear', src={"line": "10 feet from the side property line", "rear": "25 feet from the rear property line", "yard": "to be in a fenced-in rear yard"}, note={"hens": "Lots under 0.20 acre are not eligible. No permit is needed above 3 acres."}),
    "papillion-ne": dict(hens=0, roosters='no', permit='no', note={"hens": "The ban covers lots zoned R-1, R-2, R-3, R-4, and MH. RE lots may differ, so ask the city."}),
    "philadelphia-pa": dict(hens=0, roosters='no', permit='no', note={"hens": "A parcel of 3 or more acres is an exception to the ban."}),
    "phoenix-az": dict(hens=[(0, 6), (43560, 26), (65340, 46), (87120, 66), (108900, 86), (108901, None)], roosters='no', permit='no', line=20, yard='notFront', src={"line": "within 20 feet of a neighboring property line", "yard": "may not be kept in the front yard area"}, note={"line": "Closer is allowed with written permission from the owners and occupants of the adjoining lot."}),
    "pittsburgh-pa": dict(hens=[(0, 0), (2000, 5), (3000, 6), (4000, 7), (5000, 8)], roosters='no', permit='no', note={"hens": "Above 5,000 square feet, add 1 bird for each extra 1,000 square feet. Ducks count toward the total."}),
    "plymouth-mn": dict(hens=6, roosters='no', permit='yes', line=20, yard='rear', src={"line": "at least 20 feet from all property lines", "yard": "The coop and attached run must be in the rear yard"}),
    "portland-me": dict(hens=6, roosters='no', permit='no', nb=10, yard='rear', src={"nb": "at least 10 feet from any residential structure or any other structure on any adjacent lot", "yard": "Henhouses may be located only in rear yards"}, note={"nb": "Also applies to other structures on adjacent lots.", "yard": "A side yard may be used on a corner lot or where there is no rear yard."}),
    "portland-or": dict(hens=[(0, 4), (10000, 6)], roosters='limited', permit='no', line=3, src={"line": "at least 3 feet from side and rear property lines"}, note={"hens": "Up to 4 extra birds under 12 weeks old are allowed. Agricultural lots of 20,000 square feet or more have no maximum.", "line": "The front property line distance is 10 feet."}),
    "richmond-va": dict(hens=6, roosters='no', permit='yes', nb=15, line=10, yard='rear', src={"nb": "may not be closer than 15 feet to any dwelling on an adjacent lot", "yard": "The pen or fenced area must be in the rear of the property", "line": "a coop 10 feet from the side and rear lot lines meets each of them"}, note={"line": "The city's setback depends on the zoning district: 3 to 10 feet at the side and 5 to 10 feet at the rear for homes. Call Zoning for yours."}),
    "rochester-ny": dict(hens=None, roosters='limited', permit='yes', nb=25, own=25, src={"nb": "at least 25 feet away from any dwelling", "own": "at least 25 feet from any dwelling, which includes your own home"}, note={"hens": "Your license states the maximum number. No more than 30 birds may be kept in a 240 square foot open area.", "own": "The code says any dwelling and gives no exception for the keeper's house."}),
    "sacramento-ca": dict(hens=3, roosters='no', permit='yes', nb=20, yard='rear', src={"nb": "at least 20 feet from any dwelling unit on an adjacent parcel", "yard": "enclosure must be in the rear yard"}),
    "salt-lake-city-ut": dict(hens=15, roosters='no', permit='yes', nb=25, yard='rear', src={"nb": "at least 25 feet from any dwelling on an adjacent lot", "yard": "requires the coop to be in a rear yard"}),
    "san-antonio-tx": dict(hens=8, roosters='limited', permit='sometimes'),
    "san-diego-ca": dict(hens=5, roosters='no', permit='no', line=5, rear=13, src={"line": "5 feet from side property lines", "rear": "13 feet from the rear property line"}, note={"hens": "Up to 15 with the coop 15 ft from property lines, or up to 25 with it 50 ft from any home.", "line": "Typical example from the city. Your zone's setbacks may differ.", "rear": "Typical example from the city. Your zone's setbacks may differ."}),
    "san-francisco-ca": dict(hens=4, roosters='unclear', permit='sometimes', nb=20, own=20, src={"nb": "at least 20 feet from any door or window of any building where people live", "own": "at least 20 feet from any door or window of any building where people live"}, note={"hens": "Dogs, cats, rabbits and other small animals count toward the 4.", "nb": "Measured to doors and windows.", "own": "Measured to doors and windows, your own included."}),
    "seattle-wa": dict(hens=8, roosters='no', permit='no', nb=10, src={"nb": "at least 10 feet from any residential structure on an adjacent lot"}, note={"hens": "Lots over 10,000 square feet with a community garden or urban farm may have more.", "nb": "Other limits on structures in yards may also apply."}),
    "sioux-falls-sd": dict(hens=6, roosters='no', permit='yes', nb=25, line=2, src={"nb": "at least 25 feet from any dwelling on an adjacent lot", "line": "2 feet or more from the side and rear property lines"}, note={"line": "Applies when the coop is at least 10 feet from the house. Corner lots differ."}),
    "south-bend-in": dict(hens=6, roosters='no', permit='yes', nb=20, line=15, own=20, yard='rear', src={"nb": "20 feet from any residential dwelling", "line": "15 feet from any property line", "own": "20 feet from any home, your own included", "yard": "behind the residential structure"}),
    "spokane-wa": dict(hens=[(0, ('acre', 43.56, None))], roosters='limited', permit='no', line=5, rear=5, checkHens=[1], src={"line": "at least 5 feet from an interior side lot line", "rear": "at least 5 feet from the rear lot line"}, note={"hens": "1 chicken per 1,000 square feet of lot area, so 5 on a 5,000 square foot lot.", "line": "3 feet on lots 40 feet wide or less. A neighbor's signed waiver can reduce the side distance.", "rear": "Applies when there is no alley behind the lot."}),
    "springfield-mo": dict(hens=6, roosters='no', permit='no', nb=25, line=3, yard='rear', src={"nb": "at least 25 feet from another residence or business", "line": "at least 3 feet from property lines", "yard": "to the rear of the dwelling or other main structure"}),
    "st-cloud-mn": dict(hens=0, roosters='no', permit='no'),
    "st-louis-mo": dict(hens=8, roosters='no', permit='sometimes', nb=10, line=1.5, yard='notFront', src={"nb": "at least 10 feet from homes on adjacent parcels", "line": "at least 1.5 feet from any property line", "yard": "does not allow coops in front yards"}, note={"nb": "Applies where there is a solid fence", "line": "Applies where there is no solid fence. Meeting both distances is safest."}),
    "st-louis-park-mn": dict(hens=4, roosters='no', permit='yes', line=10, yard='rear', src={"line": "suggests at least 10 feet from property lines", "yard": "The coop and fenced run must be in the backyard"}, note={"line": "The policy suggests 10 feet. The city reviews your site plan."}),
    "st-petersburg-fl": dict(hens=10, roosters='no', permit='no', nb=50, src={"nb": "50 feet from neighboring residences"}, note={"nb": "A closer coop is allowed with the neighbor's written consent."}),
    "tacoma-wa": dict(hens=6, roosters='no', permit='no', nb=12, own=12, yard='notFront', src={"nb": "at least 12 feet from the nearest part of any residence", "own": "makes no exception for your own home", "yard": "behind the front wall of the main building"}, note={"hens": "Up to 10 with written consent from owners of other homes within 50 feet. Lots over 10,000 square feet may have 1 more bird for each extra 5,000 square feet."}),
    "tallahassee-fl": dict(hens=None, roosters='limited', permit='no', nb=20, src={"nb": "no closer than 20 feet to neighboring dwellings"}),
    "toledo-oh": dict(hens=6, roosters='no', permit='sometimes', nb=25, line=5, rear=1.5, yard='notFront', src={"nb": "at least 25 feet from the door or window of any dwelling", "line": "within 5 feet of a side lot line", "rear": "18 inches (1.5 feet) of a rear", "yard": "does not allow coops or cages in the front yard"}, note={"nb": "Measured from a neighbor's door or window, not the wall.", "rear": "18 inches", "line": "A health department permit may allow a different layout."}),
    "tucson-az": dict(hens=[(0, ('acre', 87.121, 24)), (16000, ('acre', 87.121, 36)), (144000, 48)], roosters='no', permit='no', nb=20, yard='notFront', checkHens=[2], src={"nb": "at least 20 feet from an adjacent property's single-family dwelling", "yard": "may not be kept in the front yard area"}, note={"yard": "Small shelters (6 feet tall, 16 square feet) must be behind the main building.", "nb": "City Code Section 4-57 still says 50 feet; the Unified Development Code says its own standards control."}),
    "vancouver-wa": dict(hens=None, roosters='no', permit='no', yard='rear', src={"yard": "must be in the rear yard"}, note={"hens": "The section we read does not state a maximum."}),
    "virginia-beach-va": dict(hens=0, roosters='no', permit='no'),
    "wichita-ks": dict(hens=3, roosters='no', permit='sometimes', line=10, src={"line": "10 feet from the property line if they are within 50 feet of an adjacent dwelling"}, note={"hens": "Up to 12 with a $25 yearly permit.", "line": "Applies when the enclosure is within 50 feet of an adjacent dwelling."}),
    # Added 2026-12-28
    "columbia-mo": dict(hens=6, roosters='no', permit='no', nb=25, line=10, yard='rear', src={"nb": "at least 25 feet from any adjacent home", "line": "at least 10 feet from the property line.", "yard": "may only be located to the rear of the house"}),
    "houston-tx": dict(hens=30, roosters='no', permit='no', nb=100, src={"nb": "at least 100 feet from any home other than the keeper's own"}, note={"hens": "For lots of 65 by 125 feet or smaller. Larger lots may have more.", "nb": "Also 100 feet from any church, school, or hospital."}),
    "atlanta-ga": dict(hens=25, roosters='unclear', permit='no', nb=50, own=5, src={"nb": "at least 50 feet from any home except the owner's", "own": "at least 5 feet from the owner's own house"}),
    "austin-tx": dict(hens=None, roosters='unclear', permit='no', nb=30, src={"nb": "at least 30 feet from an adjacent residence or business structure"}, note={"nb": "50 feet if the birds or enclosure are a health hazard."}),
    "charleston-sc": dict(hens=None, roosters='no', permit='yes', nb=50, src={"nb": "at least 50 feet from any home other than the keeper's own"}, note={"nb": "Written permission from the residents can reduce this."}),
    "chattanooga-tn": dict(hens=8, roosters='no', permit='no', line=5, yard='rear', src={"line": "at least 5 feet from any abutting property line, and henhouses", "yard": "in the rear yard at all times"}, note={"line": "Zoning setbacks for sheds also apply. Ask the city for the distance in your zone."}),
    "cincinnati-oh": dict(hens=[(0, 6), (10000, 12), (20001, 24)], roosters='limited', permit='yes', line=10, src={"line": "at least 10 feet from all property lines"}, note={"hens": "Ducks, quail, and other small birds count too."}),
    "akron-oh": dict(hens=None, roosters='unclear', permit='no', nb=100, own=100, src={"nb": "within 100 feet of any dwelling", "own": "100 feet from your own house too"}),
    "el-paso-tx": dict(hens=None, roosters='limited', permit='sometimes', nb=30, src={"nb": "at least 30 feet from any private residence other than the keeper"}, note={"hens": "6 or more birds need a permit, and the permit can set a number.", "nb": "Written for flocks that need a permit (6 or more birds)."}),
    "fort-collins-co": dict(hens=[(0, 8), (21780, 12)], roosters='no', permit='yes', line=15, src={"line": "less than 15 feet from any abutting property line"}, note={"hens": "Ducks count too. Lots over 1 acre may have 6 more for each extra half acre.", "line": "Written consent from the abutting owners can reduce this."}),
    "little-rock-ar": dict(hens=None, roosters='unclear', permit='no', nb=25, own=5, src={"nb": "at least 25 feet from the house of the nearest neighbor", "own": "at least 5 feet from the owner's own house"}),
    "maple-grove-mn": dict(hens=0, roosters='unclear', permit='no', nb=75, src={"nb": "at least 75 feet from any home that is not the keeper's own"}, note={"hens": "Only R-1 lots of 1 acre or more and R-A land may have poultry. Ask the city how many birds your acreage allows."}),
    "miami-fl": dict(hens=15, roosters='no', permit='yes', nb=100, own=100, src={"nb": "less than 100 feet from any human dwelling", "own": "100 feet from your own house too"}, note={"hens": "Plus up to 30 growing chicks."}),
    "oakland-ca": dict(hens=None, roosters='no', permit='no', nb=20, own=20, src={"nb": "more than 20 feet from any dwelling", "own": "more than 20 feet from your own house too"}, note={"nb": "The code says more than 20 feet."}),
    "san-jose-ca": dict(hens=6, roosters='no', permit='sometimes', nb=20, src={"nb": "less than 20 feet from the nearest neighboring home"}, note={"hens": "With a permit: up to 10 at 40 to 50 feet from neighbors, up to 20 beyond 50 feet.", "nb": "More hens need more distance."}),
    "tampa-fl": dict(hens=[(0, 0), (1000, ('acre', 43.561, None))], roosters='no', permit='no', line=3, own=5, checkHens=[1], yard='rear', src={"yard": "at least 60 feet from the front lot line", "line": "at least 3 feet from the side and rear lot lines and at least", "own": "at least 5 feet between the coop and your own house"}, note={"hens": "1 hen for each 1,000 square feet of land, rounded down.", "own": "10 feet in the RS-75, RS-100, and RS-150 districts.", "yard": "Coops must be at least 60 feet from the front lot line, so on a typical lot that means behind the house."}),
    "tulsa-ok": dict(hens=6, roosters='unclear', permit='no', nb=50, src={"nb": "at least 50 feet from any adjoining residence"}, note={"hens": "Plus up to 14 chicks under 8 weeks old."}),
    "baton-rouge-la": dict(hens=3, roosters='no', permit='no', nb=50, line=10, src={"nb": "at least 50 feet from any residence other than the owner's", "line": "at least 10 feet from the nearest property line."}, note={"hens": "For subdivision lots under 1 acre. The code states no number for larger lots."}),
    "champaign-il": dict(hens=6, roosters='no', permit='yes', nb=20, line=5, yard='rear', src={"nb": "at least 20 feet from any neighboring dwelling", "line": "at least 5 feet from the property line and at least 20 feet from any neighboring dwelling", "yard": "in the rear yard, but not in the side or front yards"}),
    "salem-or": dict(hens=12, roosters='no', permit='no', nb=25, own=3, yard='rear', src={"nb": "within 25 feet of a residence on an adjacent property", "own": "within 3 feet of any other building", "yard": "must be in the rear yard"}, note={"hens": "All poultry count together.", "own": "3 feet from any other building on your lot, including the house.", "line": "Zoning setbacks also apply."}),
    "providence-ri": dict(hens=[(0, 0), (800, 1), (1600, 2), (2400, 3), (3200, 4), (4000, 5), (4800, 6)], roosters='no', permit='no', nb=20, line=3, own=20, yard='rear', checkHens=[1, 6], src={"nb": "at least 20 feet from any dwelling", "own": "20 feet from your own house too", "line": "must be at least 3 feet from any lot line", "yard": "in the rear yard only"}, note={"line": "This is the city's general distance for accessory structures."}),
    "omaha-ne": dict(hens=10, roosters='no', permit='yes', nb=30, line=4, yard='rear', src={"yard": "at least 60 feet from the front lot line", "nb": "at least 30 feet from any inhabited structure on a neighboring property", "line": "at least 4 feet from the rear and side property lines"}, note={"hens": "Ducks and other fowl count toward the 10.", "yard": "Pens must be at least 60 feet from the front lot line, so on a typical lot that means behind the house."}),
    "new-berlin-wi": dict(hens=4, roosters="no", permit="no", nb=25, line=5, src={"nb": "no closer than 25 feet to neighboring dwellings", "line": "a minimum of 5 feet from the property line"}, note={"hens": "Chickens and ducks count together toward the 4."}),
    "edina-mn": dict(hens=4, roosters="no", permit="no", note={"hens": "The city FAQ does not state a coop setback."}),
    "minnetonka-mn": dict(hens=None, roosters="no", permit="no", yard="notFront", src={"yard": "must not be kept in the front yard"}, note={"hens": "One bird per 1/10 acre, rounded down."}),
    "urbandale-ia": dict(hens=2, roosters="no", permit="yes", nb=25, line=10, yard="rear", src={"nb": "at least 25 feet from any adjacent residential principal structure", "line": "at least 10 feet from the property line", "yard": "only be located in the rear yard"}),
    "troy-mi": dict(hens=None, roosters="unclear", permit="yes", note={"hens": "Chapter 90 does not state a hen limit. Lots under 3/4 acre need a waiver."}),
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
