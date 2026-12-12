import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RegisterBodyFn } from '../config/celestialBodies';
import {
  marsFragmentShader,
  mercuryFragmentShader,
  planetAtmoFragmentShader,
  planetAtmoVertexShader,
  rockyPlanetVertexShader,
  venusFragmentShader,
} from '../shaders/planetShader';
import {
  advanceOrbitAngle,
  computeSunDirectionFromPosition,
  evaluateOrbitPosition,
  OrbitConfig,
} from '../simulation/orbitalMechanics';

export type InnerPlanetKind = 'mercury' | 'venus' | 'mars';

interface InnerPlanetProps {
  kind: InnerPlanetKind;
  radius: number;
  orbitConfig: OrbitConfig;
  orbitAngleRef: MutableRefObject<number>;
  flowSpeed: number;
  axialTiltRad?: number;
  spinSpeed?: number;
  atmoColor?: string;
  atmoStrength?: number;
  onRegisterBody?: RegisterBodyFn;
}

const _planetPos = { x: 0, y: 0, z: 0 };
const _sunDir = { x: 1, y: 0, z: 0 };

function getFragmentShaderForPlanet(kind: InnerPlanetKind): string {
  switch (kind) {
    case 'mercury':
      return mercuryFragmentShader;
    case 'venus':
      return venusFragmentShader;
    case 'mars':
      return marsFragmentShader;
  }
}

export function InnerPlanet({
  kind,
  radius,
  orbitConfig,
  orbitAngleRef,
  flowSpeed,
  axialTiltRad = 0.05,
  spinSpeed = 0.2,
  atmoColor,
  atmoStrength = 1.15,
  onRegisterBody,
}: InnerPlanetProps) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const simTimeRef = useRef(0);

  const initialPlacement = useMemo(() => {
    const pos = evaluateOrbitPosition(orbitConfig.initialAngle, orbitConfig);
    const sunDir = computeSunDirectionFromPosition(pos);
    return { pos, sunDir };
  }, [orbitConfig]);

  const sphereGeometry = useMemo(
    () => new THREE.SphereGeometry(radius, 64, 48),
    [radius],
  );

  const atmoGeometry = useMemo(
    () =>
      atmoColor
        ? new THREE.SphereGeometry(radius * (kind === 'venus' ? 1.13 : 1.09), 48, 36)
        : null,
    [atmoColor, kind, radius],
  );

  const surfaceMaterial = useMemo(() => {
    const uniforms: Record<string, THREE.IUniform> = {
      uSunDir: {
        value: new THREE.Vector3(
          initialPlacement.sunDir.x,
          initialPlacement.sunDir.y,
          initialPlacement.sunDir.z,
        ),
      },
    };
    if (kind === 'venus') {
      uniforms.uTime = { value: 0 };
    }
    return new THREE.ShaderMaterial({
      vertexShader: rockyPlanetVertexShader,
      fragmentShader: getFragmentShaderForPlanet(kind),
      uniforms,
    });
  }, [kind, initialPlacement]);

  const atmoMaterial = useMemo(() => {
    if (!atmoColor) return null;
    return new THREE.ShaderMaterial({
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
    });
  }, [atmoColor, atmoStrength, initialPlacement]);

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
      atmoGeometry?.dispose();
      surfaceMaterial.dispose();
      atmoMaterial?.dispose();
    };
  }, [sphereGeometry, atmoGeometry, surfaceMaterial, atmoMaterial]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    simTimeRef.current += dt * (0.2 + flowSpeed * 0.8);

    orbitAngleRef.current = advanceOrbitAngle(
      orbitAngleRef.current,
      dt,
      flowSpeed,
      orbitConfig.baseAngularSpeed,
    );
    evaluateOrbitPosition(orbitAngleRef.current, orbitConfig, _planetPos);
    computeSunDirectionFromPosition(_planetPos, _sunDir);

    if (groupRef.current) {
      groupRef.current.position.set(_planetPos.x, _planetPos.y, _planetPos.z);
    }

    surfaceMaterial.uniforms.uSunDir.value.set(
      _sunDir.x,
      _sunDir.y,
      _sunDir.z,
    );
    if (kind === 'venus' && surfaceMaterial.uniforms.uTime) {
      surfaceMaterial.uniforms.uTime.value = simTimeRef.current;
    }
    if (atmoMaterial) {
      atmoMaterial.uniforms.uSunDir.value.set(_sunDir.x, _sunDir.y, _sunDir.z);
    }

    if (meshRef.current) {
      meshRef.current.rotation.y += dt * spinSpeed * (0.25 + flowSpeed * 0.75);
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
      <group rotation={[0.05, 0, -axialTiltRad]}>
        <mesh
          ref={meshRef}
          geometry={sphereGeometry}
          material={surfaceMaterial}
          renderOrder={1}
        />
        {atmoGeometry && atmoMaterial && (
          <mesh
            geometry={atmoGeometry}
            material={atmoMaterial}
            renderOrder={2}
          />
        )}
      </group>
    </group>
  );
}
