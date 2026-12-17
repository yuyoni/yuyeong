'use client';
/**
 * 왁뿌 행성: 표면 전체가 왁뿌볼 껍질(구역마다 다른 종류). 걸을 때마다 발밑이 "빠지직" 갈라지고 금 사이로 말랑한 속이 보인다.
 * 점프 착지·우주에서 내려앉기는 크게 갈라진다. 착륙 지점 둘레의 커다란 왁뿌볼은 부딪히면 금이 가고,
 * 위에서 밟거나 여러 번 부딪히면 와장창 깨져 조각이 튀고 통통 튀어 오른다(잠시 뒤 새 왁뿌볼이 다시 생긴다).
 * 다른 사람이 걸어도 그 발자국에 금이 간다(소리 없이).
 */
import { useEffect, useMemo, useRef } from 'react';
import {
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Sprite,
  TetrahedronGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { engine } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { Stroke } from '@/src/game/player/PlayerController';
import { net } from '@/src/net/NetClient';
import { INTERP } from '@/src/net/interpolation';
import { createSpaceSample } from '@/src/net/spaceInterp';
import { spaceFlight } from '../flightState';
import { SPACE, unitsToKm, type Vec3 } from '../spaceMath';
import { spaceSfx } from '../audio/spaceSfx';
import { photoActive } from '../moonRabbits/rabbitState';
import { raceActive } from '../mars/elonState';
import { CRACK_MAX, stepKind } from './crackField';
import { PATTERN, WAKPPU_TYPES, ZONE_COUNT, tangentAxes, zoneAt } from './wakppuTypes';
import { WAKPPU_FACE, useWakppu, wakppuImpact, wakppuRt } from './wakppuState';
import { wakppuBallFrag, wakppuBallVert, wakppuPlanetFrag, wakppuVert } from './wakppuShader';

/** 공 상호작용 */
const BALL = {
  /** 플레이어 몸 반지름(u) */
  body: 0.55,
  /** 부딪힘 한 번에 금 진행 */
  bump: 0.34,
  /** 다 깨진 뒤 새 공이 생기기까지(초) */
  respawnSec: 18,
  /** 위에서 밟으면 튀어 오르는 속도 */
  bounceV: 6,
  shards: 160,
} as const;

const lin = (hex: string) => new Color(hex);
const typeUniforms = () => ({
  shell: WAKPPU_TYPES.map((t) => new Vector4(...lin(t.shell).toArray(), PATTERN[t.pattern])),
  shell2: WAKPPU_TYPES.map((t) => lin(t.shell2)),
  fill: WAKPPU_TYPES.map((t) => lin(t.fill)),
});

interface BallRt {
  mesh: Mesh;
  mat: ShaderMaterial;
  /** 공 중심(우주 좌표), 표면 법선(위), 반지름 */
  c: Vector3;
  up: Vector3;
  r: number;
  type: number;
  prog: number;
  pop: number;
  cool: number;
  squash: number;
  squashV: number;
  /** 다 깨진 시각(engine.time), 다시 생기는 중 크기 0..1 */
  brokeAt: number;
  grow: number;
}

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
    const grad = g.createLinearGradient(60, 0, 452, 0);
    grad.addColorStop(0, '#ff6fa8');
    grad.addColorStop(0.5, '#9b6bff');
    grad.addColorStop(1, '#2fb7ff');
    g.fillStyle = grad;
    g.font = '800 46px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🫧 왁뿌 행성 · 빠지직!', 256, 64);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const tmpM = new Matrix4();
const tmpQ = new Quaternion();
const tmpV = new Vector3();
const tmpS = new Vector3();
const yAxis = new Vector3(0, 1, 0);
const tmpObj = new Object3D();

export function WakppuPlanet() {
  const beacon = useRef<Sprite>(null);
  const beaconTex = useMemo(() => beaconTexture(), []);
  useEffect(() => () => beaconTex.dispose(), [beaconTex]);

  // 행성 + 공 + 조각을 한 useMemo에서(StrictMode에서 부모가 바뀌는 문제 방지)
  const built = useMemo(() => {
    const tu = typeUniforms();
    const zones = [...wakppuRt.zones];
    while (zones.length < ZONE_COUNT) zones.push(zones[zones.length - 1]);
    const planetMat = new ShaderMaterial({
      uniforms: {
        uSunDir: { value: new Vector3(0, 0, 1) },
        uCamPos: { value: new Vector3() },
        uRadius: { value: SPACE.wakppuR },
        uTime: { value: 0 },
        uZone: { value: zones.map((z) => new Vector4(z.dir.x, z.dir.y, z.dir.z, z.type)) },
        uShell: { value: tu.shell },
        uShell2: { value: tu.shell2 },
        uFill: { value: tu.fill },
        uCrackA: { value: Array.from({ length: CRACK_MAX }, () => new Vector4()) },
        uCrackB: { value: Array.from({ length: CRACK_MAX }, () => new Vector2()) },
      },
      vertexShader: wakppuVert,
      fragmentShader: wakppuPlanetFrag,
    });
    const planet = new Mesh(new SphereGeometry(SPACE.wakppuR, 192, 128), planetMat);
    planet.frustumCulled = false;
    // 공(종류별 색은 uniform, 지오메트리는 공유)
    const ballGeo = new SphereGeometry(1, 48, 32);
    const balls: BallRt[] = wakppuRt.balls.map((b, i) => {
      const t = WAKPPU_TYPES[b.type];
      const mat = new ShaderMaterial({
        uniforms: {
          uSunDir: planetMat.uniforms.uSunDir,
          uCamPos: planetMat.uniforms.uCamPos,
          uTime: planetMat.uniforms.uTime,
          uShellA: { value: lin(t.shell) },
          uShellB: { value: lin(t.shell2) },
          uFillC: { value: lin(t.fill) },
          uPatN: { value: PATTERN[t.pattern] },
          uUp: { value: new Vector3(0, 1, 0) },
          uProg: { value: 0 },
          uPop: { value: 0 },
          uHit: { value: new Vector3(0, 1, 0) },
          uSeed: { value: i * 1.37 },
        },
        vertexShader: wakppuBallVert,
        fragmentShader: wakppuBallFrag,
      });
      const mesh = new Mesh(ballGeo, mat);
      mesh.frustumCulled = false;
      return { mesh, mat, c: new Vector3(), up: new Vector3(), r: b.r, type: b.type, prog: 0, pop: 0, cool: 0, squash: 0, squashV: 0, brokeAt: -1, grow: 1 };
    });
    // 튀는 껍질 조각(우주 좌표, 인스턴스 하나)
    // 조명 없이 제 색 그대로(우주는 어두워서 표준 재질이면 검게 보인다)
    const shardMat = new MeshBasicMaterial();
    const shards = new InstancedMesh(new TetrahedronGeometry(0.16), shardMat, BALL.shards);
    shards.instanceMatrix.setUsage(DynamicDrawUsage);
    shards.frustumCulled = false;
    for (let i = 0; i < BALL.shards; i++) {
      shards.setColorAt(i, new Color('#ffffff'));
      tmpObj.scale.setScalar(0);
      tmpObj.updateMatrix();
      shards.setMatrixAt(i, tmpObj.matrix);
    }
    return { planet, planetMat, balls, shards };
  }, []);

  useEffect(() => {
    const { planet, planetMat, balls, shards } = built;
    const ctrl = spaceFlight.ctrl;
    const field = wakppuRt.field;
    const U = planetMat.uniforms;
    const crackA = U.uCrackA.value as Vector4[];
    const crackB = U.uCrackB.value as Vector2[];
    // 조각 물리(행성 중심 기준 중력)
    const sh = Array.from({ length: BALL.shards }, () => ({ p: new Vector3(), v: new Vector3(), spin: new Vector3(), life: 0 }));
    let shNext = 0;
    const spawnShards = (at: Vector3, up: Vector3, count: number, colA: string, colB: string, speed: number) => {
      const ca = new Color(colA);
      const cb = new Color(colB);
      for (let k = 0; k < count; k++) {
        const s = sh[shNext];
        const idx = shNext;
        shNext = (shNext + 1) % BALL.shards;
        s.p.copy(at);
        s.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
        s.v.addScaledVector(up, speed * (0.6 + Math.random()));
        s.spin.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
        s.life = 1.4 + Math.random() * 0.6;
        shards.setColorAt(idx, Math.random() < 0.5 ? ca : cb);
      }
      if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
    };
    // 공 자리(착륙 지점 기준 구면 위)
    const place = () => {
      const c = ctrl.wakppu;
      const face = WAKPPU_FACE;
      const { right, fwd } = tangentAxes(face);
      wakppuRt.balls.forEach((b, i) => {
        const B = balls[i];
        const R = SPACE.wakppuR;
        tmpV.set(face.x * R + right.x * b.x + fwd.x * b.z, face.y * R + right.y * b.x + fwd.y * b.z, face.z * R + right.z * b.x + fwd.z * b.z).normalize();
        B.up.copy(tmpV);
        // 살짝 파묻힌 채로 앉아 있다
        B.c.set(c.x, c.y, c.z).addScaledVector(tmpV, R + B.r * 0.86);
      });
    };
    place();
    let side = 1;
    let hudAcc = 1;
    let lastZone = -1;
    const seenTypes = new Set<number>();
    const remoteLast = new Map<string, Vec3>();
    const sample = createSpaceSample();
    const meDir = { x: 0, y: 0, z: 0 };
    let landed = false;

    const off = registerSystem(ORDER.player + 0.2, (dt) => {
      const t = engine.time;
      const c = ctrl.wakppu;
      planet.position.set(c.x, c.y, c.z);
      U.uTime.value = t;
      const s = spaceFlight.sun;
      (U.uSunDir.value as Vector3).set(s.x, s.y, s.z);
      const onWakppu = ctrl.walking && ctrl.ground === 'wakppu';
      const busy = photoActive() || raceActive();
      // ── 내 발자국 ──
      if (onWakppu && !busy) {
        for (const e of ctrl.events) {
          const f = ctrl.frame;
          meDir.x = ctrl.pos.x - c.x + f.r.x * side * 0.22;
          meDir.y = ctrl.pos.y - c.y + f.r.y * side * 0.22;
          meDir.z = ctrl.pos.z - c.z + f.r.z * side * 0.22;
          if (e === 'step') {
            side = -side;
            wakppuImpact(meDir, stepKind(ctrl.speed), t);
          } else if (e === 'touchdown') {
            wakppuImpact(meDir, 'jump', t);
            spawnShards(tmpV.set(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z).addScaledVector(tmpS.set(f.n.x, f.n.y, f.n.z), -0.9), tmpS, 8, '#ffffff', '#ffd6ec', 2.5);
          } else if (e === 'land') {
            wakppuImpact(meDir, 'land', t);
            if (!landed) {
              landed = true;
              useGame.getState().pushToast({ title: '🫧 왁뿌 행성에 내려왔어요!', sub: '걸을 때마다 빠지직 · 점프하면 크게 쩌적 · 커다란 왁뿌볼은 부딪히거나 밟아서 깨요', key: 'wakppu-land', ttl: 5500 });
            }
          }
        }
      }
      // ── 다른 사람 발자국(소리 없이 금만) ──
      const now = performance.now() - INTERP.delayMs;
      for (const p of net.store.peers.values()) {
        if (!p.space.sample(now, sample)) continue;
        const gx = sample.x - c.x;
        const gy = sample.y - c.y;
        const gz = sample.z - c.z;
        const gap = Math.hypot(gx, gy, gz) - SPACE.wakppuR;
        if (gap > SPACE.walk.stand + 0.6 || sample.stroke !== Stroke.Tread) {
          remoteLast.delete(p.id);
          continue;
        }
        const last = remoteLast.get(p.id);
        if (!last || Math.hypot(sample.x - last.x, sample.y - last.y, sample.z - last.z) > 1.5) {
          remoteLast.set(p.id, { x: sample.x, y: sample.y, z: sample.z });
          if (last) wakppuImpact({ x: gx, y: gy, z: gz }, 'remote', t);
        }
      }
      // ── 커다란 왁뿌볼 ──
      for (const B of balls) {
        B.cool = Math.max(0, B.cool - dt);
        // 다시 생기기: 깨지고 respawnSec 뒤 작아졌다가 새 종류로 커진다
        if (B.brokeAt > 0 && t - B.brokeAt > BALL.respawnSec) {
          B.grow -= dt * 2;
          if (B.grow <= 0) {
            B.grow = 0;
            B.brokeAt = -1;
            B.prog = B.pop = 0;
            B.type = (B.type + 5) % WAKPPU_TYPES.length;
            const ty = WAKPPU_TYPES[B.type];
            (B.mat.uniforms.uShellA.value as Color).set(ty.shell);
            (B.mat.uniforms.uShellB.value as Color).set(ty.shell2);
            (B.mat.uniforms.uFillC.value as Color).set(ty.fill);
            B.mat.uniforms.uPatN.value = PATTERN[ty.pattern];
          }
        } else if (B.brokeAt < 0 && B.grow < 1) B.grow = Math.min(1, B.grow + dt * 1.5);
        // 부딪힘·밟기
        const dx = ctrl.pos.x - B.c.x;
        const dy = ctrl.pos.y - B.c.y;
        const dz = ctrl.pos.z - B.c.z;
        const d = Math.hypot(dx, dy, dz);
        const reach = B.r * B.grow + BALL.body;
        // 걷다가 부딪히거나, 날아와서 부딪히거나(위에서 떨어지면 밟기)
        const near = onWakppu || (!ctrl.walking && ctrl.gap('wakppu') < 12);
        if (near && !busy && d < reach && B.grow > 0.9) {
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const upness = nx * B.up.x + ny * B.up.y + nz * B.up.z;
          const ty = WAKPPU_TYPES[B.type];
          if (B.cool <= 0 && B.brokeAt < 0) {
            const stomp = upness > 0.55 && (ctrl.walking ? ctrl.hop > 0.05 : true);
            const before = B.prog;
            B.prog = Math.min(1, B.prog + (stomp ? 1 : BALL.bump + Math.min(0.4, ctrl.speed * 0.03)));
            B.cool = 0.35;
            B.squashV += stomp ? 9 : 4;
            // 맞은 방향(공 로컬): 공 회전의 역으로
            tmpQ.setFromUnitVectors(yAxis, B.up).invert();
            (B.mat.uniforms.uHit.value as Vector3).set(nx, ny, nz).applyQuaternion(tmpQ);
            if (B.prog >= 1 && before < 1) {
              B.brokeAt = t;
              spaceSfx.emit('pop', B.r / 2.3, B.type);
              spawnShards(tmpV.copy(B.c).addScaledVector(B.up, B.r * 0.6), B.up, 22, ty.shell, ty.shell2, 4 + B.r);
              useGame.getState().pushToast({ title: `${ty.emoji} ${ty.name} 왁뿌볼 와장창!`, key: 'wakppu-pop', ttl: 2200 });
            } else spaceSfx.emit('snap', 0.5 + B.r * 0.2, B.type);
            if (stomp) {
              // 말랑한 속에 튕겨 오른다
              if (ctrl.walking) ctrl.hopV = Math.max(ctrl.hopV, BALL.bounceV);
              else {
                const vn = ctrl.vel.x * B.up.x + ctrl.vel.y * B.up.y + ctrl.vel.z * B.up.z;
                const add = BALL.bounceV - vn;
                ctrl.vel.x += B.up.x * add;
                ctrl.vel.y += B.up.y * add;
                ctrl.vel.z += B.up.z * add;
              }
            }
          }
          // 날고 있으면 공 바깥으로 그대로 밀어낸다
          if (!ctrl.walking) {
            const push = reach - d;
            ctrl.pos.x += nx * push;
            ctrl.pos.y += ny * push;
            ctrl.pos.z += nz * push;
          } else if (upness < 0.55) {
            // 걷는 중: 공 속으로 들어가지 않게 옆으로 민다(위로는 점프 물리에 맡긴다)
            const tx = dx - B.up.x * (dx * B.up.x + dy * B.up.y + dz * B.up.z);
            const ty2 = dy - B.up.y * (dx * B.up.x + dy * B.up.y + dz * B.up.z);
            const tz = dz - B.up.z * (dx * B.up.x + dy * B.up.y + dz * B.up.z);
            const tl = Math.hypot(tx, ty2, tz) || 1;
            const push = reach - d;
            ctrl.pos.x += (tx / tl) * push;
            ctrl.pos.y += (ty2 / tl) * push;
            ctrl.pos.z += (tz / tl) * push;
          }
        }
        // 다 깨진 뒤 조각이 하나둘 떨어진다
        if (B.brokeAt > 0) B.pop = Math.min(1, B.pop + dt * 1.4);
        // 말랑 출렁(감쇠 용수철)
        B.squashV += (-B.squash * 60 - B.squashV * 7) * dt;
        B.squash += B.squashV * dt;
        B.mat.uniforms.uProg.value = B.prog;
        B.mat.uniforms.uPop.value = B.pop;
        const sq = Math.max(-0.35, Math.min(0.35, B.squash * 0.06));
        const k = B.r * B.grow;
        tmpQ.setFromUnitVectors(yAxis, B.up);
        tmpS.set(k * (1 + sq * 0.5), k * (1 - sq), k * (1 + sq * 0.5));
        // 바닥에 붙은 채로 눌리게: 중심을 위아래로 옮긴다
        tmpV.copy(B.c).addScaledVector(B.up, -B.r * sq * 0.8 - B.r * (1 - B.grow) * 0.86);
        tmpM.compose(tmpV, tmpQ, tmpS);
        B.mesh.matrixAutoUpdate = false;
        B.mesh.matrix.copy(tmpM);
        B.mesh.visible = B.grow > 0.01;
      }
      // ── 조각 ──
      let anyShard = false;
      for (let i = 0; i < BALL.shards; i++) {
        const s0 = sh[i];
        if (s0.life <= 0) continue;
        anyShard = true;
        s0.life -= dt;
        // 행성 쪽으로 약한 중력, 표면에 닿으면 멈춘다
        tmpV.copy(s0.p).sub(tmpS.set(c.x, c.y, c.z));
        const dist = tmpV.length();
        tmpV.divideScalar(dist || 1);
        s0.v.addScaledVector(tmpV, -SPACE.walk.gravity * 1.5 * dt);
        s0.p.addScaledVector(s0.v, dt);
        if (dist < SPACE.wakppuR + 0.05) {
          s0.p.copy(tmpS).addScaledVector(tmpV, SPACE.wakppuR + 0.05);
          s0.v.multiplyScalar(0.3);
        }
        const sc = Math.min(1, s0.life * 1.5) * 1;
        tmpObj.position.copy(s0.p);
        tmpObj.rotation.set(s0.spin.x * s0.life, s0.spin.y * s0.life, s0.spin.z * s0.life);
        tmpObj.scale.setScalar(Math.max(0, sc));
        tmpObj.updateMatrix();
        shards.setMatrixAt(i, tmpObj.matrix);
      }
      if (anyShard) shards.instanceMatrix.needsUpdate = true;
      // ── 금 uniform 갱신 ──
      if (field.dirty) {
        field.dirty = false;
        for (let i = 0; i < CRACK_MAX; i++) {
          crackA[i].set(field.a[i * 4], field.a[i * 4 + 1], field.a[i * 4 + 2], field.a[i * 4 + 3]);
          crackB[i].set(field.b[i * 2], field.b[i * 2 + 1]);
        }
      }
      // ── HUD(초당 5회): 거리, 밟고 있는 종류 ──
      hudAcc += dt;
      if (hudAcc < 0.2) return;
      hudAcc = 0;
      const R = SPACE.wakppuR;
      const sx = c.x + WAKPPU_FACE.x * R;
      const sy = c.y + WAKPPU_FACE.y * R;
      const sz = c.z + WAKPPU_FACE.z * R;
      const dSpot = Math.hypot(ctrl.pos.x - sx, ctrl.pos.y - sy, ctrl.pos.z - sz);
      const b = beacon.current;
      if (b) {
        b.position.set(sx + WAKPPU_FACE.x * 10, sy + WAKPPU_FACE.y * 10, sz + WAKPPU_FACE.z * 10);
        b.visible = dSpot > 60;
        const k = dSpot > 2500 ? 0.26 : 0.32;
        b.scale.set(k, k * (160 / 512), 1);
      }
      if (dSpot < 400 && !wakppuRt.noticed) {
        wakppuRt.noticed = true;
        useGame.getState().pushToast({ title: '🫧 왁뿌 행성이 보여요!', sub: '내려서 걸으면 발밑이 빠지직 갈라져요', key: 'wakppu', ttl: 4500 });
      }
      let zone = -1;
      if (onWakppu) {
        const zi = zoneAt(wakppuRt.zones, { x: ctrl.pos.x - c.x, y: ctrl.pos.y - c.y, z: ctrl.pos.z - c.z });
        zone = wakppuRt.zones[zi].type;
        if (zone !== lastZone) {
          seenTypes.add(zone);
          const ty = WAKPPU_TYPES[zone];
          useGame.getState().pushToast({ title: `${ty.emoji} ${ty.name} 왁뿌`, sub: `밟아 본 왁뿌 ${seenTypes.size} / ${WAKPPU_TYPES.length}종`, key: 'wakppu-zone', ttl: 2600 });
        }
      }
      lastZone = zone;
      const km = Math.round(unitsToKm(Math.max(0, dSpot - 30)));
      const st = useWakppu.getState();
      if (st.km !== km || st.zone !== zone || st.seen !== seenTypes.size) useWakppu.setState({ km, zone, seen: seenTypes.size });
    });
    // 카메라 위치(광택·오로라 계산용): 카메라 갱신 뒤
    const offCam = registerSystem(ORDER.camera + 0.4, (_dt, state) => {
      state.camera.getWorldPosition(U.uCamPos.value as Vector3);
    });
    return () => {
      off();
      offCam();
    };
  }, [built]);

  return (
    <>
      <primitive object={built.planet} />
      {built.balls.map((b, i) => (
        <primitive key={i} object={b.mesh} />
      ))}
      <primitive object={built.shards} />
      <sprite ref={beacon} renderOrder={4} frustumCulled={false} center={[0.5, 0]}>
        <spriteMaterial map={beaconTex} sizeAttenuation={false} transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </sprite>
    </>
  );
}

