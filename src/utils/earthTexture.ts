import * as THREE from 'three';
import { fbm3D, sampleLandMask } from './earthGeography';

export interface EarthTextureBundle {
  dayMap: THREE.CanvasTexture;
  dataMap: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a fast, lightweight procedural equirectangular Earth fallback (256x128)
 * so first paint is never empty while high-resolution WebP satellite maps load (~100ms).
 * Keeps startup main-thread work under ~10ms instead of blocking on 524k pixels.
 */
export function createEarthTextureBundle(
  maxAnisotropy: number = 8,
): EarthTextureBundle {
  const width = 256;
  const height = 128;

  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = width;
  dayCanvas.height = height;
  const dayCtx = dayCanvas.getContext('2d')!;
  const dayImg = dayCtx.createImageData(width, height);

  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = width;
  cloudCanvas.height = height;
  const cloudCtx = cloudCanvas.getContext('2d')!;
  const cloudImg = cloudCtx.createImageData(width, height);

  // Tiny 1x1 placeholder preserves EarthTextureBundle contract at zero CPU/VRAM cost
  const dataCanvas = document.createElement('canvas');
  dataCanvas.width = 1;
  dataCanvas.height = 1;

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
      const lon = ((x + 0.5) / width) * 360 - 180;
      const radLon = (lon * Math.PI) / 180;
      const idx = y * width + x;
      const p4 = idx * 4;

      const sx = cosLat * Math.cos(radLon);
      const sy = sinLat;
      const sz = cosLat * Math.sin(radLon);

      const land = rawLand[idx] > 0;
      const elev = fbm3D(sx * 4.2 + 3.1, sy * 4.2, sz * 4.2 - 1.7, 2);

      let r = 14;
      let g = 52;
      let b = 128;

      if (land) {
        const isPolarIce =
          absLat > 72 + (elev - 0.5) * 6 ||
          (lat > 61 && lon > -55 && lon < -18);
        if (isPolarIce) {
          r = 236;
          g = 242;
          b = 248;
        } else if (absLat > 15 && absLat < 34 && lon > -17 && lon < 62) {
          r = 188 + elev * 24;
          g = 154 + elev * 20;
          b = 104 + elev * 16;
        } else {
          r = 46 + elev * 42;
          g = 102 + elev * 44;
          b = 48 + elev * 24;
        }
      } else {
        r = 12 + elev * 18;
        g = 48 + elev * 52;
        b = 118 + elev * 68;
      }

      dayImg.data[p4] = Math.min(255, Math.max(0, Math.round(r)));
      dayImg.data[p4 + 1] = Math.min(255, Math.max(0, Math.round(g)));
      dayImg.data[p4 + 2] = Math.min(255, Math.max(0, Math.round(b)));
      dayImg.data[p4 + 3] = 255;

      const swirl = Math.sin(radLat * 4.5) * 0.35;
      const cBase = fbm3D(sx * 3.4 + swirl, sy * 4.6, sz * 3.4, 2);
      const cloudAlpha = Math.min(1, Math.max(0, (cBase - 0.51) / 0.28));
      const cloudByte = Math.round(cloudAlpha * cloudAlpha * 220);

      cloudImg.data[p4] = 248;
      cloudImg.data[p4 + 1] = 251;
      cloudImg.data[p4 + 2] = 255;
      cloudImg.data[p4 + 3] = cloudByte;
    }
  }

  dayCtx.putImageData(dayImg, 0, 0);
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
