"""Write a JavaScript file listing the font families installed on this Mac.
Usage: python3 make_font_list.py /path/to/fonts.js"""
import json
import subprocess
import sys

raw = subprocess.run(["system_profiler", "SPFontsDataType", "-json"], capture_output=True, text=True, check=True).stdout
families = set()
for font in json.loads(raw).get("SPFontsDataType", []):
    for face in font.get("typefaces", []):
        name = face.get("family")
        if name and not name.startswith("."):  # names starting with "." are private system fonts
            families.add(name)
ordered = sorted(families, key=str.lower)
with open(sys.argv[1], "w", encoding="utf-8") as out:
    out.write("window.MAC_FONTS = " + json.dumps(ordered, ensure_ascii=False) + ";\n")
print(f"{len(ordered)} font families written to {sys.argv[1]}")
