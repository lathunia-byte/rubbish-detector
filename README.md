# Rubbish Spotter: camera proof of concept

A camera app that spots litter in real time. It runs in Chrome on Android and installs to the home screen like an app. It's the vision stage of the street-sweeper robot.

**What it does**
1. Opens the rear camera and runs object detection on the phone itself (no server, no uploads).
2. Puts every object in one of four categories: **litter** (green, pick up), **report** (amber: bags, phones, chairs), **hazard** (red: people, animals, vehicles) and ignore.
3. Tracks objects across frames so each one counts once, and picks a single **target**: the closest piece of litter.
4. Builds a **robot event** each frame (JSON: action `search` / `approach` / `pause`, the target, and every object in normalised coordinates). This is the contract the robot will consume.

You can also test with a photo or video file instead of the live camera.

---

## Run it on your phone

Camera access needs HTTPS. GitHub Pages is the easiest free option.

1. Create a new GitHub repository and upload everything in this folder (keep the folder structure).
2. In the repo, go to **Settings → Pages**, set **Source** to *Deploy from a branch*, choose `main` / `root`, then save.
3. After a minute, open `https://<your-username>.github.io/<repo>/` in Chrome on your Android phone.
4. Tap **Start camera** and allow camera access.
5. Optional: open Chrome's ⋮ menu and choose **Add to Home screen** (or **Install app**).

**To test on your computer first:** run `npx serve .` (or `python -m http.server`) in this folder and open `http://localhost:3000`. Localhost counts as secure, so the camera works there too.

The first load downloads the model (about 5–20 MB, depending on the version). After that it's cached.

---

## Project layout

```
index.html               UI shell
styles.css
js/app.js                camera loop, drawing, robot event   (browser only)
js/litter-classes.js     label → category table              (portable config)
js/tracker.js            IoU tracker + target selection      (portable, no DOM)
js/detectors/coco-ssd.js stage 1 model
js/detectors/yolo-tfjs.js stage 2 model (your own litter model)
sw.js, manifest.webmanifest, icon.svg   installable app / offline cache
```

Every detector has the same two methods, `load()` and `detect(frame)`, which return `{label, score, bbox}`. That interface is what lets you swap models, and later swap platforms.

---

## Known limits of stage 1 (worth knowing before a demo)

- **COCO-SSD has no "rubbish" class.** It finds *objects that are often litter*: bottles, cups, cutlery, food and so on. It misses the most common street litter: cans, crisp packets, wrappers, cigarette ends and flattened paper. Fixing that is the point of stage 2.
- It can't tell a bottle someone is holding from one lying in the gutter.
- Expect roughly 3–15 detections a second, depending on the phone.

---

## Roadmap: phone → robot

### Stage 1: Phone proof of concept (this build)
Prove the pipeline: camera → detect → categorise → track → target → event.

### Stage 2: Train a real litter model
1. **Data:** start with the open [TACO dataset](http://tacodataset.org/) (about 1,500 images of litter in the wild, 60 classes). Merge those into the ~14 classes in `DEFAULT_YOLO_LABELS`. Add a few hundred of your own photos of local pavements and gutters, because how well it works on *your* streets is what counts.
2. **Train:** Ultralytics YOLO11n or YOLOv8n (small and fast). For example, run `yolo train model=yolo11n.pt data=litter.yaml imgsz=640` on a free Colab GPU.
3. **Export for the phone:** run `yolo export model=best.pt format=tfjs`, copy the folder to `models/litter-yolo/`, then choose **Settings → Custom YOLO model** in the app.
4. **Measure:** precision and recall on a held-out set of your own street photos.

### Stage 3: Robot hardware prototype
- **Compute:** Raspberry Pi 5 + Hailo-8L AI HAT, or NVIDIA Jetson Orin Nano. Either one runs YOLO at real-time speeds.
- **Camera:** angled down at the ground in front of the robot. A depth camera (e.g. Intel RealSense or OAK-D) adds distance, which the arm needs.
- **Same model:** export the stage 2 model to ONNX / TensorRT / HEF. Port `tracker.js` and `litter-classes.js` to Python (they're small and have no dependencies).
- **Same contract:** publish the robot event as a ROS 2 topic (e.g. `/litter/detections`). The navigation and arm nodes subscribe to it.

### Stage 4: Autonomy and pick-up
- Convert the target's pixel position + depth into a ground position (camera calibration).
- Plan the approach, then grasp (start with a suction or scoop gripper rather than fingers).
- Safety layer: any `hazard` → stop. This is already modelled by the `pause` action.
- Logging: geotag every pick-up to map litter hot spots (useful to councils).

---

## Hooking into the events

Any script on the page can listen:

```js
window.addEventListener('rubbish:detections', (e) => console.log(e.detail));
```

Turn on **Settings → Show robot event output** to see the JSON live and copy it.
