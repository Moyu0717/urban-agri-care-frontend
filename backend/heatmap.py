"""Grad-CAM heatmap: which parts of the leaf photo the disease model looked at.

The disease model is MobileNetV2 followed by global average pooling and one
Dense layer (``predictions``, 1280 -> 26). For that head the gradient of a
class score with respect to the last convolution's feature map is the same at
every position: ``W[class, k] / (7 * 7)``. Grad-CAM's channel weights are
therefore exactly the Dense weights of the class, so the heatmap is

    relu(sum_k W[class, k] * A[:, :, k])

with ``A`` the 7x7x1280 output of ``out_relu``. No gradients or TensorFlow
are needed: one LiteRT interpreter on the same ``disease_classifier.tflite``
keeps its intermediate tensors so ``A`` can be read after inference.

The model file, its predictions, the leaf checks and the thresholds are not
touched: this runs only after :func:`classifier.predict_leaf` has already
answered, and any failure here only means the answer has no heatmap.

Set ``HEATMAP=0`` to turn it off.
"""

import base64
import io
import os
import threading

import numpy as np
from PIL import Image, ImageOps

import classifier

USE_HEATMAP = os.environ.get("HEATMAP", "1") != "0"

# Longest side of the returned picture, and its JPEG quality (keeps it ~20 KB).
OUTPUT_SIDE = 384
JPEG_QUALITY = 72
# How strongly the colours cover the photo where the model looked hardest.
MAX_ALPHA = 0.6

_lock = threading.Lock()
_state = {}


class _CamModel:
    """The disease model with its intermediate tensors kept, plus the Dense head."""

    def __init__(self, path):
        from ai_edge_litert.interpreter import Interpreter

        try:
            from ai_edge_litert.interpreter import OpResolverType

            # Without the XNNPACK delegate, so the feature map is really written out.
            resolver = OpResolverType.BUILTIN_WITHOUT_DEFAULT_DELEGATES
            self._it = Interpreter(model_path=str(path), num_threads=1,
                                   experimental_preserve_all_tensors=True,
                                   experimental_op_resolver_type=resolver)
        except (ImportError, TypeError, AttributeError):
            self._it = Interpreter(model_path=str(path), num_threads=1,
                                   experimental_preserve_all_tensors=True)
        self._it.allocate_tensors()
        self._input = self._it.get_input_details()[0]["index"]
        outputs = sorted(self._it.get_output_details(), key=lambda o: int(o["shape"][-1]))
        self._probs = outputs[0]["index"]
        self.num_classes = int(outputs[0]["shape"][-1])

        details = self._it.get_tensor_details()
        maps = [t for t in details if len(t["shape"]) == 4 and int(t["shape"][-1]) > 512
                and int(t["shape"][1]) < 32]
        if not maps:
            raise RuntimeError("No final convolution feature map found in the disease model.")
        # The last such tensor is the feature map that goes into global pooling.
        fmap = maps[-1]
        channels = int(fmap["shape"][-1])
        weights = [t for t in details if tuple(int(s) for s in t["shape"]) == (self.num_classes, channels)]
        if not weights:
            raise RuntimeError("No Dense weights found for the disease model's head.")
        self._fmap = fmap["index"]
        self.layer = fmap["name"].split(";")[0].split("/")[-2] if "/" in fmap["name"] else fmap["name"]
        self._weights = weights[-1]["index"]
        self._lock = threading.Lock()

    def run(self, batch):
        """(class probabilities, feature map HxWxC, Dense weights classes x C)."""
        with self._lock:
            self._it.set_tensor(self._input, batch)
            self._it.invoke()
            probs = self._it.get_tensor(self._probs)[0].copy()
            fmap = self._it.get_tensor(self._fmap)[0].copy()
            if "w" not in _state:
                _state["w"] = self._it.get_tensor(self._weights).copy()
            return probs, fmap, _state["w"]


def _model():
    if "model" not in _state:
        with _lock:
            if "model" not in _state:
                _state["model"] = _CamModel(classifier.DISEASE_MODEL_FILE)
    return _state["model"]


def class_activation_map(image_bytes, class_index=None):
    """Grad-CAM for one photo as an HxW array in 0..1 (7x7 for MobileNetV2).

    Returns ``(cam, class_index)``; the class is the model's top answer unless given.
    """
    batch = classifier._preprocess(image_bytes)
    probs, fmap, weights = _model().run(batch)
    k = int(np.argmax(probs)) if class_index is None else int(class_index)
    cam = np.maximum(fmap @ weights[k], 0.0)
    top = float(cam.max())
    cam = cam / top if top > 0 else np.zeros_like(cam)
    return cam.astype(np.float32), k


def _colormap(values):
    """Blue (low) -> green -> yellow -> red (high) for values in 0..1, as uint8 RGB."""
    v = np.clip(values, 0.0, 1.0)
    r = np.clip(1.5 - np.abs(4 * v - 3), 0, 1)
    g = np.clip(1.5 - np.abs(4 * v - 2), 0, 1)
    b = np.clip(1.5 - np.abs(4 * v - 1), 0, 1)
    return (np.stack([r, g, b], axis=-1) * 255).astype(np.uint8)


def overlay(image_bytes, cam):
    """The photo (upright, longest side OUTPUT_SIDE) with the heatmap blended over it."""
    with Image.open(io.BytesIO(image_bytes)) as image:
        photo = ImageOps.exif_transpose(image).convert("RGB")
    photo.thumbnail((OUTPUT_SIDE, OUTPUT_SIDE), Image.BILINEAR)
    # The model saw the whole photo squeezed to 224x224, so stretch the map back to the photo's shape.
    smooth = Image.fromarray(cam, mode="F").resize(photo.size, Image.BICUBIC)
    heat = np.clip(np.asarray(smooth, dtype=np.float32), 0.0, 1.0)
    colors = _colormap(heat).astype(np.float32)
    # Weak spots stay clear so the leaf shows through; strong spots get up to MAX_ALPHA colour.
    alpha = (MAX_ALPHA * np.clip((heat - 0.2) / 0.5, 0.0, 1.0))[..., None]
    base = np.asarray(photo, dtype=np.float32)
    mixed = (base * (1 - alpha) + colors * alpha).astype(np.uint8)
    out = io.BytesIO()
    Image.fromarray(mixed).save(out, "JPEG", quality=JPEG_QUALITY, optimize=True)
    return out.getvalue()


def heatmap_for(image_bytes, label):
    """The ``heatmap`` field of a /diagnose answer, or None (off, or it failed).

    ``label`` is the answer the classifier gave (a treatments.json key); the map
    is drawn for that class, and only if this run of the model agrees with it.
    """
    if not USE_HEATMAP:
        return None
    try:
        cam, k = class_activation_map(image_bytes)
        names = classifier._load_models()["disease_names"]
        if classifier.MODEL_TO_TREATMENT_LABEL.get(names[k]) != label:
            return None
        jpeg = overlay(image_bytes, cam)
    except Exception:  # A missing heatmap must never fail a diagnosis.
        return None
    return {
        "image": "data:image/jpeg;base64," + base64.b64encode(jpeg).decode("ascii"),
        "method": "grad-cam",
        "layer": _model().layer,
        "grid": [[round(float(x), 3) for x in row] for row in cam],
    }
