"""Site sanity checks: HTML structure, internal links and anchors, images,
JSON files, JSON-LD blocks, per-page meta, referrer and CSP meta tags,
sidebar order for All guides and Free tools, and sitemap coverage.

Run:  python3 tools/check_site.py      (exit code 1 on any error)
"""

from __future__ import annotations

import json
import os
import re
import sys
from html.parser import HTMLParser
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import layout  # noqa: E402
from sync_layout import current_key, html_files  # noqa: E402

ROOT = layout.ROOT_DIR
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
errors: list[str] = []
warnings: list[str] = []


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, int]] = []
        self.ids: set[str] = set()
        self.links: list[tuple[str, str, int]] = []
        self.meta: dict[str, str] = {}
        self.canonical = None
        self.title = ""
        self._in_title = False
        self._ld = None
        self.jsonld: list[str] = []
        self.imgs_missing_alt: list[int] = []
        self.structure_errors: list[str] = []
        self.has_skip = False
        self.has_main = False
        self.csp_values: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        line = self.getpos()[0]
        if tag not in VOID:
            self.stack.append((tag, line))
        if "id" in a:
            if a["id"] in self.ids:
                self.structure_errors.append(f"duplicate id '{a['id']}' line {line}")
            self.ids.add(a["id"])
        if tag == "a" and "href" in a:
            self.links.append(("href", a["href"], line))
            if "skip-link" in (a.get("class") or ""):
                self.has_skip = True
        if tag in ("img", "script", "source") and a.get("src"):
            self.links.append(("src", a["src"], line))
        if tag == "link" and a.get("href") and a.get("rel") in ("stylesheet", "icon", "preload", "apple-touch-icon", "manifest"):
            self.links.append(("href", a["href"], line))
        if tag == "form" and a.get("action"):
            self.links.append(("href", a["action"], line))
        if tag == "img" and "alt" not in a:
            self.imgs_missing_alt.append(line)
        if tag == "meta":
            key = a.get("name") or a.get("property")
            if key:
                self.meta[key] = a.get("content", "")
            if (a.get("http-equiv") or "").lower() == "content-security-policy":
                self.csp_values.append(a.get("content", ""))
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        if tag == "title":
            self._in_title = True
        if tag == "main" and a.get("id") == "main":
            self.has_main = True
        if tag == "script" and a.get("type") == "application/ld+json":
            self._ld = []

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_endtag(self, tag):
        line = self.getpos()[0]
        if tag in VOID:
            return
        if tag == "title":
            self._in_title = False
        if tag == "script" and self._ld is not None:
            self.jsonld.append("".join(self._ld))
            self._ld = None
        if not self.stack:
            self.structure_errors.append(f"stray </{tag}> line {line}")
            return
        if self.stack[-1][0] == tag:
            self.stack.pop()
            return
        # implicit closes for p/li/etc are not used in this codebase; flag mismatch
        names = [t for t, _ in self.stack]
        if tag in names:
            while self.stack and self.stack[-1][0] != tag:
                t, l = self.stack.pop()
                self.structure_errors.append(f"unclosed <{t}> from line {l} (closed by </{tag}> line {line})")
            self.stack.pop()
        else:
            self.structure_errors.append(f"stray </{tag}> line {line}")

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._ld is not None:
            self._ld.append(data)


def resolve(page_rel: str, ref: str) -> str | None:
    parsed = urlparse(ref)
    if parsed.scheme or ref.startswith("//") or ref.startswith("mailto:") or ref.startswith("tel:"):
        return None
    path = parsed.path
    if not path:
        return page_rel
    if path.startswith("/"):
        target = path.lstrip("/")
    else:
        target = os.path.normpath(os.path.join(os.path.dirname(page_rel), path)).replace(os.sep, "/")
    if target in ("", "."):
        target = "index.html"
    if target.endswith("/") or os.path.isdir(os.path.join(ROOT, target)):
        target = target.rstrip("/") + "/index.html"
    return target


def expected_canonical(rel: str) -> str:
    if rel == "index.html":
        return f"{layout.SITE}/"
    if rel.endswith("/index.html"):
        return f"{layout.SITE}/{rel[: -len('index.html')]}"
    return f"{layout.SITE}/{rel}"


def _expected_links(items: list[tuple[str, str]]) -> list[tuple[str, str]]:
    return [(layout.normalize_site_href("index.html", href), label) for href, label in items]


def _check_current(rel: str, name: str, links: list[tuple[str, str, bool]], current: str) -> None:
    for href, label, is_current in links:
        if is_current and href != current:
            errors.append(f"{rel}: {name} sidebar marks {label} as the current page")
        elif href == current and not is_current:
            errors.append(f"{rel}: {name} sidebar does not mark {label} as the current page")


def check_all_guides_sidebars(pages: list[str]) -> None:
    """Every All Guides sidebar matches GUIDE_NAV, with Free tools on the right.

    All Guides stays in the left column. Free tools is the column after the
    article. Both bars mark the current page when it is one of their links.
    guides.html has no All Guides sidebar, so its Free tools panel is not
    part of this check.
    """
    guides_required = ", ".join(label for _href, label in layout.GUIDE_NAV)
    tools_required = ", ".join(label for _href, label in layout.FREE_TOOLS_NAV)
    guides_expected = _expected_links(layout.GUIDE_NAV)
    tools_expected = _expected_links(layout.FREE_TOOLS_NAV)
    heading = f'<h2 class="guide-nav-heading">{layout.FREE_TOOLS_LABEL}</h2>'
    for rel in pages:
        with open(os.path.join(ROOT, rel), encoding="utf-8") as fh:
            text = fh.read()
        current = current_key(rel)
        guides_matches = []
        for match in layout.GUIDE_NAV_BLOCK.finditer(text):
            links = layout.all_guides_sidebar_links(match.group(3), rel)
            if links is None:
                continue
            guides_matches.append(match)
            actual = [(href, label) for href, label, _current in links]
            if actual != guides_expected:
                got = ", ".join(label for _href, label in actual)
                errors.append(
                    f"{rel}: All Guides sidebar order is {got}; required order is {guides_required}"
                )
            _check_current(rel, "All Guides", links, current)
            if not re.search(r'<div class="guide-side">\s*$', text[: match.start()]):
                errors.append(f"{rel}: All Guides sidebar is not in the left column")
        tools_matches = list(layout.FREE_TOOLS_NAV_BLOCK.finditer(text))
        if len(guides_matches) > 1:
            errors.append(f"{rel}: more than one All Guides sidebar")
        if len(tools_matches) > 1:
            errors.append(f"{rel}: more than one Free tools sidebar")
        if guides_matches and not tools_matches:
            errors.append(f"{rel}: Free tools bar is missing from the right column")
        elif tools_matches and not guides_matches:
            errors.append(f"{rel}: Free tools sidebar appears without the All Guides sidebar")
        elif guides_matches and tools_matches:
            guides_end = guides_matches[0].end()
            tools_match = tools_matches[0]
            if not re.search(
                r'<div class="guide-side guide-tools-side">\s*$',
                text[: tools_match.start()],
            ):
                errors.append(f"{rel}: Free tools bar is not in the right column")
            content_at = text.find('<div class="guide-content"', guides_end)
            between = text[guides_end:content_at] if content_at != -1 else ""
            if content_at == -1 or not (guides_end < content_at < tools_match.start()) or "</div>" not in between:
                errors.append(f"{rel}: Free tools bar is not to the right of the article")
            attrs, inner = tools_match.group(2), tools_match.group(3)
            label_m = re.search(r'\baria-label="([^"]*)"', attrs)
            aria = label_m.group(1) if label_m else ""
            if aria != layout.FREE_TOOLS_LABEL:
                errors.append(f"{rel}: Free tools sidebar aria-label is {aria!r}")
            if heading not in inner:
                errors.append(f"{rel}: Free tools sidebar is missing its heading")
            links = layout.sidebar_links(inner, rel)
            actual = [(href, label) for href, label, _current in links]
            if actual != tools_expected:
                got = ", ".join(label for _href, label in actual)
                errors.append(
                    f"{rel}: Free tools sidebar order is {got}; required order is {tools_required}"
                )
            _check_current(rel, "Free tools", links, current)


def main() -> int:
    pages = sorted(html_files())
    parsed: dict[str, PageParser] = {}
    page_text: dict[str, str] = {}
    for rel in pages:
        p = PageParser()
        with open(os.path.join(ROOT, rel), encoding="utf-8") as fh:
            text = fh.read()
        page_text[rel] = text
        p.feed(text)
        p.close()
        parsed[rel] = p

    for rel, p in parsed.items():
        where = rel
        for e in p.structure_errors:
            errors.append(f"{where}: {e}")
        for t, l in p.stack:
            errors.append(f"{where}: unclosed <{t}> from line {l}")
        if not p.title.strip():
            errors.append(f"{where}: missing <title>")
        if not p.meta.get("description"):
            errors.append(f"{where}: missing meta description")
        if not p.has_skip:
            errors.append(f"{where}: missing skip link")
        if not p.has_main:
            errors.append(f"{where}: missing <main id=\"main\">")
        head, sep, _rest = page_text[rel].partition("</head>")
        if not sep:
            errors.append(f"{where}: missing </head>")
        else:
            if 'name="referrer"' not in head:
                errors.append(f"{where}: referrer meta is missing from <head>")
            if 'http-equiv="Content-Security-Policy"' not in head:
                errors.append(f"{where}: Content-Security-Policy meta is missing from <head>")
            if 'rel="apple-touch-icon"' not in head:
                errors.append(f"{where}: apple-touch-icon link is missing from <head>")
            if 'rel="manifest"' not in head:
                errors.append(f"{where}: manifest link is missing from <head>")
            if 'name="apple-mobile-web-app-title"' not in head:
                errors.append(f"{where}: apple-mobile-web-app-title meta is missing from <head>")
            if "url-privacy.js" not in head:
                errors.append(f"{where}: url-privacy.js is missing from <head>")
        if p.meta.get("referrer") != layout.REFERRER_POLICY:
            errors.append(
                f"{where}: referrer meta is {p.meta.get('referrer')!r}, expected {layout.REFERRER_POLICY!r}"
            )
        expected_csp = layout.content_security_policy(
            allow_inline_script=layout.has_inline_script(page_text[rel])
        )
        if p.csp_values != [expected_csp]:
            errors.append(f"{where}: Content-Security-Policy meta is {p.csp_values!r}, expected {[expected_csp]!r}")
        for forbidden in ("frame-ancestors", "report-uri", "sandbox"):
            if any(forbidden in value for value in p.csp_values):
                errors.append(f"{where}: CSP meta must not use {forbidden}")
        for line in p.imgs_missing_alt:
            errors.append(f"{where}: <img> without alt on line {line}")
        noindex = p.meta.get("robots") == "noindex"
        if not noindex:
            for key in ("og:title", "og:description", "og:url", "og:image", "twitter:card", "twitter:title"):
                if not p.meta.get(key):
                    errors.append(f"{where}: missing {key}")
            if p.canonical != expected_canonical(rel):
                errors.append(f"{where}: canonical {p.canonical} != {expected_canonical(rel)}")
            if p.meta.get("og:url") != p.canonical:
                errors.append(f"{where}: og:url does not match canonical")
        for block in p.jsonld:
            try:
                data = json.loads(block)
            except json.JSONDecodeError as exc:
                errors.append(f"{where}: JSON-LD does not parse ({exc})")
                continue
            if data.get("@context") != "https://schema.org" or "@type" not in data:
                errors.append(f"{where}: JSON-LD missing @context/@type")
            if data.get("@type") == "FAQPage":
                ents = data.get("mainEntity") or []
                if not ents or any(not e.get("name") or not e.get("acceptedAnswer", {}).get("text") for e in ents):
                    errors.append(f"{where}: FAQPage has empty questions or answers")
            if data.get("@type") == "BreadcrumbList":
                for item in data.get("itemListElement", []):
                    url = item.get("item", "")
                    if url.startswith(layout.SITE):
                        target = resolve("index.html", url[len(layout.SITE):] or "/")
                        if target and not os.path.exists(os.path.join(ROOT, target)):
                            errors.append(f"{where}: breadcrumb points at missing {url}")
        for kind, ref, line in p.links:
            target = resolve(rel, ref)
            if target is None:
                continue
            if not os.path.exists(os.path.join(ROOT, target)):
                errors.append(f"{where}:{line}: broken {kind} -> {ref}")
                continue
            frag = urlparse(ref).fragment
            if frag and target in parsed and frag not in parsed[target].ids:
                errors.append(f"{where}:{line}: missing anchor #{frag} in {target}")

    for dirpath, _dirs, files in os.walk(os.path.join(ROOT, "data")):
        for name in files:
            if name.endswith(".json"):
                full = os.path.join(dirpath, name)
                try:
                    with open(full, encoding="utf-8") as fh:
                        json.load(fh)
                except json.JSONDecodeError as exc:
                    errors.append(f"{os.path.relpath(full, ROOT)}: invalid JSON ({exc})")

    laws_path = os.path.join(ROOT, "data", "local-laws.json")
    if os.path.exists(laws_path):
        with open(laws_path, encoding="utf-8") as fh:
            laws = json.load(fh)
        required = ["id", "city", "state", "sourceLastChecked", "summary", "chickenLimit", "roosterRule", "permitRequired", "prerequisites", "rules", "links"]
        for rec in laws:
            for key in required:
                if not rec.get(key):
                    errors.append(f"local-laws.json: {rec.get('id')} missing {key}")
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", rec.get("sourceLastChecked", "")):
                errors.append(f"local-laws.json: {rec.get('id')} bad sourceLastChecked")
            if not (rec.get("zipCodes") or rec.get("zipPrefixes")):
                errors.append(f"local-laws.json: {rec.get('id')} needs zipCodes or zipPrefixes")
            if rec.get("page") and not os.path.exists(os.path.join(ROOT, rec["page"])):
                errors.append(f"local-laws.json: {rec.get('id')} page {rec['page']} missing")

    for asset in ("apple-touch-icon.png", "manifest.json", "url-privacy.js", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-512-maskable.png"):
        if not os.path.exists(os.path.join(ROOT, asset)):
            errors.append(f"missing {asset}")

    sitemap = os.path.join(ROOT, "sitemap.xml")
    with open(sitemap, encoding="utf-8") as fh:
        locs = re.findall(r"<loc>(.*?)</loc>", fh.read())
    for loc in locs:
        target = resolve("index.html", loc[len(layout.SITE):] or "/")
        if not target or not os.path.exists(os.path.join(ROOT, target)):
            errors.append(f"sitemap.xml: {loc} does not exist")
    for rel, p in parsed.items():
        if p.meta.get("robots") != "noindex" and expected_canonical(rel) not in locs:
            errors.append(f"sitemap.xml: missing {expected_canonical(rel)}")
    # seasonal-jobs.html is noindex until launch and is still listed.
    seasonal_jobs = f"{layout.SITE}/seasonal-jobs.html"
    if seasonal_jobs not in locs:
        errors.append(f"sitemap.xml: missing {seasonal_jobs} (listed while noindex, until launch)")
    for rel, text in page_text.items():
        if rel == "seasonal-jobs.html":
            continue
        if re.search(r"""href=(["'])[^"']*seasonal-jobs\.html""", text):
            errors.append(f"{rel}: links to seasonal-jobs.html; keep that page unlisted until launch")

    check_all_guides_sidebars(pages)

    for w in warnings:
        print("WARN ", w)
    for e in errors:
        print("ERROR", e)
    print(f"Checked {len(pages)} pages: {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
