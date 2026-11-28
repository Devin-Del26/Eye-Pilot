import assert from 'node:assert/strict';
import test from 'node:test';
import {
  estimateScreenPoint,
  fitCalibration,
  stabilizeHorizontalPoint,
  type CalibrationSample,
} from '../src/gaze/calibration';

test('calibration maps sampled eye positions onto the viewport', () => {
  const coordinates = [0.15, 0.5, 0.85];
  const samples: CalibrationSample[] = coordinates.flatMap((y) =>
    coordinates.map((x) => ({
      feature: { x, y },
      screen: { x, y },
    })),
  );
  const calibration = fitCalibration(samples);

  assert.ok(calibration);
  assert.deepEqual(estimateScreenPoint({ x: 0.3, y: 0.7 }, calibration), { x: 0.3, y: 0.7 });
});

test('calibration rejects eye samples that cannot define a two-dimensional mapping', () => {
  const samples: CalibrationSample[] = [0, 1, 2].map((value) => ({
    feature: { x: value, y: value },
    screen: { x: value / 2, y: value / 2 },
  }));

  assert.equal(fitCalibration(samples), null);
});

test('estimated gaze coordinates are kept within the viewport', () => {
  const calibration = {
    xCoefficients: [2, 0, 0] as [number, number, number],
    yCoefficients: [0, -2, 0] as [number, number, number],
  };

  assert.deepEqual(estimateScreenPoint({ x: 1, y: 1 }, calibration), { x: 1, y: 0 });
});

test('gaze indicator stays on the horizontal midline and smooths horizontal movement', () => {
  const first = stabilizeHorizontalPoint(0.2, null);
  const next = stabilizeHorizontalPoint(0.8, first);

  assert.deepEqual(first, { x: 0.2, y: 0.5 });
  assert.ok(Math.abs(next.x - 0.32) < 1e-10);
  assert.equal(next.y, 0.5);
});
