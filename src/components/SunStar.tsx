import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RegisterBodyFn } from '../config/celestialBodies';
import { getThemeConfig } from '../config/themes';
import {
  sunChromosphereFragmentShader,
  sunChromosphereVertexShader,
  sunCoronaFragmentShader,
  sunCoronaVertexShader,
  sunPhotosphereFragmentShader,
  sunPhotosphereVertexShader,
} from '../shaders/sunShader';
import { ThemeId } from '../types/scene';

interface SunStarProps {
  theme: ThemeId;
  flowSpeed: number;
  onRegisterBody?: RegisterBodyFn;
}

const SUN_PALETTES: Record<
  ThemeId,
  {
    core: string;
    mid: string;
    rim: string;
    accent: string;
    light: string;
  }
> = {
  aurora: {
    core: '#fff7d6',
    mid: '#ff9d2e',
    rim: '#ff4212',
    accent: '#4da8ff',
    light: '#ffe4b8',
  },
  cyberpunk: {
    core: '#fff2e8',
    mid: '#ff6e2e',
    rim: '#ff1f78',
    accent: '#00e5ff',
    light: '#ffd5d0',
  },
  gold: {
    core: '#fffbe2',
    mid: '#ffb638',
    rim: '#ff5d14',
    accent: '#ffd87a',
    light: '#ffebb8',
  },
};

const prominenceVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const prominenceFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uMidColor;
uniform vec3 uRimColor;
uniform float uPhase;

varying vec2 vUv;

void main() {
  // Fade smoothly into the solar surface at both ends of the magnetic plasma loop
  float archFade = sin(vUv.x * 3.14159265);
  archFade = pow(max(archFade, 0.0), 1.35);

  float flow = 0.55 + 0.45 * sin(vUv.x * 16.0 - uTime * 2.2 + uPhase);
  float crossCore = pow(max(sin(vUv.y * 3.14159265), 0.0), 1.6);

  vec3 col = mix(uRimColor, uMidColor, flow * 0.75 + 0.15) * 1.9;
  float alpha = archFade * crossCore * flow * 0.62;
  gl_FragColor = vec4(col, alpha);
}
`;

const _targetCore = new THREE.Color();
const _targetMid = new THREE.Color();
const _targetRim = new THREE.Color();
const _targetAccent = new THREE.Color();
const _targetLight = new THREE.Color();

function createProminenceLoopGeometry(
  arcHeight: number,
  arcSpanRad: number,
  baseRadius: number,
): THREE.TubeGeometry {
  const points: THREE.Vector3[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = (t - 0.5) * arcSpanRad;
    const lift = Math.sin(t * Math.PI) * arcHeight;
    const r = baseRadius + lift;
    points.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, 36, 0.048, 8, false);
}

export function SunStar({ theme, flowSpeed, onRegisterBody }: SunStarProps) {
  const photosphereRef = useRef<THREE.Mesh>(null);
  const chromoRef = useRef<THREE.Mesh>(null);
  const prominencesGroupRef = useRef<THREE.Group>(null);
  const coronaRef = useRef<THREE.Mesh>(null);
  const sunLightRef = useRef<THREE.PointLight>(null);
  const simTimeRef = useRef(0);

  useEffect(() => {
    if (!onRegisterBody || !photosphereRef.current) return;
    onRegisterBody('sun', photosphereRef.current, 2.05);
    return () => {
      onRegisterBody('sun', null, 2.05);
    };
  }, [onRegisterBody]);

  const initialPalette = SUN_PALETTES.aurora;
  const initialTheme = useMemo(() => getThemeConfig('aurora'), []);

  const photoGeometry = useMemo(
    () => new THREE.SphereGeometry(2.05, 96, 64),
    [],
  );
  const chromoGeometry = useMemo(
    () => new THREE.SphereGeometry(2.18, 64, 48),
    [],
  );
  const coronaGeometry = useMemo(() => new THREE.PlaneGeometry(14.2, 14.2), []);

  const promGeo1 = useMemo(
    () => createProminenceLoopGeometry(0.46, 0.72, 1.98),
    [],
  );
  const promGeo2 = useMemo(
    () => createProminenceLoopGeometry(0.36, 0.58, 1.98),
    [],
  );
  const promGeo3 = useMemo(
    () => createProminenceLoopGeometry(0.42, 0.66, 1.98),
    [],
  );

  const photoMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sunPhotosphereVertexShader,
        fragmentShader: sunPhotosphereFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uCoreColor: { value: new THREE.Color(initialPalette.core) },
          uMidColor: { value: new THREE.Color(initialPalette.mid) },
          uRimColor: { value: new THREE.Color(initialPalette.rim) },
        },
      }),
    [initialPalette],
  );

  const chromoMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sunChromosphereVertexShader,
        fragmentShader: sunChromosphereFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uMidColor: { value: new THREE.Color(initialPalette.mid) },
          uRimColor: { value: new THREE.Color(initialPalette.rim) },
        },
      }),
    [initialPalette],
  );

  const coronaMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sunCoronaVertexShader,
        fragmentShader: sunCoronaFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uCoreColor: { value: new THREE.Color(initialPalette.core) },
          uRimColor: { value: new THREE.Color(initialPalette.rim) },
          uAccentColor: { value: new THREE.Color(initialTheme.primaryColor) },
        },
      }),
    [initialPalette, initialTheme],
  );

  const promMaterial1 = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: prominenceVertexShader,
        fragmentShader: prominenceFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uMidColor: { value: new THREE.Color(initialPalette.mid) },
          uRimColor: { value: new THREE.Color(initialPalette.rim) },
          uPhase: { value: 0.0 },
        },
      }),
    [initialPalette],
  );

  const promMaterial2 = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: prominenceVertexShader,
        fragmentShader: prominenceFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uMidColor: { value: new THREE.Color(initialPalette.mid) },
          uRimColor: { value: new THREE.Color(initialPalette.rim) },
          uPhase: { value: 2.1 },
        },
      }),
    [initialPalette],
  );

  const promMaterial3 = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: prominenceVertexShader,
        fragmentShader: prominenceFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uMidColor: { value: new THREE.Color(initialPalette.mid) },
          uRimColor: { value: new THREE.Color(initialPalette.rim) },
          uPhase: { value: 4.3 },
        },
      }),
    [initialPalette],
  );

  useEffect(() => {
    return () => {
      photoGeometry.dispose();
      chromoGeometry.dispose();
      coronaGeometry.dispose();
      promGeo1.dispose();
      promGeo2.dispose();
      promGeo3.dispose();
      photoMaterial.dispose();
      chromoMaterial.dispose();
      coronaMaterial.dispose();
      promMaterial1.dispose();
      promMaterial2.dispose();
      promMaterial3.dispose();
    };
  }, [
    photoGeometry,
    chromoGeometry,
    coronaGeometry,
    promGeo1,
    promGeo2,
    promGeo3,
    photoMaterial,
    chromoMaterial,
    coronaMaterial,
    promMaterial1,
    promMaterial2,
    promMaterial3,
  ]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const palette = SUN_PALETTES[theme] ?? SUN_PALETTES.aurora;
    const alpha = 1 - Math.exp(-4.5 * dt);

    simTimeRef.current += dt * (0.28 + flowSpeed * 0.72);
    const t = simTimeRef.current;

    _targetCore.set(palette.core);
    _targetMid.set(palette.mid);
    _targetRim.set(palette.rim);
    _targetAccent.set(palette.accent);
    _targetLight.set(palette.light);

    photoMaterial.uniforms.uTime.value = t;
    photoMaterial.uniforms.uCoreColor.value.lerp(_targetCore, alpha);
    photoMaterial.uniforms.uMidColor.value.lerp(_targetMid, alpha);
    photoMaterial.uniforms.uRimColor.value.lerp(_targetRim, alpha);

    chromoMaterial.uniforms.uTime.value = t;
    chromoMaterial.uniforms.uMidColor.value.copy(
      photoMaterial.uniforms.uMidColor.value,
    );
    chromoMaterial.uniforms.uRimColor.value.copy(
      photoMaterial.uniforms.uRimColor.value,
    );

    coronaMaterial.uniforms.uTime.value = t;
    coronaMaterial.uniforms.uCoreColor.value.copy(
      photoMaterial.uniforms.uCoreColor.value,
    );
    coronaMaterial.uniforms.uRimColor.value.copy(
      photoMaterial.uniforms.uRimColor.value,
    );
    coronaMaterial.uniforms.uAccentColor.value.lerp(_targetAccent, alpha);

    for (const mat of [promMaterial1, promMaterial2, promMaterial3]) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uMidColor.value.copy(photoMaterial.uniforms.uMidColor.value);
      mat.uniforms.uRimColor.value.copy(photoMaterial.uniforms.uRimColor.value);
    }

    if (sunLightRef.current) {
      sunLightRef.current.color.lerp(_targetLight, alpha);
    }

    // Billboard corona directly toward active camera
    if (coronaRef.current) {
      coronaRef.current.quaternion.copy(state.camera.quaternion);
    }

    // Majestic stellar rotation (Sun rotates slowly on its axis)
    const spin = dt * (0.025 + flowSpeed * 0.045);
    if (photosphereRef.current) {
      photosphereRef.current.rotation.y += spin;
    }
    if (chromoRef.current) {
      chromoRef.current.rotation.y += spin * 1.15;
    }
    if (prominencesGroupRef.current) {
      prominencesGroupRef.current.rotation.y += spin;
    }
  });

  return (
    <group>
      {/* Radial Solar Starlight */}
      <pointLight
        ref={sunLightRef}
        position={[0, 0, 0]}
        intensity={82}
        distance={300}
        decay={1.1}
        color={initialPalette.light}
      />

      {/* Volumetric Radial Solar Corona Billboard */}
      <mesh
        ref={coronaRef}
        geometry={coronaGeometry}
        material={coronaMaterial}
        renderOrder={0}
      />

      {/* Churning Solar Photosphere Core */}
      <mesh
        ref={photosphereRef}
        geometry={photoGeometry}
        material={photoMaterial}
        renderOrder={1}
      />

      {/* Undulating Solar Chromosphere Halo */}
      <mesh
        ref={chromoRef}
        geometry={chromoGeometry}
        material={chromoMaterial}
        renderOrder={2}
      />

      {/* 3D Magnetic Solar Prominence Loops */}
      <group ref={prominencesGroupRef}>
        <mesh
          geometry={promGeo1}
          material={promMaterial1}
          rotation={[0.25, 0.35, 0.42]}
          renderOrder={3}
        />
        <mesh
          geometry={promGeo2}
          material={promMaterial2}
          rotation={[-0.45, 2.25, -0.58]}
          renderOrder={3}
        />
        <mesh
          geometry={promGeo3}
          material={promMaterial3}
          rotation={[0.62, -1.55, 0.95]}
          renderOrder={3}
        />
      </group>
    </group>
  );
}
