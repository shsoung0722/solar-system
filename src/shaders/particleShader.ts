export const galaxyParticleVertexShader = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aColorMix;
attribute float aEnergy;

uniform float uTime;
uniform float uPixelRatio;

varying float vColorMix;
varying float vEnergy;
varying float vTwinkle;
varying float vDepthFade;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mvPosition.z, 0.8);

  float twinkle = 0.68 + 0.32 * sin(uTime * 1.9 + aPhase);
  float sizeBoost = 1.0 + aEnergy * 0.9;
  float pointSize = aSize * sizeBoost * twinkle * uPixelRatio * (380.0 / dist);

  gl_PointSize = clamp(pointSize, 1.95, 26.0);
  gl_Position = projectionMatrix * mvPosition;

  vColorMix = aColorMix;
  vEnergy = aEnergy;
  vTwinkle = twinkle;
  vDepthFade = smoothstep(320.0, 4.0, dist);
}
`;

export const galaxyParticleFragmentShader = /* glsl */ `
uniform vec3 uColorCore;
uniform vec3 uColorOuter;
uniform vec3 uColorExcite;

varying float vColorMix;
varying float vEnergy;
varying float vTwinkle;
varying float vDepthFade;

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = length(centered);
  if (dist > 0.5) discard;

  // Soft starlight core + cinematic bokeh falloff
  float core = exp(-dist * 10.5);
  float halo = pow(max(0.0, 1.0 - dist * 2.0), 2.2);

  vec3 baseCol = mix(uColorCore, uColorOuter, vColorMix);
  vec3 excitedCol = mix(baseCol, uColorExcite, clamp(vEnergy * 0.85, 0.0, 1.0));

  // Elevate luminance at core and when cursor-excited to trigger bloom gently
  vec3 color = excitedCol * (0.75 + core * 1.35 + vEnergy * 0.9);
  float alpha = (halo * 0.62 + core * 0.72) * (0.55 + vTwinkle * 0.45) * vDepthFade;

  gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
}
`;
