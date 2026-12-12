export const gasGiantVertexShader = /* glsl */ `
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

const gasNoiseChunk = /* glsl */ `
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
    p *= 2.1;
    a *= 0.5;
  }
  return v;
}
`;

/**
 * Jupiter: alternating ivory zones & terracotta/ochre belts, sheared Kelvin-Helmholtz
 * zonal jet turbulence, slate-blue polar hoods, and the iconic swirling Great Red Spot.
 */
export const jupiterFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${gasNoiseChunk}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float lat = vLocalPos.y;
  float lon = atan(vLocalPos.z, vLocalPos.x);

  // Differential zonal jet flow shearing neighboring cloud bands
  float jetShear = sin(lat * 14.0) * 0.22 + uTime * 0.025;
  vec3 flowCoord = vec3(
    cos(lon + jetShear) * 2.8,
    lat * 8.5,
    sin(lon + jetShear) * 2.8
  );

  float turb = fbm4(flowCoord + vec3(fbm4(flowCoord * 1.4), 0.0, 0.0) * 0.72);
  float fineEddy = fbm4(flowCoord * 2.8 - vec3(uTime * 0.04, 0.0, 0.0));
  float warpedLat = lat + (turb - 0.5) * 0.14 + (fineEddy - 0.5) * 0.045;

  // Authentic multi-band Jovian equatorial zones & dark North/South belts
  float band1 = 0.5 + 0.5 * sin(warpedLat * 19.5);
  float band2 = 0.5 + 0.5 * cos(warpedLat * 9.5 + 0.8);
  float eqBelts = smoothstep(0.18, 0.82, band1 * 0.65 + band2 * 0.35);

  vec3 ivoryZone = vec3(0.92, 0.84, 0.70);
  vec3 warmOchre = vec3(0.79, 0.56, 0.36);
  vec3 rustBelt = vec3(0.56, 0.29, 0.17);
  vec3 deepUmber = vec3(0.36, 0.24, 0.18);

  vec3 albedo = mix(rustBelt, warmOchre, smoothstep(0.15, 0.65, eqBelts));
  albedo = mix(albedo, ivoryZone, smoothstep(0.52, 0.92, eqBelts));
  albedo = mix(albedo, deepUmber, smoothstep(0.58, 0.88, fineEddy) * (1.0 - eqBelts) * 0.45);

  // Iconic Great Red Spot anticyclonic storm in southern tropical belt (lat ≈ -0.35)
  float dLon = mod(lon - 0.65 + 3.14159265, 6.2831853) - 3.14159265;
  vec2 grsDelta = vec2(dLon / 0.36, (lat + 0.35) / 0.16);
  float grsDist = length(grsDelta);
  float grsSwirl = 0.5 + 0.5 * sin(atan(grsDelta.y, grsDelta.x) * 3.0 + grsDist * 9.0 - uTime * 0.35);
  float grsCore = 1.0 - smoothstep(0.45, 0.96, grsDist);
  float grsCollar = smoothstep(0.72, 0.98, grsDist) * (1.0 - smoothstep(0.98, 1.32, grsDist));

  vec3 grsColor = mix(vec3(0.72, 0.24, 0.14), vec3(0.90, 0.44, 0.24), grsSwirl * 0.65 + (1.0 - grsDist) * 0.35);
  albedo = mix(albedo, ivoryZone * 1.04, grsCollar * 0.58);
  albedo = mix(albedo, grsColor, grsCore * 0.94);

  // Subtle dusty slate-blue polar hoods
  float polarHood = smoothstep(0.68, 0.95, abs(lat) + (turb - 0.5) * 0.08);
  albedo = mix(albedo, vec3(0.38, 0.41, 0.48), polarHood * 0.62);

  // Soft gas-giant solar illumination + warm atmospheric horizon scatter
  float NdotL = dot(N, L);
  float directLit = max(NdotL, 0.0);
  float wrapLit = max((NdotL + 0.14) / 1.14, 0.0);
  vec3 surface = albedo * (vec3(0.016, 0.018, 0.026) + vec3(1.10, 1.05, 0.97) * (directLit * 1.24 + wrapLit * 0.18));

  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 3.2);
  float sunRim = 0.16 + 0.84 * smoothstep(-0.26, 0.56, NdotL);
  surface += vec3(0.95, 0.78, 0.58) * fresnel * sunRim * 0.55;

  gl_FragColor = vec4(surface, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Saturn: silky champagne-gold & buttercream atmospheric bands, subtle polar hood,
 * and real-time geometric ring shadows cast directly onto Saturn's sunlit cloud deck.
 */
export const saturnFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uLocalSunDir;
uniform float uTime;
uniform float uPlanetRadius;
uniform float uRingInner;
uniform float uRingOuter;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${gasNoiseChunk}

float sampleRingOpacity(float rNorm) {
  // C ring (faint crepe) -> bright B ring -> Cassini Division gap -> luminous A ring
  float cRing = smoothstep(0.0, 0.16, rNorm) * (1.0 - smoothstep(0.18, 0.25, rNorm)) * 0.34;
  float bRing = smoothstep(0.19, 0.24, rNorm) * (1.0 - smoothstep(0.55, 0.58, rNorm)) * 0.92;
  float aRing = smoothstep(0.635, 0.66, rNorm) * (1.0 - smoothstep(0.95, 1.0, rNorm)) * 0.72;
  float ringlets = 0.82 + 0.18 * sin(rNorm * 145.0) * cos(rNorm * 58.0);
  return clamp((cRing + bRing + aRing) * ringlets, 0.0, 0.92);
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float lat = vLocalPos.y;
  float lon = atan(vLocalPos.z, vLocalPos.x);

  vec3 flowCoord = vec3(
    cos(lon + uTime * 0.02) * 2.2,
    lat * 9.0,
    sin(lon + uTime * 0.02) * 2.2
  );
  float mist = fbm4(flowCoord) * 0.055;
  float warpedLat = lat + mist;

  // Silky understated Saturnian champagne-cream, butterscotch, and soft taupe bands
  float b1 = 0.5 + 0.5 * sin(warpedLat * 18.0 + 0.4);
  float b2 = 0.5 + 0.5 * cos(warpedLat * 8.5);
  float bandMix = smoothstep(0.14, 0.86, b1 * 0.58 + b2 * 0.42);

  vec3 creamGold = vec3(0.95, 0.87, 0.68);
  vec3 honeySand = vec3(0.82, 0.69, 0.47);
  vec3 softTaupe = vec3(0.62, 0.54, 0.40);

  vec3 albedo = mix(softTaupe, honeySand, smoothstep(0.15, 0.58, bandMix));
  albedo = mix(albedo, creamGold, smoothstep(0.52, 0.92, bandMix));

  // Subtle cool sage-slate polar cap
  float pole = smoothstep(0.74, 0.96, abs(lat));
  albedo = mix(albedo, vec3(0.46, 0.52, 0.54), pole * 0.52);

  // Real-time ray-plane intersection casting Saturn's ring shadows onto its cloud tops
  float ringShadow = 0.0;
  vec3 localSurfacePos = vLocalPos * uPlanetRadius;
  vec3 localL = normalize(uLocalSunDir);
  if (abs(localL.y) > 0.001) {
    float tHit = -localSurfacePos.y / localL.y;
    if (tHit > 0.0) {
      vec3 hit = localSurfacePos + localL * tHit;
      float hitR = length(hit.xz);
      if (hitR > uRingInner && hitR < uRingOuter) {
        float rNorm = (hitR - uRingInner) / (uRingOuter - uRingInner);
        ringShadow = sampleRingOpacity(rNorm) * 0.72;
      }
    }
  }

  float NdotL = dot(N, L);
  float directLit = max(NdotL, 0.0) * (1.0 - ringShadow);
  float wrapLit = max((NdotL + 0.14) / 1.14, 0.0) * (1.0 - ringShadow * 0.55);

  vec3 surface = albedo * (vec3(0.018, 0.018, 0.025) + vec3(1.08, 1.04, 0.96) * (directLit * 1.24 + wrapLit * 0.16));

  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 3.2);
  float sunRim = 0.16 + 0.84 * smoothstep(-0.26, 0.55, NdotL);
  surface += vec3(0.96, 0.86, 0.64) * fresnel * sunRim * 0.52;

  gl_FragColor = vec4(surface, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const saturnRingVertexShader = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPosition;

void main() {
  vLocalPos = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

/**
 * Saturn's Multi-Band Ring System: icy C/B/A bands, crisp dark Cassini Division & Encke gap,
 * micro-ringlet shimmer, and real-time curved planetary shadow cast by Saturn onto its rings.
 */
export const saturnRingFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform float uRingInner;
uniform float uRingOuter;

varying vec3 vLocalPos;
varying vec3 vWorldPosition;

void main() {
  // RingGeometry lies in local XY plane before X-rotation; radial distance is length(vLocalPos.xy)
  float r = length(vLocalPos.xy);
  float rNorm = clamp((r - uRingInner) / (uRingOuter - uRingInner), 0.0, 1.0);

  // Authentic concentric ring structure
  float innerSoft = smoothstep(0.0, 0.04, rNorm);
  float outerSoft = 1.0 - smoothstep(0.96, 1.0, rNorm);

  // C ring (translucent dusty inner band)
  float cRing = smoothstep(0.0, 0.08, rNorm) * (1.0 - smoothstep(0.18, 0.22, rNorm)) * 0.30;
  // B ring (brightest, densest icy main ring)
  float bRing = smoothstep(0.19, 0.23, rNorm) * (1.0 - smoothstep(0.555, 0.578, rNorm)) * 0.90;
  // Cassini Division (sharp dark gap at 0.578..0.635)
  // A ring (luminous outer band with delicate Encke gap near 0.875)
  float aRing = smoothstep(0.635, 0.655, rNorm) * (1.0 - smoothstep(0.96, 1.0, rNorm)) * 0.72;
  float enckeGap = 1.0 - smoothstep(0.862, 0.872, rNorm) * (1.0 - smoothstep(0.878, 0.888, rNorm)) * 0.78;

  // Fine concentric micro-ringlets
  float fineBands = 0.78
                  + 0.12 * sin(rNorm * 165.0)
                  + 0.06 * cos(rNorm * 340.0 + 1.2)
                  + 0.04 * sin(rNorm * 62.0);

  float density = clamp((cRing + bRing + aRing * enckeGap) * fineBands * innerSoft * outerSoft, 0.0, 0.92);
  if (density < 0.02) discard;

  // Warm icy champagne-gold coloration varying across C, B, and A rings
  vec3 cCol = vec3(0.56, 0.51, 0.44);
  vec3 bCol = vec3(0.95, 0.88, 0.74);
  vec3 aCol = vec3(0.84, 0.78, 0.68);
  vec3 ringAlbedo = mix(cCol, bCol, smoothstep(0.14, 0.26, rNorm));
  ringAlbedo = mix(ringAlbedo, aCol, smoothstep(0.60, 0.68, rNorm));
  ringAlbedo *= (0.86 + 0.22 * sin(rNorm * 95.0));

  // Real-time curved sphere shadow cast by Saturn onto the night-side arc of its rings
  vec3 L = normalize(uSunDir);
  vec3 rel = vWorldPosition - uPlanetCenter;
  float projAlongSun = dot(rel, L);
  float planetShadow = 0.0;
  if (projAlongSun < 0.0) {
    vec3 perp = rel - L * projAlongSun;
    float perpDist = length(perp);
    planetShadow = 1.0 - smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.03, perpDist);
  }

  vec3 litColor = ringAlbedo * (0.045 + (1.0 - planetShadow * 0.92) * 1.18);
  gl_FragColor = vec4(litColor, density);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Uranus: serene aquamarine-cyan methane ice giant with delicate pale polar hood,
 * whisper-soft banded haze, and crisp icy atmospheric rim scatter.
 */
export const uranusFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${gasNoiseChunk}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float lat = vLocalPos.y;
  float lon = atan(vLocalPos.z, vLocalPos.x);

  float drift = sin(lat * 8.0) * 0.14 + uTime * 0.018;
  vec3 flowCoord = vec3(
    cos(lon + drift) * 2.1,
    lat * 6.0,
    sin(lon + drift) * 2.1
  );

  float haze = fbm4(flowCoord);
  float fine = fbm4(flowCoord * 2.3 + vec3(0.0, uTime * 0.012, 0.0));
  float warpedLat = lat + (haze - 0.5) * 0.08;

  // Subtle icy aquamarine zonal strata + bright misty polar collar
  float softBand = 0.5 + 0.5 * sin(warpedLat * 13.0);
  float midBand = 0.5 + 0.5 * cos(warpedLat * 6.5 - 0.4);

  vec3 deepCyan = vec3(0.35, 0.72, 0.80);
  vec3 paleAqua = vec3(0.56, 0.87, 0.92);
  vec3 polarMist = vec3(0.76, 0.94, 0.97);

  vec3 albedo = mix(deepCyan, paleAqua, smoothstep(0.2, 0.85, softBand * 0.55 + midBand * 0.45));
  albedo = mix(albedo, polarMist, smoothstep(0.58, 0.94, abs(lat) + (fine - 0.5) * 0.06) * 0.55);
  albedo *= (0.94 + 0.10 * fine);

  float NdotL = dot(N, L);
  float directLit = max(NdotL, 0.0);
  float wrapLit = max((NdotL + 0.16) / 1.16, 0.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

  vec3 dayColor = albedo * (0.06 + pow(wrapLit, 0.92) * 1.18);
  vec3 scatterRim = vec3(0.55, 0.92, 0.98) * fresnel * (0.14 + directLit * 0.62);
  vec3 nightAmbient = albedo * 0.04;

  vec3 color = dayColor + scatterRim + nightAmbient * (1.0 - directLit);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Uranus faint dusty-icy rings: slender translucent ringlets with bright narrow Epsilon outer band.
 */
export const uranusRingFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;
uniform float uRingInner;
uniform float uRingOuter;

varying vec3 vLocalPos;
varying vec3 vWorldPosition;

void main() {
  float r = length(vLocalPos.xy);
  float rNorm = clamp((r - uRingInner) / (uRingOuter - uRingInner), 0.0, 1.0);

  float innerSoft = smoothstep(0.0, 0.08, rNorm);
  float outerSoft = 1.0 - smoothstep(0.94, 1.0, rNorm);

  // Subtle inner ringlets (6, 5, 4, alpha, beta, eta, gamma, delta) + brighter outer Epsilon ring
  float innerBands = (0.5 + 0.5 * sin(rNorm * 58.0)) * (1.0 - smoothstep(0.62, 0.72, rNorm)) * 0.24;
  float epsilonRing = smoothstep(0.79, 0.84, rNorm) * (1.0 - smoothstep(0.90, 0.95, rNorm)) * 0.56;
  float dustSheet = 0.06 * sin(rNorm * 3.14159265);

  float density = clamp((innerBands + epsilonRing + dustSheet) * innerSoft * outerSoft, 0.0, 0.62);
  if (density < 0.015) discard;

  vec3 ringAlbedo = mix(vec3(0.46, 0.66, 0.74), vec3(0.76, 0.92, 0.97), smoothstep(0.65, 0.88, rNorm));

  vec3 L = normalize(uSunDir);
  vec3 rel = vWorldPosition - uPlanetCenter;
  float projAlongSun = dot(rel, L);
  float planetShadow = 0.0;
  if (projAlongSun < 0.0) {
    vec3 perp = rel - L * projAlongSun;
    float perpDist = length(perp);
    planetShadow = 1.0 - smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.04, perpDist);
  }

  vec3 litColor = ringAlbedo * (0.06 + (1.0 - planetShadow * 0.90) * 1.12);
  gl_FragColor = vec4(litColor, density);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Neptune: deep cobalt-sapphire ice giant with supersonic zonal winds,
 * luminous white methane cirrus streaks, and the iconic Great Dark Spot.
 */
export const neptuneFragmentShader = /* glsl */ `
uniform vec3 uSunDir;
uniform float uTime;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

${gasNoiseChunk}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  vec3 L = normalize(uSunDir);

  float lat = vLocalPos.y;
  float lon = atan(vLocalPos.z, vLocalPos.x);

  // Fast zonal wind shear across deep methane bands
  float windShear = sin(lat * 11.0) * 0.24 - uTime * 0.032;
  vec3 flowCoord = vec3(
    cos(lon + windShear) * 2.6,
    lat * 7.8,
    sin(lon + windShear) * 2.6
  );

  float turb = fbm4(flowCoord + vec3(fbm4(flowCoord * 1.3), 0.0, 0.0) * 0.62);
  float streaks = fbm4(vec3(cos(lon * 2.0 + windShear) * 3.8, lat * 18.0, sin(lon * 2.0 + windShear) * 3.8));
  float warpedLat = lat + (turb - 0.5) * 0.11;

  float band1 = 0.5 + 0.5 * sin(warpedLat * 16.0);
  float band2 = 0.5 + 0.5 * cos(warpedLat * 8.0 + 0.5);
  float bandMix = smoothstep(0.18, 0.84, band1 * 0.6 + band2 * 0.4);

  vec3 abyssBlue = vec3(0.08, 0.20, 0.56);
  vec3 cobaltBlue = vec3(0.16, 0.38, 0.82);
  vec3 azureBand = vec3(0.28, 0.56, 0.94);

  vec3 albedo = mix(abyssBlue, cobaltBlue, smoothstep(0.15, 0.65, bandMix));
  albedo = mix(albedo, azureBand, smoothstep(0.55, 0.95, bandMix) * 0.72);

  // Great Dark Spot anticyclonic storm in southern mid-latitudes
  float dLon = mod(lon - 0.95 + 3.14159265, 6.2831853) - 3.14159265;
  vec2 gdsDelta = vec2(dLon / 0.34, (lat + 0.30) / 0.15);
  float gdsDist = length(gdsDelta);
  float gdsCore = 1.0 - smoothstep(0.42, 0.95, gdsDist);
  float gdsCompanion = smoothstep(0.70, 0.95, gdsDist) * (1.0 - smoothstep(0.95, 1.28, gdsDist)) * smoothstep(-0.1, 0.5, -gdsDelta.y);

  albedo = mix(albedo, vec3(0.04, 0.10, 0.34), gdsCore * 0.85);
  albedo = mix(albedo, vec3(0.78, 0.90, 1.0), gdsCompanion * 0.68);

  // High-altitude bright white methane cirrus streaks
  float cirrus = smoothstep(0.70, 0.88, streaks) * (1.0 - smoothstep(0.55, 0.92, abs(lat)));
  albedo = mix(albedo, vec3(0.76, 0.89, 1.0), cirrus * 0.58);

  float NdotL = dot(N, L);
  float directLit = max(NdotL, 0.0);
  float wrapLit = max((NdotL + 0.14) / 1.14, 0.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

  vec3 dayColor = albedo * (0.055 + pow(wrapLit, 0.92) * 1.24);
  vec3 scatterRim = vec3(0.32, 0.66, 1.0) * fresnel * (0.16 + directLit * 0.72);
  vec3 nightAmbient = albedo * 0.04;

  vec3 color = dayColor + scatterRim + nightAmbient * (1.0 - directLit);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

