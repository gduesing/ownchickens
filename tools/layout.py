"""Shared header, footer, and head markup for Own Chickens pages.

The site is plain static HTML. These helpers exist so the shared chrome
(navigation and footer) stays identical on every page.

  python3 tools/sync_layout.py      # rewrite header, footer, All Guides, and Free tools sidebars
  python3 tools/build_city_pages.py # regenerate laws/<city>.html from data
  python3 tools/build_sitemap.py    # regenerate sitemap.xml
  python3 tools/check_site.py       # link, JSON, JSON-LD, and sidebar-order checks

Links whose target file does not exist yet are skipped automatically, so
navigation never points at a missing page.
"""

from __future__ import annotations

import html
import json
import os
import re

SITE = "https://ownchickens.com"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OG_IMAGE = f"{SITE}/assets/backyard-coop-hero-1200.jpg"

# GitHub Pages cannot set response headers. These <meta> tags are the
# equivalent. A meta Content-Security-Policy cannot use frame-ancestors,
# report-uri, or sandbox, so those directives are not included.
#
# Hosts the HTML, CSS, and JS actually load:
#   https://gc.zgo.at                         GoatCounter count.js
#   https://ownchickens.goatcounter.com       count beacon, and count.js's
#                                             image fallback if sendBeacon fails
#   https://api.zippopotam.us                 ZIP to city/state
#   https://geo.fcc.gov                       county lookup
# Same-origin files cover styles, images, fonts, and data/*.json.
# There are no external fonts, images, stylesheets, or iframes.
# seasonal-jobs.js sends a license key only when UNLOCK_ENDPOINT is an
# https URL. That constant is empty until the Worker in worker/ is deployed,
# so connect-src does not list a placeholder host. When the URL is real, set
# UNLOCK_CONNECT_ORIGIN to that origin (scheme and host only) and re-run
# python3 tools/sync_layout.py.
UNLOCK_CONNECT_ORIGIN = ""
# style-src has no 'unsafe-inline' (no <style> blocks). style-src-attr does,
# because pages use style="" attributes. script-src 'unsafe-inline' is only
# for a page that has a real inline script. JSON-LD is not one: it is not run.
REFERRER_POLICY = "strict-origin-when-cross-origin"
_INLINE_SCRIPT_RE = re.compile(r"<script\b([^>]*)>(.*?)</script>", re.I | re.S)
_JSONLD_TYPE_RE = re.compile(r"""\btype\s*=\s*["']application/ld\+json["']""", re.I)
_SCRIPT_SRC_RE = re.compile(r"\bsrc\s*=", re.I)


def has_inline_script(text: str) -> bool:
    """True when the page has an inline script the browser will execute."""
    for attrs, body in _INLINE_SCRIPT_RE.findall(text):
        if _JSONLD_TYPE_RE.search(attrs) or _SCRIPT_SRC_RE.search(attrs):
            continue
        if body.strip():
            return True
    return False


def unlock_connect_origin() -> str:
    """Origin to add to connect-src, or "" while premium unlock is not live.

    Empty, non-https, and values with a path or userinfo are ignored so a
    placeholder never widens the policy.
    """
    origin = UNLOCK_CONNECT_ORIGIN.strip().rstrip("/")
    if not origin.startswith("https://"):
        return ""
    rest = origin[len("https://") :]
    if not rest or any(char in rest for char in "/@?#\\ "):
        return ""
    return origin


def content_security_policy(allow_inline_script: bool = False) -> str:
    script_src = "script-src 'self'"
    if allow_inline_script:
        script_src += " 'unsafe-inline'"
    script_src += " https://gc.zgo.at"
    connect = [
        "'self'",
        "https://api.zippopotam.us",
        "https://geo.fcc.gov",
        "https://ownchickens.goatcounter.com",
    ]
    unlock_origin = unlock_connect_origin()
    if unlock_origin:
        connect.append(unlock_origin)
    return "; ".join(
        [
            "default-src 'self'",
            script_src,
            "style-src 'self'",
            "style-src-attr 'unsafe-inline'",
            "img-src 'self' https://ownchickens.goatcounter.com",
            "font-src 'self'",
            "connect-src " + " ".join(connect),
            "frame-src 'none'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
        ]
    )


def security_meta_block(allow_inline_script: bool = False) -> str:
    csp = content_security_policy(allow_inline_script=allow_inline_script)
    return (
        f'    <meta name="referrer" content="{REFERRER_POLICY}" />\n'
        f'    <meta http-equiv="Content-Security-Policy" content="{csp}" />'
    )

# (href relative to site root, label)
# The menu follows the path a new keeper takes: rules, budget, gear, how-to.
# All 3D (the ready-made coop, the builder, Coop Lab) is reached from the
# budget planner, cost-calculator.html, and has no menu entry of its own.
MAIN_NAV = [
    ("laws.html", "Laws"),
    ("cost-calculator.html", "Budget"),
    ("supplies.html", "Supplies"),
    ("guides.html", "Guides"),
]
NAV_CTA = ("index.html#zip-lookup", "Check your ZIP")

# Required All Guides sidebar order, top to bottom. This list is the order.
# It follows guides.html: Before you buy, then Keep them healthy. Free tools
# are the separate bar in FREE_TOOLS_NAV, in the right column. Pages in
# the sidebar but not on the hub (currently Predators) come after.
# New guide pages must use this same order. If the order ever changes, update
# GUIDE_NAV and every page that has this sidebar in the same change, never
# one page alone. python3 tools/sync_layout.py rewrites those sidebars from
# this list, and python3 tools/check_site.py rejects a mismatch.
GUIDE_NAV = [
    ("guides.html", "All guides"),
    ("laws.html", "Local laws"),
    ("housing.html", "Housing"),
    ("breeds.html", "Breeds"),
    ("flock.html", "Get Your Flock"),
    ("feeding.html", "Feeding"),
    ("care.html", "Daily Care"),
    ("health.html", "Health"),
    ("biosecurity.html", "Biosecurity"),
    ("blog/", "Seasonal blog"),
    ("predators.html", "Predators"),
]

# Right-hand column beside the article, on the same pages as All Guides.
# guides.html keeps its own Free tools panel and does not use this bar.
FREE_TOOLS_NAV = [
    ("breed-quiz.html", "Breed quiz"),
    ("cost-calculator.html", "Coop and budget planner"),
    ("checklist.html", "Starter checklist"),
    ("supplies.html", "Starter supplies"),
]
FREE_TOOLS_LABEL = "Free tools"

FOOTER_LINKS = [
    ("laws.html", "Local laws"),
    ("cost-calculator.html", "Budget planner"),
    ("supplies.html", "Supplies"),
    ("reviews/", "Buying guides"),
    ("guides.html", "Guides"),
    ("breeds.html", "Breeds"),
    ("checklist.html", "Starter checklist"),
    ("blog/", "Blog"),
    ("privacy.html", "Privacy"),
]

FOOTER_NOTE = (
    "Own Chickens is an educational starting point. Always verify current rules with your "
    "city or county before buying birds or building a coop."
)

# External donation link. Not a site page, so it is not in FOOTER_LINKS
# (those are filtered with target_exists and would be dropped).
COFFEE_HREF = "https://buymeacoffee.com/driftlessworks"
COFFEE_LABEL = "Buy me a coffee"


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def target_exists(href: str) -> bool:
    path = href.split("#", 1)[0]
    if not path:
        return True
    full = os.path.join(ROOT_DIR, path)
    if path.endswith("/"):
        full = os.path.join(full, "index.html")
    return os.path.exists(full)


def _link(prefix: str, href: str, label: str, current: str, extra: str = "") -> str:
    attrs = f' href="{prefix}{href}"'
    if extra:
        attrs += f" {extra}"
    if href == current:
        attrs += ' aria-current="page"'
    return f"<a{attrs}>{esc(label)}</a>"


def header(current: str, prefix: str = "") -> str:
    links = [
        _link(prefix, href, label, current)
        for href, label in MAIN_NAV
        if target_exists(href)
    ]
    links.append(_link(prefix, NAV_CTA[0], NAV_CTA[1], current, 'class="nav-cta"'))
    nav = "\n        ".join(links)
    return f"""<header class="site-header" aria-label="Primary">
      <a class="brand" href="{prefix}index.html" aria-label="Own Chickens home">
        <span class="brand-mark" aria-hidden="true">OC</span>
        <span>Own Chickens</span>
      </a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="mainNav">
        <span></span><span></span><span></span><span class="sr-only">Menu</span>
      </button>
      <nav class="nav-links" id="mainNav" aria-label="Main navigation">
        {nav}
      </nav>
    </header>"""


def footer(current: str, prefix: str = "") -> str:
    links = "\n          ".join(
        _link(prefix, href, label, current)
        for href, label in FOOTER_LINKS
        if target_exists(href)
    )
    coffee = (
        f'<a href="{esc(COFFEE_HREF)}" target="_blank" rel="noopener noreferrer">'
        f'<span aria-hidden="true">☕</span> {esc(COFFEE_LABEL)}</a>'
    )
    return f"""<footer class="site-footer site-footer-slim">
      <nav aria-label="Footer">
          {links}
          {coffee}
      </nav>
      <p>{esc(FOOTER_NOTE)}</p>
    </footer>"""


REVIEW_NAV = [
    ("reviews/index.html", "All buying guides"),
    ("reviews/coops.html", "Coops"),
    ("reviews/feeders.html", "Feeders"),
    ("reviews/waterers.html", "Waterers"),
    ("reviews/automatic-coop-doors.html", "Automatic doors"),
    ("reviews/heaters.html", "Winter heat"),
    ("supplies.html", "Starter supplies"),
]


# A nav.guide-nav is the All Guides sidebar when it links to guides.html
# with the label "All guides". On-this-page, buying-guide, and blog navs do not.
# The class attribute must be exactly "guide-nav" (quote right after the name)
# so this does not also match the Free tools bar (guide-nav guide-nav-tools).
GUIDE_NAV_BLOCK = re.compile(
    r'^([ \t]*)<nav class="guide-nav"([^>]*)>(.*?)</nav>',
    re.M | re.S,
)
FREE_TOOLS_NAV_BLOCK = re.compile(
    r'^([ \t]*)<nav class="guide-nav guide-nav-tools"([^>]*)>(.*?)</nav>',
    re.M | re.S,
)
# Left column written by guide_column(). The optional tools nav is the previous
# layout (Free tools directly under All Guides). sync_layout strips it and
# writes that bar into the right column instead.
GUIDE_SIDE_BLOCK = re.compile(
    r'^([ \t]*)<div class="guide-side">\s*'
    r'(<nav class="guide-nav"[^>]*>.*?</nav>)\s*'
    r'(?:<nav class="guide-nav guide-nav-tools"[^>]*>.*?</nav>\s*)?'
    r'</div>',
    re.M | re.S,
)
# Right column written by guide_tools_column().
GUIDE_TOOLS_SIDE_BLOCK = re.compile(
    r'^([ \t]*)<div class="guide-side guide-tools-side">\s*'
    r'<nav class="guide-nav guide-nav-tools"[^>]*>.*?</nav>\s*'
    r'</div>[ \t]*\n?',
    re.M | re.S,
)
_ANCHOR = re.compile(r"<a\b([^>]*)>(.*?)</a>", re.S)
_HREF_ATTR = re.compile(r'\bhref="([^"]*)"')


def normalize_site_href(page_rel: str, href: str) -> str:
    """Resolve an in-page href to a site-root relative path, ignoring fragments."""
    path = href.split("#", 1)[0].split("?", 1)[0]
    if not path:
        return page_rel
    if path.startswith("/"):
        target = path.lstrip("/")
    else:
        target = os.path.normpath(os.path.join(os.path.dirname(page_rel), path)).replace(os.sep, "/")
    if target in ("", "."):
        target = "index.html"
    return target


def sidebar_links(inner_html: str, page_rel: str) -> list[tuple[str, str, bool]]:
    """Anchors in a sidebar as (root href, label, aria-current)."""
    links: list[tuple[str, str, bool]] = []
    for attrs, text in _ANCHOR.findall(inner_html):
        href_m = _HREF_ATTR.search(attrs)
        if not href_m:
            continue
        label = " ".join(text.split())
        href = normalize_site_href(page_rel, href_m.group(1))
        links.append((href, label, 'aria-current="page"' in attrs))
    return links


def all_guides_sidebar_links(inner_html: str, page_rel: str) -> list[tuple[str, str, bool]] | None:
    """Links in an All Guides sidebar as (root href, label, aria-current).

    Returns None when this nav is some other guide-nav (a page outline,
    buying guides, blog posts, the Free tools bar, or a short related-links list).
    """
    links = sidebar_links(inner_html, page_rel)
    if any(href == "guides.html" and label == "All guides" for href, label, _current in links):
        return links
    return None


def guide_nav(
    current: str,
    prefix: str = "",
    label: str = "Guide pages",
    items=None,
    heading: str | None = None,
) -> str:
    """Render one sidebar bar. The All Guides bar uses GUIDE_NAV."""
    nav_items = GUIDE_NAV if items is None else items
    links = "".join(
        f"\n          {_link(prefix, href, text, current)}"
        for href, text in nav_items
        if target_exists(href)
    )
    css = "guide-nav"
    heading_html = ""
    if heading:
        css = "guide-nav guide-nav-tools"
        heading_html = f'\n          <h2 class="guide-nav-heading">{esc(heading)}</h2>'
    return f"""<nav class="{css}" aria-label="{esc(label)}">{heading_html}{links}
        </nav>"""


def guide_column(current: str, prefix: str = "", label: str = "Guide pages") -> str:
    """Left column: the All Guides bar by itself."""
    nav = guide_nav(current, prefix, label, GUIDE_NAV)
    return f"""<div class="guide-side">
        {nav}
        </div>"""


def guide_tools_column(current: str, prefix: str = "") -> str:
    """Right column: the Free tools bar, same card as the left-hand bars.

    Both bars highlight the current page. guides.html is not rewritten by
    sync_layout (it has no All Guides sidebar); its Free tools panel stays.
    """
    nav = guide_nav(current, prefix, FREE_TOOLS_LABEL, FREE_TOOLS_NAV, heading=FREE_TOOLS_LABEL)
    return f"""<div class="guide-side guide-tools-side">
        {nav}
        </div>"""


def jsonld(obj: dict) -> str:
    body = json.dumps(obj, indent=2, ensure_ascii=False)
    body = body.replace("</", "<\\/")
    return f'<script type="application/ld+json">\n{body}\n    </script>'


def breadcrumb(items: list[tuple[str, str]]) -> dict:
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": name, "item": url}
            for i, (name, url) in enumerate(items)
        ],
    }


def faq_jsonld(faqs: list[tuple[str, str]]) -> dict:
    def strip(text: str) -> str:
        return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()

    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": strip(q),
                "acceptedAnswer": {"@type": "Answer", "text": strip(a)},
            }
            for q, a in faqs
        ],
    }


def faq_section(faqs: list[tuple[str, str]], heading: str = "Frequently asked questions") -> str:
    items = "".join(
        f"""
            <details>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>"""
        for q, a in faqs
    )
    return f"""<article class="guide-card faq" id="faq">
            <h2>{esc(heading)}</h2>{items}
          </article>"""


def article_jsonld(headline: str, description: str, url: str, kind: str = "Article", date: str | None = None) -> dict:
    data = {
        "@context": "https://schema.org",
        "@type": kind,
        "headline": headline,
        "description": description,
        "url": url,
        "image": OG_IMAGE,
        "mainEntityOfPage": url,
        "author": {"@type": "Organization", "name": "Own Chickens"},
        "publisher": {"@type": "Organization", "name": "Own Chickens", "url": f"{SITE}/"},
    }
    if date:
        data["datePublished"] = date
        data["dateModified"] = date
    return data


def page(
    *,
    path: str,
    title: str,
    description: str,
    main: str,
    jsonlds: list[dict] | None = None,
    og_type: str = "article",
    og_title: str | None = None,
    extra_head: str = "",
    extra_scripts: str = "",
    body_class: str = "",
) -> str:
    """Render a full page. `path` is relative to the site root, e.g. "laws/madison-wi.html"."""
    depth = path.count("/")
    prefix = "../" * depth
    if path.endswith("index.html"):
        url_path = path[: -len("index.html")]
    else:
        url_path = path
    url = f"{SITE}/{url_path}"
    og_title = og_title or title
    ld = "\n    ".join(jsonld(obj) for obj in (jsonlds or []))
    body_attr = f' class="{esc(body_class)}"' if body_class else ""
    current = path[: -len("index.html")] if path.endswith("index.html") else path
    return f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
{security_meta_block()}
    <meta name="description" content="{esc(description)}" />
    <title>{esc(title)}</title>
    <link rel="canonical" href="{url}" />
    <meta property="og:site_name" content="Own Chickens" />
    <meta property="og:title" content="{esc(og_title)}" />
    <meta property="og:description" content="{esc(description)}" />
    <meta property="og:type" content="{og_type}" />
    <meta property="og:url" content="{url}" />
    <meta property="og:image" content="{OG_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="600" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{esc(og_title)}" />
    <meta name="twitter:description" content="{esc(description)}" />
    <meta name="twitter:image" content="{OG_IMAGE}" />
    <link rel="icon" href="{prefix}favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="{prefix}apple-touch-icon.png" />
    <link rel="manifest" href="{prefix}manifest.json" />
    <meta name="apple-mobile-web-app-title" content="Own Chickens" />
    <link rel="stylesheet" href="{prefix}styles.css" />
    <script src="{prefix}url-privacy.js"></script>
    <script data-goatcounter="https://ownchickens.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>{extra_head}
    {ld}
  </head>
  <body{body_attr}>
    <a class="skip-link" href="#main">Skip to main content</a>
    {header(current, prefix)}

    <main id="main">
{main}
    </main>

    {footer(current, prefix)}
    <script src="{prefix}site-config.js"></script>
    <script src="{prefix}script.js"></script>{extra_scripts}
  </body>
</html>
"""
