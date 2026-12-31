#!/usr/bin/env python3
"""Sync the BOT Q&A tab into the site's answer corpus.

The chain, in one run:
  1. read the BOT Q&A tab (its rows, in order)
  2. rebuild ONLY the `answers` array of docs/data/elsayed-profile.json from it
  3. bump the ?v= on profileUrl in js/ask-bot.js
  4. commit, push to main, then verify the DEPLOYED file carries the new answer

The sheet itself needs the authenticated Sheets tool, so the tab is passed in as
the JSON that `tools google-sheets read-range --json` prints:

  tools google-sheets read-range --spreadsheet-id 1wfjQ9iKVIMsb2HeJsZUey1NcP67mFs5_Tl1TAcZB8_k \
      --range "'BOT Q&A'!A1:F200" --include values --json > /tmp/botqa.json

  python3 src/sync-bot-answers.py --tab /tmp/botqa.json            # dry run, prints the diff
  python3 src/sync-bot-answers.py --tab /tmp/botqa.json --push     # writes, commits, pushes, verifies

Safety rules enforced here:
  - an answer in the file that the tab does not carry stops the run (never drop)
  - a tab row whose Arabic is empty where the file has Arabic stops the run (never blank)
  - an entry that cannot be matched confidently stops the run (never pick a side)
  - a row whose English answer is still blank (a pending row from the TRAFFIC pull) is
    skipped and reported, never published as an empty answer
  - everything outside the answers array is asserted byte-identical after the write

The optional "Phrases" column holds extra match phrasings for a row, comma-separated.
When it is filled, those phrasings (plus the Question text) are the row's phrases. When
it is empty, a new row falls back to the Question cell and an existing entry keeps the
phrases it already has, so an untouched tab never re-routes a single answer.
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILE = os.path.join(REPO, "docs", "data", "elsayed-profile.json")
BOTJS = os.path.join(REPO, "docs", "js", "ask-bot.js")
SITE = "https://elsayedelmandoh.github.io"
PROFILE_URL = "/data/elsayed-profile.json"
BOTJS_URL = "/js/ask-bot.js"


def norm(s):
    return " ".join(str(s or "").split())


def fail(msg):
    print("\nSTOP: " + msg)
    sys.exit(2)


# ---------------------------------------------------------------- tab reading

def load_tab(path):
    raw = json.load(open(path, encoding="utf-8"))
    rows = raw["values"] if isinstance(raw, dict) and "values" in raw else raw
    if not isinstance(rows, list):
        fail("the tab file does not hold a 2D array of cells")
    return rows_from_grid(rows)


def load_md(path):
    """Read answers.md (the vault record) into the same row shape as a tab.

    answers.md is a markdown table with the same columns the sheet carried, so
    the grid is rebuilt from its pipe rows and handed to the same reader.
    """
    grid = []
    for line in open(path, encoding="utf-8").read().splitlines():
        if not line.startswith("| "):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if set("".join(cells)) <= set("-: "):
            continue
        grid.append(cells)
    if not grid:
        fail("answers.md has no table rows")
    return rows_from_grid(grid)


def rows_from_grid(rows):
    hdr = None
    for i, row in enumerate(rows):
        cells = [norm(c).lower() for c in row]
        if cells and cells[0] in ("#", "no", "no.") and any("question" in c for c in cells):
            hdr = i
            break
    if hdr is None:
        fail("could not find the tab's header row (expected a '#' cell and a 'Question' cell)")
    header = [norm(c) for c in rows[hdr]]

    def col(*names):
        for want in names:
            for j, h in enumerate(header):
                if h.lower() == want:
                    return j
        for want in names:
            for j, h in enumerate(header):
                if want in h.lower():
                    return j
        return None

    ci = {
        "num": col("#"),
        "group": col("group"),
        "question": col("question"),
        "en": col("answer (english)", "english"),
        "ar": col("answer (arabic)", "arabic"),
        "source": col("source"),
        "phrases": col("phrases", "match phrases"),
    }
    for k in ("question", "en"):
        if ci[k] is None:
            fail("the tab header is missing a %s column" % k)

    out = []
    for row in rows[hdr + 1:]:
        if not row or not norm(row[0]).isdigit():
            continue
        get = lambda k: (norm(row[ci[k]]) if ci[k] is not None and ci[k] < len(row) else "")
        out.append({
            "num": int(norm(row[0])),
            "group": get("group"),
            "question": get("question"),
            "en": get("en"),
            "ar": get("ar"),
            "source": get("source"),
            "phrases": get("phrases"),
        })
    if not out:
        fail("the tab has no data rows")
    nums = [r["num"] for r in out]
    if nums != list(range(1, len(out) + 1)):
        fail("the tab's # column is not 1..%d in order: %s" % (len(out), nums))
    return out


# ------------------------------------------------------- profile file helpers

def answers_span(text):
    """Return (start, end) of the JSON value of the top-level `answers` key."""
    m = re.search(r'"answers"\s*:\s*', text)
    if not m:
        fail("docs/data/elsayed-profile.json has no top-level answers key")
    i = m.end()
    if text[i] != "[":
        fail("the answers key is not an array")
    depth, j, in_str, esc = 0, i, False, False
    while j < len(text):
        ch = text[j]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
        else:
            if ch == '"':
                in_str = True
            elif ch == "[":
                depth += 1
            elif ch == "]":
                depth -= 1
                if depth == 0:
                    return i, j + 1
        j += 1
    fail("could not find the end of the answers array")


def split_phrases(cell):
    """Split a Phrases cell into phrasings. Commas, semicolons and newlines separate them."""
    return [p.strip() for p in re.split(r"[,;\n]", str(cell or "")) if p.strip()]


def row_phrases(row):
    """The phrases a tab row should end up with: the Question text, plus any in Phrases."""
    q = row["question"]
    out = {q.lower(), norm(q)}
    out.update(split_phrases(row.get("phrases", "")))
    return sorted(p for p in out if p)


def slug(text):
    s = re.sub(r"[^a-z0-9]+", "-", norm(text).lower()).strip("-")
    return (s[:40] or "answer")


def plates_from_source(source):
    if not source or source.upper() == "GENERAL" or source.upper() == "SITE":
        return []
    return [p.strip() for p in source.split(",") if p.strip()]


# ------------------------------------------------------------ merge and diff

def build(tab, prof, previous_rows=None, keep_phrases=False):
    pending = [r for r in tab if r["en"] == ""]
    tab = [r for r in tab if r["en"] != ""]
    answers = prof["answers"]
    if not isinstance(answers, list):
        fail("answers is not an array")

    # Match tab rows to existing entries: by identical English text first, then
    # by position when the counts line up, then by question text against the
    # entry's phrases. Anything left is new; anything unused in the file stops.
    used = {}
    by_en = {}
    for i, e in enumerate(answers):
        by_en.setdefault(norm(e.get("en")), []).append(i)

    match = [None] * len(tab)
    for r, row in enumerate(tab):
        cand = by_en.get(row["en"], [])
        cand = [i for i in cand if i not in used]
        if len(cand) == 1:
            match[r] = cand[0]
            used[cand[0]] = r
        elif len(cand) > 1:
            fail("tab row %d (%r) matches %d entries in the file word for word; cannot pick one"
                 % (row["num"], row["question"], len(cand)))

    # A row whose own text changed still has a home: the entry that carried the
    # previous text of the same numbered row in the previous copy of the record.
    if previous_rows:
        prev_en = {r["num"]: norm(r["en"]) for r in previous_rows if r.get("en")}
        for r, row in enumerate(tab):
            if match[r] is not None:
                continue
            want = prev_en.get(row["num"])
            if not want:
                continue
            cand = [i for i, e in enumerate(answers)
                    if i not in used and norm(e.get("en", "")) == want]
            if len(cand) == 1:
                match[r] = cand[0]
                used[cand[0]] = r
            elif len(cand) > 1:
                fail("tab row %d (%r) matches %d entries by its previous text; cannot pick one"
                     % (row["num"], row["question"], len(cand)))

    if all(m is None for m in match) and len(tab) == len(answers):
        for r in range(len(tab)):
            match[r] = r
            used[r] = r

    for r, row in enumerate(tab):
        if match[r] is not None:
            continue
        q = row["question"].lower()
        cand = []
        for i, e in enumerate(answers):
            if i in used:
                continue
            if any(q == norm(p).lower() or (q and q in norm(p).lower()) for p in e.get("phrases", [])):
                cand.append(i)
        if len(cand) == 1:
            match[r] = cand[0]
            used[cand[0]] = r
        elif len(cand) > 1:
            fail("tab row %d (%r) matches %d entries by phrase; cannot pick one"
                 % (row["num"], row["question"], len(cand)))

    # Last resort: a leftover row whose question carries a leftover entry's id as
    # a word is that entry (for example "What did you do at Deloitte?" -> deloitte).
    for r in [r for r in range(len(tab)) if match[r] is None]:
        words = set(slug(tab[r]["question"]).split("-"))
        cand = [i for i in range(len(answers)) if i not in used
                and (answers[i].get("id") or "").replace("-", "") in
                {w.replace("-", "") for w in words}]
        if len(cand) == 1:
            match[r] = cand[0]
            used[cand[0]] = r
            print("matched row %d (%r) to entry %r by its question"
                  % (tab[r]["num"], tab[r]["question"][:50], answers[cand[0]].get("id")))

    orphans = [answers[i] for i in range(len(answers)) if i not in used]
    if orphans:
        print("\nIn the file but NOT in the tab:")
        for e in orphans:
            print("  %-14s %s" % (e.get("id"), norm(e.get("en"))[:90]))
        fail("%d answer(s) in docs/data/elsayed-profile.json have no row in the tab; refusing to drop them"
             % len(orphans))

    for r, row in enumerate(tab):
        if match[r] is None:
            continue
        old = answers[match[r]]
        if row["ar"] == "" and norm(old.get("ar", "")) != "":
            fail("tab row %d (%r) has an empty Arabic answer but the file has one; refusing to blank it"
                 % (row["num"], row["question"]))

    out, ids = [], set()
    added, changed, reordered = [], [], []
    for r, row in enumerate(tab):
        if match[r] is None:
            base = slug(row["question"])
            new_id, n = base, 2
            while new_id in ids or any(e.get("id") == new_id for e in answers):
                new_id, n = "%s-%d" % (base, n), n + 1
            entry = {
                "id": new_id,
                "phrases": row_phrases(row),
                "plates": plates_from_source(row["source"]),
                "en": row["en"],
                "ar": row["ar"],
            }
            if row["source"].upper() == "GENERAL":
                entry["general"] = True
            added.append(entry)
        else:
            old = dict(answers[match[r]])
            entry = dict(old)
            entry["en"] = row["en"]
            entry["ar"] = row["ar"]
            # A filled Phrases cell is authoritative for that row. An empty one leaves the
            # entry's phrases exactly as they are, so the existing corpus never re-routes.
            if not keep_phrases and split_phrases(row.get("phrases", "")):
                want = row_phrases(row)
                if want != sorted(old.get("phrases") or []):
                    entry["phrases"] = want
            # The plates a row points at move when the site renumbers them, so a
            # non-empty source always wins; an empty one never wipes the entry.
            want_plates = plates_from_source(row["source"])
            if want_plates and want_plates != list(old.get("plates") or []):
                entry["plates"] = want_plates
            if (norm(old.get("en")) != row["en"] or norm(old.get("ar")) != row["ar"]
                    or entry.get("phrases") != old.get("phrases")
                    or entry.get("plates") != old.get("plates")):
                changed.append((old, entry))
            if match[r] != r:
                reordered.append((old.get("id"), match[r], r))
        ids.add(entry["id"])
        out.append(entry)

    same_order = all(match[r] in (None, r) for r in range(len(tab)))
    return out, added, changed, reordered, same_order, pending


def print_diff(tab, file_count, added, changed, reordered, same_order, pending):
    print("tab rows: %d   file answers: %d" % (len(tab) + len(pending), file_count))
    if pending:
        print("pending rows skipped: %d (blank answer, not published): %s"
              % (len(pending), "; ".join(r["question"][:50] for r in pending[:5])))
    print("added: %d   changed: %d   removed: 0" % (len(added), len(changed)))
    if not same_order:
        print("order: the tab's order differs from the file's")
        for ident, was, now in reordered[:20]:
            print("  %-14s file index %d -> tab index %d" % (ident, was, now))
    for e in added:
        print("\n+ %s  %s" % (e["id"], norm(e["en"])[:100]))
        print("  derived: phrases=%r plates=%r general=%r"
              % (e["phrases"], e["plates"], e.get("general", False)))
    for old, new in changed:
        print("\n~ %s" % old.get("id"))
        if norm(old.get("en")) != norm(new.get("en")):
            print("  en: %s" % norm(old.get("en"))[:160])
            print("   -> %s" % norm(new.get("en"))[:160])
        if norm(old.get("ar")) != norm(new.get("ar")):
            print("  ar: %s" % norm(old.get("ar"))[:160])
            print("   -> %s" % norm(new.get("ar"))[:160])
        if old.get("plates") != new.get("plates"):
            print("  plates: %r -> %r" % (old.get("plates"), new.get("plates")))
        if old.get("phrases") != new.get("phrases"):
            was, now = set(old.get("phrases") or []), set(new.get("phrases") or [])
            print("  phrases: %d -> %d" % (len(was), len(now)))
            for p in sorted(now - was):
                print("    + %r" % p)
            for p in sorted(was - now):
                print("    - %r" % p)
    singles = [(e["id"], p) for e in added + [n for _, n in changed]
               for p in e.get("phrases", []) if len(p.split()) == 1]
    if singles:
        print("\nnote: %d single-word phrase(s) on the rows above. A one-word phrase can match a"
              " question it was not meant for; prefer two words or more:" % len(singles))
        for ident, p in singles[:20]:
            print("  %-14s %r" % (ident, p))
    if not added and not changed and same_order:
        print("\nNo changes. The tab and the file already agree on every answer.")


# ------------------------------------------------------------- write and push

def write_profile(new_answers, original_text):
    text = open(PROFILE, encoding="utf-8").read()
    prof = json.loads(text)
    roundtrip = json.dumps(prof, ensure_ascii=False, indent=1) + "\n"
    if roundtrip != text:
        fail("the file does not round-trip through json.dumps(indent=1); refusing to rewrite it")

    prof["answers"] = new_answers
    new_text = json.dumps(prof, ensure_ascii=False, indent=1) + "\n"

    a0, a1 = answers_span(text)
    b0, b1 = answers_span(new_text)
    if text[:a0] != new_text[:b0]:
        fail("the bytes before the answers array changed; refusing to write")
    if text[a1:] != new_text[b1:]:
        fail("the bytes after the answers array changed; refusing to write")
    open(PROFILE, "w", encoding="utf-8").write(new_text)
    return new_text


def bump_version():
    src = open(BOTJS, encoding="utf-8").read()
    m = re.search(r"(elsayed-profile\.json\?v=)(\d+)", src)
    if not m:
        fail("could not find the profileUrl ?v= in js/ask-bot.js")
    old = int(m.group(2))
    new = old + 1
    src = src[:m.start(2)] + str(new) + src[m.end(2):]
    open(BOTJS, "w", encoding="utf-8").write(src)
    return old, new


def git(args, check=True):
    p = subprocess.run(["git"] + args, cwd=REPO, capture_output=True, text=True)
    if check and p.returncode != 0:
        fail("git %s failed: %s%s" % (" ".join(args), p.stdout, p.stderr))
    return p


def commit_and_push(message, token_file):
    git(["fetch", "origin", "main"])
    behind = git(["rev-list", "--count", "HEAD..origin/main"]).stdout.strip()
    if behind != "0":
        git(["pull", "--ff-only", "origin", "main"])
    git(["add", "docs/data/elsayed-profile.json", "docs/js/ask-bot.js"])
    git(["-c", "user.name=elsayedelmandoh", "-c", "user.email=elsayedelmandoh7@gmail.com",
         "commit", "-m", message])
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    askpass = None
    if token_file:
        token = open(token_file, encoding="utf-8").read().strip()
        askpass = os.path.join("/tmp", "askpass-sync.sh")
        with open(askpass, "w") as f:
            f.write('#!/bin/sh\ncase "$1" in\n  *[Uu]sername*) printf "%%s\\n" elsayedelmandoh ;;\n'
                    '  *) printf "%%s\\n" "%s" ;;\nesac\n' % token)
        os.chmod(askpass, 0o700)
        env["GIT_ASKPASS"] = askpass
    elif os.environ.get("GITHUB_TOKEN"):
        askpass = os.path.join("/tmp", "askpass-sync.sh")
        with open(askpass, "w") as f:
            f.write('#!/bin/sh\ncase "$1" in\n  *[Uu]sername*) printf "%%s\\n" elsayedelmandoh ;;\n'
                    '  *) printf "%%s\\n" "%s" ;;\nesac\n' % os.environ["GITHUB_TOKEN"])
        os.chmod(askpass, 0o700)
        env["GIT_ASKPASS"] = askpass
    p = subprocess.run(["git", "push", "origin", "main"], cwd=REPO, capture_output=True, text=True, env=env)
    if askpass and os.path.exists(askpass):
        os.remove(askpass)
    if p.returncode != 0:
        fail("git push failed: %s%s" % (p.stdout, p.stderr))
    return git(["rev-parse", "--short", "HEAD"]).stdout.strip()


# ----------------------------------------------------------- deployed verify

def fetch(path, cache_key):
    url = SITE + path + ("?v=%s" % cache_key)
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "sync-bot-answers"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def answers_digest(answers):
    return hashlib.sha256(json.dumps(answers, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def verify_deployed(local_answers, want_version=None, timeout=240):
    want = answers_digest(local_answers)
    started = time.time()
    last = ""
    while time.time() - started < timeout:
        stamp = str(int(time.time() * 1000))
        try:
            live = json.loads(fetch(PROFILE_URL, stamp))
            got = answers_digest(live["answers"])
            last = "answers digest %s (want %s)" % (got, want)
            ok_answers = got == want
            ok_js = True
            if want_version is not None:
                js = fetch(BOTJS_URL, stamp)
                ok_js = ("elsayed-profile.json?v=%d" % want_version) in js
                last += ", live js ask-bot.js %s ?v=%d" % ("carries" if ok_js else "does NOT carry", want_version)
            if ok_answers and ok_js:
                print("\nDeployed and verified after %ds: %s" % (int(time.time() - started), last))
                return True
        except Exception as e:  # noqa: BLE001 - network and JSON both land here
            last = "fetch failed: %s" % e
        time.sleep(10)
    print("\nNOT verified on the deployed site after %ds: %s" % (timeout, last))
    return False


def main():
    ap = argparse.ArgumentParser(description="Sync the BOT Q&A tab into docs/data/elsayed-profile.json")
    ap.add_argument("--tab", help="JSON from `tools google-sheets read-range --json`")
    ap.add_argument("--md", help="answers.md, the source of record (markdown table)")
    ap.add_argument("--previous-md", help="the answers.md from before the edit, used to match rows whose text changed")
    ap.add_argument("--push", action="store_true", help="write, commit, push to main and verify (default: dry run)")
    ap.add_argument("--no-verify", action="store_true", help="skip the deployed-site check")
    ap.add_argument("--keep-phrases", action="store_true",
                    help="never rewrite an existing entry's phrases (answers.md keeps a shorter copy)")
    ap.add_argument("--token-file", help="file holding the GitHub token for the push (or set GITHUB_TOKEN)")
    ap.add_argument("--verify-timeout", type=int, default=240)
    args = ap.parse_args()

    if not args.tab and not args.md:
        fail("pass --md answers.md (the source of record) or --tab <sheet json>")
    if args.md:
        tab = load_md(args.md)
        source_name = "answers.md"
    else:
        tab = load_tab(args.tab)
        source_name = "the tab"
    previous_rows = load_md(args.previous_md) if args.previous_md else None
    original_text = open(PROFILE, encoding="utf-8").read()
    prof = json.loads(original_text)
    print("file answers: %d" % len(prof["answers"]))

    new_answers, added, changed, reordered, same_order, pending = build(
        tab, prof, previous_rows, keep_phrases=args.keep_phrases)
    print_diff(tab, len(prof["answers"]), added, changed, reordered, same_order, pending)

    nothing = not added and not changed and same_order

    if not args.push:
        print("\nDry run: nothing written, nothing committed, nothing pushed.")
        if not args.no_verify:
            print("\nChecking the deployed site against the local file...")
            ok = verify_deployed(prof["answers"], None, args.verify_timeout)
            print("deployed site matches the local file: %s" % ("yes" if ok else "NO"))
        return

    if nothing:
        print("\nNo-op: the file already matches the tab, so nothing was committed or pushed.")
        if not args.no_verify:
            print("\nChecking the deployed site against the local file...")
            ok = verify_deployed(prof["answers"], None, args.verify_timeout)
            print("deployed site matches the local file: %s" % ("yes" if ok else "NO"))
        return

    write_profile(new_answers, original_text)
    old_v, new_v = bump_version()
    print("\nwrote docs/data/elsayed-profile.json (%d answers), bumped profileUrl ?v=%d -> ?v=%d" % (len(new_answers), old_v, new_v))
    sha = commit_and_push("BOT Q&A: sync %d answers from %s" % (len(new_answers), source_name), args.token_file)
    print("pushed to main at %s" % sha)
    if not args.no_verify:
        ok = verify_deployed(new_answers, new_v, args.verify_timeout)
        if not ok:
            sys.exit(3)


if __name__ == "__main__":
    main()
