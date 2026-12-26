"""Build the Coop Lab lesson pages and the lesson cards on coop-lab/index.html.

Run after changing tools/coop_lab_lessons.py:
    python3 tools/build_coop_lab.py
    python3 tools/sync_layout.py
    python3 tools/build_sitemap.py
    python3 tools/check_site.py

Each lesson page shares one layout: the 3D stage, a panel with three tabs
(Overview, a parts tab and Numbers), and a controls area that the lesson's
script fills in. "Lock up for the night" is hand-written and is left alone.
"""

from __future__ import annotations

import html
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coop_lab_lessons import CHAPTERS, LESSONS  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAB = os.path.join(ROOT, "coop-lab")
SITE = "https://ownchickens.com"
OG_IMAGE = f"{SITE}/assets/backyard-coop-hero-1200.jpg"
CSP = (
    "default-src 'self'; script-src 'self' https://gc.zgo.at; style-src 'self'; "
    "style-src-attr 'unsafe-inline'; img-src 'self' https://ownchickens.goatcounter.com; "
    "font-src 'self'; connect-src 'self' https://api.zippopotam.us https://geo.fcc.gov "
    "https://ownchickens.goatcounter.com; frame-src 'none'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'"
)


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def lesson_number(lesson: dict) -> int:
    same = [l for l in LESSONS if l["chapter"] == lesson["chapter"]]
    return same.index(lesson) + 1


def chapter_name(n: int) -> str:
    return dict(CHAPTERS)[n]


def page_title(lesson: dict) -> str:
    words = lesson["title"].split()
    small = {"a", "an", "and", "the", "to", "of", "in", "for", "on", "at", "by", "with", "without"}
    titled = [w if (i and w.lower() in small) else w[:1].upper() + w[1:] for i, w in enumerate(words)]
    return f"{' '.join(titled)} | Coop Lab | Own Chickens"


def next_lesson(lesson: dict) -> dict | None:
    i = LESSONS.index(lesson)
    return LESSONS[i + 1] if i + 1 < len(LESSONS) else None


def render(lesson: dict) -> str:
    slug = lesson["slug"]
    url = f"{SITE}/coop-lab/{slug}.html"
    title = page_title(lesson)
    desc = lesson["description"]
    n = lesson_number(lesson)
    ch = lesson["chapter"]
    numbers = "\n".join(
        f"                <div><dt>{dt}</dt><dd>{dd}</dd></div>" for dt, dd in lesson["numbers"]
    )
    numbers_note = (
        f'\n              <p class="lab-small">{lesson["numbers_note"]}</p>' if lesson.get("numbers_note") else ""
    )
    notes = "\n".join(f"          <p>{p}</p>" for p in lesson["notes"])
    nxt = next_lesson(lesson)
    next_link = (
        f'\n          <a class="button primary" href="{nxt["slug"]}.html">Next lesson: {esc(nxt["title"])}</a>' if nxt else ""
    )
    pd_title, pd_text = lesson["parts_default"]
    hud_right = lesson.get("hud_right", "")
    hud_right_attr = "" if hud_right else " hidden"
    return f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta http-equiv="Content-Security-Policy" content="{CSP}" />
    <meta name="description" content="{esc(desc)}" />
    <title>{esc(title)}</title>
    <link rel="canonical" href="{url}" />
    <meta property="og:site_name" content="Own Chickens" />
    <meta property="og:title" content="{esc(title)}" />
    <meta property="og:description" content="{esc(desc)}" />
    <meta property="og:type" content="article" />
    <meta property="og:url" content="{url}" />
    <meta property="og:image" content="{OG_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="600" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{esc(title)}" />
    <meta name="twitter:description" content="{esc(desc)}" />
    <meta name="twitter:image" content="{OG_IMAGE}" />
    <link rel="icon" href="../favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="../apple-touch-icon.png" />
    <link rel="manifest" href="../manifest.json" />
    <meta name="apple-mobile-web-app-title" content="Own Chickens" />
    <link rel="stylesheet" href="../styles.css" />
    <link rel="stylesheet" href="lab.css" />
    <script src="../url-privacy.js"></script>
  </head>
  <body class="lab-body">
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-header" aria-label="Primary"></header>

    <main id="main" class="lab-main">
      <section class="lab-intro" aria-labelledby="lessonTitle">
        <p class="lab-crumbs"><a href="index.html">Coop Lab</a> <span aria-hidden="true">/</span> Chapter {ch}: {esc(chapter_name(ch))} <span aria-hidden="true">/</span> Lesson {n}</p>
        <h1 id="lessonTitle">{esc(lesson["title"])}</h1>
        <p class="lab-lede">{lesson["lede"]}</p>
      </section>

      <section class="lab-app" id="lab" aria-label="Interactive lesson">
        <div class="lab-stage" id="labStage">
          <canvas id="labCanvas" aria-label="3D view for this lesson. Use the panel to change the setup and play it out." role="img"></canvas>
          <div class="lab-hud" aria-hidden="true">
            <span class="lab-clock" id="labClock">{esc(lesson.get("hud_left", ""))}</span>
            <span class="lab-hens" id="labHens"{hud_right_attr}>{esc(hud_right)}</span>
          </div>
          <div class="lab-toast" id="labToast" role="status" aria-live="polite"></div>
          <div class="lab-stage-tools">
            <button class="lab-chip" type="button" id="cutawayBtn" aria-pressed="false" hidden>Cutaway</button>
            <button class="lab-chip" type="button" id="viewBtn">Reset view</button>
          </div>
          <p class="lab-help" id="labHelp">{esc(lesson["help"])}</p>
          <div class="lab-fallback" id="labFallback" hidden>
            <p><strong>Your browser couldn't start the 3D view.</strong> Turning on hardware acceleration or trying another browser usually fixes it. The panel still works, and the lesson plays out in words below the controls.</p>
          </div>
        </div>

        <aside class="lab-panel" aria-label="Lesson panel">
          <div class="lab-tabs" role="tablist" aria-label="Lesson sections">
            <button role="tab" id="tab-overview" aria-controls="panel-overview" aria-selected="true">Overview</button>
            <button role="tab" id="tab-parts" aria-controls="panel-parts" aria-selected="false" tabindex="-1">{esc(lesson["parts_label"])}</button>
            <button role="tab" id="tab-numbers" aria-controls="panel-numbers" aria-selected="false" tabindex="-1">Numbers</button>
          </div>

          <div class="lab-tabpanels">
            <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" tabindex="0">
              <div class="lab-progress">
                <span>Challenges</span>
                <strong id="stepCount">0/0</strong>
              </div>
              <p class="lab-small">{lesson["overview_intro"]}</p>
              <ol class="lab-steps" id="stepList"></ol>
            </div>

            <div role="tabpanel" id="panel-parts" aria-labelledby="tab-parts" tabindex="0" hidden>
              <p class="lab-small">{lesson["parts_intro"]}</p>
              <div class="lab-part-detail" id="partDetail">
                <h3>{esc(pd_title)}</h3>
                <p>{esc(pd_text)}</p>
              </div>
              <ul class="lab-parts" id="partList"></ul>
            </div>

            <div role="tabpanel" id="panel-numbers" aria-labelledby="tab-numbers" tabindex="0" hidden>
              <dl class="lab-numbers">
{numbers}
              </dl>{numbers_note}
            </div>
          </div>

          <div class="lab-controls">
            <h2 class="lab-controls-title">{esc(lesson["controls_title"])}</h2>
            <dl class="lab-readout" id="labReadout" hidden></dl>
            <ul class="lab-defenses lab-ctl-list" id="controlList"></ul>
            <div class="lab-play-row" id="actionRow"></div>
            <ol class="lab-log" id="labLog" aria-label="What happened" aria-live="polite"></ol>
          </div>
        </aside>
      </section>

      <section class="section lab-notes" aria-labelledby="notesTitle">
        <div class="section-heading">
          <p class="eyebrow">{esc(lesson["notes_eyebrow"])}</p>
          <h2 id="notesTitle">{esc(lesson["notes_title"])}</h2>
        </div>
        <div class="lab-notes-grid">
{notes}
        </div>
        <p class="lab-next">{next_link}
          <a class="button secondary-dark" href="index.html">All Coop Lab lessons</a>
        </p>
      </section>
    </main>

    <footer class="site-footer site-footer-slim"></footer>
    <script src="../site-config.js"></script>
    <script src="../script.js"></script>
    <script type="module" src="{lesson["js"]}"></script>
  </body>
</html>
"""


def write_pages() -> list[str]:
    written = []
    for lesson in LESSONS:
        if lesson.get("existing"):
            continue
        path = os.path.join(LAB, f"{lesson['slug']}.html")
        old = ""
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                old = f.read()
        new = render(lesson)
        # keep the header and footer that sync_layout.py wrote last time
        for tag in ("header", "footer"):
            m_old = re.search(rf"<{tag} class=\"site-{tag}[^\"]*\"[^>]*>.*?</{tag}>", old, re.S)
            if m_old:
                new = re.sub(rf"<{tag} class=\"site-{tag}[^\"]*\"[^>]*>.*?</{tag}>", lambda _m: m_old.group(0), new, count=1, flags=re.S)
        if new != old:
            with open(path, "w", encoding="utf-8") as f:
                f.write(new)
            written.append(path)
    return written


def update_index() -> bool:
    path = os.path.join(LAB, "index.html")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    for ch, _name in CHAPTERS:
        items = []
        for lesson in [l for l in LESSONS if l["chapter"] == ch]:
            items.append(
                f'            <li class="lab-lesson is-live"><span class="lab-lesson-tag">Try it</span>'
                f'<h3><a href="{lesson["slug"]}.html">{esc(lesson["title"])}</a></h3><p>{esc(lesson["blurb"])}</p></li>'
            )
        block = "\n".join(items)
        pattern = re.compile(rf'(<section class="lab-chapter" aria-labelledby="ch{ch}">.*?<ul class="lab-lessons">\n)(.*?)(\n\s*</ul>)', re.S)
        text, count = pattern.subn(lambda m: m.group(1) + block + m.group(3), text, count=1)
        if not count:
            raise SystemExit(f"Chapter {ch} list not found in coop-lab/index.html")
    with open(path, encoding="utf-8") as f:
        old = f.read()
    if text != old:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return True
    return False


def main() -> None:
    missing = [l["js"] for l in LESSONS if not l.get("existing") and not os.path.exists(os.path.join(LAB, l["js"]))]
    if missing:
        print("Warning: lesson scripts not written yet:", ", ".join(missing))
    written = write_pages()
    changed = update_index()
    print(f"Wrote {len(written)} lesson page(s); index {'updated' if changed else 'unchanged'}.")


if __name__ == "__main__":
    main()
