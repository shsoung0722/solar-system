import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RegisterBodyFn } from '../config/celestialBodies';
import { getThemeConfig } from '../config/themes';
import {
  earthAtmosphereFragmentShader,
  earthAtmosphereVertexShader,
  earthAuroraFragmentShader,
  earthAuroraVertexShader,
  earthCloudsFragmentShader,
  earthCloudsVertexShader,
  earthSurfaceFragmentShader,
  earthSurfaceVertexShader,
} from '../shaders/earthShader';
import {
  auraBackdropFragmentShader,
  auraBackdropVertexShader,
} from '../shaders/liquidBlobShader';
import {
  moonSurfaceFragmentShader,
  moonSurfaceVertexShader,
} from '../shaders/sunShader';
import {
  advanceOrbitAngle,
  computeSunDirectionFromPosition,
  EARTH_ORBIT_CONFIG,
  evaluateMoonOffset,
  evaluateOrbitPosition,
  MOON_ORBIT_CONFIG,
} from '../simulation/orbitalMechanics';
import { ThemeId } from '../types/scene';
import { createEarthTextureBundle } from '../utils/earthTexture';

interface EarthGlobeProps {
  theme: ThemeId;
  flowSpeed: number;
  orbitAngleRef: MutableRefObject<number>;
  onRegisterBody?: RegisterBodyFn;
}

const BASE_URL =
  (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ??
  '/';

const HIGH_RES_EARTH_ASSETS = {
  day: `${BASE_URL}src/assets/images/earth_day_satellite_1797012169882.jpg`,
  clouds: `${BASE_URL}src/assets/images/earth_clouds_satellite_1797012170226.jpg`,
  night: `${BASE_URL}src/assets/images/earth_night_satellite_1797012172214.jpg`,
} as const;

const THEME_EARTH_TINTS: Record<
  ThemeId,
  {
    atmo: string;
    accent: string;
    cityTint: string;
    cityTintMix: number;
  }
> = {
  aurora: {
    atmo: '#4da8ff',
    accent: '#3bf5d0',
    cityTint: '#ffd68a',
    cityTintMix: 0.14,
  },
  cyberpunk: {
    atmo: '#00e5ff',
    accent: '#ff3ca6',
    cityTint: '#ff66cc',
    cityTintMix: 0.58,
  },
  gold: {
    atmo: '#ffcb6b',
    accent: '#ff8a4c',
    cityTint: '#ffe89c',
    cityTintMix: 0.34,
  },
};

// Reusable scratch objects (zero per-frame GC allocations)
const _targetAtmo = new THREE.Color();
const _targetAccent = new THREE.Color();
const _targetCity = new THREE.Color();
const _targetPrimary = new THREE.Color();
const _targetSecondary = new THREE.Color();
const _earthPos = { x: 0, y: 0, z: 0 };
const _sunDir = { x: 1, y: 0, z: 0 };
const _moonOffset = { x: 0, y: 0, z: 0 };
const _moonWorldPos = { x: 0, y: 0, z: 0 };
const _moonSunDir = { x: 1, y: 0, z: 0 };

function createBlackPixelTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function configureSatelliteTexture(
  texture: THREE.Texture,
  maxAnisotropy: number,
  isColorData: boolean,
): THREE.Texture {
  texture.colorSpace = isColorData ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(maxAnisotropy, 16);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function EarthGlobe({
  theme,
  flowSpeed,
  orbitAngleRef,
  onRegisterBody,
}: EarthGlobeProps) {
  const { gl, invalidate } = useThree();
  const orbitGroupRef = useRef<THREE.Group>(null);
  const earthSpinRef = useRef<THREE.Mesh>(null);
  const cloudsSpinRef = useRef<THREE.Mesh>(null);
  const auroraNorthRef = useRef<THREE.Mesh>(null);
  const auroraSouthRef = useRef<THREE.Mesh>(null);
  const auraRef = useRef<THREE.Mesh>(null);
  const moonMeshRef = useRef<THREE.Mesh>(null);
  const moonAngleRef = useRef<number>(MOON_ORBIT_CONFIG.initialAngle);
  const simTimeRef = useRef(0);

  useEffect(() => {
    if (!onRegisterBody) return;
    if (orbitGroupRef.current) {
      onRegisterBody('earth', orbitGroupRef.current, 1.0);
    }
    if (moonMeshRef.current) {
      onRegisterBody('moon', moonMeshRef.current, 0.26);
    }
    return () => {
      onRegisterBody('earth', null, 1.0);
      onRegisterBody('moon', null, 0.26);
    };
  }, [onRegisterBody]);

  const initialTheme = useMemo(() => getThemeConfig('aurora'), []);
  const initialTint = THEME_EARTH_TINTS.aurora;

  // Compute exact initial orbital position & live sun direction so frame 0 is already physically accurate
  const initialPlacement = useMemo(() => {
    const pos = evaluateOrbitPosition(
      EARTH_ORBIT_CONFIG.initialAngle,
      EARTH_ORBIT_CONFIG,
    );
    const sunDir = computeSunDirectionFromPosition(pos);
    const moonOff = evaluateMoonOffset(
      MOON_ORBIT_CONFIG.initialAngle,
      MOON_ORBIT_CONFIG,
    );
    return { pos, sunDir, moonOff };
  }, []);

  // Immediate procedural fallback so first paint is never empty while HD satellite maps load
  const fallbackTextures = useMemo(
    () => createEarthTextureBundle(gl.capabilities.getMaxAnisotropy()),
    [gl],
  );
  const fallbackNightTexture = useMemo(() => createBlackPixelTexture(), []);

  // Proportioned high-density Earth + Moon geometry for the expanded inner solar system
  const surfaceGeometry = useMemo(
    () => new THREE.SphereGeometry(1.02, 128, 96),
    [],
  );
  const cloudGeometry = useMemo(
    () => new THREE.SphereGeometry(1.042, 96, 64),
    [],
  );
  const atmoGeometry = useMemo(
    () => new THREE.SphereGeometry(1.115, 96, 64),
    [],
  );
  const auroraGeometry = useMemo(
    () => new THREE.CylinderGeometry(0.40, 0.29, 0.15, 64, 8, true),
    [],
  );
  const auraGeometry = useMemo(() => new THREE.PlaneGeometry(4.0, 4.0), []);
  const moonGeometry = useMemo(
    () => new THREE.SphereGeometry(0.21, 48, 36),
    [],
  );
  const lunarRingGeometry = useMemo(
    () => new THREE.TorusGeometry(MOON_ORBIT_CONFIG.radius, 0.005, 8, 120),
    [],
  );

  const surfaceMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthSurfaceVertexShader,
        fragmentShader: earthSurfaceFragmentShader,
        uniforms: {
          uDayMap: { value: fallbackTextures.dayMap },
          uNightMap: { value: fallbackNightTexture },
          uCloudMap: { value: fallbackTextures.cloudMap },
          uCloudUvOffset: { value: 0 },
          uSunDir: {
            value: new THREE.Vector3(
              initialPlacement.sunDir.x,
              initialPlacement.sunDir.y,
              initialPlacement.sunDir.z,
            ),
          },
          uAtmoColor: { value: new THREE.Color(initialTint.atmo) },
          uAccentColor: { value: new THREE.Color(initialTint.accent) },
          uCityTint: { value: new THREE.Color(initialTint.cityTint) },
          uCityTintMix: { value: initialTint.cityTintMix },
          uTime: { value: 0 },
        },
      }),
    [fallbackTextures, fallbackNightTexture, initialTint, initialPlacement],
  );

  const cloudMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthCloudsVertexShader,
        fragmentShader: earthCloudsFragmentShader,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uCloudMap: { value: fallbackTextures.cloudMap },
          uSunDir: {
            value: new THREE.Vector3(
              initialPlacement.sunDir.x,
              initialPlacement.sunDir.y,
              initialPlacement.sunDir.z,
            ),
          },
          uAtmoColor: { value: new THREE.Color(initialTint.atmo) },
          uAccentColor: { value: new THREE.Color(initialTint.accent) },
        },
      }),
    [fallbackTextures, initialTint, initialPlacement],
  );

  const atmoMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthAtmosphereVertexShader,
        fragmentShader: earthAtmosphereFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uSunDir: {
            value: new THREE.Vector3(
              initialPlacement.sunDir.x,
              initialPlacement.sunDir.y,
              initialPlacement.sunDir.z,
            ),
          },
          uAtmoColor: { value: new THREE.Color(initialTint.atmo) },
          uAccentColor: { value: new THREE.Color(initialTint.accent) },
        },
      }),
    [initialTint, initialPlacement],
  );

  const auroraMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: earthAuroraVertexShader,
        fragmentShader: earthAuroraFragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPrimaryColor: { value: new THREE.Color(initialTheme.primaryColor) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
        },
      }),
    [initialTheme],
  );

  const auraMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: auraBackdropVertexShader,
        fragmentShader: auraBackdropFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPrimaryColor: { value: new THREE.Color(initialTint.atmo) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
        },
      }),
    [initialTint, initialTheme],
  );

  const moonMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: moonSurfaceVertexShader,
        fragmentShader: moonSurfaceFragmentShader,
        uniforms: {
          uSunDir: {
            value: new THREE.Vector3(
              initialPlacement.sunDir.x,
              initialPlacement.sunDir.y,
              initialPlacement.sunDir.z,
            ),
          },
        },
      }),
    [initialPlacement],
  );

  const lunarRingMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#9ecbff',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  // Load high-resolution NASA Blue/Black Marble satellite textures and swap smoothly
  useEffect(() => {
    let disposed = false;
    const loadedTextures: THREE.Texture[] = [];
    const loader = new THREE.TextureLoader();
    const maxAnisotropy = gl.capabilities.getMaxAnisotropy();

    const loadMap = (
      url: string,
      isColorData: boolean,
      onReady: (tex: THREE.Texture) => void,
    ) => {
      loader.load(
        url,
        (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          configureSatelliteTexture(tex, maxAnisotropy, isColorData);
          loadedTextures.push(tex);
          onReady(tex);
          invalidate();
        },
        undefined,
        () => {
          // Graceful fallback already bound to procedural bundle
        },
      );
    };

    loadMap(HIGH_RES_EARTH_ASSETS.day, true, (tex) => {
      surfaceMaterial.uniforms.uDayMap.value = tex;
    });
    loadMap(HIGH_RES_EARTH_ASSETS.night, true, (tex) => {
      surfaceMaterial.uniforms.uNightMap.value = tex;
    });
    loadMap(HIGH_RES_EARTH_ASSETS.clouds, false, (tex) => {
      surfaceMaterial.uniforms.uCloudMap.value = tex;
      cloudMaterial.uniforms.uCloudMap.value = tex;
    });

    return () => {
      disposed = true;
      for (const tex of loadedTextures) {
        tex.dispose();
      }
    };
  }, [gl, invalidate, surfaceMaterial, cloudMaterial]);

  useEffect(() => {
    return () => {
      fallbackTextures.dispose();
      fallbackNightTexture.dispose();
      surfaceGeometry.dispose();
      cloudGeometry.dispose();
      atmoGeometry.dispose();
      auroraGeometry.dispose();
      auraGeometry.dispose();
      moonGeometry.dispose();
      lunarRingGeometry.dispose();
      surfaceMaterial.dispose();
      cloudMaterial.dispose();
      atmoMaterial.dispose();
      auroraMaterial.dispose();
      auraMaterial.dispose();
      moonMaterial.dispose();
      lunarRingMaterial.dispose();
    };
  }, [
    fallbackTextures,
    fallbackNightTexture,
    surfaceGeometry,
    cloudGeometry,
    atmoGeometry,
    auroraGeometry,
    auraGeometry,
    moonGeometry,
    lunarRingGeometry,
    surfaceMaterial,
    cloudMaterial,
    atmoMaterial,
    auroraMaterial,
    auraMaterial,
    moonMaterial,
    lunarRingMaterial,
  ]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const activeTheme = getThemeConfig(theme);
    const tint = THEME_EARTH_TINTS[theme] ?? THEME_EARTH_TINTS.aurora;

    simTimeRef.current += dt * (0.2 + flowSpeed * 0.8);
    const t = simTimeRef.current;
    const alpha = 1 - Math.exp(-5.0 * dt);

    // Advance Earth's heliocentric revolution around the Sun
    orbitAngleRef.current = advanceOrbitAngle(
      orbitAngleRef.current,
      dt,
      flowSpeed,
      EARTH_ORBIT_CONFIG.baseAngularSpeed,
    );
    evaluateOrbitPosition(orbitAngleRef.current, EARTH_ORBIT_CONFIG, _earthPos);
    computeSunDirectionFromPosition(_earthPos, _sunDir);

    if (orbitGroupRef.current) {
      orbitGroupRef.current.position.set(_earthPos.x, _earthPos.y, _earthPos.z);
    }

    // Advance Moon's inclined orbit around Earth with live solar phase lighting
    moonAngleRef.current = advanceOrbitAngle(
      moonAngleRef.current,
      dt,
      flowSpeed,
      MOON_ORBIT_CONFIG.baseAngularSpeed,
    );
    evaluateMoonOffset(moonAngleRef.current, MOON_ORBIT_CONFIG, _moonOffset);
    if (moonMeshRef.current) {
      moonMeshRef.current.position.set(
        _moonOffset.x,
        _moonOffset.y,
        _moonOffset.z,
      );
      // Tidally locked lunar rotation
      moonMeshRef.current.rotation.y = -moonAngleRef.current;
    }

    _moonWorldPos.x = _earthPos.x + _moonOffset.x;
    _moonWorldPos.y = _earthPos.y + _moonOffset.y;
    _moonWorldPos.z = _earthPos.z + _moonOffset.z;
    computeSunDirectionFromPosition(_moonWorldPos, _moonSunDir);

    // Feed real-time Sun vector into Earth surface, clouds, Rayleigh atmosphere, and Moon
    surfaceMaterial.uniforms.uSunDir.value.set(
      _sunDir.x,
      _sunDir.y,
      _sunDir.z,
    );
    cloudMaterial.uniforms.uSunDir.value.set(_sunDir.x, _sunDir.y, _sunDir.z);
    atmoMaterial.uniforms.uSunDir.value.set(_sunDir.x, _sunDir.y, _sunDir.z);
    moonMaterial.uniforms.uSunDir.value.set(
      _moonSunDir.x,
      _moonSunDir.y,
      _moonSunDir.z,
    );

    _targetAtmo.set(tint.atmo);
    _targetAccent.set(tint.accent);
    _targetCity.set(tint.cityTint);
    _targetPrimary.set(activeTheme.primaryColor);
    _targetSecondary.set(activeTheme.secondaryColor);

    surfaceMaterial.uniforms.uTime.value = t;
    surfaceMaterial.uniforms.uAtmoColor.value.lerp(_targetAtmo, alpha);
    surfaceMaterial.uniforms.uAccentColor.value.lerp(_targetAccent, alpha);
    surfaceMaterial.uniforms.uCityTint.value.lerp(_targetCity, alpha);
    surfaceMaterial.uniforms.uCityTintMix.value +=
      (tint.cityTintMix - surfaceMaterial.uniforms.uCityTintMix.value) * alpha;

    cloudMaterial.uniforms.uAtmoColor.value.copy(
      surfaceMaterial.uniforms.uAtmoColor.value,
    );
    cloudMaterial.uniforms.uAccentColor.value.copy(
      surfaceMaterial.uniforms.uAccentColor.value,
    );

    atmoMaterial.uniforms.uAtmoColor.value.copy(
      surfaceMaterial.uniforms.uAtmoColor.value,
    );
    atmoMaterial.uniforms.uAccentColor.value.copy(
      surfaceMaterial.uniforms.uAccentColor.value,
    );

    auroraMaterial.uniforms.uTime.value = t * 1.4;
    auroraMaterial.uniforms.uPrimaryColor.value.lerp(_targetPrimary, alpha);
    auroraMaterial.uniforms.uSecondaryColor.value.lerp(_targetSecondary, alpha);

    auraMaterial.uniforms.uTime.value = t;
    auraMaterial.uniforms.uPrimaryColor.value.copy(
      surfaceMaterial.uniforms.uAtmoColor.value,
    );
    auraMaterial.uniforms.uSecondaryColor.value.copy(
      auroraMaterial.uniforms.uSecondaryColor.value,
    );

    lunarRingMaterial.color.lerp(_targetAtmo, alpha);

    if (auraRef.current) {
      auraRef.current.quaternion.copy(state.camera.quaternion);
    }

    // Natural Earth axial spin + slightly faster atmospheric cloud deck drift
    const spinStep = dt * (0.08 + flowSpeed * 0.24);
    if (earthSpinRef.current) {
      earthSpinRef.current.rotation.y += spinStep;
    }
    if (cloudsSpinRef.current) {
      cloudsSpinRef.current.rotation.y += spinStep * 1.18;
    }
    if (earthSpinRef.current && cloudsSpinRef.current) {
      const deltaRot =
        cloudsSpinRef.current.rotation.y - earthSpinRef.current.rotation.y;
      surfaceMaterial.uniforms.uCloudUvOffset.value = deltaRot / (Math.PI * 2);
    }
    if (auroraNorthRef.current) {
      auroraNorthRef.current.rotation.y -= spinStep * 0.65;
    }
    if (auroraSouthRef.current) {
      auroraSouthRef.current.rotation.y += spinStep * 0.65;
    }
  });

  return (
    <group
      ref={orbitGroupRef}
      position={[
        initialPlacement.pos.x,
        initialPlacement.pos.y,
        initialPlacement.pos.z,
      ]}
    >
      {/* Subtle Atmospheric Backlight Halo */}
      <mesh
        ref={auraRef}
        geometry={auraGeometry}
        material={auraMaterial}
        renderOrder={0}
      />

      {/* Earth Axial Tilt (23.4°) */}
      <group rotation={[0.12, 0, -0.408]}>
        {/* High-Res Satellite Earth Surface */}
        <mesh
          ref={earthSpinRef}
          geometry={surfaceGeometry}
          material={surfaceMaterial}
          rotation={[0, -2.55, 0]}
          renderOrder={1}
        />

        {/* Swirling Global Satellite Cloud Deck */}
        <mesh
          ref={cloudsSpinRef}
          geometry={cloudGeometry}
          material={cloudMaterial}
          rotation={[0, -2.42, 0]}
          renderOrder={2}
        />

        {/* Feathered Rayleigh Atmospheric Scattering Halo */}
        <mesh
          geometry={atmoGeometry}
          material={atmoMaterial}
          renderOrder={3}
        />

        {/* Polar Aurora Borealis & Australis Curtains */}
        <mesh
          ref={auroraNorthRef}
          geometry={auroraGeometry}
          material={auroraMaterial}
          position={[0, 0.99, 0]}
          renderOrder={4}
        />
        <mesh
          ref={auroraSouthRef}
          geometry={auroraGeometry}
          material={auroraMaterial}
          position={[0, -0.99, 0]}
          rotation={[Math.PI, 0, 0]}
          renderOrder={4}
        />
      </group>

      {/* Delicate Lunar Orbit Halo */}
      <mesh
        geometry={lunarRingGeometry}
        material={lunarRingMaterial}
        rotation={[Math.PI / 2 - MOON_ORBIT_CONFIG.inclinationRad, 0, 0]}
        renderOrder={1}
      />

      {/* Procedurally Cratered Orbiting Moon with Dynamic Solar Phases */}
      <mesh
        ref={moonMeshRef}
        geometry={moonGeometry}
        material={moonMaterial}
        position={[
          initialPlacement.moonOff.x,
          initialPlacement.moonOff.y,
          initialPlacement.moonOff.z,
        ]}
        renderOrder={2}
      />
    </group>
  );
}
