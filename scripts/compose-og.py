#!/usr/bin/env python3
from PIL import Image, ImageDraw, ImageFont

HERO = "/opt/cursor/artifacts/roadster-hero-v3.png"
OUT = "public/og-buildbench-car.png"

hero = Image.open(HERO).convert("RGBA")
# Crop the car from the studio hero and place it on the OG card.
w, h = hero.size
crop = hero.crop((int(w * 0.18), int(h * 0.28), int(w * 0.86), int(h * 0.78)))
crop.thumbnail((520, 340), Image.Resampling.LANCZOS)

card = Image.new("RGB", (1200, 630), "#FFFFFF")
draw = ImageDraw.Draw(card)

def font(size, bold=False):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    if bold:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()

draw.text((64, 48), "Multi Potato Heads", fill="#666D75", font=font(22, bold=True))
draw.text((64, 214), "Interactive Workbench · No. 1", fill="#2F6690", font=font(26))
draw.text((64, 258), "How to Build a Car", fill="#111315", font=font(54))
draw.text((64, 340), "Assemble 20 wooden and brass parts,", fill="#4E555E", font=font(24, bold=True))
draw.text((64, 374), "then take the roadster onto the desk.", fill="#4E555E", font=font(24, bold=True))
draw.line((64, 548, 1136, 548), fill="#D6D9DE", width=1)
draw.text((860, 566), "buildbench.nightlab.dev →", fill="#111315", font=font(22, bold=True))

card.paste(crop, (660, 168), crop)
card.save(OUT, "PNG")
print(f"wrote {OUT}")
