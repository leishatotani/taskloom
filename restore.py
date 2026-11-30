"""Restore the two config files that were renamed to .txt so the project could be emailed.

Run this once, from inside the prd-task-planner folder:
    python restore.py

Then follow README.md to run the project.
"""
import os

# renamed name  ->  real name (the tool build needs the real .mjs names)
RENAMES = {
    os.path.join("frontend", "eslint.config.txt"): os.path.join("frontend", "eslint.config.mjs"),
    os.path.join("frontend", "postcss.config.txt"): os.path.join("frontend", "postcss.config.mjs"),
}

here = os.path.dirname(os.path.abspath(__file__))
done = 0
for src, dst in RENAMES.items():
    s, d = os.path.join(here, src), os.path.join(here, dst)
    if os.path.exists(s):
        os.replace(s, d)
        print(f"restored: {src}  ->  {dst}")
        done += 1
    elif os.path.exists(d):
        print(f"already restored: {dst}")
    else:
        print(f"WARNING: could not find {src}")

print(f"\nDone ({done} file(s) renamed). Now follow README.md, e.g.:  docker compose up --build")
