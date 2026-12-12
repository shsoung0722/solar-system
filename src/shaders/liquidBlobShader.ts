const SIMPLEX_NOISE_GLSL = /* glsl */ `
vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}
vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(
    permute(
      permute(i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0)
    )
    + i.x + vec4(0.0, i1.x, i2.x, 1.0)
  );

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// Smooth surface-tension liquid mercury displacement (broad, sculptural molten lobes)
float organicDisplacement(vec3 dir, float t, vec3 pointerDir, float pointerStrength) {
  float n1 = snoise(dir * 1.16 + vec3(t * 0.24, -t * 0.19, t * 0.16));
  float n2 = snoise(dir * 2.08 + vec3(-t * 0.34, t * 0.28, -t * 0.25) + n1 * 0.32);
  float harmonic = sin(dir.y * 2.8 + t * 0.72) * cos(dir.x * 2.4 - t * 0.55) * 0.065;
  float pointerPull = pow(max(dot(dir, pointerDir), 0.0), 4.0) * pointerStrength * 0.15;
  return (n1 * 0.265 + n2 * 0.068 + harmonic) + pointerPull;
}
`;

export const liquidBlobVertexShader = /* glsl */ `
uniform float uTime;
uniform vec3 uPointerDir;
uniform float uPointerStrength;

varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying vec3 vLocalDir;
varying float vDisplacement;

${SIMPLEX_NOISE_GLSL}

void main() {
  vec3 dir = normalize(position);
  float baseRadius = length(position);

  float disp = organicDisplacement(dir, uTime, uPointerDir, uPointerStrength);
  vec3 displacedPos = dir * (baseRadius + disp);

  // Orthonormal tangent basis for analytical finite-difference liquid chrome normals
  vec3 upRef = abs(dir.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(upRef, dir));
  vec3 bitangent = normalize(cross(dir, tangent));

  float eps = 0.022;
  vec3 dirT = normalize(dir + tangent * eps);
  vec3 dirB = normalize(dir + bitangent * eps);

  float dispT = organicDisplacement(dirT, uTime, uPointerDir, uPointerStrength);
  float dispB = organicDisplacement(dirB, uTime, uPointerDir, uPointerStrength);

  vec3 posT = dirT * (baseRadius + dispT);
  vec3 posB = dirB * (baseRadius + dispB);

  vec3 perturbedNormal = normalize(cross(posT - displacedPos, posB - displacedPos));
  if (dot(perturbedNormal, dir) < 0.0) {
    perturbedNormal = -perturbedNormal;
  }

  vec4 worldPos = modelMatrix * vec4(displacedPos, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * perturbedNormal);
  vLocalDir = dir;
  vDisplacement = disp;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const liquidBlobFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uBaseColor;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uFresnelColor;
uniform vec3 uIridescencePhase;

varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying vec3 vLocalDir;
varying float vDisplacement;

// Physically-inspired thin-film optical interference curve
vec3 thinFilmSpectrum(float t, vec3 phase) {
  return 0.5 + 0.5 * cos(6.2831853 * (t + phase));
}

// High-contrast darkroom studio reflection dome for mirror-polished liquid chrome
vec3 sampleChromeEnvironment(vec3 refl, float t) {
  vec3 r = normalize(refl);

  // Broad sweeping studio softbox arcs separated by deep obsidian troughs
  float arch1 = smoothstep(0.56, 0.94, sin(r.y * 2.6 + r.x * 1.4 + t * 0.18));
  float arch2 = smoothstep(0.68, 0.97, cos(r.x * 2.9 - r.z * 2.1 - t * 0.14));
  float horizonGlow = exp(-abs(r.y + 0.12) * 4.2);
  float zenith = smoothstep(0.25, 0.98, r.y);

  // Deep obsidian void preserves rich liquid-mercury contrast
  vec3 env = uBaseColor * 0.42;
  vec3 silver = vec3(0.92, 0.96, 1.0);

  env += mix(uPrimaryColor, silver, 0.48) * arch1 * 0.72;
  env += mix(uSecondaryColor, silver, 0.35) * arch2 * 0.62;
  env += mix(uPrimaryColor, uFresnelColor, 0.45) * horizonGlow * 0.36;
  env += silver * pow(zenith, 3.4) * 0.38;

  // Crisp studio key & counter-rim specular softboxes
  vec3 keyDir = normalize(vec3(0.52, 0.74, 0.44));
  float keySpec = pow(max(dot(r, keyDir), 0.0), 48.0);
  vec3 rimDir = normalize(vec3(-0.68, -0.22, -0.66));
  float rimSpec = pow(max(dot(r, rimDir), 0.0), 26.0);

  env += vec3(1.05, 1.08, 1.12) * keySpec * 1.05;
  env += uSecondaryColor * rimSpec * 0.88;

  return env;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Dual-exponent Fresnel for grazing chrome rim + prismatic aura
  float fresnelTight = pow(1.0 - NdotV, 4.6);
  float fresnelBroad = pow(1.0 - NdotV, 2.2);

  // Mirror chrome reflection
  vec3 R = reflect(-V, N);
  vec3 chromeRefl = sampleChromeEnvironment(R, uTime);

  // Prismatic glass internal RGB chromatic refraction
  vec3 refrR = refract(-V, N, 0.74);
  vec3 refrG = refract(-V, N, 0.78);
  vec3 refrB = refract(-V, N, 0.82);

  vec3 prismRefraction = vec3(
    sampleChromeEnvironment(refrR, uTime).r,
    sampleChromeEnvironment(refrG, uTime).g,
    sampleChromeEnvironment(refrB, uTime).b
  );

  // Thin-film iridescent aurora reflection across view angle and sculpted lobes
  float filmThickness = (1.0 - NdotV) * 1.25 + vDisplacement * 1.9 + dot(vLocalDir, vec3(0.22, 0.42, 0.18)) * 0.35;
  vec3 spectrum = thinFilmSpectrum(filmThickness + uTime * 0.04, uIridescencePhase);
  vec3 themedIridescence = mix(
    mix(uPrimaryColor, uSecondaryColor, smoothstep(-0.22, 0.26, vDisplacement)),
    spectrum,
    0.54
  );

  // Deep glassy obsidian interior transitioning into mirror liquid chrome
  float ridgeFactor = smoothstep(-0.18, 0.26, vDisplacement);
  vec3 deepGlass = mix(uBaseColor * 0.55, prismRefraction * 0.8, 0.38 + ridgeFactor * 0.34);
  vec3 liquidMetal = mix(deepGlass, chromeRefl, 0.64 + fresnelBroad * 0.3);

  // Blend iridescent aurora coating
  vec3 color = liquidMetal + themedIridescence * (0.18 + fresnelBroad * 0.48 + ridgeFactor * 0.12);

  // Soft specular shoulder prevents clipping bright themes (e.g., Gold) to flat white
  color = color / (1.0 + color * 0.22);

  // Focused specular glints on smooth liquid crests
  vec3 halfKey = normalize(normalize(vec3(0.55, 0.76, 0.48)) + V);
  vec3 halfRim = normalize(normalize(vec3(-0.72, 0.28, -0.58)) + V);
  float specKey = pow(max(dot(N, halfKey), 0.0), 96.0);
  float specRim = pow(max(dot(N, halfRim), 0.0), 40.0);
  color += vec3(1.08, 1.1, 1.15) * specKey * 0.82;
  color += mix(uPrimaryColor, uFresnelColor, 0.5) * specRim * 0.48;

  // Luminous grazing Fresnel glow (cleanly triggers Bloom along contours)
  vec3 fresnelGlow = mix(uPrimaryColor, uFresnelColor, 0.58) * fresnelBroad * 0.52
                   + mix(uFresnelColor, vec3(1.0), 0.35) * fresnelTight * 1.28;
  color += fresnelGlow;

  gl_FragColor = vec4(color, 1.0);
}
`;

export const prismVeilVertexShader = /* glsl */ `
uniform float uTime;
uniform vec3 uPointerDir;
uniform float uPointerStrength;

varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying float vDisp;

${SIMPLEX_NOISE_GLSL}

void main() {
  vec3 dir = normalize(position);
  float baseRadius = length(position);
  // Closely hugs the core with a gentle harmonic phase lag for authentic optical glass depth
  float disp = organicDisplacement(dir, uTime * 0.96 + 0.16, uPointerDir, uPointerStrength * 0.85) * 0.95;
  vec3 displacedPos = dir * (baseRadius + disp);

  vec4 worldPos = modelMatrix * vec4(displacedPos, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * dir);
  vDisp = disp;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const prismVeilFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform vec3 uFresnelColor;

varying vec3 vWorldPosition;
varying vec3 vWorldNormal;
varying float vDisp;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Feather smoothly to zero right at the mesh silhouette so there is never a hard outer seam
  float edgeFeather = smoothstep(0.0, 0.32, NdotV);
  float grazingBand = pow(1.0 - NdotV, 2.1) * edgeFeather;

  // Chromatic prism edge split
  float rBand = pow(1.0 - clamp(NdotV * 0.92, 0.0, 1.0), 2.3) * edgeFeather;
  float gBand = grazingBand;
  float bBand = pow(1.0 - clamp(NdotV * 1.08, 0.0, 1.0), 2.6) * edgeFeather;

  vec3 prismTint = mix(uPrimaryColor, uSecondaryColor, 0.5 + 0.5 * sin(vDisp * 6.0 + uTime * 0.5));
  vec3 finalColor = vec3(rBand, gBand, bBand) * prismTint * 0.95 + uFresnelColor * grazingBand * 0.55;
  float alpha = clamp(grazingBand * 0.65, 0.0, 0.42);

  gl_FragColor = vec4(finalColor, alpha);
}
`;

export const auraBackdropVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const auraBackdropFragmentShader = /* glsl */ `
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform float uTime;

varying vec2 vUv;

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float dist = length(centered);
  if (dist > 1.0) discard;

  float radial = exp(-dist * dist * 4.2) * smoothstep(1.0, 0.18, dist);
  float angle = atan(centered.y, centered.x);
  float swirl = 0.5 + 0.5 * sin(angle * 2.0 - uTime * 0.25);

  vec3 glowColor = mix(uPrimaryColor, uSecondaryColor, swirl);
  float alpha = radial * 0.22;

  gl_FragColor = vec4(glowColor * 0.95, alpha);
}
`;

export const haloRingVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const haloRingFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform float uPhaseOffset;

varying vec2 vUv;

void main() {
  float travel = sin(vUv.x * 6.2831853 * 2.0 - uTime * 0.85 + uPhaseOffset) * 0.5 + 0.5;
  float shimmer = pow(travel, 3.0);
  vec3 col = mix(uPrimaryColor, uSecondaryColor, 0.5 + 0.5 * sin(vUv.x * 6.2831853 + uPhaseOffset));
  float alpha = 0.08 + shimmer * 0.3;
  gl_FragColor = vec4(col * (0.85 + shimmer * 0.85), alpha);
}
`;
