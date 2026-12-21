"""Severity estimate: what share of the leaf looks diseased.

This is plain image processing, not a trained model, and it never changes the
diagnosis. It runs only after the classifier has named a disease:

1. Leaf pixels are found by colour (HSV): green tissue, plus yellow, brown and
   dark spots that sit inside the leaf's outline. Grey or white backgrounds
   (low saturation) are left out, and small gaps in the outline are closed so
   dark lesions inside the leaf still count.
2. Affected pixels are the leaf pixels that are not healthy green: yellowing,
   brown or black lesions.
3. ``affected_percent`` = affected / leaf, and the level is
   mild (< MODERATE_FROM), moderate, or severe (>= SEVERE_FROM).

Healthy labels get no severity. The cut-offs follow the usual plant pathology
practice of grading by the share of leaf area with symptoms (for example the
Horsfall-Barratt scale groups 0-12% and 12-25% as low, 25-50% and above as high).

Set ``SEVERITY=0`` to turn it off.
"""

import io
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

USE_SEVERITY = os.environ.get("SEVERITY", "1") != "0"

MODERATE_FROM = 10.0  # percent of the leaf
SEVERE_FROM = 25.0
SIDE = 256  # the photo is shrunk to this before measuring

# Hue in degrees (0..360).
GREEN_HUE = (58.0, 170.0)
LESION_HUE = (0.0, 58.0)  # red-brown to yellow
MIN_SATURATION = 0.18  # below this a pixel is grey: background, unless it is a dark spot inside the leaf
DARK_VALUE = 0.22  # darker than this inside the leaf counts as a necrotic spot


def _hsv(rgb):
    """rgb uint8 HxWx3 -> (hue degrees, saturation 0..1, value 0..1)."""
    x = rgb.astype(np.float32) / 255.0
    r, g, b = x[..., 0], x[..., 1], x[..., 2]
    mx, mn = x.max(axis=-1), x.min(axis=-1)
    d = mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0.0)
    h = np.zeros_like(mx)
    nz = d > 1e-6
    rm = nz & (mx == r)
    gm = nz & (mx == g) & ~rm
    bm = nz & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    return h * 60.0, s, mx


def _close(mask, size):
    """Morphological closing (dilate then erode) with a size x size square, via PIL."""
    img = Image.fromarray((mask * 255).astype(np.uint8))
    img = img.filter(ImageFilter.MaxFilter(size)).filter(ImageFilter.MinFilter(size))
    return np.asarray(img) > 127


def _fill_holes(mask):
    """Fill areas enclosed by the mask (dark lesions in the middle of a leaf)."""
    img = Image.fromarray(np.where(mask, 255, 0).astype(np.uint8))
    w, h = img.size
    padded = Image.new("L", (w + 2, h + 2), 0)
    padded.paste(img, (1, 1))
    ImageDraw.floodfill(padded, (0, 0), 128, thresh=0)
    outside = np.asarray(padded)[1:-1, 1:-1] == 128
    return ~outside


def leaf_masks(image_bytes):
    """Masks of the photo (shrunk to SIDE): ``leaf`` and ``affected`` (diseased tissue inside it),
    plus ``hue`` and ``value`` per pixel. None if no leaf is found. Also used by explain.py."""
    with Image.open(io.BytesIO(image_bytes)) as image:
        photo = ImageOps.exif_transpose(image).convert("RGB")
    photo.thumbnail((SIDE, SIDE), Image.BILINEAR)
    rgb = np.asarray(photo.filter(ImageFilter.MedianFilter(3)))
    h, s, v = _hsv(rgb)

    coloured = s >= MIN_SATURATION
    green = coloured & (h >= GREEN_HUE[0]) & (h < GREEN_HUE[1]) & (v > DARK_VALUE)
    lesion_colour = coloured & (((h >= LESION_HUE[0]) & (h < LESION_HUE[1])) | (h >= 330.0)) & (v > 0.12)
    dark = v <= DARK_VALUE

    # The leaf: green and lesion-coloured tissue, gaps closed, enclosed spots filled.
    leaf = _fill_holes(_close(green | lesion_colour, 7))
    leaf &= green | lesion_colour | dark  # drop grey background that closing pulled in
    leaf_px = int(leaf.sum())
    if leaf_px < 0.04 * leaf.size:
        return None

    # Yellow/brown pixels only count where healthy green is nearby (inside the leaf),
    # so a brown table or soil around the leaf is not read as disease.
    near_green = _dilate(green, 15)
    affected = leaf & ~green & near_green & (lesion_colour | dark)
    leaf = leaf & (green | affected)
    leaf_px = int(leaf.sum())
    if leaf_px < 0.04 * leaf.size:
        return None
    return {"leaf": leaf, "affected": affected, "hue": h, "value": v}


def measure(image_bytes):
    """(affected_percent, leaf_fraction_of_photo) for a photo, or None if no leaf is found."""
    masks = leaf_masks(image_bytes)
    if masks is None:
        return None
    leaf, affected = masks["leaf"], masks["affected"]
    leaf_px = int(leaf.sum())
    return 100.0 * float(affected.sum()) / leaf_px, leaf_px / leaf.size


def _dilate(mask, size):
    """Grow the mask by about size/2 pixels (done at quarter size: a big MaxFilter is slow)."""
    img = Image.fromarray((mask * 255).astype(np.uint8))
    w, h = img.size
    small = img.resize((max(1, w // 4), max(1, h // 4)), Image.BILINEAR)
    k = max(3, (size // 4) | 1)
    grown = small.filter(ImageFilter.MaxFilter(k)).resize((w, h), Image.BILINEAR)
    return np.asarray(grown) > 40


def level_for(percent):
    if percent >= SEVERE_FROM:
        return "severe"
    if percent >= MODERATE_FROM:
        return "moderate"
    return "mild"


def severity_for(image_bytes, label):
    """The ``severity`` field of a /diagnose answer, or None (healthy, off, no leaf found, or it failed)."""
    if not USE_SEVERITY or label.lower().endswith("healthy"):
        return None
    try:
        result = measure(image_bytes)
    except Exception:  # A missing estimate must never fail a diagnosis.
        return None
    if result is None:
        return None
    percent, _ = result
    percent = round(min(max(percent, 0.0), 100.0), 1)
    return {"level": level_for(percent), "affected_percent": percent, "method": "colour-segmentation"}
