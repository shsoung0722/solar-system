import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getThemeConfig } from '../config/themes';
import {
  galaxyParticleFragmentShader,
  galaxyParticleVertexShader,
} from '../shaders/particleShader';
import {
  clampParticleCount,
  createGalaxyState,
  stepGalaxyPhysics,
} from '../simulation/particlePhysics';
import { MAX_PARTICLES, ThemeId } from '../types/scene';

interface GalaxyParticlesProps {
  theme: ThemeId;
  particleSpeed: number;
  particleCount: number;
}

// Pre-allocated scratch colors (zero per-frame allocations)
const _targetCore = new THREE.Color();
const _targetOuter = new THREE.Color();
const _targetExcite = new THREE.Color();

export function GalaxyParticles({
  theme,
  particleSpeed,
  particleCount,
}: GalaxyParticlesProps) {
  const { gl } = useThree();
  const simTimeRef = useRef(0);
  const pointerInsideRef = useRef(false);
  const lastPointerNdcRef = useRef({ x: 99, y: 99 });
  const pointerActiveTimerRef = useRef(0);
  const smoothedSpeedRef = useRef(0);

  const galaxyState = useMemo(() => createGalaxyState(MAX_PARTICLES, 202604), []);
  const initialTheme = useMemo(() => getThemeConfig('aurora'), []);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(galaxyState.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);

    const energyAttr = new THREE.BufferAttribute(galaxyState.energies, 1);
    energyAttr.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttr);
    geo.setAttribute('aSize', new THREE.BufferAttribute(galaxyState.sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(galaxyState.phases, 1));
    geo.setAttribute(
      'aColorMix',
      new THREE.BufferAttribute(galaxyState.colorMix, 1),
    );
    geo.setAttribute('aEnergy', energyAttr);
    geo.setDrawRange(0, clampParticleCount(particleCount));
    return geo;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [galaxyState]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: galaxyParticleVertexShader,
        fragmentShader: galaxyParticleFragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: gl.getPixelRatio() },
          uColorCore: { value: new THREE.Color(initialTheme.particleCore) },
          uColorOuter: { value: new THREE.Color(initialTheme.particleOuter) },
          uColorExcite: { value: new THREE.Color(initialTheme.particleExcite) },
        },
      }),
    [gl, initialTheme],
  );

  useEffect(() => {
    geometry.setDrawRange(0, clampParticleCount(particleCount));
  }, [geometry, particleCount]);

  useEffect(() => {
    const domElement = gl.domElement;
    const onPointerEnter = () => {
      pointerInsideRef.current = true;
    };
    const onPointerLeave = () => {
      pointerInsideRef.current = false;
      pointerActiveTimerRef.current = 0;
      smoothedSpeedRef.current = 0;
    };
    const onPointerMove = () => {
      pointerInsideRef.current = true;
      pointerActiveTimerRef.current = 1.6;
    };

    domElement.addEventListener('pointerenter', onPointerEnter);
    domElement.addEventListener('pointerleave', onPointerLeave);
    domElement.addEventListener('pointermove', onPointerMove);

    return () => {
      domElement.removeEventListener('pointerenter', onPointerEnter);
      domElement.removeEventListener('pointerleave', onPointerLeave);
      domElement.removeEventListener('pointermove', onPointerMove);
    };
  }, [gl]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    simTimeRef.current += dt * (particleSpeed <= 0.001 ? 0 : particleSpeed);
    const activeCount = clampParticleCount(particleCount);

    // Track pointer velocity in normalized screen space so fluid response feels
    // consistent across all camera orientations and zoom distances
    const ndcX = state.pointer.x;
    const ndcY = state.pointer.y;
    const hadPrev = Math.abs(lastPointerNdcRef.current.x) <= 2;
    const ndcDelta = hadPrev
      ? Math.hypot(
          ndcX - lastPointerNdcRef.current.x,
          ndcY - lastPointerNdcRef.current.y,
        )
      : 0;

    if (ndcDelta > 0.0005) {
      pointerActiveTimerRef.current = 1.6;
      pointerInsideRef.current = true;
    }
    lastPointerNdcRef.current.x = ndcX;
    lastPointerNdcRef.current.y = ndcY;

    const instantSpeed = ndcDelta / Math.max(dt, 0.008);
    smoothedSpeedRef.current = THREE.MathUtils.damp(
      smoothedSpeedRef.current,
      Math.min(instantSpeed * 0.65, 3.2),
      10,
      dt,
    );

    if (pointerActiveTimerRef.current > 0) {
      pointerActiveTimerRef.current = Math.max(
        0,
        pointerActiveTimerRef.current - dt,
      );
    }

    // Cast a full 3D ray from the camera through the cursor so particles at ANY
    // depth (foreground, middle, background) react fluidly regardless of OrbitControls angle
    const rayActive =
      pointerInsideRef.current && pointerActiveTimerRef.current > 0;
    state.raycaster.setFromCamera(state.pointer, state.camera);
    const { origin, direction } = state.raycaster.ray;

    stepGalaxyPhysics(galaxyState, {
      dt,
      elapsed: simTimeRef.current,
      activeCount,
      flowSpeed: particleSpeed,
      rayActive,
      rayOriginX: origin.x,
      rayOriginY: origin.y,
      rayOriginZ: origin.z,
      rayDirX: direction.x,
      rayDirY: direction.y,
      rayDirZ: direction.z,
      pointerSpeed: smoothedSpeedRef.current,
    });

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const energyAttr = geometry.attributes.aEnergy as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    energyAttr.needsUpdate = true;

    // Smoothly transition particle shader colors on theme switch
    const activeTheme = getThemeConfig(theme);
    const lerpFactor = 1 - Math.exp(-5.0 * dt);
    _targetCore.set(activeTheme.particleCore);
    _targetOuter.set(activeTheme.particleOuter);
    _targetExcite.set(activeTheme.particleExcite);

    material.uniforms.uTime.value = simTimeRef.current;
    material.uniforms.uPixelRatio.value = gl.getPixelRatio();
    material.uniforms.uColorCore.value.lerp(_targetCore, lerpFactor);
    material.uniforms.uColorOuter.value.lerp(_targetOuter, lerpFactor);
    material.uniforms.uColorExcite.value.lerp(_targetExcite, lerpFactor);
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
