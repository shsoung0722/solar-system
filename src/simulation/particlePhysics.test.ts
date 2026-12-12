import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFlowSpeed,
  clampOrbitSpeed,
  clampParticleCount,
  createGalaxyState,
  stepGalaxyPhysics,
} from './particlePhysics';
import { getThemeConfig, THEME_LIST } from '../config/themes';
import { DEFAULT_SETTINGS } from '../types/scene';
import { isLandCoordinate } from '../utils/earthGeography';

test('createGalaxyState distributes particles evenly across all 8 octants and full 3D space', () => {
  const count = 1600;
  const a = createGalaxyState(count, 12345);
  const b = createGalaxyState(count, 12345);

  assert.equal(a.positions.length, count * 3);
  assert.deepEqual(Array.from(a.positions), Array.from(b.positions));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const octants = [0, 0, 0, 0, 0, 0, 0, 0];

  for (let i = 0; i < count; i++) {
    assert.ok(a.radii[i] >= 2.8, `particle ${i} radius too small: ${a.radii[i]}`);
    assert.ok(a.radii[i] <= 120.0, `particle ${i} radius too large: ${a.radii[i]}`);
    assert.ok(a.sizes[i] > 0);

    const x = a.positions[i * 3];
    const y = a.positions[i * 3 + 1];
    const z = a.positions[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;

    const octantIdx = (x >= 0 ? 1 : 0) | (y >= 0 ? 2 : 0) | (z >= 0 ? 4 : 0);
    octants[octantIdx]++;
  }

  // Confirm particles span full 3D space evenly along X, Y, Z
  assert.ok(maxX - minX > 55.0, `expected full-space X spread, got ${maxX - minX}`);
  assert.ok(maxY - minY > 55.0, `expected full-space Y spread, got ${maxY - minY}`);
  assert.ok(maxZ - minZ > 55.0, `expected full-space Z spread, got ${maxZ - minZ}`);

  // Confirm isotropic even distribution across all 8 octants (~200 each +/- 30%)
  for (let q = 0; q < 8; q++) {
    assert.ok(
      octants[q] >= 140 && octants[q] <= 260,
      `octant ${q} unbalanced: ${octants[q]} / ${count}`,
    );
  }
});

test('earthGeography accurately distinguishes major continents from deep oceans', () => {
  assert.equal(isLandCoordinate(127.0, 37.5), true, 'Seoul / Korea should be land');
  assert.equal(isLandCoordinate(20.0, 5.0), true, 'Central Africa should be land');
  assert.equal(isLandCoordinate(-100.0, 40.0), true, 'North America should be land');
  assert.equal(isLandCoordinate(135.0, -25.0), true, 'Australia should be land');
  assert.equal(isLandCoordinate(15.0, 50.0), true, 'Central Europe should be land');

  assert.equal(isLandCoordinate(-150.0, 0.0), false, 'Central Pacific should be ocean');
  assert.equal(isLandCoordinate(-40.0, 25.0), false, 'Mid-Atlantic should be ocean');
  assert.equal(isLandCoordinate(80.0, -25.0), false, 'Indian Ocean should be ocean');
});

test('stepGalaxyPhysics reacts to particles at BOTH near and far depths along a 3D mouse ray', () => {
  const state = createGalaxyState(20, 777);

  const configureStationaryHome = (idx: number, hx: number, hy: number, hz: number) => {
    state.radii[idx] = 0;
    state.angles[idx] = 0;
    state.angularSpeeds[idx] = 0;
    state.phases[idx] = 0;
    const len = Math.hypot(hx, hy, hz);
    state.elevations[idx] = len;
    state.basisNx[idx] = hx / len;
    state.basisNy[idx] = hy / len;
    state.basisNz[idx] = hz / len;
    state.positions[idx * 3] = hx;
    state.positions[idx * 3 + 1] = hy;
    state.positions[idx * 3 + 2] = hz;
  };

  configureStationaryHome(0, 0.4, 0.1, 4.0);
  configureStationaryHome(1, 0.4, 0.1, -4.0);

  for (let step = 0; step < 12; step++) {
    stepGalaxyPhysics(state, {
      dt: 0.016,
      elapsed: step * 0.016,
      activeCount: 20,
      flowSpeed: 0,
      rayActive: true,
      rayOriginX: 0,
      rayOriginY: 0,
      rayOriginZ: 8,
      rayDirX: 0,
      rayDirY: 0,
      rayDirZ: -1,
      pointerSpeed: 1.5,
    });
  }

  const nearDisp = Math.hypot(
    state.positions[0] - 0.4,
    state.positions[1] - 0.1,
  );
  const farDisp = Math.hypot(
    state.positions[3] - 0.4,
    state.positions[4] - 0.1,
  );

  assert.ok(nearDisp > 0.15, `expected foreground particle along ray to scatter, got ${nearDisp}`);
  assert.ok(farDisp > 0.15, `expected background particle along ray to scatter too, got ${farDisp}`);
  assert.ok(state.energies[0] > 0.15 && state.energies[1] > 0.15);
});

test('clamping utilities and theme registry enforce safe bounds', () => {
  assert.equal(clampParticleCount(100), 600);
  assert.equal(clampParticleCount(99999), 6000);
  assert.equal(clampParticleCount(2200.4), 2200);
  assert.equal(clampFlowSpeed(-1), 0);
  assert.equal(clampFlowSpeed(10), 2.5);
  assert.equal(clampOrbitSpeed(-1), 0);
  assert.equal(clampOrbitSpeed(10), 3.0);

  // Verify particleSpeed = 0 pauses ambient orbital angles cleanly while > 0 advances
  const st = createGalaxyState(10, 42);
  const initialAngle = st.angles[0];
  stepGalaxyPhysics(st, {
    dt: 0.05,
    elapsed: 1.0,
    activeCount: 10,
    flowSpeed: 0,
    rayActive: false,
    rayOriginX: 0,
    rayOriginY: 0,
    rayOriginZ: 10,
    rayDirX: 0,
    rayDirY: 0,
    rayDirZ: -1,
    pointerSpeed: 0,
  });
  assert.equal(st.angles[0], initialAngle);

  stepGalaxyPhysics(st, {
    dt: 0.05,
    elapsed: 1.05,
    activeCount: 10,
    flowSpeed: 1.5,
    rayActive: false,
    rayOriginX: 0,
    rayOriginY: 0,
    rayOriginZ: 10,
    rayDirX: 0,
    rayDirY: 0,
    rayDirZ: -1,
    pointerSpeed: 0,
  });
  assert.notEqual(st.angles[0], initialAngle);

  assert.equal(DEFAULT_SETTINGS.orbitSpeed, 0.5);
  assert.equal(DEFAULT_SETTINGS.particleSpeed, 0.8);
  assert.equal(DEFAULT_SETTINGS.particleCount, 1000);

  assert.equal(THEME_LIST.length, 3);
  assert.equal(getThemeConfig('aurora').label, '오로라');
  assert.equal(getThemeConfig('cyberpunk').label, '사이버펑크');
  assert.equal(getThemeConfig('gold').label, '골드');
});
