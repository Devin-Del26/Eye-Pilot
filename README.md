# Gaze Communicator (YES/NO prototype)

React + TypeScript + Vite prototype for hands-free YES/NO communication using webcam-based gaze direction.

## Run locally

```bash
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). Camera access works on `localhost` or an HTTPS deployment.

```bash
npm test
npm run build
```

## How detection works

1. Press **Start detection** and allow camera access.
2. Press **Calibrate gaze (9 points)** and look at each target in turn, keeping the head still. The app samples eye positions for about 2.5 seconds per target.
3. After calibration, follow the blue dot to see the estimated point of gaze on the browser viewport.
4. Look toward the **left side of the screen** and hold the gaze for about one second to select **YES**.
5. Look toward the **right side of the screen** and hold the gaze for about one second to select **NO**.
6. Return gaze to the centre before selecting another answer.

The app uses MediaPipe Face Landmarker iris landmarks and fits a simple two-dimensional affine mapping from normalized iris position to normalized browser viewport coordinates. This is an experimental estimate, not a robust eye-tracking system. Accuracy may be affected by camera angle, lighting, glasses, head movement, and individual eye anatomy. Recalibrate when the user or camera position changes. A caregiver must verify answers.

## Privacy and network

Camera frames and detected landmarks are processed in the browser. The app does not record or upload camera video. The MediaPipe WASM runtime and face-landmarker model are loaded from public CDNs, so an internet connection is required when starting detection (and model files may be cached by the browser).

## Limitations

This is an experimental prototype, not a medical device or a validated assistive communication system. It can produce false or missed selections. Do not use it as the sole means of communicating urgent or safety-critical needs.
