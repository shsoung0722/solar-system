import {
  FormEvent,
  MutableRefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MessageSquare, Moon, Send, Volume2, X } from 'lucide-react';
import {
  CELESTIAL_BODIES,
  CelestialBodyId,
  HoverAnchorState,
} from '../config/celestialBodies';
import { getThemeConfig } from '../config/themes';
import {
  generateRobotReaction,
  InteractionEventKind,
  RobotMood,
  SceneTelemetrySnapshot,
  warmupRobotBrain,
} from '../services/spaceRobotBrain';
import { SceneSettings } from '../types/scene';

export interface TelemetryRefState {
  cameraDistance: number;
  nearestBodyId: CelestialBodyId | null;
  earthScreenX: number;
  earthScreenY: number;
  earthVisible: boolean;
}

export interface RobotSignalEvent {
  id: number;
  kind: InteractionEventKind;
  summary: string;
  anchorHint?: 'planet' | 'card' | 'panel' | 'roam';
}

interface SpaceRobotCompanionProps {
  settings: SceneSettings;
  uiHidden: boolean;
  activeBodyId: CelestialBodyId | null;
  pinnedBodyId: CelestialBodyId | null;
  hoverAnchorRef: MutableRefObject<HoverAnchorState>;
  telemetryRef: MutableRefObject<TelemetryRefState>;
  latestEvent: RobotSignalEvent | null;
}

const ROBOT_WIDTH = 72;
const ROBOT_HEIGHT = 82;
const AUTO_COOLDOWN_MS = 6500;
const IDLE_CHATTER_MS = 22000;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Cute rounded retro space probe robot SVG with expressive phosphor CRT visor,
 * springy beacon antenna, side transceivers, and hovering plasma thruster puff.
 */
function RetroSpaceBotSvg({
  mood,
  accentColor,
  isBlinking,
}: {
  mood: RobotMood;
  accentColor: string;
  isBlinking: boolean;
}) {
  const visorColor =
    mood === 'scanning'
      ? '#34d399'
      : mood === 'sleeping'
        ? '#64748b'
        : mood === 'dizzy'
          ? '#fbbf24'
          : accentColor;

  return (
    <svg
      viewBox="0 0 84 96"
      className="h-[82px] w-[72px] overflow-visible drop-shadow-[0_12px_22px_rgba(0,0,0,0.65)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pipo-shell" x1="18%" y1="8%" x2="84%" y2="92%">
          <stop offset="0%" stopColor="#f4f7fc" />
          <stop offset="52%" stopColor="#cbd5e6" />
          <stop offset="100%" stopColor="#7c8ba4" />
        </linearGradient>
        <linearGradient id="pipo-trim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <radialGradient id="pipo-beacon" cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor={visorColor} />
          <stop offset="100%" stopColor={visorColor} stopOpacity="0.2" />
        </radialGradient>
      </defs>

      {/* Hover Thruster Glow Puff */}
      {mood !== 'sleeping' && (
        <g className="origin-center animate-pulse">
          <ellipse
            cx="42"
            cy="88"
            rx="11"
            ry="4.5"
            fill={visorColor}
            opacity="0.32"
          />
          <path
            d="M35 81 Q42 93 49 81 Z"
            fill={visorColor}
            opacity="0.72"
          />
        </g>
      )}

      {/* Springy Retro Antenna + Glowing Signal Bulb */}
      <g
        style={{
          transformOrigin: '42px 24px',
          transform:
            mood === 'scanning'
              ? 'rotate(7deg)'
              : mood === 'dizzy'
                ? 'rotate(-11deg)'
                : 'rotate(0deg)',
          transition: 'transform 260ms cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      >
        <path
          d="M42 24 C42 18, 44 15, 42 10"
          stroke="#94a3b8"
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
        />
        {/* Expanding Radio Signal Rings when Scanning Earth */}
        {mood === 'scanning' && (
          <>
            <circle
              cx="42"
              cy="8"
              r="9"
              fill="none"
              stroke="#34d399"
              strokeWidth="1.2"
              opacity="0.55"
              className="animate-ping"
              style={{ transformOrigin: '42px 8px' }}
            />
            <circle
              cx="42"
              cy="8"
              r="13"
              fill="none"
              stroke="#34d399"
              strokeWidth="0.9"
              opacity="0.3"
            />
          </>
        )}
        <circle cx="42" cy="8" r="5" fill="url(#pipo-beacon)" />
      </g>

      {/* Side Retro Radio Ear Pods */}
      <rect
        x="7"
        y="40"
        width="8"
        height="18"
        rx="4"
        fill="url(#pipo-trim)"
        stroke="#cbd5e1"
        strokeWidth="1"
      />
      <circle cx="10" cy="49" r="1.8" fill={visorColor} opacity="0.85" />
      <rect
        x="69"
        y="40"
        width="8"
        height="18"
        rx="4"
        fill="url(#pipo-trim)"
        stroke="#cbd5e1"
        strokeWidth="1"
      />
      <circle cx="74" cy="49" r="1.8" fill={visorColor} opacity="0.85" />

      {/* Stubby Bottom Thruster Skirt */}
      <path
        d="M31 74 L53 74 L49 82 C49 83.5 35 83.5 35 82 Z"
        fill="url(#pipo-trim)"
        stroke="#64748b"
        strokeWidth="1"
      />

      {/* Main Rounded Retro Capsule Body */}
      <rect
        x="13"
        y="22"
        width="58"
        height="54"
        rx="26"
        fill="url(#pipo-shell)"
        stroke="#e2e8f0"
        strokeWidth="1.4"
      />

      {/* Specular Dome Highlight & Retro Rivets */}
      <path
        d="M25 28 C33 24, 51 24, 59 28"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
        opacity="0.75"
      />
      <circle cx="24" cy="68" r="1.4" fill="#64748b" />
      <circle cx="60" cy="68" r="1.4" fill="#64748b" />

      {/* Chest Tiny Telemetry Badge */}
      <rect
        x="34"
        y="66.5"
        width="16"
        height="4.5"
        rx="2.25"
        fill="#1e293b"
      />
      <circle cx="38" cy="68.8" r="1.2" fill="#34d399" />
      <circle cx="42" cy="68.8" r="1.2" fill={visorColor} />
      <circle
        cx="46"
        cy="68.8"
        r="1.2"
        fill="#fb7185"
        opacity={mood === 'dizzy' ? 1 : 0.45}
      />

      {/* Curved CRT Visor Screen */}
      <rect
        x="19"
        y="33"
        width="46"
        height="29"
        rx="13.5"
        fill="#060a14"
        stroke="#334155"
        strokeWidth="1.8"
      />
      {/* Subtle CRT Glass Reflection */}
      <path
        d="M25 36.5 C33 35, 48 35, 57 36.5"
        stroke="#ffffff"
        strokeWidth="1.1"
        strokeLinecap="round"
        fill="none"
        opacity="0.2"
      />

      {/* Expressive Phosphor CRT Face */}
      <g fill={visorColor} stroke={visorColor}>
        {mood === 'sleeping' ? (
          <>
            <line
              x1="28"
              y1="48"
              x2="36"
              y2="48"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <line
              x1="48"
              y1="48"
              x2="56"
              y2="48"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M40 54 Q42 55.5 44 54"
              fill="none"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </>
        ) : mood === 'thinking' ? (
          <>
            <circle cx="33" cy="47.5" r="2.6" stroke="none">
              <animate
                attributeName="cy"
                values="48.5;44.5;48.5"
                dur="0.8s"
                begin="0s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx="42" cy="47.5" r="2.6" stroke="none">
              <animate
                attributeName="cy"
                values="48.5;44.5;48.5"
                dur="0.8s"
                begin="0.16s"
                repeatCount="indefinite"
              />
            </circle>
            <circle cx="51" cy="47.5" r="2.6" stroke="none">
              <animate
                attributeName="cy"
                values="48.5;44.5;48.5"
                dur="0.8s"
                begin="0.32s"
                repeatCount="indefinite"
              />
            </circle>
          </>
        ) : mood === 'excited' ? (
          <>
            <path
              d="M27.5 49 Q32 42 36.5 49"
              fill="none"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M47.5 49 Q52 42 56.5 49"
              fill="none"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M38 54.5 Q42 58.5 46 54.5"
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle
              cx="25.5"
              cy="53"
              r="2"
              fill="#fb7185"
              stroke="none"
              opacity="0.65"
            />
            <circle
              cx="58.5"
              cy="53"
              r="2"
              fill="#fb7185"
              stroke="none"
              opacity="0.65"
            />
          </>
        ) : mood === 'playful' ? (
          <>
            {/* Cheeky Wink Left Eye + Bright Round Right Eye */}
            <path
              d="M27.5 48.5 Q32 43 36.5 48.5"
              fill="none"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <circle cx="52" cy="47" r={isBlinking ? 0.8 : 4.2} stroke="none" />
            {!isBlinking && (
              <circle cx="53.4" cy="45.4" r="1.3" fill="#ffffff" stroke="none" />
            )}
            <path
              d="M37.5 54.5 Q42 58 46.5 54"
              fill="none"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        ) : mood === 'dizzy' ? (
          <>
            {/* Crossed > < Eyes + Wavy Mouth */}
            <path
              d="M28 44 L35 47.5 L28 51"
              fill="none"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M56 44 L49 47.5 L56 51"
              fill="none"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M36 55.5 Q39 53 42 55.5 T48 55.5"
              fill="none"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </>
        ) : mood === 'scanning' ? (
          <>
            {/* Radar Target Eyes + Signal Waveform */}
            <circle
              cx="32"
              cy="46.5"
              r="4.6"
              fill="none"
              strokeWidth="1.7"
              opacity="0.85"
            />
            <circle cx="32" cy="46.5" r="2.1" stroke="none" />
            <circle
              cx="52"
              cy="46.5"
              r="4.6"
              fill="none"
              strokeWidth="1.7"
              opacity="0.85"
            />
            <circle cx="52" cy="46.5" r="2.1" stroke="none" />
            <path
              d="M34 55.5 L38 55.5 L40 52.5 L42.5 58 L44.5 54 L46 55.5 L50 55.5"
              fill="none"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          /* Default 'curious' big round retro eyes */
          <>
            {isBlinking ? (
              <>
                <line
                  x1="28"
                  y1="47"
                  x2="36"
                  y2="47"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1="48"
                  y1="47"
                  x2="56"
                  y2="47"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                <circle cx="32" cy="46.8" r="4.4" stroke="none" />
                <circle
                  cx="33.5"
                  cy="45.2"
                  r="1.4"
                  fill="#ffffff"
                  stroke="none"
                />
                <circle cx="52" cy="46.8" r="4.4" stroke="none" />
                <circle
                  cx="53.5"
                  cy="45.2"
                  r="1.4"
                  fill="#ffffff"
                  stroke="none"
                />
              </>
            )}
            <path
              d="M39.5 54.5 Q42 56.5 44.5 54.5"
              fill="none"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </>
        )}
      </g>
    </svg>
  );
}

export function SpaceRobotCompanion({
  settings,
  uiHidden,
  activeBodyId,
  pinnedBodyId,
  hoverAnchorRef,
  telemetryRef,
  latestEvent,
}: SpaceRobotCompanionProps) {
  const themeCfg = getThemeConfig(settings.theme);

  const [mood, setMood] = useState<RobotMood>('curious');
  const [speechText, setSpeechText] = useState<string>(
    '우주선 엔진이 잠깐 멈춰서 낯선 태양계에 불시착했어요… 주변 별들부터 스캔해 볼까요?',
  );
  const [bubbleVisible, setBubbleVisible] = useState(true);
  const [isSleeping, setIsSleeping] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLiveAi, setIsLiveAi] = useState<boolean | null>(null);
  const [bubbleSide, setBubbleSide] = useState<'right' | 'left'>('right');
  const [isBlinking, setIsBlinking] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const bodyMotionRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Zero-G curved Bezier flight & calm Lissajous drift refs (zero React re-renders per frame)
  const posRef = useRef({ x: 76, y: 148, initialized: false });
  const velRef = useRef({ x: 0, y: 0 }); // px/sec instantaneous velocity
  const smoothedBankRef = useRef(0);
  const roamTargetRef = useRef({ x: 84, y: 156 });
  const manualHoldUntilRef = useRef(0);
  const bubbleSideRef = useRef<'right' | 'left'>('right');
  const arcSignRef = useRef(1);
  const flightArcRef = useRef({
    active: false,
    startTime: 0,
    duration: 2.2,
    startX: 76,
    startY: 148,
    ctrlX: 76,
    ctrlY: 148,
    endX: 76,
    endY: 148,
  });

  const dragStateRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  // AI reaction scheduler & telemetry memory refs
  const arrivalTimeRef = useRef(performance.now());
  const lastAutoSpeakAtRef = useRef(0);
  const lastActivityAtRef = useRef(performance.now());
  const reactionCountRef = useRef(0);
  const requestSeqRef = useRef(0);
  const visitedBodiesRef = useRef<CelestialBodyId[]>([]);
  const pendingTimerRef = useRef<number | null>(null);
  const bubbleHideTimerRef = useRef<number | null>(null);

  const isSleepingRef = useRef(isSleeping);
  isSleepingRef.current = isSleeping;
  const isChatOpenRef = useRef(isChatOpen);
  isChatOpenRef.current = isChatOpen;
  const activeBodyIdRef = useRef(activeBodyId);
  activeBodyIdRef.current = activeBodyId;
  const pinnedBodyIdRef = useRef(pinnedBodyId);
  pinnedBodyIdRef.current = pinnedBodyId;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Record visited planets for richer conversational memory
  useEffect(() => {
    const id = pinnedBodyId ?? activeBodyId;
    if (!id) return;
    if (!visitedBodiesRef.current.includes(id)) {
      visitedBodiesRef.current = [...visitedBodiesRef.current.slice(-7), id];
    }
  }, [activeBodyId, pinnedBodyId]);

  // Natural periodic eye blink
  useEffect(() => {
    let blinkTimeout = 0;
    const interval = window.setInterval(() => {
      if (isSleepingRef.current) return;
      setIsBlinking(true);
      blinkTimeout = window.setTimeout(() => setIsBlinking(false), 150);
    }, 4100);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(blinkTimeout);
    };
  }, []);

  const showBubbleWithAutoRest = useCallback((durationMs = 11500) => {
    setBubbleVisible(true);
    if (bubbleHideTimerRef.current !== null) {
      window.clearTimeout(bubbleHideTimerRef.current);
    }
    bubbleHideTimerRef.current = window.setTimeout(() => {
      if (!isChatOpenRef.current) {
        setBubbleVisible(false);
      }
    }, durationMs);
  }, []);

  const buildSnapshot = useCallback((): SceneTelemetrySnapshot => {
    return {
      hoveredBodyId: activeBodyIdRef.current,
      pinnedBodyId: pinnedBodyIdRef.current,
      cameraDistance: telemetryRef.current.cameraDistance,
      nearestBodyId: telemetryRef.current.nearestBodyId,
      visitedBodies: visitedBodiesRef.current,
      settings: settingsRef.current,
      elapsedSeconds: (performance.now() - arrivalTimeRef.current) / 1000,
    };
  }, [telemetryRef]);

  // Selects a short, calm nearby drift target (never zipping wildly across the whole viewport)
  const pickNewRoamWaypoint = useCallback((preferEarth = false) => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

    const curX = posRef.current.x;
    const curY = posRef.current.y;
    const maxZoneX = Math.max(160, Math.min(vw * 0.28, vw - 420));

    if (
      preferEarth &&
      telemetryRef.current.earthVisible &&
      telemetryRef.current.earthScreenX > 40 &&
      telemetryRef.current.earthScreenX < vw - 40
    ) {
      // Drift only a modest step (~90-145px) gently toward Earth's direction rather than across the screen
      const desiredX = clamp(telemetryRef.current.earthScreenX - 110, 28, vw - 390);
      const desiredY = clamp(telemetryRef.current.earthScreenY - 54, 88, vh - 165);
      const dx = desiredX - curX;
      const dy = desiredY - curY;
      const dist = Math.hypot(dx, dy);
      const step = Math.min(dist, 140);
      if (dist > 24) {
        roamTargetRef.current = {
          x: clamp(curX + (dx / dist) * step, 28, vw - 390),
          y: clamp(curY + (dy / dist) * step, 88, vh - 165),
        };
        return;
      }
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = 58 + Math.random() * 76; // Short, peaceful 58~134px zero-G drift
    const nextX = clamp(curX + Math.cos(angle) * radius, 28, maxZoneX);
    const nextY = clamp(curY + Math.sin(angle) * radius * 0.85, 92, vh - 175);
    roamTargetRef.current = { x: nextX, y: nextY };
  }, [telemetryRef]);

  const triggerAiReaction = useCallback(
    async (
      kind: InteractionEventKind,
      summary: string,
      options: { userMessage?: string; forceImmediate?: boolean } = {},
    ) => {
      if (isSleepingRef.current && !options.forceImmediate) return;
      if (!options.forceImmediate && isChatOpenRef.current) return;

      const now = performance.now();
      if (
        !options.forceImmediate &&
        now - lastAutoSpeakAtRef.current < AUTO_COOLDOWN_MS
      ) {
        return;
      }

      lastAutoSpeakAtRef.current = now;
      lastActivityAtRef.current = now;
      reactionCountRef.current += 1;

      const seq = ++requestSeqRef.current;
      const focused = pinnedBodyIdRef.current ?? activeBodyIdRef.current;
      const shouldNudgeEarth =
        focused === 'earth' ||
        focused === 'moon' ||
        kind === 'idle_wander' ||
        reactionCountRef.current % 5 === 0;

      setMood('thinking');
      setIsStreaming(true);
      showBubbleWithAutoRest(13500);

      const res = await generateRobotReaction({
        eventKind: kind,
        eventSummary: summary,
        userMessage: options.userMessage,
        shouldNudgeEarth,
        telemetry: buildSnapshot(),
        onStreamUpdate: (partialText, streamMood) => {
          if (seq !== requestSeqRef.current || isSleepingRef.current) return;
          setMood(streamMood);
          setSpeechText(partialText);
        },
      });

      if (seq !== requestSeqRef.current || isSleepingRef.current) return;

      setIsStreaming(false);
      setIsLiveAi(res.isLiveAi);
      setSpeechText(res.text);
      setMood(res.mood);
      showBubbleWithAutoRest(13000);
    },
    [buildSnapshot, showBubbleWithAutoRest],
  );

  // Pre-warm Firebase App Check immediately on mount & trigger fresh arrival greeting right after warp exit
  useEffect(() => {
    warmupRobotBrain();
    showBubbleWithAutoRest(12000);
    const timer = window.setTimeout(() => {
      if (!isSleepingRef.current && reactionCountRef.current === 0) {
        void triggerAiReaction(
          'arrival',
          '우주선 엔진 고장으로 낯선 태양계에 방금 비상 워프 이탈해 처음 도착함',
          { forceImmediate: true },
        );
      }
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Calm, infrequent zero-G drift & gentle idle chatter (with subtle Earth signal nudge)
  useEffect(() => {
    const roamInterval = window.setInterval(() => {
      if (
        isSleepingRef.current ||
        isChatOpenRef.current ||
        dragStateRef.current.active ||
        performance.now() < manualHoldUntilRef.current
      ) {
        return;
      }
      if (!pinnedBodyIdRef.current) {
        const idleMs = performance.now() - lastActivityAtRef.current;
        pickNewRoamWaypoint(idleMs > IDLE_CHATTER_MS * 0.8);
      }
    }, 22000);

    const idleChatterInterval = window.setInterval(() => {
      if (isSleepingRef.current || isChatOpenRef.current) return;
      const now = performance.now();
      if (
        now - lastActivityAtRef.current >= IDLE_CHATTER_MS &&
        now - lastAutoSpeakAtRef.current >= AUTO_COOLDOWN_MS
      ) {
        pickNewRoamWaypoint(true);
        void triggerAiReaction(
          'idle_wander',
          '조종사님이 조용히 우주 풍경을 감상하는 동안 삐뽀가 주변을 천천히 유영하다가 세 번째 푸른 별 쪽이 묘하게 신경 쓰임',
        );
      }
    }, 5500);

    return () => {
      window.clearInterval(roamInterval);
      window.clearInterval(idleChatterInterval);
    };
  }, [pickNewRoamWaypoint, triggerAiReaction]);

  // React to incoming real-time user interaction signals swiftly without zipping across screen
  useEffect(() => {
    if (!latestEvent || isSleeping || isChatOpenRef.current) return;

    lastActivityAtRef.current = performance.now();

    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
    }

    const settleDelay =
      latestEvent.kind === 'pin_card' || latestEvent.kind === 'camera_recenter'
        ? 0
        : 160;

    pendingTimerRef.current = window.setTimeout(() => {
      pendingTimerRef.current = null;
      void triggerAiReaction(latestEvent.kind, latestEvent.summary);
    }, settleDelay);

    return () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
      }
    };
  }, [latestEvent, isSleeping, triggerAiReaction]);

  // 60fps curved Bezier flight with soft ease-in, long zero-G inertia coasting, and slow Lissajous breath
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const startCurvedFlight = (
      goalX: number,
      goalY: number,
      now: number,
      vw: number,
      vh: number,
    ) => {
      const sx = posRef.current.x;
      const sy = posRef.current.y;
      const dx = goalX - sx;
      const dy = goalY - sy;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) {
        flightArcRef.current.active = false;
        flightArcRef.current.endX = goalX;
        flightArcRef.current.endY = goalY;
        return;
      }

      const duration = clamp(1.55 + Math.sqrt(dist) * 0.115, 1.65, 3.35);

      // Perpendicular unit normal to create a graceful curved arc instead of a straight rail
      let nx = -dy / dist;
      let ny = dx / dist;
      // Bias normal subtly upward for buoyant zero-G feel, alternating gently
      arcSignRef.current *= -1;
      if (ny > 0.25) {
        nx = -nx;
        ny = -ny;
      } else if (Math.abs(ny) <= 0.25) {
        nx *= arcSignRef.current;
        ny *= arcSignRef.current;
      }

      const bow = clamp(dist * 0.25, 18, 72);
      // Blend current live velocity into control point so mid-flight retargets curve seamlessly (C1 continuous)
      const rawCtrlX =
        sx + dx * 0.4 + nx * bow + velRef.current.x * (duration * 0.16);
      const rawCtrlY =
        sy + dy * 0.4 + ny * bow + velRef.current.y * (duration * 0.16);

      flightArcRef.current = {
        active: true,
        startTime: now,
        duration,
        startX: sx,
        startY: sy,
        ctrlX: clamp(rawCtrlX, 16, vw - ROBOT_WIDTH - 16),
        ctrlY: clamp(rawCtrlY, 58, vh - ROBOT_HEIGHT - 58),
        endX: goalX,
        endY: goalY,
      };
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const rootEl = rootRef.current;
      const bodyEl = bodyMotionRef.current;

      if (rootEl && bodyEl) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        if (!posRef.current.initialized) {
          const initX = clamp(vw * 0.07, 28, 130);
          const initY = clamp(vh * 0.23, 96, 210);
          posRef.current.x = initX;
          posRef.current.y = initY;
          roamTargetRef.current = { x: initX, y: initY };
          flightArcRef.current.endX = initX;
          flightArcRef.current.endY = initY;
          posRef.current.initialized = true;
        }

        let preferredSide: 'left' | 'right' | null = null;

        if (!dragStateRef.current.active) {
          let goalX = roamTargetRef.current.x;
          let goalY = roamTargetRef.current.y;

          const holdInPlace =
            isSleepingRef.current ||
            isChatOpenRef.current ||
            now < manualHoldUntilRef.current;

          if (!holdInPlace) {
            if (pinnedBodyIdRef.current !== null) {
              // Glide gracefully along a curved arc beside the centered 340x453 card
              const cardLeft = (vw - 340) * 0.5;
              const leftFlankX = cardLeft - ROBOT_WIDTH - 22;
              if (leftFlankX >= 296) {
                goalX = leftFlankX;
                goalY = clamp(vh * 0.5 - 100, 80, vh - ROBOT_HEIGHT - 84);
                preferredSide = 'left';
              } else {
                goalX = 22;
                goalY = 82;
                preferredSide = 'right';
              }
            } else {
              // Stay peacefully in the calm observatory zone; only step aside gently if a hover card overlaps us
              goalX = clamp(roamTargetRef.current.x, 24, vw - ROBOT_WIDTH - 24);
              goalY = clamp(roamTargetRef.current.y, 82, vh - ROBOT_HEIGHT - 74);

              if (
                activeBodyIdRef.current !== null &&
                hoverAnchorRef.current.visible
              ) {
                const anchor = hoverAnchorRef.current;
                const cardOffset =
                  Math.min(Math.max(anchor.screenRadius, 14), 108) + 16;
                const cardPlacedRight =
                  anchor.screenX + cardOffset + 240 + 16 <= vw;
                const cardX = clamp(
                  cardPlacedRight
                    ? anchor.screenX + cardOffset
                    : anchor.screenX - cardOffset - 240,
                  16,
                  Math.max(16, vw - 256),
                );
                const cardY = clamp(
                  anchor.screenY - 320 * 0.48,
                  16,
                  Math.max(16, vh - 336),
                );

                // Check if our robot + right-side bubble box would collide with the 240x320 hover card
                const myRight =
                  bubbleSideRef.current === 'right' ? goalX + 358 : goalX + ROBOT_WIDTH;
                const myLeft =
                  bubbleSideRef.current === 'left' ? goalX - 284 : goalX;
                const overlapsCard =
                  myRight > cardX - 14 &&
                  myLeft < cardX + 254 &&
                  goalY + 135 > cardY - 12 &&
                  goalY < cardY + 332;

                if (overlapsCard) {
                  if (cardY > 210) {
                    goalY = clamp(cardY - 148, 76, vh - ROBOT_HEIGHT - 74);
                  } else {
                    goalY = clamp(cardY + 340, 84, vh - ROBOT_HEIGHT - 74);
                  }
                }
              }

              // Keep clear of bottom-right ControlPanel
              if (goalX > vw - 320 && goalY > vh - 340) {
                goalX = clamp(vw - 380, 24, vw - ROBOT_WIDTH - 24);
              }
            }
          } else {
            goalX = clamp(posRef.current.x, 20, vw - ROBOT_WIDTH - 20);
            goalY = clamp(posRef.current.y, 70, vh - ROBOT_HEIGHT - 76);
            if (
              pinnedBodyIdRef.current !== null &&
              posRef.current.x >= 296 &&
              posRef.current.x < vw * 0.5
            ) {
              preferredSide = 'left';
            }
          }

          // Start or retarget curved Bezier flight only when goal shifts meaningfully
          const goalDelta = Math.hypot(
            goalX - flightArcRef.current.endX,
            goalY - flightArcRef.current.endY,
          );
          if (goalDelta > 16) {
            startCurvedFlight(goalX, goalY, now, vw, vh);
          }

          if (flightArcRef.current.active) {
            const arc = flightArcRef.current;
            const elapsed = (now - arc.startTime) / 1000;
            const tau = clamp(elapsed / arc.duration, 0, 1);

            // Asymmetric C2 zero-G curve: s(tau) = 1 - (1 - tau)^3 * (1 + 3*tau)
            // Soft thruster ease-in over first 1/3, followed by long 2/3 weightless inertia coasting!
            const oneMinus = 1 - tau;
            const s = 1 - oneMinus * oneMinus * oneMinus * (1 + 3 * tau);
            const dsDtau = 12 * tau * oneMinus * oneMinus;

            const invS = 1 - s;
            posRef.current.x =
              invS * invS * arc.startX +
              2 * invS * s * arc.ctrlX +
              s * s * arc.endX;
            posRef.current.y =
              invS * invS * arc.startY +
              2 * invS * s * arc.ctrlY +
              s * s * arc.endY;

            // Analytical Bezier derivative for silky continuous velocity & banking
            const dBxDs =
              2 * invS * (arc.ctrlX - arc.startX) +
              2 * s * (arc.endX - arc.ctrlX);
            const dByDs =
              2 * invS * (arc.ctrlY - arc.startY) +
              2 * s * (arc.endY - arc.ctrlY);
            const sRate = dsDtau / arc.duration;
            velRef.current.x = dBxDs * sRate;
            velRef.current.y = dByDs * sRate;

            if (tau >= 1) {
              arc.active = false;
              velRef.current.x = 0;
              velRef.current.y = 0;
            }
          } else {
            velRef.current.x *= Math.exp(-5 * dt);
            velRef.current.y *= Math.exp(-5 * dt);
          }
        }

        rootEl.style.transform = `translate3d(${posRef.current.x.toFixed(
          2,
        )}px, ${posRef.current.y.toFixed(2)}px, 0)`;

        // Flip speech bubble side cleanly so it never clips off-screen or overlaps cards
        let nextSide: 'right' | 'left';
        if (preferredSide === 'left' && posRef.current.x >= 290) {
          nextSide = 'left';
        } else if (preferredSide === 'right' && posRef.current.x + 362 <= vw) {
          nextSide = 'right';
        } else {
          const flipThreshold =
            bubbleSideRef.current === 'right' ? vw * 0.58 : vw * 0.46;
          nextSide = posRef.current.x > flipThreshold ? 'left' : 'right';
        }
        if (nextSide !== bubbleSideRef.current) {
          bubbleSideRef.current = nextSide;
          setBubbleSide(nextSide);
        }

        // Slow, serene zero-G figure-8 Lissajous breathing drift + subtle damped banking
        const t = now / 1000;
        const floatScale = isSleepingRef.current ? 0.45 : 1;
        const driftX =
          (Math.sin(t * 0.56) * 2.8 + Math.cos(t * 0.24) * 1.3) * floatScale;
        const driftY =
          (Math.sin(t * 0.82 + 0.7) * 3.2 + Math.sin(t * 0.35) * 1.2) *
          floatScale;

        const targetBank =
          clamp(velRef.current.x * 0.032, -6.5, 6.5) +
          Math.sin(t * 0.52) * 1.3 * floatScale;
        smoothedBankRef.current +=
          (targetBank - smoothedBankRef.current) * Math.min(1, dt * 6.5);

        bodyEl.style.transform = `translate3d(${driftX.toFixed(
          2,
        )}px, ${driftY.toFixed(2)}px, 0) rotate(${smoothedBankRef.current.toFixed(
          2,
        )}deg)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [hoverAnchorRef]);

  // Focus 1-line chat input when opened
  useEffect(() => {
    if (isChatOpen) {
      setBubbleVisible(true);
      const id = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [isChatOpen]);

  const handleRobotPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: posRef.current.x,
      originY: posRef.current.y,
      moved: false,
    };
  };

  const handleRobotPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (
      !dragStateRef.current.active ||
      e.pointerId !== dragStateRef.current.pointerId
    ) {
      return;
    }
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    if (!dragStateRef.current.moved && Math.hypot(dx, dy) > 6) {
      dragStateRef.current.moved = true;
    }
    if (dragStateRef.current.moved) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      posRef.current.x = clamp(
        dragStateRef.current.originX + dx,
        16,
        vw - ROBOT_WIDTH - 16,
      );
      posRef.current.y = clamp(
        dragStateRef.current.originY + dy,
        56,
        vh - ROBOT_HEIGHT - 48,
      );
      velRef.current.x = 0;
      velRef.current.y = 0;
    }
  };

  const handleRobotPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== dragStateRef.current.pointerId) return;
    const wasDragged = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = -1;

    if (wasDragged) {
      manualHoldUntilRef.current = performance.now() + 18000;
      roamTargetRef.current = { x: posRef.current.x, y: posRef.current.y };
      flightArcRef.current.active = false;
      flightArcRef.current.endX = posRef.current.x;
      flightArcRef.current.endY = posRef.current.y;
      return;
    }

    // Clean click/tap on robot: wake from sleep or toggle 1-line chat input!
    if (isSleeping) {
      setIsSleeping(false);
      setMood('excited');
      setSpeechText(
        '삐빅! 절전 모드 해제 완료예요, 조종사님! 아까 잡히던 푸른 행성 전파부터 다시 추적해 볼까요?',
      );
      showBubbleWithAutoRest(11000);
      return;
    }

    setIsChatOpen((prev) => !prev);
    showBubbleWithAutoRest(15000);
  };

  const handleToggleSleep = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSleeping) {
      setIsSleeping(false);
      setMood('playful');
      setSpeechText('다시 안테나 쫑긋 세웠어요! 궁금한 별이 있으면 언제든 불러주세요.');
      showBubbleWithAutoRest(10000);
    } else {
      requestSeqRef.current += 1;
      setIsStreaming(false);
      setIsSleeping(true);
      setIsChatOpen(false);
      setBubbleVisible(false);
      setMood('sleeping');
    }
  };

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || isSendingChat) return;

    setChatInput('');
    setIsSendingChat(true);
    try {
      await triggerAiReaction(
        'user_chat',
        `조종사님이 직접 말을 건넴: "${trimmed}"`,
        {
          userMessage: trimmed,
          forceImmediate: true,
        },
      );
    } finally {
      setIsSendingChat(false);
    }
  };

  const activeBodyName =
    (pinnedBodyId ?? activeBodyId)
      ? CELESTIAL_BODIES[(pinnedBodyId ?? activeBodyId)!].nameKo
      : null;

  return (
    <div
      ref={rootRef}
      data-testid="space-robot-companion"
      data-mood={isSleeping ? 'sleeping' : mood}
      data-sleeping={isSleeping ? 'true' : 'false'}
      data-chat-open={isChatOpen ? 'true' : 'false'}
      data-streaming={isStreaming ? 'true' : 'false'}
      data-live-ai={isLiveAi === null ? 'pending' : isLiveAi ? 'true' : 'false'}
      className={`fixed top-0 left-0 select-none will-change-transform transition-opacity duration-200 ${
        pinnedBodyId !== null || isChatOpen ? 'z-[42]' : 'z-[32]'
      } ${
        uiHidden ? 'pointer-events-none opacity-0' : 'pointer-events-none opacity-100'
      }`}
      style={{ width: `${ROBOT_WIDTH}px`, height: `${ROBOT_HEIGHT}px` }}
      aria-hidden={uiHidden}
    >
      {/* Cute Bouncy Retro Space Probe Button (Click to Chat / Drag to Reposition) */}
      <div ref={bodyMotionRef} className="relative will-change-transform">
        <button
          type="button"
          data-testid="space-robot-avatar-btn"
          onPointerDown={handleRobotPointerDown}
          onPointerMove={handleRobotPointerMove}
          onPointerUp={handleRobotPointerUp}
          aria-label={
            isSleeping
              ? '절전 중인 우주로봇 삐뽀 깨우기'
              : '우주로봇 삐뽀와 대화하기 (드래그하여 이동 가능)'
          }
          title={
            isSleeping
              ? '클릭하여 삐뽀 깨우기'
              : '클릭하여 대화창 열기 · 드래그하여 위치 이동'
          }
          className="pointer-events-auto group relative flex items-center justify-center rounded-full p-0.5 transition-transform duration-150 ease-out active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-grab active:cursor-grabbing"
        >
          <RetroSpaceBotSvg
            mood={isSleeping ? 'sleeping' : mood}
            accentColor={themeCfg.accentHex}
            isBlinking={isBlinking}
          />

          {/* Sleeping Zzz pill when quiet mode is active */}
          {isSleeping && (
            <span className="pointer-events-none absolute -top-2 -right-3 rounded-full border border-white/15 bg-[#0a0f1d]/90 px-2 py-0.5 font-mono-num text-[10px] text-slate-400 shadow-lg">
              Zzz
            </span>
          )}
        </button>

        {/* Quick Sleep/Wake Mini Pill under/beside Robot when Bubble is Hidden */}
        {!bubbleVisible && !isSleeping && (
          <button
            type="button"
            onClick={() => showBubbleWithAutoRest(11000)}
            aria-label="삐뽀 말풍선 다시 보기"
            className="pointer-events-auto absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-[#0b1020]/90 text-slate-200 shadow-md transition-transform duration-150 ease-out hover:scale-105 active:scale-95 cursor-pointer"
          >
            <MessageSquare className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Origin-Aware Speech Bubble + 1-Line Reply Input */}
      {!isSleeping && (
        <div
          data-testid="space-robot-bubble"
          style={{
            transformOrigin:
              bubbleSide === 'right' ? 'left 28px' : 'right 28px',
            opacity: bubbleVisible ? 1 : 0,
            transform: bubbleVisible ? 'scale(1)' : 'scale(0.95)',
            transition:
              'opacity 170ms cubic-bezier(0.23, 1, 0.32, 1), transform 190ms cubic-bezier(0.23, 1, 0.32, 1)',
            pointerEvents: bubbleVisible ? 'auto' : 'none',
          }}
          className={`absolute top-1 w-[262px] sm:w-[278px] ${
            bubbleSide === 'right' ? 'left-[80px]' : 'right-[80px]'
          }`}
        >
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.14] bg-[#0a0f1d]/[0.88] p-3 shadow-[0_18px_44px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-xl">
            {/* Bubble Top Status Row + Controls */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    mood === 'thinking' ? 'animate-ping' : ''
                  }`}
                  style={{
                    backgroundColor:
                      mood === 'scanning' ? '#34d399' : themeCfg.accentHex,
                  }}
                />
                <span className="text-[11px] font-semibold tracking-wide text-slate-200">
                  삐뽀
                </span>
                <span className="font-mono-num text-[10px] text-slate-400">
                  PIPO-03
                </span>
                {activeBodyName && (
                  <span className="truncate rounded-full bg-white/[0.07] px-1.5 py-0.2 text-[10px] text-slate-300">
                    {activeBodyName} 스캔
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!isChatOpen && (
                  <button
                    type="button"
                    data-testid="space-robot-open-chat-btn"
                    onClick={() => setIsChatOpen(true)}
                    title="삐뽀에게 답장하기"
                    aria-label="삐뽀에게 답장하기"
                    className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[10.5px] text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:scale-95 cursor-pointer"
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    <span>대화</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="space-robot-sleep-btn"
                  onClick={handleToggleSleep}
                  title="절전 모드 (조용히 시키기)"
                  aria-label="삐뽀 절전 모드 전환"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 active:scale-95 cursor-pointer"
                >
                  {isSleeping ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                {isChatOpen && (
                  <button
                    type="button"
                    onClick={() => setIsChatOpen(false)}
                    title="대화창 닫기"
                    aria-label="대화창 닫기"
                    className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100 active:scale-95 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* Live AI Chatter Copy */}
            <p
              data-testid="space-robot-speech-text"
              className={`mt-1.5 text-[12.5px] leading-[1.54] text-slate-100/95 transition-opacity duration-150 ${
                mood === 'thinking' ? 'opacity-70' : 'opacity-100'
              }`}
            >
              {speechText}
              {isStreaming && mood !== 'thinking' && (
                <span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-3 w-1.5 animate-pulse rounded-[1px] align-middle"
                  style={{ backgroundColor: themeCfg.accentHex }}
                />
              )}
            </p>

            {/* Expandable 1-Line Direct Reply Input */}
            {isChatOpen && (
              <form
                onSubmit={handleChatSubmit}
                className="mt-2.5 flex items-center gap-1.5 border-t border-white/[0.09] pt-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  data-testid="space-robot-chat-input"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={120}
                  placeholder="삐뽀에게 말 걸기…"
                  disabled={isSendingChat}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-white/12 bg-[#050811]/85 px-2.5 text-[12px] text-slate-100 placeholder:text-slate-500 focus:border-white/30 focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="space-robot-chat-send"
                  disabled={!chatInput.trim() || isSendingChat}
                  aria-label="메시지 보내기"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-100 transition-all duration-150 ease-out hover:bg-white/20 active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
