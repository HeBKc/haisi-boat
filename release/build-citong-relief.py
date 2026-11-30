"""Sample the bundled Terrarium tiles for the Citong teaching scene's inland relief."""
import json
import math
from functools import lru_cache
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TERRAIN = ROOT / "game/art/terrain"
DESTINATION = ROOT / "game/citong-relief-data.js"
MANIFEST = json.loads((TERRAIN / "manifest.json").read_text(encoding="utf-8"))
TILES = {(tile["z"], tile["x"], tile["y"]): tile["file"] for tile in MANIFEST["tiles"]}
ZOOMS = sorted({index[0] for index in TILES}, reverse=True)
WEST, EAST = 118.52, 118.79
NORTH, SOUTH = 24.835, 24.708
COLS, ROWS = 113, 61


@lru_cache(maxsize=None)
def load_tile(file):
    with Image.open(TERRAIN / file) as image:
        return image.convert("RGB")


def measure(latitude, longitude):
    latitude = math.radians(latitude)
    for zoom in ZOOMS:
        count = 2 ** zoom
        u = (longitude + 180) / 360 * count
        v = (1 - math.asinh(math.tan(latitude)) / math.pi) / 2 * count
        x, y = int(u), int(v)
        name = TILES.get((zoom, x, y))
        if name is None:
            continue
        r, g, b = load_tile(name).getpixel((int((u - x) * 256), int((v - y) * 256)))
        return r * 256 + g + b / 256 - 32768
    raise ValueError(f"No relief tile at {math.degrees(latitude)}, {longitude}")


def cell(row, column):
    du = (EAST - WEST) / (COLS - 1)
    dv = (NORTH - SOUTH) / (ROWS - 1)
    latitude, longitude = NORTH - row * dv, WEST + column * du
    samples = sorted(measure(latitude + y * dv, longitude + x * du)
                     for x in (-.30, 0, .30) for y in (-.30, 0, .30))
    # Suppress isolated spikes while retaining the terrain's distributed relief.
    return round(sum(samples[2:7]) / 5)


rows = [",".join(str(cell(y, x)) for x in range(COLS)) for y in range(ROWS)]
metadata = json.dumps({"columns": COLS, "rows": ROWS, "bounds": [WEST, SOUTH, EAST, NORTH]},
                      separators=(",", ":"))
DESTINATION.write_text("// Generated from the bundled Terrain Tiles by release/build-citong-relief.py.\n"
                       f"export const citongRelief={metadata[:-1]},heights:new Int16Array([\n "
                       + ",\n ".join(rows) + "\n])};\n", encoding="utf-8")
