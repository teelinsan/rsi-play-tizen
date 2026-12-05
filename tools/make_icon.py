"""Draws app/icon.png: white "RSI" on a red rounded square (personal-use app icon)."""
from PIL import Image, ImageDraw, ImageFont

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=96, fill=(226, 0, 26, 255))
font = None
for path in ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc"]:
    try:
        font = ImageFont.truetype(path, 200)
        break
    except OSError:
        pass
text = "RSI"
box = d.textbbox((0, 0), text, font=font)
w, h = box[2] - box[0], box[3] - box[1]
d.text(((S - w) / 2 - box[0], (S - h) / 2 - box[1] - 30), text, font=font, fill="white")
small = ImageFont.truetype(font.path, 64) if font else None
box = d.textbbox((0, 0), "Play", font=small)
d.text(((S - (box[2] - box[0])) / 2 - box[0], 345), "Play", font=small, fill=(255, 255, 255, 220))
img.save("app/icon.png")
