// Stage 2 detector: your own YOLOv8/YOLO11 model trained on litter (e.g. the TACO dataset),
// exported with:  yolo export model=best.pt format=tfjs imgsz=640
// Put the exported folder next to index.html and enter its model.json path in Settings.
//
// Assumes the standard Ultralytics output layout [1, 4 + numClasses, N] with
// boxes as centre-x, centre-y, width, height in input pixels.

export class YoloTfjsDetector {
  constructor({ url, labels, inputSize = 640, iou = 0.45, maxBoxes = 50 }) {
    this.name = 'Custom YOLO (' + url + ')';
    this.url = url;
    this.labels = labels;
    this.size = inputSize;
    this.iou = iou;
    this.maxBoxes = maxBoxes;
    this.model = null;
  }

  async load(onProgress = () => {}) {
    const tf = window.tf;
    await tf.ready();
    this.model = await tf.loadGraphModel(this.url, {
      onProgress: (f) => onProgress(`Downloading model… ${Math.round(f * 100)}%`),
    });
    onProgress('Warming up…');
    const dummy = tf.zeros([1, this.size, this.size, 3]);
    const out = this.model.execute(dummy);
    tf.dispose([dummy, out]);
  }

  async detect(source) {
    const tf = window.tf;
    const srcW = source.videoWidth || source.naturalWidth || source.width;
    const srcH = source.videoHeight || source.naturalHeight || source.height;
    const S = this.size;

    const { boxes, scores, classes } = tf.tidy(() => {
      const img = tf.browser.fromPixels(source);
      const input = tf.image.resizeBilinear(img, [S, S]).div(255).expandDims(0);
      let out = this.model.execute(input);
      if (Array.isArray(out)) out = out[0];
      const t = out.squeeze([0]).transpose();            // [N, 4 + nc]
      const nc = t.shape[1] - 4;
      const [xywh, cls] = tf.split(t, [4, nc], 1);
      const [cx, cy, w, h] = tf.split(xywh, 4, 1);
      const y1 = cy.sub(h.div(2)), x1 = cx.sub(w.div(2));
      const y2 = cy.add(h.div(2)), x2 = cx.add(w.div(2));
      return {
        boxes: tf.concat([y1, x1, y2, x2], 1),            // for NMS
        scores: cls.max(1),
        classes: cls.argMax(1),
      };
    });

    const keep = await tf.image.nonMaxSuppressionAsync(boxes, scores, this.maxBoxes, this.iou, 0.2);
    const [b, s, c, k] = await Promise.all([boxes.data(), scores.data(), classes.data(), keep.data()]);
    tf.dispose([boxes, scores, classes, keep]);

    const sx = srcW / S, sy = srcH / S;
    return Array.from(k, (i) => {
      const y1 = b[i * 4] * sy, x1 = b[i * 4 + 1] * sx;
      const y2 = b[i * 4 + 2] * sy, x2 = b[i * 4 + 3] * sx;
      return {
        label: this.labels[c[i]] ?? `class ${c[i]}`,
        score: s[i],
        bbox: [x1, y1, x2 - x1, y2 - y1],
      };
    });
  }
}
