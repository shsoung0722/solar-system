export const rockyPlanetVertexShader = /* glsl */ `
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

const noiseChunk = /* glsl */ `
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

float fbm4(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p *= 2.12;
    a *= 0.5;
  }
  return v;
}
`;

/**
 * Mercury: airless cratered silicate crust, bright ray basins, dark volcanic plains,
 * crisp high-contrast solar terminator, and subtle sunlit relief.
 */
export const mercuryFragmentShader = /* glsl */ `
uniform vec3 uSunDir;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${noiseChunk}

float mercuryHeight(vec3 p) {
  float plains = fbm4(p * 3.4 + vec3(2.1, -1.4, 0.7));
  float c1 = abs(noise3(p * 11.5) - 0.5) * 2.0;
  float c2 = abs(noise3(p * 23.0 + vec3(4.2)) - 0.5) * 2.0;
  float crater = smoothstep(0.14, 0.42, c1) * 0.65 + smoothstep(0.16, 0.45, c2) * 0.35;
  return plains * 0.55 + crater * 0.45;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDir);

  float hC = mercuryHeight(vLocalPos);
  float eps = 0.02;
  vec3 grad = vec3(
    mercuryHeight(vLocalPos + vec3(eps, 0.0, 0.0)) - hC,
    mercuryHeight(vLocalPos + vec3(0.0, eps, 0.0)) - hC,
    mercuryHeight(vLocalPos + vec3(0.0, 0.0, eps)) - hC
  );
  vec3 bumpN = normalize(N - grad * 1.45);

  // Subtle mineral variation: warm taupe highlands vs cool graphite basins
  float mineral = fbm4(vLocalPos * 2.6 - vec3(1.1, 2.3, 0.5));
  vec3 darkBasin = vec3(0.26, 0.25, 0.27);
  vec3 brightRegolith = vec3(0.68, 0.64, 0.59);
  vec3 albedo = mix(darkBasin, brightRegolith, smoothstep(0.28, 0.74, hC));
  albedo *= mix(vec3(0.95, 0.94, 0.98), vec3(1.06, 1.00, 0.92), mineral);

  // Sharp airless terminator with strong direct solar light
  float NdotL = dot(bumpN, L);
  float lit = max(NdotL, 0.0);
  vec3 sunLight = vec3(1.18, 1.12, 1.02) * lit * 1.55;
  vec3 ambient = vec3(0.018, 0.020, 0.028);

  vec3 color = albedo * (ambient + sunLight);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Venus: luminous super-rotating banded golden sulfuric-acid cloud deck
 * with dense Mie/Rayleigh atmospheric scattering halo.
 */
export const venusFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${noiseChunk}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  // Super-rotating latitude-sheared sulfuric cloud chevrons
  float lat = vLocalPos.y;
  float lon = atan(vLocalPos.z, vLocalPos.x);
  float drift = uTime * 0.085;
  vec3 cloudCoord = vec3(
    cos(lon + drift + abs(lat) * 1.65) * 2.4,
    lat * 5.2,
    sin(lon + drift + abs(lat) * 1.65) * 2.4
  );

  float swirl = fbm4(cloudCoord + vec3(fbm4(cloudCoord * 1.3), 0.0, 0.0) * 0.9);
  float bands = 0.5 + 0.5 * sin(lat * 11.5 + swirl * 3.2);
  float fineWisps = fbm4(cloudCoord * 2.6 - vec3(drift * 1.4, 0.0, 0.0));

  vec3 deepAmber = vec3(0.68, 0.44, 0.19);
  vec3 goldenCream = vec3(0.95, 0.78, 0.46);
  vec3 ivoryDeck = vec3(1.0, 0.93, 0.74);

  vec3 albedo = mix(deepAmber, goldenCream, smoothstep(0.20, 0.78, bands * 0.65 + swirl * 0.35));
  albedo = mix(albedo, ivoryDeck, smoothstep(0.55, 0.92, fineWisps) * 0.55);

  // Thick Venusian atmosphere wraps sunlight softly past the geometric terminator
  float NdotL = dot(N, L);
  float wrapLit = max((NdotL + 0.24) / 1.24, 0.0);
  float directLit = max(NdotL, 0.0);
  vec3 surface = albedo * (vec3(0.025, 0.022, 0.028) + vec3(1.12, 1.05, 0.92) * (directLit * 1.15 + wrapLit * 0.34));

  // Velvety golden-amber atmospheric limb scatter
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 2.8);
  float sunRim = 0.22 + 0.78 * smoothstep(-0.28, 0.55, NdotL);
  surface += vec3(1.0, 0.76, 0.38) * fresnel * sunRim * 0.85;

  gl_FragColor = vec4(surface, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Mars: rusty iron-oxide terracotta plains, dark basaltic maria/canyons,
 * topographic crater relief, crisp white polar ice caps, and dusty salmon atmosphere.
 */
export const marsFragmentShader = /* glsl */ `
uniform vec3 uSunDir;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${noiseChunk}

float marsHeight(vec3 p) {
  float macro = fbm4(p * 2.5 + vec3(0.8, 1.9, -1.2));
  float ridges = abs(noise3(p * 8.5) - 0.5) * 2.0;
  float craters = smoothstep(0.18, 0.44, abs(noise3(p * 18.0 + vec3(3.1)) - 0.5) * 2.0);
  return macro * 0.6 + ridges * 0.22 + craters * 0.18;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float hC = marsHeight(vLocalPos);
  float eps = 0.018;
  vec3 grad = vec3(
    marsHeight(vLocalPos + vec3(eps, 0.0, 0.0)) - hC,
    marsHeight(vLocalPos + vec3(0.0, eps, 0.0)) - hC,
    marsHeight(vLocalPos + vec3(0.0, 0.0, eps)) - hC
  );
  vec3 bumpN = normalize(N - grad * 1.15);

  // Dark basaltic plains (Syrtis Major / Acidalia style) vs dusty ochre-terracotta highlands
  float basaltMask = smoothstep(0.46, 0.70, fbm4(vLocalPos * 2.1 - vec3(1.5, 0.4, 2.2)));
  vec3 darkBasalt = vec3(0.32, 0.14, 0.09);
  vec3 rustPlains = vec3(0.76, 0.30, 0.15);
  vec3 brightOchre = vec3(0.90, 0.48, 0.26);

  vec3 albedo = mix(rustPlains, brightOchre, smoothstep(0.35, 0.78, hC));
  albedo = mix(albedo, darkBasalt, basaltMask * 0.72);

  // Crisp Martian polar CO2/water ice caps
  float poleNoise = fbm4(vLocalPos * 7.5) * 0.09;
  float iceCap = smoothstep(0.84, 0.92, abs(vLocalPos.y) + poleNoise);
  albedo = mix(albedo, vec3(0.95, 0.93, 0.90), iceCap);

  float geomNdotL = dot(N, L);
  float bumpNdotL = dot(bumpN, L);
  float lit = max(bumpNdotL, 0.0);
  float wrap = max((geomNdotL + 0.10) / 1.10, 0.0);

  vec3 surface = albedo * (vec3(0.018, 0.018, 0.026) + vec3(1.10, 1.04, 0.96) * (lit * 1.38 + wrap * 0.10));

  // Delicate dusty peach-salmon Martian horizon haze
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 3.4);
  float sunRim = 0.18 + 0.82 * smoothstep(-0.25, 0.55, geomNdotL);
  surface += vec3(0.96, 0.52, 0.34) * fresnel * sunRim * 0.72;

  gl_FragColor = vec4(surface, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const planetAtmoVertexShader = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const planetAtmoFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uColor;
uniform float uStrength;

varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float outerFeather = smoothstep(0.0, 0.38, NdotV);
  float limb = pow(1.0 - NdotV, 2.9) * outerFeather;
  float sunWeight = 0.18 + 0.82 * smoothstep(-0.32, 0.58, dot(N, L));

  vec3 col = uColor * limb * sunWeight * uStrength;
  float alpha = clamp(limb * sunWeight * 0.72, 0.0, 0.62);
  gl_FragColor = vec4(col, alpha);
}
`;
