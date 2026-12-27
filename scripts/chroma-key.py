#!/usr/bin/env python3
"""
Chroma-key the Kiki character art: flat magenta (#FF00FF) background ->
transparent PNGs with edge decontamination (no pink fringe).

Key insight: magenta is the only colour in the art where BOTH red and blue
are much higher than green. The scarlet underwing is red-dominant only
(min(r,b) stays low), so `magenta-ness = min(r, b) - g` separates the
background cleanly from every feather colour.

Usage: python3 scripts/chroma-key.py
Reads assets-src/kiki-*.webp, writes public/sprites/kiki-*.png plus
composite verification previews in /tmp/kiki-previews/.
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "..")
SRC = os.path.join(ROOT, "assets-src")
OUT = os.path.join(ROOT, "public", "sprites")
PREVIEW = "/tmp/kiki-previews"

JOBS = {
    "kiki-master.webp": "kiki-idle.png",
    "kiki-run-a.webp": "kiki-run-a.png",
    "kiki-run-b.webp": "kiki-run-b.png",
    "kiki-jump.webp": "kiki-jump.png",
    "kiki-celebrate.webp": "kiki-celebrate.png",
}

TARGET_H = 760  # px tall in the shipped sprite; game shows Kiki ~180px


def key_image(path: str) -> Image.Image:
    img = Image.open(path).convert("RGB")
    a = np.asarray(img).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]

    # Magenta-ness: 255 for pure #FF00FF, <=0 for anything with g >= min(r,b)
    m = np.minimum(r, b) - g

    # Alpha: opaque where m <= 30, transparent where m >= 110, smooth between
    alpha = np.clip((110 - m) / 80.0, 0.0, 1.0)
    alpha = (alpha * 255).astype(np.uint8)

    # Despill: pull red/blue down toward green in proportion to magenta-ness,
    # so anti-aliased edge pixels lose their pink cast.
    excess = np.clip(m, 0, 255).astype(np.float32) / 255.0
    spill = np.clip(np.minimum(r, b) - g, 0, None).astype(np.float32)
    r2 = (r - spill * excess * 0.92).clip(0, 255)
    b2 = (b - spill * excess * 0.92).clip(0, 255)

    out = np.dstack([r2, g, b2, alpha]).astype(np.uint8)
    im = Image.fromarray(out, "RGBA")

    # Crop to the visible bird (+ padding), then scale to the target height.
    bbox = im.getbbox()
    if bbox:
        pad = 10
        bbox = (
            max(0, bbox[0] - pad),
            max(0, bbox[1] - pad),
            min(im.width, bbox[2] + pad),
            min(im.height, bbox[3] + pad),
        )
        im = im.crop(bbox)
    scale = TARGET_H / im.height
    im = im.resize(
        (round(im.width * scale), TARGET_H), Image.LANCZOS
    )
    return im


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(PREVIEW, exist_ok=True)
    beach = Image.open(os.path.join(SRC, "bg-beach.webp")).convert("RGB")

    for src_name, out_name in JOBS.items():
        sprite = key_image(os.path.join(SRC, src_name))
        dest = os.path.join(OUT, out_name)
        sprite.save(dest)
        kb = os.path.getsize(dest) // 1024

        # Verification composite: sprite over a beach crop, game-ish scale.
        comp = beach.crop((500, 250, 1500, 1152)).resize((1000, 902))
        s = sprite.copy()
        s.thumbnail((420, 420))
        comp.paste(s, (280, 902 - s.height - 60), s)
        comp.save(os.path.join(PREVIEW, out_name.replace(".png", ".jpg")), quality=88)
        print(f"{out_name}: {sprite.width}x{sprite.height}, {kb} KB")


if __name__ == "__main__":
    main()
