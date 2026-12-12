import { MutableRefObject, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getThemeConfig } from '../config/themes';
import {
  EARTH_ORBIT_CONFIG,
  evaluateOrbitPosition,
  OrbitConfig,
} from '../simulation/orbitalMechanics';
import { ThemeId } from '../types/scene';

interface OrbitTrackProps {
  theme: ThemeId;
  orbitAngleRef: MutableRefObject<number>;
  config?: OrbitConfig;
  tubeRadius?: number;
  accentColor?: string;
  intensityScale?: number;
}

const orbitTrackVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const orbitTrackFragmentShader = /* glsl */ `
uniform float uPlanetPhase;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;
uniform float uIntensityScale;

varying vec2 vUv;

void main() {
  // Signed backward angular distance behind the planet along the closed elliptical curve [0..1)
  float behind = fract(uPlanetPhase - vUv.x);

  // Luminous comet-like orbital wake trailing the planet + razor-fine celestial track across full ellipse
  float wake = exp(-behind * 5.0) * smoothstep(0.0, 0.012, behind);
  float leadingGlow = exp(-fract(vUv.x - uPlanetPhase) * 28.0) * 0.42;
  float baseLine = 0.15;

  float intensity = (baseLine + wake * 1.15 + leadingGlow) * uIntensityScale;
  vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(wake * 0.82 + 0.25, 0.0, 1.0));
  col += vec3(0.88, 0.94, 1.0) * pow(wake, 2.4) * 0.65 * uIntensityScale;

  float alpha = clamp((0.12 + wake * 0.64 + leadingGlow * 0.30) * uIntensityScale, 0.0, 0.88);
  gl_FragColor = vec4(col * intensity, alpha);
}
`;

const _targetPrimary = new THREE.Color();
const _targetSecondary = new THREE.Color();
const _accentOverride = new THREE.Color();

export function OrbitTrack({
  theme,
  orbitAngleRef,
  config = EARTH_ORBIT_CONFIG,
  tubeRadius = 0.018,
  accentColor,
  intensityScale = 1.0,
}: OrbitTrackProps) {
  const initialTheme = useMemo(() => getThemeConfig('aurora'), []);

  const geometry = useMemo(() => {
    const sampleCount = 160;
    const points: THREE.Vector3[] = [];
    const scratch = { x: 0, y: 0, z: 0 };

    for (let i = 0; i < sampleCount; i++) {
      const angle = (i / sampleCount) * Math.PI * 2;
      evaluateOrbitPosition(angle, config, scratch);
      points.push(new THREE.Vector3(scratch.x, scratch.y, scratch.z));
    }

    const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
    return new THREE.TubeGeometry(curve, 220, tubeRadius, 8, true);
  }, [config, tubeRadius]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: orbitTrackVertexShader,
        fragmentShader: orbitTrackFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uPlanetPhase: { value: config.initialAngle / (Math.PI * 2) },
          uPrimaryColor: {
            value: new THREE.Color(accentColor ?? initialTheme.primaryColor),
          },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
          uIntensityScale: { value: intensityScale },
        },
      }),
    [config, accentColor, initialTheme, intensityScale],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const cfg = getThemeConfig(theme);
    const alpha = 1 - Math.exp(-5.0 * dt);

    _targetPrimary.set(cfg.primaryColor);
    if (accentColor) {
      _accentOverride.set(accentColor);
      _targetPrimary.lerp(_accentOverride, 0.65);
    }
    _targetSecondary.set(cfg.secondaryColor);

    const normalizedPhase =
      ((orbitAngleRef.current % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    material.uniforms.uPlanetPhase.value = normalizedPhase / (Math.PI * 2);
    material.uniforms.uPrimaryColor.value.lerp(_targetPrimary, alpha);
    material.uniforms.uSecondaryColor.value.lerp(_targetSecondary, alpha);
  });

  return <mesh geometry={geometry} material={material} renderOrder={1} />;
}
