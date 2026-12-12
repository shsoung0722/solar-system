import { useCallback, useEffect, useMemo, useState } from 'react';
import { ControlPanel } from './components/ControlPanel';
import { VisualScene } from './components/VisualScene';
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

  const handleThemeChange = useCallback((theme: ThemeId) => {
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const handleOrbitSpeedChange = useCallback((speed: number) => {
    setSettings((prev) => ({ ...prev, orbitSpeed: clampOrbitSpeed(speed) }));
  }, []);

  const handleParticleSpeedChange = useCallback((speed: number) => {
    setSettings((prev) => ({ ...prev, particleSpeed: clampFlowSpeed(speed) }));
  }, []);

  const handleParticleCountChange = useCallback((count: number) => {
    setSettings((prev) => ({
      ...prev,
      particleCount: clampParticleCount(count),
    }));
  }, []);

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
      <VisualScene settings={settings} isSoftwareGl={isSoftwareGl} />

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
