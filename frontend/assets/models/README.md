# Leaf models

Live Camera runs two small models on the phone (onnxruntime-web inside a WebView).

## leaf-detector.onnx

YOLO11n (Ultralytics), 416 x 416 input, one class: leaf.
Output `[1, 5, 3549]`: cx, cy, w, h (input pixels) then the leaf score. No NMS inside.
PlantDoc official test set (236 photos): mAP50 0.918, mAP50-95 0.696.

## leaf-health.onnx

YOLO11n-cls, 128 x 128 input (RGB, 0..1, no mean/std), run on each leaf crop.
Output `[1, 2]` softmax: 0 diseased, 1 healthy. The app shows a leaf as healthy below 0.4,
diseased from 0.6 and unsure in between. Validation accuracy 0.966.

## Data

- PlantDoc (Singh et al., CODS-COMAD 2020, CC BY 4.0): real field photos, 13 species, boxes and labels.
- Leaf detection photos from Kaggle (alexo98): extra leaf boxes; photos that also appear in the PlantDoc test set were removed.
- Plant Leaf Detection (Roboflow Universe, CC BY 4.0): healthy single-leaf photos of 30 species.
- PlantVillage (Hughes and Salathe, 2015): a sample of healthy and diseased leaf photos.
- Open Images (CC BY 2.0): photos with no plants, used as background so the detector learns what is not a leaf.

The app loads both files from jsDelivr pinned to the commit that added them, see `src/services/live/detectorPage.ts`.
