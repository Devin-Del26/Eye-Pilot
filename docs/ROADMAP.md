# Roadmap and checklist

Legend: Implemented = code written. Verified = actually executed/tested. Anything not marked Verified has NOT been tested.

## Current prototype
- React + TypeScript + Vite interface with YES/NO answer display.
- Explicit Start Detection / Stop Detection controls; camera never starts automatically.
- MediaPipe Face Landmarker loads in the browser and reads iris landmarks.
- Simple horizontal gaze heuristic: screen-left = YES, screen-right = NO.
- One-second dwell requirement; after an answer, the patient must return gaze to centre before another answer is accepted.
- Optional speech output and clear-answer control.

## Checklist
| Phase | Implemented | Verified |
|---|---|---|
| 1 Scaffold, YES/NO output, TTS, camera start/stop | yes | Existing camera-manager tests were supplied; not rerun in this environment |
| 2 Camera lifecycle and permissions | yes | Not verified in a real browser/device |
| 3 MediaPipe Face Landmarker | yes | Not verified; requires package install, network model load and webcam test |
| 4 Basic horizontal iris-position estimate | prototype heuristic | Not clinically or individually calibrated |
| 5 Per-user calibration | no | no |
| 6 Advanced gaze filtering | basic dwell + centre-reset only | no |
| 7 YES/NO gaze selection | prototype implemented | no |
| 8-10 Caregiver, phrase boards, independent modes | no | no |
| 11-16 Accessibility, device tuning, performance, broader tests, privacy, deployment | partial / pending | no |

## Important limitations
The gaze estimate uses fixed iris-position thresholds and is sensitive to camera placement, lighting, head pose, glasses, and individual eye anatomy. It may produce false or missed answers. A caregiver must verify every answer; do not use it as the sole channel for urgent or safety-critical communication.

The app processes camera frames locally. The MediaPipe WASM runtime and model are fetched from public CDNs when detection starts, so an internet connection is needed on first use.

## Dependencies
React, React DOM, Vite, TypeScript, tsx, @types/react, @types/react-dom, and `@mediapipe/tasks-vision`.
