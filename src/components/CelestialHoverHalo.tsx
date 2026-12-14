import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CELESTIAL_BODIES,
  CelestialBodyId,
  RegisteredCelestialBody,
} from '../config/celestialBodies';

interface CelestialHoverHaloProps {
  hoveredBodyIdRef: MutableRefObject<CelestialBodyId | null>;
  bodiesRef: MutableRefObject<Map<CelestialBodyId, RegisteredCelestialBody>>;
}

const haloVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Refined planet-colored volumetric hover halo:
 * - Soft radial atmospheric corona falloff in the planet's signature hue
 * - Whisper-thin luminous focus ring with gentle azimuthal shimmer
 * - Crisp translucent readability at every zoom level without visual clutter
 */
const haloFragmentShader = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uLimbRadius;

varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float angle = atan(p.y, p.x);

  // Soft volumetric planet-colored backlight hugging just beyond the planet limb
  float limbPeak = uLimbRadius;
  float innerGlow = exp(-pow((r - limbPeak) / 0.17, 2.0)) * smoothstep(limbPeak * 0.42, limbPeak * 0.92, r);
  float outerFeather = exp(-pow(max(r - limbPeak, 0.0) / 0.34, 2.0)) * (1.0 - smoothstep(0.72, 1.0, r));

  // Whisper-thin delicate diffraction shimmer right outside the limb (subtle, never heavy neon)
  float shimmerRadius = limbPeak + 0.055 + 0.008 * sin(uTime * 2.4);
  float ringDist = abs(r - shimmerRadius);
  float whisperRing = exp(-pow(ringDist / 0.014, 2.0)) * 0.34;
  float shimmer = 0.84 + 0.16 * sin(angle * 2.0 - uTime * 1.8);

  vec3 softHighlight = mix(uColor, vec3(1.0), 0.16);
  vec3 color =
    uColor * (innerGlow * 0.52 + outerFeather * 0.28) +
    softHighlight * (whisperRing * shimmer * 0.52);

  float alpha = (innerGlow * 0.42 + outerFeather * 0.24 + whisperRing * shimmer * 0.44) * uOpacity;
  alpha *= (1.0 - smoothstep(0.84, 1.0, r));

  if (alpha < 0.003) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

const _targetColor = new THREE.Color('#38bdf8');
const _worldPos = new THREE.Vector3();

function getHaloSizing(bodyId: CelestialBodyId): {
  radiusMultiplier: number;
  limbRadius: number;
} {
  switch (bodyId) {
    case 'saturn':
      return { radiusMultiplier: 5.8, limbRadius: 0.66 };
    case 'uranus':
      return { radiusMultiplier: 4.4, limbRadius: 0.60 };
    case 'sun':
      return { radiusMultiplier: 3.9, limbRadius: 0.56 };
    default:
      return { radiusMultiplier: 3.4, limbRadius: 0.56 };
  }
}

export function CelestialHoverHalo({
  hoveredBodyIdRef,
  bodiesRef,
}: CelestialHoverHaloProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const opacityRef = useRef(0);
  const scalePopRef = useRef(0.90);
  const lastBodyIdRef = useRef<CelestialBodyId | null>(null);

  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: haloVertexShader,
        fragmentShader: haloFragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color('#38bdf8') },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uLimbRadius: { value: 0.56 },
        },
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, rawDelta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const dt = Math.min(rawDelta, 0.05);
    material.uniforms.uTime.value += dt;

    const hoveredId = hoveredBodyIdRef.current;
    const activeId = hoveredId ?? lastBodyIdRef.current;

    if (hoveredId) {
      if (hoveredId !== lastBodyIdRef.current) {
        // Gentle reactive swell when cursor lands on a planet
        scalePopRef.current = 0.88;
        lastBodyIdRef.current = hoveredId;
      }
      _targetColor.set(CELESTIAL_BODIES[hoveredId].accentColor);
      material.uniforms.uColor.value.lerp(
        _targetColor,
        1 - Math.exp(-16 * dt),
      );
    }

    const targetOpacity = hoveredId ? 1 : 0;
    const targetPop = hoveredId ? 1 : 0.92;
    opacityRef.current = THREE.MathUtils.damp(
      opacityRef.current,
      targetOpacity,
      hoveredId ? 13 : 10,
      dt,
    );
    scalePopRef.current = THREE.MathUtils.damp(
      scalePopRef.current,
      targetPop,
      11,
      dt,
    );

    if (opacityRef.current < 0.008 || !activeId) {
      mesh.visible = false;
      if (!hoveredId) lastBodyIdRef.current = null;
      return;
    }

    const entry = bodiesRef.current.get(activeId);
    if (!entry) {
      mesh.visible = false;
      return;
    }

    entry.object.getWorldPosition(_worldPos);

    const dist = state.camera.position.distanceTo(_worldPos);
    const { radiusMultiplier, limbRadius } = getHaloSizing(activeId);
    // Crisp readability when zoomed far out; tight atmospheric backlight when zoomed up close
    const baseHalfExtent = Math.max(
      entry.radius * (radiusMultiplier * 0.5),
      dist * 0.030,
    );
    const breathe = 1 + Math.sin(material.uniforms.uTime.value * 2.4) * 0.018;
    const finalScale = baseHalfExtent * scalePopRef.current * breathe;

    // Soften halo intensity gently when camera is very close so zoomed-in planets look refined, not neon
    const angularSize = entry.radius / Math.max(dist, 0.1);
    const closeSoftening = THREE.MathUtils.lerp(
      0.86,
      0.46,
      THREE.MathUtils.clamp((angularSize - 0.05) / 0.16, 0, 1),
    );

    material.uniforms.uLimbRadius.value = limbRadius;
    mesh.visible = true;
    mesh.position.copy(_worldPos);
    mesh.quaternion.copy(state.camera.quaternion);
    mesh.scale.set(finalScale, finalScale, 1);
    material.uniforms.uOpacity.value = opacityRef.current * closeSoftening;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      visible={false}
      renderOrder={12}
      frustumCulled={false}
    />
  );
}
