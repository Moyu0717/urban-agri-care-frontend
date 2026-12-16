
import io
import json
import re
from pathlib import Path
import os
from openai import OpenAI
from typing import Literal, Optional

from pydantic import BaseModel
from dotenv import load_dotenv

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError

from services import (
    DiagnosisUnavailableError,
    InvalidPredictionError,
    LowQualityImageError,
    UnsupportedLeafError,
    diagnose_image,
)
from classifier import NOT_A_LEAF_MESSAGE, NOT_SURE_MESSAGE
from plant_id import identify_plant
from heatmap import heatmap_for
from severity import severity_for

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


@app.post("/diagnose")
async def diagnose_leaf(
    file: UploadFile = File(...)
):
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

    try:
        diagnosis = diagnose_image(image_bytes)
    except UnsupportedLeafError as error:
        # A leaf, but not of a plant we diagnose: try to at least name it.
        return await unsupported_leaf_response(image_bytes, str(error))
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

    treatments = load_treatments()
    treatment = treatments.get(label)

    # Where the model looked (Grad-CAM). None when turned off or if it fails.
    heatmap = await run_in_threadpool(heatmap_for, image_bytes, label)
    # Share of the leaf that looks diseased (None for healthy leaves or if it fails).
    severity = await run_in_threadpool(severity_for, image_bytes, label)

    return {
        "success": True,
        "heatmap": heatmap,
        "severity": severity,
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
    


# Names that mean "one of our own crops" (common or scientific).
SUPPORTED_CROP_WORDS = re.compile(
    r"\b(chil+i|chile|bell pepper|sweet pepper|capsicum|potato|rice|paddy|tomato|"
    r"solanum lycopersicum|solanum tuberosum|oryza)\b",
    re.I,
)


async def unsupported_leaf_response(image_bytes, fallback_message):
    """HTTP 422 for a leaf outside the supported classes.

    ``detail`` stays a plain sentence, so older app builds still show it; when
    the plant could be named it says which plant, and ``plant`` carries the
    name for the app's "other plant" card. Nothing else (no disease, no care).
    Only photos the leaf checks already turned away as "not a supported leaf"
    get here; the 26 supported classes and their thresholds are unchanged.
    """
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

