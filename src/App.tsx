import { useCallback, useEffect, useRef, useState } from 'react';
import { useCamera } from './camera/useCamera';
import { YES_NO_OPTIONS, type ChoiceOption, type ConfirmedResponse } from './communication/types';
import { fitCalibration, type CalibrationSample, type GazeCalibration, type GazeFeature, type ScreenPoint } from './gaze/calibration';
import { cancelSpeech, isSpeechSupported, speak } from './speech/speech';
import { CameraPanel } from './ui/CameraPanel';
import { OptionBoard } from './ui/OptionBoard';
import { ResponseDisplay } from './ui/ResponseDisplay';
import epLogo from './pictures/ep_logo.png';

const CALIBRATION_POSITIONS = [0.15, 0.5, 0.85];
const CALIBRATION_TARGETS = CALIBRATION_POSITIONS.flatMap((y) =>
  CALIBRATION_POSITIONS.map((x) => ({ x, y })),
);
const CALIBRATION_DURATION_MS = 2500;
const MIN_CALIBRATION_SAMPLES = 10;

export default function App() {
  const camera = useCamera();
  const [response, setResponse] = useState<ConfirmedResponse | null>(null);
  const [muted, setMuted] = useState(false);
  const [detectionEnabled, setDetectionEnabled] = useState(false);
  const [gazeStatus, setGazeStatus] = useState('Detection is off');
  const [calibration, setCalibration] = useState<GazeCalibration | null>(null);
  const [calibrationStep, setCalibrationStep] = useState<number | null>(null);
  const [calibrationMessage, setCalibrationMessage] = useState('');
  const [gazePoint, setGazePoint] = useState<ScreenPoint | null>(null);
  const [gazeSelectionPending, setGazeSelectionPending] = useState(false);
  const [hasDetectedEyes, setHasDetectedEyes] = useState(false);
  const featureSamples = useRef<GazeFeature[]>([]);
  const calibrationSamples = useRef<CalibrationSample[]>([]);
  const isCalibrating = useRef(false);
  const detectedEyes = useRef(false);
  const speechSupported = isSpeechSupported();

  const confirm = useCallback((option: ChoiceOption) => {
    setResponse({ option, at: Date.now(), source: 'gaze' });
    if (!muted) speak(option.speech);
  }, [muted]);

  const handleGaze = useCallback((direction: 'screen-left' | 'screen-right') => {
    // The board is intentionally fixed: screen-left = YES, screen-right = NO.
    confirm(direction === 'screen-left' ? YES_NO_OPTIONS[0] : YES_NO_OPTIONS[1]);
  }, [confirm]);

  const startDetection = useCallback((deviceId?: string) => {
    cancelSpeech();
    setResponse(null);
    detectedEyes.current = false;
    setHasDetectedEyes(false);
    setGazeStatus('Starting camera and eye tracking…');
    setDetectionEnabled(true);
    if (camera.state.status !== 'active' || deviceId) camera.start(deviceId);
  }, [camera]);

  const stopDetection = useCallback(() => {
    isCalibrating.current = false;
    setCalibrationStep(null);
    setDetectionEnabled(false);
    setGazeStatus('Detection is off');
    setGazePoint(null);
    detectedEyes.current = false;
    setHasDetectedEyes(false);
    camera.stop();
  }, [camera]);

  const startCalibration = useCallback(() => {
    calibrationSamples.current = [];
    featureSamples.current = [];
    isCalibrating.current = true;
    setCalibration(null);
    setGazePoint(null);
    setCalibrationMessage('');
    setCalibrationStep(0);
  }, []);

  const handleFeature = useCallback((feature: GazeFeature) => {
    if (!detectedEyes.current) {
      detectedEyes.current = true;
      setHasDetectedEyes(true);
    }
    if (isCalibrating.current) featureSamples.current.push(feature);
  }, []);

  const handleGazePoint = useCallback((point: ScreenPoint | null) => {
    setGazePoint(point);
  }, []);

  const handleSelectionPending = useCallback((pending: boolean) => {
    setGazeSelectionPending(pending);
  }, []);

  useEffect(() => {
    if (calibrationStep === null) return;
    if (!detectionEnabled || camera.state.status !== 'active') {
      isCalibrating.current = false;
      setCalibrationStep(null);
      setCalibrationMessage('Camera tracking stopped. Start detection and calibrate again.');
      return;
    }

    const target = CALIBRATION_TARGETS[calibrationStep];
    if (!target) {
      isCalibrating.current = false;
      setCalibrationStep(null);
      setCalibrationMessage('Calibration step is invalid. Start calibration again.');
      return;
    }

    featureSamples.current = [];
    const timer = window.setTimeout(() => {
      const samples = featureSamples.current;
      if (samples.length < MIN_CALIBRATION_SAMPLES) {
        isCalibrating.current = false;
        setCalibrationStep(null);
        setCalibrationMessage('Not enough eye samples. Improve lighting, face the camera, and start calibration again.');
        return;
      }

      const feature = samples.reduce(
        (sum, sample) => ({ x: sum.x + sample.x / samples.length, y: sum.y + sample.y / samples.length }),
        { x: 0, y: 0 },
      );
      calibrationSamples.current.push({
        feature,
        screen: target,
      });

      if (calibrationStep + 1 < CALIBRATION_TARGETS.length) {
        setCalibrationStep(calibrationStep + 1);
        return;
      }

      const fitted = fitCalibration(calibrationSamples.current);
      isCalibrating.current = false;
      setCalibrationStep(null);
      if (!fitted) {
        setCalibrationMessage('Calibration could not map the eye positions. Try again with steady head position and good lighting.');
        return;
      }
      setCalibration(fitted);
      setCalibrationMessage('Calibration complete. The dot estimates your point of gaze; accuracy may vary.');
    }, CALIBRATION_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [calibrationStep, camera.state.status, detectionEnabled]);

  const activeCalibrationTarget = calibrationStep === null
    ? null
    : CALIBRATION_TARGETS[calibrationStep] ?? null;
  const gazeTrackWidth = Math.min(window.innerWidth * 0.8, 1100);
  const gazeTrackLeft = (window.innerWidth - gazeTrackWidth) / 2;

  const clear = useCallback(() => {
    cancelSpeech();
    setResponse(null);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      if (!current) cancelSpeech();
      return !current;
    });
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img className="brand-logo" src={epLogo} alt="" />
          <h1>Eye Pilot</h1>
        </div>
        <button type="button" className="btn" onClick={toggleMute} aria-pressed={muted}
          disabled={!speechSupported} title={speechSupported ? undefined : 'Speech is not supported in this browser'}>
          {!speechSupported ? 'Speech unavailable' : muted ? 'Speech off' : 'Speech on'}
        </button>
      </header>

      <main className="layout">
        <div className="stage">
          <ResponseDisplay response={response} onClear={clear} />
          <OptionBoard options={YES_NO_OPTIONS} />
          <section className="tracking-panel">
            <button type="button" className="btn" onClick={startCalibration}
              disabled={!detectionEnabled || camera.state.status !== 'active' || !hasDetectedEyes || calibrationStep !== null}>
              {calibrationStep === null ? 'Calibrate gaze (9 points)' : `Look at target ${calibrationStep + 1} of ${CALIBRATION_TARGETS.length}`}
            </button>
            <p className="note">
              Start detection and wait until your eyes are detected, then follow each target while keeping your head still.
              Calibration takes about 23 seconds.
            </p>
            {calibrationMessage && <p role="status">{calibrationMessage}</p>}
          </section>
          <section className="tracking-panel" aria-live="polite">
            <strong>Eye tracking:</strong> {gazeStatus}
            <p className="note">Look at the LEFT side of the screen for YES, or the RIGHT side for NO. Keep your gaze steady until the answer is registered.</p>
          </section>
          <p className="note">This is an experimental communication prototype, not a medical device. A caregiver should verify every answer.</p>
        </div>
        <CameraPanel
          state={camera.state}
          detectionEnabled={detectionEnabled}
          onStartDetection={startDetection}
          onStopDetection={stopDetection}
          onGaze={handleGaze}
          onEyesClosed={clear}
          onTrackingStatus={setGazeStatus}
          calibration={calibration}
          onFeature={handleFeature}
          onGazePoint={handleGazePoint}
          onSelectionPending={handleSelectionPending}
        />
      </main>
      {calibrationStep !== null && activeCalibrationTarget && (
        <div className="calibration-overlay" role="status" aria-live="assertive">
          <p>Look at the target and keep your head still ({calibrationStep + 1}/{CALIBRATION_TARGETS.length})</p>
          <span
            className="calibration-target"
            style={{
              left: `${activeCalibrationTarget.x * 100}%`,
              top: `${activeCalibrationTarget.y * 100}%`,
            }}
          />
        </div>
      )}
      {detectionEnabled && calibration && <div className="gaze-guide" aria-hidden="true" />}
      {detectionEnabled && calibration && gazePoint && (
        <div
          className={`gaze-indicator${gazeSelectionPending ? ' gaze-indicator--pending' : ''}`}
          role="img"
          aria-label={`Estimated gaze position: ${Math.round(gazePoint.x * 100)} percent across the horizontal guide${gazeSelectionPending ? ', selecting soon' : ''}`}
          style={{ left: `${gazeTrackLeft + gazePoint.x * gazeTrackWidth}px`, top: '50%' }}
        />
      )}
    </div>
  );
}
