import { useEffect, useRef, useState } from 'react';

interface WarpArrivalOverlayProps {
  sceneReady: boolean;
  onExitStart: () => void;
  onComplete: () => void;
}

interface TelemetryStep {
  code: string;
  label: string;
  progress: number;
}

const TELEMETRY_STEPS: readonly TelemetryStep[] = [
  {
    code: '01',
    label: '엔진 이상 감지 · 비상 워프 기동',
    progress: 0.32,
  },
  {
    code: '02',
    label: '지적 생명체 신호 포착 · 최근접 항성계 좌표 고정',
    progress: 0.72,
  },
  {
    code: '03',
    label: '워프 이탈 · 미지 항성계 진입',
    progress: 1.0,
  },
];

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
 * Storytelling warp-arrival overlay bridging the instant HTML shell directly into
 * the 3D Solar System:
 * - First visit: plays a calm 3-step emergency warp telemetry sequence (~1.55s)
 * - Fast repeat visit in the same tab: glides smoothly through (~0.45s) once WebGL is ready
 * - On exit: dissolves with a luminous aurora veil while signaling camera deceleration & PIPO-03 wakeup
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
  const [minBeatDone, setMinBeatDone] = useState(false);
  const [safetyReady, setSafetyReady] = useState(false);
  const [phase, setPhase] = useState<'active' | 'exiting' | 'done'>('active');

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

  // Drive telemetry beats cleanly based on first visit vs fast repeat visit
  useEffect(() => {
    const timers: number[] = [];

    if (isRepeatVisit) {
      timers.push(window.setTimeout(() => setMinBeatDone(true), 420));
    } else {
      timers.push(window.setTimeout(() => setStepIndex(1), 500));
      timers.push(window.setTimeout(() => setStepIndex(2), 1040));
      timers.push(window.setTimeout(() => setMinBeatDone(true), 1520));
    }

    // Guarantee we never hang if a browser throttles rAF in a background tab
    timers.push(
      window.setTimeout(() => setSafetyReady(true), SAFETY_READY_TIMEOUT_MS),
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [isRepeatVisit]);

  // Trigger warp-exit reveal once both the story beat and WebGL first frame are ready
  useEffect(() => {
    if (exitTriggeredRef.current) return;
    if (!minBeatDone || (!sceneReady && !safetyReady)) return;

    exitTriggeredRef.current = true;
    markWarpSeen();
    setStepIndex(2);
    setPhase('exiting');
    onExitStartRef.current();
  }, [minBeatDone, sceneReady, safetyReady]);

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
      ? '#f59e0b'
      : accentMode === 'signal'
        ? '#38bdf8'
        : '#3bf5d0';

  const coreGlow =
    accentMode === 'fault'
      ? '0 0 18px rgba(245, 158, 11, 0.78)'
      : accentMode === 'signal'
        ? '0 0 20px rgba(56, 189, 248, 0.82)'
        : '0 0 24px rgba(59, 245, 208, 0.9)';

  const outerArcColor =
    accentMode === 'fault'
      ? 'rgba(245, 158, 11, 0.85)'
      : accentMode === 'signal'
        ? 'rgba(56, 189, 248, 0.88)'
        : 'rgba(59, 245, 208, 0.92)';

  const outerBorderColor =
    accentMode === 'fault'
      ? 'rgba(245, 158, 11, 0.26)'
      : accentMode === 'signal'
        ? 'rgba(56, 189, 248, 0.28)'
        : 'rgba(59, 245, 208, 0.34)';

  return (
    <div
      data-testid="warp-arrival-overlay"
      data-phase={phase}
      data-step={stepIndex}
      data-repeat-visit={isRepeatVisit ? 'true' : 'false'}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden px-6 select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 46%, rgba(56, 189, 248, 0.09), transparent 46%), #05050a',
        opacity: isExiting ? 0 : 1,
        transform: isExiting ? 'scale(1.035)' : 'scale(1)',
        pointerEvents: isExiting ? 'none' : 'auto',
        transition:
          'opacity 600ms cubic-bezier(0.23, 1, 0.32, 1), transform 640ms cubic-bezier(0.23, 1, 0.32, 1)',
      }}
    >
      {/* Luminous aurora veil that gently blooms at the moment of warp exit */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(59, 245, 208, 0.22), rgba(56, 189, 248, 0.12) 32%, transparent 64%)',
          opacity: isExiting ? 0.95 : 0.18,
          transform: isExiting ? 'scale(1.18)' : 'scale(0.96)',
          transition:
            'opacity 460ms cubic-bezier(0.23, 1, 0.32, 1), transform 620ms cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
        {/* Concentric Orbital Telemetry Reticle */}
        <div
          className="relative mb-6 grid h-[76px] w-[76px] place-items-center"
          aria-hidden="true"
        >
          <div
            className="warp-spin-cw absolute inset-0 rounded-full border transition-colors duration-400"
            style={{
              borderColor: outerBorderColor,
              borderTopColor: outerArcColor,
            }}
          />
          <div
            className="warp-spin-ccw absolute inset-[12px] rounded-full border transition-colors duration-400"
            style={{
              borderColor: 'rgba(56, 189, 248, 0.2)',
              borderBottomColor:
                accentMode === 'arrival'
                  ? 'rgba(59, 245, 208, 0.82)'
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
                'linear-gradient(90deg, rgba(245, 158, 11, 0.85), rgba(56, 189, 248, 0.92), rgba(59, 245, 208, 0.95))',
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
