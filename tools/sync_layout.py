"""Rewrite the shared header, footer, and guide sidebars from tools/layout.py.

Run after adding a page or changing navigation:  python3 tools/sync_layout.py
It also makes sure site-config.js loads before script.js, that every page
has the referrer and Content-Security-Policy meta tags, and that every page
has the GoatCounter tag. 404.html is special: GitHub Pages serves that file
at the missing URL, so its tag counts the hit as /404 with the requested
path in the title. Re-running this script keeps that config in place.

The All Guides sidebar is any nav.guide-nav that links to "All guides".
On-this-page, buying-guide, blog, and short related-link navs are left alone.
GUIDE_NAV in tools/layout.py is the required order. FREE_TOOLS_NAV is the
right-hand column beside the article. guides.html has no All Guides
sidebar, so this script does not touch its Free tools panel. Change either
list and run this script so every page that has the sidebar updates together.
"""

from __future__ import annotations

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import layout  # noqa: E402

HEADER_RE = re.compile(r'<header class="site-header".*?</header>', re.S)
# Match site-footer and site-footer site-footer-slim (the live markup).
FOOTER_RE = re.compile(r'<footer class="site-footer(?:\s[^"]*)?">.*?</footer>', re.S)
GOATCOUNTER_TAG = (
    '<script data-goatcounter="https://ownchickens.goatcounter.com/count" '
    'async src="https://gc.zgo.at/count.js"></script>'
)
# GitHub Pages serves 404.html at the URL that was requested and this page has
# no canonical link, so count.js would otherwise record location.pathname with
# the title "Page Not Found | Own Chickens". GoatCounter keeps that title on
# the path until the same replacement title has been seen more than 10 times
# (Path.updateTitle). Send every 404 as path /404 instead, and put the
# requested path in the title. window.goatcounter has to run before count.js;
# data-goatcounter-settings is static JSON and cannot include location.
# https://www.goatcounter.com/help/path  https://www.goatcounter.com/help/js
GOATCOUNTER_404_BLOCK = """\
    <script>
      window.goatcounter = {
        path: "/404",
        title: function () {
          var requested = location.pathname + location.search;
          var title = "Page not found: " + requested;
          return title.length > 1024 ? title.slice(0, 1024) : title;
        }
      };
    </script>
    <script data-goatcounter="https://ownchickens.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>"""
GOATCOUNTER_SCRIPT_RE = re.compile(
    r"[ \t]*<script\b[^>]*\bdata-goatcounter\b[^>]*>\s*</script>[ \t]*\n?"
)
GOATCOUNTER_CONFIG_RE = re.compile(
    r"[ \t]*<script>\s*window\.goatcounter\s*=[\s\S]*?</script>[ \t]*\n?"
)
SKIP_DIRS = {".git", "tools", "assets", "data", "node_modules", "worker"}
VIEWPORT_META = '<meta name="viewport" content="width=device-width, initial-scale=1" />'
REFERRER_META_RE = re.compile(
    r"^[ \t]*<meta\b[^>]*\bname=[\"']referrer[\"'][^>]*>[ \t]*\r?\n",
    re.M | re.I,
)
CSP_META_RE = re.compile(
    r"^[ \t]*<meta\b[^>]*\bhttp-equiv=[\"']Content-Security-Policy[\"'][^>]*>[ \t]*\r?\n",
    re.M | re.I,
)


def html_files():
    for dirpath, dirnames, filenames in os.walk(layout.ROOT_DIR):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if name.endswith(".html"):
                full = os.path.join(dirpath, name)
                yield os.path.relpath(full, layout.ROOT_DIR).replace(os.sep, "/")


def current_key(rel: str) -> str:
    return rel[: -len("index.html")] if rel.endswith("index.html") else rel


def _nav_label(attrs: str) -> str:
    label_m = re.search(r'\baria-label="([^"]*)"', attrs)
    return label_m.group(1) if label_m else "Guide pages"


def _insert_after_guide_content(text: str, indent: str, tools_html: str) -> str:
    """Place the Free tools column after the article, as the right-hand cell."""
    marker = re.search(r'<div class="guide-content"[^>]*>', text)
    if marker is None:
        return text
    depth = 1
    pos = marker.end()
    for token in re.finditer(r"<div\b[^>]*>|</div>", text[pos:]):
        if token.group(0).startswith("</"):
            depth -= 1
            if depth == 0:
                end = pos + token.end()
                return text[:end] + f"\n{indent}{tools_html}" + text[end:]
        else:
            depth += 1
    return text


def replace_all_guides_nav(text: str, rel: str, prefix: str) -> str:
    """Rewrite All Guides into the left column and Free tools into the right.

    Re-running replaces both columns, so the bars stay in sync with GUIDE_NAV
    and FREE_TOOLS_NAV. A page that still has Free tools inside the left
    column is rewritten into the two-column shape. Other guide-navs are left
    alone. The current page is marked in whichever bar contains it.
    """
    key = current_key(rel)
    found = False
    label = "Guide pages"

    def left_repl(match: re.Match) -> str:
        nonlocal found, label
        indent, nav = match.group(1), match.group(2)
        inner_m = re.search(r"<nav class=\"guide-nav\"[^>]*>(.*?)</nav>", nav, re.S)
        attrs_m = re.search(r"<nav class=\"guide-nav\"([^>]*)>", nav)
        if inner_m is None or layout.all_guides_sidebar_links(inner_m.group(1), rel) is None:
            return match.group(0)
        found = True
        if attrs_m:
            label = _nav_label(attrs_m.group(1))
        return f"{indent}{layout.guide_column(key, prefix, label)}"

    text = layout.GUIDE_SIDE_BLOCK.sub(left_repl, text)
    if not found:
        def nav_repl(match: re.Match) -> str:
            nonlocal found, label
            indent, attrs, inner = match.group(1), match.group(2), match.group(3)
            if layout.all_guides_sidebar_links(inner, rel) is None:
                return match.group(0)
            found = True
            label = _nav_label(attrs)
            return f"{indent}{layout.guide_column(key, prefix, label)}"

        text = layout.GUIDE_NAV_BLOCK.sub(nav_repl, text)
    if not found:
        return text

    tools = layout.guide_tools_column(key, prefix)

    def tools_repl(match: re.Match) -> str:
        return f"{match.group(1)}{tools}\n"

    text, count = layout.GUIDE_TOOLS_SIDE_BLOCK.subn(tools_repl, text)
    if count:
        return text
    indent_m = re.search(r'^([ \t]*)<div class="guide-side">', text, re.M)
    indent = indent_m.group(1) if indent_m else "        "
    return _insert_after_guide_content(text, indent, tools)


def ensure_security_meta(text: str) -> str:
    """Put the referrer and CSP meta tags immediately after the viewport tag.

    Re-running replaces an older policy so the tags stay equal to layout.py.
    Pages with an executable inline script (404.html) get script-src
    'unsafe-inline'. JSON-LD blocks do not count.
    """
    text = REFERRER_META_RE.sub("", text)
    text = CSP_META_RE.sub("", text)
    if VIEWPORT_META not in text:
        return text
    block = layout.security_meta_block(allow_inline_script=layout.has_inline_script(text))
    return text.replace(VIEWPORT_META, VIEWPORT_META + "\n" + block, 1)


def pwa_head(prefix: str) -> str:
    return (
        f'    <link rel="apple-touch-icon" href="{prefix}apple-touch-icon.png" />\n'
        f'    <link rel="manifest" href="{prefix}manifest.json" />\n'
        f'    <meta name="apple-mobile-web-app-title" content="Own Chickens" />'
    )


def ensure_pwa_meta(text: str, prefix: str) -> str:
    """Keep the home-screen icon, manifest, and short name on every page."""
    text = re.sub(r"[ \t]*<link\b[^>]*\brel=[\"']apple-touch-icon[\"'][^>]*>[ \t]*\n?", "", text, flags=re.I)
    text = re.sub(r"[ \t]*<link\b[^>]*\brel=[\"']manifest[\"'][^>]*>[ \t]*\n?", "", text, flags=re.I)
    text = re.sub(
        r"[ \t]*<meta\b[^>]*\bname=[\"']apple-mobile-web-app-title[\"'][^>]*>[ \t]*\n?",
        "",
        text,
        flags=re.I,
    )
    block = pwa_head(prefix)
    icon = re.search(r"[ \t]*<link\b[^>]*\brel=[\"']icon[\"'][^>]*>", text, re.I)
    if icon:
        return text[: icon.end()] + "\n" + block + text[icon.end() :]
    return text.replace("</head>", block + "\n  </head>", 1)


def ensure_url_privacy(text: str, prefix: str) -> str:
    """Load the ZIP-stripping script before GoatCounter reads the query string."""
    tag = f'<script src="{prefix}url-privacy.js"></script>'
    if tag in text:
        return text
    text = re.sub(r"[ \t]*<script\b[^>]*url-privacy\.js[^>]*>\s*</script>[ \t]*\n?", "", text)
    goat = re.search(r"[ \t]*<script\b[^>]*\bdata-goatcounter\b", text)
    if goat:
        return text[: goat.start()] + f"    {tag}\n" + text[goat.start() :]
    config = re.search(r"[ \t]*<script>\s*window\.goatcounter\s*=", text)
    if config:
        return text[: config.start()] + f"    {tag}\n" + text[config.start() :]
    return text.replace("</head>", f"    {tag}\n  </head>", 1)


def ensure_goatcounter(text: str, rel: str) -> str:
    """Add the GoatCounter tag, and keep 404.html counting under /404.

    Other pages are left alone once they have a tag, so a re-sync does not
    rewrite every head. 404.html is rewritten to the /404 config every time,
    including when it still has the plain tag.
    """
    if rel != "404.html":
        if "data-goatcounter" not in text:
            text = text.replace("</head>", f"    {GOATCOUNTER_TAG}\n  </head>", 1)
        return text
    text = GOATCOUNTER_CONFIG_RE.sub("", text)
    text = GOATCOUNTER_SCRIPT_RE.sub("", text)
    # Replace the whole indented </head> line. A plain replace would leave
    # the two-space indent of </head> stuck to the first line of the block.
    return re.sub(
        r"[ \t]*</head>",
        GOATCOUNTER_404_BLOCK + "\n  </head>",
        text,
        count=1,
    )


def sync(rel: str) -> bool:
    full = os.path.join(layout.ROOT_DIR, rel)
    with open(full, encoding="utf-8") as fh:
        text = fh.read()
    original = text
    prefix = "/" if rel == "404.html" else "../" * rel.count("/")
    key = current_key(rel)
    text = HEADER_RE.sub(lambda _m: layout.header(key, prefix), text, count=1)
    text = FOOTER_RE.sub(lambda _m: layout.footer(key, prefix), text, count=1)
    text = replace_all_guides_nav(text, rel, prefix)
    text = ensure_pwa_meta(text, prefix)
    text = ensure_url_privacy(text, prefix)
    text = ensure_goatcounter(text, rel)
    text = ensure_security_meta(text)
    config_tag = f'<script src="{prefix}site-config.js"></script>'
    script_tag = f'<script src="{prefix}script.js"></script>'
    if script_tag not in text:
        text = text.replace("  </body>", f"    {config_tag}\n    {script_tag}\n  </body>", 1)
    elif config_tag not in text:
        text = text.replace(script_tag, f"{config_tag}\n    {script_tag}", 1)
    if text != original:
        with open(full, "w", encoding="utf-8") as fh:
            fh.write(text)
        return True
    return False


if __name__ == "__main__":
    changed = [rel for rel in sorted(html_files()) if sync(rel)]
    print(f"Updated {len(changed)} page(s)")
    for rel in changed:
        print(" -", rel)
