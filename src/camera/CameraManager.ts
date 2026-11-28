/**
 * Framework-free camera lifecycle manager.
 * - Never starts on its own: the caller must call start() (privacy).
 * - Releases every track on stop()/dispose()/interruption.
 * - Ignores results of superseded start() calls (no leaked streams).
 */

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'interrupted'
  | 'error';

export interface CameraDevice {
  deviceId: string;
  label: string;
}

export interface CameraState {
  status: CameraStatus;
  stream: MediaStream | null;
  deviceId: string | null;
  devices: CameraDevice[];
  message: string | null;
}

export type CameraListener = (state: CameraState) => void;

export interface CameraManagerOptions {
  /** Inject for tests. null means "not available". */
  mediaDevices?: MediaDevices | null;
  isSecureContext?: boolean;
}

const VIDEO_SIZE = { width: { ideal: 640 }, height: { ideal: 480 } } as const;

function errorName(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'name' in err) {
    return String((err as { name: unknown }).name);
  }
  return 'UnknownError';
}

function stopStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}

export class CameraManager {
  private readonly media: MediaDevices | null;
  private readonly secure: boolean;
  private stream: MediaStream | null = null;
  private generation = 0;
  private readonly listeners = new Set<CameraListener>();
  private state: CameraState = {
    status: 'idle',
    stream: null,
    deviceId: null,
    devices: [],
    message: null,
  };

  constructor(options: CameraManagerOptions = {}) {
    this.media =
      options.mediaDevices !== undefined
        ? options.mediaDevices
        : (globalThis.navigator?.mediaDevices ?? null);
    this.secure = options.isSecureContext ?? globalThis.isSecureContext ?? true;
    this.media?.addEventListener?.('devicechange', this.handleDeviceChange);
  }

  getState(): CameraState {
    return this.state;
  }

  subscribe(listener: CameraListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Starts (or switches to) a camera. Omit deviceId for the front camera. */
  async start(deviceId?: string): Promise<void> {
    if (!this.secure) {
      this.fail(
        'unavailable',
        'Camera access needs a secure page (HTTPS or localhost). Open this app over HTTPS.',
      );
      return;
    }
    if (!this.media || typeof this.media.getUserMedia !== 'function') {
      this.fail('unavailable', 'This browser does not support camera access.');
      return;
    }

    const generation = ++this.generation;
    this.releaseStream();
    this.setState({ status: 'requesting', stream: null, message: null });

    try {
      const stream = await this.open(this.media, deviceId);
      if (generation !== this.generation) {
        stopStream(stream); // a newer start()/stop() won; do not leak this one
        return;
      }
      this.attach(stream, deviceId);
      await this.refreshDevices();
    } catch (err) {
      if (generation !== this.generation) return;
      this.handleError(err);
    }
  }

  /** Stops the camera immediately and releases all tracks. */
  stop(): void {
    this.generation++;
    this.releaseStream();
    this.setState({ status: 'idle', stream: null, message: null });
  }

  dispose(): void {
    this.generation++;
    this.releaseStream();
    this.media?.removeEventListener?.('devicechange', this.handleDeviceChange);
    this.listeners.clear();
  }

  async refreshDevices(): Promise<void> {
    if (!this.media || typeof this.media.enumerateDevices !== 'function') return;
    try {
      const all = await this.media.enumerateDevices();
      const devices = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
      this.setState({ devices });
    } catch {
      /* device list is optional; ignore */
    }
  }

  private readonly handleDeviceChange = (): void => {
    void this.refreshDevices();
  };

  private async open(media: MediaDevices, deviceId?: string): Promise<MediaStream> {
    const front: MediaStreamConstraints = {
      video: { facingMode: 'user', ...VIDEO_SIZE },
      audio: false,
    };
    if (!deviceId) return media.getUserMedia(front);
    try {
      return await media.getUserMedia({
        video: { deviceId: { exact: deviceId }, ...VIDEO_SIZE },
        audio: false,
      });
    } catch (err) {
      // Saved camera no longer exists: fall back to the front camera.
      if (errorName(err) === 'OverconstrainedError') return media.getUserMedia(front);
      throw err;
    }
  }

  private attach(stream: MediaStream, requestedId?: string): void {
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    track?.addEventListener('ended', () => {
      if (this.stream !== stream) return;
      this.releaseStream();
      this.setState({
        status: 'interrupted',
        stream: null,
        message: 'The camera stopped (unplugged, taken by another app, or the page was hidden). Press Start camera.',
      });
    });
    const activeId = track?.getSettings().deviceId ?? requestedId ?? null;
    this.setState({ status: 'active', stream, deviceId: activeId, message: null });
  }

  private releaseStream(): void {
    if (this.stream) {
      stopStream(this.stream);
      this.stream = null;
    }
  }

  private handleError(err: unknown): void {
    switch (errorName(err)) {
      case 'NotAllowedError':
      case 'SecurityError':
        this.fail('denied', "Camera permission was denied. Allow camera access in the browser's site settings, then press Start camera.");
        break;
      case 'NotFoundError':
      case 'OverconstrainedError':
        this.fail('unavailable', 'No camera was found on this device.');
        break;
      case 'NotReadableError':
      case 'AbortError':
        this.fail('error', 'The camera could not be opened. Another app may be using it.');
        break;
      default:
        this.fail('error', 'The camera failed to start.');
    }
  }

  private fail(status: CameraStatus, message: string): void {
    this.releaseStream();
    this.setState({ status, stream: null, message });
  }

  private setState(patch: Partial<CameraState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener(this.state));
  }
}
