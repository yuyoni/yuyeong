'use client';
/**
 * 프로시저럴 사람 아바타(05 문서 7절). 본인/원격 플레이어 공용.
 * root → pelvis → spine → (head, shoulderL/R → elbow → hand), hipL/R → knee → foot
 */
import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  type Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  Group,
} from 'three';
import { hashString } from '@/src/lib/math';
import { noiseGlsl, voronoiGlsl } from '@/src/game/shaders/common';
import { shared } from '@/src/game/shaders/uniforms';
import { P, type Pose } from './swimAnimation';

// ── 공유 지오메트리(모든 아바타가 같이 씀) ──
const geo = {
  head: new SphereGeometry(0.2, 20, 14),
  cap: new SphereGeometry(0.212, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  goggle: new TorusGeometry(0.05, 0.016, 6, 14),
  strap: new TorusGeometry(0.205, 0.012, 4, 24),
  torso: new CapsuleGeometry(0.16, 0.3, 6, 14),
  pelvis: new SphereGeometry(0.16, 14, 10),
  upperArm: new CapsuleGeometry(0.055, 0.2, 4, 8),
  foreArm: new CapsuleGeometry(0.047, 0.19, 4, 8),
  hand: new BoxGeometry(0.08, 0.13, 0.035),
  thigh: new CapsuleGeometry(0.078, 0.27, 4, 10),
  calf: new CapsuleGeometry(0.058, 0.27, 4, 8),
  foot: new BoxGeometry(0.085, 0.045, 0.2),
};

const SKIN_TONES = ['#E8C4A0', '#C99B72', '#8D5E3C'];

/** 수중일 때 아바타 위에 코스틱을 더한다(onBeforeCompile) */
function withCaustics(m: MeshStandardMaterial): MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.uTime;
    s.uniforms.uCaustics = shared.uCaustics;
    s.uniforms.uNoiseOffset = shared.uNoiseOffset;
    s.uniforms.uSunColor = shared.uSunColor;
    s.uniforms.uSunIntensity = shared.uSunIntensity;
    s.uniforms.uUwFogColor = shared.uUwFogColor;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCWorld;\nvarying float vCUp;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvCWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCUp = normalize(mat3(modelMatrix) * objectNormal).y;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uCaustics;
uniform vec2 uNoiseOffset;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uUwFogColor;
varying vec3 vCWorld;
varying float vCUp;
${noiseGlsl}
${voronoiGlsl}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
// 검은 실루엣 방지: 알베도의 6%를 자체 발광 하한으로, 수중에서는 물이 산란한 빛(수중 안개색)을 사방에서 받는다
totalEmissiveRadiance += diffuseColor.rgb * (0.06 + uUwFogColor * 2.5 * step(0.0, -vCWorld.y));`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
{
  float under = -vCWorld.y; // 해수면 y=0 기준(파도 무시)
  if (under > 0.0) {
    float c = caustics((vCWorld.xz + uNoiseOffset) * 0.35, uTime);
    float up = clamp(vCUp * 0.6 + 0.4, 0.0, 1.0);
    gl_FragColor.rgb += uSunColor * c * uCaustics * uSunIntensity * exp(-under / 25.0) * up * 0.35 * smoothstep(0.0, 0.4, under);
  }
}`,
      );
  };
  return m;
}

const skinMats = new Map<string, MeshStandardMaterial>();
const capMats = new Map<string, MeshStandardMaterial>();
const suitMats = new Map<string, MeshStandardMaterial>();
const goggleMat = withCaustics(new MeshStandardMaterial({ color: '#1A2230', roughness: 0.25, metalness: 0.3 }));
const tmpColor = new Color();

function skinMat(tone: string): MeshStandardMaterial {
  let m = skinMats.get(tone);
  if (!m) {
    m = withCaustics(new MeshStandardMaterial({ color: tone, roughness: 0.7 }));
    skinMats.set(tone, m);
  }
  return m;
}

function capMat(color: string): MeshStandardMaterial {
  let m = capMats.get(color);
  if (!m) {
    m = withCaustics(new MeshStandardMaterial({ color, roughness: 0.35 }));
    capMats.set(color, m);
  }
  return m;
}

function suitMat(color: string): MeshStandardMaterial {
  let m = suitMats.get(color);
  if (!m) {
    tmpColor.set(color).multiplyScalar(0.45);
    m = withCaustics(new MeshStandardMaterial({ color: tmpColor.clone(), roughness: 0.55 }));
    suitMats.set(color, m);
  }
  return m;
}

function part(g: (typeof geo)[keyof typeof geo], m: Material, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(g, m);
  mesh.position.set(x, y, z);
  return mesh;
}

function joint(parent: Object3D, x: number, y: number, z: number): Group {
  const g = new Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export interface SwimmerRig {
  root: Group;
  /** 머리 꼭대기 근처(이모트/태그 기준점) */
  headTop: Object3D;
  /** 포즈 적용(바디 방향은 별도 setBody). rootY는 월드 위 방향 */
  applyPose(p: Pose): void;
  setBody(x: number, y: number, z: number, yaw: number, pitch: number): void;
  setColor(color: string): void;
  dispose(): void;
}

/** id(닉네임 uuid)로 피부 톤을 정하고, color로 수영모/수영복 색을 정한다 */
export function createSwimmer(id: string, color: string): SwimmerRig {
  const tone = SKIN_TONES[hashString(id) % SKIN_TONES.length];
  const skin = skinMat(tone);
  let cap = capMat(color);
  let suit = suitMat(color);

  const root = new Group();
  root.rotation.order = 'YXZ';
  const body = new Group();
  body.scale.setScalar(0.95);
  root.add(body);

  const pelvis = joint(body, 0, -0.08, 0);
  const pelvisMesh = part(geo.pelvis, suit);
  pelvisMesh.scale.set(1.05, 0.8, 0.8);
  pelvis.add(pelvisMesh);

  const spine = joint(pelvis, 0, 0.02, 0);
  const torso = part(geo.torso, suit, 0, 0.27, 0);
  torso.scale.set(1.15, 1, 0.78);
  spine.add(torso);

  const head = joint(spine, 0, 0.6, 0);
  head.add(part(geo.head, skin, 0, 0.18, 0));
  const capMesh = part(geo.cap, cap, 0, 0.19, 0.01);
  capMesh.rotation.x = -0.25;
  head.add(capMesh);
  const gL = part(geo.goggle, goggleMat, -0.07, 0.2, -0.18);
  const gR = part(geo.goggle, goggleMat, 0.07, 0.2, -0.18);
  head.add(gL, gR);
  const strap = part(geo.strap, goggleMat, 0, 0.2, 0);
  strap.rotation.x = Math.PI / 2;
  strap.scale.set(1, 1.04, 1);
  head.add(strap);
  const headTop = new Object3D();
  headTop.position.set(0, 0.55, 0);
  head.add(headTop);

  const mkArm = (side: -1 | 1) => {
    const sh = joint(spine, side * 0.24, 0.5, 0);
    sh.rotation.order = 'YZX';
    sh.add(part(geo.upperArm, skin, 0, -0.15, 0));
    const el = joint(sh, 0, -0.3, 0);
    el.add(part(geo.foreArm, skin, 0, -0.14, 0));
    el.add(part(geo.hand, skin, 0, -0.33, 0));
    return { sh, el };
  };
  const mkLeg = (side: -1 | 1) => {
    const hip = joint(pelvis, side * 0.095, -0.06, 0);
    hip.rotation.order = 'ZXY';
    hip.add(part(geo.thigh, skin, 0, -0.2, 0));
    const kn = joint(hip, 0, -0.42, 0);
    kn.add(part(geo.calf, skin, 0, -0.2, 0));
    const ft = joint(kn, 0, -0.41, 0);
    ft.add(part(geo.foot, skin, 0, -0.02, -0.06));
    return { hip, kn, ft };
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  const legL = mkLeg(-1);
  const legR = mkLeg(1);

  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o);
  });

  let bodyPitch = 0;
  let rootY = 0;

  return {
    root,
    headTop,
    applyPose(p) {
      bodyPitch = p[P.bodyPitch];
      rootY = p[P.rootY];
      pelvis.rotation.set(0, p[P.bodyRoll], 0);
      spine.rotation.x = p[P.spine];
      head.rotation.set(p[P.headX], p[P.headY], 0);
      armL.sh.rotation.set(p[P.shLx], p[P.shLtwist], -p[P.shLspread]);
      armR.sh.rotation.set(p[P.shRx], -p[P.shRtwist], p[P.shRspread]);
      armL.el.rotation.x = p[P.elL];
      armR.el.rotation.x = p[P.elR];
      legL.hip.rotation.set(p[P.hipL], 0, -p[P.hipSpread]);
      legR.hip.rotation.set(p[P.hipR], 0, p[P.hipSpread]);
      legL.kn.rotation.x = -p[P.knL];
      legR.kn.rotation.x = -p[P.knR];
      legL.ft.rotation.x = -p[P.ankle];
      legR.ft.rotation.x = -p[P.ankle];
    },
    setBody(x, y, z, yaw, pitchAdd) {
      root.position.set(x, y + rootY, z);
      root.rotation.set(bodyPitch + pitchAdd, yaw, 0);
    },
    setColor(c) {
      cap = capMat(c);
      suit = suitMat(c);
      capMesh.material = cap;
      pelvisMesh.material = suit;
      torso.material = suit;
    },
    dispose() {
      // 지오메트리/머티리얼은 공유되므로 해제하지 않는다
      root.removeFromParent();
      meshes.length = 0;
    },
  };
}
