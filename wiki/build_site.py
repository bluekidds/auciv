"""Bundle wiki/*.md into web/wiki/pages.json for the in-game wiki reader (web/wiki/index.html).

Standard library only, like the rest of the project. Run after every wiki edit:

    python3 wiki/build_site.py          # writes web/wiki/pages.json
    python3 wiki/build_site.py --check  # exit 1 if pages.json is stale or a link is broken
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

WIKI = Path(__file__).resolve().parent
OUT = WIKI.parent / "web" / "wiki" / "pages.json"
SKIP = {"CLAUDE.md", "AGENTS.md", "README.md"}  # agent-facing files; the schema is shown via index
SECTIONS = [  # (folder or file, section key) in sidebar order
    ("how-to-play.md", "start"), ("overview.md", "start"), ("open-questions.md", "start"), ("index.md", "start"),
    ("decisions", "decisions"), ("architecture", "architecture"), ("concepts", "concepts"),
    ("sources", "sources"), ("log.md", "history"), ("raw", "raw"),
]
LINK = re.compile(r"\]\(([^)\s#]+\.md)(#[^)]*)?\)")


def parse(text: str) -> tuple[dict, str]:
    meta: dict = {}
    if text.startswith("---\n"):
        end = text.find("\n---", 4)
        if end > 0:
            for line in text[4:end].splitlines():
                if ":" in line:
                    k, v = line.split(":", 1)
                    v = v.strip()
                    meta[k.strip()] = [s.strip() for s in v[1:-1].split(",") if s.strip()] if v.startswith("[") else v
            text = text[end + 4:].lstrip("\n")
    if "title" not in meta:
        m = re.search(r"^# (.+)$", text, re.M)
        meta["title"] = m.group(1).strip() if m else ""
    return meta, text


def section(rel: str) -> str:
    for key, sec in SECTIONS:
        if rel == key or rel.startswith(key + "/"):
            return sec
    return "other"


def build() -> tuple[dict, list[str]]:
    pages, errors = [], []
    order = {k: i for i, (k, _) in enumerate(SECTIONS)}
    files = sorted(p for p in WIKI.rglob("*.md") if p.name not in SKIP or p.parent != WIKI)
    for p in files:
        rel = p.relative_to(WIKI).as_posix()
        meta, body = parse(p.read_text(encoding="utf-8"))
        for m in LINK.finditer(body):
            target = m.group(1)
            if target.startswith("http"):
                continue
            resolved = (p.parent / target).resolve()
            if resolved.is_relative_to(WIKI) and not resolved.exists():
                errors.append(f"{rel}: broken link {target}")
        pages.append({"id": rel, "section": section(rel), "title": meta.get("title") or rel,
                      "type": meta.get("type", ""), "status": meta.get("status", ""),
                      "updated": meta.get("updated", ""), "sources": meta.get("sources", []), "body": body})
    pages.sort(key=lambda d: (order.get(d["id"].split("/")[0], 99), d["id"]))
    return {"version": 1, "pages": pages}, errors


def main() -> int:
    data, errors = build()
    text = json.dumps(data, ensure_ascii=False, indent=0) + "\n"
    for e in errors:
        print("FAIL", e)
    if "--check" in sys.argv:
        stale = not OUT.exists() or OUT.read_text(encoding="utf-8") != text
        if stale:
            print("FAIL web/wiki/pages.json is stale: run python3 wiki/build_site.py")
        return 1 if (stale or errors) else 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT.relative_to(WIKI.parent)}: {len(data['pages'])} pages")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
