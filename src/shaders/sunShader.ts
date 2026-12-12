export const sunPhotosphereVertexShader = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vLocalPos = normalize(position);
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const sunPhotosphereFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uCoreColor;
uniform vec3 uMidColor;
uniform vec3 uRimColor;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

// Fast, artifact-free 3D Simplex Noise for churning solar granulation & plasma flares
vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}
vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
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

float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.52;
  float freq = 1.0;
  for (int i = 0; i < 4; i++) {
    sum += amp * snoise(p * freq);
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Domain-warped boiling convection plasma
  vec3 p = vLocalPos * 3.1;
  float t = uTime * 0.24;
  vec3 warp = vec3(
    fbm(p + vec3(t, -t * 0.6, t * 0.4)),
    fbm(p + vec3(-t * 0.7, t * 0.8, 3.1)),
    fbm(p + vec3(2.4, -t * 0.5, -t * 0.9))
  );

  float plasma = fbm(p * 1.45 + warp * 1.25 + vec3(0.0, t * 0.35, 0.0));
  float granules = snoise(vLocalPos * 14.5 + warp * 1.8 - vec3(t * 0.6));
  float filaments = abs(snoise(vLocalPos * 6.5 + warp * 1.6 + vec3(t * 0.45)));

  // Normalize heat intensity [0..1]
  float heat = clamp(0.54 + plasma * 0.48 + granules * 0.16, 0.0, 1.0);
  // Bright active magnetic flare filaments
  float flareVeins = pow(1.0 - clamp(filaments, 0.0, 1.0), 3.4);
  // Subtle dark sunspot pockets
  float sunspot = smoothstep(0.46, 0.72, snoise(vLocalPos * 2.2 - vec3(t * 0.12)));
  heat = clamp(heat + flareVeins * 0.34 - sunspot * 0.28, 0.0, 1.0);

  // Authentic solar limb darkening toward deeper fiery chromosphere orange-red
  float limbDark = pow(NdotV, 0.42);
  float chromoEdge = pow(1.0 - NdotV, 3.2);

  // Multi-stop blackbody stellar gradient
  vec3 deepPlasma = uRimColor * 0.46;
  vec3 col = mix(deepPlasma, uMidColor, smoothstep(0.08, 0.56, heat));
  col = mix(col, uCoreColor, smoothstep(0.48, 0.92, heat));
  col += vec3(1.0, 0.98, 0.92) * smoothstep(0.76, 1.0, heat) * 0.85;

  // Apply realistic center-to-limb thermal gradient + fiery chromospheric edge blaze
  col *= (0.58 + 0.62 * limbDark);
  col += mix(uMidColor, uRimColor, 0.5) * chromoEdge * (1.15 + flareVeins * 0.65);

  gl_FragColor = vec4(col * 1.22, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const sunChromosphereVertexShader = /* glsl */ `
uniform float uTime;

varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
varying vec3 vLocalDir;

void main() {
  vLocalDir = normalize(position);
  // Subtle undulating chromospheric plasma surge
  float pulse = sin(position.x * 5.0 + uTime * 1.4)
              * cos(position.y * 5.5 - uTime * 1.1)
              * sin(position.z * 5.0 + uTime * 0.9);
  vec3 displaced = position * (1.0 + pulse * 0.014);

  vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const sunChromosphereFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uMidColor;
uniform vec3 uRimColor;

varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
varying vec3 vLocalDir;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Feathered outer edge so the chromosphere blends seamlessly into space (zero hard ring)
  float outerFeather = smoothstep(0.0, 0.38, NdotV);
  float rim = pow(1.0 - NdotV, 2.5) * outerFeather;

  float flicker = 0.78 + 0.22 * sin(vLocalDir.x * 16.0 + uTime * 2.1)
                             * cos(vLocalDir.y * 14.0 - uTime * 1.7);
  vec3 col = mix(uMidColor, uRimColor, pow(1.0 - NdotV, 1.4)) * rim * flicker * 2.1;
  float alpha = clamp(rim * 0.92, 0.0, 0.82);

  gl_FragColor = vec4(col, alpha);
}
`;

export const sunCoronaVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const sunCoronaFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uCoreColor;
uniform vec3 uRimColor;
uniform vec3 uAccentColor;

varying vec2 vUv;

void main() {
  vec2 centered = vUv - 0.5;
  float dist = length(centered) * 2.0;
  if (dist >= 1.0) discard;

  float angle = atan(centered.y, centered.x);

  // Layered animated coronal streamers radiating organically from the solar limb
  float rays1 = 0.5 + 0.5 * sin(angle * 7.0 + uTime * 0.35 + sin(angle * 3.0 - uTime * 0.22));
  float rays2 = 0.5 + 0.5 * cos(angle * 13.0 - uTime * 0.48 + sin(angle * 5.0 + uTime * 0.3));
  float rays3 = 0.5 + 0.5 * sin(angle * 23.0 + uTime * 0.65);
  float streamer = 0.55 + 0.45 * (rays1 * 0.5 + rays2 * 0.32 + rays3 * 0.18);

  // Intense inner solar halo & radiant coronal streamers decaying smoothly to zero before quad edge
  float innerGlow = exp(-dist * 3.85) * 1.48;
  float midCorona = exp(-dist * 2.15) * streamer * 0.68;
  float outerVeil = exp(-dist * 1.38) * (0.45 + 0.55 * rays1) * 0.22;
  float edgeFade = smoothstep(1.0, 0.28, dist);

  float energy = (innerGlow + midCorona + outerVeil) * edgeFade;

  vec3 col = mix(uCoreColor, uRimColor, smoothstep(0.16, 0.58, dist));
  col = mix(col, uAccentColor, smoothstep(0.55, 0.96, dist) * 0.26);

  gl_FragColor = vec4(col * energy * 1.35, clamp(energy * 0.96, 0.0, 0.96));
}
`;

export const moonSurfaceVertexShader = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vLocalPos = normalize(position);
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const moonSurfaceFragmentShader = /* glsl */ `
uniform vec3 uSunDir;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash3(i + vec3(0, 0, 0)), hash3(i + vec3(1, 0, 0)), f.x),
      mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x),
      f.y
    ),
    mix(
      mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
      mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x),
      f.y
    ),
    f.z
  );
}

float fbmMoon(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p *= 2.15;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);

  // Lunar maria (dark basalt plains) + bright highlands + crater micro-pitting
  float maria = smoothstep(0.40, 0.64, fbmMoon(vLocalPos * 2.8 + vec3(1.4, -0.7, 2.2)));
  float highlands = fbmMoon(vLocalPos * 10.5);
  float craterField = abs(noise3(vLocalPos * 24.0) - 0.5) * 2.0;
  float craterRing = smoothstep(0.18, 0.36, craterField);

  vec3 mareCol = vec3(0.26, 0.27, 0.30);
  vec3 highlandCol = vec3(0.66, 0.65, 0.62);
  vec3 albedo = mix(mareCol, highlandCol, maria) * (0.78 + highlands * 0.36) * (0.86 + craterRing * 0.22);

  // Sharp lunar phase illumination directly from the Sun + tiny blue earthshine fill
  float NdotL = dot(N, L);
  float lit = max(NdotL, 0.0);
  vec3 color = albedo * (vec3(0.025, 0.032, 0.05) + vec3(1.12, 1.08, 1.02) * lit * 1.35);

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
