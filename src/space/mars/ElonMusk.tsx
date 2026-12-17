'use client';
/**
 * 화성 기지: 일론 머스크(바다 캐릭터와 같은 아바타 리그, 검은 래시가드 = 검은 티셔츠),
 * 사이버트럭과 스타십(모두 프로시저럴, 모델 파일 없음). 지구 쪽 면 가운데에 서 있다.
 * 다가오면 플레이어 쪽으로 돌아서고, 말을 걸면(E) 손을 흔들며 "화성 갈끄니까~" → 레이스 초대.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Material,
  type BufferGeometry,
  Shape,
  SRGBColorSpace,
  type Sprite,
  Vector2,
  Vector3,
} from 'three';
import { dampAngle } from '@/src/lib/math';
import { engine } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { SwimAnimator, P } from '@/src/game/player/swimAnimation';
import { Stroke } from '@/src/game/player/PlayerController';
import type { Appearance } from '@/src/game/player/appearance';
import { spaceFlight } from '../flightState';
import { SPACE, unitsToKm } from '../spaceMath';
import { walkPose } from '../walkPose';
import { bodySpot } from '../moonRabbits/rabbitState';
import { ELON, ELON_LAYOUT, elonRt, useElon } from './elonState';
import { talkToElon } from './actions';

/** 일론 외형: 짧은 갈색 머리, 검은 래시가드(티셔츠처럼), 웃는 얼굴 */
const ELON_LOOK: Appearance = {
  body: 'sturdy',
  height: 1.08,
  skin: '#F5D7C3',
  hairStyle: 'short',
  hairColor: '#3B2418',
  suit: 'rashguard',
  suitAccent: '#1E2A38',
  goggles: false,
  swimCap: false,
  face: { eyes: 'smile', mouth: 'grin', brows: 'straight', blush: false },
};
const ELON_SHIRT = '#1d1f24';

const mats = {
  steel: new MeshStandardMaterial({ color: '#b8bcc2', metalness: 0.85, roughness: 0.32 }),
  glass: new MeshStandardMaterial({ color: '#10141a', metalness: 0.4, roughness: 0.15 }),
  tire: new MeshStandardMaterial({ color: '#161616', roughness: 0.9 }),
  hub: new MeshStandardMaterial({ color: '#3a3d42', metalness: 0.6, roughness: 0.4 }),
  white: new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2.2 }),
  red: new MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff2020', emissiveIntensity: 2.2 }),
  ship: new MeshStandardMaterial({ color: '#cfd3d8', metalness: 0.9, roughness: 0.28 }),
  shipDark: new MeshStandardMaterial({ color: '#2b2e33', metalness: 0.5, roughness: 0.6 }),
};

function mesh(parent: Group, g: BufferGeometry, m: Material, x = 0, y = 0, z = 0): Mesh {
  const o = new Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

/** 사이버트럭(로컬: 길이 X, 앞 +X, 바닥 y=0). 옆모습 다각형을 밀어 만든다 */
function createCybertruck(): Group {
  const g = new Group();
  const body = new Shape();
  body.moveTo(2.85, 0.48);
  body.lineTo(2.85, 0.98);
  body.lineTo(0.25, 1.92);
  body.lineTo(-2.85, 1.3);
  body.lineTo(-2.85, 0.48);
  body.closePath();
  const bodyGeo = new ExtrudeGeometry(body, { depth: 2.0, bevelEnabled: false }).translate(0, 0, -1.0);
  mesh(g, bodyGeo, mats.steel);
  // 옆 유리: 차체보다 살짝 넓게 밀어 옆면에 검은 띠로 보이게
  const win = new Shape();
  win.moveTo(1.75, 1.33);
  win.lineTo(0.25, 1.86);
  win.lineTo(-1.3, 1.58);
  win.lineTo(-1.3, 1.3);
  win.closePath();
  mesh(g, new ExtrudeGeometry(win, { depth: 2.04, bevelEnabled: false }).translate(0, 0, -1.02), mats.glass);
  // 앞유리(경사면 위 얇은 판)
  // 보닛~지붕 경사선(2.85, 0.98) → (0.25, 1.92) 위, x = 1.0 지점
  const ws = mesh(g, new BoxGeometry(1.6, 0.02, 1.8), mats.glass, 1.0, 0.98 + ((2.85 - 1.0) / 2.6) * 0.94 + 0.012, 0);
  ws.rotation.z = Math.atan2(0.98 - 1.92, 2.85 - 0.25);
  // 앞 라이트 바(흰색), 뒤 라이트 바(빨강)
  mesh(g, new BoxGeometry(0.03, 0.05, 1.9), mats.white, 2.86, 0.95, 0);
  mesh(g, new BoxGeometry(0.03, 0.06, 1.9), mats.red, -2.86, 1.22, 0);
  // 바퀴
  const tire = new CylinderGeometry(0.44, 0.44, 0.32, 24).rotateX(Math.PI / 2);
  const hub = new CylinderGeometry(0.26, 0.26, 0.34, 16).rotateX(Math.PI / 2);
  for (const x of [-1.85, 1.85])
    for (const z of [-0.88, 0.88]) {
      mesh(g, tire, mats.tire, x, 0.44, z);
      mesh(g, hub, mats.hub, x, 0.44, z);
    }
  return g;
}

/** 스타십(바닥 y=0): 원통 몸체 + 뾰족한 머리 + 날개 4장 + 다리 */
function createStarship(): Group {
  const g = new Group();
  const R = 1.5;
  mesh(g, new CylinderGeometry(R, R, 14, 32), mats.ship, 0, 7.6, 0);
  const nose: Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    nose.push(new Vector2(R * Math.sqrt(1 - t * t) + 0.001, t * 4.2));
  }
  mesh(g, new LatheGeometry(nose, 32), mats.ship, 0, 14.6, 0);
  const flap = new BoxGeometry(0.12, 2.6, 1.1);
  for (const [s, y] of [
    [1, 2.6],
    [-1, 2.6],
    [1, 13],
    [-1, 13],
  ] as const) {
    mesh(g, flap, mats.shipDark, s * (R + 0.3), y, 0);
  }
  const leg = new CylinderGeometry(0.12, 0.18, 1.4, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const l = mesh(g, leg, mats.shipDark, Math.cos(a) * (R - 0.2), 0.7, Math.sin(a) * (R - 0.2));
    l.rotation.z = Math.cos(a) * 0.25;
    l.rotation.x = -Math.sin(a) * 0.25;
  }
  // 엔진 아래 검은 띠
  mesh(g, new CylinderGeometry(R * 1.01, R * 1.01, 0.5, 32), mats.shipDark, 0, 0.85, 0);
  return g;
}

/** 멀리서도 보이는 표지(화면 크기 고정 스프라이트) */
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
    g.fillStyle = '#d2452b';
    g.font = '800 46px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🚀 화성 갈끄니까~', 256, 64);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const basis = new Matrix4();
const axR = new Vector3();
const axU = new Vector3();
const axF = new Vector3();
const face = { speed: 0, breathing: false, happy: false };

export function ElonMusk() {
  const group = useRef<Group>(null);
  const beacon = useRef<Sprite>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const beaconTex = useMemo(() => beaconTexture(), []);
  useEffect(() => () => beaconTex.dispose(), [beaconTex]);
  // 한 useMemo에서 장면 전체를 만든다(StrictMode에서 부모가 바뀌어 사라지는 문제 방지: MoonRabbits와 같은 이유)
  const { scene, rig, anim } = useMemo(() => {
    const g = new Group();
    const rig = createSwimmer(ELON_LOOK, ELON_SHIRT);
    g.add(rig.root);
    const truck = createCybertruck();
    truck.position.set(ELON_LAYOUT.truck.x, 0, ELON_LAYOUT.truck.z);
    truck.rotation.y = 0.5;
    g.add(truck);
    const ship = createStarship();
    ship.position.set(ELON_LAYOUT.ship.x, 0, ELON_LAYOUT.ship.z);
    g.add(ship);
    return { scene: g, rig, anim: new SwimAnimator(Stroke.Tread) };
  }, []);

  // 자리(화성 중심 → 지구 쪽 표면) + 근접 판정. 카메라·플레이어보다 먼저
  useEffect(() => {
    let acc = 1;
    return registerSystem(ORDER.player - 0.5, (dt) => {
      const s = bodySpot(spaceFlight.ctrl.mars, SPACE.marsR, elonRt.spot);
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
      const near = d < ELON.talkDist;
      const b = beacon.current;
      if (b) {
        b.visible = d > 40;
        const k = d > 2500 ? 0.26 : 0.32;
        b.scale.set(k, k * (160 / 512), 1);
      }
      const km = Math.round(unitsToKm(Math.max(0, d - ELON.talkDist)));
      const st = useElon.getState();
      if (st.near !== near || st.km !== km) useElon.setState({ near, km, ...(near ? {} : { offer: false }) });
      if (d < ELON.noticeDist && !elonRt.noticed) {
        elonRt.noticed = true;
        useGame.getState().pushToast({ title: '🚀 일론 머스크가 화성 기지에 있어요!', sub: '가까이 가서 E로 말 걸기 · 테슬라 레이스 1000점이면 테슬라 수모', key: 'elon', ttl: 5500 });
      }
    });
  }, []);

  // 애니메이션: 평소엔 지구 쪽을 보고 서 있다가, 가까이 오면 플레이어를 보고, 말할 땐 손 흔들기
  useEffect(() => {
    let yaw = Math.PI;
    return registerSystem(ORDER.fx, (dt) => {
      const t = engine.time;
      const talkT = t - elonRt.talkAt;
      const talking = talkT >= 0 && talkT < ELON.talkSec;
      const s = elonRt.spot;
      const me = spaceFlight.ctrl.pos;
      const rx = (me.x - s.p.x) * s.right.x + (me.y - s.p.y) * s.right.y + (me.z - s.p.z) * s.right.z;
      const rz = (me.x - s.p.x) * s.fwd.x + (me.y - s.p.y) * s.fwd.y + (me.z - s.p.z) * s.fwd.z;
      const near = useElon.getState().near;
      // 아바타 정면은 −Z: (dx, dz)를 보려면 yaw = atan2(−dx, −dz)
      const want = near || talking ? Math.atan2(-(rx - ELON_LAYOUT.elon.x), -(rz - ELON_LAYOUT.elon.z)) : Math.PI;
      yaw = dampAngle(yaw, want, 5, dt);
      anim.update(dt, Stroke.Tread, 0);
      const pose = anim.pose;
      walkPose(0, 0, 0, t, pose);
      // 팔짱 낀 듯 살짝 굽힌 팔, 몸을 살짝 흔든다
      pose[P.elL] = pose[P.elR] = 0.7;
      pose[P.headY] = Math.sin(t * 0.7) * 0.15;
      if (talking) {
        // 오른손 흔들기 + 왼손 허리
        pose[P.shRspread] = 2.4 + Math.sin(t * 11) * 0.3;
        pose[P.elR] = 0.45;
        pose[P.shLspread] = 0.5;
        pose[P.elL] = 1.2;
        pose[P.headX] = -0.1;
      }
      rig.applyPose(pose);
      face.happy = talking;
      rig.update(dt, face);
      rig.setBody(ELON_LAYOUT.elon.x, SPACE.walk.stand * ELON_LOOK.height, ELON_LAYOUT.elon.z, yaw, 0);
      const el = bubble.current;
      if (el) {
        const want = talking ? '' : 'none';
        if (el.style.display !== want) el.style.display = want;
        if (talking && el.textContent !== `${elonRt.bubble} 🚀`) el.textContent = `${elonRt.bubble} 🚀`;
      }
      const tg = tag.current;
      if (tg) {
        const show = near && !talking ? '' : 'none';
        if (tg.style.display !== show) tg.style.display = show;
      }
    });
  }, [rig, anim]);

  return (
    <group ref={group}>
      <primitive object={scene} />
      <sprite ref={beacon} position={[0, 8, 0]} renderOrder={4} frustumCulled={false} center={[0.5, 0]}>
        <spriteMaterial map={beaconTex} sizeAttenuation={false} transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </sprite>
      {/* 그늘 쪽이어도 기지가 보이도록 작은 조명 */}
      <pointLight position={[0.5, 4, 3.5]} intensity={18} distance={18} decay={1.6} color="#ffe6cf" />
      <pointLight position={[-3, 3, -2]} intensity={6} distance={14} decay={1.6} color="#ffb48a" />
      <group position={[ELON_LAYOUT.elon.x, 2.45, ELON_LAYOUT.elon.z]}>
        <Html center zIndexRange={[17, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={bubble} className="rabbit-bubble" style={{ display: 'none' }}>
            {ELON.line} 🚀
          </div>
          <div ref={tag} className="rabbit-bubble" style={{ display: 'none', opacity: 0.85 }}>
            {ELON.name}
          </div>
        </Html>
      </group>
      {/* 일론을 클릭해도 말 걸기 */}
      <mesh
        position={[ELON_LAYOUT.elon.x, 1.0, ELON_LAYOUT.elon.z]}
        onClick={(e) => {
          e.stopPropagation();
          talkToElon();
        }}
      >
        <boxGeometry args={[1.2, 2.1, 1.0]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
