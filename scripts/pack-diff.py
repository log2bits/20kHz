#!/usr/bin/env python3
"""What changed between two packed databases.

    scripts/pack-diff.py web/public/db.previous web/public/db

Says whether the files match byte for byte, then lists products that changed kind or
appeared or went, how variations moved, and each site's DF counts that changed. Needs the
zstd command.
"""

import collections
import filecmp
import json
import subprocess
import sys
from pathlib import Path

CATALOG = "catalog.json.zst"
LISTED_PER_SECTION = 25


def load(folder):
    text = subprocess.run(["zstd", "-dqc", str(Path(folder) / CATALOG)], check=True, capture_output=True).stdout
    return json.loads(text)


def product_key(catalog, product):
    entry = catalog["products"][product]
    name = f"{catalog['brands'][entry['brand']]} {entry['model']}"
    return f"{name} ({entry['variant']})" if entry.get("variant") else name


def products_by_key(catalog):
    return {product_key(catalog, index): entry for index, entry in enumerate(catalog["products"])}


def df_counts(catalog):
    """Per site, how many measurements take each DF, or none."""
    measurements = catalog["measurements"]
    fields = catalog["diffuse_fields"]
    counts = collections.defaultdict(collections.Counter)
    for site, df in zip(measurements["site"], measurements["df"]):
        counts[catalog["sites"][site]["name"]][fields[df]["name"] if df is not None else "no DF"] += 1
    return counts


def print_list(title, lines):
    if not lines:
        return
    print(f"{title}: {len(lines)}")
    for line in lines[:LISTED_PER_SECTION]:
        print(f"  {line}")
    if len(lines) > LISTED_PER_SECTION:
        print(f"  and {len(lines) - LISTED_PER_SECTION} more")


def files_match(before, after):
    names = sorted({path.name for path in Path(before).iterdir()} | {path.name for path in Path(after).iterdir()})
    different = [name for name in names if not (Path(before) / name).exists() or not (Path(after) / name).exists()
                 or not filecmp.cmp(Path(before) / name, Path(after) / name, shallow=False)]
    print("Every file matches byte for byte." if not different else f"Files that differ: {', '.join(different)}")
    return not different


def main(before_folder, after_folder):
    if files_match(before_folder, after_folder):
        return
    before, after = load(before_folder), load(after_folder)
    print(f"Products {len(before['products'])} -> {len(after['products'])}, "
          f"measurements {len(before['measurements']['product'])} -> {len(after['measurements']['product'])}")
    old, new = products_by_key(before), products_by_key(after)
    print_list("Products gone", sorted(set(old) - set(new)))
    print_list("Products new", sorted(set(new) - set(old)))
    shared = sorted(set(old) & set(new))
    print_list("Changed kind", [f"{key}: {old[key]['category']} -> {new[key]['category']}"
                                for key in shared if old[key]["category"] != new[key]["category"]])
    listed = lambda entry: entry.get("variant_of") is None
    print_list("Now listed under another product", [key for key in shared if listed(old[key]) and not listed(new[key])])
    print_list("Now listed on its own", [key for key in shared if not listed(old[key]) and listed(new[key])])
    before_dfs, after_dfs = df_counts(before), df_counts(after)
    changes = []
    for site in sorted(set(before_dfs) | set(after_dfs)):
        was, now = before_dfs.get(site, collections.Counter()), after_dfs.get(site, collections.Counter())
        moved = [f"{field} {was[field]} -> {now[field]}" for field in sorted(set(was) | set(now)) if was[field] != now[field]]
        if moved:
            changes.append(f"{site}: {', '.join(moved)}")
    print_list("Sites whose DF counts changed", changes)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
