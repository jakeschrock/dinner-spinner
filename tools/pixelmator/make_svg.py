#!/usr/bin/env python3
"""Draw the Dinner Spinner screens as one layered SVG to open in Pixelmator Pro.

Every part is its own named layer (group), text stays real text in Jake's fonts.
Values come from the style picker choices in tools/style-picker/choices-2026-12-19.md.

Run:  /usr/bin/python3 tools/pixelmator/make_svg.py
Writes tools/pixelmator/dinner-spinner-mockup.svg next to this script.
"""
import math
import os
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "dinner-spinner-mockup.svg")

# ---------- colors (from the picker choices) ----------
PANEL = "#1F4EB4"
CREAM = "#EFE6D0"
INK = "#1A1A1A"
WHITE = "#FFFFFF"
BLACK = "#0E0E0E"
LED_ON = "#FF5242"


def mix(a, b, t):
    a = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join("%02X" % round(x + (y - x) * t) for x, y in zip(a, b))


MUTED = mix(PANEL, WHITE, .82)
LED_OFF = mix(LED_ON, "#000000", .72)
INSET = mix(PANEL, "#000000", .38)
RULE = WHITE  # drawn with opacity .72
TAB_OFF = "#B8B8B8"
RESULT_NAME = "#EFE6D0"
RESULT_KICK = "#D3DDF3"
RESULT_LABEL = "#D1D1D1"

# ---------- fonts ----------
CIUDAD = "Ciudad Nueva CAPS"
ANDALE = "Andale Mono"
HELV = "Helvetica Neue"
FONT_FILES = {
    CIUDAD: os.path.expanduser("~/Library/Fonts/Ciudad Nueva CAPS.ttf"),
    ANDALE: "/System/Library/Fonts/Supplemental/Andale Mono.ttf",
    HELV: "/System/Library/Fonts/HelveticaNeue.ttc",
}
FAMILY_CSS = {
    CIUDAD: "'Ciudad Nueva CAPS', 'CiudadNuevaCAPS', sans-serif",
    ANDALE: "'Andale Mono', 'AndaleMono', monospace",
    HELV: "'Helvetica Neue', Helvetica, Arial, sans-serif",
}
try:
    from PIL import ImageFont
    _cache = {}

    def text_w(s, font, size, ls=0.0):
        key = (font, size)
        if key not in _cache:
            _cache[key] = ImageFont.truetype(FONT_FILES[font], size * 4)
        return _cache[key].getlength(s) / 4 + ls * len(s)
except Exception:  # no Pillow: monospace guess
    def text_w(s, font, size, ls=0.0):
        return len(s) * size * (0.6 if font == ANDALE else 0.56) + ls * len(s)

# ---------- svg helpers ----------
_used = set()


def nid(name):
    """A unique id from a layer name (Pixelmator shows it as the layer name)."""
    base = "".join(c if c.isalnum() else "_" for c in name).strip("_") or "layer"
    n, i = base, 2
    while n in _used:
        n, i = "%s_%d" % (base, i), i + 1
    _used.add(n)
    return n


def g(name, *children, transform=None):
    t = ' transform="%s"' % transform if transform else ""
    return '<g id="%s" data-name="%s"%s>\n%s\n</g>' % (nid(name), escape(name, {'"': "&quot;"}), t, "\n".join(c for c in children if c))


def attrs(name, **kw):
    out = ['id="%s"' % nid(name), 'data-name="%s"' % escape(name, {'"': "&quot;"})]
    for k, v in kw.items():
        if v is None:
            continue
        out.append('%s="%s"' % (k.rstrip("_").replace("_", "-"), v))
    return " ".join(out)


def rect(name, x, y, w, h, fill="none", rx=0, stroke=None, sw=None, op=None, sop=None):
    return "<rect %s/>" % attrs(name, x=r2(x), y=r2(y), width=r2(w), height=r2(h), rx=rx or None,
                                fill=fill, stroke=stroke, stroke_width=sw, opacity=op, stroke_opacity=sop)


def circle(name, cx, cy, r, fill="none", stroke=None, sw=None, op=None):
    return "<circle %s/>" % attrs(name, cx=r2(cx), cy=r2(cy), r=r2(r), fill=fill, stroke=stroke, stroke_width=sw, opacity=op)


def path(name, d, fill="none", stroke=None, sw=None, sop=None, transform=None, cap=None):
    return "<path %s/>" % attrs(name, d=d, fill=fill, stroke=stroke, stroke_width=sw, stroke_opacity=sop,
                                transform=transform, stroke_linecap=cap, stroke_linejoin="round" if cap else None)


def r2(v):
    return ("%.2f" % v).rstrip("0").rstrip(".")


def text(name, s, x, y, font, size, fill=WHITE, ls=0.0, anchor="start", weight=None, italic=False, op=None):
    a = attrs(name, x=r2(x), y=r2(y), font_family=FAMILY_CSS[font], font_size=r2(size), fill=fill,
              letter_spacing=r2(ls) if ls else None, text_anchor=anchor if anchor != "start" else None,
              font_weight=weight, font_style="italic" if italic else None, opacity=op)
    # letter-spacing adds space after the last letter too; nudge centred text back
    if anchor == "middle" and ls:
        a = a.replace('x="%s"' % r2(x), 'x="%s"' % r2(x + ls / 2), 1)
    return "<text %s>%s</text>" % (a, escape(s))


# ---------- building blocks ----------
def led(name, cx, cy, on, size=8):
    r = size / 2
    parts = []
    if on:
        parts.append(circle("Glow", cx, cy, r + 6, fill="url(#ledGlow)"))
    parts.append(circle("Light", cx, cy, r - .5, fill=LED_ON if on else LED_OFF, stroke="#2A0A0A", sw=1))
    return g(name + (" (on)" if on else " (off)"), *parts)


def legend_box(name, x, y, w, h, label, children, label_font=ANDALE, label_size=12):
    """A ruled box with its label sitting in a gap in the top border."""
    ls = .16 * label_size
    tw = text_w(label, label_font, label_size, ls) - ls
    gap_l, gap_r = x + 14, x + 14 + 8 + tw + 8
    rr = 6
    d = ("M%s %s H%s A%s %s 0 0 1 %s %s V%s A%s %s 0 0 1 %s %s H%s A%s %s 0 0 1 %s %s V%s A%s %s 0 0 1 %s %s H%s"
         % (r2(gap_r), r2(y), r2(x + w - rr), rr, rr, r2(x + w), r2(y + rr), r2(y + h - rr), rr, rr, r2(x + w - rr), r2(y + h),
            r2(x + rr), rr, rr, r2(x), r2(y + h - rr), r2(y + rr), rr, rr, r2(x + rr), r2(y), r2(gap_l)))
    return g(name,
             path("Outline", d, stroke=RULE, sw=1, sop=.72),
             text("Label", label, x + 22, y + 4.3, label_font, label_size, ls=ls),
             *children)


def primary_btn(name, x, y, w, h, label, font=ANDALE, size=15, ls_em=.11):
    ls = ls_em * size
    return g(name,
             rect("Fill", x, y, w, h, fill=CREAM, rx=6),
             text("Label", label, x + w / 2, y + h / 2 + size * .36, font, size, fill=INK, ls=ls, anchor="middle"))


def ghost_btn(name, x, y, w, h, label, font=ANDALE, size=15, ls_em=.12):
    ls = ls_em * size
    return g(name,
             rect("Outline", x + .5, y + .5, w - 1, h - 1, rx=6, stroke=WHITE, sw=1),
             text("Label", label, x + w / 2, y + h / 2 + size * .36, font, size, ls=ls, anchor="middle"))


def ghost_w(label, font=ANDALE, size=15, ls_em=.12):
    return text_w(label, font, size, ls_em * size) + 36


SLIDERS = "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0"
CART = "M3 4h3l2.4 11h10l2-8H7M10.7 19.5a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0M18.2 19.5a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0"
PLUS = "M12 5v14M5 12h14"
GLOBE = "M20.5 12a8.5 8.5 0 1 1-17 0a8.5 8.5 0 1 1 17 0M3.5 12h17M12 3.5c3 3.5 3 13.5 0 17M12 3.5c-3 3.5-3 13.5 0 17"
LINK = "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"
SEARCH = "M18 11a7 7 0 1 1-14 0a7 7 0 1 1 14 0M20 20l-4-4"


def icon(name, d, x, y, size, color=WHITE, sw=1.8):
    s = size / 24
    return path(name, d, stroke=color, sw=r2(sw), transform="translate(%s %s) scale(%s)" % (r2(x), r2(y), r2(s)), cap="round")


def screen_base(ox):
    return [
        rect("Panel", ox, 0, 390, 844, fill=PANEL),
        g("Rack strips", rect("Left strip", ox, 0, 10, 844, fill=BLACK), rect("Right strip", ox + 380, 0, 10, 844, fill=BLACK)),
    ]


def tab_bar(ox, active):
    y0 = 760
    items = [rect("Bar", ox, y0, 390, 84, fill=BLACK), rect("Top line", ox, y0, 390, 1, fill="#2A2A2A")]
    for i, (key, label) in enumerate([("spin", "SPIN"), ("week", "WEEK"), ("meals", "MEALS"), ("sides", "SIDES")]):
        cx = ox + 24 + 85.5 * i + 42.75
        on = key == active
        items.append(g("Tab - " + label.title(),
                       led("LED", cx, 782, on),
                       text("Label", label, cx, 807, HELV, 12, fill=WHITE if on else TAB_OFF, ls=1.68, anchor="middle",
                            weight="600" if on else "500")))
    return g("Tab bar", *items)


def page_title(ox, label, right_parts, row_h=44):
    cy = 26 + row_h / 2
    return g("Top bar",
             text("Page title", label, ox + 24, cy + 10.5, ANDALE, 30, ls=4.8),
             *right_parts)


# ---------- screens ----------
CUIS = ['Pizza', 'Tacos', 'Sushi', 'Burgers', 'Thai', 'Chinese', 'BBQ', 'Italian', 'Indian', 'Ramen', 'Greek', 'Diner']


def spin_screen(ox, mode):
    cook = mode == "cook"
    out = []
    # top bar
    ds_w = text_w("DS", CIUDAD, 18, .72) + 20
    out.append(g("Top bar",
                 g("Logo box",
                   rect("Outline", ox + 25, 31, ds_w - 2, 34, rx=7, stroke=WHITE, sw=2),
                   text("Letters", "DS", ox + 24 + ds_w / 2, 54.5, CIUDAD, 18, ls=.72, anchor="middle")),
                 text("App name", "Dinner spinner", ox + 24 + ds_w + 12, 55, CIUDAD, 20, ls=1),
                 g("Customize button",
                   rect("Outline", ox + 322.5, 26.5, 43, 43, rx=6, stroke=RULE, sw=1, sop=.72),
                   icon("Sliders icon", SLIDERS, ox + 334, 38, 20))))
    # mode box
    mode_btns = []
    for i, (label, on) in enumerate([("COOK", cook), ("GO OUT", not cook)]):
        cx = ox + 24 + 8 + 81.5 + 163 * i
        mode_btns.append(g("Mode - " + label.title(), led("LED", cx, 115, on),
                           text("Label", label, cx, 146, ANDALE, 20, ls=.8, anchor="middle")))
    out.append(legend_box("Mode box", ox + 24.5, 94.5, 341, 68, "MODE", mode_btns))
    # knob and ring
    cx, cy, R = ox + 195, 345, 118 * 1.1
    ring = []
    if cook:
        lit = 1  # Lemon pasta is meal 3 of 24 -> light 2 of 12
        for i in range(12):
            a = math.radians(i * 30)
            ring.append(led("Light %d" % (i + 1), cx + R * math.sin(a), cy - R * math.cos(a), i == lit))
        pointer_deg = lit * 30
    else:
        win = 1
        for i, name in enumerate(CUIS):
            a = math.radians(i * 30)
            px, py = cx + R * math.sin(a), cy - R * math.cos(a)
            ring.append(g(name, led("LED", px, py - 8.6, i == win),
                          text("Name", name.upper(), px, py + 10, ANDALE, 12, fill=WHITE if i == win else MUTED, ls=.72, anchor="middle")))
        pointer_deg = win * 30
    out.append(g("Light ring" if cook else "Cuisine ring", *ring))
    k = 136
    out.append(g("Knob",
                 circle("Shadow", cx, cy + 8, k / 2 + 14, fill="url(#knobShadow)"),
                 circle("Outer ring (light)", cx, cy, k / 2 + 3.5, fill="#B9C2D8"),
                 circle("Outer ring (black)", cx, cy, k / 2 + 3, fill=BLACK),
                 circle("Knob face", cx, cy, k / 2, fill="url(#knobFace)"),
                 rect("Pointer line", cx - 2, cy - k / 2 + 10, 4, 32, fill=WHITE, rx=2) .replace("/>", ' transform="rotate(%d %s %s)"/>' % (pointer_deg, r2(cx), r2(cy))),
                 text("Knob text", "SPIN", cx, cy + 6, ANDALE, 18, ls=1.26, anchor="middle")))
    # result box (black display)
    bx, by, bw = ox + 24, 532, 342
    bh = 104 if cook else 112
    row_top = by + 12 + 18.2 + 6
    row_mid = row_top + (bh - 12 - 18.2 - 6 - 14) / 2
    res = [rect("Display", bx, by, bw, bh, fill=BLACK, rx=8, stroke="#2A2A2A", sw=1),
           rect("Inner shadow", bx + 1, by + 1, bw - 2, 10, fill="url(#innerShadow)", rx=7),
           text("Label", "Result:", bx + 16, by + 12 + 13.5, ANDALE, 13, fill=RESULT_LABEL, ls=2.08, weight="800"),
           led("LED", bx + 16 + 5, row_mid, True, size=10)]
    tx = bx + 16 + 10 + 14
    if cook:
        res.append(text("Result name", "Lemon Pasta", tx, row_mid + 9, ANDALE, 26, fill=RESULT_NAME, ls=-.26))
    else:
        res.append(text("Small line", "I'M CRAVING", tx, row_mid - 12, ANDALE, 12, fill=RESULT_KICK, ls=1.44, weight="600"))
        res.append(text("Result name", "Tacos", tx, row_mid + 17, ANDALE, 26, fill=RESULT_NAME, ls=-.26))
    out.append(g("Result box", *res))
    # buttons
    ay = by + bh + 14
    alt = "SIDES" if cook else "SKIP"
    go = "PLAN" if cook else "SEE MY PLACES"
    gw = ghost_w(alt)
    out.append(g("Buttons",
                 primary_btn("Main button", ox + 24, ay, 342 - 10 - gw, 48, go),
                 ghost_btn("Second button", ox + 366 - gw, ay, gw, 48, alt)))
    out.append(tab_bar(ox, "spin"))
    return screen_base(ox) + out


def pill(name, x, y, w, h, label=None, icon_d=None, icon_size=18):
    parts = [rect("Fill", x, y, w, h, fill=CREAM, rx=6)]
    if icon_d and label:
        tw = text_w(label, CIUDAD, 12, 1.44)
        start = x + (w - (icon_size + 8 + tw)) / 2
        parts.append(icon("Icon", icon_d, start, y + (h - icon_size) / 2, icon_size, color=INK))
        parts.append(text("Label", label, start + icon_size + 8, y + h / 2 + 4.3, CIUDAD, 12, fill=INK, ls=1.44))
    elif icon_d:
        parts.append(icon("Icon", icon_d, x + (w - icon_size) / 2, y + (h - icon_size) / 2, icon_size, color=INK, sw=2.2))
    else:
        parts.append(text("Label", label, x + w / 2, y + h / 2 + 4.3, CIUDAD, 12, fill=INK, ls=1.44, anchor="middle"))
    return g(name, *parts)


def week_screen(ox):
    out = []
    lw = text_w("LIST", CIUDAD, 12, 1.44) + 18 + 8 + 28
    out.append(page_title(ox, "THIS WEEK", [pill("List button", ox + 366 - lw, 26, lw, 44, "LIST", CART)]))
    days = [('SAT', '19', 'Sheet-Pan Chicken', 'with roasted broccoli', True), ('SUN', '20', 'Beef Chili', 'with cornbread', False),
            ('MON', '21', 'Eating Out', 'tacos · taqueria luna', False), ('TUE', '22', 'Lemon Pasta', 'with green salad', False),
            ('WED', '23', None, '', False), ('THU', '24', 'Fish Tacos', 'with lime slaw', False),
            ('FRI', '25', 'Eating Out', 'pizza · slice house', False)]
    x0, y0 = ox + 24, 96
    rows = []
    for i, (d, n, meal, sub, today) in enumerate(days):
        top = y0 + 15 + 60 * i
        parts = []
        if today:
            parts.append(rect("Today highlight", x0 + 1, top, 340, 60, fill=WHITE, op=.11))
        if i:
            parts.append(rect("Divider", x0 + 1, top, 340, 1, fill=WHITE, op=.26))
        parts.append(g("Day box",
                       rect("Outline", x0 + 14.5, top + 8.5, 43, 43, rx=6, stroke=RULE, sw=1, sop=.72),
                       text("Weekday", d, x0 + 36, top + 8 + 14.8, HELV, 10, ls=1.4, anchor="middle", weight="600"),
                       text("Date", n, x0 + 36, top + 8 + 32.5, HELV, 17, anchor="middle", weight="700")))
        tx = x0 + 14 + 44 + 14
        if meal is None:
            parts.append(text("Meal", "Nothing Planned", tx, top + 34.8, ANDALE, 16, fill=MUTED))
            pw = text_w("PICK", CIUDAD, 12, 1.44) + 28
            parts.append(pill("Pick button", x0 + 342 - 14 - pw, top + 12, pw, 36, "PICK"))
        else:
            parts.append(text("Meal", meal, tx, top + 25.2, ANDALE, 16))
            parts.append(text("Sides", sub, tx, top + 45.6, ANDALE, 13, fill=MUTED))
            if today:
                parts.append(led("Today light", x0 + 342 - 14 - 4.5, top + 30, True, size=9))
        rows.append(g("%s %s" % (d.title(), n), *parts))
    out.append(legend_box("Week box", x0 + .5, y0 + .5, 341, 15 + 420, "DEC 19 – 25", rows))
    out.append(tab_bar(ox, "week"))
    return screen_base(ox) + out


def list_screen(ox, title, count, placeholder, sorts, rows_data, tab):
    out = []
    out.append(page_title(ox, title, [pill("Add button", ox + 318, 26, 48, 48, icon_d=PLUS, icon_size=22)], row_h=48))
    out.append(g("Search box",
                 rect("Field", ox + 24.5, 90.5, 341, 47, fill=INSET, rx=6, stroke=WHITE, sw=1, sop=.5),
                 icon("Magnifier", SEARCH, ox + 38, 105, 18, color=MUTED, sw=2),
                 text("Placeholder", placeholder, ox + 66, 118.5, ANDALE, 13, fill=MUTED)))
    n = len(sorts)
    each = 330 / n
    sort_items = []
    for i, s in enumerate(sorts):
        cx = ox + 24 + 6 + each * i + each / 2
        sort_items.append(g("Sort - " + s.title(), led("LED", cx, 179, i == 0),
                            text("Label", s, cx, 201, ANDALE, 11, ls=1.1, anchor="middle")))
    out.append(legend_box("Sort box", ox + 24.5, 160.5, 341, 65, "SORT", sort_items))
    y0 = 248
    rows = []
    for i, (name, sub, planned) in enumerate(rows_data):
        top = y0 + 9 + 56 * i
        parts = []
        if i:
            parts.append(rect("Divider", ox + 25, top, 340, 1, fill=WHITE, op=.26))
        parts.append(text("Name", name, ox + 38, top + 23, ANDALE, 16))
        parts.append(text("Details", sub, ox + 38, top + 43.4, ANDALE, 13, fill=MUTED))
        if planned:
            tw = text_w(planned, HELV, 11, 1.54) - 1.54
            parts.append(g("Planned tag", led("LED", ox + 366 - 14 - tw - 8 - 4, top + 28, True),
                           text("Day", planned, ox + 366 - 14 - tw, top + 32, HELV, 11, ls=1.54, weight="600")))
        rows.append(g(name, *parts))
    out.append(legend_box("List box", ox + 24.5, y0 + .5, 341, 9 + 56 * len(rows_data), count, rows))
    fy = y0 + 9 + 56 * len(rows_data) + 2 + 14
    btns = []
    for i, (label, d) in enumerate([("FIND ONLINE", GLOBE), ("IMPORT LINK", LINK)]):
        bx = ox + 24 + 176 * i
        tw = text_w(label, ANDALE, 12, 1.2) - 1.2
        start = bx + (166 - 18 - 8 - tw) / 2
        btns.append(g(label.title() + " button",
                      rect("Outline", bx + .5, fy + .5, 165, 45, rx=6, stroke=RULE, sw=1, sop=.72),
                      icon("Icon", d, start, fy + 14, 18),
                      text("Label", label, start + 26, fy + 27.3, ANDALE, 12, ls=1.2)))
    out.append(g("Bottom buttons", *btns))
    out.append(tab_bar(ox, tab))
    return screen_base(ox) + out


def customize_screen(ox):
    out = [rect("Panel behind", ox, 0, 390, 844, fill=PANEL),
           rect("Dim", ox, 0, 390, 844, fill="#000000", op=.62)]
    top = 120
    sheet = [path("Sheet", "M%s %s V%s A16 16 0 0 1 %s %s H%s A16 16 0 0 1 %s %s V844 Z"
                  % (r2(ox), 844, top + 16, r2(ox + 16), top, r2(ox + 374), r2(ox + 390), top + 16), fill=PANEL),
             path("Top edge", "M%s %s A16 16 0 0 1 %s %s H%s A16 16 0 0 1 %s %s"
                  % (r2(ox + 1.5), top + 16, r2(ox + 17.5), top + 1.5, r2(ox + 372.5), r2(ox + 388.5), top + 16), stroke=BLACK, sw=3)]
    dw = text_w("DONE", ANDALE, 15, 1.65) + 36
    sheet.append(g("Sheet header",
                   text("Sheet title", "CUSTOMIZE WHEEL", ox + 18, top + 18 + 30, ANDALE, 20, ls=3.2),
                   primary_btn("Done button", ox + 372 - dw, top + 18, dw, 44, "DONE")))
    seg = []
    for i, (label, on) in enumerate([("ON THE WHEEL", True), ("MY PLACES", False)]):
        cx = ox + 18 + 6 + 84.5 + 169 * i
        seg.append(g(label.title(), led("LED", cx, top + 104, on), text("Label", label, cx, top + 129, ANDALE, 12, ls=1.44, anchor="middle")))
    sheet.append(legend_box("Section box", ox + 18.5, top + 83.5, 353, 66, "SECTION", seg))
    ly = top + 170
    sheet.append(g("Cuisines header",
                   text("Heading", "CUISINES", ox + 18, ly + 12, ANDALE, 12, ls=1.92),
                   text("Edit link", "Edit", ox + 372, ly + 12, ANDALE, 15, fill=CREAM, anchor="end")))
    rows = []
    for i, name in enumerate(CUIS[:9]):
        rt = ly + 24 + 50 * i
        on = name != "Sushi"
        parts = []
        if i:
            parts.append(rect("Divider", ox + 18, rt, 354, 1, fill=WHITE, op=.26))
        if on:
            parts.append(g("Checkbox (on)", rect("Box", ox + 20, rt + 14, 22, 22, fill=CREAM, rx=5),
                           path("Tick", "M%s %s l5 5 l9 -10" % (r2(ox + 25), r2(rt + 25)), stroke=INK, sw=2.4, cap="round")))
        else:
            parts.append(g("Checkbox (off)", rect("Box", ox + 20.5, rt + 14.5, 21, 21, rx=5, stroke=WHITE, sw=1, sop=.72)))
        parts.append(text("Name", name, ox + 54, rt + 30.5, ANDALE, 16, fill=WHITE if on else MUTED))
        rows.append(g(name, *parts))
    sheet.append(g("Cuisine list", *rows))
    fy = ly + 24 + 50 * 9 + 24
    sheet.append(text("Footnote", "Switch one off to leave it off the wheel for now.", ox + 18, fy, ANDALE, 11, fill=MUTED))
    out.append(g("Customize sheet", *sheet))
    out.append(g("Rack strips", rect("Left strip", ox, 0, 10, 844, fill=BLACK, op=.38), rect("Right strip", ox + 380, 0, 10, 844, fill=BLACK, op=.38)))
    return out


MEAL_ROWS = [('Beef Chili', 'beef · american · 1 hr', 'SUN'), ('Burgers', 'beef · american · 30 min', ''),
             ('Fish Tacos', 'seafood · mexican · 30 min', 'THU'), ('Lemon Pasta', 'vegetarian · italian · 25 min', 'TUE'),
             ('Pad Thai', 'chicken · thai · 30 min', ''), ('Sheet-Pan Chicken', 'chicken · american · 40 min', 'SAT'),
             ('Veg Curry', 'vegetarian · indian · 45 min', '')]
SIDE_ROWS = [('Coleslaw', 'salad · american', ''), ('Cornbread', 'bread · american', 'SUN'), ('Garlic Bread', 'bread · italian', ''),
             ('Green Salad', 'salad · goes with anything', 'TUE'), ('Mashed Potatoes', 'starch · american', ''),
             ('Rice Pilaf', 'starch · mediterranean', ''), ('Roasted Broccoli', 'veggie · goes with anything', 'SAT')]


def main():
    gap, margin, cap_h = 60, 60, 50
    screens = [
        ("1 Spin - Cook", lambda ox: spin_screen(ox, "cook")),
        ("2 Spin - Go out", lambda ox: spin_screen(ox, "out")),
        ("3 Customize wheel", customize_screen),
        ("4 Week", week_screen),
        ("5 Meals", lambda ox: list_screen(ox, "MY MEALS", "7 MEALS", "Search meals, or find a new recipe", ["A–Z", "CUISINE", "NEWEST"], MEAL_ROWS, "meals")),
        ("6 Sides", lambda ox: list_screen(ox, "SIDES", "7 SIDES", "Search sides, or find a new one", ["A–Z", "CUISINE", "TYPE", "MINE"], SIDE_ROWS, "sides")),
    ]
    W = margin * 2 + 390 * len(screens) + gap * (len(screens) - 1)
    H = margin + cap_h + 844 + margin
    groups, captions = [], []
    for i, (name, fn) in enumerate(screens):
        ox = margin + i * (390 + gap)
        captions.append(text("Caption " + name, name, ox, margin + 24, HELV, 22, fill="#1D1D1B", weight="600"))
        groups.append(g("Screen " + name, *fn(ox), transform="translate(0 %d)" % (margin + cap_h)))
    defs = """<defs>
<radialGradient id="knobFace" cx="35%" cy="28%" r="75%">
  <stop offset="0" stop-color="#3C3C3C"/><stop offset=".62" stop-color="#141414"/><stop offset="1" stop-color="#141414"/>
</radialGradient>
<radialGradient id="knobShadow">
  <stop offset=".7" stop-color="#000" stop-opacity=".4"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
</radialGradient>
<radialGradient id="ledGlow">
  <stop offset=".3" stop-color="#FF5242" stop-opacity=".85"/><stop offset="1" stop-color="#FF5242" stop-opacity="0"/>
</radialGradient>
<linearGradient id="innerShadow" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
</linearGradient>
</defs>"""
    svg = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">\n'
           '<title>Dinner Spinner mockup</title>\n%s\n%s\n%s\n%s\n</svg>\n'
           % (W, H, W, H, defs, rect("Background", 0, 0, W, H, fill="#EEEAE2"),
              g("Captions", *captions), "\n".join(groups)))
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(svg)
    print(OUT)


if __name__ == "__main__":
    main()
