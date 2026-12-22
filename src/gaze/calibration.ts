export interface GazeFeature {
  x: number;
  y: number;
  eyeOpenness?: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface CalibrationSample {
  feature: GazeFeature;
  screen: ScreenPoint;
}

export interface GazeCalibration {
  xCoefficients: [number, number, number];
  yCoefficients: [number, number, number];
}

type Vector3 = [number, number, number];
type Matrix3 = [Vector3, Vector3, Vector3];

function determinant(
  a: number, b: number, c: number,
  d: number, e: number, f: number,
  g: number, h: number, i: number,
): number {
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

function solve3x3(matrix: Matrix3, vector: Vector3): Vector3 | null {
  const [a, b, c] = matrix[0];
  const [d, e, f] = matrix[1];
  const [g, h, i] = matrix[2];
  const divisor = determinant(a, b, c, d, e, f, g, h, i);
  if (Math.abs(divisor) < 1e-8) return null;

  return [
    determinant(vector[0], b, c, vector[1], e, f, vector[2], h, i) / divisor,
    determinant(a, vector[0], c, d, vector[1], f, g, vector[2], i) / divisor,
    determinant(a, b, vector[0], d, e, vector[1], g, h, vector[2]) / divisor,
  ];
}

export function fitCalibration(samples: CalibrationSample[]): GazeCalibration | null {
  if (samples.length < 3) return null;

  let xx = 0;
  let xy = 0;
  let xSum = 0;
  let yy = 0;
  let ySum = 0;
  let xToScreenX = 0;
  let yToScreenX = 0;
  let screenXSum = 0;
  let xToScreenY = 0;
  let yToScreenY = 0;
  let screenYSum = 0;

  for (const { feature, screen } of samples) {
    xx += feature.x * feature.x;
    xy += feature.x * feature.y;
    xSum += feature.x;
    yy += feature.y * feature.y;
    ySum += feature.y;
    xToScreenX += feature.x * screen.x;
    yToScreenX += feature.y * screen.x;
    screenXSum += screen.x;
    xToScreenY += feature.x * screen.y;
    yToScreenY += feature.y * screen.y;
    screenYSum += screen.y;
  }

  const count = samples.length;
  const normal: Matrix3 = [
    [xx, xy, xSum],
    [xy, yy, ySum],
    [xSum, ySum, count],
  ];
  const xCoefficients = solve3x3(normal, [xToScreenX, yToScreenX, screenXSum]);
  const yCoefficients = solve3x3(normal, [xToScreenY, yToScreenY, screenYSum]);
  if (!xCoefficients || !yCoefficients) return null;
  return { xCoefficients, yCoefficients };
}

export function estimateScreenPoint(
  feature: GazeFeature,
  calibration: GazeCalibration,
): ScreenPoint {
  const x = calibration.xCoefficients[0] * feature.x
    + calibration.xCoefficients[1] * feature.y
    + calibration.xCoefficients[2];
  const y = calibration.yCoefficients[0] * feature.x
    + calibration.yCoefficients[1] * feature.y
    + calibration.yCoefficients[2];

  return {
    x: Math.max(0, Math.min(1, x)),
    y: Math.max(0, Math.min(1, y)),
  };
}

export function stabilizeHorizontalPoint(
  currentX: number,
  previous: ScreenPoint | null,
  smoothing = 0.2,
): ScreenPoint {
  const clampedX = Math.max(0, Math.min(1, currentX));
  const alpha = Math.max(0, Math.min(1, smoothing));
  const x = previous
    ? previous.x + alpha * (clampedX - previous.x)
    : clampedX;

  return { x, y: 0.5 };
}
