export interface OrbitConfig {
  semiMajorAxis: number;
  semiMinorAxis: number;
  focalOffsetX: number;
  inclinationRad: number;
  initialAngle: number;
  baseAngularSpeed: number;
}

export interface MoonOrbitConfig {
  radius: number;
  inclinationRad: number;
  initialAngle: number;
  baseAngularSpeed: number;
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

/**
 * Eight-Planet Solar System Keplerian orbital parameters around the Sun at (0,0,0):
 * Sun (r=2.05) -> Mercury (4.65) -> Venus (7.6) -> Earth + Moon (11.4)
 * -> Mars (15.8) -> Jupiter (52.0) -> Ringed Saturn (78.0)
 * -> Tilted Ringed Uranus (106.0) -> Deep-Blue Neptune (134.0)
 */
export const MERCURY_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 4.65,
  semiMinorAxis: 4.35,
  focalOffsetX: -0.3,
  inclinationRad: 0.08,
  initialAngle: 0.88,
  baseAngularSpeed: 0.42,
};

export const VENUS_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 7.6,
  semiMinorAxis: 7.35,
  focalOffsetX: -0.15,
  inclinationRad: -0.05,
  initialAngle: -0.82,
  baseAngularSpeed: 0.25,
};

export const EARTH_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 11.4,
  semiMinorAxis: 10.6,
  focalOffsetX: -0.4,
  inclinationRad: -0.07,
  initialAngle: 2.58,
  baseAngularSpeed: 0.145,
};

export const MARS_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 15.8,
  semiMinorAxis: 14.7,
  focalOffsetX: -0.85,
  inclinationRad: 0.06,
  initialAngle: -0.26,
  baseAngularSpeed: 0.092,
};

export const JUPITER_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 52.0,
  semiMinorAxis: 48.8,
  focalOffsetX: -1.6,
  inclinationRad: -0.045,
  // Wide outer-left arc far beyond the inner rocky zone
  initialAngle: 3.46,
  baseAngularSpeed: 0.042,
};

export const SATURN_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 78.0,
  semiMinorAxis: 73.2,
  focalOffsetX: -2.4,
  inclinationRad: 0.055,
  // Grand outer upper-right sweep clear of bottom-right control panel
  initialAngle: -0.5,
  baseAngularSpeed: 0.024,
};

export const URANUS_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 106.0,
  semiMinorAxis: 99.8,
  focalOffsetX: -3.2,
  inclinationRad: -0.032,
  // Distant icy aquamarine orbit on the lower-left outer arc
  initialAngle: 2.18,
  baseAngularSpeed: 0.015,
};

export const NEPTUNE_ORBIT_CONFIG: OrbitConfig = {
  semiMajorAxis: 134.0,
  semiMinorAxis: 127.5,
  focalOffsetX: -2.6,
  inclinationRad: 0.048,
  // Outermost sapphire ice-giant frontier on the upper-left arc
  initialAngle: -1.92,
  baseAngularSpeed: 0.01,
};

export const MOON_ORBIT_CONFIG: MoonOrbitConfig = {
  radius: 1.68,
  inclinationRad: 0.22,
  initialAngle: 1.15,
  baseAngularSpeed: 0.72,
};

/**
 * Evaluates a point along an inclined 3D elliptical heliocentric orbit centered around the Sun at (0,0,0).
 */
export function evaluateOrbitPosition(
  angle: number,
  config: OrbitConfig = EARTH_ORBIT_CONFIG,
  out: Vec3Tuple = { x: 0, y: 0, z: 0 },
): Vec3Tuple {
  const localX = Math.cos(angle) * config.semiMajorAxis + config.focalOffsetX;
  const localZ = Math.sin(angle) * config.semiMinorAxis;

  const cosInc = Math.cos(config.inclinationRad);
  const sinInc = Math.sin(config.inclinationRad);

  out.x = localX;
  out.y = -localZ * sinInc;
  out.z = localZ * cosInc;
  return out;
}

/**
 * Computes the unit vector from a planet's world position directly toward the Sun at (0,0,0).
 * Drives real-time dynamic day/night illumination, cloud shadows, ring shadows, and ocean sun-glint.
 */
export function computeSunDirectionFromPosition(
  pos: Vec3Tuple,
  out: Vec3Tuple = { x: 1, y: 0, z: 0 },
): Vec3Tuple {
  const dx = -pos.x;
  const dy = -pos.y;
  const dz = -pos.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) {
    out.x = 1;
    out.y = 0;
    out.z = 0;
    return out;
  }
  out.x = dx / len;
  out.y = dy / len;
  out.z = dz / len;
  return out;
}

/**
 * Evaluates the Moon's local offset relative to Earth's center on an inclined circular orbit.
 */
export function evaluateMoonOffset(
  moonAngle: number,
  config: MoonOrbitConfig = MOON_ORBIT_CONFIG,
  out: Vec3Tuple = { x: 0, y: 0, z: 0 },
): Vec3Tuple {
  const lx = Math.cos(moonAngle) * config.radius;
  const lz = Math.sin(moonAngle) * config.radius;
  const cosInc = Math.cos(config.inclinationRad);
  const sinInc = Math.sin(config.inclinationRad);

  out.x = lx;
  out.y = lz * sinInc;
  out.z = lz * cosInc;
  return out;
}

/**
 * Advances orbital angle smoothly according to orbitSpeed (pauses cleanly at 0).
 */
export function advanceOrbitAngle(
  currentAngle: number,
  dt: number,
  flowSpeed: number,
  baseAngularSpeed: number,
): number {
  const safeDt = Math.max(0, Math.min(dt, 0.1));
  const speedScale = flowSpeed <= 0.001 ? 0 : 0.22 + flowSpeed * 0.78;
  return currentAngle + safeDt * baseAngularSpeed * speedScale;
}
