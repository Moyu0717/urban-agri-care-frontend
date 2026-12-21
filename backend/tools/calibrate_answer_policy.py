"""How often the app would answer wrong, or ask to retake, for each answer-policy setting.

Run it after swapping in a new model, on labelled photos it was NOT trained on (real phone photos if you can):

    python tools/calibrate_answer_policy.py PHOTO_DIR [--map map.json]

PHOTO_DIR has one sub-folder per class, named by the treatments.json label (Tomato___Early_blight) or the model's
class name (Tomato_Early_blight). --map maps other folder names to labels; folders that map to nothing count as
"other plants" (they should never get a disease answer). Pl@ntNet is not called, so its crop check is left out.
Pick the row with the lowest "wrong" you can accept and put its numbers in answer_policy.json.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import classifier as c  # noqa: E402


def signals(root, mapping):
    state = c._load_models()
    names = state["disease_names"]
    labels = set(c.MODEL_TO_TREATMENT_LABEL.values())
    rows = []
    for folder in sorted(p for p in Path(root).iterdir() if p.is_dir()):
        expected = mapping.get(folder.name) or c.MODEL_TO_TREATMENT_LABEL.get(folder.name) or (folder.name if folder.name in labels else None)
        for photo in sorted(folder.iterdir()):
            try:
                batch = c._preprocess(photo.read_bytes())
            except Exception:
                continue
            gate = dict(zip(state["gate_names"], state["gate_model"](batch))) if state["gate_model"] is not None else None
            probs, feats = state["disease_model"].run(batch)
            order = np.argsort(probs)[::-1]
            k = int(order[0])
            far = False
            if state["openset"] is not None and feats is not None:
                f = feats / (np.linalg.norm(feats) + 1e-12)
                far = 1 - float(f @ state["openset"]["centroids"][k]) > float(state["openset"]["thresholds"][k])
            crop_ok, crop_p = True, 1.0
            if state["crop_model"] is not None:
                cp = state["crop_model"](batch)
                crop_ok = state["crop_names"][int(np.argmax(cp))] == c._crop_of(c.MODEL_TO_TREATMENT_LABEL[names[k]])
                crop_p = float(cp.max())
            rejected = gate is not None and 1 - float(gate["supported_leaf"]) >= float(state["decision"]["gate"]["threshold_not_supported"])
            rows.append({"expected": expected, "top1": c.MODEL_TO_TREATMENT_LABEL[names[k]], "p1": float(probs[k]),
                         "away": rejected or far, "crop_ok": crop_ok, "crop_p": crop_p})
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("photos")
    ap.add_argument("--map", help="JSON file: folder name -> treatments.json label")
    args = ap.parse_args()
    mapping = json.loads(Path(args.map).read_text()) if args.map else {}
    rows = signals(args.photos, mapping)
    ours = [r for r in rows if r["expected"]]
    others = [r for r in rows if not r["expected"]]
    print(f"{len(ours)} photos of our classes, {len(others)} of other plants\n")
    print("min_conf  crop_check  answered  wrong(of answered)  wrong(of all)  retake  turned away  other plants answered")
    for conf in (0.45, 0.6, 0.75, 0.85, 0.9):
        for crop_p in (None, 0.8, 0.9):
            def answer(r):
                return not r["away"] and r["p1"] >= conf and (crop_p is None or (r["crop_ok"] and r["crop_p"] >= crop_p))
            ans = [r for r in ours if answer(r)]
            wrong = sum(r["top1"] != r["expected"] for r in ans)
            away = sum(r["away"] for r in ours)
            n = max(1, len(ours))
            print(f"{conf:8.2f}  {str(crop_p):10s}  {len(ans) / n:8.1%}  {wrong / max(1, len(ans)):18.1%}  {wrong / n:13.1%}  "
                  f"{(len(ours) - len(ans) - away) / n:6.1%}  {away / n:11.1%}  {sum(answer(r) for r in others) / max(1, len(others)):.1%}")


if __name__ == "__main__":
    main()
