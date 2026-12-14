import { MutableRefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  CELESTIAL_FOCUS_DISTANCES,
  CelestialBodyId,
  FocusTargetState,
  HoverAnchorState,
} from '../config/celestialBodies';
import { getThemeConfig } from '../config/themes';
import { SceneSettings, ThemeId } from '../types/scene';
import { SolarSystem } from './SolarSystem';
import { GalaxyParticles } from './GalaxyParticles';
import type { TelemetryRefState } from './SpaceRobotCompanion';

interface VisualSceneProps {
  settings: SceneSettings;
  isSoftwareGl: boolean;
  hoveredBodyId: CelestialBodyId | null;
  activeBodyId: CelestialBodyId | null;
  focusedBodyId: CelestialBodyId | null;
  focusRequestNonce: number;
  recenterRequestNonce: number;
  warpExitNonce: number;
  hoverAnchorRef: MutableRefObject<HoverAnchorState>;
  telemetryRef: MutableRefObject<TelemetryRefState>;
  onSceneReady?: () => void;
  onBodyHoverChange: (bodyId: CelestialBodyId | null) => void;
  onBodyLeftClick: (bodyId: CelestialBodyId | null) => void;
  onBodyLeftDoubleClick: (bodyId: CelestialBodyId) => void;
  onEmptySpaceDoubleClick: () => void;
  onClearPlanetFocus: () => void;
  onCanvasLeftDragStart: () => void;
  onCameraZoomChange: (distance: number) => void;
}

const _keyColor = new THREE.Color();
const _rimColor = new THREE.Color();
const _fillColor = new THREE.Color();
const _deltaPos = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _sideDir = new THREE.Vector3();
const _viewDir = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _overviewCamPos = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function computeOverviewCameraPos(
  width: number,
  height: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const aspect = width / Math.max(height, 1);
  if (aspect < 0.9) {
    const dist = Math.min(112.0, Math.max(92.0, 66.0 / Math.pow(aspect, 0.5)));
    out.set(0, 50.0, dist);
  } else {
    out.set(0, 39.0, 80.0);
  }
  return out;
}

function computeWarpEntryCameraPos(
  width: number,
  height: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  computeOverviewCameraPos(width, height, out);
  out.multiplyScalar(1.26);
  return out;
}

/**
 * Generates a zero-dependency procedural studio environment map via RoomEnvironment
 * so metallic and glass surfaces catch authentic architectural specular reflections.
 */
function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene]);

  return null;
}

/**
 * Balanced 3-point studio lighting rig that transitions smoothly with theme changes.
 */
function StudioLighting({ theme }: { theme: ThemeId }) {
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.PointLight>(null);
  const fillLightRef = useRef<THREE.HemisphereLight>(null);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const cfg = getThemeConfig(theme);
    const alpha = 1 - Math.exp(-4.5 * dt);

    _keyColor.set(cfg.keyLightColor);
    _rimColor.set(cfg.rimLightColor);
    _fillColor.set(cfg.fillLightColor);

    if (keyLightRef.current) {
      keyLightRef.current.color.lerp(_keyColor, alpha);
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.lerp(_rimColor, alpha);
    }
    if (fillLightRef.current) {
      fillLightRef.current.color.lerp(_fillColor, alpha);
    }
  });

  const initial = getThemeConfig(theme);

  return (
    <>
      <hemisphereLight
        ref={fillLightRef}
        args={[initial.fillLightColor, '#05050A', 0.9]}
      />
      <directionalLight
        ref={keyLightRef}
        position={[5, 6, 4]}
        intensity={2.2}
        color={initial.keyLightColor}
      />
      <pointLight
        ref={rimLightRef}
        position={[-5.5, -2.5, -4.5]}
        intensity={18}
        distance={22}
        decay={2}
        color={initial.rimLightColor}
      />
    </>
  );
}

/**
 * GPU Post-processing stack: cinematic Bloom, radial Chromatic Aberration, and subtle Vignette.
 */
function PostProcessingStack({ theme }: { theme: ThemeId }) {
  const cfg = getThemeConfig(theme);
  const chromaticOffset = useMemo(
    () => new THREE.Vector2(cfg.chromaticOffset, cfg.chromaticOffset),
    [cfg.chromaticOffset],
  );

  return (
    <EffectComposer multisampling={0}>
      <Bloom
        mipmapBlur
        luminanceThreshold={0.72}
        luminanceSmoothing={0.28}
        intensity={cfg.bloomIntensity}
        radius={0.72}
      />
      <ChromaticAberration
        blendFunction={BlendFunction.NORMAL}
        offset={chromaticOffset}
        radialModulation
        modulationOffset={0.28}
      />
      <Vignette eskil={false} offset={0.26} darkness={0.58} />
    </EffectComposer>
  );
}

/**
 * Paces software WebGL rendering with WebGL2 fenceSync + 80ms breather so CPU
 * rasterizers (SwiftShader) stay responsive and never starve the browser thread.
 */
function SoftwareGlPacer({
  settings,
}: {
  settings: SceneSettings;
}) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    invalidate();
  }, [
    invalidate,
    settings.theme,
    settings.orbitSpeed,
    settings.particleSpeed,
    settings.particleCount,
  ]);

  useEffect(() => {
    let active = true;
    let timerId = 0;

    const scheduleNext = () => {
      if (!active) return;
      const ctx = gl.getContext() as WebGL2RenderingContext;
      if (ctx && typeof ctx.fenceSync === 'function') {
        const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        ctx.flush();
        const poll = () => {
          if (!active) {
            if (sync) ctx.deleteSync(sync);
            return;
          }
          const status = sync
            ? ctx.getSyncParameter(sync, ctx.SYNC_STATUS)
            : ctx.SIGNALED;
          if (status === ctx.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) ctx.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!active) return;
              invalidate();
              scheduleNext();
            }, 80);
          }
        };
        timerId = window.setTimeout(poll, 5);
      } else {
        timerId = window.setTimeout(() => {
          if (!active) return;
          invalidate();
          scheduleNext();
        }, 100);
      }
    };

    invalidate();
    scheduleNext();

    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [gl, invalidate]);

  return null;
}

/**
 * Signals the parent once the WebGL scene has compiled shaders and rendered
 * two live frames so the warp-arrival screen never reveals an uninitialized canvas.
 */
function SceneReadyNotifier({ onReady }: { onReady?: () => void }) {
  const framesRef = useRef(0);
  const firedRef = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useFrame(() => {
    if (firedRef.current) return;
    framesRef.current += 1;
    if (framesRef.current >= 2) {
      firedRef.current = true;
      onReadyRef.current?.();
    }
  });

  return null;
}

/**
 * Keeps the hero sculpture framed with generous breathing room on both desktop
 * widescreens and narrow mobile portrait viewports without fighting manual zoom.
 * Starts slightly pulled back for the warp-exit deceleration entrance unless reduced motion is set.
 */
function ResponsiveCamera({
  isSoftwareGl,
  hasWarpExited,
}: {
  isSoftwareGl: boolean;
  hasWarpExited: boolean;
}) {
  const { camera, size } = useThree();
  const lastModeRef = useRef<'desktop' | 'portrait' | null>(null);

  useEffect(() => {
    const aspect = size.width / Math.max(size.height, 1);
    const mode = aspect < 0.9 ? 'portrait' : 'desktop';
    if (lastModeRef.current === mode) return;
    const isInitialMount = lastModeRef.current === null;
    lastModeRef.current = mode;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (isInitialMount && !hasWarpExited && !isSoftwareGl && !prefersReducedMotion) {
      computeWarpEntryCameraPos(size.width, size.height, camera.position);
    } else {
      computeOverviewCameraPos(size.width, size.height, camera.position);
    }
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, hasWarpExited, isSoftwareGl, size.width, size.height]);

  return null;
}

/**
 * OrbitControls configured with:
 * - Smooth warp-exit camera deceleration settling gently into the solar system overview
 * - Cursor-focused scroll zoom (zoomToCursor) during free roaming, switching to
 *   clean dolly zoom when locked onto an orbiting planet
 * - Two-phase left-double-click orbital focus: sunlit-side cinematic approach ->
 *   locked orbital delta tracking while preserving free rotation & zoom
 * - Empty-space left-double-click smooth re-centering back to the solar system overview
 */
function SolarOrbitControls({
  isSoftwareGl,
  focusedBodyId,
  focusRequestNonce,
  recenterRequestNonce,
  warpExitNonce,
  focusTargetRef,
  onCameraZoomChange,
}: {
  isSoftwareGl: boolean;
  focusedBodyId: CelestialBodyId | null;
  focusRequestNonce: number;
  recenterRequestNonce: number;
  warpExitNonce: number;
  focusTargetRef: MutableRefObject<FocusTargetState>;
  onCameraZoomChange: (distance: number) => void;
}) {
  const { camera, invalidate, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const arrivalSettlingRef = useRef(false);
  const arrivalShakeElapsedRef = useRef(0);
  const appliedWarpExitNonceRef = useRef(0);
  const recenteringRef = useRef(false);
  const recenterCameraPosRef = useRef(false);
  const appliedRecenterNonceRef = useRef(0);
  const approachingRef = useRef(false);
  const appliedNonceRef = useRef(0);
  const trackedBodyIdRef = useRef<CelestialBodyId | null>(null);
  const prevTrackedPosRef = useRef(new THREE.Vector3());
  const hasPrevTrackedPosRef = useRef(false);
  const approachOffsetRef = useRef(new THREE.Vector3());
  const lastReportedDistRef = useRef<number | null>(null);

  // Switch off zoomToCursor while locked onto a planet so wheel zoom dollies cleanly toward the planet
  useEffect(() => {
    const controls = controlsRef.current;
    if (controls) {
      controls.zoomToCursor = !focusedBodyId;
    }
    if (isSoftwareGl) {
      invalidate();
    }
  }, [focusedBodyId, focusRequestNonce, invalidate, isSoftwareGl]);

  // Begin silky warp-exit deceleration settle (with brief residual hull jolt) when the arrival curtain lifts
  useEffect(() => {
    if (warpExitNonce === appliedWarpExitNonceRef.current) return;
    appliedWarpExitNonceRef.current = warpExitNonce;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (isSoftwareGl || prefersReducedMotion) {
      computeOverviewCameraPos(size.width, size.height, camera.position);
      controlsRef.current?.target.set(0, 0, 0);
      controlsRef.current?.update();
      arrivalSettlingRef.current = false;
      invalidate();
      return;
    }

    arrivalShakeElapsedRef.current = 0;
    arrivalSettlingRef.current = true;
    invalidate();
  }, [camera, invalidate, isSoftwareGl, size.height, size.width, warpExitNonce]);

  // Trigger smooth solar-system recenter when user double-clicks empty space
  useEffect(() => {
    if (recenterRequestNonce === appliedRecenterNonceRef.current) return;
    appliedRecenterNonceRef.current = recenterRequestNonce;

    const controls = controlsRef.current;
    const wasTracked = trackedBodyIdRef.current !== null;
    const distToOrigin = camera.position.length();
    const distToTarget = controls
      ? camera.position.distanceTo(controls.target)
      : distToOrigin;

    arrivalSettlingRef.current = false;
    approachingRef.current = false;
    trackedBodyIdRef.current = null;
    hasPrevTrackedPosRef.current = false;
    recenteringRef.current = true;
    recenterCameraPosRef.current =
      wasTracked || distToOrigin < 20 || distToTarget < 26;
    invalidate();
  }, [camera, invalidate, recenterRequestNonce]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    controls.zoomToCursor = !focusTargetRef.current.bodyId;
    controls.screenSpacePanning = true;
    lastReportedDistRef.current = camera.position.distanceTo(controls.target);

    const onControlStart = () => {
      arrivalSettlingRef.current = false;
      recenteringRef.current = false;
      recenterCameraPosRef.current = false;
      // Hand instant manual orbit/zoom control to the user while preserving orbital lock
      approachingRef.current = false;
    };

    const onControlsChange = () => {
      if (controls.target.lengthSq() > 155 * 155) {
        controls.target.setLength(155);
      }
      const dist = camera.position.distanceTo(controls.target);
      if (
        arrivalSettlingRef.current ||
        approachingRef.current ||
        recenteringRef.current
      ) {
        lastReportedDistRef.current = dist;
        return;
      }
      if (
        lastReportedDistRef.current !== null &&
        Math.abs(dist - lastReportedDistRef.current) >= 34
      ) {
        lastReportedDistRef.current = dist;
        onCameraZoomChange(dist);
      }
    };

    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlsChange);

    return () => {
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlsChange);
    };
  }, [camera, focusTargetRef, onCameraZoomChange]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const dt = Math.min(rawDelta, 0.05);
    const focus = focusTargetRef.current;

    // 1. Dynamic Orbital Planet Focus & Tracking (Left Double-Click on Planet)
    if (focus.bodyId && focus.hasPosition) {
      arrivalSettlingRef.current = false;
      const isNewRequest = focus.requestNonce !== appliedNonceRef.current;
      const bodyChanged = focus.bodyId !== trackedBodyIdRef.current;

      if (isNewRequest || bodyChanged) {
        appliedNonceRef.current = focus.requestNonce;
        trackedBodyIdRef.current = focus.bodyId;
        prevTrackedPosRef.current.copy(focus.worldPos);
        hasPrevTrackedPosRef.current = true;
        recenteringRef.current = false;
        recenterCameraPosRef.current = false;
        approachingRef.current = true;

        const idealDist = CELESTIAL_FOCUS_DISTANCES[focus.bodyId];
        _camDir.subVectors(camera.position, focus.worldPos);
        if (_camDir.lengthSq() < 0.0001) {
          _camDir.set(0, 0.35, 1);
        }
        _camDir.normalize();

        if (focus.bodyId === 'sun') {
          _viewDir.copy(_camDir);
          _viewDir.y = THREE.MathUtils.clamp(_viewDir.y, 0.18, 0.45);
          if (_viewDir.x * _viewDir.x + _viewDir.z * _viewDir.z < 0.05) {
            _viewDir.set(0, 0.32, 0.95);
          }
          _viewDir.normalize();
        } else {
          // Approach from the sunlit 3/4 terminator side with gentle elevation
          _sunDir.copy(focus.worldPos).negate().normalize();
          _sideDir.crossVectors(_upAxis, _sunDir);
          if (_sideDir.lengthSq() < 0.0001) {
            _sideDir.set(1, 0, 0);
          } else {
            _sideDir.normalize();
          }
          const sideSign = _camDir.dot(_sideDir) >= 0 ? 1 : -1;
          _viewDir
            .copy(_sunDir)
            .multiplyScalar(0.76)
            .addScaledVector(_sideDir, sideSign * 0.56)
            .addScaledVector(_upAxis, 0.33)
            .normalize();
        }

        approachOffsetRef.current.copy(_viewDir).multiplyScalar(idealDist);
      } else if (hasPrevTrackedPosRef.current) {
        // Carry both camera and target along the planet's live orbital velocity
        _deltaPos.subVectors(focus.worldPos, prevTrackedPosRef.current);
        camera.position.add(_deltaPos);
        controls.target.add(_deltaPos);
        prevTrackedPosRef.current.copy(focus.worldPos);
      }

      if (approachingRef.current) {
        // Phase 1: Cinematic damped approach to planet center & sunlit framing
        _desiredCamPos.copy(focus.worldPos).add(approachOffsetRef.current);
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          focus.worldPos.x,
          6.8,
          dt,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          focus.worldPos.y,
          6.8,
          dt,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          focus.worldPos.z,
          6.8,
          dt,
        );

        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _desiredCamPos.x,
          5.4,
          dt,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _desiredCamPos.y,
          5.4,
          dt,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _desiredCamPos.z,
          5.4,
          dt,
        );
        controls.update();

        const targetErrSq = controls.target.distanceToSquared(focus.worldPos);
        const camErrSq = camera.position.distanceToSquared(_desiredCamPos);
        if (targetErrSq < 0.001 && camErrSq < 0.0036) {
          controls.target.copy(focus.worldPos);
          camera.position.copy(_desiredCamPos);
          controls.update();
          approachingRef.current = false;
        } else if (isSoftwareGl) {
          invalidate();
        }
      } else {
        // Phase 2: Locked orbital tracking while user freely orbits & zooms around the planet
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          focus.worldPos.x,
          14,
          dt,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          focus.worldPos.y,
          14,
          dt,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          focus.worldPos.z,
          14,
          dt,
        );
        controls.update();
      }
      return;
    }

    if (trackedBodyIdRef.current !== null) {
      trackedBodyIdRef.current = null;
      hasPrevTrackedPosRef.current = false;
      approachingRef.current = false;
    }

    // 2. Smooth Warp-Exit Camera Deceleration + Brief Residual Hull Tremor
    if (arrivalSettlingRef.current) {
      arrivalShakeElapsedRef.current += dt;
      const t = arrivalShakeElapsedRef.current;
      const shakeDecay = t < 0.55 ? Math.exp(-7.2 * t) : 0;
      const tremorX =
        shakeDecay * (Math.sin(t * 46) * 0.52 + Math.cos(t * 71) * 0.24);
      const tremorY =
        shakeDecay * (Math.cos(t * 53) * 0.38 + Math.sin(t * 37) * 0.18);

      computeOverviewCameraPos(size.width, size.height, _overviewCamPos);
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _overviewCamPos.x + tremorX,
        3.8,
        dt,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        _overviewCamPos.y + tremorY,
        3.8,
        dt,
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        _overviewCamPos.z,
        3.8,
        dt,
      );
      controls.target.x = THREE.MathUtils.damp(
        controls.target.x,
        tremorX * 0.45,
        6.5,
        dt,
      );
      controls.target.y = THREE.MathUtils.damp(
        controls.target.y,
        tremorY * 0.45,
        6.5,
        dt,
      );
      controls.target.z = THREE.MathUtils.damp(controls.target.z, 0, 5.5, dt);
      controls.update();

      if (t > 0.6 && camera.position.distanceToSquared(_overviewCamPos) < 0.03) {
        camera.position.copy(_overviewCamPos);
        controls.target.set(0, 0, 0);
        controls.update();
        arrivalSettlingRef.current = false;
      } else if (isSoftwareGl) {
        invalidate();
      }
      return;
    }

    // 3. Smooth Recentering to Solar System Origin (Empty-Space Left Double-Click)
    if (!recenteringRef.current) return;

    controls.target.x = THREE.MathUtils.damp(controls.target.x, 0, 6.5, dt);
    controls.target.y = THREE.MathUtils.damp(controls.target.y, 0, 6.5, dt);
    controls.target.z = THREE.MathUtils.damp(controls.target.z, 0, 6.5, dt);

    let camDone = true;
    if (recenterCameraPosRef.current) {
      computeOverviewCameraPos(size.width, size.height, _overviewCamPos);
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _overviewCamPos.x,
        4.8,
        dt,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        _overviewCamPos.y,
        4.8,
        dt,
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        _overviewCamPos.z,
        4.8,
        dt,
      );
      camDone = camera.position.distanceToSquared(_overviewCamPos) < 0.04;
    }

    controls.update();

    if (controls.target.lengthSq() < 0.0004 && camDone) {
      controls.target.set(0, 0, 0);
      if (recenterCameraPosRef.current) {
        computeOverviewCameraPos(size.width, size.height, _overviewCamPos);
        camera.position.copy(_overviewCamPos);
      }
      controls.update();
      recenteringRef.current = false;
      recenterCameraPosRef.current = false;
    } else if (isSoftwareGl) {
      invalidate();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan
      enableZoom
      enableRotate
      zoomToCursor={!focusedBodyId}
      screenSpacePanning
      enableDamping={!isSoftwareGl}
      dampingFactor={0.055}
      minDistance={1.15}
      maxDistance={210}
      rotateSpeed={0.75}
      zoomSpeed={1.75}
      panSpeed={0.9}
    />
  );
}

export function VisualScene({
  settings,
  isSoftwareGl,
  hoveredBodyId,
  activeBodyId,
  focusedBodyId,
  focusRequestNonce,
  recenterRequestNonce,
  warpExitNonce,
  hoverAnchorRef,
  telemetryRef,
  onSceneReady,
  onBodyHoverChange,
  onBodyLeftClick,
  onBodyLeftDoubleClick,
  onEmptySpaceDoubleClick,
  onClearPlanetFocus,
  onCanvasLeftDragStart,
  onCameraZoomChange,
}: VisualSceneProps) {
  const [contextLost, setContextLost] = useState(false);

  const focusTargetRef = useRef<FocusTargetState>({
    bodyId: null,
    requestNonce: 0,
    worldPos: new THREE.Vector3(),
    radius: 1,
    hasPosition: false,
  });

  if (focusTargetRef.current.bodyId !== focusedBodyId) {
    focusTargetRef.current.bodyId = focusedBodyId;
    if (!focusedBodyId) {
      focusTargetRef.current.hasPosition = false;
    }
  }
  focusTargetRef.current.requestNonce = focusRequestNonce;

  return (
    <div
      className="fixed inset-0 h-full w-full bg-[#05050A]"
      data-testid="visual-canvas-container"
      data-theme={settings.theme}
      data-particles={settings.particleCount}
      data-hovered-body={hoveredBodyId ?? ''}
      data-focused-body={focusedBodyId ?? ''}
      onContextMenu={(e) => e.preventDefault()}
    >
      {contextLost ? (
        <div className="flex h-full w-full items-center justify-center bg-[#05050A] px-6 text-center">
          <div className="max-w-sm rounded-2xl border border-white/10 bg-white/[0.04] p-6">
            <p className="font-display text-base font-medium text-slate-100">
              3D 그래픽 컨텍스트가 일시 중단되었습니다
            </p>
            <p className="mt-2 text-sm text-slate-400">
              페이지를 새로고침하면 인터랙티브 비주얼이 다시 시작됩니다.
            </p>
          </div>
        </div>
      ) : (
        <Canvas
          frameloop={isSoftwareGl ? 'demand' : 'always'}
          dpr={isSoftwareGl ? 1 : [1, 2]}
          camera={{ position: [0, 39.0, 80.0], fov: 44, near: 0.1, far: 820 }}
          gl={{
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            const canvas = gl.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            const onRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', onLost, false);
            canvas.addEventListener('webglcontextrestored', onRestored, false);
          }}
        >
          <color attach="background" args={['#05050A']} />
          <fogExp2 attach="fog" args={['#05050A', 0.00105]} />

          <SceneReadyNotifier onReady={onSceneReady} />
          <ResponsiveCamera
            isSoftwareGl={isSoftwareGl}
            hasWarpExited={warpExitNonce > 0}
          />
          <StudioEnvironment />
          <StudioLighting theme={settings.theme} />

          <SolarSystem
            theme={settings.theme}
            orbitSpeed={settings.orbitSpeed}
            activeBodyId={activeBodyId}
            hoverAnchorRef={hoverAnchorRef}
            focusTargetRef={focusTargetRef}
            telemetryRef={telemetryRef}
            onBodyHoverChange={onBodyHoverChange}
            onBodyLeftClick={onBodyLeftClick}
            onBodyLeftDoubleClick={onBodyLeftDoubleClick}
            onEmptySpaceDoubleClick={onEmptySpaceDoubleClick}
            onCanvasLeftDragStart={onCanvasLeftDragStart}
            onCanvasRightDragPan={onClearPlanetFocus}
          />
          <GalaxyParticles
            theme={settings.theme}
            particleSpeed={settings.particleSpeed}
            particleCount={settings.particleCount}
          />

          <SolarOrbitControls
            isSoftwareGl={isSoftwareGl}
            focusedBodyId={focusedBodyId}
            focusRequestNonce={focusRequestNonce}
            recenterRequestNonce={recenterRequestNonce}
            warpExitNonce={warpExitNonce}
            focusTargetRef={focusTargetRef}
            onCameraZoomChange={onCameraZoomChange}
          />

          {isSoftwareGl ? (
            <SoftwareGlPacer settings={settings} />
          ) : (
            <PostProcessingStack theme={settings.theme} />
          )}
        </Canvas>
      )}
    </div>
  );
}
