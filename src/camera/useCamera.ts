import { useCallback, useEffect, useState } from 'react';
import { CameraManager, type CameraState } from './CameraManager';

const INITIAL: CameraState = {
  status: 'idle',
  stream: null,
  deviceId: null,
  devices: [],
  message: null,
};

export function useCamera() {
  const [manager, setManager] = useState<CameraManager | null>(null);
  const [state, setState] = useState<CameraState>(INITIAL);

  // Created in an effect so React StrictMode's mount/unmount/mount cycle
  // disposes one manager and builds a fresh one (no leaked camera).
  useEffect(() => {
    const m = new CameraManager();
    setManager(m);
    const unsubscribe = m.subscribe(setState);
    return () => {
      unsubscribe();
      m.dispose();
    };
  }, []);

  const start = useCallback((deviceId?: string) => void manager?.start(deviceId), [manager]);
  const stop = useCallback(() => manager?.stop(), [manager]);

  return { state, start, stop };
}
