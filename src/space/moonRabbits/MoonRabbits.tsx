'use client';
/**
 * 달나라 토끼 두 마리(프로시저럴, 모델 파일 없음). 달의 지구 쪽 면에서 떡방아를 찧다가
 * 말을 걸면(E) 돌아서서 깡총 뛰며 "줴줴이야~", 같이 사진(F)을 찍으면 다 같이 포즈.
 * 사진은 렌더 직후의 WebGL 캔버스에 말풍선·캡션을 2D로 합성해 PNG로 만든다.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type PerspectiveCamera,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  CanvasTexture,
  SRGBColorSpace,
  type Sprite,
} from 'three';
import { damp, dampAngle } from '@/src/lib/math';
import { engine } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { formatStampDate } from '@/src/store/passport';
import { spaceFlight } from '../flightState';
import { unitsToKm } from '../spaceMath';
import { LAYOUT, RABBITS, moonSpot, rabbitRt, spotToWorld, usePhoto } from './rabbitState';
import { photoTaken, talkToRabbits } from './actions';

// ───── 재질·지오메트리(두 마리 공유) ─────
const mats = {
  fur: new MeshStandardMaterial({ color: '#fbf8f4', roughness: 0.85 }),
  pink: new MeshStandardMaterial({ color: '#ffb3c1', roughness: 0.7 }),
  cheek: new MeshStandardMaterial({ color: '#ff9fb2', roughness: 0.9, transparent: true, opacity: 0.85 }),
  dark: new MeshStandardMaterial({ color: '#2a1d22', roughness: 0.4 }),
  mouth: new MeshStandardMaterial({ color: '#c2455d', roughness: 0.6 }),
  wood: new MeshStandardMaterial({ color: '#8a5a36', roughness: 0.8 }),
  stone: new MeshStandardMaterial({ color: '#9a948c', roughness: 0.95 }),
  mochi: new MeshStandardMaterial({ color: '#fffdf5', roughness: 0.6 }),
  ribbon: new MeshStandardMaterial({ color: '#ff7a6b', roughness: 0.6 }),
};

const geo = {
  body: new SphereGeometry(0.4, 24, 18),
  head: new SphereGeometry(0.34, 28, 20),
  ear: new CapsuleGeometry(0.085, 0.46, 6, 12),
  earIn: new CapsuleGeometry(0.045, 0.36, 4, 10),
  eye: new SphereGeometry(0.045, 12, 10),
  shine: new SphereGeometry(0.014, 6, 6),
  happy: new TorusGeometry(0.045, 0.014, 6, 14, Math.PI),
  nose: new SphereGeometry(0.032, 10, 8),
  mouth: new SphereGeometry(0.05, 12, 10),
  cheek: new SphereGeometry(0.06, 12, 10),
  arm: new CapsuleGeometry(0.075, 0.18, 4, 10),
  foot: new SphereGeometry(0.11, 12, 10),
  tail: new SphereGeometry(0.12, 12, 10),
  pestle: new CylinderGeometry(0.035, 0.035, 0.75, 10),
  pestleHead: new CylinderGeometry(0.09, 0.09, 0.22, 14),
  mortar: new LatheGeometry(
    [
      [0.001, 0],
      [0.26, 0],
      [0.3, 0.06],
      [0.24, 0.12],
      [0.3, 0.32],
      [0.34, 0.42],
      [0.27, 0.42],
      [0.2, 0.25],
      [0.001, 0.22],
    ].map(([x, y]) => new Vector2(x, y)),
    24,
  ),
  mochi: new SphereGeometry(0.2, 16, 12),
  ribbon: new TorusGeometry(0.06, 0.025, 8, 14),
};

interface RabbitRig {
  root: Group;
  body: Group;
  head: Group;
  earL: Group;
  earR: Group;
  armL: Group;
  armR: Group;
  eyes: Object3D;
  happyEyes: Object3D;
  mouth: Mesh;
  /** 머리 위(말풍선·사진 말풍선 기준) */
  top: Object3D;
}

function add(parent: Object3D, g: SphereGeometry | CapsuleGeometry | TorusGeometry | CylinderGeometry | LatheGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(g, m);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** 토끼 한 마리(로컬: 위 +Y, 앞 +Z, 발바닥 y=0, 키 ≈ 1.75 귀 포함) */
function createRabbit(opts: { pestle: boolean; ribbon: boolean }): RabbitRig {
  const root = new Group();
  const body = new Group();
  root.add(body);
  const torso = add(body, geo.body, mats.fur, 0, 0.42, 0);
  torso.scale.set(1, 1.08, 0.92);
  const belly = add(body, geo.body, mats.mochi, 0, 0.38, 0.17);
  belly.scale.set(0.62, 0.7, 0.4);
  add(body, geo.tail, mats.fur, 0, 0.28, -0.38);
  for (const s of [-1, 1]) {
    const f = add(body, geo.foot, mats.fur, s * 0.17, 0.05, 0.16);
    f.scale.set(0.9, 0.5, 1.5);
  }
  const head = new Group();
  head.position.set(0, 0.95, 0.02);
  body.add(head);
  const skull = add(head, geo.head, mats.fur);
  skull.scale.set(1.08, 0.96, 0.98);
  // 귀: 밑동에서 접히도록 피벗
  const mkEar = (s: number) => {
    const e = new Group();
    e.position.set(s * 0.13, 0.26, -0.02);
    e.rotation.z = -s * 0.12;
    head.add(e);
    add(e, geo.ear, mats.fur, 0, 0.3, 0);
    add(e, geo.earIn, mats.pink, 0, 0.3, 0.05);
    return e;
  };
  const earL = mkEar(-1);
  const earR = mkEar(1);
  if (opts.ribbon) {
    const r = add(earR, geo.ribbon, mats.ribbon, 0.02, 0.1, 0.06);
    r.scale.set(1.4, 0.8, 1);
  }
  // 얼굴(앞 +Z)
  const eyes = new Group();
  head.add(eyes);
  for (const s of [-1, 1]) {
    add(eyes, geo.eye, mats.dark, s * 0.13, 0.04, 0.3);
    add(eyes, geo.shine, mats.mochi, s * 0.13 + 0.015, 0.06, 0.34);
  }
  const happyEyes = new Group();
  happyEyes.visible = false;
  head.add(happyEyes);
  for (const s of [-1, 1]) {
    // 반원 토러스(위로 볼록) = 웃는 눈 ^^
    add(happyEyes, geo.happy, mats.dark, s * 0.13, 0.03, 0.31);
  }
  add(head, geo.nose, mats.pink, 0, -0.03, 0.335);
  const mouth = add(head, geo.mouth, mats.mouth, 0, -0.11, 0.3);
  mouth.scale.set(1, 0.2, 0.5);
  for (const s of [-1, 1]) {
    const c = add(head, geo.cheek, mats.cheek, s * 0.21, -0.05, 0.26);
    c.scale.set(1, 0.6, 0.35);
  }
  const top = new Object3D();
  top.position.set(0, 0.95, 0);
  head.add(top);
  // 팔: 어깨 피벗
  const mkArm = (s: number) => {
    const a = new Group();
    a.position.set(s * 0.3, 0.62, 0.12);
    body.add(a);
    add(a, geo.arm, mats.fur, 0, -0.12, 0);
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  if (opts.pestle) {
    // 두 손으로 쥔 절굿공이(오른팔 끝에 붙여 팔과 같이 내려친다)
    const p = new Group();
    p.position.set(-0.3, -0.26, 0.08);
    p.rotation.z = Math.PI / 2;
    armR.add(p);
    add(p, geo.pestle, mats.wood, 0, 0, 0);
    const h = add(p, geo.pestleHead, mats.wood, 0, 0.42, 0);
    h.rotation.z = Math.PI / 2;
  }
  root.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = false;
  });
  return { root, body, head, earL, earR, armL, armR, eyes, happyEyes, mouth, top };
}

/** 받침 있으면 '과', 없으면 '와'(한글이 아니면 '와') */
export function withJosa(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return '와';
  return (c - 0xac00) % 28 === 0 ? '와' : '과';
}

const basis = new Matrix4();
const tmpV = new Vector3();
const axR = new Vector3();
const axU = new Vector3();
const axF = new Vector3();
const tmpP = { x: 0, y: 0, z: 0 };
const ndc = new Vector3();

/** 사진용: 우주 좌표 → 드로잉 버퍼 픽셀 */
function toPixel(cam: PerspectiveCamera, w: number, h: number, p: Vector3): { x: number; y: number; ok: boolean } {
  ndc.copy(p).project(cam);
  return { x: (ndc.x * 0.5 + 0.5) * w, y: (1 - (ndc.y * 0.5 + 0.5)) * h, ok: ndc.z < 1 && Math.abs(ndc.x) < 1.2 && Math.abs(ndc.y) < 1.2 };
}

function bubble(g: CanvasRenderingContext2D, x: number, y: number, text: string, k: number): void {
  g.font = `700 ${Math.round(17 * k)}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
  const w = g.measureText(text).width + 22 * k;
  const h = 32 * k;
  const bx = x - w / 2;
  const by = y - h - 8 * k;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.roundRect(bx, by, w, h, 14 * k);
  g.fill();
  g.beginPath();
  g.moveTo(x - 7 * k, by + h - 1);
  g.lineTo(x, by + h + 9 * k);
  g.lineTo(x + 7 * k, by + h - 1);
  g.fill();
  g.fillStyle = '#e2557a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, by + h / 2 + 1);
}

/** 멀리서도 보이는 토끼 마을 표지(화면 크기 고정 스프라이트, 캔버스 그림) */
function beaconTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.roundRect(16, 12, 480, 100, 50);
    g.fill();
    g.beginPath();
    g.moveTo(236, 110);
    g.lineTo(256, 150);
    g.lineTo(276, 110);
    g.fill();
    g.fillStyle = '#e2557a';
    g.font = '800 48px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🐰 줴줴이야~ 🐰', 256, 64);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function MoonRabbits() {
  const beacon = useRef<Sprite>(null);
  const beaconTex = useMemo(() => beaconTexture(), []);
  useEffect(() => () => beaconTex.dispose(), [beaconTex]);
  const group = useRef<Group>(null);
  const bubbleL = useRef<HTMLDivElement>(null);
  const bubbleR = useRef<HTMLDivElement>(null);
  // 토끼·절구를 한 useMemo에서 만든다: 나눠 만들면 StrictMode가 메모를 두 번 계산할 때
  // 토끼가 버려지는 쪽 그룹으로 옮겨 붙어(three의 add는 기존 부모에서 떼어 낸다) 화면에서 사라진다
  const { L, R, scene } = useMemo(() => {
    const L = createRabbit({ pestle: true, ribbon: false });
    const R = createRabbit({ pestle: false, ribbon: true });
    const g = new Group();
    L.root.position.set(LAYOUT.left.x, 0, LAYOUT.left.z);
    R.root.position.set(LAYOUT.right.x, 0, LAYOUT.right.z);
    g.add(L.root, R.root);
    const mortar = new Group();
    mortar.position.set(LAYOUT.mortar.x, 0, LAYOUT.mortar.z);
    add(mortar, geo.mortar, mats.stone);
    const m = add(mortar, geo.mochi, mats.mochi, 0, 0.33, 0);
    m.scale.set(1, 0.45, 1);
    g.add(mortar);
    return { L, R, scene: g };
  }, []);

  // 토끼 자리 계산(달 중심 → 지구 쪽 표면) + 근접 판정. 카메라·플레이어보다 먼저
  useEffect(() => {
    let acc = 1;
    return registerSystem(ORDER.player - 0.5, (dt) => {
      const s = moonSpot(spaceFlight.ctrl.moon, rabbitRt.spot);
      const g = group.current;
      if (g) {
        g.position.set(s.p.x, s.p.y, s.p.z);
        basis.makeBasis(axR.set(s.right.x, s.right.y, s.right.z), axU.set(s.up.x, s.up.y, s.up.z), axF.set(s.fwd.x, s.fwd.y, s.fwd.z));
        g.quaternion.setFromRotationMatrix(basis);
      }
      acc += dt;
      if (acc < 0.2) return;
      acc = 0;
      const me = spaceFlight.ctrl.pos;
      const d = Math.hypot(me.x - s.p.x, me.y - s.p.y, me.z - s.p.z);
      const near = d < RABBITS.talkDist;
      // 표지: 가까이 오면(토끼 말풍선이 보이는 거리) 숨기고, 멀수록 조금 작게
      const b = beacon.current;
      if (b) {
        b.visible = d > 30;
        const k = d > 1500 ? 0.26 : 0.32;
        b.scale.set(k, k * (160 / 512), 1);
      }
      const km = Math.round(unitsToKm(Math.max(0, d - RABBITS.talkDist)));
      const st = usePhoto.getState();
      if (st.near !== near || st.km !== km) usePhoto.setState({ near, km });
      if (d < RABBITS.noticeDist && !rabbitRt.noticed) {
        rabbitRt.noticed = true;
        useGame.getState().pushToast({ title: '🐰 달나라 토끼들이 떡방아를 찧고 있어요!', sub: '가까이 가서 E로 말 걸기 · F로 같이 사진', key: 'rabbits', ttl: 5500 });
      }
    });
  }, []);

  // 토끼 애니메이션
  useEffect(() => {
    const st = { yawL: 0.9, yawR: 0, blinkIn: 2.5, blink: 0 };
    return registerSystem(ORDER.fx, (dt) => {
      const t = engine.time;
      const phase = usePhoto.getState().phase;
      const talkT = t - rabbitRt.talkAt;
      const talking = talkT < RABBITS.talkSec;
      const posing = phase === 'shoot' || phase === 'review';
      const facing = talking || phase !== 'idle';
      // 플레이어 위치(토끼 자리 로컬)
      const s = rabbitRt.spot;
      const me = spaceFlight.ctrl.pos;
      const rx = (me.x - s.p.x) * s.right.x + (me.y - s.p.y) * s.right.y + (me.z - s.p.z) * s.right.z;
      const rz = (me.x - s.p.x) * s.fwd.x + (me.y - s.p.y) * s.fwd.y + (me.z - s.p.z) * s.fwd.z;
      const near = usePhoto.getState().near;
      // 바라보는 방향: 사진 땐 카메라(정면), 말할 땐 플레이어, 평소 왼쪽 토끼는 절구, 오른쪽은 가까우면 플레이어
      const toMe = (x: number, z: number) => Math.atan2(rx - x, rz - z);
      const yawL = phase !== 'idle' ? 0.25 : facing ? toMe(LAYOUT.left.x, LAYOUT.left.z) : Math.atan2(LAYOUT.mortar.x - LAYOUT.left.x, LAYOUT.mortar.z - LAYOUT.left.z);
      const yawR = phase !== 'idle' ? -0.25 : near ? toMe(LAYOUT.right.x, LAYOUT.right.z) : 0;
      st.yawL = dampAngle(st.yawL, yawL, 6, dt);
      st.yawR = dampAngle(st.yawR, yawR, 6, dt);
      L.root.rotation.y = st.yawL;
      R.root.rotation.y = st.yawR;
      // 깡총(말할 때 3번, 사진 포즈 때 한 번 높이)
      const hop = (o: number) => (talking ? Math.abs(Math.sin((talkT + o) * 7.5)) * 0.28 * Math.max(0, 1 - talkT / RABBITS.talkSec) : 0);
      // 사진 포즈 따라 하기: 점프면 셋이 같이 높이, 그 외엔 깡총
      const chosen = usePhoto.getState().pose;
      const st0 = t - rabbitRt.phaseAt;
      const pose = posing ? (chosen === 'jump' ? Math.sin(Math.min(1, st0 / 0.45) * Math.PI * 0.5) * Math.max(0, 1 - Math.max(0, st0 - 0.9) * 2) : Math.max(0, 1 - st0 * 1.6)) : 0;
      const lift = chosen === 'jump' ? 0.75 : 0.35;
      L.body.position.y = hop(0) + pose * lift + Math.sin(t * 2.1) * 0.01;
      R.body.position.y = hop(0.2) + pose * lift + Math.sin(t * 2.4 + 1) * 0.01;
      // 왼쪽 토끼: 떡방아(쿵-쿵). 말하거나 사진 땐 멈추고 팔 번쩍
      const pound = facing ? 0 : Math.max(0, Math.sin(t * 3.4));
      const cheer = posing || (talking && talkT < 1.6) ? 1 : 0;
      L.armR.rotation.x = damp(L.armR.rotation.x, cheer ? -2.6 : -0.6 - pound * 0.9 + 0.5, 12, dt);
      L.armL.rotation.x = damp(L.armL.rotation.x, cheer ? -2.6 : -0.9 - pound * 0.9 + 0.5, 12, dt);
      L.body.rotation.x = facing ? 0 : pound * 0.12;
      // 오른쪽 토끼: 평소 살랑, 말할 땐 손 흔들기, 사진 땐 V(만세)
      const wave = talking && !posing ? Math.sin(t * 12) * 0.5 : 0;
      R.armR.rotation.x = damp(R.armR.rotation.x, cheer ? -2.6 : talking ? -2.4 : -0.2 + Math.sin(t * 1.7) * 0.1, 10, dt);
      R.armR.rotation.z = talking && !posing ? wave : 0;
      R.armL.rotation.x = damp(R.armL.rotation.x, posing ? -2.6 : -0.2, 10, dt);
      // 귀 살랑, 신나면 쫑긋
      for (const [rig, o] of [
        [L, 0],
        [R, 1.3],
      ] as const) {
        const perk = talking || posing ? (chosen === 'bunny' ? -0.25 + Math.sin(t * 14) * 0.12 : 0) : 0.1;
        rig.earL.rotation.x = Math.sin(t * 1.6 + o) * 0.08 + perk;
        rig.earR.rotation.x = Math.sin(t * 1.6 + o + 0.6) * 0.08 + perk;
        rig.earL.rotation.z = 0.12 + Math.sin(t * 0.9 + o) * 0.05;
        rig.earR.rotation.z = -0.12 - Math.sin(t * 1.1 + o) * 0.05;
        rig.head.rotation.z = Math.sin(t * 0.8 + o) * 0.06;
        // 표정: 웃는 눈(^^) + 입 벌림
        const happy = talking || posing || phase === 'countdown' || phase === 'pick';
        rig.eyes.visible = !happy && st.blink <= 0;
        rig.happyEyes.visible = happy || st.blink > 0;
        const open = talking ? 0.6 + Math.abs(Math.sin(talkT * 14)) * 0.6 : posing ? 1.1 : 0.2;
        rig.mouth.scale.y = damp(rig.mouth.scale.y, open, 14, dt);
      }
      // 깜박임
      if (st.blink > 0) st.blink -= dt;
      else if ((st.blinkIn -= dt) <= 0) {
        st.blink = 0.13;
        st.blinkIn = 2.5 + Math.random() * 3;
      }
      // 말풍선
      const show = talking || posing;
      for (const el of [bubbleL.current, bubbleR.current]) {
        if (!el) continue;
        const want = show ? '' : 'none';
        if (el.style.display !== want) el.style.display = want;
      }
    });
  }, [L, R]);

  // 사진 캡처: 후처리 렌더(우선순위 1) 직후 같은 프레임에서 캔버스를 읽는다(preserveDrawingBuffer 불필요)
  useFrame((state) => {
    if (!rabbitRt.capture) return;
    rabbitRt.capture = false;
    const src = state.gl.domElement;
    const w = src.width;
    const h = src.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const g = out.getContext('2d');
    if (!g) return;
    g.drawImage(src, 0, 0);
    const k = h / 760;
    const cam = state.camera as PerspectiveCamera;
    const s = rabbitRt.spot;
    for (const rig of [L, R]) {
      rig.top.getWorldPosition(tmpV);
      const px = toPixel(cam, w, h, tmpV);
      if (px.ok) bubble(g, px.x, px.y, `${RABBITS.line} 🐰`, k);
    }
    spotToWorld(s, LAYOUT.player.x, LAYOUT.player.y + 0.95, LAYOUT.player.z, tmpP);
    const pp = toPixel(cam, w, h, tmpV.set(tmpP.x, tmpP.y, tmpP.z));
    if (pp.ok) bubble(g, pp.x, pp.y, '줴줴이야~!', k);
    // 폴라로이드 캡션
    const bar = Math.round(58 * k);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.fillRect(0, h - bar, w, bar);
    g.fillStyle = '#1c2a3a';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(20 * k)}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
    const name = useGame.getState().profile.name;
    g.fillText(`🌙 달나라에서 ${name}${withJosa(name)} 토끼들 · 줴줴이야~!`, 20 * k, h - bar / 2);
    g.textAlign = 'right';
    g.font = `500 ${Math.round(15 * k)}px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
    g.fillStyle = '#5b6b7b';
    g.fillText(`유영 · ${formatStampDate(Date.now())}`, w - 20 * k, h - bar / 2);
    photoTaken(out.toDataURL('image/png'));
  }, 2);

  return (
    <group ref={group}>
      <primitive object={scene} />
      {/* 멀리서 보이는 "줴줴이야~" 표지(화면 비율 크기라 지구 근처에서도 보인다) */}
      <sprite ref={beacon} position={[0, 6, 0]} renderOrder={4} frustumCulled={false} center={[0.5, 0]}>
        <spriteMaterial map={beaconTex} sizeAttenuation={false} transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </sprite>
      {/* 달 그림자 쪽이어도 귀엽게 보이도록 작은 조명 */}
      <pointLight position={[-0.2, 3.2, 2.6]} intensity={14} distance={14} decay={1.6} color="#fff2df" />
      <pointLight position={[0, 1.6, -2.5]} intensity={4} distance={8} decay={1.6} color="#b8c8ff" />
      <group position={[LAYOUT.left.x, 1.95, LAYOUT.left.z]}>
        <Html center zIndexRange={[17, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={bubbleL} className="rabbit-bubble" style={{ display: 'none' }}>
            {RABBITS.line} 🐰
          </div>
        </Html>
      </group>
      <group position={[LAYOUT.right.x, 2.05, LAYOUT.right.z]}>
        <Html center zIndexRange={[17, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={bubbleR} className="rabbit-bubble" style={{ display: 'none' }}>
            {RABBITS.line} 🐰
          </div>
        </Html>
      </group>
      {/* 토끼를 클릭해도 말 걸기 */}
      <mesh
        position={[-0.15, 0.9, 0]}
        onClick={(e) => {
          e.stopPropagation();
          talkToRabbits();
        }}
      >
        <boxGeometry args={[3.4, 1.9, 1.2]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
