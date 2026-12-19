"""Generate the app icons (a little spinning wheel). Run: python3 tools/make_icons.py"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
PANEL = "#1F4EB4"
SLICE_B = "#1A459F"
BEZEL = "#0E0E0E"
CREAM = "#EFE6D0"
TICK = "#CBD3E6"


def draw_icon(size: int) -> Image.Image:
    s = size * 4  # supersample for smooth edges
    img = Image.new("RGB", (s, s), PANEL)
    d = ImageDraw.Draw(img)
    cx, cy = s / 2, s * 0.53
    r = s * 0.38  # stays inside the maskable safe zone

    # Black bezel with tick marks
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=BEZEL)
    for t in range(48):
        a = math.radians(t * 7.5)
        long = t % 6 == 0
        r0, r1 = r * (0.915 if long else 0.935), r * 0.97
        d.line([cx + r0 * math.cos(a), cy + r0 * math.sin(a), cx + r1 * math.cos(a), cy + r1 * math.sin(a)],
               fill=TICK, width=max(2, int(s * (0.006 if long else 0.004))))

    # Blue disc, eight slices
    rd = r * 0.88
    box = [cx - rd, cy - rd, cx + rd, cy + rd]
    n = 8
    for i in range(n):
        start = -90 + i * 360 / n + 360 / n / 2
        d.pieslice(box, start, start + 360 / n, fill=PANEL if i % 2 else SLICE_B)
    for i in range(n):
        a = math.radians(-90 + i * 360 / n + 360 / n / 2)
        d.line([cx, cy, cx + rd * math.cos(a), cy + rd * math.sin(a)], fill="#8FA8D8", width=max(2, int(s * 0.004)))
    d.ellipse(box, outline="#B9C6E6", width=max(2, int(s * 0.004)))

    # Knob with a white indicator line
    kr = r * 0.3
    d.ellipse([cx - kr * 1.08, cy - kr * 1.08, cx + kr * 1.08, cy + kr * 1.08], fill="#B9C2D8")
    d.ellipse([cx - kr, cy - kr, cx + kr, cy + kr], fill="#161616")
    d.line([cx, cy - kr * 0.88, cx, cy - kr * 0.35], fill="white", width=int(s * 0.012))

    # Pointer
    pw, ph = s * 0.07, s * 0.06
    top = cy - r + s * 0.004
    d.polygon([(cx - pw / 2, top), (cx + pw / 2, top), (cx, top + ph)], fill=CREAM)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        draw_icon(size).save(OUT / name)
        print("wrote", OUT / name)


if __name__ == "__main__":
    main()
