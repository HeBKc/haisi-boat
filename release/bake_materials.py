"""Bake registered PBR maps from the ImageGen wood and cloth source scans."""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def tile_edges(pixels):
    """Crossfade only the opposing borders so the scan can repeat."""
    tiled = pixels.copy()
    for axis in (0, 1):
        rows = np.swapaxes(tiled, 0, axis)
        band = max(2, round(len(rows) * .055))
        weight = .25 * (1 + np.cos(np.linspace(0, np.pi, band)))[:, None, None]
        low, high = rows[:band].copy(), rows[-band:][::-1].copy()
        rows[:band] = low * (1 - weight) + high * weight
        rows[-band:] = (high * (1 - weight) + low * weight)[::-1]
    return tiled


def to_image(pixels):
    return Image.fromarray(np.rint(np.clip(pixels, 0, 255)).astype(np.uint8))


def bake(source, destination, name, tint, roughness, depth, normal_strength):
    base = tile_edges(np.array(Image.open(source).convert("RGB"), dtype=np.float32))
    luma = base @ np.array([.2126, .7152, .0722], dtype=np.float32)
    image = to_image(luma)
    fine = np.asarray(image.filter(ImageFilter.GaussianBlur(.7)), dtype=np.float32)
    broad = np.asarray(image.filter(ImageFilter.GaussianBlur(7)), dtype=np.float32)
    grain = np.clip((fine - broad) / 27, -1, 1)
    height = .56 + grain * depth

    # UV Y points up, while raster rows grow down. Normals use OpenGL +Y.
    dx = np.roll(height, -1, 1) - np.roll(height, 1, 1)
    dy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    normals = np.stack((-dx * normal_strength, dy * normal_strength, np.ones_like(height)), axis=2)
    normals /= np.linalg.norm(normals, axis=2, keepdims=True)
    color = np.array(tint) + (base - np.median(base, axis=(0, 1))) * .74
    surface = np.stack((height, np.clip(roughness - grain * .13, 0, 1), np.zeros_like(height)), axis=2)

    to_image(color).save(destination / f"{name}-base.webp", quality=92, method=6)
    to_image((normals * .5 + .5) * 255).save(destination / f"{name}-normal.webp", lossless=True, method=6)
    to_image(surface * 255).save(destination / f"{name}-surface.webp", lossless=True, method=6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wood", type=Path)
    parser.add_argument("cloth", type=Path)
    parser.add_argument("output", type=Path)
    paths = parser.parse_args()
    paths.output.mkdir(parents=True, exist_ok=True)
    bake(paths.wood, paths.output, "timber", (210, 181, 146), .83, .34, 3.1)
    bake(paths.cloth, paths.output, "canvas", (234, 218, 183), .94, .23, 2.6)
