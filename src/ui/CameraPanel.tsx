import { useEffect, useRef } from 'react';
import type { CameraState } from '../camera/CameraManager';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  estimateScreenPoint,
  stabilizeHorizontalPoint,
  type GazeCalibration,
  type GazeFeature,
  type ScreenPoint,
} from '../gaze/calibration';

interface Props {
  state: CameraState;
  detectionEnabled: boolean;
  onStartDetection: (deviceId?: string) => void;
  onStopDetection: () => void;
  onGaze: (direction: 'screen-left' | 'screen-right') => void;
  onEyesClosed: () => void;
  onTrackingStatus: (status: string) => void;
  calibration: GazeCalibration | null;
  onFeature: (feature: GazeFeature) => void;
  onGazePoint: (point: ScreenPoint | null) => void;
  onSelectionPending: (pending: boolean) => void;
}

const STATUS_TEXT: Record<CameraState['status'], string> = {
  idle: 'Camera off',
  requesting: 'Waiting for camera permission…',
  active: 'Camera on',
  denied: 'Camera blocked',
  unavailable: 'No camera available',
  interrupted: 'Camera stopped',
  error: 'Camera error',
};

const DWELL_MS = 1000;
const COOLDOWN_MS = 2500;
const EYES_CLOSED_MS = 2000;
const CLOSED_EYE_RATIO = 0.18;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const WASM_URL = '/mediapipe/wasm';

function eyePosition(landmarks: { x: number; y: number; z: number }[]): GazeFeature | null {
  const pairs = [
    { iris: 468, left: 33, right: 133, top: 159, bottom: 145 },
    { iris: 473, left: 362, right: 263, top: 386, bottom: 374 },
  ];
  const positions: GazeFeature[] = [];
  for (const p of pairs) {
    const iris = landmarks[p.iris];
    const left = landmarks[p.left];
    const right = landmarks[p.right];
    const top = landmarks[p.top];
    const bottom = landmarks[p.bottom];
    if (!iris || !left || !right || !top || !bottom) continue;
    const width = Math.abs(right.x - left.x);
    const height = Math.abs(bottom.y - top.y);
    if (width < 0.001 || height < 0.001) continue;
    positions.push({
      x: (iris.x - Math.min(left.x, right.x)) / width,
      y: (iris.y - Math.min(top.y, bottom.y)) / height,
      eyeOpenness: height / width,
    });
  }
  if (positions.length !== 2) return null;
  return {
    x: positions.reduce((sum, position) => sum + position.x, 0) / positions.length,
    y: positions.reduce((sum, position) => sum + position.y, 0) / positions.length,
    eyeOpenness: positions.reduce((sum, position) => sum + (position.eyeOpenness ?? 0), 0) / positions.length,
  };
}

export function CameraPanel({
  state, detectionEnabled, onStartDetection, onStopDetection, onGaze, onTrackingStatus,
  onEyesClosed, calibration, onFeature, onGazePoint, onSelectionPending,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = state.stream;
    if (state.stream) void video.play().catch(() => undefined);
  }, [state.stream]);

  useEffect(() => {
    if (!detectionEnabled || state.status !== 'active' || !state.stream) return;
    let cancelled = false;
    let raf = 0;
    let landmarker: FaceLandmarker | null = null;
    let dwellDirection: 'screen-left' | 'screen-right' | null = null;
    let dwellStarted = 0;
    let lastAcceptedAt = 0;
    let acceptedUntilNeutral = false;
    let lastVideoTime = -1;
    let lastPointUpdate = 0;
    let smoothedPoint: ScreenPoint | null = null;
    let selectionPending = false;
    let eyesClosedStarted: number | null = null;
    let closedActionTaken = false;

    const updateSelectionPending = (pending: boolean) => {
      if (selectionPending === pending) return;
      selectionPending = pending;
      onSelectionPending(pending);
    };

    const run = async () => {
      try {
        onTrackingStatus('Loading eye-tracking model…');
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        if (cancelled) return;
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
        if (cancelled) {
          landmarker.close();
          landmarker = null;
          return;
        }
        onTrackingStatus('Model ready. Position the face in the camera and look left or right.');

        const detect = () => {
          if (cancelled) return;
          const video = videoRef.current;
          if (!video || !landmarker || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
            raf = requestAnimationFrame(detect);
            return;
          }
          if (video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime;
            const now = performance.now();
            const result = landmarker.detectForVideo(video, now);
            const face = result.faceLandmarks[0];
            const feature = face ? eyePosition(face) : null;
            let direction: 'screen-left' | 'screen-right' | null = null;
            let eyesClosed = false;

            if (feature) onFeature(feature);

            if (!feature) {
              eyesClosedStarted = null;
              closedActionTaken = false;
              dwellDirection = null;
              dwellStarted = 0;
              acceptedUntilNeutral = false;
              smoothedPoint = null;
              updateSelectionPending(false);
              if (now - lastPointUpdate >= 100) {
                onGazePoint(null);
                lastPointUpdate = now;
              }
              onTrackingStatus('Face/eyes not detected. Keep your face visible and look toward the screen.');
            } else if (!calibration) {
              if ((feature.eyeOpenness ?? 1) < CLOSED_EYE_RATIO) {
                if (eyesClosedStarted === null) eyesClosedStarted = now;
                const elapsed = now - eyesClosedStarted;
                eyesClosed = elapsed >= EYES_CLOSED_MS;
                if (eyesClosed && !closedActionTaken) {
                  closedActionTaken = true;
                  onEyesClosed();
                }
              } else {
                eyesClosedStarted = null;
                closedActionTaken = false;
              }
              dwellDirection = null;
              dwellStarted = 0;
              acceptedUntilNeutral = false;
              updateSelectionPending(false);
              onTrackingStatus(eyesClosed
                ? 'Eyes closed — answer cleared'
                : 'Eye position ready. Complete gaze calibration to locate your gaze on the screen.');
            } else {
              if ((feature.eyeOpenness ?? 1) < CLOSED_EYE_RATIO) {
                if (eyesClosedStarted === null) eyesClosedStarted = now;
                const elapsed = now - eyesClosedStarted;
                eyesClosed = elapsed >= EYES_CLOSED_MS;
                if (eyesClosed && !closedActionTaken) {
                  closedActionTaken = true;
                  onEyesClosed();
                }
              } else {
                eyesClosedStarted = null;
                closedActionTaken = false;
              }
              const estimate = estimateScreenPoint(feature, calibration);
              const point = stabilizeHorizontalPoint(estimate.x, smoothedPoint);
              smoothedPoint = point;
              if (now - lastPointUpdate >= 100) {
                onGazePoint(point);
                lastPointUpdate = now;
              }
              if (point.x < 0.43) direction = 'screen-left';
              else if (point.x > 0.57) direction = 'screen-right';
            }

            if (feature && eyesClosed) {
              dwellDirection = null;
              dwellStarted = 0;
              acceptedUntilNeutral = false;
              updateSelectionPending(false);
              onTrackingStatus('Eyes closed — answer cleared');
            } else if (feature && calibration && !direction) {
              dwellDirection = null;
              dwellStarted = 0;
              acceptedUntilNeutral = false;
              updateSelectionPending(false);
              onTrackingStatus('Face detected. Looking at the centre — choose YES (left) or NO (right).');
            } else if (feature && calibration && acceptedUntilNeutral) {
              updateSelectionPending(false);
              onTrackingStatus('Answer captured. Return your gaze to the centre before answering again.');
            } else if (feature && calibration && direction) {
              updateSelectionPending(true);
              if (dwellDirection !== direction) {
                dwellDirection = direction;
                dwellStarted = now;
              }
              const elapsed = now - dwellStarted;
              const label = direction === 'screen-left' ? 'YES' : 'NO';
              if (elapsed >= DWELL_MS && now - lastAcceptedAt >= COOLDOWN_MS) {
                lastAcceptedAt = now;
                acceptedUntilNeutral = true;
                updateSelectionPending(false);
                onGaze(direction);
                onTrackingStatus(`${label} detected and captured. Return to centre for the next answer.`);
              } else {
                onTrackingStatus(`Looking ${direction === 'screen-left' ? 'left (YES)' : 'right (NO)'} — hold steady…`);
              }
            }
          }
          raf = requestAnimationFrame(detect);
        };
        raf = requestAnimationFrame(detect);
      } catch (error) {
        if (!cancelled) {
          const detail = error instanceof Error ? error.message : 'Unknown error';
          onTrackingStatus(`Eye-tracking could not start: ${detail}. Check your internet connection and reload.`);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      landmarker?.close();
      onGazePoint(null);
      updateSelectionPending(false);
    };
  }, [detectionEnabled, state.status, state.stream, onGaze, onTrackingStatus, calibration, onFeature, onGazePoint, onSelectionPending]);

  const active = state.status === 'active';
  const detecting = detectionEnabled && active;

  return (
    <section className="camera" aria-label="Camera and eye tracking">
      <div className="camera-status" data-status={state.status}>
        <span className="dot" aria-hidden="true" />
        {STATUS_TEXT[state.status]}
      </div>
      <div className="camera-frame">
        <video ref={videoRef} muted playsInline autoPlay aria-label="Camera preview (stays on this device)" />
        {!active && <div className="camera-placeholder">Camera preview appears here</div>}
      </div>
      {state.message && <p className="camera-message" role="alert">{state.message}</p>}
      {state.devices.length > 1 && (
        <label className="field">
          Camera
          <select value={state.deviceId ?? ''} onChange={(e) => onStartDetection(e.target.value)}>
            {state.devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
          </select>
        </label>
      )}
      <div className="row">
        {detecting ? (
          <button type="button" className="btn" onClick={onStopDetection}>Stop detection</button>
        ) : (
          <button type="button" className="btn primary" onClick={() => onStartDetection()}
            disabled={state.status === 'requesting'}>
            {state.status === 'active' ? 'Start eye detection' : 'Start detection'}
          </button>
        )}
      </div>
      <p className="note">Camera video and eye landmarks are processed locally. No video is recorded or uploaded. An internet connection is needed to load the eye-tracking model on first use.</p>
    </section>
  );
}
