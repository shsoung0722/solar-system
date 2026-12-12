import * as THREE from 'three';
import {
  fbm3D,
  sampleCityLight,
  sampleLandMask,
} from './earthGeography';

export interface EarthTextureBundle {
  dayMap: THREE.CanvasTexture;
  dataMap: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates high-resolution, zero-seam equirectangular Earth textures:
 * - dayMap (SRGB): continents, deserts, forests, mountain snow, polar ice, ocean bathymetry
 * - dataMap (Linear): R = landMask (0 ocean, 1 land), G = mountain elevation, B = night city lights
 * - cloudMap (SRGB): swirling global cyclones, ITCZ cloud bands, and mid-latitude weather fronts
 */
export function createEarthTextureBundle(
  maxAnisotropy: number = 8,
): EarthTextureBundle {
  const width = 1024;
  const height = 512;

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = width;
  dayCanvas.height = height;
  const dayCtx = dayCanvas.getContext('2d')!;
  const dayImg = dayCtx.createImageData(width, height);

  const dataCanvas = document.createElement('canvas');
  dataCanvas.width = width;
  dataCanvas.height = height;
  const dataCtx = dataCanvas.getContext('2d')!;
  const dataImg = dataCtx.createImageData(width, height);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = width;
  cloudCanvas.height = height;
  const cloudCtx = cloudCanvas.getContext('2d')!;
  const cloudImg = cloudCtx.createImageData(width, height);

  // Precompute raw land grid for fast coastal shelf blurring
  const rawLand = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const lat = 90 - ((y + 0.5) / height) * 180;
    for (let x = 0; x < width; x++) {
      const lon = ((x + 0.5) / width) * 360 - 180;
      rawLand[y * width + x] = sampleLandMask(lon, lat);
    }
  }

  for (let y = 0; y < height; y++) {
    const lat = 90 - ((y + 0.5) / height) * 180;
    const absLat = Math.abs(lat);
    const radLat = (lat * Math.PI) / 180;
    const cosLat = Math.cos(radLat);
    const sinLat = Math.sin(radLat);

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p4 = idx * 4;
      const lon = ((x + 0.5) / width) * 360 - 180;
      const radLon = (lon * Math.PI) / 180;

      // Seamless 3D unit sphere coordinate for zero-seam procedural detail
      const sx = cosLat * Math.cos(radLon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(radLon);

      // Soften coastal edges & detect shallow continental shelf
      let neighborLand = 0;
      const xm1 = (x - 1 + width) % width;
      const xp1 = (x + 1) % width;
      const ym1 = Math.max(0, y - 1);
      const yp1 = Math.min(height - 1, y + 1);
      neighborLand += rawLand[y * width + xm1];
      neighborLand += rawLand[y * width + xp1];
      neighborLand += rawLand[ym1 * width + x];
      neighborLand += rawLand[yp1 * width + x];
      neighborLand += rawLand[idx] * 2;
      const landFactor = neighborLand / 6;
      const isLand = landFactor >= 0.45;

      // Wider coastal proximity check for turquoise shallow water shelves
      const xFarL = (x - 4 + width) % width;
      const xFarR = (x + 4) % width;
      const yFarU = Math.max(0, y - 4);
      const yFarD = Math.min(height - 1, y + 4);
      const shelfSignal =
        (rawLand[y * width + xFarL] +
          rawLand[y * width + xFarR] +
          rawLand[yFarU * width + x] +
          rawLand[yFarD * width + x]) *
        0.25;

      const elevNoise = fbm3D(sx * 5.2 + 4.1, sy * 5.2 - 1.3, sz * 5.2 + 2.7, 4);
      const detailNoise = fbm3D(sx * 16.0, sy * 16.0, sz * 16.0, 3);
      const moistureNoise = fbm3D(sx * 3.1 - 5.2, sy * 3.1 + 2.4, sz * 3.1, 3);

      let r = 0;
      let g = 0;
      let b = 0;
      let elevationByte = 0;
      let cityByte = 0;

      // Polar ice caps
      const polarThreshold = 73 + (elevNoise - 0.5) * 9;
      const isPolarIce = absLat > polarThreshold;

      if (isLand || (isPolarIce && lat < -66)) {
        const elev = Math.min(1, Math.max(0, elevNoise * 0.72 + detailNoise * 0.28));
        elevationByte = Math.round(elev * 255);

        // Smooth organic desert biomes (zero hard rectangular boundaries)
        const desertBand = Math.exp(-Math.pow((absLat - 25) / 11.5, 2));
        const arid = desertBand * (1.05 - moistureNoise * 0.9);
        const saharaGaussian =
          0.62 *
          Math.exp(
            -Math.pow((lat - 23.5) / 9.5, 2) - Math.pow((lon - 19.0) / 31.0, 2),
          );
        const arabiaGaussian =
          0.55 *
          Math.exp(
            -Math.pow((lat - 23.0) / 8.5, 2) - Math.pow((lon - 47.0) / 14.0, 2),
          );
        const outbackGaussian =
          0.55 *
          Math.exp(
            -Math.pow((lat + 24.5) / 7.5, 2) - Math.pow((lon - 131.0) / 15.0, 2),
          );
        const gobiGaussian =
          0.42 *
          Math.exp(
            -Math.pow((lat - 41.0) / 6.5, 2) - Math.pow((lon - 96.0) / 16.0, 2),
          );
        const desertNoiseMod = 0.72 + elevNoise * 0.56;
        const desertMix = Math.min(
          1,
          Math.max(
            0,
            (arid +
              saharaGaussian +
              arabiaGaussian +
              outbackGaussian +
              gobiGaussian) *
              desertNoiseMod -
              0.28,
          ),
        );

        // Base lush forest / emerald temperate green
        let lr = 34 + detailNoise * 32;
        let lg = 104 + moistureNoise * 52 + detailNoise * 24;
        let lb = 48 + detailNoise * 20;

        // Blend warm sandy desert ochre
        lr = lr * (1 - desertMix) + (206 + detailNoise * 34) * desertMix;
        lg = lg * (1 - desertMix) + (174 + detailNoise * 28) * desertMix;
        lb = lb * (1 - desertMix) + (120 + detailNoise * 22) * desertMix;

        // High mountain rock & snow peaks
        if (elev > 0.64) {
          const m = Math.min(1, (elev - 0.64) / 0.24);
          lr = lr * (1 - m) + 150 * m;
          lg = lg * (1 - m) + 146 * m;
          lb = lb * (1 - m) + 140 * m;
        }
        if (elev > 0.79 || isPolarIce) {
          const snow = isPolarIce ? 0.92 : Math.min(1, (elev - 0.79) / 0.14);
          lr = lr * (1 - snow) + 236 * snow;
          lg = lg * (1 - snow) + 244 * snow;
          lb = lb * (1 - snow) + 252 * snow;
        }

        r = lr;
        g = lg;
        b = lb;

        // Night-side city light clusters on non-polar land
        if (!isPolarIce) {
          const cityVal = sampleCityLight(lon, lat, detailNoise);
          cityByte = Math.round(cityVal * 255);
        }
      } else {
        // Vibrant Blue Marble ocean bathymetry with luminous turquoise continental shelves
        const bathy = elevNoise * 0.65 + detailNoise * 0.35;
        const shelf = Math.min(1, shelfSignal * 1.25 + landFactor * 0.85);

        r = 10 + bathy * 16 + shelf * 20;
        g = 44 + bathy * 54 + shelf * 88;
        b = 112 + bathy * 74 + shelf * 72;

        // Subtle arctic sea ice fringe
        if (absLat > 78 + (elevNoise - 0.5) * 6) {
          r = 224;
          g = 238;
          b = 250;
        }
      }

      dayImg.data[p4] = Math.min(255, Math.max(0, Math.round(r)));
      dayImg.data[p4 + 1] = Math.min(255, Math.max(0, Math.round(g)));
      dayImg.data[p4 + 2] = Math.min(255, Math.max(0, Math.round(b)));
      dayImg.data[p4 + 3] = 255;

      // Data map: R = landMask, G = elevation, B = cityLights
      dataImg.data[p4] = Math.round(landFactor * 255);
      dataImg.data[p4 + 1] = elevationByte;
      dataImg.data[p4 + 2] = cityByte;
      dataImg.data[p4 + 3] = 255;

      // Swirling atmospheric cloud bands (domain-warped 3D spherical fBm)
      const warpX = fbm3D(sx * 2.6 + 8.3, sy * 3.8, sz * 2.6, 3) - 0.5;
      const warpZ = fbm3D(sx * 2.6, sy * 3.8 - 4.1, sz * 2.6 + 6.2, 3) - 0.5;
      const swirl = Math.sin(radLat * 4.5) * 0.38;
      const cBase = fbm3D(
        sx * 3.6 + warpX * 1.75 + swirl,
        sy * 5.0,
        sz * 3.6 + warpZ * 1.75,
        4,
      );
      const cFine = fbm3D(sx * 11.5 - warpZ, sy * 11.5, sz * 11.5 + warpX, 3);
      const cloudDensity = cBase * 0.72 + cFine * 0.28;
      // Crisp, photogenic swirling weather fronts without obscuring continents
      const cloudAlpha = Math.min(
        1,
        Math.max(0, (cloudDensity - 0.495) / 0.27),
      );
      const cloudByte = Math.round(Math.pow(cloudAlpha, 1.55) * 242);

      cloudImg.data[p4] = 248;
      cloudImg.data[p4 + 1] = 251;
      cloudImg.data[p4 + 2] = 255;
      cloudImg.data[p4 + 3] = cloudByte;
    }
  }

  dayCtx.putImageData(dayImg, 0, 0);
  dataCtx.putImageData(dataImg, 0, 0);
  cloudCtx.putImageData(cloudImg, 0, 0);

  const configureTexture = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 16);
    tex.needsUpdate = true;
    return tex;
  };

  const dayMap = configureTexture(dayCanvas, true);
  const dataMap = configureTexture(dataCanvas, false);
  const cloudMap = configureTexture(cloudCanvas, true);

  return {
    dayMap,
    dataMap,
    cloudMap,
    dispose: () => {
      dayMap.dispose();
      dataMap.dispose();
      cloudMap.dispose();
    },
  };
}
