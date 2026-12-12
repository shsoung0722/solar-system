import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RegisterBodyFn } from '../config/celestialBodies';
import {
  gasGiantVertexShader,
  jupiterFragmentShader,
  neptuneFragmentShader,
  saturnFragmentShader,
  saturnRingFragmentShader,
  saturnRingVertexShader,
  uranusFragmentShader,
  uranusRingFragmentShader,
} from '../shaders/gasGiantShader';
import {
  planetAtmoFragmentShader,
  planetAtmoVertexShader,
} from '../shaders/planetShader';
import {
  advanceOrbitAngle,
  computeSunDirectionFromPosition,
  evaluateOrbitPosition,
  OrbitConfig,
} from '../simulation/orbitalMechanics';

export type GasGiantKind = 'jupiter' | 'saturn' | 'uranus' | 'neptune';

interface GasGiantProps {
  kind: GasGiantKind;
  radius: number;
  orbitConfig: OrbitConfig;
  orbitAngleRef: MutableRefObject<number>;
  orbitSpeed: number;
  axialTiltRad: number;
  spinSpeed: number;
  atmoColor: string;
  atmoStrength?: number;
  ringInnerRadius?: number;
  ringOuterRadius?: number;
  onRegisterBody?: RegisterBodyFn;
}

const _planetPos = { x: 0, y: 0, z: 0 };
const _sunDir = { x: 1, y: 0, z: 0 };
const _sunDirVec = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _localSunDir = new THREE.Vector3();

function getOblateness(kind: GasGiantKind): number {
  switch (kind) {
    case 'saturn':
      return 0.91;
    case 'jupiter':
      return 0.94;
    case 'uranus':
      return 0.977;
    case 'neptune':
      return 0.983;
  }
}

export function GasGiant({
  kind,
  radius,
  orbitConfig,
  orbitAngleRef,
  orbitSpeed,
  axialTiltRad,
  spinSpeed,
  atmoColor,
  atmoStrength = 0.95,
  ringInnerRadius = 1.78,
  ringOuterRadius = 3.25,
  onRegisterBody,
}: GasGiantProps) {
  const groupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const simTimeRef = useRef(0);

  const hasRings = kind === 'saturn' || kind === 'uranus';
  const oblateness = getOblateness(kind);

  const initialPlacement = useMemo(() => {
    const pos = evaluateOrbitPosition(orbitConfig.initialAngle, orbitConfig);
    const sunDir = computeSunDirectionFromPosition(pos);
    return { pos, sunDir };
  }, [orbitConfig]);

  const sphereGeometry = useMemo(
    () => new THREE.SphereGeometry(radius, 80, 60),
    [radius],
  );

  const atmoGeometry = useMemo(
    () => new THREE.SphereGeometry(radius * 1.075, 56, 40),
    [radius],
  );

  const ringGeometry = useMemo(
    () =>
      hasRings
        ? new THREE.RingGeometry(ringInnerRadius, ringOuterRadius, 160, 4)
        : null,
    [hasRings, ringInnerRadius, ringOuterRadius],
  );

  const surfaceMaterial = useMemo(() => {
    if (kind === 'saturn') {
      return new THREE.ShaderMaterial({
        vertexShader: gasGiantVertexShader,
        fragmentShader: saturnFragmentShader,
        uniforms: {
          uSunDir: {
            value: new THREE.Vector3(
              initialPlacement.sunDir.x,
              initialPlacement.sunDir.y,
              initialPlacement.sunDir.z,
            ),
          },
          uLocalSunDir: {
            value: new THREE.Vector3(
              initialPlacement.sunDir.x,
              initialPlacement.sunDir.y,
              initialPlacement.sunDir.z,
            ),
          },
          uTime: { value: 0 },
          uPlanetRadius: { value: radius },
          uRingInner: { value: ringInnerRadius },
          uRingOuter: { value: ringOuterRadius },
        },
      });
    }

    const fragmentShader =
      kind === 'jupiter'
        ? jupiterFragmentShader
        : kind === 'uranus'
          ? uranusFragmentShader
          : neptuneFragmentShader;

    return new THREE.ShaderMaterial({
      vertexShader: gasGiantVertexShader,
      fragmentShader,
      uniforms: {
        uSunDir: {
          value: new THREE.Vector3(
            initialPlacement.sunDir.x,
            initialPlacement.sunDir.y,
            initialPlacement.sunDir.z,
          ),
        },
        uTime: { value: 0 },
      },
    });
  }, [kind, initialPlacement, radius, ringInnerRadius, ringOuterRadius]);

  const atmoMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: planetAtmoVertexShader,
        fragmentShader: planetAtmoFragmentShader,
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
          uColor: { value: new THREE.Color(atmoColor) },
          uStrength: { value: atmoStrength },
        },
      }),
    [atmoColor, atmoStrength, initialPlacement],
  );

  const ringMaterial = useMemo(() => {
    if (!hasRings) return null;
    return new THREE.ShaderMaterial({
      vertexShader: saturnRingVertexShader,
      fragmentShader:
        kind === 'saturn' ? saturnRingFragmentShader : uranusRingFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uSunDir: {
          value: new THREE.Vector3(
            initialPlacement.sunDir.x,
            initialPlacement.sunDir.y,
            initialPlacement.sunDir.z,
          ),
        },
        uPlanetCenter: {
          value: new THREE.Vector3(
            initialPlacement.pos.x,
            initialPlacement.pos.y,
            initialPlacement.pos.z,
          ),
        },
        uPlanetRadius: { value: radius },
        uRingInner: { value: ringInnerRadius },
        uRingOuter: { value: ringOuterRadius },
      },
    });
  }, [hasRings, kind, initialPlacement, radius, ringInnerRadius, ringOuterRadius]);

  useEffect(() => {
    if (!onRegisterBody || !groupRef.current) return;
    onRegisterBody(kind, groupRef.current, radius);
    return () => {
      onRegisterBody(kind, null, radius);
    };
  }, [kind, radius, onRegisterBody]);

  useEffect(() => {
    return () => {
      sphereGeometry.dispose();
      atmoGeometry.dispose();
      ringGeometry?.dispose();
      surfaceMaterial.dispose();
      atmoMaterial.dispose();
      ringMaterial?.dispose();
    };
  }, [
    sphereGeometry,
    atmoGeometry,
    ringGeometry,
    surfaceMaterial,
    atmoMaterial,
    ringMaterial,
  ]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    simTimeRef.current += dt * (0.2 + orbitSpeed * 0.8);

    orbitAngleRef.current = advanceOrbitAngle(
      orbitAngleRef.current,
      dt,
      orbitSpeed,
      orbitConfig.baseAngularSpeed,
    );
    evaluateOrbitPosition(orbitAngleRef.current, orbitConfig, _planetPos);
    computeSunDirectionFromPosition(_planetPos, _sunDir);

    if (groupRef.current) {
      groupRef.current.position.set(_planetPos.x, _planetPos.y, _planetPos.z);
    }

    _sunDirVec.set(_sunDir.x, _sunDir.y, _sunDir.z);
    surfaceMaterial.uniforms.uSunDir.value.copy(_sunDirVec);
    surfaceMaterial.uniforms.uTime.value = simTimeRef.current;
    atmoMaterial.uniforms.uSunDir.value.copy(_sunDirVec);

    if (meshRef.current) {
      meshRef.current.rotation.y += dt * spinSpeed * (0.25 + orbitSpeed * 0.75);
    }

    // Update real-time ring-on-planet (Saturn) and planet-on-ring (Saturn & Uranus) shadows
    if (kind === 'saturn' && meshRef.current && surfaceMaterial.uniforms.uLocalSunDir) {
      meshRef.current.getWorldQuaternion(_invQuat).invert();
      _localSunDir.copy(_sunDirVec).applyQuaternion(_invQuat).normalize();
      surfaceMaterial.uniforms.uLocalSunDir.value.copy(_localSunDir);
    }
    if (ringMaterial) {
      ringMaterial.uniforms.uSunDir.value.copy(_sunDirVec);
      ringMaterial.uniforms.uPlanetCenter.value.set(
        _planetPos.x,
        _planetPos.y,
        _planetPos.z,
      );
    }
  });

  return (
    <group
      ref={groupRef}
      position={[
        initialPlacement.pos.x,
        initialPlacement.pos.y,
        initialPlacement.pos.z,
      ]}
    >
      <group ref={tiltGroupRef} rotation={[0.14, 0, -axialTiltRad]}>
        {/* Oblate Giant Body (authentic polar flattening for Jupiter, Saturn, Uranus, Neptune) */}
        <mesh
          ref={meshRef}
          geometry={sphereGeometry}
          material={surfaceMaterial}
          scale={[1, oblateness, 1]}
          renderOrder={1}
        />

        {/* Feathered Atmospheric Limb Halo */}
        <mesh
          geometry={atmoGeometry}
          material={atmoMaterial}
          scale={[1, oblateness, 1]}
          renderOrder={2}
        />

        {/* Multi-Band Translucent Ring System (Saturn & Uranus) */}
        {ringGeometry && ringMaterial && (
          <mesh
            geometry={ringGeometry}
            material={ringMaterial}
            rotation={[Math.PI / 2, 0, 0]}
            renderOrder={3}
          />
        )}
      </group>
    </group>
  );
}
