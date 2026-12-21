
import io
import json
import re
from pathlib import Path
import os
from openai import OpenAI
from typing import List, Literal, Optional

from pydantic import BaseModel, Field
from dotenv import load_dotenv

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError

from services import (
    DiagnosisUnavailableError,
    InvalidPredictionError,
    LowQualityImageError,
    NotSureError,
    UnsupportedLeafError,
    diagnose_image,
)
from classifier import NOT_A_LEAF_MESSAGE, NOT_SURE_MESSAGE, UNSUPPORTED_LEAF_MESSAGE
from plant_id import identify_plant
from heatmap import heatmap_for
from severity import severity_for
from explain import explanation_for
from retake import TIP_TEXT, photo_tips, retake_tips
import classifier
import leaf_topic

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
TREATMENTS_FILE = BASE_DIR / "treatments.json"

app = FastAPI(title="Urban Agri-Care API")


@app.on_event("startup")
def load_vision_model():
    # Load TensorFlow and the models before the first /diagnose request,
    # so the first scan does not wait for them. Set WARM_UP_MODEL=0 to skip.
    if os.environ.get("WARM_UP_MODEL", "1") != "0":
        from classifier import warm_up
        warm_up()

# Development configuration.
# Restrict origins before production deployment.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


def load_treatments():
    with open(TREATMENTS_FILE, "r", encoding="utf-8") as file:
        return json.load(file)


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "Urban Agri-Care API"
    }


@app.get("/treatments")
def list_treatments():
    treatments = load_treatments()

    return {
        "count": len(treatments),
        "treatments": [
            {
                "label": label,
                "crop": record.get("crop"),
                "disease": record.get("disease")
            }
            for label, record in treatments.items()
        ]
    }


@app.get("/treatments/{label}")
def get_treatment(label: str):
    treatments = load_treatments()
    treatment = treatments.get(label)

    if treatment is None:
        raise HTTPException(
            status_code=404,
            detail="No treatment record found for this label."
        )

    return {
        "label": label,
        "treatment": treatment
    }


async def read_upload(file: UploadFile) -> bytes:
    """The bytes of an uploaded photo, after the type, size and "is it an image" checks."""
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Upload a JPEG, PNG or WebP image."
        )

    image_bytes = await file.read()

    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image is empty."
        )

    if len(image_bytes) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image must be 10 MB or smaller."
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            image.verify()
    except (
        UnidentifiedImageError,
        OSError,
        Image.DecompressionBombError
    ):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image."
        ) from None
    return image_bytes


def second_opinion(top):
    """The model's two best guesses, for a photo it was not sure about."""
    return [
        {"label": item["label"], "confidence": float(item["confidence"])}
        for item in (top or [])[:2]
        if isinstance(item, dict) and isinstance(item.get("label"), str)
    ]


@app.post("/diagnose")
async def diagnose_leaf(
    file: UploadFile = File(...),
    source: str = Query("camera"),
):
    image_bytes = await read_upload(file)
    # A gallery photo can't be retaken: answer it like before the strict answer policy, and when even that
    # isn't sure, offer the best guesses instead of retake tips.
    gallery = source == "gallery"

    try:
        diagnosis = diagnose_image(image_bytes, strict=False) if gallery else diagnose_image(image_bytes)
    except UnsupportedLeafError as error:
        # A leaf, but not of a plant we diagnose: try to at least name it.
        return await unsupported_leaf_response(image_bytes, str(error))
    except NotSureError as error:
        # Same 422 and message as before; the two best guesses (second opinion) and retake tips come with it.
        return await not_sure_response(image_bytes, error, gallery=gallery)
    except LowQualityImageError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error)
        ) from error
    except DiagnosisUnavailableError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error)
        ) from error
    except InvalidPredictionError as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        ) from error
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="The image could not be processed."
        ) from None

    label = diagnosis["label"]

    # 5. Pl@ntNet must not name a different plant (the answer policy). Real-world photos of one crop can look
    # like another crop to our model; a disease answer for the wrong plant is never given.
    mismatch = await plant_mismatch(image_bytes, label, strict=not gallery)
    if mismatch is not None:
        return mismatch

    treatments = load_treatments()
    treatment = treatments.get(label)

    # Where the model looked (Grad-CAM). None when turned off or if it fails.
    heatmap = await run_in_threadpool(heatmap_for, image_bytes, label)
    # Share of the leaf that looks diseased (None for healthy leaves or if it fails).
    severity = await run_in_threadpool(severity_for, image_bytes, label)
    # Plain facts about why: where the model looked and whether that is on the spots (explain.py).
    explanation = await run_in_threadpool(explanation_for, image_bytes, heatmap)

    return {
        "success": True,
        "heatmap": heatmap,
        "severity": severity,
        "explanation": explanation,
        # The model's best guesses (the first is `label`), for the second opinion card.
        "top_predictions": second_opinion_list(diagnosis),
        "label": label,
        "confidence": diagnosis["confidence"],
        "model_version": diagnosis["model_version"],
        "treatment": treatment,
        "treatment_available": treatment is not None,
        "message": (
            "Diagnosis completed."
            if treatment is not None
            else "No treatment record is available for this label."
        )
    }
    


GALLERY_NOT_SURE_MESSAGE = ("The AI isn't sure about this photo. If you know which of its best guesses is right, "
                            "pick it, or choose another photo.")


async def not_sure_response(image_bytes, error, plant_name=None, gallery=False):
    if gallery:
        # Gallery photos can't be retaken: no retake tips, always the best guesses.
        return JSONResponse(status_code=422, content={
            "detail": GALLERY_NOT_SURE_MESSAGE, "supported": True, "reason": getattr(error, "reason", "low_confidence"),
            "second_opinion": second_opinion(error.top), "retake_tips": [], "retake_tip_text": [],
            **({"detail": f"This looks like a {plant_name} leaf, not the plant the AI first guessed. Try another photo of the leaf."} if plant_name else {}),
            **({"plant_name": plant_name} if plant_name else {}),
        })
    tips = await run_in_threadpool(retake_tips, image_bytes, getattr(error, "reason", "low_confidence"))
    detail = str(error)
    if plant_name:
        detail = (f"This looks like a {plant_name} leaf, but the photo isn't clear enough to tell its condition. "
                  "Please retake it in good light, close to one leaf.")
    return JSONResponse(
        status_code=422,
        content={
            "detail": detail,
            "supported": True,
            "reason": getattr(error, "reason", "low_confidence"),
            "second_opinion": second_opinion(error.top) if getattr(error, "reason", "") == "low_confidence" else [],
            "retake_tips": tips,
            "retake_tip_text": [TIP_TEXT[t] for t in tips],
            **({"plant_name": plant_name} if plant_name else {}),
        },
    )


# Our crops by the words Pl@ntNet uses for them. Chilli and bell pepper are both Capsicum, so one group.
CROP_GROUPS = {
    "capsicum": re.compile(r"\b(chil+i|chile|cayenne|bell pepper|sweet pepper|pepper|capsicum)\b", re.I),
    "tomato": re.compile(r"\b(tomato|solanum lycopersicum)\b", re.I),
    "potato": re.compile(r"\b(potato|solanum tuberosum)\b", re.I),
    "rice": re.compile(r"\b(rice|paddy|oryza)\b", re.I),
}
LABEL_GROUP = {"Chilli": "capsicum", "Pepper,_bell": "capsicum", "Tomato": "tomato", "Potato": "potato", "Rice": "rice"}


def plantnet_group(plant):
    """Our crop group that Pl@ntNet's best answer names, "" for another plant, None if it named nothing."""
    if not plant or not plant.get("common_name"):
        return None
    names = f"{plant['common_name']} {plant.get('scientific_name', '')}"
    for group, words in CROP_GROUPS.items():
        if words.search(names):
            return group
    return ""


async def plant_mismatch(image_bytes, label, strict=True):
    """A 422 when Pl@ntNet names a different plant than the disease answer, else None.

    Only with ``verify_crop_with_plantnet`` and a Pl@ntNet key. Without them, chilli and bell pepper answers
    (``capsicum_needs_plantnet``) are not given, because real tomato, potato and pepper photos were mostly
    misread as chilli in tests.
    """
    policy = classifier.answer_policy() if classifier.USE_LEAF_CHECKS else {}
    if not policy.get("verify_crop_with_plantnet"):
        return None
    group = LABEL_GROUP.get(label.split("___", 1)[0])
    # Gallery photos (strict=False): only a clear "this is another plant" from Pl@ntNet stops the answer.
    capsicum_strict = strict and bool(policy.get("capsicum_needs_plantnet")) and group == "capsicum"
    plant = await run_in_threadpool(identify_plant, image_bytes)
    if plant is None:  # No key, quota used up or Pl@ntNet failed.
        if capsicum_strict:
            return await not_sure_response(image_bytes, NotSureError(NOT_SURE_MESSAGE, [], reason="plant_mismatch"))
        return None
    if not plant["is_leaf"]:
        return JSONResponse(status_code=422, content={"detail": NOT_A_LEAF_MESSAGE, "supported": False})
    named = plantnet_group(plant)
    if named is None:
        return (await not_sure_response(image_bytes, NotSureError(NOT_SURE_MESSAGE, [], reason="plant_mismatch"))
                if capsicum_strict else None)
    if named == group:
        return None
    if named and named != group and not strict:
        # Gallery photo: the leaf checks already passed, and Pl@ntNet often mixes up tomato and potato leaves
        # (both Solanum), so the disease model's own answer stands (as it did before the strict policy).
        return None
    if named and named != group:
        # Pl@ntNet sees another of our crops: name it, ask for a clearer photo, never give the other crop's disease.
        return await not_sure_response(image_bytes, NotSureError(NOT_SURE_MESSAGE, [], reason="plant_mismatch"),
                                       plant_name=named if named != "capsicum" else "chilli or pepper", gallery=not strict)
    if plant.get("confidence") == "high":
        # Confidently another plant altogether: name only, like any other unsupported leaf.
        return await unsupported_leaf_response(image_bytes, UNSUPPORTED_LEAF_MESSAGE, plant)
    if not strict:
        return None
    return await not_sure_response(image_bytes, NotSureError(NOT_SURE_MESSAGE, [], reason="plant_mismatch"))


def second_opinion_list(diagnosis):
    top = (diagnosis.get("details") or {}).get("top_predictions") or []
    return [
        {"label": item["label"], "confidence": float(item["confidence"])}
        for item in top[:3]
        if isinstance(item, dict) and isinstance(item.get("label"), str)
    ]


NEEDS_FULL_CHECK_MESSAGE = "This needs a full check. Hold still and tap Check this leaf."


def live_needs_full_check(label):
    """True when the answer policy only allows this answer after the Pl@ntNet plant check (chilli and pepper)."""
    policy = classifier.answer_policy() if classifier.USE_LEAF_CHECKS else {}
    return (bool(policy.get("verify_crop_with_plantnet")) and bool(policy.get("capsicum_needs_plantnet"))
            and LABEL_GROUP.get(label.split("___", 1)[0]) == "capsicum")


@app.post("/diagnose/live")
async def diagnose_live(
    file: UploadFile = File(...)
):
    """Quick answer for the live camera: only the model, no heatmap, severity or Pl@ntNet.

    Always HTTP 200 for a readable photo, with ``status``:
    ``ok`` (``label``, ``confidence``, ``top_predictions``), ``not_sure`` (``top_predictions``: the
    two best guesses), ``unsupported``, ``not_leaf`` or ``retake``, plus a ``message`` to show.
    """
    image_bytes = await read_upload(file)
    try:
        diagnosis = await run_in_threadpool(diagnose_image, image_bytes)
    except NotSureError as error:
        tips = await run_in_threadpool(retake_tips, image_bytes, error.reason)
        return {"status": "not_sure", "message": str(error), "reason": error.reason,
                "top_predictions": second_opinion(error.top) if error.reason == "low_confidence" else [], "retake_tips": tips}
    except UnsupportedLeafError as error:
        return {"status": "unsupported", "message": str(error), "retake_tips": []}
    except LowQualityImageError as error:
        not_leaf = str(error) == NOT_A_LEAF_MESSAGE
        tips = [] if not_leaf else await run_in_threadpool(retake_tips, image_bytes)
        return {"status": "not_leaf" if not_leaf else "retake", "message": str(error), "retake_tips": tips}
    except DiagnosisUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except Exception:
        raise HTTPException(status_code=500, detail="The image could not be processed.") from None
    if live_needs_full_check(diagnosis["label"]):
        # Chilli and bell pepper answers need the Pl@ntNet plant check (the answer policy), which is too slow and
        # costly for every frame. Live scan never names them: the full scan behind "Check this leaf" does.
        return {"status": "not_sure", "reason": "needs_full_check", "can_save": True,
                "message": NEEDS_FULL_CHECK_MESSAGE, "top_predictions": [],
                "retake_tips": await run_in_threadpool(photo_tips, image_bytes)}
    return {
        "status": "ok",
        "label": diagnosis["label"],
        "confidence": diagnosis["confidence"],
        "top_predictions": second_opinion_list(diagnosis),
        "message": "",
        # Live advice even on a good frame: a dark or blurry shot is worth fixing before saving.
        "retake_tips": await run_in_threadpool(photo_tips, image_bytes),
    }


# Names that mean "one of our own crops" (common or scientific).
SUPPORTED_CROP_WORDS = re.compile(
    r"\b(chil+i|chile|bell pepper|sweet pepper|capsicum|potato|rice|paddy|tomato|"
    r"solanum lycopersicum|solanum tuberosum|oryza)\b",
    re.I,
)


async def unsupported_leaf_response(image_bytes, fallback_message, plant=None):
    """HTTP 422 for a leaf outside the supported classes.

    ``detail`` stays a plain sentence, so older app builds still show it; when
    the plant could be named it says which plant, and ``plant`` carries the
    name for the app's "other plant" card. Nothing else (no disease, no care).
    Only photos the leaf checks already turned away as "not a supported leaf"
    get here; the 26 supported classes and their thresholds are unchanged.
    """
    if plant is None:
        plant = await run_in_threadpool(identify_plant, image_bytes)

    if plant is not None and not plant["is_leaf"]:
        return JSONResponse(status_code=422, content={"detail": NOT_A_LEAF_MESSAGE, "supported": False})

    if plant is None or not plant["common_name"]:
        return JSONResponse(status_code=422, content={"detail": fallback_message, "supported": False})

    name = plant["common_name"]
    names = f"{name} {plant['scientific_name']} {plant.get('candidates', '')}"
    if SUPPORTED_CROP_WORDS.search(names):
        # One of our own crops is among Pl@ntNet's top answers: never call it
        # "another plant", ask for a clearer photo instead.
        return JSONResponse(status_code=422, content={"detail": NOT_SURE_MESSAGE, "supported": False})

    scientific = f" ({plant['scientific_name']})" if plant["scientific_name"] else ""
    return JSONResponse(
        status_code=422,
        content={
            "detail": (
                f"This looks like {'an' if name[:1].lower() in 'aeiou' else 'a'} {name} leaf{scientific}. It isn't one of the plants we "
                "diagnose (chilli, pepper, potato, rice, tomato), so we can only tell you its name."
            ),
            "supported": False,
            "plant": {
                "common_name": name,
                "scientific_name": plant["scientific_name"],
                "family": plant.get("family", ""),
                "confidence": plant["confidence"],
                "score": plant.get("score"),
                "source": plant.get("source"),
                "alternatives": plant.get("alternatives", []),
            },
        },
    )


# Sujay's Generative AI Integration
client = OpenAI(
    api_key=os.environ.get("GROQ_API_KEY") or "GROQ_API_KEY-not-set",
    base_url="https://api.groq.com/openai/v1"
)

class AIRequest(BaseModel):
    disease_name: str
    # Optional, from /diagnose's severity estimate; older app builds leave them out.
    severity: Optional[Literal["mild", "moderate", "severe"]] = None
    affected_percent: Optional[float] = None
    # "ms": answer in Bahasa Melayu (the app's language setting). Default English.
    language: Optional[Literal["en", "ms"]] = None


LANGUAGE_RULES = {
    "ms": " Write the whole answer in Bahasa Melayu (Malaysian Malay), using common Malaysian farming words.",
}


def severity_sentence(request):
    if request.severity is None:
        return ""
    share = (f" (about {round(request.affected_percent)}% of the leaf shows symptoms)"
             if request.affected_percent is not None and 0 <= request.affected_percent <= 100 else "")
    return (f" The infection looks {request.severity}{share}; match the urgency and strength of the plan "
            f"to that severity.")

@app.post("/ask-ai")
async def get_advanced_ai_treatment(request: AIRequest):
    try:
        response = client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {"role": "system", "content": "You are an expert botanist and agricultural advisor. Provide highly detailed, structured recovery plans for plant diseases. Use short paragraphs and concise bullet points optimized for readability on a mobile phone screen. Do not use wide data tables." + LANGUAGE_RULES.get(request.language or "en", "")},
                {"role": "user", "content": f"An urban farmer uploaded a plant diagnosed with {request.disease_name}.{severity_sentence(request)} Provide a 3-step advanced organic treatment."}
            ],
            temperature=0.7,
            max_tokens=2500
        )
        
        return {
            "success": True,
            "disease_analyzed": request.disease_name,
            "ai_solution": response.choices[0].message.content
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI API Error: {str(e)}")


# --- Leaf chat: questions about one scan, answered from that scan and its care guidance -------------

class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class LeafChatRequest(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    question: str = Field(min_length=1, max_length=500)
    confidence: Optional[float] = Field(default=None, ge=0, le=1)
    severity: Optional[Literal["mild", "moderate", "severe"]] = None
    affected_percent: Optional[float] = Field(default=None, ge=0, le=100)
    # The care guidance the app showed for this scan (quick or AI plan), if any.
    care_guidance: Optional[str] = Field(default=None, max_length=8000)
    history: List[ChatTurn] = Field(default_factory=list, max_length=12)
    language: Optional[Literal["en", "ms"]] = None


OFF_TOPIC_TOKEN = "OFF_TOPIC"


def readable_label(label):
    crop, _, condition = label.partition("___")
    crop = crop.replace(",_bell", " bell").replace("_", " ").strip()
    condition = condition.replace("_", " ").strip() or label
    return f"{crop} {condition}".strip() if condition.lower() != "healthy" else f"healthy {crop}"


def treatment_text(label):
    record = load_treatments().get(label) or {}
    parts = [record.get("description", "")]
    if record.get("quick_fixes"):
        parts.append("Quick fixes: " + " ".join(f"- {x}" for x in record["quick_fixes"]))
    if record.get("prevention"):
        parts.append("Prevention: " + " ".join(f"- {x}" for x in record["prevention"]))
    return "\n".join(p for p in parts if p)


def chat_system_prompt(request: LeafChatRequest):
    facts = [f"Diagnosis from the leaf photo: {readable_label(request.label)} (label {request.label})."]
    if request.confidence is not None:
        facts.append(f"Model confidence: {round(request.confidence * 100)}%.")
    if request.severity:
        share = f", about {round(request.affected_percent)}% of the leaf affected" if request.affected_percent is not None else ""
        facts.append(f"Severity: {request.severity}{share}.")
    knowledge = treatment_text(request.label)
    guidance = (request.care_guidance or "").strip()
    return (
        "You are the leaf assistant of the Urban Agri-Care app. You answer questions about ONE leaf scan only.\n"
        "Scope: this leaf's diagnosis, its symptoms, what causes it, how it spreads, the care and treatment steps, "
        "prevention, how to check whether the leaf is recovering, and how to take a better photo for a rescan.\n"
        "Rules:\n"
        f"1. If the question is about anything else, reply with exactly {OFF_TOPIC_TOKEN} and nothing more. "
        "That includes the fruit, tubers or grain, harvesting, whether anything is safe to eat, cooking, recipes, "
        "other plants' problems not shown in this scan, and topics unrelated to plants.\n"
        "2. The model only analyses leaves. Never claim anything about fruit or about parts of the plant the photo "
        "does not show.\n"
        "3. Base every answer only on the scan facts and the care guidance below. If they do not cover the question, "
        "say you are not sure and suggest a local agriculture officer. Do not invent products, doses or numbers.\n"
        "4. Keep answers short for a phone: at most 5 short sentences or bullets. No tables.\n"
        + LANGUAGE_RULES.get(request.language or "en", " Answer in English.") + "\n\n"
        "Scan facts:\n" + "\n".join(facts) + "\n\n"
        "Care guidance from the app's knowledge base:\n" + (knowledge or "(none)") + "\n\n"
        "Care guidance shown to the user for this scan:\n" + (guidance[:6000] or "(none)")
    )


@app.post("/leaf-chat")
async def leaf_chat(request: LeafChatRequest):
    """Answer one question about a leaf scan, or politely refuse an off-topic one.

    Returns ``answer``, ``on_topic`` and ``reason`` (``fruit`` or ``off_topic`` when refused).
    Questions about fruit, harvest, eating or cooking are refused without calling the AI.
    """
    language = request.language or "en"
    kind = leaf_topic.classify(request.question)
    if kind in ("fruit", "off_topic"):
        return {"answer": leaf_topic.refusal(kind, language), "on_topic": False, "reason": kind}

    messages = [{"role": "system", "content": chat_system_prompt(request)}]
    messages += [{"role": turn.role, "content": turn.content} for turn in request.history[-8:]]
    messages.append({"role": "user", "content": request.question})
    try:
        response = await run_in_threadpool(
            lambda: client.chat.completions.create(
                model="openai/gpt-oss-20b", messages=messages, temperature=0.3, max_tokens=700
            )
        )
        answer = (response.choices[0].message.content or "").strip()
    except Exception as error:
        raise HTTPException(status_code=503, detail=f"Leaf chat is not available right now: {error}") from None

    if not answer or answer.strip().strip(".").upper().startswith(OFF_TOPIC_TOKEN):
        return {"answer": leaf_topic.refusal("off_topic", language), "on_topic": False, "reason": "off_topic"}
    return {"answer": answer, "on_topic": True, "reason": None}
