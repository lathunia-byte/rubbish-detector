// What each detected label means to the street sweeper.
// The robot will need the same table, so it lives here as plain config.
//
//   litter  – pick it up
//   flag    – too big or possibly someone's property: report it, don't grab it
//   hazard  – people, animals, vehicles: the robot must slow down or stop
//   ignore  – everything else
//
// COCO-SSD has no "rubbish" class, so stage 1 uses objects that usually
// turn up as litter. A custom model (stage 2) puts its own labels in here.

export const CATEGORY = {
  // COCO-SSD labels
  'bottle': 'litter', 'cup': 'litter', 'wine glass': 'litter',
  'fork': 'litter', 'knife': 'litter', 'spoon': 'litter', 'bowl': 'litter',
  'banana': 'litter', 'apple': 'litter', 'orange': 'litter',
  'sandwich': 'litter', 'hot dog': 'litter', 'pizza': 'litter',
  'donut': 'litter', 'cake': 'litter', 'broccoli': 'litter', 'carrot': 'litter',
  'toothbrush': 'litter', 'book': 'litter', 'frisbee': 'litter',
  'sports ball': 'litter', 'scissors': 'litter',

  'backpack': 'flag', 'handbag': 'flag', 'suitcase': 'flag', 'umbrella': 'flag',
  'cell phone': 'flag', 'chair': 'flag', 'tv': 'flag', 'laptop': 'flag',

  'person': 'hazard', 'dog': 'hazard', 'cat': 'hazard', 'bird': 'hazard',
  'bicycle': 'hazard', 'car': 'hazard', 'motorcycle': 'hazard',
  'bus': 'hazard', 'truck': 'hazard',

  // Labels a TACO-trained YOLO model would use (stage 2)
  'plastic bottle': 'litter', 'glass bottle': 'litter', 'can': 'litter',
  'carton': 'litter', 'paper cup': 'litter', 'plastic bag': 'litter',
  'wrapper': 'litter', 'cigarette': 'litter', 'paper': 'litter',
  'lid': 'litter', 'straw': 'litter', 'bottle cap': 'litter',
  'styrofoam': 'litter', 'other litter': 'litter',
};

export const categoryOf = (label) => CATEGORY[label] || 'ignore';

export const COLOURS = {
  litter: '#2ee6a6',
  flag: '#ffc542',
  hazard: '#ff5a6e',
  ignore: '#8a93a6',
};

// Default class order for a custom YOLO model. Swap in your model's names.
export const DEFAULT_YOLO_LABELS = [
  'plastic bottle', 'glass bottle', 'can', 'carton', 'paper cup',
  'plastic bag', 'wrapper', 'cigarette', 'paper', 'lid', 'straw',
  'bottle cap', 'styrofoam', 'other litter',
];
