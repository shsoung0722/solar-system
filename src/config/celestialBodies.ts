import type * as THREE from 'three';

const BASE_URL =
  (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ??
  '/';

const earthCardImg = `${BASE_URL}images/cards/earth.webp`;
const jupiterCardImg = `${BASE_URL}images/cards/jupiter.webp`;
const marsCardImg = `${BASE_URL}images/cards/mars.webp`;
const mercuryCardImg = `${BASE_URL}images/cards/mercury.webp`;
const moonCardImg = `${BASE_URL}images/cards/moon.webp`;
const neptuneCardImg = `${BASE_URL}images/cards/neptune.webp`;
const saturnCardImg = `${BASE_URL}images/cards/saturn.webp`;
const sunCardImg = `${BASE_URL}images/cards/sun.webp`;
const uranusCardImg = `${BASE_URL}images/cards/uranus.webp`;
const venusCardImg = `${BASE_URL}images/cards/venus.webp`;

export type CelestialBodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export interface CelestialStat {
  label: string;
  value: string;
}

export interface CelestialBodyInfo {
  id: CelestialBodyId;
  edition: string;
  nameKo: string;
  nameEn: string;
  category: string;
  imageSrc: string;
  accentColor: string;
  glowRgb: string;
  rimPrimary: string;
  rimSecondary: string;
  sheenCore: string;
  sheenMid: string;
  haloColor: string;
  description: string;
  tags: string[];
  stats: [CelestialStat, CelestialStat, CelestialStat];
}

export interface HoverAnchorState {
  screenX: number;
  screenY: number;
  screenRadius: number;
  visible: boolean;
}

export interface RegisteredCelestialBody {
  id: CelestialBodyId;
  object: THREE.Object3D;
  radius: number;
}

export interface FocusTargetState {
  bodyId: CelestialBodyId | null;
  requestNonce: number;
  worldPos: THREE.Vector3;
  radius: number;
  hasPosition: boolean;
}

export type RegisterBodyFn = (
  id: CelestialBodyId,
  object: THREE.Object3D | null,
  radius: number,
) => void;

/**
 * Ideal close-up framing distances for right-double-click orbital focus zoom.
 * Accounts for planetary radii and full ring extents (Saturn Cassini rings, Uranus vertical rings).
 */
export const CELESTIAL_FOCUS_DISTANCES: Record<CelestialBodyId, number> = {
  sun: 10.5,
  mercury: 2.15,
  venus: 3.1,
  earth: 4.5,
  moon: 1.75,
  mars: 3.0,
  jupiter: 8.6,
  saturn: 11.8,
  uranus: 7.0,
  neptune: 5.5,
};

export const CELESTIAL_BODIES: Record<CelestialBodyId, CelestialBodyInfo> = {
  sun: {
    id: 'sun',
    edition: 'SOL · 00',
    nameKo: '태양',
    nameEn: 'Sun',
    category: 'G형 주계열성',
    imageSrc: sunCardImg,
    accentColor: '#fbbf24',
    glowRgb: '251, 191, 36',
    rimPrimary: 'rgba(255, 206, 118, 0.92)',
    rimSecondary: 'rgba(255, 116, 48, 0.42)',
    sheenCore: 'rgba(255, 246, 224, 0.24)',
    sheenMid: 'rgba(251, 168, 52, 0.09)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(255, 164, 54, 0.34), rgba(234, 88, 12, 0.16) 54%, transparent 74%)',
    description:
      '태양계 전체 질량의 99.86%를 차지하는 중심 항성으로, 핵융합 에너지를 통해 모든 행성의 궤도와 빛을 지배합니다.',
    tags: ['플라즈마 코로나', '자기 홍염'],
    stats: [
      { label: '표면 온도', value: '5,778 K' },
      { label: '반지름', value: '696,340 km' },
      { label: '자전 주기', value: '25.4일' },
    ],
  },
  mercury: {
    id: 'mercury',
    edition: 'SOL · 01',
    nameKo: '수성',
    nameEn: 'Mercury',
    category: '암석 행성',
    imageSrc: mercuryCardImg,
    accentColor: '#cbd5e1',
    glowRgb: '203, 213, 225',
    rimPrimary: 'rgba(226, 232, 240, 0.86)',
    rimSecondary: 'rgba(148, 163, 184, 0.36)',
    sheenCore: 'rgba(248, 250, 252, 0.22)',
    sheenMid: 'rgba(148, 163, 184, 0.08)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(186, 200, 218, 0.26), rgba(71, 85, 105, 0.14) 54%, transparent 74%)',
    description:
      '태양에 가장 가까운 최소형 행성으로, 대기가 거의 없어 극심한 낮과 밤의 일교차와 수많은 충돌구가 남아 있습니다.',
    tags: ['최속 공전', '충돌구 지형'],
    stats: [
      { label: '공전 주기', value: '88일' },
      { label: '표면 온도', value: '-180~430°C' },
      { label: '반지름', value: '2,440 km' },
    ],
  },
  venus: {
    id: 'venus',
    edition: 'SOL · 02',
    nameKo: '금성',
    nameEn: 'Venus',
    category: '암석 행성',
    imageSrc: venusCardImg,
    accentColor: '#fbbf24',
    glowRgb: '251, 191, 36',
    rimPrimary: 'rgba(248, 214, 146, 0.90)',
    rimSecondary: 'rgba(217, 149, 66, 0.38)',
    sheenCore: 'rgba(255, 246, 226, 0.22)',
    sheenMid: 'rgba(232, 184, 114, 0.08)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(242, 194, 116, 0.30), rgba(146, 86, 28, 0.15) 54%, transparent 74%)',
    description:
      '두꺼운 이산화탄소 대기와 황산 구름층이 강력한 온실효과를 만들어 태양계에서 표면이 가장 뜨거운 행성입니다.',
    tags: ['역방향 자전', '초강력 온실효과'],
    stats: [
      { label: '공전 주기', value: '225일' },
      { label: '평균 온도', value: '464°C' },
      { label: '반지름', value: '6,052 km' },
    ],
  },
  earth: {
    id: 'earth',
    edition: 'SOL · 03',
    nameKo: '지구',
    nameEn: 'Earth',
    category: '암석 행성',
    imageSrc: earthCardImg,
    accentColor: '#38bdf8',
    glowRgb: '56, 189, 248',
    rimPrimary: 'rgba(125, 211, 252, 0.90)',
    rimSecondary: 'rgba(52, 211, 153, 0.36)',
    sheenCore: 'rgba(232, 248, 255, 0.22)',
    sheenMid: 'rgba(56, 189, 248, 0.09)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(56, 189, 248, 0.30), rgba(37, 99, 235, 0.16) 54%, transparent 74%)',
    description:
      '액체 상태의 바다와 질소·산소 대기, 보호 자기장을 품어 생명체가 번성하는 태양계의 유일한 푸른 행성입니다.',
    tags: ['액체 해양', '극지방 오로라'],
    stats: [
      { label: '공전 주기', value: '365.25일' },
      { label: '평균 온도', value: '15°C' },
      { label: '반지름', value: '6,371 km' },
    ],
  },
  moon: {
    id: 'moon',
    edition: 'SOL · 03A',
    nameKo: '달',
    nameEn: 'Moon',
    category: '지구 위성',
    imageSrc: moonCardImg,
    accentColor: '#e2e8f0',
    glowRgb: '226, 232, 240',
    rimPrimary: 'rgba(241, 245, 249, 0.86)',
    rimSecondary: 'rgba(148, 163, 184, 0.34)',
    sheenCore: 'rgba(255, 255, 255, 0.22)',
    sheenMid: 'rgba(203, 213, 225, 0.08)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(203, 213, 225, 0.25), rgba(100, 116, 139, 0.14) 54%, transparent 74%)',
    description:
      '지구와 조석 고정 상태로 공전하며 바다의 밀물과 썰물을 이끌고, 지구 자전축의 안정성을 지켜주는 자연 위성입니다.',
    tags: ['조석 고정', '월면 바다'],
    stats: [
      { label: '공전 주기', value: '27.3일' },
      { label: '표면 온도', value: '-173~127°C' },
      { label: '반지름', value: '1,737 km' },
    ],
  },
  mars: {
    id: 'mars',
    edition: 'SOL · 04',
    nameKo: '화성',
    nameEn: 'Mars',
    category: '암석 행성',
    imageSrc: marsCardImg,
    accentColor: '#fb923c',
    glowRgb: '251, 146, 60',
    rimPrimary: 'rgba(253, 164, 114, 0.90)',
    rimSecondary: 'rgba(194, 65, 12, 0.40)',
    sheenCore: 'rgba(255, 237, 224, 0.22)',
    sheenMid: 'rgba(249, 115, 22, 0.09)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(234, 88, 12, 0.30), rgba(124, 45, 18, 0.16) 54%, transparent 74%)',
    description:
      '산화철 먼지로 붉게 빛나는 행성으로, 태양계 최대 화산 올림푸스 몬스와 거대한 협곡, 극관이 존재합니다.',
    tags: ['산화철 사막', '극관 지대'],
    stats: [
      { label: '공전 주기', value: '687일' },
      { label: '평균 온도', value: '-65°C' },
      { label: '반지름', value: '3,390 km' },
    ],
  },
  jupiter: {
    id: 'jupiter',
    edition: 'SOL · 05',
    nameKo: '목성',
    nameEn: 'Jupiter',
    category: '가스 거인',
    imageSrc: jupiterCardImg,
    accentColor: '#e8a87c',
    glowRgb: '232, 168, 124',
    rimPrimary: 'rgba(244, 194, 148, 0.90)',
    rimSecondary: 'rgba(180, 108, 68, 0.38)',
    sheenCore: 'rgba(255, 242, 228, 0.22)',
    sheenMid: 'rgba(232, 168, 124, 0.09)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(232, 152, 98, 0.30), rgba(124, 63, 35, 0.16) 54%, transparent 74%)',
    description:
      '태양계에서 가장 거대한 가스 행성으로, 강렬한 제트 기류 띠와 수백 년간 이어진 거대 폭풍 대적점이 특징입니다.',
    tags: ['대적점 폭풍', '최대 질량'],
    stats: [
      { label: '공전 주기', value: '11.86년' },
      { label: '상층 온도', value: '-110°C' },
      { label: '반지름', value: '69,911 km' },
    ],
  },
  saturn: {
    id: 'saturn',
    edition: 'SOL · 06',
    nameKo: '토성',
    nameEn: 'Saturn',
    category: '가스 거인',
    imageSrc: saturnCardImg,
    accentColor: '#f5d594',
    glowRgb: '245, 213, 148',
    rimPrimary: 'rgba(246, 210, 148, 0.92)',
    rimSecondary: 'rgba(162, 198, 255, 0.34)',
    sheenCore: 'rgba(255, 246, 228, 0.22)',
    sheenMid: 'rgba(232, 184, 114, 0.08)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(245, 205, 134, 0.30), rgba(146, 103, 46, 0.16) 54%, transparent 74%)',
    description:
      '얼음과 암석 입자로 이루어진 장엄한 고리계와 카시니 간극을 품은 황금빛 가스 거인입니다.',
    tags: ['카시니 간극', '다중 얼음 고리'],
    stats: [
      { label: '공전 주기', value: '29.45년' },
      { label: '상층 온도', value: '-140°C' },
      { label: '반지름', value: '58,232 km' },
    ],
  },
  uranus: {
    id: 'uranus',
    edition: 'SOL · 07',
    nameKo: '천왕성',
    nameEn: 'Uranus',
    category: '얼음 거인',
    imageSrc: uranusCardImg,
    accentColor: '#67e8f9',
    glowRgb: '103, 232, 249',
    rimPrimary: 'rgba(165, 243, 252, 0.90)',
    rimSecondary: 'rgba(56, 189, 248, 0.38)',
    sheenCore: 'rgba(236, 254, 255, 0.24)',
    sheenMid: 'rgba(103, 232, 249, 0.09)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(103, 232, 249, 0.30), rgba(14, 116, 144, 0.16) 54%, transparent 74%)',
    description:
      '자전축이 97.8°로 거의 누운 채 공전하는 청록빛 얼음 거인으로, 얇고 신비로운 세로 고리를 두르고 있습니다.',
    tags: ['자전축 97.8°', '메탄 청록 대기'],
    stats: [
      { label: '공전 주기', value: '84.0년' },
      { label: '상층 온도', value: '-195°C' },
      { label: '반지름', value: '25,362 km' },
    ],
  },
  neptune: {
    id: 'neptune',
    edition: 'SOL · 08',
    nameKo: '해왕성',
    nameEn: 'Neptune',
    category: '얼음 거인',
    imageSrc: neptuneCardImg,
    accentColor: '#60a5fa',
    glowRgb: '96, 165, 250',
    rimPrimary: 'rgba(147, 197, 253, 0.92)',
    rimSecondary: 'rgba(99, 102, 241, 0.42)',
    sheenCore: 'rgba(232, 242, 255, 0.24)',
    sheenMid: 'rgba(96, 165, 250, 0.10)',
    haloColor:
      'radial-gradient(circle at 50% 44%, rgba(59, 130, 246, 0.32), rgba(30, 58, 138, 0.18) 54%, transparent 74%)',
    description:
      '태양계 최외곽을 도는 깊은 코발트빛 얼음 거인으로, 시속 2,100km에 달하는 초음속 폭풍과 메탄 권운이 휘몰아칩니다.',
    tags: ['초음속 강풍', '대흑점 소용돌이'],
    stats: [
      { label: '공전 주기', value: '164.8년' },
      { label: '상층 온도', value: '-200°C' },
      { label: '반지름', value: '24,622 km' },
    ],
  },
};
