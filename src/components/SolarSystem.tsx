import { MutableRefObject, useCallback, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CelestialBodyId,
  FocusTargetState,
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
import { CelestialHoverHalo } from './CelestialHoverHalo';
import { EarthGlobe } from './EarthGlobe';
import { GasGiant } from './GasGiant';
import { InnerPlanet } from './InnerPlanet';
import { OrbitTrack } from './OrbitTrack';
import type { TelemetryRefState } from './SpaceRobotCompanion';
import { SunStar } from './SunStar';

interface SolarSystemProps {
  theme: ThemeId;
  orbitSpeed: number;
  activeBodyId: CelestialBodyId | null;
  hoverAnchorRef: MutableRefObject<HoverAnchorState>;
  focusTargetRef: MutableRefObject<FocusTargetState>;
  telemetryRef?: MutableRefObject<TelemetryRefState>;
  onBodyHoverChange: (bodyId: CelestialBodyId | null) => void;
  onBodyLeftClick: (bodyId: CelestialBodyId | null) => void;
  onBodyLeftDoubleClick: (bodyId: CelestialBodyId) => void;
  onEmptySpaceDoubleClick: () => void;
  onCanvasLeftDragStart: () => void;
  onCanvasRightDragPan: () => void;
}

const _worldPos = new THREE.Vector3();
const _ndcPos = new THREE.Vector3();

const LEFT_DRAG_THRESHOLD_PX = 6;
const RIGHT_DRAG_THRESHOLD_PX = 7;
const LEFT_DBLCLICK_WINDOW_MS = 420;
const LEFT_SINGLE_CLICK_DELAY_MS = 225;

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
  focusTargetRef,
  telemetryRef,
  onBodyHoverChange,
  onBodyLeftClick,
  onBodyLeftDoubleClick,
  onEmptySpaceDoubleClick,
  onCanvasLeftDragStart,
  onCanvasRightDragPan,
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
  const leftPressRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    exceededDrag: boolean;
    downHitBodyId: CelestialBodyId | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    exceededDrag: false,
    downHitBodyId: null,
  });
  const rightPressRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    exceededDrag: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    exceededDrag: false,
  });
  const lastLeftClickRef = useRef<{
    kind: 'body' | 'empty' | null;
    bodyId: CelestialBodyId | null;
    time: number;
  }>({
    kind: null,
    bodyId: null,
    time: 0,
  });
  const singleLeftClickTimerRef = useRef<number | null>(null);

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

  /**
   * Projects registered celestial bodies into screen coordinates and returns the
   * closest body under (clientX, clientY), pre-populating hoverAnchorRef if hit.
   */
  const hitTestBody = useCallback(
    (clientX: number, clientY: number, populateAnchor: boolean) => {
      const persp = camera as THREE.PerspectiveCamera;
      const fovRad = THREE.MathUtils.degToRad(persp.fov || 44);
      const rect = gl.domElement.getBoundingClientRect();
      const projScale =
        (rect.height || size.height) / (2 * Math.tan(fovRad * 0.5));

      let bestHit: CelestialBodyId | null = null;
      let bestHitDepth = Infinity;
      let bestAnchorX = 0;
      let bestAnchorY = 0;
      let bestAnchorR = 16;

      bodiesRef.current.forEach((entry) => {
        entry.object.getWorldPosition(_worldPos);
        const dist = camera.position.distanceTo(_worldPos);
        _ndcPos.copy(_worldPos).project(camera);

        if (_ndcPos.z <= -1 || _ndcPos.z >= 1) return;

        const screenX = rect.left + (_ndcPos.x * 0.5 + 0.5) * rect.width;
        const screenY = rect.top + (-_ndcPos.y * 0.5 + 0.5) * rect.height;
        const screenRadius =
          dist > 0.001 ? (entry.radius / dist) * projScale : 0;
        const hitRadius = Math.max(screenRadius * 1.18, 16);

        const dx = clientX - screenX;
        const dy = clientY - screenY;
        if (dx * dx + dy * dy <= hitRadius * hitRadius && dist < bestHitDepth) {
          bestHitDepth = dist;
          bestHit = entry.id;
          bestAnchorX = screenX;
          bestAnchorY = screenY;
          bestAnchorR = screenRadius;
        }
      });

      if (bestHit && populateAnchor) {
        hoverAnchorRef.current.screenX = bestAnchorX;
        hoverAnchorRef.current.screenY = bestAnchorY;
        hoverAnchorRef.current.screenRadius = bestAnchorR;
        hoverAnchorRef.current.visible = true;
      }

      return bestHit;
    },
    [camera, gl, hoverAnchorRef, size.height],
  );

  useEffect(() => {
    const dom = gl.domElement;

    const clearPendingSingleLeftClick = () => {
      if (singleLeftClickTimerRef.current !== null) {
        window.clearTimeout(singleLeftClickTimerRef.current);
        singleLeftClickTimerRef.current = null;
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = e.clientX;
      pointerRef.current.y = e.clientY;
      pointerRef.current.overCanvas = true;

      if (leftPressRef.current.active && !leftPressRef.current.exceededDrag) {
        const dist = Math.hypot(
          e.clientX - leftPressRef.current.startX,
          e.clientY - leftPressRef.current.startY,
        );
        if (dist >= LEFT_DRAG_THRESHOLD_PX) {
          leftPressRef.current.exceededDrag = true;
          pointerRef.current.dragging = true;
          clearPendingSingleLeftClick();
          lastLeftClickRef.current = { kind: null, bodyId: null, time: 0 };
          if (lastHoveredIdRef.current !== null) {
            lastHoveredIdRef.current = null;
            dom.style.cursor = '';
            onBodyHoverChange(null);
          }
          onCanvasLeftDragStart();
        }
      }

      if (rightPressRef.current.active && !rightPressRef.current.exceededDrag) {
        const dist = Math.hypot(
          e.clientX - rightPressRef.current.startX,
          e.clientY - rightPressRef.current.startY,
        );
        if (dist >= RIGHT_DRAG_THRESHOLD_PX) {
          rightPressRef.current.exceededDrag = true;
          pointerRef.current.dragging = true;
          onCanvasRightDragPan();
        }
      }
    };

    const onPointerLeave = () => {
      pointerRef.current.overCanvas = false;
      if (lastHoveredIdRef.current !== null) {
        lastHoveredIdRef.current = null;
        dom.style.cursor = '';
        onBodyHoverChange(null);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerRef.current.x = e.clientX;
      pointerRef.current.y = e.clientY;

      if (e.button === 0) {
        const downHit = hitTestBody(e.clientX, e.clientY, false);
        leftPressRef.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          exceededDrag: false,
          downHitBodyId: downHit,
        };
        return;
      }

      if (e.button === 2) {
        rightPressRef.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          exceededDrag: false,
        };
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      pointerRef.current.dragging = false;

      if (e.button === 2 && rightPressRef.current.active) {
        const press = rightPressRef.current;
        rightPressRef.current.active = false;
        const movedDist = Math.hypot(
          e.clientX - press.startX,
          e.clientY - press.startY,
        );
        if (!press.exceededDrag && movedDist >= RIGHT_DRAG_THRESHOLD_PX) {
          onCanvasRightDragPan();
        }
        return;
      }

      if (e.button !== 0 || !leftPressRef.current.active) {
        return;
      }

      const press = leftPressRef.current;
      leftPressRef.current.active = false;

      const movedDist = Math.hypot(
        e.clientX - press.startX,
        e.clientY - press.startY,
      );
      if (press.exceededDrag || movedDist >= LEFT_DRAG_THRESHOLD_PX) {
        if (!press.exceededDrag) {
          clearPendingSingleLeftClick();
          onCanvasLeftDragStart();
        }
        return;
      }

      // Clean left-click (not an orbit drag): resolve celestial body under cursor
      const upHit = hitTestBody(e.clientX, e.clientY, true);
      const hitBodyId = upHit ?? press.downHitBodyId;
      const now = performance.now();
      const prev = lastLeftClickRef.current;

      if (!hitBodyId) {
        clearPendingSingleLeftClick();
        if (
          prev.kind === 'empty' &&
          now - prev.time <= LEFT_DBLCLICK_WINDOW_MS
        ) {
          // Left double-click on empty space -> release focus & recenter solar system overview
          lastLeftClickRef.current = { kind: null, bodyId: null, time: 0 };
          onEmptySpaceDoubleClick();
          return;
        }
        // Single left-click on empty space -> immediately close any open side card
        lastLeftClickRef.current = { kind: 'empty', bodyId: null, time: now };
        onBodyLeftClick(null);
        return;
      }

      // Populate live anchor coordinates even when falling back to press.downHitBodyId
      if (!upHit) {
        const entry = bodiesRef.current.get(hitBodyId);
        if (entry) {
          const persp = camera as THREE.PerspectiveCamera;
          const fovRad = THREE.MathUtils.degToRad(persp.fov || 44);
          const rect = dom.getBoundingClientRect();
          const projScale =
            (rect.height || size.height) / (2 * Math.tan(fovRad * 0.5));
          entry.object.getWorldPosition(_worldPos);
          const dist = camera.position.distanceTo(_worldPos);
          _ndcPos.copy(_worldPos).project(camera);
          if (_ndcPos.z > -1 && _ndcPos.z < 1) {
            hoverAnchorRef.current.screenX =
              rect.left + (_ndcPos.x * 0.5 + 0.5) * rect.width;
            hoverAnchorRef.current.screenY =
              rect.top + (-_ndcPos.y * 0.5 + 0.5) * rect.height;
            hoverAnchorRef.current.screenRadius =
              dist > 0.001 ? (entry.radius / dist) * projScale : 16;
            hoverAnchorRef.current.visible = true;
          }
        }
      }

      if (
        prev.kind === 'body' &&
        prev.bodyId === hitBodyId &&
        now - prev.time <= LEFT_DBLCLICK_WINDOW_MS
      ) {
        // Left double-click on planet -> zoom into planet & lock orbital tracking
        clearPendingSingleLeftClick();
        lastLeftClickRef.current = { kind: null, bodyId: null, time: 0 };

        const entry = bodiesRef.current.get(hitBodyId);
        if (entry) {
          focusTargetRef.current.bodyId = hitBodyId;
          entry.object.getWorldPosition(focusTargetRef.current.worldPos);
          focusTargetRef.current.radius = entry.radius;
          focusTargetRef.current.hasPosition = true;
        }
        onBodyLeftDoubleClick(hitBodyId);
        return;
      }

      // First left-click on planet -> wait briefly to disambiguate from a double-click
      lastLeftClickRef.current = { kind: 'body', bodyId: hitBodyId, time: now };
      clearPendingSingleLeftClick();
      singleLeftClickTimerRef.current = window.setTimeout(() => {
        singleLeftClickTimerRef.current = null;
        onBodyLeftClick(hitBodyId);
      }, LEFT_SINGLE_CLICK_DELAY_MS);
    };

    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointermove', onPointerMove, { passive: true });
    dom.addEventListener('pointerleave', onPointerLeave);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      clearPendingSingleLeftClick();
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerleave', onPointerLeave);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      dom.style.cursor = '';
    };
  }, [
    camera,
    focusTargetRef,
    gl,
    hitTestBody,
    hoverAnchorRef,
    onBodyHoverChange,
    onBodyLeftClick,
    onBodyLeftDoubleClick,
    onCanvasLeftDragStart,
    onCanvasRightDragPan,
    onEmptySpaceDoubleClick,
    size.height,
  ]);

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
    let focusPosUpdated = false;

    const checkHover =
      pointerRef.current.overCanvas && !pointerRef.current.dragging;
    const px = pointerRef.current.x;
    const py = pointerRef.current.y;
    const currentActiveId = activeBodyIdRef.current;
    const currentFocusId = focusTargetRef.current.bodyId;

    bodiesRef.current.forEach((entry) => {
      entry.object.getWorldPosition(_worldPos);
      const dist = camera.position.distanceTo(_worldPos);
      if (dist < nearestBodyDist) {
        nearestBodyDist = dist;
        nearestBodyId = entry.id;
      }

      if (entry.id === currentFocusId) {
        focusTargetRef.current.worldPos.copy(_worldPos);
        focusTargetRef.current.radius = entry.radius;
        focusTargetRef.current.hasPosition = true;
        focusPosUpdated = true;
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
    if (currentFocusId && !focusPosUpdated) {
      focusTargetRef.current.hasPosition = false;
    }

    if (bestHit !== lastHoveredIdRef.current) {
      lastHoveredIdRef.current = bestHit;
      gl.domElement.style.cursor = bestHit ? 'pointer' : '';
      onBodyHoverChange(bestHit);
    }
  });

  return (
    <group>
      {/* Subtle reactive planet-colored 3D hover halo */}
      <CelestialHoverHalo
        hoveredBodyIdRef={lastHoveredIdRef}
        bodiesRef={bodiesRef}
      />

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
