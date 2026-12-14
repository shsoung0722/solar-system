import { useEffect, useRef, useState } from 'react';

interface WarpArrivalOverlayProps {
  sceneReady: boolean;
  onExitStart: () => void;
  onComplete: () => void;
}

interface TelemetryStep {
  code: string;
  label: string;
  badge: string;
  progress: number;
}

const TELEMETRY_STEPS: readonly TelemetryStep[] = [
  {
    code: '01',
    label: '엔진 이상 감지 · 비상 워프 기동',
    badge: 'WARN · DRIVE FAULT',
    progress: 0.34,
  },
  {
    code: '02',
    label: '지적 생명체 신호 포착 · 최근접 항성계 좌표 고정',
    badge: 'LOCK · SIGNAL DETECTED',
    progress: 0.74,
  },
  {
    code: '03',
    label: '워프 이탈 · 미지 항성계 진입',
    badge: 'ARRIVAL · WARP EXIT',
    progress: 1.0,
  },
];

// Radial warp-speed streaks positioned around the cockpit periphery
const WARP_STREAKS = [
  { angle: 12, len: 140, delay: '0ms' },
  { angle: 38, len: 110, delay: '180ms' },
  { angle: 67, len: 165, delay: '90ms' },
  { angle: 102, len: 125, delay: '320ms' },
  { angle: 134, len: 155, delay: '140ms' },
  { angle: 166, len: 115, delay: '410ms' },
  { angle: 194, len: 150, delay: '60ms' },
  { angle: 226, len: 120, delay: '260ms' },
  { angle: 258, len: 170, delay: '110ms' },
  { angle: 292, len: 130, delay: '360ms' },
  { angle: 322, len: 145, delay: '200ms' },
  { angle: 348, len: 115, delay: '450ms' },
] as const;

const SESSION_FLAG_KEY = 'aetheria_warp_seen';
const EXIT_DURATION_MS = 640;
const SAFETY_READY_TIMEOUT_MS = 4500;

function readIsRepeatVisit(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(SESSION_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function markWarpSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_FLAG_KEY, '1');
  } catch {
    // Ignore storage restriction in private/sandboxed browsing contexts
  }
}

/**
 * Storytelling emergency-warp crash-arrival overlay:
 * - Beat 1: Crimson/amber cockpit warning lights + heavy hull turbulence + warp speed streaks
 * - Beat 2: Signal lock amber-to-cyan transition + damped deceleration rumble
 * - Beat 3: Tactile warp drop-out jolt + warning lights extinguish into bioluminescent teal
 * - Fast repeat visit in the same tab: skips alarm turbulence and glides swiftly into arrival
 */
export function WarpArrivalOverlay({
  sceneReady,
  onExitStart,
  onComplete,
}: WarpArrivalOverlayProps) {
  const [isRepeatVisit] = useState<boolean>(() => readIsRepeatVisit());
  const [stepIndex, setStepIndex] = useState<number>(() =>
    isRepeatVisit ? 2 : 0,
  );
  const [safetyReady, setSafetyReady] = useState(false);
  const [phase, setPhase] = useState<'active' | 'exiting' | 'done'>('active');

  const mountTimeRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0,
  );
  const sequenceStartedRef = useRef(false);
  const exitTriggeredRef = useRef(false);
  const onExitStartRef = useRef(onExitStart);
  onExitStartRef.current = onExitStart;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Seamlessly hand off from the pre-hydration inline HTML loader on first commit
  useEffect(() => {
    const preloader = document.getElementById('initial-warp-loader');
    if (preloader) {
      preloader.remove();
    }
  }, []);

  // Guarantee we never hang if a browser throttles rAF in a background tab
  useEffect(() => {
    const safetyTimer = window.setTimeout(
      () => setSafetyReady(true),
      SAFETY_READY_TIMEOUT_MS,
    );
    return () => window.clearTimeout(safetyTimer);
  }, []);

  // Synchronize the 3-beat emergency warp arc with real WebGL readiness so Beat 1
  // (warning lights + heavy turbulence) plays smoothly while shaders compile and never gets skipped
  const canStartSequence = sceneReady || safetyReady;

  useEffect(() => {
    if (!canStartSequence || sequenceStartedRef.current) return;

    sequenceStartedRef.current = true;
    const timers: number[] = [];

    const triggerExit = () => {
      if (exitTriggeredRef.current) return;
      exitTriggeredRef.current = true;
      markWarpSeen();
      setStepIndex(2);
      setPhase('exiting');
      onExitStartRef.current();
    };

    if (isRepeatVisit) {
      timers.push(window.setTimeout(triggerExit, 380));
    } else {
      const elapsed =
        (typeof performance !== 'undefined' ? performance.now() : 0) -
        mountTimeRef.current;
      // Ensure Beat 1 (crimson warning beacon + heavy shake) is visible for at least ~750ms
      const beat1Hold = Math.max(320, 820 - elapsed);
      const beat2At = beat1Hold;
      const beat3At = beat2At + 620;
      const exitAt = beat3At + 520;

      timers.push(window.setTimeout(() => setStepIndex(1), beat2At));
      timers.push(window.setTimeout(() => setStepIndex(2), beat3At));
      timers.push(window.setTimeout(triggerExit, exitAt));
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [canStartSequence, isRepeatVisit]);

  // Complete unmount cleanly after the 640ms aurora veil dissolve (isolated from readiness deps)
  useEffect(() => {
    if (phase !== 'exiting') return;
    const finishTimer = window.setTimeout(() => {
      setPhase('done');
      onCompleteRef.current();
    }, EXIT_DURATION_MS);

    return () => window.clearTimeout(finishTimer);
  }, [phase]);

  if (phase === 'done') return null;

  const isExiting = phase === 'exiting';
  const currentStep = TELEMETRY_STEPS[stepIndex] ?? TELEMETRY_STEPS[2];
  const progress = isExiting ? 1 : currentStep.progress;
  const accentMode =
    stepIndex === 0 ? 'fault' : stepIndex === 1 ? 'signal' : 'arrival';

  const coreColor =
    accentMode === 'fault'
      ? '#ef4444'
      : accentMode === 'signal'
        ? '#38bdf8'
        : '#3bf5d0';

  const coreGlow =
    accentMode === 'fault'
      ? '0 0 22px rgba(239, 68, 68, 0.9)'
      : accentMode === 'signal'
        ? '0 0 20px rgba(56, 189, 248, 0.84)'
        : '0 0 24px rgba(59, 245, 208, 0.92)';

  const outerArcColor =
    accentMode === 'fault'
      ? 'rgba(239, 68, 68, 0.94)'
      : accentMode === 'signal'
        ? 'rgba(56, 189, 248, 0.88)'
        : 'rgba(59, 245, 208, 0.94)';

  const outerBorderColor =
    accentMode === 'fault'
      ? 'rgba(239, 68, 68, 0.34)'
      : accentMode === 'signal'
        ? 'rgba(56, 189, 248, 0.28)'
        : 'rgba(59, 245, 208, 0.34)';

  const badgeStyle =
    accentMode === 'fault'
      ? {
          borderColor: 'rgba(239, 68, 68, 0.44)',
          backgroundColor: 'rgba(127, 29, 29, 0.26)',
          color: '#fca5a5',
        }
      : accentMode === 'signal'
        ? {
            borderColor: 'rgba(56, 189, 248, 0.36)',
            backgroundColor: 'rgba(12, 74, 110, 0.24)',
            color: '#bae6fd',
          }
        : {
            borderColor: 'rgba(59, 245, 208, 0.36)',
            backgroundColor: 'rgba(19, 78, 74, 0.24)',
            color: '#99f6e4',
          };

  const stageShakeClass =
    isExiting || isRepeatVisit
      ? ''
      : accentMode === 'fault'
        ? 'warp-shake-heavy'
        : accentMode === 'signal'
          ? 'warp-shake-medium'
          : 'warp-shake-dropout';

  const beaconClass =
    accentMode === 'fault'
      ? 'warp-beacon-active'
      : accentMode === 'signal'
        ? 'warp-beacon-calming'
        : '';

  const showWarningLights = !isExiting && !isRepeatVisit && accentMode !== 'arrival';
  const showWarpStreaks = !isExiting && !isRepeatVisit && accentMode !== 'arrival';

  return (
    <div
      data-testid="warp-arrival-overlay"
      data-phase={phase}
      data-step={stepIndex}
      data-alert-mode={accentMode}
      data-repeat-visit={isRepeatVisit ? 'true' : 'false'}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden px-6 select-none"
      style={{
        background:
          accentMode === 'fault'
            ? 'radial-gradient(circle at 50% 46%, rgba(239, 68, 68, 0.11), transparent 46%), #05050a'
            : 'radial-gradient(circle at 50% 46%, rgba(56, 189, 248, 0.09), transparent 46%), #05050a',
        opacity: isExiting ? 0 : 1,
        transform: isExiting ? 'scale(1.04)' : 'scale(1)',
        pointerEvents: isExiting ? 'none' : 'auto',
        transition:
          'opacity 600ms cubic-bezier(0.23, 1, 0.32, 1), transform 640ms cubic-bezier(0.23, 1, 0.32, 1)',
      }}
    >
      {/* Cockpit Emergency Warning Beacon Wash (pulsing crimson/amber edge lights during engine fault) */}
      <div
        data-testid="warp-warning-beacon"
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-6 transition-opacity duration-400 ${beaconClass}`}
        style={{
          opacity: showWarningLights ? (accentMode === 'fault' ? 1 : 0.42) : 0,
          background:
            accentMode === 'fault'
              ? 'radial-gradient(ellipse 70% 38% at 50% 0%, rgba(239, 68, 68, 0.36), transparent 72%), radial-gradient(ellipse 70% 38% at 50% 100%, rgba(245, 158, 11, 0.24), transparent 72%), radial-gradient(circle at 50% 50%, transparent 50%, rgba(220, 38, 38, 0.28) 100%)'
              : 'radial-gradient(ellipse 64% 32% at 50% 0%, rgba(245, 158, 11, 0.2), transparent 72%), radial-gradient(ellipse 64% 32% at 50% 100%, rgba(56, 189, 248, 0.16), transparent 72%)',
        }}
      />

      {/* Subtle Top/Bottom Cockpit Warning Rim Bars */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-opacity duration-350"
        style={{
          opacity: showWarningLights ? (accentMode === 'fault' ? 0.9 : 0.35) : 0,
          background:
            accentMode === 'fault'
              ? 'linear-gradient(90deg, transparent 8%, rgba(239, 68, 68, 0.95) 50%, transparent 92%)'
              : 'linear-gradient(90deg, transparent 15%, rgba(245, 158, 11, 0.75) 50%, transparent 85%)',
          boxShadow:
            accentMode === 'fault'
              ? '0 0 22px 2px rgba(239, 68, 68, 0.55)'
              : '0 0 16px 1px rgba(245, 158, 11, 0.35)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] transition-opacity duration-350"
        style={{
          opacity: showWarningLights ? (accentMode === 'fault' ? 0.78 : 0.28) : 0,
          background:
            accentMode === 'fault'
              ? 'linear-gradient(90deg, transparent 12%, rgba(245, 158, 11, 0.9) 50%, transparent 88%)'
              : 'linear-gradient(90deg, transparent 18%, rgba(56, 189, 248, 0.65) 50%, transparent 82%)',
          boxShadow:
            accentMode === 'fault'
              ? '0 0 18px 2px rgba(245, 158, 11, 0.45)'
              : 'none',
        }}
      />

      {/* Peripheral Warp-Tunnel Speed Streaks */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-400"
        style={{ opacity: showWarpStreaks ? 1 : 0 }}
      >
        <div className="warp-streaks-layer relative h-[520px] w-[520px] sm:h-[680px] sm:w-[680px]">
          {WARP_STREAKS.map((streak) => (
            <div
              key={streak.angle}
              className="absolute top-1/2 left-1/2 h-px origin-left"
              style={{
                width: `${streak.len}px`,
                transform: `rotate(${streak.angle}deg) translateX(135px)`,
                background:
                  accentMode === 'fault'
                    ? 'linear-gradient(90deg, transparent, rgba(251, 146, 60, 0.42), rgba(248, 250, 252, 0.55))'
                    : 'linear-gradient(90deg, transparent, rgba(56, 189, 248, 0.42), rgba(248, 250, 252, 0.55))',
              }}
            />
          ))}
        </div>
      </div>

      {/* Luminous aurora veil that gently blooms at the moment of warp exit */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(59, 245, 208, 0.24), rgba(56, 189, 248, 0.13) 32%, transparent 64%)',
          opacity: isExiting ? 0.96 : accentMode === 'arrival' ? 0.28 : 0.08,
          transform: isExiting ? 'scale(1.18)' : 'scale(0.96)',
          transition:
            'opacity 460ms cubic-bezier(0.23, 1, 0.32, 1), transform 620ms cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      />

      {/* Hull-Turbulence Stage (shakes during warp instability, jolts on drop-out, settles on exit) */}
      <div
        key={accentMode === 'arrival' ? 'dropout' : 'warp'}
        data-testid="warp-turbulence-stage"
        className={`relative z-10 flex w-full max-w-md flex-col items-center text-center will-change-transform ${stageShakeClass}`}
      >
        {/* Cockpit Status Beacon Pill */}
        <div
          className="font-mono-num mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10.5px] tracking-[0.14em] transition-colors duration-300"
          style={badgeStyle}
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
              accentMode === 'fault' ? 'animate-pulse' : ''
            }`}
            style={{
              backgroundColor: coreColor,
              boxShadow: coreGlow,
            }}
          />
          <span>{currentStep.badge}</span>
        </div>

        {/* Concentric Orbital Telemetry Reticle */}
        <div
          className="relative mb-5 grid h-[76px] w-[76px] place-items-center"
          aria-hidden="true"
        >
          <div
            className={`${
              accentMode === 'fault' ? 'warp-spin-fault' : 'warp-spin-cw'
            } absolute inset-0 rounded-full border transition-colors duration-350`}
            style={{
              borderColor: outerBorderColor,
              borderTopColor: outerArcColor,
            }}
          />
          <div
            className="warp-spin-ccw absolute inset-[12px] rounded-full border transition-colors duration-350"
            style={{
              borderColor:
                accentMode === 'fault'
                  ? 'rgba(245, 158, 11, 0.26)'
                  : 'rgba(56, 189, 248, 0.2)',
              borderBottomColor:
                accentMode === 'fault'
                  ? 'rgba(245, 158, 11, 0.88)'
                  : accentMode === 'arrival'
                    ? 'rgba(59, 245, 208, 0.85)'
                    : 'rgba(56, 189, 248, 0.72)',
            }}
          />
          <div
            className="h-[7px] w-[7px] rounded-full transition-colors duration-300"
            style={{
              backgroundColor: coreColor,
              boxShadow: coreGlow,
            }}
          />
        </div>

        {/* Brand Title */}
        <p className="font-display m-0 text-[15px] font-medium tracking-[0.28em] indent-[0.28em] text-slate-100/92">
          AETHERIA
        </p>

        {/* GPU-composited Warp Deceleration Hairline */}
        <div
          className="my-[18px] h-px w-[220px] overflow-hidden bg-slate-400/18"
          aria-hidden="true"
        >
          <div
            className="h-full w-full origin-left"
            style={{
              background:
                accentMode === 'fault'
                  ? 'linear-gradient(90deg, rgba(239, 68, 68, 0.95), rgba(245, 158, 11, 0.92))'
                  : 'linear-gradient(90deg, rgba(245, 158, 11, 0.85), rgba(56, 189, 248, 0.92), rgba(59, 245, 208, 0.95))',
              transform: `scaleX(${progress})`,
              transition: 'transform 520ms cubic-bezier(0.23, 1, 0.32, 1)',
            }}
          />
        </div>

        {/* 3-Step Storytelling Telemetry Log */}
        <ol className="flex w-full max-w-[330px] flex-col gap-2 text-left">
          {TELEMETRY_STEPS.map((step, idx) => {
            const isActive = idx === stepIndex;
            const isPast = idx < stepIndex;
            const visible = idx <= stepIndex;

            const dotColor = isActive
              ? coreColor
              : isPast
                ? 'rgba(148, 163, 184, 0.55)'
                : 'rgba(148, 163, 184, 0.18)';

            return (
              <li
                key={step.code}
                className="flex items-center gap-2.5 text-[13px] leading-snug"
                style={{
                  opacity: isActive ? 1 : isPast ? 0.52 : 0.16,
                  transform: visible ? 'translateY(0)' : 'translateY(4px)',
                  transition:
                    'opacity 280ms cubic-bezier(0.23, 1, 0.32, 1), transform 280ms cubic-bezier(0.23, 1, 0.32, 1)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300"
                  style={{
                    backgroundColor: dotColor,
                    boxShadow: isActive ? coreGlow : 'none',
                  }}
                />
                <span className="font-mono-num shrink-0 text-[11px] text-slate-500">
                  {step.code}
                </span>
                <span
                  className={
                    isActive
                      ? 'font-medium text-slate-100/95'
                      : 'text-slate-400'
                  }
                >
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
