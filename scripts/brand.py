"""Regenerate the launcher's brand PNGs from the project logo.

    python scripts/brand.py            # from <repo>/logo.png

Writes apps/launcher/public/brand/logo.png (a copy) and the two sizes the top
bar loads (logo-128.png at 1x, logo-256.png at 2x). The downscale goes through
PREMULTIPLIED alpha in float channels: a straight-alpha resize lets the RGB of
fully transparent pixels bleed into the outline — the dark/coloured fringe the
old marks showed. Lanczos on premultiplied float, unpremultiplied at the end.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "logo.png"
OUT = ROOT / "apps" / "launcher" / "public" / "brand"
SIZES = (128, 256)


def resize_premultiplied(src: Image.Image, size: int) -> Image.Image:
    arr = np.asarray(src, dtype=np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3:]
    pm = rgb * a

    def lanczos(channel: np.ndarray) -> np.ndarray:
        return np.asarray(Image.fromarray(channel, "F").resize((size, size), Image.LANCZOS), dtype=np.float32)

    out = np.stack([lanczos(pm[..., i]) for i in range(3)] + [lanczos(a[..., 0])], axis=-1)
    rgb_o, a_o = out[..., :3], np.clip(out[..., 3:], 0.0, 1.0)
    a_o[a_o < 8 / 255] = 0.0  # Lanczos' ringing leaves alpha 1–7 specks around the edge: invisible, but dirt
    with np.errstate(divide="ignore", invalid="ignore"):
        straight = np.where(a_o > 0, rgb_o / a_o, 0.0)
    res = np.concatenate([np.clip(straight, 0.0, 1.0), a_o], axis=-1)
    return Image.fromarray(np.round(res * 255).astype(np.uint8), "RGBA")


def main() -> None:
    src = Image.open(sys.argv[1] if len(sys.argv) > 1 else SRC).convert("RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    src.save(OUT / "logo.png")
    for size in SIZES:
        resize_premultiplied(src, size).save(OUT / f"logo-{size}.png")
        print(f"logo-{size}.png  from {src.width}x{src.height}")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
