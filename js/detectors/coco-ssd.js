// Stage 1 detector: COCO-SSD (MobileNet v2), a general model that runs in the browser.
// Every detector exposes the same shape:
//   load(onProgress) -> Promise
//   detect(source)   -> Promise<[{ label, score, bbox:[x,y,w,h] }]>   (bbox in source pixels)
// The app only uses that shape, so a robot-side detector can drop in later.

export class CocoSsdDetector {
  constructor({ base = 'lite_mobilenet_v2', maxBoxes = 30 } = {}) {
    this.name = 'COCO-SSD (general objects)';
    this.base = base;
    this.maxBoxes = maxBoxes;
    this.model = null;
  }

  async load(onProgress = () => {}) {
    if (!window.cocoSsd) throw new Error('COCO-SSD library did not load (check network).');
    onProgress('Downloading model…');
    await window.tf.ready();
    this.model = await window.cocoSsd.load({ base: this.base });
    onProgress('Warming up…');
    const warm = document.createElement('canvas');
    warm.width = warm.height = 64;
    await this.model.detect(warm);
  }

  async detect(source) {
    // A low floor here; the app applies the user's threshold afterwards.
    const preds = await this.model.detect(source, this.maxBoxes, 0.2);
    return preds.map((p) => ({ label: p.class, score: p.score, bbox: p.bbox }));
  }
}
