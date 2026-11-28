import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CameraManager } from '../src/camera/CameraManager';

type Fn = () => void;

function fakeStream(deviceId = 'cam1') {
  const handlers = new Map<string, Fn[]>();
  const track = {
    stopped: false,
    addEventListener(type: string, fn: Fn) {
      handlers.set(type, [...(handlers.get(type) ?? []), fn]);
    },
    stop() {
      this.stopped = true;
    },
    getSettings: () => ({ deviceId }),
    fire(type: string) {
      handlers.get(type)?.forEach((fn) => fn());
    },
  };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  return { track, stream: stream as unknown as MediaStream };
}

function err(name: string) {
  return Object.assign(new Error(name), { name });
}

function fakeMedia(getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>) {
  return {
    getUserMedia,
    enumerateDevices: async () => [
      { kind: 'videoinput', deviceId: 'cam1', label: 'Front' },
      { kind: 'audioinput', deviceId: 'mic', label: 'Mic' },
    ],
    addEventListener() {},
    removeEventListener() {},
  } as unknown as MediaDevices;
}

test('unavailable when mediaDevices is missing', async () => {
  const m = new CameraManager({ mediaDevices: null, isSecureContext: true });
  await m.start();
  assert.equal(m.getState().status, 'unavailable');
});

test('unavailable on insecure context (HTTP)', async () => {
  const m = new CameraManager({ mediaDevices: fakeMedia(async () => fakeStream().stream), isSecureContext: false });
  await m.start();
  assert.equal(m.getState().status, 'unavailable');
  assert.match(m.getState().message ?? '', /HTTPS/);
});

test('permission denied is reported', async () => {
  const m = new CameraManager({ mediaDevices: fakeMedia(async () => { throw err('NotAllowedError'); }), isSecureContext: true });
  await m.start();
  assert.equal(m.getState().status, 'denied');
});

test('start then stop releases tracks; lists only video devices', async () => {
  const f = fakeStream();
  const m = new CameraManager({ mediaDevices: fakeMedia(async () => f.stream), isSecureContext: true });
  await m.start();
  assert.equal(m.getState().status, 'active');
  assert.deepEqual(m.getState().devices, [{ deviceId: 'cam1', label: 'Front' }]);
  m.stop();
  assert.equal(f.track.stopped, true);
  assert.equal(m.getState().status, 'idle');
});

test('superseded start does not leak its stream', async () => {
  const first = fakeStream('a');
  const second = fakeStream('b');
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let calls = 0;
  const m = new CameraManager({
    mediaDevices: fakeMedia(async () => {
      calls++;
      if (calls === 1) { await gate; return first.stream; }
      return second.stream;
    }),
    isSecureContext: true,
  });
  const p1 = m.start();
  const p2 = m.start();
  await p2;
  release();
  await p1;
  assert.equal(first.track.stopped, true, 'stale stream must be stopped');
  assert.equal(second.track.stopped, false);
  assert.equal(m.getState().deviceId, 'b');
});

test('track ending marks the camera interrupted', async () => {
  const f = fakeStream();
  const m = new CameraManager({ mediaDevices: fakeMedia(async () => f.stream), isSecureContext: true });
  await m.start();
  f.track.fire('ended');
  assert.equal(m.getState().status, 'interrupted');
  assert.equal(m.getState().stream, null);
});

test('missing saved camera falls back to front camera', async () => {
  const f = fakeStream();
  const seen: MediaStreamConstraints[] = [];
  const m = new CameraManager({
    mediaDevices: fakeMedia(async (c) => {
      seen.push(c);
      if (seen.length === 1) throw err('OverconstrainedError');
      return f.stream;
    }),
    isSecureContext: true,
  });
  await m.start('gone');
  assert.equal(m.getState().status, 'active');
  assert.equal(seen.length, 2);
});
