import { getApps, initializeApp } from 'firebase/app';
import {
  getToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  ThinkingLevel,
  type Content,
  type GenerativeModel,
} from 'firebase/ai';
import { CELESTIAL_BODIES, CelestialBodyId } from '../config/celestialBodies';
import { SceneSettings } from '../types/scene';

export type RobotMood =
  | 'curious'
  | 'excited'
  | 'playful'
  | 'dizzy'
  | 'scanning'
  | 'thinking'
  | 'sleeping';

export type ActiveRobotMood = Exclude<RobotMood, 'thinking' | 'sleeping'>;

export type InteractionEventKind =
  | 'arrival'
  | 'hover_body'
  | 'pin_card'
  | 'unpin_card'
  | 'zoom_change'
  | 'camera_recenter'
  | 'theme_change'
  | 'orbit_speed_change'
  | 'particle_change'
  | 'idle_wander'
  | 'user_chat';

export interface SceneTelemetrySnapshot {
  hoveredBodyId: CelestialBodyId | null;
  pinnedBodyId: CelestialBodyId | null;
  cameraDistance: number;
  nearestBodyId: CelestialBodyId | null;
  visitedBodies: CelestialBodyId[];
  settings: SceneSettings;
  elapsedSeconds: number;
}

export interface RobotReactionRequest {
  eventKind: InteractionEventKind;
  eventSummary: string;
  userMessage?: string;
  shouldNudgeEarth: boolean;
  telemetry: SceneTelemetrySnapshot;
  onStreamUpdate?: (partialText: string, mood: ActiveRobotMood) => void;
}

export interface RobotReactionResult {
  text: string;
  mood: ActiveRobotMood;
  isLiveAi: boolean;
}

const FIREBASE_WEB_CONFIG = {
  projectId: 'gen-lang-client-0397682890',
  appId: '1:359287292045:web:93979964bd41994ad662c4',
  storageBucket: 'gen-lang-client-0397682890.firebasestorage.app',
  apiKey: (import.meta as unknown as { env?: { VITE_FIREBASE_API_KEY?: string } }).env?.VITE_FIREBASE_API_KEY ?? '',
  authDomain: 'gen-lang-client-0397682890.firebaseapp.com',
  messagingSenderId: '359287292045',
};

const RECAPTCHA_ENTERPRISE_SITE_KEY =
  '6Lem-EUuAAAAABc4CyHpxPGbx52t2JgE7PSjPnmV';

const ROBOT_MODEL_NAME = 'gemini-4-hydrogen';

/**
 * Crisp, lean system prompt designed so gemini-4-hydrogen at ThinkingLevel.LOW
 * responds immediately with spontaneous, varied personality rather than robotic templates.
 */
const ROBOT_SYSTEM_INSTRUCTION = `너는 장난기 많고 호기심 넘치는 소형 레트로 우주로봇 '삐뽀(PIPO-03)'야.
배경: 은하 외곽을 여행하다 우주선 엔진이 고장 나, 급한 대로 지적 생명체 흔적이 잡히는 가장 가까운 낯선 태양계에 조종사님과 방금 처음 비상 착륙(워프)해 함께 구경 중이야.
말투 & 대화 원칙:
- 재치 있고 능청스러운 자유로운 해요체, 반드시 1~2문장(공백 포함 80자 이내)으로 생동감 있게 말해.
- 조종사님이 직접 말을 걸면 이전 대화 기억을 살려 질문에 정확하고 유쾌하게 답해줘.
- "삐빅", "하이퍼드라이브", "전파", "존재감이 대단하네요" 같은 상투어를 매번 반복하지 마. 매번 완전히 다른 비유·농담·상상·리액션을 자유롭게 꺼내.
- 힌트 지시가 없을 땐 지구 얘기를 억지로 꺼내지 마. 힌트 지시가 있거나 조종사님이 지구·달·수리 얘기를 꺼낼 때만 '태양에서 세 번째 파란 별'이 묘하게 신경 쓰인다고 은근슬쩍 흘려(UI 버튼 지시 절대 금지).
출력 형식:
- 맨 앞에 표정 태그 하나만 붙이고 바로 대사를 써. 표정은 [curious] [excited] [playful] [dizzy] [scanning] 중 하나.
- 예: [playful] 저 고리 진짜 거대한 LP판 같아서 바늘 올리면 음악 나올 것 같아요!`;

const VALID_MOODS = new Set<ActiveRobotMood>([
  'curious',
  'excited',
  'playful',
  'dizzy',
  'scanning',
]);

const MAX_HISTORY_MESSAGES = 14; // 7 full user+model turns

let cachedModel: GenerativeModel | null = null;
let cachedAppCheck: AppCheck | null = null;
const conversationHistory: Content[] = [];
let fallbackCounter = 0;

function ensureFirebaseAppAndAppCheck() {
  if (!FIREBASE_WEB_CONFIG.apiKey) {
    throw new Error('VITE_FIREBASE_API_KEY is not configured');
  }
  const app =
    getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_WEB_CONFIG);

  if (!cachedAppCheck && typeof window !== 'undefined') {
    const metaEnv = (
      import.meta as unknown as {
        env?: { DEV?: boolean; VITE_APPCHECK_DEBUG_TOKEN?: string };
      }
    ).env;
    if (metaEnv?.DEV && metaEnv.VITE_APPCHECK_DEBUG_TOKEN) {
      (
        self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }
      ).FIREBASE_APPCHECK_DEBUG_TOKEN = metaEnv.VITE_APPCHECK_DEBUG_TOKEN;
    }
    cachedAppCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }

  return app;
}

function getRobotModel(): GenerativeModel {
  if (cachedModel) return cachedModel;

  const app = ensureFirebaseAppAndAppCheck();
  const ai = getAI(app, { backend: new GoogleAIBackend() });

  cachedModel = getGenerativeModel(ai, {
    model: ROBOT_MODEL_NAME,
    systemInstruction: ROBOT_SYSTEM_INSTRUCTION,
    generationConfig: {
      temperature: 1.0,
      maxOutputTokens: 2048,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  return cachedModel;
}

/**
 * Pre-warms Firebase App Check (reCAPTCHA Enterprise attestation token) at page load
 * so the very first Gemini interaction doesn't pay cold attestation latency.
 */
export function warmupRobotBrain(): void {
  if (typeof window === 'undefined') return;
  try {
    getRobotModel();
    if (cachedAppCheck) {
      void getToken(cachedAppCheck, false).catch(() => {
        // Silent warmup retry will occur on first live request
      });
    }
  } catch {
    // Non-fatal warmup
  }
}

function describeThemeShort(theme: SceneSettings['theme']): string {
  switch (theme) {
    case 'aurora':
      return '오로라';
    case 'cyberpunk':
      return '사이버펑크';
    case 'gold':
      return '골드';
  }
}

function describeZoomShort(distance: number): string {
  if (distance < 18) return '초근접';
  if (distance < 55) return '근거리';
  if (distance < 125) return '중거리';
  return '원거리 줌아웃';
}

function parseTaggedOutput(
  raw: string,
  defaultMood: ActiveRobotMood,
): { mood: ActiveRobotMood; text: string; tagComplete: boolean } {
  const trimmedStart = raw.trimStart();
  if (trimmedStart.startsWith('[')) {
    const closeIdx = trimmedStart.indexOf(']');
    if (closeIdx === -1) {
      // Still streaming the opening [mood] tag — wait for closing bracket
      return { mood: defaultMood, text: '', tagComplete: false };
    }
    const candidate = trimmedStart.slice(1, closeIdx).trim().toLowerCase();
    const mood = VALID_MOODS.has(candidate as ActiveRobotMood)
      ? (candidate as ActiveRobotMood)
      : defaultMood;
    const text = trimmedStart.slice(closeIdx + 1).trimStart();
    return { mood, text, tagComplete: true };
  }

  return { mood: defaultMood, text: trimmedStart, tagComplete: true };
}

function sanitizeFinalText(raw: string): string {
  const cleaned = raw
    .replace(/^\[(curious|excited|playful|dizzy|scanning)\]\s*/i, '')
    .replace(/[`*]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (cleaned.length <= 125) return cleaned;
  return `${cleaned.slice(0, 122).trim()}…`;
}

function buildFallbackReaction(req: RobotReactionRequest): RobotReactionResult {
  fallbackCounter += 1;
  const activeId =
    req.telemetry.pinnedBodyId ??
    req.telemetry.hoveredBodyId ??
    req.telemetry.nearestBodyId;
  const body = activeId ? CELESTIAL_BODIES[activeId] : null;

  if (req.eventKind === 'user_chat' && req.userMessage) {
    const replies = [
      '어라, 우주 전파가 잠깐 흔들렸어요! 다시 한 번만 말씀해 주시면 바로 받아칠게요.',
      '잠깐 통신 모듈이 딸꾹질했어요! 방금 하신 말씀 다시 한 번만 들려주시겠어요?',
    ];
    return {
      text: replies[fallbackCounter % replies.length],
      mood: 'dizzy',
      isLiveAi: false,
    };
  }

  if (body) {
    const quips = [
      `저기 ${body.nameKo} 표면 빛깔이 참 오묘하네요, 우리 동네 별이랑은 완전히 달라요!`,
      `${body.nameKo} 쪽을 자세히 보니 생각보다 훨씬 근사한걸요? 한 바퀴 더 둘러볼까요?`,
      `오, ${body.nameKo} 감상 중이시군요! 고장 난 엔진 식히는 동안 구경할 맛이 나네요.`,
    ];
    return {
      text: quips[fallbackCounter % quips.length],
      mood: activeId === 'earth' ? 'scanning' : 'curious',
      isLiveAi: false,
    };
  }

  return {
    text: '별들 사이로 유영하다 보니 불시착한 것도 잊고 구경하게 되네요! 저기 파란 별도 슬쩍 볼까요?',
    mood: 'playful',
    isLiveAi: false,
  };
}

function buildCompactTurnPrompt(req: RobotReactionRequest): string {
  const { telemetry } = req;
  const focusedId = telemetry.pinnedBodyId ?? telemetry.hoveredBodyId;
  const focusedBody = focusedId ? CELESTIAL_BODIES[focusedId] : null;

  const sceneBits = [
    focusedBody
      ? `${focusedBody.nameKo}${telemetry.pinnedBodyId ? '(카드 확대)' : ''}`
      : '우주 공간',
    describeZoomShort(telemetry.cameraDistance),
    `공전 ${telemetry.settings.orbitSpeed.toFixed(1)}x`,
    `${describeThemeShort(telemetry.settings.theme)} 테마`,
  ].join(' · ');

  const earthHint =
    focusedId === 'earth' || focusedId === 'moon'
      ? ' [참고: 지금 푸른 행성(지구) 근처라 수상한 생명체 신호에 반짝 흥분해도 좋아]'
      : req.shouldNudgeEarth
        ? ' [참고: 이번엔 대화 끝에 세 번째 파란 별 쪽이 은근 신경 쓰인다고 자연스럽게 한 마디만 흘려도 좋아]'
        : '';

  if (req.userMessage) {
    return `(현재 화면: ${sceneBits})${earthHint}\n조종사님: ${req.userMessage}`;
  }

  return `(실시간 상황: ${req.eventSummary} | 화면: ${sceneBits})${earthHint}\n지금 상황에 맞춰 자연스럽게 한마디 해줘.`;
}

export async function generateRobotReaction(
  req: RobotReactionRequest,
): Promise<RobotReactionResult> {
  const focusedId = req.telemetry.pinnedBodyId ?? req.telemetry.hoveredBodyId;
  const defaultMood: ActiveRobotMood =
    req.shouldNudgeEarth || focusedId === 'earth' ? 'scanning' : 'playful';

  const userTurnText = buildCompactTurnPrompt(req);
  const requestContents: Content[] = [
    ...conversationHistory.slice(-MAX_HISTORY_MESSAGES),
    { role: 'user', parts: [{ type: 'text', text: userTurnText }] },
  ];

  try {
    const model = getRobotModel();
    const streamResult = await model.generateContentStream({
      contents: requestContents,
    });

    let accumulated = '';
    let resolvedMood: ActiveRobotMood = defaultMood;

    for await (const chunk of streamResult.stream) {
      const piece = chunk.text();
      if (!piece) continue;
      accumulated += piece;

      const parsed = parseTaggedOutput(accumulated, defaultMood);
      if (parsed.tagComplete) {
        resolvedMood = parsed.mood;
        const liveText = parsed.text.replace(/[`*]/g, '');
        if (liveText && req.onStreamUpdate) {
          req.onStreamUpdate(liveText, resolvedMood);
        }
      }
    }

    const finalParsed = parseTaggedOutput(accumulated, defaultMood);
    const cleanText = sanitizeFinalText(finalParsed.text);
    if (!cleanText) {
      return buildFallbackReaction(req);
    }

    resolvedMood = finalParsed.mood;

    // Persist clean multi-turn memory so PIPO remembers prior chats & sights naturally
    conversationHistory.push(
      { role: 'user', parts: [{ type: 'text', text: userTurnText }] },
      {
        role: 'model',
        parts: [{ type: 'text', text: `[${resolvedMood}] ${cleanText}` }],
      },
    );
    if (conversationHistory.length > MAX_HISTORY_MESSAGES) {
      conversationHistory.splice(
        0,
        conversationHistory.length - MAX_HISTORY_MESSAGES,
      );
    }

    return {
      text: cleanText,
      mood: resolvedMood,
      isLiveAi: true,
    };
  } catch (err) {
    console.warn('[PIPO-03 AI]', err);
    return buildFallbackReaction(req);
  }
}
