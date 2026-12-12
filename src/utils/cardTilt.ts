export type HoverFinish = 'prism' | 'crystal' | 'velvet';

export interface TiltOptions {
  maxTiltDeg?: number;
  mediaParallaxPx?: number;
  foregroundParallaxPx?: number;
  shadowOffsetPx?: number;
  reducedMotion?: boolean;
}

export interface CardOpticalState {
  /** Normalized coordinates in [-1, 1] where (0, 0) is center */
  normX: number;
  normY: number;
  /** Pointer position in percent [0, 100] */
  pointerXPercent: number;
  pointerYPercent: number;
  /** CSS 3D rotation angles in degrees */
  rotateX: number;
  rotateY: number;
  /** Parallax translation offsets in pixels */
  mediaX: number;
  mediaY: number;
  foregroundX: number;
  foregroundY: number;
  /** Grounded drop-shadow offset opposite the light direction */
  shadowX: number;
  shadowY: number;
  /** Dynamic foil/refraction sweep angle & background position */
  foilAngleDeg: number;
  foilPosX: number;
  foilPosY: number;
  /** Normalized radial distance from center [0, 1] */
  edgeIntensity: number;
}

export const NEUTRAL_OPTICAL_STATE: CardOpticalState = {
  normX: 0,
  normY: 0,
  pointerXPercent: 50,
  pointerYPercent: 50,
  rotateX: 0,
  rotateY: 0,
  mediaX: 0,
  mediaY: 0,
  foregroundX: 0,
  foregroundY: 0,
  shadowX: 0,
  shadowY: 22,
  foilAngleDeg: 125,
  foilPosX: 50,
  foilPosY: 50,
  edgeIntensity: 0,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Computes normalized pointer position and synchronized 3D tilt, parallax,
 * directional shadow, and optical prism/sheen parameters from local card coordinates.
 */
export function computeCardOpticalState(
  localX: number,
  localY: number,
  width: number,
  height: number,
  options: TiltOptions = {},
): CardOpticalState {
  if (width <= 0 || height <= 0) {
    return NEUTRAL_OPTICAL_STATE;
  }

  const ratioX = clamp(localX / width, 0, 1);
  const ratioY = clamp(localY / height, 0, 1);

  const normX = clamp(ratioX * 2 - 1, -1, 1);
  const normY = clamp(ratioY * 2 - 1, -1, 1);

  const maxTiltDeg = options.reducedMotion ? 0 : (options.maxTiltDeg ?? 11.5);
  const mediaParallaxPx = options.reducedMotion
    ? 0
    : (options.mediaParallaxPx ?? 11);
  const foregroundParallaxPx = options.reducedMotion
    ? 0
    : (options.foregroundParallaxPx ?? 7.5);
  const shadowOffsetPx = options.reducedMotion
    ? 0
    : (options.shadowOffsetPx ?? 20);

  // Moving pointer right tilts right edge toward viewer (positive rotateY);
  // moving pointer up tilts top edge toward viewer (positive rotateX).
  const rotateY = roundTo(normX * maxTiltDeg, 2);
  const rotateX = roundTo(-normY * maxTiltDeg, 2);

  // Media moves subtly opposite foreground for genuine layered floating depth
  const mediaX = roundTo(-normX * mediaParallaxPx, 2);
  const mediaY = roundTo(-normY * mediaParallaxPx, 2);
  const foregroundX = roundTo(normX * foregroundParallaxPx, 2);
  const foregroundY = roundTo(normY * foregroundParallaxPx, 2);

  // Drop shadow casts opposite the virtual light at the cursor
  const shadowX = roundTo(-normX * shadowOffsetPx, 2);
  const shadowY = roundTo(24 - normY * (shadowOffsetPx * 0.65), 2);

  // Optical prism angle pivots naturally around the cursor vector
  const foilAngleDeg = roundTo(125 + normX * 26 - normY * 18, 1);
  const foilPosX = roundTo(50 + normX * 42, 1);
  const foilPosY = roundTo(50 + normY * 42, 1);

  const edgeIntensity = roundTo(
    clamp(Math.hypot(normX, normY) / Math.SQRT2, 0, 1),
    3,
  );

  return {
    normX: roundTo(normX, 3),
    normY: roundTo(normY, 3),
    pointerXPercent: roundTo(ratioX * 100, 1),
    pointerYPercent: roundTo(ratioY * 100, 1),
    rotateX,
    rotateY,
    mediaX,
    mediaY,
    foregroundX,
    foregroundY,
    shadowX,
    shadowY,
    foilAngleDeg,
    foilPosX,
    foilPosY,
    edgeIntensity,
  };
}

export function getFinishTiltConfig(finish: HoverFinish): TiltOptions {
  switch (finish) {
    case 'prism':
      return {
        maxTiltDeg: 11.5,
        mediaParallaxPx: 11,
        foregroundParallaxPx: 7.5,
        shadowOffsetPx: 20,
      };
    case 'crystal':
      return {
        maxTiltDeg: 13.5,
        mediaParallaxPx: 14,
        foregroundParallaxPx: 9,
        shadowOffsetPx: 24,
      };
    case 'velvet':
      return {
        maxTiltDeg: 7.5,
        mediaParallaxPx: 7,
        foregroundParallaxPx: 4.5,
        shadowOffsetPx: 14,
      };
  }
}
