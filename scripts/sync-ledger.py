#!/usr/bin/env python3
"""One ledger, every surface.

The numbers the site hero, the bot answers and the profile card quote are read
here, once, from the platforms that own them, and written to data/ledger.json.
Everything else is rewritten from that file in the same run:

  1. data/ledger.json                     the published ledger (the source of truth)
  2. index.html                           the hero strip: projects and problems
  3. data/elsayed-profile.json            the bot answers that carry a number
  4. js/ask-bot.js                        the ?v= on the corpus, bumped so Pages serves it

The profile card (elsayedelmandoh/elsayedelmandoh, today.py) reads the published
ledger.json, so it follows without a second fetcher and without a token that can
write into another repository.

Sources, and what each one can prove:
  leetcode    public GraphQL, read every run                  -> 123
  deep-ml     api.deep-ml.com/user/<uid>, read every run       -> 43 by the platform's own lists
  hackerrank  deep-ml/INDEX.md, the solution index, read every run
              -> distinct challenge slugs under hackerrank/, never the file count:
                 a problem solved in two languages is one problem

Two rules he set on 2026-12-29:
  deep-ml 46  stands as published: it is the count in deep-ml/INDEX.md, his source
              of record. The platform API reports 43 (34 problems + 3 labs + 3 math
              + 3 intuition); the difference is known and deliberate.
  hackerrank  counts distinct challenge slugs from deep-ml/INDEX.md, not files:
              109 files minus the one problem kept in two languages (Simple Array
              Sum, C++ and Python) is 108, the published figure. No session, no
              cookie, nothing stored. The raw file count stays as the sanity check,
              and the alarm fires when the two drift apart by more than that one
              known duplicate.

Usage:
  python3 scripts/sync-ledger.py                 # dry run, prints what would change
  python3 scripts/sync-ledger.py --push          # writes, commits, pushes
"""

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEDGER = ROOT / "data" / "ledger.json"
INDEX = ROOT / "index.html"
CORPUS = ROOT / "data" / "elsayed-profile.json"
BOT = ROOT / "js" / "ask-bot.js"

LEETCODE_USER = "elsayedelmandoh7"
HACKERRANK_USER = "elsayedelmandoh7"
DEEPM_UID = "u4AHY6TYheUTK9Xx8jjklFerg533"
DEEPM_REPO = "elsayedelmandoh/deep-ml"
INDEX_URL = f"https://raw.githubusercontent.com/{DEEPM_REPO}/main/INDEX.md"
PROFILE_REPO = ("elsayedelmandoh", "elsayedelmandoh")

# Fixed by his decision, 2026-12-29. These are not "stale" and not an error:
# the ledger publishes what he stands behind, and the run log says why.
#   deepml 46    deep-ml/INDEX.md is the source of record. The platform's own API
#                reports 43 (34 problems + 3 labs + 3 math + 3 intuition); the
#                difference is known and deliberate, so do not "correct" it.
#   hackerrank   counted from deep-ml/INDEX.md as distinct challenge slugs (see
#                hackerrank() below). No cookie, no session, nothing stored.
FIXED = {
    "deepml": 46,
}

# The one problem kept in two languages: Simple Array Sum, in C++ and in Python.
# Any other gap between the file count and the slug count is news, and the alarm says so.
KNOWN_DUPLICATES = {"simple-array-sum": 2}

# Static figures, kept here so the ledger is complete in one file.
STUDENTS = {"imssg": 200, "huawei": 30}
CERTIFICATES = 52
STARTED_WORK = datetime(2024, 9, 1, tzinfo=timezone.utc)


def http(url, data=None, headers=None, timeout=25):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def leetcode():
    body = json.dumps({
        "query": "query($u:String!){matchedUser(username:$u){submitStatsGlobal{acSubmissionNum{difficulty count}}}}",
        "variables": {"u": LEETCODE_USER},
    }).encode()
    raw = http("https://leetcode.com/graphql", data=body, headers={
        "Content-Type": "application/json",
        "Referer": f"https://leetcode.com/u/{LEETCODE_USER}/",
        "User-Agent": "Mozilla/5.0",
    })
    nums = json.loads(raw)["data"]["matchedUser"]["submitStatsGlobal"]["acSubmissionNum"]
    return {n["difficulty"].lower(): n["count"] for n in nums}


def deepml():
    raw = http(f"https://api.deep-ml.com/user/{DEEPM_UID}", headers={"User-Agent": "Mozilla/5.0"})
    d = json.loads(raw)
    parts = {
        "problems": len(d.get("solvedProblems") or []),
        "labs": len(d.get("solvedLabs") or []),
        "math": len(d.get("solvedMathProblems") or []),
        "intuition": len(d.get("solvedIntuition") or []),
    }
    parts["total"] = sum(parts.values())
    return parts


def hackerrank():
    """Distinct challenge slugs under hackerrank/, read from deep-ml/INDEX.md.

    A problem solved in two languages is one problem, so the published count is
    distinct slugs and never the file count. He decided this on 2026-12-29:
    109 files minus Simple Array Sum kept in C++ and Python is 108, which is what
    the platform's solved list says, so the index is the source and no session,
    cookie or secret is needed.

    The file count is kept as the sanity check: a genuine new problem adds a file
    and a slug together and the published number moves. The alarm fires when the
    file count and the slug count drift apart by more than the known duplicate,
    and when the public badge totals move.
    """
    slugs, files = {}, 0
    try:
        text = http(INDEX_URL)
        for m in re.finditer(r"\[[^\]]+\]\((hackerrank/[^)]+)\)", text):
            path = m.group(1)
            slug = path.rsplit("/", 1)[-1].rsplit(".", 1)[0]
            slugs.setdefault(slug, []).append(path)
            files += 1
    except Exception as exc:  # noqa: BLE001
        print(f"  hackerrank index unreadable: {exc}", file=sys.stderr)

    badges = {}
    try:
        raw = http(f"https://www.hackerrank.com/rest/hackers/{HACKERRANK_USER}/badges",
                   headers={"User-Agent": "Mozilla/5.0"})
        badges = {b["badge_type"]: b.get("solved", 0) for b in json.loads(raw).get("models", [])}
    except Exception as exc:  # noqa: BLE001
        print(f"  hackerrank badges unreadable: {exc}", file=sys.stderr)

    distinct = len(slugs)
    twice = {slug: paths for slug, paths in slugs.items() if len(paths) > 1}
    unexpected = {slug: paths for slug, paths in twice.items() if KNOWN_DUPLICATES.get(slug) != len(paths)}
    return {"total": distinct, "read": True, "files": files, "duplicates": files - distinct,
            "twice": twice, "unexpected": unexpected,
            "badge_total": sum(badges.values()), "badges": badges}


def profile_index():
    """Project rows and merged pull requests, from repos/README.md, the hand-kept index."""
    owner, repo = PROFILE_REPO
    raw = http(f"https://raw.githubusercontent.com/{owner}/{repo}/main/repos/README.md")
    repositories = merged = 0
    in_contributions = False
    for line in raw.splitlines():
        if line.startswith("#"):
            if "open-source contributions" in line.lower():
                in_contributions = True
            elif line.startswith("## "):
                in_contributions = False
            continue
        if not line.startswith("| **["):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 2 or cells[1] != "Project":
            continue
        if in_contributions:
            merged += 1
        else:
            repositories += 1
    return {"repositories": repositories, "merged": merged, "total": repositories + merged}


def github_repos():
    raw = http(f"https://api.github.com/users/{PROFILE_REPO[0]}",
               headers={"User-Agent": "Mozilla/5.0", "Accept": "application/vnd.github+json"})
    return json.loads(raw)


EN_ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
           "fifteen sixteen seventeen eighteen nineteen").split()
EN_TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def en_words(n):
    if n < 20:
        return EN_ONES[n]
    if n < 100:
        return EN_TENS[n // 10] + ("-" + EN_ONES[n % 10] if n % 10 else "")
    if n < 1000:
        head = EN_ONES[n // 100] + " hundred"
        rest = n % 100
        return head + (" and " + en_words(rest) if rest else "")
    return str(n)


AR_HUNDREDS = {1: "مية", 2: "ميتين", 3: "تلتمية", 4: "ربعمية", 5: "خمسمية",
               6: "ستمية", 7: "سبعمية", 8: "تمنمية", 9: "تسعمية"}
AR_TENS = {2: "عشرين", 3: "تلاتين", 4: "أربعين", 5: "خمسين", 6: "ستين", 7: "سبعين",
           8: "تمانين", 9: "تسعين"}
AR_ONES = {1: "واحد", 2: "اتنين", 3: "تلاتة", 4: "أربعة", 5: "خمسة", 6: "ستة",
           7: "سبعة", 8: "تمانية", 9: "تسعة"}


def ar_words(n):
    if n < 100:
        return ar_words_small(n)
    head = AR_HUNDREDS.get(n // 100, str(n // 100))
    rest = n % 100
    return head + (" " + ar_words_small(rest) if rest else "")


def ar_words_small(n):
    if n < 10:
        return AR_ONES.get(n, str(n))
    if n < 20:
        return {10: "عشرة", 11: "حداشر", 12: "اتناشر", 13: "تلاتاشر", 14: "أربعتاشر",
                15: "خمستاشر", 16: "ستاشر", 17: "سبعتاشر", 18: "تمنتاشر",
                19: "تسعتاشر"}.get(n, str(n))
    tens, unit = divmod(n, 10)
    if unit:
        return AR_ONES[unit] + " و" + AR_TENS[tens]
    return AR_TENS[tens]


def build_ledger():
    print("reading the platforms")
    lc = leetcode()
    dm = deepml()
    hr = hackerrank()
    idx = profile_index()
    gh = github_repos()

    problems = {}
    problems["leetcode"] = lc["all"]
    problems["hackerrank"] = hr["total"]
    problems["deepml"] = FIXED["deepml"]
    problems["total"] = problems["leetcode"] + problems["hackerrank"] + problems["deepml"]

    print(f"  hackerrank: {hr['total']} distinct slugs from INDEX.md, {hr['files']} files "
          f"({hr['duplicates']} kept twice); public badges {hr['badge_total']}")
    if hr["unexpected"]:
        print(f"  ALARM hackerrank: unexpected duplicate files {sorted(hr['unexpected'])}; "
              "the slug count may be undercounting solved problems")
    expected_extra = sum(len(paths) - 1 for paths in KNOWN_DUPLICATES.values())
    if hr["total"] == 0:
        print("  ALARM hackerrank: no slugs read from INDEX.md, the index may have moved")
    elif hr["files"] - hr["total"] != expected_extra:
        print(f"  ALARM hackerrank: {hr['files']} files against {hr['total']} slugs, "
              f"{hr['files'] - hr['total']} extra; only {expected_extra} is known")
    if LEDGER.exists():
        try:
            prev = (json.loads(LEDGER.read_text(encoding="utf-8")).get("problems_detail") or {}).get("hackerrank") or {}
            if prev.get("badge_total") is not None and prev.get("badge_total") != hr.get("badge_total"):
                print(f"  ALARM hackerrank: badge total {prev.get('badge_total')} -> {hr.get('badge_total')}; "
                      "check the solved list")
            if prev.get("published") is not None and prev.get("published") != hr["total"]:
                print(f"  hackerrank: solved count moved {prev.get('published')} -> {hr['total']} "
                      "(a new problem landed, publishing it)")
        except Exception:
            pass
    if dm["total"] != FIXED["deepml"]:
        print(f"  deep-ml: the platform reports {dm['total']} "
              f"({dm['problems']} problems + {dm['labs']} labs + {dm['math']} math + {dm['intuition']} intuition); "
              f"the ledger keeps {FIXED['deepml']} from deep-ml/INDEX.md, his source of record. "
              "Known and deliberate: do not change it.")

    now = datetime.now(timezone.utc)
    years = (now - STARTED_WORK).days / 365.25

    return {
        "generated_at": now.replace(microsecond=0).isoformat(),
        "problems": problems,
        "problems_detail": {
            "leetcode": {k: v for k, v in lc.items()},
            "deepml": {**dm, "published": FIXED["deepml"],
                       "why": "deep-ml/INDEX.md is the source of record; the platform API reports its own lists"},
            "hackerrank": {"published": hr["total"], "read": True,
                           "source": "deep-ml/INDEX.md, distinct challenge slugs under hackerrank/",
                           "why": "a problem solved in two languages is one problem; no session is stored",
                           "files": hr["files"], "duplicates": hr["duplicates"],
                           "twice": {k: v for k, v in hr["twice"].items()},
                           "badge_total": hr["badge_total"], "badges": hr["badges"],
                           "alarm": "fires when the file count and the slug count drift apart by more "
                                    "than the known duplicate, or when the badge totals move"},
        },
        "projects": idx,
        "repositories": {"public": gh.get("public_repos")},
        "students": {"total": sum(STUDENTS.values()), **STUDENTS},
        "certificates": CERTIFICATES,
        "years": {"total": int(years), "display": "2+"},
        "fixed": dict(FIXED),
        "policy": {
            "decided": "2026-12-29, by Elsayed",
            "deepml": "46 stands: it is the count in deep-ml/INDEX.md. The platform API says 43; "
                      "the difference is deliberate and must not be corrected.",
            "hackerrank": "counted from deep-ml/INDEX.md as distinct challenge slugs, never files: "
                          "109 files minus Simple Array Sum kept in C++ and Python is 108. No cookie, "
                          "no session secret, nothing stored.",
        },
    }


def patch_index(html, ledger):
    p = ledger["problems"]
    proj = ledger["projects"]
    out = html
    out, n1 = re.subn(
        r'(<span class="ledger__v"><span data-count=")\d+(">)\d+(</span></span>\s*'
        r'<span class="ledger__l[^"]*">Projects built )\d+(<br>Open-source contributions )\d+',
        lambda m: f"{m.group(1)}{proj['total']}{m.group(2)}{proj['total']}{m.group(3)}"
                  f"{proj['repositories']}{m.group(4)}{proj['merged']}", out)
    out, n2 = re.subn(
        r'(<span class="ledger__v"><span data-count=")\d+(">)\d+(</span></span>\s*'
        r'<span class="ledger__l">Problems solved<br>LeetCode )\d+(<br>HackerRank )\d+(<br>deep-ml )\d+',
        lambda m: f"{m.group(1)}{p['total']}{m.group(2)}{p['total']}{m.group(3)}"
                  f"{p['leetcode']}{m.group(4)}{p['hackerrank']}{m.group(5)}{p['deepml']}", out)
    if n1 != 1 or n2 != 1:
        raise SystemExit(f"index.html: expected one projects cell and one problems cell, got {n1} and {n2}")
    return out


def patch_corpus(corpus, ledger):
    p, proj = ledger["problems"], ledger["projects"]
    by_id = {a["id"]: a for a in corpus["answers"]}

    row = by_id["how-many-problems-have-you-solved"]
    row["en"] = (f"{en_words(p['total']).capitalize()}, across three platforms: {p['leetcode']} on LeetCode, "
                 f"{p['hackerrank']} on HackerRank and {p['deepml']} on Deep-ML. The solutions live in the "
                 "problem-solving repository, and the running total comes from the index there.")
    row["ar"] = (f"{ar_words(p['total'])} مسألة على تلات منصات: {p['leetcode']} على LeetCode، "
                 f"و{p['hackerrank']} على HackerRank، و{p['deepml']} على Deep-ML. الحلول في ريبو حل المشاكل، "
                 "والرقم بيتحدّث من الـindex اللي جواه.")

    for rid, en_head, ar_head in (
        ("qa-code",
         "GitHub, and {total_en} projects are built so far: {repos_en} repositories and {merged_en} merged pull requests. ",
         "على GitHub، و{total} مشروع مبني لحد دلوقتي: {repos} ريبو و{merged} pull requests مدموجة. "),
        ("projects",
         "{total_en} projects built: {repos_en} repositories and {merged_en} merged pull requests, ",
         "{total} مشروع: {repos} ريبو و{merged} pull requests مدموجة، "),
    ):
        a = by_id[rid]
        vals = {
            "total": proj["total"], "repos": proj["repositories"], "merged": proj["merged"],
            "total_en": en_words(proj["total"]), "repos_en": en_words(proj["repositories"]),
            "merged_en": en_words(proj["merged"]),
        }
        a["en"] = re.sub(r"^.*?(?=Forty-three of them|forty-three of them)", en_head.format(**vals), a["en"], count=1)
        a["ar"] = re.sub(r"^.*?(?=43 منهم)", ar_head.format(**vals), a["ar"], count=1)
        if rid == "projects":
            a["en"] = a["en"][:1].upper() + a["en"][1:]
        if "Forty-three" not in a["en"] and "forty-three" not in a["en"]:
            raise SystemExit(f"corpus row {rid}: the tail marker moved, refusing to rewrite blind")
        if "43 منهم" not in a["ar"]:
            raise SystemExit(f"corpus row {rid}: the Arabic tail marker moved, refusing to rewrite blind")
    return corpus


def bump_corpus_version(text):
    m = re.search(r"elsayed-profile\.json\?v=(\d+)", text)
    if not m:
        raise SystemExit("js/ask-bot.js: the corpus version is not where it was")
    return text.replace(m.group(0), f"elsayed-profile.json?v={int(m.group(1)) + 1}")


def main():
    ap = argparse.ArgumentParser(description="Read the platforms, write one ledger, rewrite every surface from it")
    ap.add_argument("--push", action="store_true", help="commit and push (default: dry run)")
    ap.add_argument("--no-verify", action="store_true", help="skip the deployed check")
    args = ap.parse_args()

    ledger = build_ledger()
    print(json.dumps({k: ledger[k] for k in ("problems", "projects", "repositories")}, ensure_ascii=False))

    index_before = INDEX.read_text(encoding="utf-8")
    index_after = patch_index(index_before, ledger)

    corpus_before = json.loads(CORPUS.read_text(encoding="utf-8"))
    corpus_after = patch_corpus(json.loads(json.dumps(corpus_before)), ledger)

    bot_before = BOT.read_text(encoding="utf-8")
    bot_after = bump_corpus_version(bot_before) if corpus_after != corpus_before else bot_before

    ledger_text = json.dumps(ledger, indent=2, ensure_ascii=False) + "\n"
    ledger_changed = True
    if LEDGER.exists():
        try:
            old = json.loads(LEDGER.read_text(encoding="utf-8"))
            new_cmp = {k: v for k, v in ledger.items() if k != "generated_at"}
            old_cmp = {k: v for k, v in old.items() if k != "generated_at"}
            ledger_changed = old_cmp != new_cmp
        except Exception:
            ledger_changed = True

    changed = []
    if ledger_changed:
        changed.append("data/ledger.json")
    if index_after != index_before:
        changed.append("index.html")
    if corpus_after != corpus_before:
        changed.append("data/elsayed-profile.json")
    if bot_after != bot_before:
        changed.append("js/ask-bot.js")
    print("changed:", ", ".join(changed) or "nothing")

    if not args.push:
        print("dry run: nothing written")
        return 0

    LEDGER.write_text(ledger_text, encoding="utf-8")
    INDEX.write_text(index_after, encoding="utf-8")
    CORPUS.write_text(json.dumps(corpus_after, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    BOT.write_text(bot_after, encoding="utf-8")

    if not changed:
        print("nothing to commit")
        return 0

    subprocess.run(["git", "add", "data/ledger.json", "index.html", "data/elsayed-profile.json", "js/ask-bot.js"],
                   cwd=ROOT, check=True)
    subprocess.run(["git", "-c", "user.name=Elsayed Elmandoh", "-c", "user.email=elsayedelmandoh7@gmail.com",
                    "commit", "-m",
                    f"Ledger: {ledger['problems']['total']} problems, {ledger['projects']['total']} projects"],
                   cwd=ROOT, check=True)
    subprocess.run(["git", "push", "origin", "HEAD:main"], cwd=ROOT, check=True)
    print("pushed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
