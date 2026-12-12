import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getThemeConfig } from '../config/themes';
import {
  auraBackdropFragmentShader,
  auraBackdropVertexShader,
  haloRingFragmentShader,
  haloRingVertexShader,
  liquidBlobFragmentShader,
  liquidBlobVertexShader,
  prismVeilFragmentShader,
  prismVeilVertexShader,
} from '../shaders/liquidBlobShader';
import { ThemeId } from '../types/scene';

interface LiquidBlobProps {
  theme: ThemeId;
  flowSpeed: number;
}

// Reusable scratch objects (zero per-frame GC allocations)
const _targetBase = new THREE.Color();
const _targetPrimary = new THREE.Color();
const _targetSecondary = new THREE.Color();
const _targetFresnel = new THREE.Color();
const _targetPhase = new THREE.Vector3();
const _pointerVec = new THREE.Vector3();

export function LiquidBlob({ theme, flowSpeed }: LiquidBlobProps) {
  const groupRef = useRef<THREE.Group>(null);
  const auraRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const simTimeRef = useRef(0);

  const initialTheme = useMemo(() => getThemeConfig('aurora'), []);

  const coreGeometry = useMemo(() => new THREE.IcosahedronGeometry(1.42, 48), []);
  const veilGeometry = useMemo(() => new THREE.IcosahedronGeometry(1.48, 36), []);
  const auraGeometry = useMemo(() => new THREE.PlaneGeometry(6.6, 6.6), []);
  const ring1Geometry = useMemo(
    () => new THREE.TorusGeometry(2.06, 0.008, 12, 128),
    [],
  );
  const ring2Geometry = useMemo(
    () => new THREE.TorusGeometry(2.38, 0.0055, 12, 128),
    [],
  );

  const coreMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: liquidBlobVertexShader,
        fragmentShader: liquidBlobFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uBaseColor: { value: new THREE.Color(initialTheme.baseColor) },
          uPrimaryColor: { value: new THREE.Color(initialTheme.primaryColor) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
          uFresnelColor: { value: new THREE.Color(initialTheme.fresnelColor) },
          uIridescencePhase: {
            value: new THREE.Vector3(...initialTheme.iridescencePhase),
          },
          uPointerDir: { value: new THREE.Vector3(0, 0, 1) },
          uPointerStrength: { value: 0 },
        },
      }),
    [initialTheme],
  );

  const veilMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: prismVeilVertexShader,
        fragmentShader: prismVeilFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPrimaryColor: { value: new THREE.Color(initialTheme.primaryColor) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
          uFresnelColor: { value: new THREE.Color(initialTheme.fresnelColor) },
          uPointerDir: { value: new THREE.Vector3(0, 0, 1) },
          uPointerStrength: { value: 0 },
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
          uPrimaryColor: { value: new THREE.Color(initialTheme.primaryColor) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
        },
      }),
    [initialTheme],
  );

  const ring1Material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: haloRingVertexShader,
        fragmentShader: haloRingFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPrimaryColor: { value: new THREE.Color(initialTheme.primaryColor) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
          uPhaseOffset: { value: 0 },
        },
      }),
    [initialTheme],
  );

  const ring2Material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: haloRingVertexShader,
        fragmentShader: haloRingFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPrimaryColor: { value: new THREE.Color(initialTheme.primaryColor) },
          uSecondaryColor: {
            value: new THREE.Color(initialTheme.secondaryColor),
          },
          uPhaseOffset: { value: Math.PI * 0.85 },
        },
      }),
    [initialTheme],
  );

  useEffect(() => {
    return () => {
      coreGeometry.dispose();
      veilGeometry.dispose();
      auraGeometry.dispose();
      ring1Geometry.dispose();
      ring2Geometry.dispose();
      coreMaterial.dispose();
      veilMaterial.dispose();
      auraMaterial.dispose();
      ring1Material.dispose();
      ring2Material.dispose();
    };
  }, [
    coreGeometry,
    veilGeometry,
    auraGeometry,
    ring1Geometry,
    ring2Geometry,
    coreMaterial,
    veilMaterial,
    auraMaterial,
    ring1Material,
    ring2Material,
  ]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const activeTheme = getThemeConfig(theme);

    // Accumulate phase smoothly so changing flowSpeed never jumps
    simTimeRef.current += dt * flowSpeed;
    const t = simTimeRef.current;

    const lerpFactor = 1 - Math.exp(-5.2 * dt);

    _targetBase.set(activeTheme.baseColor);
    _targetPrimary.set(activeTheme.primaryColor);
    _targetSecondary.set(activeTheme.secondaryColor);
    _targetFresnel.set(activeTheme.fresnelColor);
    _targetPhase.set(
      activeTheme.iridescencePhase[0],
      activeTheme.iridescencePhase[1],
      activeTheme.iridescencePhase[2],
    );

    // Update pointer gravitational ripple direction
    _pointerVec.set(state.pointer.x, state.pointer.y, 0.85).normalize();
    const pointerProximity = Math.max(
      0,
      1.0 - Math.hypot(state.pointer.x, state.pointer.y) * 1.15,
    );

    coreMaterial.uniforms.uTime.value = t;
    coreMaterial.uniforms.uBaseColor.value.lerp(_targetBase, lerpFactor);
    coreMaterial.uniforms.uPrimaryColor.value.lerp(_targetPrimary, lerpFactor);
    coreMaterial.uniforms.uSecondaryColor.value.lerp(
      _targetSecondary,
      lerpFactor,
    );
    coreMaterial.uniforms.uFresnelColor.value.lerp(_targetFresnel, lerpFactor);
    coreMaterial.uniforms.uIridescencePhase.value.lerp(_targetPhase, lerpFactor);
    coreMaterial.uniforms.uPointerDir.value.lerp(_pointerVec, lerpFactor);
    coreMaterial.uniforms.uPointerStrength.value = THREE.MathUtils.damp(
      coreMaterial.uniforms.uPointerStrength.value,
      pointerProximity,
      4.5,
      dt,
    );

    veilMaterial.uniforms.uTime.value = t;
    veilMaterial.uniforms.uPrimaryColor.value.copy(
      coreMaterial.uniforms.uPrimaryColor.value,
    );
    veilMaterial.uniforms.uSecondaryColor.value.copy(
      coreMaterial.uniforms.uSecondaryColor.value,
    );
    veilMaterial.uniforms.uFresnelColor.value.copy(
      coreMaterial.uniforms.uFresnelColor.value,
    );
    veilMaterial.uniforms.uPointerDir.value.copy(
      coreMaterial.uniforms.uPointerDir.value,
    );
    veilMaterial.uniforms.uPointerStrength.value =
      coreMaterial.uniforms.uPointerStrength.value;

    ring1Material.uniforms.uTime.value = t;
    ring1Material.uniforms.uPrimaryColor.value.copy(
      coreMaterial.uniforms.uPrimaryColor.value,
    );
    ring1Material.uniforms.uSecondaryColor.value.copy(
      coreMaterial.uniforms.uSecondaryColor.value,
    );

    ring2Material.uniforms.uTime.value = t;
    ring2Material.uniforms.uPrimaryColor.value.copy(
      coreMaterial.uniforms.uPrimaryColor.value,
    );
    ring2Material.uniforms.uSecondaryColor.value.copy(
      coreMaterial.uniforms.uSecondaryColor.value,
    );

    auraMaterial.uniforms.uTime.value = t;
    auraMaterial.uniforms.uPrimaryColor.value.copy(
      coreMaterial.uniforms.uPrimaryColor.value,
    );
    auraMaterial.uniforms.uSecondaryColor.value.copy(
      coreMaterial.uniforms.uSecondaryColor.value,
    );

    if (auraRef.current) {
      auraRef.current.quaternion.copy(state.camera.quaternion);
    }

    // Subtle organic sculpture rotation & halo precession
    if (groupRef.current) {
      groupRef.current.rotation.y += dt * (0.06 + flowSpeed * 0.08);
      groupRef.current.rotation.x = Math.sin(t * 0.25) * 0.09;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * (0.05 + flowSpeed * 0.07);
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= dt * (0.04 + flowSpeed * 0.055);
    }
  });

  return (
    <group>
      {/* Subtle Volumetric Atmospheric Glow Aura */}
      <mesh
        ref={auraRef}
        geometry={auraGeometry}
        material={auraMaterial}
        renderOrder={0}
      />

      <group ref={groupRef}>
        {/* Primary Liquid Chrome + Iridescent Fresnel Core */}
        <mesh geometry={coreGeometry} material={coreMaterial} renderOrder={1} />

        {/* Feathered Prismatic Glass Refraction Envelope */}
        <mesh geometry={veilGeometry} material={veilMaterial} renderOrder={2} />

        {/* Delicate Orbital Specular Light Filaments */}
        <mesh
          ref={ring1Ref}
          geometry={ring1Geometry}
          material={ring1Material}
          rotation={[1.18, 0.34, 0.2]}
          renderOrder={3}
        />
        <mesh
          ref={ring2Ref}
          geometry={ring2Geometry}
          material={ring2Material}
          rotation={[-0.92, -0.48, 0.5]}
          renderOrder={3}
        />
      </group>
    </group>
  );
}
