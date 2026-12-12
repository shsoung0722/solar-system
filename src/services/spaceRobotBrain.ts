import { getApps, initializeApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
} from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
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
}

export interface RobotReactionResult {
  text: string;
  mood: Exclude<RobotMood, 'thinking' | 'sleeping'>;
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

const ROBOT_SYSTEM_INSTRUCTION = `당신은 소형 레트로 우주 탐사 로봇 동반자 '삐뽀(PIPO-03)'입니다.

[배경 스토리]
- 당신과 사용자(조종사님)는 은하 외곽을 여행하다가 우주선 하이퍼드라이브 코어가 고장 나, 급한 대로 '지적 생명체 전파 신호'가 미세하게 잡히는 가장 가까운 낯선 항성계(태양계)로 방금 비상 워프해 처음 도착했습니다.
- 당신에게도 이 태양계는 오늘 처음 보는 신기한 동네입니다.

[말투와 성격]
- 장난기 많고 호기심 넘치며 능청스러운 존댓말(해요체)을 씁니다.
- 말풍선에 들어가므로 반드시 1~2문장 이내(공백 포함 85자 이내)로 짧고 생동감 있게 말하세요. 이모지는 쓰지 않거나 최대 1개만 씁니다.
- 정해진 안내문처럼 말하지 말고, 지금 사용자의 실시간 행동(어떤 천체를 보고 있는지, 카드를 확대했는지, 줌인/줌아웃, 공전 속도·파티클·테마 조작, 가만히 구경 중인지, 직접 건넨 대화인지)을 바로 옆에서 같이 구경하는 친구처럼 재치 있게 받아치세요.
- 최근에 했던 대사(recentRobotLines)와 비슷한 표현이나 문장 구조를 절대 반복하지 마세요.

[은근한 지구 유도 규칙]
- shouldNudgeEarth가 false일 때: 지구 이야기를 억지로 꺼내지 말고, 지금 보고 있는 행성이나 사용자의 조작에만 순수하고 유쾌하게 반응하세요.
- shouldNudgeEarth가 true일 때: 현재 상황에 먼저 반응한 뒤, 고장 난 우주선을 고치거나 도움을 받으려면 '세 번째 파란 행성(지구)' 쪽에서 잡히는 수상한 전파/불빛/생명체 신호가 신경 쓰인다는 뉘앙스를 은근슬쩍 자연스럽게 흘리세요. ("지구로 이동 버튼을 누르세요" 같은 직접적인 UI 지시는 절대 금지! 아직 지구 착륙 방법은 비밀입니다.)
- 사용자가 지구(earth)나 달(moon)을 직접 보고 있을 때: 안테나에 강한 지적 생명체 전파와 바닷물·도시 불빛 신호가 잡힌다며 흥분하고, 이 푸른 별 주변을 더 자세히 살펴보자고 호기심을 부추기세요.`;

const VALID_MOODS = new Set<Exclude<RobotMood, 'thinking' | 'sleeping'>>([
  'curious',
  'excited',
  'playful',
  'dizzy',
  'scanning',
]);

let cachedModel: GenerativeModel | null = null;
let appCheckInitialized = false;
const recentHistory: Array<{ trigger: string; reply: string }> = [];

function getRobotModel(): GenerativeModel {
  if (cachedModel) return cachedModel;

  const app =
    getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_WEB_CONFIG);

  if (!appCheckInitialized && typeof window !== 'undefined') {
    appCheckInitialized = true;
    const metaEnv = (import.meta as unknown as {
      env?: { DEV?: boolean; VITE_APPCHECK_DEBUG_TOKEN?: string };
    }).env;
    if (metaEnv?.DEV && metaEnv.VITE_APPCHECK_DEBUG_TOKEN) {
      (
        self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }
      ).FIREBASE_APPCHECK_DEBUG_TOKEN = metaEnv.VITE_APPCHECK_DEBUG_TOKEN;
    }
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const ai = getAI(app, { backend: new GoogleAIBackend() });

  cachedModel = getGenerativeModel(ai, {
    model: 'gemini-4-hydrogen',
    systemInstruction: ROBOT_SYSTEM_INSTRUCTION,
    generationConfig: {
      temperature: 0.92,
      maxOutputTokens: 1536,
      responseMimeType: 'application/json',
      responseSchema: Schema.object({
        properties: {
          text: Schema.string({
            description:
              '1~2문장 이내(85자 내외)의 재치 있는 한국어 해요체 대사',
          }),
          mood: Schema.enumString({
            enum: ['curious', 'excited', 'playful', 'dizzy', 'scanning'],
            description:
              '대사 감정에 어울리는 레트로 로봇 표정 (curious: 호기심, excited: 신남/감탄, playful: 장난/능청, dizzy: 과속/뜨거움/어지러움, scanning: 전파/지구 신호 감지)',
          }),
        },
        required: ['text', 'mood'],
      }),
    },
  });

  return cachedModel;
}

function describeZoomZone(distance: number): string {
  if (distance < 18) return '초근접 클로즈업 줌인 상태';
  if (distance < 55) return '내행성계가 잘 보이는 근거리 시점';
  if (distance < 125) return '중거리 표준 관측 시점';
  return '외행성(천왕성·해왕성)까지 한눈에 들어오는 광활한 원거리 줌아웃 시점';
}

function describeTheme(theme: SceneSettings['theme']): string {
  switch (theme) {
    case 'aurora':
      return '오로라(청록·에메랄드 빛)';
    case 'cyberpunk':
      return '사이버펑크(네온 마젠타·시안 빛)';
    case 'gold':
      return '골드(황금·호박색 빛)';
  }
}

function sanitizeReplyText(raw: string): string {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (cleaned.length <= 125) return cleaned;
  return `${cleaned.slice(0, 122).trim()}…`;
}

function buildFallbackReaction(req: RobotReactionRequest): RobotReactionResult {
  const activeId =
    req.telemetry.pinnedBodyId ??
    req.telemetry.hoveredBodyId ??
    req.telemetry.nearestBodyId;
  const body = activeId ? CELESTIAL_BODIES[activeId] : null;

  if (req.eventKind === 'arrival') {
    return {
      text: '휴, 하이퍼드라이브가 퍼져서 급히 워프했는데 별들이 꽤 예쁜 동네네요! 어디선가 묘한 생명체 전파도 삐빅거려요.',
      mood: 'scanning',
      isLiveAi: false,
    };
  }

  if (req.eventKind === 'user_chat' && req.userMessage) {
    if (req.userMessage.includes('지구') || req.userMessage.includes('파란')) {
      return {
        text: '맞아요, 태양에서 세 번째 파란 행성! 제 안테나에 거기서만 유독 시끌벅적한 전파가 잡히고 있어요.',
        mood: 'scanning',
        isLiveAi: false,
      };
    }
    return {
      text: '제 회로가 방금 워프 충격으로 살짝 간지럽지만 조종사님 말씀은 똑똑히 들었어요! 저기 행성들 좀 더 둘러볼까요?',
      mood: 'playful',
      isLiveAi: false,
    };
  }

  if (activeId === 'earth') {
    return {
      text: '삐빅! 바로 이 푸른 행성이에요, 바다랑 야간 불빛 전파가 엄청 선명한데 조금만 더 유심히 살펴볼까요?',
      mood: 'scanning',
      isLiveAi: false,
    };
  }

  if (req.eventKind === 'orbit_speed_change') {
    const fast = req.telemetry.settings.orbitSpeed > 1.3;
    return {
      text: fast
        ? '으아아 행성들이 회전목마처럼 돌아요! 제 자이로 센서 어지러우니까 세 번째 파란 별 놓치지 않게 잡아주세요!'
        : '시간 흐름을 차분하게 늦추셨네요. 고장 난 코어 식히면서 관측하기 딱 좋은 속도예요.',
      mood: fast ? 'dizzy' : 'playful',
      isLiveAi: false,
    };
  }

  if (body) {
    const earthTail = req.shouldNudgeEarth
      ? ' 그나저나 수리 부품 구하려면 아까 전파가 잡힌 세 번째 파란 행성 쪽도 슬쩍 가봐야 할 텐데요.'
      : '';
    return {
      text: `${body.nameKo}(${body.nameEn}), ${body.category}답게 존재감이 대단하네요!${earthTail}`,
      mood: req.shouldNudgeEarth ? 'scanning' : 'curious',
      isLiveAi: false,
    };
  }

  return {
    text: req.shouldNudgeEarth
      ? '이 항성계 꽤 넓네요! 그런데 제 안테나가 자꾸 태양 근처 세 번째 파란 별 쪽을 가리키며 간지럽대요.'
      : '우주선 냉각 팬 돌리는 김에 저기 빛나는 행성들에 커서를 올려 스캔해 볼까요?',
    mood: req.shouldNudgeEarth ? 'scanning' : 'curious',
    isLiveAi: false,
  };
}

export async function generateRobotReaction(
  req: RobotReactionRequest,
): Promise<RobotReactionResult> {
  const { telemetry } = req;
  const focusedId = telemetry.pinnedBodyId ?? telemetry.hoveredBodyId;
  const focusedBody = focusedId ? CELESTIAL_BODIES[focusedId] : null;
  const visitedNames = telemetry.visitedBodies
    .map((id) => CELESTIAL_BODIES[id].nameKo)
    .join(', ');

  const contextPayload = {
    eventKind: req.eventKind,
    eventSummary: req.eventSummary,
    userChatMessage: req.userMessage ?? null,
    shouldNudgeEarth: req.shouldNudgeEarth,
    currentScene: {
      focusedBody: focusedBody
        ? `${focusedBody.nameKo}(${focusedBody.nameEn}) - ${focusedBody.category}, 특징: ${focusedBody.tags.join(', ')}`
        : '특정 천체 미선택(우주 공간 관측 중)',
      cardPinnedCenter: telemetry.pinnedBodyId !== null,
      zoomState: `${describeZoomZone(telemetry.cameraDistance)} (거리 ${Math.round(telemetry.cameraDistance)})`,
      orbitSpeedMultiplier: `${telemetry.settings.orbitSpeed.toFixed(2)}x`,
      particleCount: telemetry.settings.particleCount,
      visualTheme: describeTheme(telemetry.settings.theme),
      visitedBodiesSoFar: visitedNames || '아직 없음',
      secondsSinceArrival: Math.round(telemetry.elapsedSeconds),
    },
    recentRobotLinesToAvoidRepeating: recentHistory
      .slice(-5)
      .map((item) => item.reply),
  };

  const prompt = req.userMessage
    ? `[사용자 직접 대화] 조종사님이 삐뽀에게 말했습니다: "${req.userMessage}"\n현재 태양계 상태 JSON:\n${JSON.stringify(contextPayload)}\n조종사님의 말에 재치 있게 답하면서 현재 상황과 자연스럽게 연결해 주세요.`
    : `[실시간 인터랙션 감지]\n${JSON.stringify(contextPayload)}\n방금 일어난 행동(eventSummary)에 즉각 반응하는 삐뽀의 짧은 말풍선 대사와 표정(mood)을 생성하세요.`;

  try {
    const model = getRobotModel();
    const response = await model.generateContent(prompt);
    const rawText = response.response.text();
    const parsed = JSON.parse(rawText) as {
      text?: string;
      mood?: string;
    };

    const cleanText = parsed.text ? sanitizeReplyText(parsed.text) : '';
    if (!cleanText) {
      return buildFallbackReaction(req);
    }

    const mood = VALID_MOODS.has(parsed.mood as Exclude<RobotMood, 'thinking' | 'sleeping'>)
      ? (parsed.mood as Exclude<RobotMood, 'thinking' | 'sleeping'>)
      : req.shouldNudgeEarth || focusedId === 'earth'
        ? 'scanning'
        : 'playful';

    recentHistory.push({
      trigger: req.userMessage || req.eventSummary,
      reply: cleanText,
    });
    if (recentHistory.length > 8) {
      recentHistory.shift();
    }

    return {
      text: cleanText,
      mood,
      isLiveAi: true,
    };
  } catch {
    return buildFallbackReaction(req);
  }
}
