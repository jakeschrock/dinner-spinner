"""Generate the app icons: the knob logo (a black knob in a ring of 8 lights, one lit),
matching the logo in the app's top bar. Run: /usr/bin/python3 tools/make_icons.py"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
PANEL = "#1F4EB4"
BEZEL = "#0E0E0E"
RIM = "#B9C2D8"
KNOB = "#191919"
LED_OFF = "#5B1717"
LED_ON = (255, 82, 66)
LIT = 1  # which light is on (0 = top, clockwise); the pointer faces it


def draw_icon(size: int) -> Image.Image:
    s = size * 4  # supersample for smooth edges
    img = Image.new("RGB", (s, s), PANEL)
    cx = cy = s / 2
    ring = s * 0.33   # lights; inside the maskable safe zone (0.4)
    led = s * 0.032   # light radius
    kr = s * 0.225    # knob radius
    a_lit = math.radians(-90 + LIT * 45)

    # Soft shadow under the knob
    sh = Image.new("L", (s, s), 0)
    ImageDraw.Draw(sh).ellipse([cx - kr, cy - kr + s * 0.02, cx + kr, cy + kr + s * 0.02], fill=110)
    img.paste(Image.new("RGB", (s, s), "black"), mask=sh.filter(ImageFilter.GaussianBlur(s * 0.025)))

    # Glow behind the lit light
    lx, ly = cx + ring * math.cos(a_lit), cy + ring * math.sin(a_lit)
    gl = Image.new("L", (s, s), 0)
    ImageDraw.Draw(gl).ellipse([lx - led * 2, ly - led * 2, lx + led * 2, ly + led * 2], fill=200)
    img.paste(Image.new("RGB", (s, s), LED_ON), mask=gl.filter(ImageFilter.GaussianBlur(led * 1.2)))

    d = ImageDraw.Draw(img)
    for i in range(8):
        a = math.radians(-90 + i * 45)
        x, y = cx + ring * math.cos(a), cy + ring * math.sin(a)
        d.ellipse([x - led, y - led, x + led, y + led], fill=LED_ON if i == LIT else LED_OFF)

    # Knob: silver rim, black edge, dark face with a faint inner ring
    d.ellipse([cx - kr * 1.035, cy - kr * 1.035, cx + kr * 1.035, cy + kr * 1.035], fill=RIM)
    d.ellipse([cx - kr * 1.02, cy - kr * 1.02, cx + kr * 1.02, cy + kr * 1.02], fill=BEZEL)
    d.ellipse([cx - kr, cy - kr, cx + kr, cy + kr], fill=KNOB)
    ir = kr * 0.88
    w = max(2, int(s * 0.004))
    d.arc([cx - ir, cy - ir, cx + ir, cy + ir], 135, 315, fill="#0D0D0D", width=w)
    d.arc([cx - ir, cy - ir, cx + ir, cy + ir], 315, 135, fill="#2C2C2C", width=w)

    # White pointer line, aimed at the lit light
    r0, r1 = kr * 0.86, kr * 0.34
    d.line([cx + r0 * math.cos(a_lit), cy + r0 * math.sin(a_lit), cx + r1 * math.cos(a_lit), cy + r1 * math.sin(a_lit)],
           fill="white", width=int(s * 0.022))
    for r in (r0, r1):  # rounded ends
        x, y, h = cx + r * math.cos(a_lit), cy + r * math.sin(a_lit), s * 0.011
        d.ellipse([x - h, y - h, x + h, y + h], fill="white")

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        draw_icon(size).save(OUT / name)
        print("wrote", OUT / name)


if __name__ == "__main__":
    main()
