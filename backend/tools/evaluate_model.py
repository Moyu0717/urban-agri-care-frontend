"""Score the backend's own predict_leaf() on folders of photos, exactly as the API runs it.

    python tools/evaluate_model.py <folder>/<class name>/*.jpg ...      # labelled leaf photos
    python tools/evaluate_model.py --reject <folder> [--reject <folder>]  # photos that must be turned away

For labelled folders (sub-folders named with the model's class names, e.g. the
training repo's Datasets/<dataset>/test/), it reports accuracy among the photos
the backend answers, and how many it turned away and why. For --reject
folders (objects, other plants' leaves) it reports how many were turned away.
"""
import argparse
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import classifier  # noqa: E402

EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def images(folder):
    return sorted(p for p in Path(folder).expanduser().rglob("*") if p.suffix.lower() in EXTS)


def run(path):
    try:
        return classifier.predict_leaf(path.read_bytes()), None
    except classifier.LowQualityImageError as error:
        return None, str(error)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folders", nargs="*", help="folders with one sub-folder per model class")
    ap.add_argument("--reject", action="append", default=[], help="folder of photos that should be turned away")
    ap.add_argument("--limit", type=int, default=0, help="at most this many photos per folder (0 = all)")
    args = ap.parse_args()

    total = correct = answered = 0
    reasons = Counter()
    for folder in args.folders:
        for class_dir in sorted(p for p in Path(folder).expanduser().iterdir() if p.is_dir()):
            expected = classifier.MODEL_TO_TREATMENT_LABEL.get(class_dir.name)
            if expected is None:
                continue
            for path in images(class_dir)[: args.limit or None]:
                total += 1
                result, reason = run(path)
                if reason:
                    reasons[reason] += 1
                    continue
                answered += 1
                correct += result["label"] == expected
    if total:
        print(f"Leaf photos: {total}")
        print(f"  answered:      {answered} ({answered / total:.2%}); accuracy of those {correct / max(answered, 1):.2%}")
        print(f"  correct overall (turned-away photos count as wrong): {correct / total:.2%}")
        print(f"  turned away:   {total - answered} ({(total - answered) / total:.2%})")
        for reason, n in reasons.most_common():
            print(f"    {n:5d}  {reason}")
    for folder in args.reject:
        paths = images(folder)[: args.limit or None]
        why = Counter()
        for path in paths:
            result, reason = run(path)
            why[reason or f"answered: {result['label']}"] += 1
        turned = sum(n for r, n in why.items() if not r.startswith("answered"))
        print(f"\n{folder}: {len(paths)} photos, {turned} turned away ({turned / max(len(paths), 1):.2%})")
        for reason, n in why.most_common(6):
            print(f"    {n:5d}  {reason}")


if __name__ == "__main__":
    main()
