# Leaf detector

`leaf-detector.onnx`: YOLO11n (Ultralytics), 416 x 416 input, two classes: 0 healthy leaf, 1 diseased leaf.
Output `[1, 6, 3549]`: cx, cy, w, h (input pixels) then one score per class. No NMS inside.

Trained on PlantDoc (Singh et al., CODS-COMAD 2020, CC BY 4.0): 2,345 real field photos, 13 plant species,
the 27 PlantDoc labels merged into healthy / diseased.

The app loads it from jsDelivr pinned to the commit that added the file, see `src/services/live/detectorPage.ts`.
