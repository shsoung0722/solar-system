import { useRef } from 'react';
import {
  EARTH_ORBIT_CONFIG,
  JUPITER_ORBIT_CONFIG,
  MARS_ORBIT_CONFIG,
  MERCURY_ORBIT_CONFIG,
  SATURN_ORBIT_CONFIG,
  VENUS_ORBIT_CONFIG,
} from '../simulation/orbitalMechanics';
import { ThemeId } from '../types/scene';
import { EarthGlobe } from './EarthGlobe';
import { GasGiant } from './GasGiant';
import { InnerPlanet } from './InnerPlanet';
import { OrbitTrack } from './OrbitTrack';
import { SunStar } from './SunStar';

interface SolarSystemProps {
  theme: ThemeId;
  orbitSpeed: number;
}

/**
 * Coordinates the blazing 3D Sun at (0,0,0) and 6 planets revolving smoothly
 * along spaced Keplerian elliptical orbits:
 * Mercury -> Venus -> Earth + Moon -> Mars -> Jupiter -> Ringed Saturn.
 */
export function SolarSystem({ theme, orbitSpeed }: SolarSystemProps) {
  const mercuryAngleRef = useRef<number>(MERCURY_ORBIT_CONFIG.initialAngle);
  const venusAngleRef = useRef<number>(VENUS_ORBIT_CONFIG.initialAngle);
  const earthAngleRef = useRef<number>(EARTH_ORBIT_CONFIG.initialAngle);
  const marsAngleRef = useRef<number>(MARS_ORBIT_CONFIG.initialAngle);
  const jupiterAngleRef = useRef<number>(JUPITER_ORBIT_CONFIG.initialAngle);
  const saturnAngleRef = useRef<number>(SATURN_ORBIT_CONFIG.initialAngle);

  return (
    <group>
      {/* Blazing Central Star */}
      <SunStar theme={theme} flowSpeed={orbitSpeed} />

      {/* Mercury (수성) */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={mercuryAngleRef}
        config={MERCURY_ORBIT_CONFIG}
        tubeRadius={0.014}
        accentColor="#cbd5e1"
        intensityScale={0.58}
      />
      <InnerPlanet
        kind="mercury"
        radius={0.32}
        orbitConfig={MERCURY_ORBIT_CONFIG}
        orbitAngleRef={mercuryAngleRef}
        flowSpeed={orbitSpeed}
        axialTiltRad={0.03}
        spinSpeed={0.14}
      />

      {/* Venus (금성) */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={venusAngleRef}
        config={VENUS_ORBIT_CONFIG}
        tubeRadius={0.016}
        accentColor="#fbbf24"
        intensityScale={0.68}
      />
      <InnerPlanet
        kind="venus"
        radius={0.62}
        orbitConfig={VENUS_ORBIT_CONFIG}
        orbitAngleRef={venusAngleRef}
        flowSpeed={orbitSpeed}
        axialTiltRad={0.05}
        spinSpeed={-0.08}
        atmoColor="#ffbe63"
        atmoStrength={1.25}
      />

      {/* Earth + Moon (지구 + 달) */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={earthAngleRef}
        config={EARTH_ORBIT_CONFIG}
        tubeRadius={0.022}
        intensityScale={1.08}
      />
      <EarthGlobe
        theme={theme}
        flowSpeed={orbitSpeed}
        orbitAngleRef={earthAngleRef}
      />

      {/* Mars (화성) */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={marsAngleRef}
        config={MARS_ORBIT_CONFIG}
        tubeRadius={0.018}
        accentColor="#f97316"
        intensityScale={0.74}
      />
      <InnerPlanet
        kind="mars"
        radius={0.56}
        orbitConfig={MARS_ORBIT_CONFIG}
        orbitAngleRef={marsAngleRef}
        flowSpeed={orbitSpeed}
        axialTiltRad={0.44}
        spinSpeed={0.28}
        atmoColor="#ff8859"
        atmoStrength={1.05}
      />

      {/* Jupiter (목성) — Banded Gas Giant with Great Red Spot */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={jupiterAngleRef}
        config={JUPITER_ORBIT_CONFIG}
        tubeRadius={0.044}
        accentColor="#e8a87c"
        intensityScale={0.86}
      />
      <GasGiant
        kind="jupiter"
        radius={2.15}
        orbitConfig={JUPITER_ORBIT_CONFIG}
        orbitAngleRef={jupiterAngleRef}
        orbitSpeed={orbitSpeed}
        axialTiltRad={0.055}
        spinSpeed={0.42}
        atmoColor="#f0bd88"
        atmoStrength={0.95}
      />

      {/* Saturn (토성) — Golden Gas Giant with Multi-Band Cassini Ring System */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={saturnAngleRef}
        config={SATURN_ORBIT_CONFIG}
        tubeRadius={0.052}
        accentColor="#f5d594"
        intensityScale={0.88}
      />
      <GasGiant
        kind="saturn"
        radius={1.82}
        orbitConfig={SATURN_ORBIT_CONFIG}
        orbitAngleRef={saturnAngleRef}
        orbitSpeed={orbitSpeed}
        axialTiltRad={0.466}
        spinSpeed={0.36}
        atmoColor="#f4d89c"
        atmoStrength={0.9}
        ringInnerRadius={2.35}
        ringOuterRadius={4.35}
      />
    </group>
  );
}
