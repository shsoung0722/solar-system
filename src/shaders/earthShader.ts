export const earthSurfaceVertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldTangent;
varying vec3 vWorldBitangent;
varying vec3 vWorldPosition;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;

  mat3 normalMat = mat3(modelMatrix);
  vec3 localN = normalize(normal);

  // Exact sphere longitude tangent (+u eastward) and latitude bitangent (+v northward)
  vec3 rawT = vec3(position.z, 0.0, -position.x);
  vec3 localT = length(rawT) > 0.0001 ? normalize(rawT) : vec3(1.0, 0.0, 0.0);
  vec3 localB = normalize(cross(localN, localT));

  vWorldNormal = normalize(normalMat * localN);
  vWorldTangent = normalize(normalMat * localT);
  vWorldBitangent = normalize(normalMat * localB);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const earthSurfaceFragmentShader = /* glsl */ `
uniform sampler2D uDayMap;
uniform sampler2D uNightMap;
uniform sampler2D uCloudMap;
uniform float uCloudUvOffset;
uniform vec3 uSunDir;
uniform vec3 uAtmoColor;
uniform vec3 uAccentColor;
uniform vec3 uCityTint;
uniform float uCityTintMix;
uniform float uTime;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldTangent;
varying vec3 vWorldBitangent;
varying vec3 vWorldPosition;

float sampleCloudDensity(vec2 uv) {
  vec4 c = texture2D(uCloudMap, uv);
  float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114)) * c.a;
  float polarMask = smoothstep(0.03, 0.17, uv.y) * smoothstep(0.97, 0.83, uv.y);
  return smoothstep(0.14, 0.78, luma) * polarMask;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 T = normalize(vWorldTangent);
  vec3 B = normalize(vWorldBitangent);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  // Linear-space satellite day texture (SRGBColorSpace auto-decoded by WebGL2)
  vec3 dayLinear = texture2D(uDayMap, vUv).rgb;
  vec3 daySrgb = pow(max(dayLinear, vec3(0.0)), vec3(1.0 / 2.2));

  // Derive accurate ocean vs. continent/ice mask from Blue Marble chrominance
  float minCh = min(daySrgb.r, min(daySrgb.g, daySrgb.b));
  float notSnowIce = 1.0 - smoothstep(0.46, 0.70, minCh);
  float deepOcean = smoothstep(0.035, 0.14, daySrgb.b - max(daySrgb.r * 1.06, daySrgb.g * 0.90));
  float coastalSea = smoothstep(0.08, 0.22, min(daySrgb.g, daySrgb.b) - daySrgb.r)
                   * smoothstep(-0.02, 0.08, daySrgb.b - daySrgb.g * 0.78);
  float oceanMask = clamp(max(deepOcean, coastalSea * 0.88) * notSnowIce, 0.0, 1.0);
  float landMask = 1.0 - oceanMask;

  // Smooth 4-tap central-difference topographic relief (crisp mountain ridges, zero desert grit)
  vec2 texStep = vec2(0.0011, 0.0020);
  vec3 dayR = texture2D(uDayMap, vec2(fract(vUv.x + texStep.x), vUv.y)).rgb;
  vec3 dayL = texture2D(uDayMap, vec2(fract(vUv.x - texStep.x), vUv.y)).rgb;
  vec3 dayU = texture2D(uDayMap, vec2(vUv.x, clamp(vUv.y + texStep.y, 0.001, 0.999))).rgb;
  vec3 dayD = texture2D(uDayMap, vec2(vUv.x, clamp(vUv.y - texStep.y, 0.001, 0.999))).rgb;

  float hR = dot(dayR, vec3(0.299, 0.587, 0.114));
  float hL = dot(dayL, vec3(0.299, 0.587, 0.114));
  float hU = dot(dayU, vec3(0.299, 0.587, 0.114));
  float hD = dot(dayD, vec3(0.299, 0.587, 0.114));

  float dU = clamp((hR - hL) * 2.1, -0.22, 0.22);
  float dV = clamp((hU - hD) * 2.1, -0.22, 0.22);
  vec3 bumpN = normalize(N - (T * dU + B * dV) * landMask * 0.42);

  // Subtle surface contrast & saturation polish for crisp orbital clarity
  float dayLuma = dot(dayLinear, vec3(0.2126, 0.7152, 0.0722));
  vec3 vividDay = mix(vec3(dayLuma), dayLinear, 1.12);

  // Smooth orbital day/night terminator with realistic sunset Rayleigh scatter
  float geomNdotL = dot(N, L);
  float bumpNdotL = dot(bumpN, L);
  float dayFactor = smoothstep(-0.14, 0.22, geomNdotL);
  float twilightBand = exp(-pow((geomNdotL + 0.015) * 6.8, 2.0));
  float nightFactor = smoothstep(0.10, -0.22, geomNdotL);

  // Physically-projected 3D cloud shadows on continents and oceans
  float sinLat = max(sin(clamp(vUv.y, 0.02, 0.98) * 3.14159265), 0.25);
  vec2 shadowShift = vec2(dot(L, T) / sinLat, dot(L, B)) * 0.0044;
  vec2 cloudShadowUv = vec2(
    fract(vUv.x - uCloudUvOffset + shadowShift.x),
    clamp(vUv.y + shadowShift.y, 0.002, 0.998)
  );
  float cloudShadow = sampleCloudDensity(cloudShadowUv) * smoothstep(-0.04, 0.28, geomNdotL);
  float shadowAtten = 1.0 - cloudShadow * 0.34;

  // Direct solar illumination + gentle wrap-around cosmic earthshine
  float diffuse = max(bumpNdotL, 0.0);
  float wrapDiffuse = max((bumpNdotL + 0.14) / 1.14, 0.0);
  vec3 sunColor = vec3(1.04, 1.01, 0.97);
  vec3 daySurface = vividDay * sunColor * (0.045 + diffuse * 1.48 + wrapDiffuse * 0.14) * shadowAtten;

  // Crisp solar ocean glint (dual-lobe: tight sun core + broader water sheen)
  vec3 H = normalize(L + V);
  float NdotH = max(dot(N, H), 0.0);
  float sunVis = smoothstep(-0.02, 0.26, geomNdotL) * (1.0 - cloudShadow * 0.75);
  float tightGlint = pow(NdotH, 120.0) * 1.15;
  float broadGlint = pow(NdotH, 26.0) * 0.26;
  vec3 glintColor = mix(vec3(1.0, 0.97, 0.92), uAtmoColor, 0.22);
  daySurface += glintColor * (tightGlint + broadGlint) * oceanMask * sunVis;

  // Warm orange-amber atmospheric sunset band along the day/night terminator
  vec3 sunsetHue = mix(vec3(1.0, 0.38, 0.12), uAccentColor, 0.22);
  daySurface += sunsetHue * twilightBand * (0.14 + 0.10 * landMask) * shadowAtten;

  // Night hemisphere: deep obsidian Earth + NASA Black Marble golden city-light webs
  vec3 nightAmbient = vividDay * vec3(0.016, 0.028, 0.058);
  vec3 nightTex = texture2D(uNightMap, vUv).rgb;
  float cityEnergy = max(nightTex.r, nightTex.g * 0.88);
  float cityMask = smoothstep(0.020, 0.19, cityEnergy);

  // Subtle city atmospheric scintillation + gentle veiling under dense night clouds
  vec2 cloudNightUv = vec2(fract(vUv.x - uCloudUvOffset), vUv.y);
  float nightCloudVeil = 1.0 - sampleCloudDensity(cloudNightUv) * 0.22;
  float twinkle = 0.93 + 0.07 * sin(uTime * 1.9 + vUv.x * 180.0 + vUv.y * 110.0);

  vec3 naturalCity = nightTex * vec3(1.55, 1.24, 0.84);
  vec3 themedCity = naturalCity * mix(vec3(1.0), uCityTint * 1.45, uCityTintMix);
  vec3 cityLights = themedCity * cityMask * nightFactor * nightCloudVeil * twinkle * 2.85;

  vec3 surface = mix(nightAmbient, daySurface, dayFactor) + cityLights;

  // Rayleigh atmospheric limb haze hugging Earth's horizon
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 3.4);
  float limbSun = 0.18 + 0.82 * smoothstep(-0.32, 0.52, geomNdotL);
  vec3 rayleighHue = mix(uAtmoColor, uAccentColor, pow(1.0 - NdotV, 2.2) * 0.26);
  // Subtle aerial perspective over distant grazing sunlit Earth
  surface = mix(surface, rayleighHue * 0.85, fresnel * limbSun * 0.42);
  surface += rayleighHue * pow(1.0 - NdotV, 4.2) * limbSun * 0.92;

  gl_FragColor = vec4(surface, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const earthCloudsVertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const earthCloudsFragmentShader = /* glsl */ `
uniform sampler2D uCloudMap;
uniform vec3 uSunDir;
uniform vec3 uAtmoColor;
uniform vec3 uAccentColor;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vec4 cloudSample = texture2D(uCloudMap, vUv);
  float rawLuma = dot(cloudSample.rgb, vec3(0.299, 0.587, 0.114)) * cloudSample.a;

  // Taper extreme polar cap pixels so Greenland/Antarctica surface ice stays razor-sharp
  float polarFade = smoothstep(0.03, 0.17, vUv.y) * smoothstep(0.97, 0.83, vUv.y);
  float density = smoothstep(0.11, 0.78, rawLuma) * polarFade;
  if (density < 0.015) discard;

  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float NdotL = dot(N, L);
  float dayLit = smoothstep(-0.18, 0.36, NdotL);
  float twilight = exp(-pow((NdotL + 0.01) * 6.0, 2.0));

  // Crisp sunlit ivory cloud tops, warm sunset glow along terminator, deep blue night veil
  vec3 nightCloud = uAtmoColor * 0.055;
  vec3 dayCloud = vec3(0.97, 0.985, 1.0) * (0.32 + max(NdotL, 0.0) * 0.82);
  vec3 sunsetRim = mix(vec3(1.0, 0.45, 0.18), uAccentColor, 0.25) * twilight * 0.36;
  vec3 cloudColor = mix(nightCloud, dayCloud, dayLit) + sunsetRim;

  // Slight limb thickening + transparent night clouds so city lights glow through cleanly
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float limbBoost = 1.0 + pow(1.0 - NdotV, 2.2) * 0.25;
  float alpha = clamp(density * (0.14 + dayLit * 0.72) * limbBoost, 0.0, 0.88);

  gl_FragColor = vec4(cloudColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const earthAtmosphereVertexShader = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const earthAtmosphereFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uAtmoColor;
uniform vec3 uAccentColor;

varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Feathered Rayleigh horizon scatter — strictly zero at outer silhouette boundary
  float outerFeather = smoothstep(0.0, 0.36, NdotV);
  float limbBand = pow(1.0 - NdotV, 3.1) * outerFeather;

  float sunWeight = 0.22 + 0.78 * smoothstep(-0.36, 0.58, dot(N, L));
  vec3 scatterColor = mix(uAtmoColor, uAccentColor, pow(1.0 - NdotV, 1.9) * 0.34);

  vec3 finalColor = scatterColor * limbBand * sunWeight * 1.48;
  float alpha = clamp(limbBand * sunWeight * 0.82, 0.0, 0.68);

  gl_FragColor = vec4(finalColor, alpha);
}
`;

export const earthAuroraVertexShader = /* glsl */ `
uniform float uTime;

varying vec2 vUv;
varying float vWave;

void main() {
  vUv = uv;
  vec3 pos = position;

  float angle = uv.x * 6.2831853;
  float wave1 = sin(angle * 5.0 + uTime * 0.9);
  float wave2 = cos(angle * 9.0 - uTime * 1.35) * 0.55;
  float ribbon = (wave1 + wave2) * uv.y;

  pos.x += normalize(pos.xz).x * ribbon * 0.055;
  pos.z += normalize(pos.xz).y * ribbon * 0.055;
  pos.y += sin(angle * 4.0 + uTime * 0.7) * 0.025 * uv.y;

  vWave = 0.5 + 0.5 * sin(angle * 7.0 - uTime * 1.1 + uv.y * 3.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

export const earthAuroraFragmentShader = /* glsl */ `
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform float uTime;

varying vec2 vUv;
varying float vWave;

void main() {
  float verticalFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.20, vUv.y);
  float rays = 0.55 + 0.45 * sin(vUv.x * 6.2831853 * 18.0 + uTime * 1.6 + vWave * 4.0);
  float shimmer = pow(rays, 1.85) * (0.65 + 0.35 * vWave);

  vec3 col = mix(uPrimaryColor, uSecondaryColor, vUv.y * 0.72 + vWave * 0.28);
  float alpha = verticalFade * shimmer * 0.36;

  gl_FragColor = vec4(col * 1.35, alpha);
}
`;
