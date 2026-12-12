import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CelestialHoverCard } from './components/CelestialHoverCard';
import { ControlPanel } from './components/ControlPanel';
import {
  RobotSignalEvent,
  SpaceRobotCompanion,
  TelemetryRefState,
} from './components/SpaceRobotCompanion';
import { VisualScene } from './components/VisualScene';
import {
  CELESTIAL_BODIES,
  CelestialBodyId,
  HoverAnchorState,
} from './config/celestialBodies';
import { getThemeConfig } from './config/themes';
import { InteractionEventKind } from './services/spaceRobotBrain';
import {
  clampFlowSpeed,
  clampOrbitSpeed,
  clampParticleCount,
} from './simulation/particlePhysics';
import { DEFAULT_SETTINGS, SceneSettings, ThemeId } from './types/scene';
import { detectSoftwareGl } from './utils/webgl';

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
  const [activeBodyId, setActiveBodyId] = useState<CelestialBodyId | null>(null);
  const [pinnedBodyId, setPinnedBodyId] = useState<CelestialBodyId | null>(null);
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
  const isCardHoveredRef = useRef(false);
  const hoveredBodyRef = useRef<CelestialBodyId | null>(null);
  const pinnedBodyRef = useRef<CelestialBodyId | null>(null);
  pinnedBodyRef.current = pinnedBodyId;
  const closeTimerRef = useRef<number | null>(null);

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

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      if (
        !isCardHoveredRef.current &&
        hoveredBodyRef.current === null &&
        pinnedBodyRef.current === null
      ) {
        setActiveBodyId(null);
      }
    }, 240);
  }, [clearCloseTimer]);

  const handleBodyHoverChange = useCallback(
    (bodyId: CelestialBodyId | null) => {
      hoveredBodyRef.current = bodyId;
      if (pinnedBodyRef.current !== null) return;
      if (bodyId) {
        clearCloseTimer();
        setActiveBodyId(bodyId);
        const info = CELESTIAL_BODIES[bodyId];
        emitRobotEvent(
          'hover_body',
          `조종사님이 ${info.nameKo}(${info.nameEn}) 위에 커서를 올려 가까이 스캔하고 있음`,
          'planet',
        );
      } else if (!isCardHoveredRef.current) {
        scheduleClose();
      }
    },
    [clearCloseTimer, emitRobotEvent, scheduleClose],
  );

  const handleCardPointerEnter = useCallback(() => {
    isCardHoveredRef.current = true;
    clearCloseTimer();
  }, [clearCloseTimer]);

  const handleCardPointerLeave = useCallback(() => {
    isCardHoveredRef.current = false;
    if (pinnedBodyRef.current === null && hoveredBodyRef.current === null) {
      scheduleClose();
    }
  }, [scheduleClose]);

  const handlePinCard = useCallback(
    (bodyId: CelestialBodyId) => {
      clearCloseTimer();
      setActiveBodyId(bodyId);
      setPinnedBodyId(bodyId);
      const info = CELESTIAL_BODIES[bodyId];
      emitRobotEvent(
        'pin_card',
        `조종사님이 ${info.nameKo}(${info.nameEn}) 프리즘 카드를 클릭해 화면 중앙으로 크게 띄워 상세히 감상 중`,
        'card',
      );
    },
    [clearCloseTimer, emitRobotEvent],
  );

  const handleUnpinCard = useCallback(() => {
    clearCloseTimer();
    isCardHoveredRef.current = false;
    setPinnedBodyId(null);
    setActiveBodyId(null);
  }, [clearCloseTimer]);

  const handleCanvasDragStart = useCallback(() => {
    if (pinnedBodyRef.current !== null) return;
    hoveredBodyRef.current = null;
    isCardHoveredRef.current = false;
    clearCloseTimer();
    setActiveBodyId(null);
  }, [clearCloseTimer]);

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

  const handleCameraRecenter = useCallback(() => {
    emitRobotEvent(
      'camera_recenter',
      '조종사님이 더블클릭으로 태양 중심 기준 시점으로 복귀함',
      'roam',
    );
  }, [emitRobotEvent]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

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
    >
      {/* Full-screen Interactive 3D Canvas */}
      <VisualScene
        settings={settings}
        isSoftwareGl={isSoftwareGl}
        activeBodyId={activeBodyId}
        hoverAnchorRef={hoverAnchorRef}
        telemetryRef={telemetryRef}
        onBodyHoverChange={handleBodyHoverChange}
        onCanvasDragStart={handleCanvasDragStart}
        onCameraZoomChange={handleCameraZoomChange}
        onCameraRecenter={handleCameraRecenter}
      />

      {/* Zoom-Invariant Exhibition-Grade Celestial Card */}
      <CelestialHoverCard
        activeBodyId={activeBodyId}
        pinnedBodyId={pinnedBodyId}
        anchorRef={hoverAnchorRef}
        uiHidden={uiHidden}
        onCardPointerEnter={handleCardPointerEnter}
        onCardPointerLeave={handleCardPointerLeave}
        onPinCard={handlePinCard}
        onUnpinCard={handleUnpinCard}
      />

      {/* Free-Roaming Playful Retro Space Probe Companion (Live Gemini AI) */}
      <SpaceRobotCompanion
        settings={settings}
        uiHidden={uiHidden}
        activeBodyId={activeBodyId}
        pinnedBodyId={pinnedBodyId}
        hoverAnchorRef={hoverAnchorRef}
        telemetryRef={telemetryRef}
        latestEvent={latestRobotEvent}
      />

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
        <span>커서 위치 확대</span>
        <span className="mx-2 text-slate-600" aria-hidden="true">
          ·
        </span>
        <span>행성 호버 정보</span>
        <span className="mx-2 text-slate-600" aria-hidden="true">
          ·
        </span>
        <span>더블클릭 중심 복귀</span>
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
