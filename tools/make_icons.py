"""Generate the app icons (a little spinning wheel). Run: python3 tools/make_icons.py"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
COLORS = ["#E4572E", "#F3A712", "#29335C", "#A8C686", "#DB3A34", "#669BBC", "#7B4B94", "#2A9D8F"]
BG = "#FFF8F0"
INK = "#2B2118"


def draw_icon(size: int) -> Image.Image:
    s = size * 4  # supersample for smooth edges
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    cx, cy = s / 2, s * 0.54
    r = s * 0.36  # stays inside the maskable safe zone

    box = [cx - r, cy - r, cx + r, cy + r]
    n = len(COLORS)
    for i, col in enumerate(COLORS):
        start = -90 + i * 360 / n + 360 / n / 2
        d.pieslice(box, start, start + 360 / n, fill=col)
    for i in range(n):
        a = math.radians(-90 + i * 360 / n + 360 / n / 2)
        d.line([cx, cy, cx + r * math.cos(a), cy + r * math.sin(a)], fill="white", width=int(s * 0.008))
    d.ellipse(box, outline="white", width=int(s * 0.02))

    hub = r * 0.18
    d.ellipse([cx - hub, cy - hub, cx + hub, cy + hub], fill="white")
    dot = r * 0.08
    d.ellipse([cx - dot, cy - dot, cx + dot, cy + dot], fill=COLORS[0])

    # Pointer
    pw, ph = s * 0.09, s * 0.11
    top = cy - r - ph * 0.55
    d.polygon([(cx - pw / 2, top), (cx + pw / 2, top), (cx, top + ph)], fill=INK)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        draw_icon(size).save(OUT / name)
        print("wrote", OUT / name)


if __name__ == "__main__":
    main()
