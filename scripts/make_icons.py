"""Generate PWA icons (run once, committed output)."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

BG = (7, 10, 14, 255)
GRID = (30, 44, 58, 255)
ACCENT = (76, 194, 255, 255)
GREEN = (33, 208, 122, 255)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), BG)
    d = ImageDraw.Draw(img)

    pad = s * (0.22 if maskable else 0.1)
    inner = s - pad * 2

    # subtle grid
    step = inner / 6
    for i in range(7):
        x = pad + i * step
        y = pad + i * step
        d.line([(x, pad), (x, s - pad)], fill=GRID, width=max(1, scale))
        d.line([(pad, y), (s - pad, y)], fill=GRID, width=max(1, scale))

    # upward chart line
    pts = [
        (pad + inner * 0.02, pad + inner * 0.72),
        (pad + inner * 0.22, pad + inner * 0.52),
        (pad + inner * 0.40, pad + inner * 0.60),
        (pad + inner * 0.60, pad + inner * 0.30),
        (pad + inner * 0.78, pad + inner * 0.38),
        (pad + inner * 0.97, pad + inner * 0.12),
    ]
    width = max(2, round(s * 0.045))
    # gradient segments
    for i in range(len(pts) - 1):
        t = i / (len(pts) - 2)
        color = lerp(GREEN, ACCENT, t)
        d.line([pts[i], pts[i + 1]], fill=color + (255,), width=width, joint="curve")

    # end dot
    r = s * 0.035
    cx, cy = pts[-1]
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(234, 243, 251, 255))
    d.ellipse([cx - r * 0.45, cy - r * 0.45, cx + r * 0.45, cy + r * 0.45], fill=(76, 194, 255, 255))

    # soft inner border
    if not maskable:
        d.rounded_rectangle([scale, scale, s - scale, s - scale], radius=s * 0.22, outline=(30, 45, 60, 255), width=scale * 2)

    return img.resize((size, size), Image.LANCZOS)


for px in (192, 512):
    draw(px).save(OUT / f"icon-{px}.png")

draw(512, maskable=True).save(OUT / "maskable-512.png")
draw(180).save(OUT / "apple-touch-icon.png")
draw(32).save(OUT / "favicon-32.png")
print("icons written to", OUT)
