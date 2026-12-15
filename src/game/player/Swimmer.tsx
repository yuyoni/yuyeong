'use client';
/**
 * 프로시저럴 사람 아바타(05 문서 7절). 본인/원격 플레이어 공용.
 * root → body → pelvis → spine → (head, shoulderL/R → elbow → hand), hipL/R → knee → foot
 *
 * 외형은 appearance.ts의 시드 기반 Appearance로 정한다. 지오메트리는 모든 아바타가 공유하고,
 * 머티리얼은 (피부색 / 머리색 / 수영복 주·보조색 / 얼굴 조합·표정)별로 캐시해서 공유한다.
 * 아바타 1명당 메시: 몸 15 + 얼굴 1 + 머리 1~4 + 물안경 0~1 (예전 19개와 비슷)
 */
import {
  BoxGeometry,
  BufferGeometry,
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
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noiseGlsl, voronoiGlsl } from '@/src/game/shaders/common';
import { shared } from '@/src/game/shaders/uniforms';
import { P, type Pose } from './swimAnimation';
import { type Appearance, type BodyType, type HairStyle } from './appearance';
import { faceMaterial, type Expression } from './faceTexture';
import { HairSpring } from './hairSpring';

const HEAD_R = 0.2;
const HEAD_Y = 0.18;

function sphereCap(r: number, theta: number, rotX: number, y = HEAD_Y, z = 0): BufferGeometry {
  const g = new SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, theta);
  g.rotateX(rotX);
  g.translate(0, y, z);
  return g;
}

/** 얼굴을 비우고 옆/뒤만 덮는 껍질(단발/긴 머리) */
function sideShell(r: number, thetaStart: number, thetaLen: number, open = 0.95): BufferGeometry {
  const g = new SphereGeometry(r, 20, 10, (3 * Math.PI) / 2 + open, Math.PI * 2 - open * 2, thetaStart, thetaLen);
  g.translate(0, HEAD_Y, 0);
  return g;
}

function merge(list: BufferGeometry[]): BufferGeometry {
  const nonIndexed = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const m = mergeGeometries(nonIndexed, false);
  for (const g of list) g.dispose();
  return m ?? new BufferGeometry();
}

function curlyGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [sphereCap(0.212, Math.PI * 0.55, 0.3)];
  // 정수리~뒤통수에 작은 공 12개(결정적 배치)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ring = i % 2 === 0 ? 0.55 : 0.95;
    const s = new SphereGeometry(0.075, 8, 6);
    const x = Math.cos(a) * Math.sin(ring) * 0.2;
    const z = Math.sin(a) * Math.sin(ring) * 0.2 + 0.03;
    const y = Math.cos(ring) * 0.2;
    // 얼굴 쪽(-Z 앞)은 이마 위로만
    s.translate(x, HEAD_Y + y + (z < -0.1 ? 0.04 : 0), z < -0.12 ? -0.12 : z);
    parts.push(s);
  }
  return merge(parts);
}

// ── 공유 지오메트리(모든 아바타가 같이 씀) ──
const geo = {
  head: new SphereGeometry(HEAD_R, 20, 14),
  /** 얼굴 데칼: 머리 앞(-Z) 구면 조각, UV가 조각 전체를 덮는다 */
  face: new SphereGeometry(HEAD_R + 0.002, 18, 14, (3 * Math.PI) / 2 - 0.85, 1.7, Math.PI / 2 - 0.72, 1.5).translate(0, HEAD_Y, 0),
  torso: new CapsuleGeometry(0.16, 0.3, 6, 14),
  pelvis: new SphereGeometry(0.16, 14, 10),
  upperArm: new CapsuleGeometry(0.055, 0.2, 4, 8),
  foreArm: new CapsuleGeometry(0.047, 0.19, 4, 8),
  hand: new BoxGeometry(0.08, 0.13, 0.035),
  thigh: new CapsuleGeometry(0.078, 0.27, 4, 10),
  calf: new CapsuleGeometry(0.058, 0.27, 4, 8),
  foot: new BoxGeometry(0.085, 0.045, 0.2),
  swimCap: sphereCap(0.218, Math.PI * 0.52, 0.5),
  goggles: merge([
    (() => {
      const g = new TorusGeometry(0.212, 0.012, 4, 28);
      g.rotateX(Math.PI / 2 - 0.55);
      g.translate(0, HEAD_Y + 0.05, 0.03);
      return g;
    })(),
    ...[-1, 1].map((s) => {
      const g = new TorusGeometry(0.05, 0.018, 6, 14);
      g.rotateX(-0.75);
      g.translate(s * 0.075, HEAD_Y + 0.17, -0.13);
      return g;
    }),
  ]),
  ponyTie: new SphereGeometry(0.045, 8, 6).translate(0, HEAD_Y + 0.06, 0.2),
  /** 체인 조각: 원점이 위쪽 끝 */
  ponySeg: new CapsuleGeometry(0.045, 0.12, 4, 8).translate(0, -0.1, 0),
  longSeg: new CapsuleGeometry(0.08, 0.16, 4, 10).scale(1.55, 1, 0.45).translate(0, -0.13, 0),
};

const HAIR_GEO: Record<HairStyle, BufferGeometry> = {
  short: merge([sphereCap(0.218, Math.PI * 0.55, 0.38), sideShell(0.214, Math.PI * 0.35, Math.PI * 0.22, 1.1)]),
  buzz: sphereCap(0.206, Math.PI * 0.5, 0.32),
  bob: merge([sphereCap(0.22, Math.PI * 0.5, 0.3), sideShell(0.226, Math.PI * 0.3, Math.PI * 0.42)]),
  ponytail: merge([sphereCap(0.217, Math.PI * 0.55, 0.33), sideShell(0.214, Math.PI * 0.35, Math.PI * 0.2, 1.1)]),
  curly: curlyGeometry(),
  bun: merge([sphereCap(0.217, Math.PI * 0.55, 0.33), new SphereGeometry(0.1, 12, 8).translate(0, HEAD_Y + 0.21, 0.1)]),
  long: merge([sphereCap(0.22, Math.PI * 0.5, 0.3), sideShell(0.226, Math.PI * 0.3, Math.PI * 0.5)]),
};

const BODY_SHAPE: Record<BodyType, { w: number; limb: number }> = {
  thin: { w: 0.86, limb: 0.88 },
  normal: { w: 1, limb: 1 },
  sturdy: { w: 1.2, limb: 1.14 },
};

/**
 * 공통 셰이더 패치:
 * - 수중 코스틱(얕을수록 강함)
 * - 검은 실루엣 방지: 알베도 6% 자체 발광 하한 + 수중 산란광
 * - 수영복 보조색 띠(uAccentAmt > 0일 때, 오브젝트 공간 y 기준)
 */
function patch(m: MeshStandardMaterial, accent: Color | null = null): MeshStandardMaterial {
  const uAccent = { value: accent ?? new Color(0, 0, 0) };
  const uAccentAmt = { value: accent ? 1 : 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.uTime;
    s.uniforms.uCaustics = shared.uCaustics;
    s.uniforms.uNoiseOffset = shared.uNoiseOffset;
    s.uniforms.uSunColor = shared.uSunColor;
    s.uniforms.uSunIntensity = shared.uSunIntensity;
    s.uniforms.uUwFogColor = shared.uUwFogColor;
    s.uniforms.uAccent = uAccent;
    s.uniforms.uAccentAmt = uAccentAmt;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCWorld;\nvarying float vCUp;\nvarying vec3 vCLocal;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvCWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCUp = normalize(mat3(modelMatrix) * objectNormal).y;\nvCLocal = transformed;',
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
uniform vec3 uAccent;
uniform float uAccentAmt;
varying vec3 vCWorld;
varying float vCUp;
varying vec3 vCLocal;
${noiseGlsl}
${voronoiGlsl}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (uAccentAmt > 0.0) {
  float band = smoothstep(0.86, 0.9, abs(sin(vCLocal.y * 9.0 + 0.6)));
  diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, band * uAccentAmt);
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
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
  // 텍스처 유무만 다르고 나머지 코드는 같으므로 프로그램을 공유한다
  m.customProgramCacheKey = () => `yy-swimmer-${m.map ? 1 : 0}`;
  return m;
}

const mats = new Map<string, MeshStandardMaterial>();
function cached(key: string, make: () => MeshStandardMaterial): MeshStandardMaterial {
  let m = mats.get(key);
  if (!m) {
    m = make();
    mats.set(key, m);
  }
  return m;
}
const skinMat = (tone: string) => cached(`skin|${tone}`, () => patch(new MeshStandardMaterial({ color: tone, roughness: 0.7 })));
const hairMat = (c: string) => cached(`hair|${c}`, () => patch(new MeshStandardMaterial({ color: c, roughness: 0.55 })));
const capMat = (c: string) => cached(`cap|${c}`, () => patch(new MeshStandardMaterial({ color: c, roughness: 0.35 })));
/** 수영복: 주 색 그대로(예전 0.45배 감광이 검게 보이는 원인 중 하나였다) + 보조색 띠 */
const suitMat = (main: string, accent: string) =>
  cached(`suit|${main}|${accent}`, () => patch(new MeshStandardMaterial({ color: main, roughness: 0.5 }), new Color(accent)));
const goggleMat = patch(new MeshStandardMaterial({ color: '#25364A', roughness: 0.25, metalness: 0.3 }));
const facePatch = (m: MeshStandardMaterial) => {
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  return patch(m);
};

function part(g: BufferGeometry, m: Material, x = 0, y = 0, z = 0): Mesh {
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

export interface FaceState {
  speed: number;
  /** 수면에서 숨쉬는 중(입 "o") */
  breathing: boolean;
  /** 하트 이모트 등(웃는 눈) */
  happy: boolean;
}

export interface SwimmerRig {
  root: Group;
  /** 머리 꼭대기 근처(이모트/태그 기준점) */
  headTop: Object3D;
  /** 포즈 적용(바디 방향은 별도 setBody). rootY는 월드 위 방향 */
  applyPose(p: Pose): void;
  setBody(x: number, y: number, z: number, yaw: number, pitch: number): void;
  /** 머리카락 스프링, 눈 깜박임, 표정 */
  update(dt: number, s: FaceState): void;
  setColor(color: string): void;
  /** 메시 수(드로우 콜 예산 확인용) */
  meshCount: number;
  dispose(): void;
}

/** 외형(appearance)과 주 색(color: 플레이어가 고른 색)으로 아바타를 만든다 */
export function createSwimmer(ap: Appearance, color: string): SwimmerRig {
  const skin = skinMat(ap.skin);
  const shape = BODY_SHAPE[ap.body];
  let suit = suitMat(color, ap.suitAccent);

  const root = new Group();
  root.rotation.order = 'YXZ';
  const body = new Group();
  body.scale.setScalar(0.95 * ap.height);
  root.add(body);

  const pelvis = joint(body, 0, -0.08, 0);
  const pelvisMesh = part(geo.pelvis, suit);
  pelvisMesh.scale.set(1.05 * shape.w, 0.8, 0.8 * shape.w);
  pelvis.add(pelvisMesh);

  const spine = joint(pelvis, 0, 0.02, 0);
  // 수영복 종류: 원피스/래시가드는 몸통이 수영복, 트렁크는 몸통이 피부
  const torsoSuit = ap.suit !== 'trunks';
  const torso = part(geo.torso, torsoSuit ? suit : skin, 0, 0.27, 0);
  torso.scale.set(1.15 * shape.w, 1, 0.78 * shape.w * (ap.body === 'sturdy' ? 1.08 : 1));
  spine.add(torso);

  const head = joint(spine, 0, 0.6, 0);
  head.add(part(geo.head, skin));
  let expr: Expression = 'normal';
  const faceMesh = part(geo.face, faceMaterial(ap.face, ap.skin, expr, facePatch));
  faceMesh.renderOrder = 1;
  head.add(faceMesh);

  // 머리카락 / 수영모(25%: 머리카락을 가림)
  const hairChain: Group[] = [];
  let capMesh: Mesh | null = null;
  if (ap.swimCap) {
    capMesh = part(geo.swimCap, capMat(color));
    head.add(capMesh);
  } else {
    const hm = hairMat(ap.hairColor);
    head.add(part(HAIR_GEO[ap.hairStyle], hm));
    if (ap.hairStyle === 'ponytail' || ap.hairStyle === 'long') {
      const long = ap.hairStyle === 'long';
      const seg = long ? geo.longSeg : geo.ponySeg;
      if (!long) head.add(part(geo.ponyTie, hm));
      const b1 = joint(head, 0, HEAD_Y + (long ? -0.02 : 0.05), long ? 0.17 : 0.23);
      b1.add(part(seg, hm));
      const b2 = joint(b1, 0, long ? -0.24 : -0.19, 0);
      b2.add(part(seg, hm));
      hairChain.push(b1, b2);
    }
  }
  if (ap.goggles) head.add(part(geo.goggles, goggleMat));
  const headTop = new Object3D();
  headTop.position.set(0, 0.55, 0);
  head.add(headTop);

  const sleeve = ap.suit === 'rashguard';
  const sleeveMeshes: Mesh[] = [];
  const mkArm = (side: -1 | 1) => {
    const sh = joint(spine, side * 0.24 * (0.85 + 0.15 * shape.w), 0.5, 0);
    sh.rotation.order = 'YZX';
    const up = part(geo.upperArm, sleeve ? suit : skin, 0, -0.15, 0);
    up.scale.set(shape.limb, 1, shape.limb);
    sh.add(up);
    const el = joint(sh, 0, -0.3, 0);
    const fo = part(geo.foreArm, sleeve ? suit : skin, 0, -0.14, 0);
    fo.scale.set(shape.limb, 1, shape.limb);
    el.add(fo);
    el.add(part(geo.hand, skin, 0, -0.33, 0));
    if (sleeve) sleeveMeshes.push(up, fo);
    return { sh, el };
  };
  const mkLeg = (side: -1 | 1) => {
    const hip = joint(pelvis, side * 0.095 * shape.w, -0.06, 0);
    hip.rotation.order = 'ZXY';
    const th = part(geo.thigh, skin, 0, -0.2, 0);
    th.scale.set(shape.limb, 1, shape.limb);
    hip.add(th);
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

  let meshCount = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) meshCount++;
  });

  let bodyPitch = 0;
  let rootY = 0;
  const spring = new HairSpring();
  const springSeed = ap.height * 37;
  let blinkIn = 2 + Math.random() * 3;
  let blinkLeft = 0;

  const setExpr = (e: Expression) => {
    if (e === expr) return;
    expr = e;
    faceMesh.material = faceMaterial(ap.face, ap.skin, e, facePatch);
  };

  return {
    root,
    headTop,
    meshCount,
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
    update(dt, s) {
      if (hairChain.length === 2) {
        spring.update(dt, s.speed, springSeed);
        // +x 회전 = 뒤(+Z)로 젖혀짐
        hairChain[0].rotation.x = 0.15 + spring.a1;
        hairChain[1].rotation.x = spring.a2;
      }
      // 3~6초마다 0.12초 깜박임
      if (blinkLeft > 0) blinkLeft -= dt;
      else {
        blinkIn -= dt;
        if (blinkIn <= 0) {
          blinkLeft = 0.12;
          blinkIn = 3 + Math.random() * 3;
        }
      }
      setExpr(s.happy ? 'happy' : blinkLeft > 0 ? 'blink' : s.breathing ? 'breath' : 'normal');
    },
    setColor(c) {
      suit = suitMat(c, ap.suitAccent);
      pelvisMesh.material = suit;
      if (torsoSuit) torso.material = suit;
      for (const m of sleeveMeshes) m.material = suit;
      if (capMesh) capMesh.material = capMat(c);
    },
    dispose() {
      // 지오메트리/머티리얼은 공유되므로 해제하지 않는다
      root.removeFromParent();
    },
  };
}
