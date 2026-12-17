'use client';
/**
 * 바다생물 렌더링(B-1): 결정적 스폰(spawn.ts) → 무리(boids.ts) → 형태별 InstancedMesh 16개.
 * - 1초마다(또는 플레이어가 15u 이상 움직이면) 주변 스폰을 다시 계산해 새 개체는 서서히 나타나고, 사라진 개체는 서서히 흐려진다.
 * - 매 프레임: 무리 움직임 적분, 인스턴스 행렬·색·무늬·헤엄 세기 기록(할당 없음).
 * - 플레이어가 물속에서 가까이 오면 물고기는 도망, 포유류는 다가오고, 해파리·거북·대형 생물은 무시한다.
 */
import { useEffect, useMemo } from 'react';
import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3 } from 'three';
import { CREATURE_BY_ID, SHAPES, type Creature, type Interaction, type Shape } from '@/src/data/creatures';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { PRESETS, useQuality } from '@/src/game/quality';
import { player } from '@/src/game/player/playerState';
import { createCreatureMaterial, PATTERN_INDEX } from '@/src/game/shaders/creature';
import { createSample } from '@/src/world/WorldData';
import { geoToLocal } from '@/src/world/geo';
import { createGroup, depthToY, scatterGroup, shiftGroup, stepGroup, type Group, type Threat } from './boids';
import { beatHz, cruiseUps, displaySizeU, leashU, schoolCount, temperOf } from './creatureView';
import { SHAPE_SPECS, shapeGeometry } from './shapes';
import { spawnsNear } from './spawn';
import { worldSpawnEnv } from './worldEnv';

/** 형태별 인스턴스 최대(높음 프리셋 총량과 같게: 한 형태에 몰려도 다 그린다) */
const CAP = 900;
const REFRESH_SEC = 1;
const REFRESH_MOVE_U = 15;
const FADE_SEC = 1.2;
/** 이보다 멀면 움직임 적분을 쉰다(안개 너머) */
const SIM_RANGE_U = 220;

interface Entity {
  id: string;
  c: Creature;
  shape: number;
  g: Group;
  sizeU: number;
  beat: number;
  pattern: number;
  glow: number;
  colA: Color;
  colB: Color;
  upright: boolean;
  fade: number;
  dying: boolean;
  /** 스폰 크기(cm): 개체별 크기 = sizeCm × 지터 */
  sizeCm: number;
  /** 잡기 미니게임 중이라 멈춰 있다 */
  held: boolean;
}

/** 잡거나(catch) 만날(encounter) 수 있는 가장 가까운 개체(매 프레임 갱신, 물속일 때만) */
export interface CreatureTarget {
  entity: string;
  member: number;
  species: string;
  kind: Interaction;
  sizeCm: number;
  sizeU: number;
  dist: number;
}
export const creatureTarget: CreatureTarget = { entity: '', member: -1, species: '', kind: 'catch', sizeCm: 0, sizeU: 0, dist: Infinity };

/** 손이 닿는 거리(u): 잡기 2.5 + 몸길이, 만나기 4 + 몸길이 */
export function reachU(kind: Interaction, sizeU: number): number {
  return (kind === 'catch' ? 2.5 : 4) + sizeU;
}

/** 잡힌 개체 id → 다시 나타날 수 있는 시각(ms). 새로고침 전까지 같은 개체가 바로 되살아나지 않게 */
const TAKEN_MS = 10 * 60 * 1000;
const taken = new Map<string, number>();

/** 미니게임이 개체를 붙잡고 놓는 손잡이(Creatures가 마운트되어 있을 때만 동작) */
export const creatureControl = {
  hold: (_entity: string): boolean => false,
  /** caught: 잡힘(그 한 마리가 사라짐) / 아니면 놀라서 도망 */
  release: (_entity: string, _member: number, _caught: boolean): void => {},
};

const jitterOf = (phase: number): number => 0.85 + 0.3 * (phase % 1);

export const creatureStats = { entities: 0, instances: 0, alarmed: 0, nearest: 0, nearestAt: [0, 0, 0] as [number, number, number], nearestSpecies: '', species: [] as string[] };

/** 디버그(`__yy.creatureList()`): 지금 그리는 개체 목록 */
export const creatureDebug = {
  list: (): { id: string; species: string; n: number; x: number; y: number; z: number; size: number }[] => [],
};

const m4 = new Matrix4();
const vx = new Vector3();
const vy = new Vector3();
const vz = new Vector3();
const vp = new Vector3();
const UP = new Vector3(0, 1, 0);

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

interface ShapeMesh {
  mesh: InstancedMesh;
  colA: InstancedBufferAttribute;
  colB: InstancedBufferAttribute;
  info: InstancedBufferAttribute;
  amp: InstancedBufferAttribute;
}

function makeMesh(shape: Shape): ShapeMesh {
  // 메시마다 복제: 캐시 지오메트리에 인스턴스 속성을 붙이면 StrictMode 이중 생성 때 다른 메시의 속성으로 덮인다
  const geo = shapeGeometry(shape).clone();
  const colA = new InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
  const colB = new InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
  const info = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
  const amp = new InstancedBufferAttribute(new Float32Array(CAP), 1);
  geo.setAttribute('aColA', colA);
  geo.setAttribute('aColB', colB);
  geo.setAttribute('aInfo', info);
  geo.setAttribute('aAmp', amp);
  const mesh = new InstancedMesh(geo, createCreatureMaterial(SHAPE_SPECS[shape].motion), CAP);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.name = `creature-${shape}`;
  return { mesh, colA, colB, info, amp };
}

export function Creatures() {
  const meshes = useMemo(() => SHAPES.map((s) => makeMesh(s)), []);

  useEffect(() => {
    const env = worldSpawnEnv(engine.world);
    const sample = createSample();
    const local = { x: 0, z: 0 };
    const entities = new Map<string, Entity>();
    const threat: Threat = { x: 0, y: 0, z: 0, active: false, speed: 0 };
    let refreshT = 0;
    let lastX = Infinity;
    let lastZ = Infinity;
    let time = 0;
    let liveInstances = 0;

    const refresh = () => {
      const preset = PRESETS[useQuality.getState().preset];
      const spawns = spawnsNear(player.geo.lat, player.geo.lon, Date.now(), env);
      const keep = new Set<string>();
      const nowMs = Date.now();
      for (const [id, until] of taken) if (until < nowMs) taken.delete(id);
      for (const s of spawns) if (!taken.has(s.id)) keep.add(s.id);
      for (const e of entities.values()) if (!keep.has(e.id)) e.dying = true;
      let budget = 0;
      for (const e of entities.values()) if (!e.dying) budget += e.g.n;
      for (const s of spawns) {
        if (taken.has(s.id)) continue;
        const old = entities.get(s.id);
        if (old) {
          old.dying = false;
          continue;
        }
        const c = CREATURE_BY_ID.get(s.species);
        if (!c) continue;
        const sizeU = displaySizeU(s.sizeCm);
        const n = schoolCount(c, sizeU, preset.fishPerSchool);
        if (budget + n > preset.creatureInstances) continue;
        engine.world.sample(s.lon, s.lat, sample);
        if (sample.isLand) continue;
        geoToLocal(s, engine.origin, local);
        const g = createGroup(n);
        g.size = sizeU;
        g.cruise = cruiseUps(c, sizeU);
        g.leash = leashU(c, sizeU);
        g.temper = temperOf(c, sizeU);
        g.yMax = -0.6 - sizeU * 0.3;
        g.yMin = Math.min(g.yMax - 0.5, sample.seabedY + 0.3 + sizeU * 0.3);
        g.ax = local.x;
        g.az = local.z;
        g.ay = depthToY(s.depth, sample.depthM, sample.seabedY, sizeU);
        const seed = hashStr(s.id) * 1000;
        scatterGroup(g, seed);
        const spec = SHAPE_SPECS[c.shape];
        entities.set(s.id, {
          id: s.id,
          c,
          shape: SHAPES.indexOf(c.shape),
          g,
          sizeU,
          beat: beatHz(c, sizeU),
          pattern: PATTERN_INDEX[c.color.kind],
          glow: c.glow || c.color.kind === 'glow' ? 1 : 0,
          colA: new Color(c.color.base),
          colB: new Color(c.color.accent),
          upright: spec.upright,
          fade: 0,
          dying: false,
          sizeCm: s.sizeCm,
          held: false,
        });
        budget += n;
      }
      lastX = player.pos.x;
      lastZ = player.pos.z;
      const sp = new Set<string>();
      for (const e of entities.values()) if (!e.dying) sp.add(e.c.ko);
      creatureStats.species = [...sp];
    };

    creatureDebug.list = () =>
      [...entities.values()].map((e) => ({ id: e.id, species: e.c.id, n: e.g.n, x: e.g.pos[0], y: e.g.pos[1], z: e.g.pos[2], size: e.sizeU }));

    creatureControl.hold = (id) => {
      const e = entities.get(id);
      if (!e || e.dying) return false;
      e.held = true;
      return true;
    };
    creatureControl.release = (id, member, caught) => {
      const e = entities.get(id);
      if (!e) return;
      e.held = false;
      const g = e.g;
      if (caught) {
        if (g.n <= 1 || member < 0 || member >= g.n) {
          // 혼자 다니던 개체: 서서히 사라지고 한동안 다시 나오지 않는다
          taken.set(id, Date.now() + TAKEN_MS);
          e.dying = true;
          return;
        }
        // 무리에서 한 마리 빼기(마지막 개체와 자리 바꿈)
        const last = g.n - 1;
        for (let k = 0; k < 3; k++) {
          g.pos[member * 3 + k] = g.pos[last * 3 + k];
          g.vel[member * 3 + k] = g.vel[last * 3 + k];
        }
        g.phase[member] = g.phase[last];
        g.n = last;
      }
      // 놀라서 흩어진다: 플레이어 반대쪽으로 튀어 나감
      g.alarm = 1;
      for (let i = 0; i < g.n; i++) {
        const dx = g.pos[i * 3] - player.pos.x;
        const dz = g.pos[i * 3 + 2] - player.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const v = g.cruise * 4 + 1;
        g.vel[i * 3] = (dx / d) * v;
        g.vel[i * 3 + 2] = (dz / d) * v;
      }
    };

    const offRebase = onRebase((dx, dz) => {
      for (const e of entities.values()) shiftGroup(e.g, dx, dz);
      lastX -= dx;
      lastZ -= dz;
    });

    const offSys = registerSystem(ORDER.fx, (dt) => {
      const step = Math.min(dt, 1 / 20);
      time += step;
      refreshT -= dt;
      if (refreshT <= 0 || Math.hypot(player.pos.x - lastX, player.pos.z - lastZ) > REFRESH_MOVE_U) {
        refreshT = REFRESH_SEC;
        refresh();
      }
      threat.x = player.pos.x;
      threat.y = player.pos.y;
      threat.z = player.pos.z;
      threat.active = player.pos.y < 0.3;
      threat.speed = player.speed;

      for (let k = 0; k < meshes.length; k++) meshes[k].mesh.count = 0;
      let alarmed = 0;
      let nearest = Infinity;
      creatureTarget.member = -1;
      creatureTarget.dist = Infinity;
      creatureTarget.entity = '';
      liveInstances = 0;
      for (const e of entities.values()) {
        e.fade = e.dying ? e.fade - dt / FADE_SEC : Math.min(1, e.fade + dt / FADE_SEC);
        if (e.fade <= 0 && e.dying) {
          entities.delete(e.id);
          continue;
        }
        const g = e.g;
        const near = Math.hypot(g.ax - player.pos.x, g.az - player.pos.z) < SIM_RANGE_U;
        if (near && !e.held && stepGroup(g, step, time, threat)) alarmed++;
        const sm = meshes[e.shape];
        const fade = e.fade * e.fade * (3 - 2 * e.fade);
        for (let i = 0; i < g.n; i++) {
          const idx = sm.mesh.count;
          if (idx >= CAP) break;
          const ix = i * 3;
          const ph = g.phase[i];
          const jitter = jitterOf(ph);
          const sc = e.sizeU * jitter * Math.max(0.001, fade);
          const velX = g.vel[ix];
          const velY = g.vel[ix + 1];
          const velZ = g.vel[ix + 2];
          const hs = Math.hypot(velX, velZ);
          if (e.upright) {
            // 몸 z = 위, 몸 +Y = 진행 방향(수평)
            vz.copy(UP);
            if (hs > 1e-5) vy.set(velX / hs, 0, velZ / hs);
            else vy.set(0, 0, 1);
            vx.crossVectors(vy, vz);
          } else {
            const sp = Math.hypot(velX, velY, velZ);
            if (sp > 1e-5) {
              // 위아래 기울기는 ±30°까지만
              const fy = Math.max(-0.5, Math.min(0.5, velY / sp));
              const fh = Math.sqrt(1 - fy * fy);
              vz.set(hs > 1e-5 ? (velX / hs) * fh : fh, fy, hs > 1e-5 ? (velZ / hs) * fh : 0);
            } else vz.set(0, 0, 1);
            vx.crossVectors(UP, vz).normalize();
            vy.crossVectors(vz, vx);
          }
          vx.multiplyScalar(sc);
          vy.multiplyScalar(sc);
          vz.multiplyScalar(sc);
          vp.set(g.pos[ix], g.pos[ix + 1], g.pos[ix + 2]);
          const pd = Math.hypot(vp.x - player.pos.x, vp.y - player.pos.y, vp.z - player.pos.z);
          if (pd < nearest) {
            nearest = pd;
            creatureStats.nearestAt[0] = vp.x;
            creatureStats.nearestAt[1] = vp.y;
            creatureStats.nearestAt[2] = vp.z;
            creatureStats.nearestSpecies = e.c.id;
          }
          // 손이 닿는 개체(물속에서만, 다 나타난 개체만)
          if (threat.active && !e.dying && e.fade > 0.9) {
            const reach = reachU(e.c.interaction, e.sizeU * jitter);
            // 잡기 대상을 만나기 대상보다 우선(같은 거리 비교용으로 만나기에 1u 벌점)
            const score = pd - reach + (e.c.interaction === 'catch' ? 0 : 1);
            const best = creatureTarget.member < 0 ? Infinity : creatureTarget.dist - reachU(creatureTarget.kind, creatureTarget.sizeU) + (creatureTarget.kind === 'catch' ? 0 : 1);
            if (pd < reach && score < best) {
              creatureTarget.entity = e.id;
              creatureTarget.member = i;
              creatureTarget.species = e.c.id;
              creatureTarget.kind = e.c.interaction;
              creatureTarget.sizeCm = e.sizeCm * jitter;
              creatureTarget.sizeU = e.sizeU * jitter;
              creatureTarget.dist = pd;
            }
          }
          m4.makeBasis(vx, vy, vz).setPosition(vp);
          sm.mesh.setMatrixAt(idx, m4);
          sm.colA.setXYZ(idx, e.colA.r, e.colA.g, e.colA.b);
          sm.colB.setXYZ(idx, e.colB.r, e.colB.g, e.colB.b);
          sm.info.setXYZW(idx, e.pattern, ph, e.beat * (1 + g.alarm * 1.2), e.glow);
          sm.amp.setX(idx, 1 + g.alarm * 1.5);
          sm.mesh.count = idx + 1;
          liveInstances++;
        }
      }
      for (let k = 0; k < meshes.length; k++) {
        const sm = meshes[k];
        if (sm.mesh.count === 0) continue;
        sm.mesh.instanceMatrix.needsUpdate = true;
        sm.colA.needsUpdate = true;
        sm.colB.needsUpdate = true;
        sm.info.needsUpdate = true;
        sm.amp.needsUpdate = true;
      }
      creatureStats.entities = entities.size;
      creatureStats.instances = liveInstances;
      creatureStats.alarmed = alarmed;
      creatureStats.nearest = nearest;
    });

    return () => {
      offRebase();
      offSys();
      entities.clear();
      creatureControl.hold = () => false;
      creatureControl.release = () => {};
      creatureTarget.member = -1;
      creatureTarget.entity = '';
    };
  }, [meshes]);

  useEffect(
    () => () => {
      for (const sm of meshes) {
        if (!Array.isArray(sm.mesh.material)) sm.mesh.material.dispose();
        sm.mesh.geometry.dispose();
        sm.mesh.dispose();
      }
    },
    [meshes],
  );

  return (
    <>
      {meshes.map((sm) => (
        <primitive key={sm.mesh.name} object={sm.mesh} />
      ))}
    </>
  );
}
