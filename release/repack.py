"""Build a Windows portable version folder from the workspace and a runtime folder."""
import argparse
import shutil
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("runtime", type=Path, help="Folder containing node.exe and LICENSE.txt")
parser.add_argument("output", type=Path, help="New version folder")
args = parser.parse_args()
if args.output.suffix.lower() == ".zip":
    parser.error("Use a version folder as the output path.")
if args.output.exists():
    parser.error(f"Version folder already exists: {args.output}")

files = {
    name: root / name
    for name in ("index.html", "home.html", "legacy.html", "navigation.html", "cargo.html", "harbor.html",
                 "favicon.svg", "server.mjs", "package.json")
}
for name in ("Launch.cmd", "launch.mjs", "使用说明.txt"):
    files[name] = root / "release" / name
files["tools/fetch_terrain.py"] = root / "release/fetch_terrain.py"
files["tools/fetch_chart.py"] = root / "release/fetch_chart.py"
for folder in ("game", "vendor", "examples", "src"):
    for file in (root / folder).rglob("*"):
        if file.is_file() and file.suffix in {".js", ".css", ".json", ".txt", ".svg", ".webp", ".glb", ".hdr", ".wasm"}:
            files[file.relative_to(root).as_posix()] = file
for name in ("index.html", "lesson.js", "lesson.css", "flood-comparison.js",
             "comparison-results-v1.json", "sources.md"):
    files[f"research/{name}"] = root / "research" / name

for name in ("node.exe", "LICENSE.txt"):
    files[f"runtime/{name}"] = args.runtime / name
for source in files.values():
    if not source.is_file():
        parser.error(f"Required release file is missing: {source}")

args.output.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix=".haisi-build-", dir=args.output.parent) as workspace:
    staging = Path(workspace) / args.output.name
    for name, source in sorted(files.items()):
        destination = staging / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
    staging.rename(args.output)

print(f"{args.output.resolve()} ({len(files)} files)")
