"""Plain facts about *why* the model gave its answer, for the app's "Why the AI thinks so" card.

It reads two things that already exist after a diagnosis and changes neither:

* the Grad-CAM grid from ``heatmap.py`` (7x7, 0..1: where the model looked), and
* the leaf and damaged-tissue masks from ``severity.py`` (colour analysis of the photo).

From them it measures:

``focus_area``
    Where in the photo the model looked hardest: ``top-left`` ... ``center`` ... ``bottom-right``.
``focus_spread``
    ``focused`` (one small patch), ``medium`` or ``wide`` (much of the photo).
``on_leaf_percent``
    Share of the strongly looked-at area that is leaf (the rest is background).
``on_symptoms_percent``
    Share of the strongly looked-at area that shows damaged tissue (yellow, brown or dark).
``symptom_colour``
    The main colour of that damaged tissue: ``yellow``, ``brown`` or ``dark`` (None if there is none).

The app turns these facts into sentences in English or Bahasa Melayu, so no text is built here.
Every failure returns None: a missing explanation must never fail a diagnosis.
"""

import os

import numpy as np

import severity

USE_EXPLANATION = os.environ.get("EXPLANATION", "1") != "0"

# A grid cell counts as "strongly looked at" from this Grad-CAM value up.
HOT = 0.5
# A cell counts as showing symptoms when at least this share of its leaf pixels is damaged.
SYMPTOM_CELL = 0.05

_ROWS = ("top", "middle", "bottom")
_COLS = ("left", "center", "right")


def _area(row, col, size):
    """Name of the third of the photo a grid cell sits in, e.g. "top-left" or "center"."""
    r = _ROWS[min(2, row * 3 // size)]
    c = _COLS[min(2, col * 3 // size)]
    if r == "middle":
        return "center" if c == "center" else c
    return r if c == "center" else f"{r}-{c}"


def _cell_shares(mask, size):
    """Share of True pixels in each cell of a size x size grid laid over the mask."""
    h, w = mask.shape
    rows = np.linspace(0, h, size + 1).astype(int)
    cols = np.linspace(0, w, size + 1).astype(int)
    out = np.zeros((size, size), dtype=np.float32)
    for i in range(size):
        for j in range(size):
            cell = mask[rows[i]:rows[i + 1], cols[j]:cols[j + 1]]
            out[i, j] = float(cell.mean()) if cell.size else 0.0
    return out, rows, cols


def _symptom_colour(masks, hot_pixels):
    """Main colour of the damaged tissue inside the hot cells."""
    damaged = masks["affected"] & hot_pixels
    if int(damaged.sum()) < 20:
        return None
    hue = masks["hue"][damaged]
    value = masks["value"][damaged]
    dark = float((value <= severity.DARK_VALUE).mean())
    if dark >= 0.4:
        return "dark"
    # Yellow tissue sits at hue ~40-58 degrees, brown/red-brown below it.
    yellow = float(((hue >= 38.0) & (hue < 58.0)).mean())
    return "yellow" if yellow >= 0.5 else "brown"


def explain(image_bytes, grid):
    """The ``explanation`` facts for one photo and its Grad-CAM grid (list of lists), or None."""
    cam = np.asarray(grid, dtype=np.float32)
    if cam.ndim != 2 or cam.shape[0] != cam.shape[1] or cam.size == 0 or float(cam.max()) <= 0:
        return None
    size = cam.shape[0]
    row, col = (int(x) for x in np.unravel_index(int(cam.argmax()), cam.shape))
    hot = cam >= HOT
    spread = float(hot.mean())
    facts = {
        "focus_area": _area(row, col, size),
        "focus_spread": "focused" if spread <= 0.15 else "wide" if spread >= 0.4 else "medium",
        "on_leaf_percent": None,
        "on_symptoms_percent": None,
        "symptom_colour": None,
    }

    masks = severity.leaf_masks(image_bytes)
    if masks is None:
        return facts
    leaf_share, rows, cols = _cell_shares(masks["leaf"], size)
    damaged_share, _, _ = _cell_shares(masks["affected"], size)
    weights = cam * hot
    total = float(weights.sum())
    if total <= 0:
        return facts
    on_leaf = float((weights * (leaf_share >= 0.5)).sum()) / total
    symptom_cells = damaged_share >= SYMPTOM_CELL * np.maximum(leaf_share, 1e-6)
    on_symptoms = float((weights * (symptom_cells & (leaf_share > 0.05))).sum()) / total

    hot_pixels = np.zeros_like(masks["leaf"])
    for i in range(size):
        for j in range(size):
            if hot[i, j]:
                hot_pixels[rows[i]:rows[i + 1], cols[j]:cols[j + 1]] = True

    facts.update(
        on_leaf_percent=round(100 * on_leaf, 1),
        on_symptoms_percent=round(100 * on_symptoms, 1),
        symptom_colour=_symptom_colour(masks, hot_pixels),
    )
    return facts


def explanation_for(image_bytes, heatmap):
    """The ``explanation`` field of a /diagnose answer (needs the heatmap's grid), or None."""
    if not USE_EXPLANATION or not heatmap or not heatmap.get("grid"):
        return None
    try:
        return explain(image_bytes, heatmap["grid"])
    except Exception:  # A missing explanation must never fail a diagnosis.
        return None
