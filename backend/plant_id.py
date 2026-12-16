"""Name the plant of a leaf the trained models do not support.

When the leaf checks in ``classifier.py`` decide a photo shows a leaf, but not
one of the 26 supported classes, the API calls :func:`identify_plant` to tell
the user which plant it is. Only the name is returned: no disease, no care.
Photos of the 26 supported classes never reach this module.

It asks Pl@ntNet (https://my.plantnet.org), a plant identification service that
is free up to 500 identifications a day. Settings:

* ``PLANTNET_API_KEY``: required. Without it the feature is off and the API
  keeps the plain "not one of the plants we support" message.
* ``IDENTIFY_OTHER_LEAVES=0``: turns the feature off.
* ``PLANTNET_TIMEOUT_SECONDS``: how long to wait for Pl@ntNet (default 15).

Every failure (no key, timeout, quota used up, a bad answer) returns ``None``;
the caller then falls back to the old message.
"""

import io
import logging
import os

import httpx
from PIL import Image, ImageOps

log = logging.getLogger(__name__)

PLANTNET_URL = "https://my-api.plantnet.org/v2/identify/all"
TIMEOUT_SECONDS = float(os.environ.get("PLANTNET_TIMEOUT_SECONDS", "15"))
MAX_SIDE = 1280  # Pl@ntNet scales the smaller side to 1280 px anyway.

# Below this score Pl@ntNet is only guessing, so no name is shown.
MIN_SCORE = float(os.environ.get("PLANTNET_MIN_SCORE", "0.10"))
MIN_ALTERNATIVE_SCORE = 0.05


def enabled():
    return bool(os.environ.get("PLANTNET_API_KEY")) and os.environ.get("IDENTIFY_OTHER_LEAVES", "1") != "0"


def _jpeg(image_bytes):
    with Image.open(io.BytesIO(image_bytes)) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        if min(image.size) > MAX_SIDE:
            scale = MAX_SIDE / min(image.size)
            image = image.resize((round(image.width * scale), round(image.height * scale)), Image.BILINEAR)
        buf = io.BytesIO()
        image.save(buf, "JPEG", quality=90)
    return buf.getvalue()


def _confidence(score):
    return "high" if score >= 0.6 else "medium" if score >= 0.3 else "low"


def _names(result):
    species = result.get("species") or {}
    scientific = (species.get("scientificNameWithoutAuthor") or "").strip()
    commons = [n.strip() for n in species.get("commonNames") or [] if isinstance(n, str) and n.strip()]
    name = commons[0] if commons else scientific
    return name[:1].upper() + name[1:], scientific


def parse_response(data):
    """A Pl@ntNet /v2/identify answer -> our small dict, or None."""
    results = data.get("results") if isinstance(data, dict) else None
    if not results or not isinstance(results[0], dict):
        return None
    best = results[0]
    score = float(best.get("score") or 0.0)
    # Every name in the top answers, so the API can spot one of our own crops
    # even when Pl@ntNet ranks it second or third.
    candidates = " | ".join(
        " ".join([(r.get("species") or {}).get("scientificNameWithoutAuthor") or ""]
                 + [n for n in (r.get("species") or {}).get("commonNames") or [] if isinstance(n, str)])
        for r in results[:3] if isinstance(r, dict)
    )
    species = best.get("species") or {}
    scientific = (species.get("scientificNameWithoutAuthor") or "").strip()
    common_names = [n.strip() for n in species.get("commonNames") or [] if isinstance(n, str) and n.strip()]
    if score < MIN_SCORE or not (common_names or scientific):
        return {"is_leaf": True, "common_name": "", "scientific_name": "", "confidence": "low", "score": score,
                "candidates": candidates}
    name, _ = _names(best)
    # Pl@ntNet's next guesses, shown when it is not sure of the first one.
    alternatives = []
    for r in results[1:3]:
        if not isinstance(r, dict) or float(r.get("score") or 0.0) < MIN_ALTERNATIVE_SCORE:
            continue
        alt_name, alt_scientific = _names(r)
        if alt_name and alt_name != name:
            alternatives.append({"common_name": alt_name, "scientific_name": alt_scientific,
                                 "score": round(float(r["score"]), 4)})
    return {
        "is_leaf": True,
        "common_name": name,
        "alternatives": alternatives,
        "scientific_name": scientific,
        "family": ((species.get("family") or {}).get("scientificNameWithoutAuthor") or "").strip(),
        "confidence": _confidence(score),
        "score": round(score, 4),
        "candidates": candidates,
    }


def identify_plant(image_bytes):
    """Name the plant in a leaf photo.

    Returns ``{"is_leaf", "common_name", "scientific_name", "family",
    "confidence", "score", "source"}``; ``is_leaf`` is False when Pl@ntNet says
    the photo is not a plant at all. Returns ``None`` when the feature is off or
    Pl@ntNet could not be asked.
    """
    if not enabled():
        return None
    try:
        jpeg = _jpeg(image_bytes)
        response = httpx.post(
            PLANTNET_URL,
            params={
                "api-key": os.environ["PLANTNET_API_KEY"],
                "lang": "en",
                "nb-results": 3,
                "include-related-images": "false",
            },
            files=[("images", ("leaf.jpg", jpeg, "image/jpeg"))],
            data={"organs": "leaf"},
            timeout=TIMEOUT_SECONDS,
        )
    except Exception as error:  # noqa: BLE001 - any failure falls back to the old message
        log.warning("Pl@ntNet request failed: %s", type(error).__name__)
        return None

    if response.status_code == 404:  # "Species not found": Pl@ntNet sees no plant.
        return {"is_leaf": False, "common_name": "", "scientific_name": "", "confidence": "low",
                "score": 0.0, "source": "plantnet"}
    if response.status_code != 200:
        # 401/403: bad key; 429: today's free quota is used up.
        log.warning("Pl@ntNet answered HTTP %s", response.status_code)
        return None
    try:
        answer = parse_response(response.json())
    except ValueError:
        answer = None
    if answer is None:
        return None
    answer["source"] = "plantnet"
    return answer
