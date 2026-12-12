import { MutableRefObject, useCallback, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CelestialBodyId,
  HoverAnchorState,
  RegisterBodyFn,
  RegisteredCelestialBody,
} from '../config/celestialBodies';
import {
  EARTH_ORBIT_CONFIG,
  JUPITER_ORBIT_CONFIG,
  MARS_ORBIT_CONFIG,
  MERCURY_ORBIT_CONFIG,
  NEPTUNE_ORBIT_CONFIG,
  SATURN_ORBIT_CONFIG,
  URANUS_ORBIT_CONFIG,
  VENUS_ORBIT_CONFIG,
} from '../simulation/orbitalMechanics';
import { ThemeId } from '../types/scene';
import { EarthGlobe } from './EarthGlobe';
import { GasGiant } from './GasGiant';
import { InnerPlanet } from './InnerPlanet';
import { OrbitTrack } from './OrbitTrack';
import { TelemetryRefState } from './SpaceRobotCompanion';
import { SunStar } from './SunStar';

interface SolarSystemProps {
  theme: ThemeId;
  orbitSpeed: number;
  activeBodyId: CelestialBodyId | null;
  hoverAnchorRef: MutableRefObject<HoverAnchorState>;
  telemetryRef?: MutableRefObject<TelemetryRefState>;
  onBodyHoverChange: (bodyId: CelestialBodyId | null) => void;
  onCanvasDragStart: () => void;
}

const _worldPos = new THREE.Vector3();
const _ndcPos = new THREE.Vector3();

/**
 * Coordinates the blazing 3D Sun at (0,0,0) and 8 planets revolving smoothly
 * along spaced Keplerian elliptical orbits:
 * Mercury -> Venus -> Earth + Moon -> Mars -> Jupiter -> Ringed Saturn -> Tilted Ringed Uranus -> Neptune.
 */
export function SolarSystem({
  theme,
  orbitSpeed,
  activeBodyId,
  hoverAnchorRef,
  telemetryRef,
  onBodyHoverChange,
  onCanvasDragStart,
}: SolarSystemProps) {
  const { camera, gl, size } = useThree();

  const mercuryAngleRef = useRef<number>(MERCURY_ORBIT_CONFIG.initialAngle);
  const venusAngleRef = useRef<number>(VENUS_ORBIT_CONFIG.initialAngle);
  const earthAngleRef = useRef<number>(EARTH_ORBIT_CONFIG.initialAngle);
  const marsAngleRef = useRef<number>(MARS_ORBIT_CONFIG.initialAngle);
  const jupiterAngleRef = useRef<number>(JUPITER_ORBIT_CONFIG.initialAngle);
  const saturnAngleRef = useRef<number>(SATURN_ORBIT_CONFIG.initialAngle);
  const uranusAngleRef = useRef<number>(URANUS_ORBIT_CONFIG.initialAngle);
  const neptuneAngleRef = useRef<number>(NEPTUNE_ORBIT_CONFIG.initialAngle);

  const bodiesRef = useRef<Map<CelestialBodyId, RegisteredCelestialBody>>(
    new Map(),
  );
  const pointerRef = useRef({
    x: 0,
    y: 0,
    overCanvas: false,
    dragging: false,
  });
  const lastHoveredIdRef = useRef<CelestialBodyId | null>(null);
  const activeBodyIdRef = useRef<CelestialBodyId | null>(activeBodyId);
  activeBodyIdRef.current = activeBodyId;

  const registerBody = useCallback<RegisterBodyFn>((id, object, radius) => {
    if (object) {
      bodiesRef.current.set(id, { id, object, radius });
    } else {
      bodiesRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    const dom = gl.domElement;

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = e.clientX;
      pointerRef.current.y = e.clientY;
      pointerRef.current.overCanvas = true;
    };
    const onPointerLeave = () => {
      pointerRef.current.overCanvas = false;
      if (lastHoveredIdRef.current !== null) {
        lastHoveredIdRef.current = null;
        dom.style.cursor = '';
        onBodyHoverChange(null);
      }
    };
    const onPointerDown = () => {
      pointerRef.current.dragging = true;
      if (lastHoveredIdRef.current !== null) {
        lastHoveredIdRef.current = null;
        dom.style.cursor = '';
      }
      onCanvasDragStart();
    };
    const onPointerUp = () => {
      pointerRef.current.dragging = false;
    };

    dom.addEventListener('pointermove', onPointerMove, { passive: true });
    dom.addEventListener('pointerleave', onPointerLeave);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerleave', onPointerLeave);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      dom.style.cursor = '';
    };
  }, [gl, onBodyHoverChange, onCanvasDragStart]);

  useFrame(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const fovRad = THREE.MathUtils.degToRad(persp.fov || 44);
    const projScale = size.height / (2 * Math.tan(fovRad * 0.5));
    const rect = gl.domElement.getBoundingClientRect();

    let bestHit: CelestialBodyId | null = null;
    let bestHitDepth = Infinity;
    let nearestBodyId: CelestialBodyId | null = null;
    let nearestBodyDist = Infinity;
    let activeAnchorUpdated = false;

    const checkHover =
      pointerRef.current.overCanvas && !pointerRef.current.dragging;
    const px = pointerRef.current.x;
    const py = pointerRef.current.y;
    const currentActiveId = activeBodyIdRef.current;

    bodiesRef.current.forEach((entry) => {
      entry.object.getWorldPosition(_worldPos);
      const dist = camera.position.distanceTo(_worldPos);
      if (dist < nearestBodyDist) {
        nearestBodyDist = dist;
        nearestBodyId = entry.id;
      }

      _ndcPos.copy(_worldPos).project(camera);

      const inFront = _ndcPos.z > -1 && _ndcPos.z < 1;
      const screenX = rect.left + (_ndcPos.x * 0.5 + 0.5) * rect.width;
      const screenY = rect.top + (-_ndcPos.y * 0.5 + 0.5) * rect.height;
      const screenRadius = dist > 0.001 ? (entry.radius / dist) * projScale : 0;

      if (entry.id === 'earth' && telemetryRef) {
        telemetryRef.current.earthScreenX = screenX;
        telemetryRef.current.earthScreenY = screenY;
        telemetryRef.current.earthVisible = inFront;
      }

      if (entry.id === currentActiveId) {
        hoverAnchorRef.current.screenX = screenX;
        hoverAnchorRef.current.screenY = screenY;
        hoverAnchorRef.current.screenRadius = screenRadius;
        hoverAnchorRef.current.visible = inFront;
        activeAnchorUpdated = true;
      }

      if (checkHover && inFront) {
        // Comfortable minimum hit radius so tiny/distant planets remain easy to hover at any zoom
        const hitRadius = Math.max(screenRadius * 1.18, 16);
        const dx = px - screenX;
        const dy = py - screenY;
        if (dx * dx + dy * dy <= hitRadius * hitRadius && dist < bestHitDepth) {
          bestHitDepth = dist;
          bestHit = entry.id;
          // Pre-populate anchor immediately so first frame of card open has exact coordinates
          if (bestHit !== currentActiveId) {
            hoverAnchorRef.current.screenX = screenX;
            hoverAnchorRef.current.screenY = screenY;
            hoverAnchorRef.current.screenRadius = screenRadius;
            hoverAnchorRef.current.visible = true;
          }
        }
      }
    });

    if (telemetryRef) {
      telemetryRef.current.cameraDistance = camera.position.length();
      telemetryRef.current.nearestBodyId = nearestBodyId;
    }

    if (currentActiveId && !activeAnchorUpdated) {
      hoverAnchorRef.current.visible = false;
    }

    if (bestHit !== lastHoveredIdRef.current) {
      lastHoveredIdRef.current = bestHit;
      gl.domElement.style.cursor = bestHit ? 'pointer' : '';
      onBodyHoverChange(bestHit);
    }
  });

  return (
    <group>
      {/* Blazing Central Star */}
      <SunStar
        theme={theme}
        flowSpeed={orbitSpeed}
        onRegisterBody={registerBody}
      />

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
        onRegisterBody={registerBody}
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
        onRegisterBody={registerBody}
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
        onRegisterBody={registerBody}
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
        onRegisterBody={registerBody}
      />

      {/* Jupiter (목성) — Banded Gas Giant with Great Red Spot */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={jupiterAngleRef}
        config={JUPITER_ORBIT_CONFIG}
        tubeRadius={0.048}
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
        onRegisterBody={registerBody}
      />

      {/* Saturn (토성) — Golden Gas Giant with Multi-Band Cassini Ring System */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={saturnAngleRef}
        config={SATURN_ORBIT_CONFIG}
        tubeRadius={0.058}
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
        onRegisterBody={registerBody}
      />

      {/* Uranus (천왕성) — Tilted Aquamarine Ice Giant with Delicate Vertical Ring System */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={uranusAngleRef}
        config={URANUS_ORBIT_CONFIG}
        tubeRadius={0.066}
        accentColor="#67e8f9"
        intensityScale={0.82}
      />
      <GasGiant
        kind="uranus"
        radius={1.38}
        orbitConfig={URANUS_ORBIT_CONFIG}
        orbitAngleRef={uranusAngleRef}
        orbitSpeed={orbitSpeed}
        axialTiltRad={1.706}
        spinSpeed={-0.31}
        atmoColor="#67e8f9"
        atmoStrength={0.95}
        ringInnerRadius={1.78}
        ringOuterRadius={2.48}
        onRegisterBody={registerBody}
      />

      {/* Neptune (해왕성) — Deep Cobalt Ice Giant with Supersonic Methane Cirrus & Great Dark Spot */}
      <OrbitTrack
        theme={theme}
        orbitAngleRef={neptuneAngleRef}
        config={NEPTUNE_ORBIT_CONFIG}
        tubeRadius={0.072}
        accentColor="#60a5fa"
        intensityScale={0.84}
      />
      <GasGiant
        kind="neptune"
        radius={1.32}
        orbitConfig={NEPTUNE_ORBIT_CONFIG}
        orbitAngleRef={neptuneAngleRef}
        orbitSpeed={orbitSpeed}
        axialTiltRad={0.494}
        spinSpeed={0.34}
        atmoColor="#60a5fa"
        atmoStrength={1.05}
        onRegisterBody={registerBody}
      />
    </group>
  );
}
