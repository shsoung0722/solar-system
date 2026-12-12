import type { CSSProperties } from 'react';
import { Eye, EyeOff, SlidersHorizontal } from 'lucide-react';
import { getThemeConfig, THEME_LIST } from '../config/themes';
import {
  MAX_ORBIT_SPEED,
  MAX_PARTICLE_SPEED,
  MAX_PARTICLES,
  MIN_ORBIT_SPEED,
  MIN_PARTICLE_SPEED,
  MIN_PARTICLES,
  SceneSettings,
  ThemeId,
} from '../types/scene';

interface ControlPanelProps {
  settings: SceneSettings;
  uiHidden: boolean;
  isSoftwareGl: boolean;
  onThemeChange: (theme: ThemeId) => void;
  onOrbitSpeedChange: (speed: number) => void;
  onParticleSpeedChange: (speed: number) => void;
  onParticleCountChange: (count: number) => void;
  onToggleUiHidden: () => void;
}

export function ControlPanel({
  settings,
  uiHidden,
  isSoftwareGl,
  onThemeChange,
  onOrbitSpeedChange,
  onParticleSpeedChange,
  onParticleCountChange,
  onToggleUiHidden,
}: ControlPanelProps) {
  const activeTheme = getThemeConfig(settings.theme);

  const orbitFillPercent =
    ((settings.orbitSpeed - MIN_ORBIT_SPEED) /
      (MAX_ORBIT_SPEED - MIN_ORBIT_SPEED)) *
    100;
  const particleSpeedFillPercent =
    ((settings.particleSpeed - MIN_PARTICLE_SPEED) /
      (MAX_PARTICLE_SPEED - MIN_PARTICLE_SPEED)) *
    100;
  const particleFillPercent =
    ((settings.particleCount - MIN_PARTICLES) /
      (MAX_PARTICLES - MIN_PARTICLES)) *
    100;

  const glassSurfaceClass = isSoftwareGl
    ? 'bg-[#0a0c17]/84 border border-white/[0.13] shadow-[0_18px_48px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.08)]'
    : 'bg-[#0a0c17]/62 backdrop-blur-xl border border-white/[0.12] shadow-[0_18px_48px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.09)]';

  if (uiHidden) {
    return (
      <aside
        aria-label="화면 컨트롤 복원"
        className="pointer-events-auto fixed right-5 bottom-5 z-20"
      >
        <button
          type="button"
          onClick={onToggleUiHidden}
          aria-label="UI 보이기"
          title="UI 보이기 (H)"
          className={`${glassSurfaceClass} inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-100 whitespace-nowrap transition-transform duration-150 ease-out hover:border-white/25 hover:bg-[#111528]/80 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
        >
          <Eye className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
          <span>UI 보이기</span>
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="비주얼 아트 컨트롤 패널"
      className={`${glassSurfaceClass} pointer-events-auto fixed right-4 bottom-4 z-20 w-[264px] max-w-[calc(100vw-2rem)] rounded-2xl p-3.5 sm:right-6 sm:bottom-6 sm:w-[272px] sm:p-4`}
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal
            className="h-3.5 w-3.5 shrink-0 text-slate-400"
            aria-hidden="true"
          />
          <h2 className="text-[13px] font-medium tracking-wide text-slate-100 whitespace-nowrap">
            비주얼 컨트롤
          </h2>
        </div>

        <button
          type="button"
          onClick={onToggleUiHidden}
          aria-label="UI 숨기기"
          title="UI 숨기기 (H)"
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>UI 숨기기</span>
        </button>
      </div>

      {/* Controls Stack */}
      <div className="mt-3 space-y-3">
        {/* Theme Selector */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[12px]">
            <span className="text-slate-300">색상 테마</span>
            <span className="text-[11px] text-slate-400">
              {activeTheme.label}
            </span>
          </div>

          <div
            role="group"
            aria-label="색상 테마 선택"
            className="grid grid-cols-3 gap-1 rounded-xl bg-black/35 p-1 border border-white/[0.06]"
          >
            {THEME_LIST.map((themeItem) => {
              const isSelected = themeItem.id === settings.theme;
              return (
                <button
                  key={themeItem.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onThemeChange(themeItem.id)}
                  className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
                    isSelected
                      ? 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: themeItem.swatchHex,
                    }}
                  />
                  <span>{themeItem.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Planet Orbit Speed Slider */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[12px]">
            <label htmlFor="orbit-speed-slider" className="text-slate-300">
              행성 공전 속도
            </label>
            <span
              className="font-mono-num text-[11px] text-slate-200"
              data-testid="orbit-speed-value"
            >
              {settings.orbitSpeed.toFixed(2)}×
            </span>
          </div>
          <input
            id="orbit-speed-slider"
            type="range"
            min={MIN_ORBIT_SPEED}
            max={MAX_ORBIT_SPEED}
            step={0.05}
            value={settings.orbitSpeed}
            onChange={(e) => onOrbitSpeedChange(parseFloat(e.target.value))}
            aria-label="행성 공전 속도"
            className="studio-slider"
            style={
              {
                '--slider-fill': `${orbitFillPercent}%`,
                '--slider-accent': activeTheme.accentHex,
                '--slider-glow': activeTheme.accentGlowRgba,
              } as CSSProperties
            }
          />
        </div>

        {/* Particle Speed Slider */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[12px]">
            <label htmlFor="particle-speed-slider" className="text-slate-300">
              파티클 속도
            </label>
            <span
              className="font-mono-num text-[11px] text-slate-200"
              data-testid="particle-speed-value"
            >
              {settings.particleSpeed.toFixed(2)}×
            </span>
          </div>
          <input
            id="particle-speed-slider"
            type="range"
            min={MIN_PARTICLE_SPEED}
            max={MAX_PARTICLE_SPEED}
            step={0.05}
            value={settings.particleSpeed}
            onChange={(e) => onParticleSpeedChange(parseFloat(e.target.value))}
            aria-label="파티클 속도"
            className="studio-slider"
            style={
              {
                '--slider-fill': `${particleSpeedFillPercent}%`,
                '--slider-accent': activeTheme.accentHex,
                '--slider-glow': activeTheme.accentGlowRgba,
              } as CSSProperties
            }
          />
        </div>

        {/* Particle Density Slider */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[12px]">
            <label htmlFor="particle-density-slider" className="text-slate-300">
              파티클 밀도
            </label>
            <span
              className="font-mono-num text-[11px] text-slate-200"
              data-testid="particle-count-value"
            >
              {settings.particleCount.toLocaleString()}
            </span>
          </div>
          <input
            id="particle-density-slider"
            type="range"
            min={MIN_PARTICLES}
            max={MAX_PARTICLES}
            step={100}
            value={settings.particleCount}
            onChange={(e) => onParticleCountChange(parseInt(e.target.value, 10))}
            aria-label="파티클 밀도"
            className="studio-slider"
            style={
              {
                '--slider-fill': `${particleFillPercent}%`,
                '--slider-accent': activeTheme.accentHex,
                '--slider-glow': activeTheme.accentGlowRgba,
              } as CSSProperties
            }
          />
        </div>
      </div>
    </aside>
  );
}
