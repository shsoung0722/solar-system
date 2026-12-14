import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CelestialHoverCard } from './components/CelestialHoverCard';
import { ControlPanel } from './components/ControlPanel';
import type {
  RobotSignalEvent,
  TelemetryRefState,
} from './components/SpaceRobotCompanion';
import { VisualScene } from './components/VisualScene';
import { WarpArrivalOverlay } from './components/WarpArrivalOverlay';
import {
  CELESTIAL_BODIES,
  CelestialBodyId,
  HoverAnchorState,
} from './config/celestialBodies';
import { getThemeConfig } from './config/themes';
import type { InteractionEventKind } from './services/spaceRobotBrain';
import {
  clampFlowSpeed,
  clampOrbitSpeed,
  clampParticleCount,
} from './simulation/particlePhysics';
import { DEFAULT_SETTINGS, SceneSettings, ThemeId } from './types/scene';
import { detectSoftwareGl } from './utils/webgl';

const loadSpaceRobotCompanion = () =>
  import('./components/SpaceRobotCompanion').then((mod) => ({
    default: mod.SpaceRobotCompanion,
  }));

const SpaceRobotCompanion = lazy(loadSpaceRobotCompanion);

export default function App() {
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);

  const [settings, setSettings] = useState<SceneSettings>(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return {
      ...DEFAULT_SETTINGS,
      orbitSpeed: prefersReducedMotion ? 0.25 : DEFAULT_SETTINGS.orbitSpeed,
      particleSpeed: prefersReducedMotion
        ? 0.25
        : DEFAULT_SETTINGS.particleSpeed,
    };
  });

  const [uiHidden, setUiHidden] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [warpExited, setWarpExited] = useState(false);
  const [warpDone, setWarpDone] = useState(false);
  const [warpExitNonce, setWarpExitNonce] = useState(0);
  const [hoveredBodyId, setHoveredBodyId] = useState<CelestialBodyId | null>(
    null,
  );
  const [activeBodyId, setActiveBodyId] = useState<CelestialBodyId | null>(null);
  const [pinnedBodyId, setPinnedBodyId] = useState<CelestialBodyId | null>(null);
  const [focusedBodyId, setFocusedBodyId] = useState<CelestialBodyId | null>(
    null,
  );
  const [focusRequestNonce, setFocusRequestNonce] = useState(0);
  const [recenterRequestNonce, setRecenterRequestNonce] = useState(0);
  const [latestRobotEvent, setLatestRobotEvent] =
    useState<RobotSignalEvent | null>(null);

  const hoverAnchorRef = useRef<HoverAnchorState>({
    screenX: 0,
    screenY: 0,
    screenRadius: 20,
    visible: false,
  });
  const telemetryRef = useRef<TelemetryRefState>({
    cameraDistance: 89,
    nearestBodyId: 'earth',
    earthScreenX: 0,
    earthScreenY: 0,
    earthVisible: false,
  });

  const eventIdRef = useRef(0);
  const pinnedBodyRef = useRef<CelestialBodyId | null>(null);
  pinnedBodyRef.current = pinnedBodyId;

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
    // Prefetch AI companion & Firebase SDK chunk in the background during the warp sequence
    void loadSpaceRobotCompanion();
  }, []);

  const handleWarpExitStart = useCallback(() => {
    setWarpExited(true);
    setWarpExitNonce((prev) => prev + 1);
  }, []);

  const handleWarpComplete = useCallback(() => {
    setWarpDone(true);
  }, []);

  const emitRobotEvent = useCallback(
    (
      kind: InteractionEventKind,
      summary: string,
      anchorHint?: RobotSignalEvent['anchorHint'],
    ) => {
      eventIdRef.current += 1;
      setLatestRobotEvent({
        id: eventIdRef.current,
        kind,
        summary,
        anchorHint,
      });
    },
    [],
  );

  // Hover only triggers the subtle planet-colored 3D halo (no card popup)
  const handleBodyHoverChange = useCallback(
    (bodyId: CelestialBodyId | null) => {
      setHoveredBodyId(bodyId);
    },
    [],
  );

  // Left single-click opens the zoom-invariant 3:4 prism card alongside the planet
  const handleBodyLeftClick = useCallback(
    (bodyId: CelestialBodyId | null) => {
      if (bodyId) {
        setPinnedBodyId(null);
        setActiveBodyId(bodyId);
        const info = CELESTIAL_BODIES[bodyId];
        emitRobotEvent(
          'hover_body',
          `조종사님이 ${info.nameKo}(${info.nameEn})을 클릭해 옆에 프리즘 정보 카드를 띄워 살펴보는 중`,
          'planet',
        );
      } else if (pinnedBodyRef.current === null) {
        setActiveBodyId(null);
      }
    },
    [emitRobotEvent],
  );

  // Left double-click on a planet focuses camera on it, zooms in, and tracks its orbit
  const handleBodyLeftDoubleClick = useCallback(
    (bodyId: CelestialBodyId) => {
      setFocusedBodyId(bodyId);
      setFocusRequestNonce((prev) => prev + 1);
      if (pinnedBodyRef.current === null) {
        setActiveBodyId(null);
      }
      const info = CELESTIAL_BODIES[bodyId];
      emitRobotEvent(
        'zoom_change',
        `조종사님이 ${info.nameKo}(${info.nameEn})을 더블클릭해 행성 초점으로 가까이 줌인하며 공전을 따라가는 중`,
        'planet',
      );
    },
    [emitRobotEvent],
  );

  // Left double-click on empty space releases planet focus and smoothly returns to solar overview
  const handleEmptySpaceDoubleClick = useCallback(() => {
    setFocusedBodyId(null);
    setRecenterRequestNonce((prev) => prev + 1);
    if (pinnedBodyRef.current === null) {
      setActiveBodyId(null);
    }
    emitRobotEvent(
      'camera_recenter',
      '조종사님이 빈 공간을 더블클릭해 태양 중심 전체 시점으로 복귀함',
      'roam',
    );
  }, [emitRobotEvent]);

  const handleClearPlanetFocus = useCallback(() => {
    setFocusedBodyId(null);
  }, []);

  const handlePinCard = useCallback(
    (bodyId: CelestialBodyId) => {
      setActiveBodyId(bodyId);
      setPinnedBodyId(bodyId);
      const info = CELESTIAL_BODIES[bodyId];
      emitRobotEvent(
        'pin_card',
        `조종사님이 ${info.nameKo}(${info.nameEn}) 프리즘 카드를 클릭해 화면 중앙으로 크게 띄워 상세히 감상 중`,
        'card',
      );
    },
    [emitRobotEvent],
  );

  const handleUnpinCard = useCallback(() => {
    setPinnedBodyId(null);
    setActiveBodyId(null);
  }, []);

  const handleCloseSideCard = useCallback(() => {
    if (pinnedBodyRef.current === null) {
      setActiveBodyId(null);
    }
  }, []);

  const handleCanvasLeftDragStart = useCallback(() => {
    if (pinnedBodyRef.current !== null) return;
    setActiveBodyId(null);
  }, []);

  const handleCameraZoomChange = useCallback(
    (distance: number) => {
      const desc =
        distance < 24
          ? '행성 코앞까지 바짝 클로즈업 줌인'
          : distance > 140
            ? '천왕성·해왕성 궤도까지 한눈에 들어오도록 멀리 줌아웃'
            : '태양계 중거리 시점으로 줌 배율 조절';
      emitRobotEvent('zoom_change', `조종사님이 카메라를 ${desc}함`, 'roam');
    },
    [emitRobotEvent],
  );

  const handleThemeChange = useCallback(
    (theme: ThemeId) => {
      setSettings((prev) => ({ ...prev, theme }));
      const cfg = getThemeConfig(theme);
      emitRobotEvent(
        'theme_change',
        `조종사님이 비주얼 컨트롤 패널에서 우주 색상 테마를 '${cfg.label}' 테마로 변경함`,
        'panel',
      );
    },
    [emitRobotEvent],
  );

  const handleOrbitSpeedChange = useCallback(
    (speed: number) => {
      const clamped = clampOrbitSpeed(speed);
      setSettings((prev) => ({ ...prev, orbitSpeed: clamped }));
      emitRobotEvent(
        'orbit_speed_change',
        `조종사님이 행성 공전 속도를 ${clamped.toFixed(2)}배로 조절함`,
        'panel',
      );
    },
    [emitRobotEvent],
  );

  const handleParticleSpeedChange = useCallback(
    (speed: number) => {
      const clamped = clampFlowSpeed(speed);
      setSettings((prev) => ({ ...prev, particleSpeed: clamped }));
      emitRobotEvent(
        'particle_change',
        `조종사님이 우주 성운 파티클 흐름 속도를 ${clamped.toFixed(2)}배로 조절함`,
        'panel',
      );
    },
    [emitRobotEvent],
  );

  const handleParticleCountChange = useCallback(
    (count: number) => {
      const clamped = clampParticleCount(count);
      setSettings((prev) => ({
        ...prev,
        particleCount: clamped,
      }));
      emitRobotEvent(
        'particle_change',
        `조종사님이 우주 배경 별빛 파티클 밀도를 ${clamped.toLocaleString()}개로 조절함`,
        'panel',
      );
    },
    [emitRobotEvent],
  );

  const handleToggleUiHidden = useCallback(() => {
    setUiHidden((prev) => !prev);
  }, []);

  // Keyboard shortcut 'H' toggles Cinema / Zen mode (UI visibility)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'h' || event.key === 'H') {
        setUiHidden((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#05050A] select-none"
      data-ui-hidden={uiHidden ? 'true' : 'false'}
      data-theme={settings.theme}
      data-scene-ready={sceneReady ? 'true' : 'false'}
      data-warp-done={warpDone ? 'true' : 'false'}
    >
      {/* Full-screen Interactive 3D Canvas */}
      <VisualScene
        settings={settings}
        isSoftwareGl={isSoftwareGl}
        hoveredBodyId={hoveredBodyId}
        activeBodyId={activeBodyId}
        focusedBodyId={focusedBodyId}
        focusRequestNonce={focusRequestNonce}
        recenterRequestNonce={recenterRequestNonce}
        warpExitNonce={warpExitNonce}
        hoverAnchorRef={hoverAnchorRef}
        telemetryRef={telemetryRef}
        onSceneReady={handleSceneReady}
        onBodyHoverChange={handleBodyHoverChange}
        onBodyLeftClick={handleBodyLeftClick}
        onBodyLeftDoubleClick={handleBodyLeftDoubleClick}
        onEmptySpaceDoubleClick={handleEmptySpaceDoubleClick}
        onClearPlanetFocus={handleClearPlanetFocus}
        onCanvasLeftDragStart={handleCanvasLeftDragStart}
        onCameraZoomChange={handleCameraZoomChange}
      />

      {/* Storytelling Warp-Arrival Loading Overlay */}
      {!warpDone && (
        <WarpArrivalOverlay
          sceneReady={sceneReady}
          onExitStart={handleWarpExitStart}
          onComplete={handleWarpComplete}
        />
      )}

      {/* Zoom-Invariant Exhibition-Grade Celestial Card */}
      <CelestialHoverCard
        activeBodyId={activeBodyId}
        pinnedBodyId={pinnedBodyId}
        anchorRef={hoverAnchorRef}
        uiHidden={uiHidden}
        onPinCard={handlePinCard}
        onUnpinCard={handleUnpinCard}
        onCloseSideCard={handleCloseSideCard}
      />

      {/* Free-Roaming Playful Retro Space Probe Companion (Lazy-Loaded after Warp Exit) */}
      {warpExited && (
        <Suspense fallback={null}>
          <SpaceRobotCompanion
            settings={settings}
            uiHidden={uiHidden}
            activeBodyId={activeBodyId ?? focusedBodyId}
            pinnedBodyId={pinnedBodyId}
            hoverAnchorRef={hoverAnchorRef}
            telemetryRef={telemetryRef}
            latestEvent={latestRobotEvent}
          />
        </Suspense>
      )}

      {/* Minimalist Top-Left Artwork Title */}
      <header
        className={`pointer-events-none fixed top-5 left-5 z-10 transition-opacity duration-200 sm:top-6 sm:left-7 ${
          uiHidden ? 'opacity-0' : 'opacity-100'
        }`}
        aria-hidden={uiHidden}
      >
        <h1 className="font-display text-lg font-medium tracking-[0.14em] text-slate-100/95 sm:text-xl">
          AETHERIA
        </h1>
        <p className="mt-0.5 text-[12px] tracking-wide text-slate-400">
          태양계 공전 3D <span aria-hidden="true">·</span> 코스믹 비주얼 아트
        </p>
      </header>

      {/* Quiet Bottom-Left Gesture Guide (desktop only to preserve mobile space) */}
      <div
        className={`pointer-events-none fixed bottom-6 left-7 z-10 hidden text-[12px] text-slate-400/85 transition-opacity duration-200 sm:block ${
          uiHidden ? 'opacity-0' : 'opacity-100'
        }`}
        aria-hidden={uiHidden}
      >
        <span>드래그 회전</span>
        <span className="mx-2 text-slate-600" aria-hidden="true">
          ·
        </span>
        <span>클릭 카드</span>
        <span className="mx-2 text-slate-600" aria-hidden="true">
          ·
        </span>
        <span>더블클릭 행성 줌인</span>
        <span className="mx-2 text-slate-600" aria-hidden="true">
          ·
        </span>
        <span>빈 곳 더블클릭 복귀</span>
      </div>

      {/* Compact Bottom-Right Glassmorphism Control Panel */}
      <ControlPanel
        settings={settings}
        uiHidden={uiHidden}
        isSoftwareGl={isSoftwareGl}
        onThemeChange={handleThemeChange}
        onOrbitSpeedChange={handleOrbitSpeedChange}
        onParticleSpeedChange={handleParticleSpeedChange}
        onParticleCountChange={handleParticleCountChange}
        onToggleUiHidden={handleToggleUiHidden}
      />
    </main>
  );
}
