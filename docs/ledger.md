# The problems-solved number

Where the number comes from, which surfaces read it, and what happens when a
platform cannot be read.

## One read, every surface

`scripts/sync-ledger.py` reads LeetCode, HackerRank and Deep-ML once, writes
`data/ledger.json`, and rewrites the site hero, the answers the site's bot gives
and the corpus version in the same run.

The profile job (`elsayedelmandoh/elsayedelmandoh`, `.github/workflows/build.yml`)
checks this repository out, runs that script, and then rewrites the profile card,
the profile hero, the profile README's alt text and `repos/README.md` from the
ledger file it has just written. Both surfaces are written in one job, so they
cannot show different numbers.

The problem-solving repository (`deep-ml`) reads the same ledger in
`scripts/build_index.py`, so `INDEX.md` quotes the same figures as the site.

## What each platform contributes

- **LeetCode**: the account's own count, from the public GraphQL endpoint, every run.
- **HackerRank**: the distinct challenge slugs in `deep-ml/INDEX.md`, read every
  run, so a problem solved in two languages is one problem. HackerRank publishes
  no total of its own; its solved list is read as a cross-check. That list runs
  one below the index because the repository files some solutions under a
  challenge's older slug, and one challenge on the platform has no file here yet.
  A gap wider than two is an alarm.
- **Deep-ML**: the platform's own solved lists, every run. The platform counts 49
  solved; the repository holds 52 folders because three math problems are also
  stored under `problems/`.

## When a read fails

The run stops before it writes anything. Every surface keeps the number it last
published, and nothing claims that number is current. Nothing here is dated: a
date next to the number only tells a visitor the number is old.

## Running it by hand

    python3 scripts/sync-ledger.py           # dry run: prints what would change
    python3 scripts/sync-ledger.py --push    # writes, commits and pushes

`.github/workflows/ledger.yml` is a manual run only. The scheduled writer is the
profile job, because that is the one job that can write both surfaces.
