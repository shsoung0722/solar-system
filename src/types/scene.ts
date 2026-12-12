export type ThemeId = 'aurora' | 'cyberpunk' | 'gold';

export interface ThemeConfig {
  id: ThemeId;
  label: string;
  englishName: string;
  swatchHex: string;
  accentHex: string;
  accentGlowRgba: string;
  /** Core dark metallic chrome base color */
  baseColor: string;
  /** Primary iridescent / liquid metal reflection hue */
  primaryColor: string;
  /** Secondary iridescent prism hue */
  secondaryColor: string;
  /** Grazing Fresnel rim glow hue */
  fresnelColor: string;
  /** Spectral phase offset for thin-film interference */
  iridescencePhase: [number, number, number];
  /** Particle palette */
  particleCore: string;
  particleOuter: string;
  particleExcite: string;
  /** 3-point studio light tints */
  keyLightColor: string;
  rimLightColor: string;
  fillLightColor: string;
  /** Post-processing tuning */
  bloomIntensity: number;
  chromaticOffset: number;
}

export interface SceneSettings {
  theme: ThemeId;
  orbitSpeed: number;
  particleSpeed: number;
  particleCount: number;
}

export const MIN_PARTICLES = 600;
export const MAX_PARTICLES = 6000;
export const MIN_ORBIT_SPEED = 0;
export const MAX_ORBIT_SPEED = 3.0;
export const MIN_FLOW_SPEED = 0;
export const MAX_FLOW_SPEED = 2.5;
export const MIN_PARTICLE_SPEED = MIN_FLOW_SPEED;
export const MAX_PARTICLE_SPEED = MAX_FLOW_SPEED;

export const DEFAULT_SETTINGS: SceneSettings = {
  theme: 'aurora',
  orbitSpeed: 0.5,
  particleSpeed: 0.8,
  particleCount: 1000,
};
