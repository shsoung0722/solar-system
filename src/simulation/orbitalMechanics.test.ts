import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceOrbitAngle,
  computeSunDirectionFromPosition,
  EARTH_ORBIT_CONFIG,
  evaluateMoonOffset,
  evaluateOrbitPosition,
  JUPITER_ORBIT_CONFIG,
  MARS_ORBIT_CONFIG,
  MERCURY_ORBIT_CONFIG,
  MOON_ORBIT_CONFIG,
  NEPTUNE_ORBIT_CONFIG,
  OrbitConfig,
  SATURN_ORBIT_CONFIG,
  URANUS_ORBIT_CONFIG,
  VENUS_ORBIT_CONFIG,
} from './orbitalMechanics';

function measureOrbitRadiusBounds(config: OrbitConfig): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const pos = evaluateOrbitPosition(rad, config);
    const dist = Math.hypot(pos.x, pos.y, pos.z);
    if (dist < min) min = dist;
    if (dist > max) max = dist;
  }
  return { min, max };
}

test('8-planet solar system orbits are strictly ordered and non-overlapping from Sun to Neptune', () => {
  const sunRadius = 2.05;
  const jupiterRadius = 2.15;
  const saturnRingOuter = 4.35;
  const uranusRingOuter = 2.45;
  const neptuneRadius = 1.32;

  const mercury = measureOrbitRadiusBounds(MERCURY_ORBIT_CONFIG);
  const venus = measureOrbitRadiusBounds(VENUS_ORBIT_CONFIG);
  const earth = measureOrbitRadiusBounds(EARTH_ORBIT_CONFIG);
  const mars = measureOrbitRadiusBounds(MARS_ORBIT_CONFIG);
  const jupiter = measureOrbitRadiusBounds(JUPITER_ORBIT_CONFIG);
  const saturn = measureOrbitRadiusBounds(SATURN_ORBIT_CONFIG);
  const uranus = measureOrbitRadiusBounds(URANUS_ORBIT_CONFIG);
  const neptune = measureOrbitRadiusBounds(NEPTUNE_ORBIT_CONFIG);

  assert.ok(mercury.min > sunRadius + 1.5, `Mercury too close to Sun: ${mercury.min}`);
  assert.ok(venus.min > mercury.max + 1.5, `Venus overlaps Mercury: ${venus.min} vs ${mercury.max}`);
  assert.ok(
    earth.min - MOON_ORBIT_CONFIG.radius > venus.max + 0.8,
    `Earth+Moon overlaps Venus`,
  );
  assert.ok(
    mars.min > earth.max + MOON_ORBIT_CONFIG.radius + 0.8,
    `Mars overlaps Earth+Moon`,
  );
  assert.ok(
    jupiter.min - jupiterRadius > mars.max + 28.0,
    `Jupiter should sit widely beyond Mars: ${jupiter.min - jupiterRadius} vs ${mars.max}`,
  );
  assert.ok(
    saturn.min - saturnRingOuter > jupiter.max + jupiterRadius + 12.0,
    `Saturn should sit widely beyond Jupiter: ${saturn.min - saturnRingOuter} vs ${jupiter.max + jupiterRadius}`,
  );
  assert.ok(
    uranus.min - uranusRingOuter > saturn.max + saturnRingOuter + 10.0,
    `Uranus should sit widely beyond Saturn: ${uranus.min - uranusRingOuter} vs ${saturn.max + saturnRingOuter}`,
  );
  assert.ok(
    neptune.min - neptuneRadius > uranus.max + uranusRingOuter + 10.0,
    `Neptune should sit widely beyond Uranus: ${neptune.min - neptuneRadius} vs ${uranus.max + uranusRingOuter}`,
  );
});

test('Keplerian orbital speeds decrease monotonically from Mercury out to Neptune', () => {
  assert.ok(MERCURY_ORBIT_CONFIG.baseAngularSpeed > VENUS_ORBIT_CONFIG.baseAngularSpeed);
  assert.ok(VENUS_ORBIT_CONFIG.baseAngularSpeed > EARTH_ORBIT_CONFIG.baseAngularSpeed);
  assert.ok(EARTH_ORBIT_CONFIG.baseAngularSpeed > MARS_ORBIT_CONFIG.baseAngularSpeed);
  assert.ok(MARS_ORBIT_CONFIG.baseAngularSpeed > JUPITER_ORBIT_CONFIG.baseAngularSpeed);
  assert.ok(JUPITER_ORBIT_CONFIG.baseAngularSpeed > SATURN_ORBIT_CONFIG.baseAngularSpeed);
  assert.ok(SATURN_ORBIT_CONFIG.baseAngularSpeed > URANUS_ORBIT_CONFIG.baseAngularSpeed);
  assert.ok(URANUS_ORBIT_CONFIG.baseAngularSpeed > NEPTUNE_ORBIT_CONFIG.baseAngularSpeed);
});

test('computeSunDirectionFromPosition always yields a unit vector pointing directly from any planet to the Sun', () => {
  for (const config of [
    MERCURY_ORBIT_CONFIG,
    VENUS_ORBIT_CONFIG,
    EARTH_ORBIT_CONFIG,
    MARS_ORBIT_CONFIG,
    JUPITER_ORBIT_CONFIG,
    SATURN_ORBIT_CONFIG,
    URANUS_ORBIT_CONFIG,
    NEPTUNE_ORBIT_CONFIG,
  ]) {
    for (const angle of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const pos = evaluateOrbitPosition(angle, config);
      const dir = computeSunDirectionFromPosition(pos);
      const len = Math.hypot(dir.x, dir.y, dir.z);
      assert.ok(Math.abs(len - 1) < 1e-6);

      const posLen = Math.hypot(pos.x, pos.y, pos.z);
      const dot = pos.x * dir.x + pos.y * dir.y + pos.z * dir.z;
      assert.ok(Math.abs(dot + posLen) < 1e-5);
    }
  }
});

test('evaluateMoonOffset maintains exact lunar orbital radius on its inclined plane', () => {
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const off = evaluateMoonOffset(angle, MOON_ORBIT_CONFIG);
    const r = Math.hypot(off.x, off.y, off.z);
    assert.ok(Math.abs(r - MOON_ORBIT_CONFIG.radius) < 1e-6);
  }
});

test('advanceOrbitAngle advances monotonically with flowSpeed and pauses at 0', () => {
  const paused = advanceOrbitAngle(1.0, 0.05, 0, 0.2);
  assert.equal(paused, 1.0);

  const slow = advanceOrbitAngle(1.0, 0.05, 0.5, 0.2);
  const fast = advanceOrbitAngle(1.0, 0.05, 2.0, 0.2);
  assert.ok(slow > 1.0);
  assert.ok(fast > slow);
});
