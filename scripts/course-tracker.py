#!/usr/bin/env python3
"""Status of the 200-course matrix: pending (no file), written (file exists), and the counts per school. Reads the plan files and content/courses.
Run: python3 scripts/course-tracker.py   (add --list to print every course)"""
import json, os, sys, time
root = os.path.join(os.path.dirname(__file__), "..")
rows = []
for s in ["ai", "sw", "lead", "career"]:
    plan = json.load(open(os.path.join(root, f"content/courses/_matrix/plan-{s}.json")))
    for i, slug in enumerate(plan, 1):
        p = os.path.join(root, f"content/courses/{slug}.json")
        state = "pending"
        words = 0
        if os.path.exists(p):
            try:
                c = json.load(open(p))
                words = sum(len((l.get("explanation") or "").split()) for m in c.get("modules", []) for l in m.get("lessons", []))
                state = "written"
            except Exception:
                state = "writing"  # file exists but is not valid JSON yet
        rows.append((s, f"{s.upper()}-{i:03d}", slug, state, words))
tot = len(rows)
print(f"{sum(r[3]=='written' for r in rows)}/{tot} written, {sum(r[3]=='writing' for r in rows)} being written, {sum(r[3]=='pending' for r in rows)} pending")
for s in ["ai", "sw", "lead", "career"]:
    r = [x for x in rows if x[0] == s]
    print(f"  {s:7} {sum(x[3]=='written' for x in r):3}/{len(r)} written")
if "--list" in sys.argv:
    for r in rows:
        print(f"{r[1]}  {r[3]:8} {r[4]:6} words  {r[2]}")
