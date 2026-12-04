// A lightweight IoU tracker. It gives each object a stable id across frames,
// so one bottle counts once, and it picks a single "target" for the robot.
// It has no DOM or browser dependencies, so it ports straight to the robot (or to Python).

export function iou(a, b) {
  const [ax, ay, aw, ah] = a, [bx, by, bw, bh] = b;
  const x1 = Math.max(ax, bx), y1 = Math.max(ay, by);
  const x2 = Math.min(ax + aw, bx + bw), y2 = Math.min(ay + ah, by + bh);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = aw * ah + bw * bh - inter;
  return union > 0 ? inter / union : 0;
}

export class Tracker {
  constructor({ iouMatch = 0.3, confirmHits = 3, maxMisses = 8 } = {}) {
    Object.assign(this, { iouMatch, confirmHits, maxMisses });
    this.tracks = [];
    this.nextId = 1;
    this.confirmedTotal = { litter: 0, flag: 0, hazard: 0, ignore: 0 };
  }

  // detections: [{ label, category, score, bbox }]
  update(detections, now = Date.now()) {
    const unmatched = new Set(detections.map((_, i) => i));

    // Greedy matching: best IoU first, same label only
    const pairs = [];
    this.tracks.forEach((t, ti) => detections.forEach((d, di) => {
      if (d.label === t.label) {
        const v = iou(t.bbox, d.bbox);
        if (v >= this.iouMatch) pairs.push([v, ti, di]);
      }
    }));
    pairs.sort((a, b) => b[0] - a[0]);
    const usedTracks = new Set();
    for (const [, ti, di] of pairs) {
      if (usedTracks.has(ti) || !unmatched.has(di)) continue;
      usedTracks.add(ti); unmatched.delete(di);
      const t = this.tracks[ti], d = detections[di];
      // Smooth the box a little to cut down jitter
      t.bbox = t.bbox.map((v, i) => v * 0.4 + d.bbox[i] * 0.6);
      t.score = d.score; t.hits++; t.misses = 0; t.lastSeen = now;
      if (!t.confirmed && t.hits >= this.confirmHits) {
        t.confirmed = true;
        this.confirmedTotal[t.category]++;
      }
    }

    this.tracks.forEach((t, ti) => { if (!usedTracks.has(ti)) t.misses++; });
    this.tracks = this.tracks.filter((t) => t.misses <= this.maxMisses);

    for (const di of unmatched) {
      const d = detections[di];
      this.tracks.push({
        id: this.nextId++, label: d.label, category: d.category, score: d.score,
        bbox: [...d.bbox], hits: 1, misses: 0, confirmed: false, firstSeen: now, lastSeen: now,
      });
    }
    return this.visible();
  }

  visible() {
    return this.tracks.filter((t) => t.confirmed && t.misses === 0);
  }

  // Robot heuristic: the closest piece of litter. With a forward-facing camera
  // that's usually the one whose box reaches lowest in the frame.
  target() {
    const litter = this.visible().filter((t) => t.category === 'litter');
    if (!litter.length) return null;
    return litter.reduce((best, t) =>
      (t.bbox[1] + t.bbox[3] > best.bbox[1] + best.bbox[3] ? t : best));
  }

  reset() {
    this.tracks = []; this.nextId = 1;
    this.confirmedTotal = { litter: 0, flag: 0, hazard: 0, ignore: 0 };
  }
}
