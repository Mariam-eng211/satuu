"""Photo studio: background removal (open-source U2-Net model) and quality checks."""

import io
import os

import numpy as np
from PIL import Image, ImageFilter, ImageOps

PHOTO_MODEL = os.getenv("PHOTO_MODEL", "u2net")
_session = None


def load(data: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(data))
    return ImageOps.exif_transpose(img).convert("RGB")


def to_bytes(img: Image.Image, fmt: str = "JPEG") -> bytes:
    buf = io.BytesIO()
    img.save(buf, fmt, quality=92) if fmt == "JPEG" else img.save(buf, fmt)
    return buf.getvalue()


def remove_background(img: Image.Image) -> Image.Image:
    """Cut the product out. Returns RGBA. Downloads the model (~170 MB) on first use."""
    global _session
    from rembg import new_session, remove  # imported lazily: heavy

    if _session is None:
        _session = new_session(PHOTO_MODEL)
    return remove(img, session=_session)


def studio_shot(cutout: Image.Image, size: int = 2000, margin: float = 0.08,
                background=(255, 255, 255)) -> Image.Image:
    """Place the cut-out product centered on a square white background."""
    bbox = cutout.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    product = cutout.crop(bbox) if bbox else cutout
    inner = int(size * (1 - 2 * margin))
    product.thumbnail((inner, inner), Image.LANCZOS) if max(product.size) > inner else None
    if max(product.size) < inner:  # upscale small products to fill the frame
        scale = inner / max(product.size)
        product = product.resize((int(product.width * scale), int(product.height * scale)), Image.LANCZOS)
    canvas = Image.new("RGB", (size, size), background)
    # soft shadow under the product
    shadow = Image.new("L", product.size, 0)
    shadow.paste(product.getchannel("A").point(lambda a: 60 if a > 20 else 0))
    shadow = shadow.filter(ImageFilter.GaussianBlur(size // 80))
    x, y = (size - product.width) // 2, (size - product.height) // 2
    canvas.paste((205, 205, 205), (x + size // 120, y + size // 60), shadow)
    canvas.paste(product, (x, y), product.getchannel("A"))
    return canvas


def quality(img: Image.Image) -> dict:
    """Simple measurable photo checks. Returns metrics and plain-language problems."""
    gray = np.asarray(img.convert("L"), dtype=np.float32)
    brightness = float(gray.mean())
    contrast = float(gray.std())
    # sharpness: variance of the Laplacian on a resized copy
    small = np.asarray(img.convert("L").resize((512, max(1, int(512 * img.height / img.width)))), dtype=np.float32)
    lap = (-4 * small[1:-1, 1:-1] + small[:-2, 1:-1] + small[2:, 1:-1] + small[1:-1, :-2] + small[1:-1, 2:])
    sharpness = float(lap.var())
    short_side = min(img.size)

    problems = []
    if short_side < 1000:
        problems.append(f"Low resolution ({img.width}x{img.height}). Marketplaces recommend at least 1000 px "
                        "on the short side so buyers can zoom.")
    if brightness < 80:
        problems.append("Photo is dark. Shoot near a window in daylight.")
    elif brightness > 235:
        problems.append("Photo is overexposed. Move away from direct light.")
    if contrast < 25:
        problems.append("Photo looks flat. Use a plain background that contrasts with the product.")
    if sharpness < 60:
        problems.append("Photo may be blurry. Hold the phone steady and tap to focus on the product.")
    return {"width": img.width, "height": img.height, "brightness": round(brightness),
            "contrast": round(contrast), "sharpness": round(sharpness), "problems": problems}
