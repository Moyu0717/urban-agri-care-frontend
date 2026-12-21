"""What to change in the next photo, when the app asks for a retake instead of guessing.

:func:`retake_tips` looks at the photo (brightness, sharpness, how much of it is leaf) and at why the model
would not answer, and returns short tip codes, most useful first. The app words them in English or Bahasa
Melayu; :data:`TIP_TEXT` is the English wording for older app builds and for the API docs.
"""

import io

import numpy as np
from PIL import Image, ImageFilter, ImageOps

import severity

TIP_TEXT = {
    "too_dark": "The photo is too dark. Move into daylight or turn on a light (no flash).",
    "too_bright": "The photo is too bright or washed out. Step out of direct sun or shade the leaf.",
    "blurry": "The photo is blurry. Hold the phone still and tap the leaf to focus.",
    "leaf_too_small": "The leaf is too small in the photo. Move closer so one leaf fills most of the frame.",
    "one_leaf_plain_background": "Photograph one leaf on a plain background (a sheet of paper or your hand) so nothing else confuses the AI.",
    "show_whole_leaf": "Show the whole leaf, with its edge and tip, so the plant type is clear.",
    "closest_spots": "Photograph the side of the leaf with the clearest spots, close up.",
}


def photo_tips(image_bytes):
    """Tips about the photo itself: too dark, too bright, blurry or the leaf too small."""
    tips = []
    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            photo = ImageOps.exif_transpose(image).convert("L")
        photo.thumbnail((256, 256))
        grey = np.asarray(photo, dtype=np.float32)
        mean = float(grey.mean())
        if mean < 60:
            tips.append("too_dark")
        elif mean > 215 or float((grey > 250).mean()) > 0.25:
            tips.append("too_bright")
        edges = np.asarray(photo.filter(ImageFilter.FIND_EDGES), dtype=np.float32)
        if float(edges.var()) < 60:
            tips.append("blurry")
        masks = severity.leaf_masks(image_bytes)
        if masks is None or float(masks["leaf"].mean()) < 0.2:
            tips.append("leaf_too_small")
    except Exception:  # Tips are a help only; never fail the answer.
        return []
    return tips


def retake_tips(image_bytes, reason="low_confidence"):
    """Tip codes for a retake, most useful first (at most 3)."""
    tips = photo_tips(image_bytes)
    if reason in ("crop_disagrees", "plant_mismatch"):
        tips.append("show_whole_leaf")
    tips += ["one_leaf_plain_background", "closest_spots"]
    seen = []
    for tip in tips:
        if tip not in seen:
            seen.append(tip)
    return seen[:3]
