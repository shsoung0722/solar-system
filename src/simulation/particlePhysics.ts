import {
  MAX_FLOW_SPEED,
  MAX_ORBIT_SPEED,
  MAX_PARTICLES,
  MIN_FLOW_SPEED,
  MIN_ORBIT_SPEED,
  MIN_PARTICLES,
} from '../types/scene';

export interface GalaxyParticleState {
  maxCount: number;
  positions: Float32Array;
  velocities: Float32Array;
  radii: Float32Array;
  angles: Float32Array;
  elevations: Float32Array;
  angularSpeeds: Float32Array;
  sizes: Float32Array;
  phases: Float32Array;
  colorMix: Float32Array;
  energies: Float32Array;
  // Per-particle orthonormal 3D orbital frame (U, V in orbital plane; N normal)
  basisUx: Float32Array;
  basisUy: Float32Array;
  basisUz: Float32Array;
  basisVx: Float32Array;
  basisVy: Float32Array;
  basisVz: Float32Array;
  basisNx: Float32Array;
  basisNy: Float32Array;
  basisNz: Float32Array;
}

export interface GalaxyStepParams {
  dt: number;
  elapsed: number;
  activeCount: number;
  flowSpeed: number;
  rayActive: boolean;
  rayOriginX: number;
  rayOriginY: number;
  rayOriginZ: number;
  rayDirX: number;
  rayDirY: number;
  rayDirZ: number;
  pointerSpeed: number;
}

export function clampParticleCount(count: number): number {
  if (!Number.isFinite(count)) return MIN_PARTICLES;
  return Math.max(MIN_PARTICLES, Math.min(MAX_PARTICLES, Math.round(count)));
}

export function clampFlowSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  return Math.max(MIN_FLOW_SPEED, Math.min(MAX_FLOW_SPEED, speed));
}

export function clampOrbitSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  return Math.max(MIN_ORBIT_SPEED, Math.min(MAX_ORBIT_SPEED, speed));
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes an orthonormal basis (U, V, N) from an orbital plane's tiltX and tiltZ
 * angles so each particle orbits smoothly on its own 3D plane with zero per-frame
 * matrix allocations.
 */
function writeOrbitalBasis(
  i: number,
  tiltX: number,
  tiltZ: number,
  state: Pick<
    GalaxyParticleState,
    | 'basisUx'
    | 'basisUy'
    | 'basisUz'
    | 'basisVx'
    | 'basisVy'
    | 'basisVz'
    | 'basisNx'
    | 'basisNy'
    | 'basisNz'
  >,
): void {
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);

  // Rotate canonical (1,0,0), (0,0,1), (0,1,0) by Rz(tiltZ) * Rx(tiltX)
  // U = Rz * Rx * (1, 0, 0) = (cz, sz, 0)
  state.basisUx[i] = cz;
  state.basisUy[i] = sz;
  state.basisUz[i] = 0;

  // V = Rz * Rx * (0, 0, 1) = (sz * sx, -cz * sx, cx)
  state.basisVx[i] = sz * sx;
  state.basisVy[i] = -cz * sx;
  state.basisVz[i] = cx;

  // N = Rz * Rx * (0, 1, 0) = (-sz * cx, cz * cx, sx)
  state.basisNx[i] = -sz * cx;
  state.basisNy[i] = cz * cx;
  state.basisNz[i] = sx;
}

/**
 * Generates a rich, 3D volumetric galaxy + cross-inclined orbital streams +
 * full spherical cosmic stardust nebula around the central liquid-chrome core.
 */
export function createGalaxyState(
  maxCount: number = MAX_PARTICLES,
  seed: number = 202604,
): GalaxyParticleState {
  const rng = mulberry32(seed);
  const positions = new Float32Array(maxCount * 3);
  const velocities = new Float32Array(maxCount * 3);
  const radii = new Float32Array(maxCount);
  const angles = new Float32Array(maxCount);
  const elevations = new Float32Array(maxCount);
  const angularSpeeds = new Float32Array(maxCount);
  const sizes = new Float32Array(maxCount);
  const phases = new Float32Array(maxCount);
  const colorMix = new Float32Array(maxCount);
  const energies = new Float32Array(maxCount);

  const basisUx = new Float32Array(maxCount);
  const basisUy = new Float32Array(maxCount);
  const basisUz = new Float32Array(maxCount);
  const basisVx = new Float32Array(maxCount);
  const basisVy = new Float32Array(maxCount);
  const basisVz = new Float32Array(maxCount);
  const basisNx = new Float32Array(maxCount);
  const basisNy = new Float32Array(maxCount);
  const basisNz = new Float32Array(maxCount);

  for (let i = 0; i < maxCount; i++) {
    // Isotropic 3D spherical direction — perfectly even density across all 8 octants
    const cosPhi = 2 * rng() - 1;
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const theta = rng() * Math.PI * 2;

    const dirX = sinPhi * Math.cos(theta);
    const dirY = cosPhi;
    const dirZ = sinPhi * Math.sin(theta);

    // Smoothly balanced radial distribution from outside the Sun (3.0)
    // far beyond Saturn's 56.5-unit orbit into deep cosmic space (118.0)
    const radialSample = Math.pow(rng(), 0.48);
    const radius = 3.0 + radialSample * 115.0;

    // Build an orthonormal 3D orbital plane passing cleanly through (dirX, dirY, dirZ)
    // with a random inclination around that axis so stars drift smoothly in all directions
    const refX = Math.abs(dirY) < 0.9 ? 0 : 1;
    const refY = Math.abs(dirY) < 0.9 ? 1 : 0;
    const refZ = 0;

    // t1 = normalize(dir x ref)
    let t1x = dirY * refZ - dirZ * refY;
    let t1y = dirZ * refX - dirX * refZ;
    let t1z = dirX * refY - dirY * refX;
    const t1Len = Math.hypot(t1x, t1y, t1z) || 1;
    t1x /= t1Len;
    t1y /= t1Len;
    t1z /= t1Len;

    // t2 = dir x t1
    const t2x = dirY * t1z - dirZ * t1y;
    const t2y = dirZ * t1x - dirX * t1z;
    const t2z = dirX * t1y - dirY * t1x;

    // Randomize the orbital heading vector V in the tangent plane spanned by (t1, t2)
    const heading = rng() * Math.PI * 2;
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);

    basisUx[i] = dirX;
    basisUy[i] = dirY;
    basisUz[i] = dirZ;

    const vx = t1x * cosH + t2x * sinH;
    const vy = t1y * cosH + t2y * sinH;
    const vz = t1z * cosH + t2z * sinH;
    basisVx[i] = vx;
    basisVy[i] = vy;
    basisVz[i] = vz;

    // Normal N = U x V for subtle organic breathing motion
    basisNx[i] = dirY * vz - dirZ * vy;
    basisNy[i] = dirZ * vx - dirX * vz;
    basisNz[i] = dirX * vy - dirY * vx;

    // Gentle, calm cosmic orbital speed (inner particles drift slightly faster)
    const angularSpeed =
      (0.14 / Math.pow(radius * 0.38, 0.72)) * (0.75 + rng() * 0.5);

    radii[i] = radius;
    angles[i] = 0;
    elevations[i] = 0;
    angularSpeeds[i] = angularSpeed;
    sizes[i] = 0.8 + Math.pow(rng(), 1.35) * 2.15;
    phases[i] = rng() * Math.PI * 2;
    colorMix[i] = Math.min(
      1,
      Math.max(0, radialSample * 0.7 + rng() * 0.35),
    );
    energies[i] = 0;

    // Initial position at angle = 0 is simply dir * radius
    const i3 = i * 3;
    positions[i3] = dirX * radius;
    positions[i3 + 1] = dirY * radius;
    positions[i3 + 2] = dirZ * radius;
  }

  return {
    maxCount,
    positions,
    velocities,
    radii,
    angles,
    elevations,
    angularSpeeds,
    sizes,
    phases,
    colorMix,
    energies,
    basisUx,
    basisUy,
    basisUz,
    basisVx,
    basisVy,
    basisVz,
    basisNx,
    basisNy,
    basisNz,
  };
}

/**
 * Advances 3D volumetric orbital motion and full-depth 3D mouse-ray fluid physics:
 * particles at ANY depth along the camera-to-cursor ray smoothly part radially
 * perpendicular to the ray and curl in a screen-aligned fluid vortex before
 * elastically returning to their 3D orbits.
 * Zero heap allocations per call.
 */
export function stepGalaxyPhysics(
  state: GalaxyParticleState,
  params: GalaxyStepParams,
): void {
  const dt = Math.min(Math.max(params.dt, 0.001), 0.05);
  const count = Math.min(
    state.maxCount,
    Math.max(0, Math.floor(params.activeCount)),
  );
  const clampedSpeed = clampFlowSpeed(params.flowSpeed);
  const speedScale = clampedSpeed <= 0.001 ? 0 : clampedSpeed;
  const elapsed = params.elapsed;

  const {
    positions,
    velocities,
    radii,
    angles,
    elevations,
    angularSpeeds,
    phases,
    energies,
    basisUx,
    basisUy,
    basisUz,
    basisVx,
    basisVy,
    basisVz,
    basisNx,
    basisNy,
    basisNz,
  } = state;

  const pointerBoost = 1.0 + Math.min(params.pointerSpeed, 3.2) * 0.6;
  const springStiffness = 4.4;
  const damping = Math.exp(-3.5 * dt);
  const energyDecay = Math.exp(-2.6 * dt);

  const rayActive = params.rayActive;
  const rox = params.rayOriginX;
  const roy = params.rayOriginY;
  const roz = params.rayOriginZ;
  const rdx = params.rayDirX;
  const rdy = params.rayDirY;
  const rdz = params.rayDirZ;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;

    // 1. Incrementally rotating 3D orbital target home position (zero jump on slider drag)
    angles[i] += dt * angularSpeeds[i] * speedScale;
    const currentAngle = angles[i];
    const r = radii[i];
    const cosA = Math.cos(currentAngle) * r;
    const sinA = Math.sin(currentAngle) * r;
    const elev =
      elevations[i] +
      Math.sin(elapsed * 0.72 + phases[i]) * (speedScale > 0 ? 0.16 : 0.0);

    const homeX = basisUx[i] * cosA + basisVx[i] * sinA + basisNx[i] * elev;
    const homeY = basisUy[i] * cosA + basisVy[i] * sinA + basisNy[i] * elev;
    const homeZ = basisUz[i] * cosA + basisVz[i] * sinA + basisNz[i] * elev;

    let px = positions[i3];
    let py = positions[i3 + 1];
    let pz = positions[i3 + 2];

    let vx = velocities[i3];
    let vy = velocities[i3 + 1];
    let vz = velocities[i3 + 2];

    // 2. Elastic spring pull toward rotating 3D orbit home
    let ax = (homeX - px) * springStiffness;
    let ay = (homeY - py) * springStiffness;
    let az = (homeZ - pz) * springStiffness;

    let energy = energies[i] * energyDecay;

    // 3. Full-depth 3D mouse ray fluid repulsion + ray-aligned vortex swirl
    if (rayActive) {
      const ox = px - rox;
      const oy = py - roy;
      const oz = pz - roz;

      // Distance along the viewing ray in front of the camera
      const t = ox * rdx + oy * rdy + oz * rdz;

      if (t > 0.35 && t < 300.0) {
        // Perpendicular vector from the 3D mouse ray to the particle
        const dx = ox - rdx * t;
        const dy = oy - rdy * t;
        const dz = oz - rdz * t;
        const distSq = dx * dx + dy * dy + dz * dz;

        // Perspective-conical fluid brush radius keeps screen-space feel consistent at every depth
        const localRadius = Math.max(1.5, Math.min(14.0, t * 0.20));
        const localRadiusSq = localRadius * localRadius;

        if (distSq < localRadiusSq && distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const falloff = 1.0 - dist / localRadius;
          const smoothFalloff = falloff * falloff;
          const invDist = 1.0 / dist;
          const nx = dx * invDist;
          const ny = dy * invDist;
          const nz = dz * invDist;

          // Radial fluid parting outward perpendicular to the camera ray
          const repel = 21.0 * smoothFalloff * pointerBoost;
          ax += nx * repel;
          ay += ny * repel;
          az += nz * repel;

          // Screen-aligned 3D vortex curl: swirlDir = rayDir x normal
          const sx = rdy * nz - rdz * ny;
          const sy = rdz * nx - rdx * nz;
          const sz = rdx * ny - rdy * nx;
          const swirl = 12.5 * smoothFalloff * pointerBoost;
          ax += sx * swirl;
          ay += sy * swirl;
          az += sz * swirl;

          // Subtle gentle push along depth axis for authentic 3D volumetric wake
          const wake = 2.4 * smoothFalloff * pointerBoost;
          ax += rdx * wake;
          ay += rdy * wake;
          az += rdz * wake;

          const targetEnergy = Math.min(1.0, smoothFalloff * 1.5);
          if (targetEnergy > energy) {
            energy = targetEnergy;
          }
        }
      }
    }

    // 4. Integrate velocity with viscous fluid damping
    vx = (vx + ax * dt) * damping;
    vy = (vy + ay * dt) * damping;
    vz = (vz + az * dt) * damping;

    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;

    positions[i3] = px;
    positions[i3 + 1] = py;
    positions[i3 + 2] = pz;

    velocities[i3] = vx;
    velocities[i3 + 1] = vy;
    velocities[i3 + 2] = vz;

    energies[i] = energy;
  }
}
