/*
 * Own Chicken Simulator: first-year permit fees.
 *
 * Hand-read from the "permitRequired" line of each city in
 * data/local-laws.json (Dec 16, 2026). The game charges this amount when the
 * player applies. Cities not listed here have no fee printed in our data, and
 * the game uses a labeled $25 stand-in. Where a city lists more than one fee
 * for a new keeper (a zoning fee plus a license, or a coop building permit),
 * they are added. Late fees and renewals are left out. Update this file when
 * local-laws.json changes.
 */
window.OCS_PERMIT_FEES = {
  standIn: 25,
  cities: {
    "madison-wi": { fee: 10 },
    "milwaukee-wi": { fee: 35.56 },
    "appleton-wi": { fee: 109, note: "$81 pre-inspection fee plus a $28 annual license" },
    "la-crosse-wi": { fee: 40 },
    "oshkosh-wi": { fee: 15 },
    "kenosha-wi": { fee: 200, note: "new license; renewals are $100" },
    "sheboygan-wi": { fee: 3, note: "only needed above 3 animals; $3 a year" },
    "fond-du-lac-wi": { fee: 50 },
    "wausau-wi": { fee: 35 },
    "sun-prairie-wi": { fee: 35, note: "one-time Special Use Permit; the license is free the first year" },
    "middleton-wi": { fee: 65, note: "$25 zoning fee plus $40 building fee" },
    "stevens-point-wi": { fee: 10 },
    "minneapolis-mn": { fee: 32, tiers: [{ upTo: 6, fee: 32 }, { upTo: 15, fee: 58 }, { upTo: 30, fee: 84 }] },
    "saint-paul-mn": { fee: 26, note: "Tier One" },
    "evanston-il": { fee: 50, note: "plus a building permit for the coop, fee not listed" },
    "cedar-rapids-ia": { fee: 25 },
    "ann-arbor-mi": { fee: 55 },
    "columbus-oh": { fee: 150, note: "$50 plan review plus $100 permit" },
    "racine-wi": { fee: 135, note: "$55 permit plus an $80 coop building permit" },
    "verona-wi": { fee: 20 },
    "stoughton-wi": { fee: 25 },
    "portage-wi": { fee: 75 },
    "waunakee-wi": { fee: 65, note: "$15 license plus a $50 coop building permit" },
    "manitowoc-wi": { fee: 10, note: "the code's license tax; the city's packet may differ" },
    "west-bend-wi": { fee: 50 },
    "baraboo-wi": { fee: 30 },
    "mcfarland-wi": { fee: 80, note: "$30 permit plus a $50 coop building permit" },
    "davenport-ia": { fee: 25 },
    "shorewood-hills-wi": { fee: 40, note: "3-year permit" },
    "oconomowoc-wi": { fee: 100 },
    "elgin-il": { fee: 120, note: "$85 application plus a $35 license" },
    "bensenville-il": { fee: 25 },
    "blaine-mn": { fee: 65 },
    "worthington-oh": { fee: 150, note: "$50 plan review plus a $100 four-year permit" },
    "ankeny-ia": { fee: 100 },
    "muskego-wi": { fee: 25 },
    "mequon-wi": { fee: 65 },
    "thiensville-wi": { fee: 50 },
    "pewaukee-wi": { fee: 25 },
    "shorewood-wi": { fee: 100 },
    "wyoming-mi": { fee: 0, note: "the city says there is no fee" },
    "waukee-ia": { fee: 25 },
    "downers-grove-il": { fee: 84, note: "from a 2014 staff report; check the current fee" },
    "lakeville-mn": { fee: 100 },
    "maplewood-mn": { fee: 100 },
    "coralville-ia": { fee: 25, perHen: 5, note: "plus $5 a chicken for required leg bands" },
  },
};
