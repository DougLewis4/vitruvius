"""Run before publishing:  python3 tools/check_versions.py

Every place that loads a file must use the same ?v= number. If two differ, the browser runs two separate copies
of that file: on December 24, 2026 that split an active workout from its own history.
"""
import collections, os, re, subprocess, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
files = subprocess.check_output(["git", "ls-files", "*.js", "*.html", "*.css"], cwd=root, text=True).split()
used = collections.defaultdict(lambda: collections.defaultdict(set))
for f in files:
    if f.startswith("tools/") or f == "sw.js":
        continue
    for name, v in re.findall(r"""(?:from |import\(|import |src=|href=)["'](?:\./)?([\w./-]+\.(?:js|css|json))(?:\?v=(\d+))?["']""", open(os.path.join(root, f)).read()):
        if os.path.exists(os.path.join(root, name)) and name != "sw.js":
            used[name][v or "none"].add(f)
bad = {n: v for n, v in used.items() if len(v) > 1}
for n, v in bad.items():
    print("MISMATCH", n, {k: sorted(s) for k, s in v.items()})
print("versions:", "FAILED" if bad else "ok, " + ", ".join(f"{n} v{next(iter(v))}" for n, v in sorted(used.items())))
sys.exit(bool(bad))
