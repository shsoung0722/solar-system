/**
 * Pure geographic data & procedural elevation/biome evaluator for a recognizable,
 * zero-seam equirectangular Earth texture (longitude -180..+180, latitude -90..+90).
 */

type LonLat = readonly [number, number];

// Simplified yet clearly recognizable continental & major island polygons [lon, lat]
const LAND_POLYGONS: readonly (readonly LonLat[])[] = [
  // North America
  [
    [-168, 66], [-156, 71], [-136, 69], [-112, 68], [-94, 69], [-80, 62],
    [-64, 60], [-55, 52], [-66, 44], [-70, 41], [-75, 35], [-81, 30],
    [-81, 25], [-84, 30], [-90, 29], [-97, 26], [-96, 19], [-88, 21],
    [-84, 15], [-82, 9], [-78, 8], [-84, 10], [-92, 15], [-105, 20],
    [-110, 24], [-115, 32], [-122, 37], [-124, 48], [-136, 58], [-152, 60],
    [-162, 56], [-166, 61],
  ],
  // Greenland
  [
    [-52, 60], [-42, 60], [-22, 70], [-18, 81], [-45, 83], [-68, 77], [-58, 68],
  ],
  // South America
  [
    [-78, 9], [-72, 11], [-62, 10], [-50, 1], [-35, -6], [-38, -14],
    [-41, -22], [-48, -28], [-54, -35], [-62, -40], [-66, -50], [-69, -55],
    [-74, -52], [-73, -40], [-71, -30], [-71, -18], [-81, -5], [-79, 2],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 44], [-4, 48], [2, 51], [8, 54], [10, 58],
    [5, 61], [15, 68], [28, 71], [42, 67], [58, 69], [60, 58], [46, 46],
    [36, 45], [28, 41], [23, 37], [18, 40], [15, 38], [10, 44], [5, 43],
    [0, 39], [-5, 36],
  ],
  // UK & Ireland
  [
    [-6, 50], [1, 51], [1, 53], [-2, 58], [-6, 58], [-8, 54], [-9, 51],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 36], [10, 37], [12, 33], [24, 32], [33, 31],
    [40, 18], [44, 12], [51, 12], [47, 4], [41, -2], [40, -14], [35, -24],
    [28, -33], [19, -35], [14, -22], [12, -8], [9, 4], [2, 6], [-8, 5],
    [-16, 11],
  ],
  // Madagascar
  [
    [44, -25], [47, -25], [50, -15], [49, -12], [45, -18],
  ],
  // Asia (including Arabian Peninsula, India, Indochina, China, Korea, Siberia)
  [
    [35, 31], [44, 13], [54, 17], [59, 22], [51, 26], [50, 30], [58, 25],
    [67, 25], [73, 19], [77, 8], [82, 16], [89, 22], [96, 16], [100, 13],
    [104, 2], [102, 12], [109, 12], [108, 21], [116, 22], [122, 31],
    [120, 37], [124, 40], [126, 35], [129, 35], [129, 39], [132, 43],
    [140, 52], [142, 60], [160, 62], [176, 66], [162, 70], [135, 72],
    [104, 76], [76, 72], [60, 69], [56, 56], [46, 46], [36, 41], [35, 36],
  ],
  // Japan
  [
    [130, 31], [132, 33], [136, 34], [140, 36], [142, 41], [145, 44],
    [141, 45], [139, 39], [135, 36], [130, 33],
  ],
  // Indonesia / Borneo / Sumatra / New Guinea
  [
    [95, 5], [104, -6], [114, -8], [118, -3], [118, 5], [111, 2], [103, 1],
  ],
  [
    [132, -2], [141, -3], [150, -9], [146, -10], [138, -7], [131, -4],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [137, -15], [142, -11], [146, -18],
    [153, -27], [150, -37], [141, -38], [134, -33], [124, -34], [115, -34],
    [113, -26],
  ],
  // New Zealand
  [
    [167, -46], [171, -44], [174, -41], [178, -37], [174, -35], [172, -41],
    [166, -45],
  ],
  // Antarctica
  [
    [-180, -72], [-140, -73], [-95, -72], [-60, -64], [-40, -73], [0, -70],
    [45, -68], [90, -67], [140, -67], [170, -72], [180, -72], [180, -90],
    [-180, -90],
  ],
];

// Major global metropolitan clusters for realistic night-side city lights [lon, lat, radiusDeg, intensity]
export const CITY_LIGHT_HUBS: readonly (readonly [number, number, number, number])[] = [
  // East Asia (Korea, Japan, China, Taiwan)
  [127.0, 37.5, 4.2, 1.0],
  [139.7, 35.7, 4.5, 1.0],
  [135.5, 34.7, 3.6, 0.9],
  [121.5, 31.2, 5.5, 1.0],
  [116.4, 39.9, 5.2, 0.95],
  [113.3, 23.1, 4.8, 0.95],
  [121.5, 25.0, 2.8, 0.85],
  // South & Southeast Asia
  [77.2, 28.6, 5.8, 0.95],
  [72.9, 19.1, 4.8, 0.9],
  [88.4, 22.6, 4.5, 0.85],
  [100.5, 13.7, 3.5, 0.8],
  [103.8, 1.3, 3.2, 0.85],
  [106.8, -6.2, 4.2, 0.8],
  // Europe & Middle East
  [-0.1, 51.5, 4.8, 1.0],
  [2.3, 48.9, 4.8, 0.95],
  [9.2, 45.5, 4.5, 0.95],
  [13.4, 52.5, 5.2, 0.9],
  [-3.7, 40.4, 4.2, 0.85],
  [37.6, 55.8, 5.0, 0.9],
  [29.0, 41.0, 4.0, 0.9],
  [31.2, 30.0, 3.8, 0.95],
  [55.3, 25.2, 3.6, 0.85],
  // North America
  [-74.0, 40.7, 6.0, 1.0],
  [-87.6, 41.9, 5.5, 0.95],
  [-118.2, 34.0, 5.0, 0.95],
  [-122.4, 37.8, 4.0, 0.88],
  [-95.4, 29.8, 5.2, 0.9],
  [-99.1, 19.4, 4.2, 0.9],
  [-79.4, 43.7, 4.2, 0.85],
  // South America
  [-46.6, -23.5, 4.8, 0.95],
  [-58.4, -34.6, 4.0, 0.85],
  [-74.1, 4.6, 3.5, 0.75],
  // Africa & Oceania
  [28.0, -26.2, 3.6, 0.8],
  [3.4, 6.5, 3.5, 0.75],
  [151.2, -33.9, 3.8, 0.85],
  [145.0, -37.8, 3.2, 0.8],
];

// Fast deterministic 3D value noise for seamless spherical coastline & biome detail
function hash3(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

export function noise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;

  return nxy0 + (nxy1 - nxy0) * uz;
}

export function fbm3D(x: number, y: number, z: number, octaves: number = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3D(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum / norm;
}

function pointInPolygon(lon: number, lat: number, poly: readonly LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];

    const intersects =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Returns whether the given (lon, lat) coordinate lies on Earth's continental landmass.
 */
export function isLandCoordinate(lon: number, lat: number): boolean {
  for (let i = 0; i < LAND_POLYGONS.length; i++) {
    if (pointInPolygon(lon, lat, LAND_POLYGONS[i])) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates seamless coastal perturbation + land mask at (lon, lat) using 3D spherical
 * noise so the -180/+180 longitude seam is completely invisible.
 */
export function sampleLandMask(lon: number, lat: number): number {
  const radLon = (lon * Math.PI) / 180;
  const radLat = (lat * Math.PI) / 180;
  const cosLat = Math.cos(radLat);
  const sx = cosLat * Math.cos(radLon);
  const sy = Math.sin(radLat);
  const sz = cosLat * Math.sin(radLon);

  // Organic coastline jitter (in degrees)
  const jitterLon = (fbm3D(sx * 4.5 + 1.2, sy * 4.5, sz * 4.5, 3) - 0.5) * 6.5;
  const jitterLat = (fbm3D(sx * 4.5, sy * 4.5 + 3.7, sz * 4.5, 3) - 0.5) * 4.8;

  const pLon = Math.max(-179.9, Math.min(179.9, lon + jitterLon));
  const pLat = Math.max(-89.9, Math.min(89.9, lat + jitterLat));

  return isLandCoordinate(pLon, pLat) ? 1 : 0;
}

export function sampleCityLight(lon: number, lat: number, detailNoise: number): number {
  let glow = 0;
  for (let i = 0; i < CITY_LIGHT_HUBS.length; i++) {
    const [hLon, hLat, radius, intensity] = CITY_LIGHT_HUBS[i];
    const dLat = lat - hLat;
    if (Math.abs(dLat) > radius * 1.4) continue;
    let dLon = lon - hLon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    if (Math.abs(dLon) > radius * 1.6) continue;

    const d = Math.hypot(dLon * Math.cos((lat * Math.PI) / 180), dLat);
    if (d < radius) {
      const falloff = 1 - d / radius;
      const cluster = falloff * falloff * intensity;
      if (cluster > glow) glow = cluster;
    }
  }
  if (glow <= 0.01) return 0;
  // Break into realistic metropolitan sparkle clusters
  const sparkle = Math.max(0, (detailNoise - 0.32) * 1.65);
  return Math.min(1, glow * (0.45 + sparkle * 0.9));
}
