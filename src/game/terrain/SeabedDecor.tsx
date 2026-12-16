'use client';

import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { engine, onRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { createDecorMaterial } from '@/src/game/shaders/decor';
import { player } from '@/src/game/player/playerState';
import { geoToLocal } from '@/src/world/geo';
import { createSample } from '@/src/world/WorldData';
import { DECOR, DECOR_CELL_DEG, DECOR_RADIUS, decorForCell, type DecorItem, type DecorSampler } from './decorLayout';

const CELLS = (DECOR_RADIUS * 2 + 1) ** 2;
const MAX_ROCKS = CELLS * DECOR.rocksMax;
const MAX_KELP = CELLS * DECOR.kelpMax;
/** 해초 다발 기본 높이(u, 인스턴스 배율 1) */
const KELP_H = 4.2;
const WHITE = new Color(1, 1, 1);

const ROCK_TINTS = ['#7A7066', '#5F6260', '#8A7A62'];
const KELP_TINTS = ['#4E6A2C', '#6A5E26', '#3C5E34'];

/** 저폴리 바위: 이코사면체 정점을 위치 해시로 흔들고 바닥을 평평하게, 면 법선(플랫) */
function rockGeometry(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // 같은 정점(비인덱스 중복)은 같은 값이 나오도록 좌표 해시
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    const j = 0.78 + (h - Math.floor(h)) * 0.4;
    p.setXYZ(i, x * j, Math.max(y * j, -0.25), z * j);
  }
  g.computeVertexNormals();
  g.setAttribute('aH', new BufferAttribute(new Float32Array(p.count), 1));
  return g;
}

/** 해초 다발: 가늘어지는 띠 9장, 위로 갈수록 살짝 휨. aH = 정규화 높이 */
function kelpGeometry(): BufferGeometry {
  const blades = 9;
  const segs = 8;
  const verts = (segs + 1) * 2;
  const pos = new Float32Array(blades * verts * 3);
  const nrm = new Float32Array(blades * verts * 3);
  const ah = new Float32Array(blades * verts);
  const idx: number[] = [];
  const rnd = (n: number) => {
    const s = Math.sin(n * 91.345) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + rnd(b) * 0.8;
    const ox = Math.cos(ang) * 0.45 * rnd(b + 10);
    const oz = Math.sin(ang) * 0.45 * rnd(b + 20);
    const h = KELP_H * (0.6 + 0.4 * rnd(b + 30));
    const lean = 0.25 + 0.35 * rnd(b + 40);
    // 띠의 폭 방향(수평)과 법선
    const wx = Math.cos(ang + Math.PI / 2);
    const wz = Math.sin(ang + Math.PI / 2);
    const base = b * verts;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const cx = ox + Math.cos(ang) * lean * t * t * h * 0.3;
      const cz = oz + Math.sin(ang) * lean * t * t * h * 0.3;
      const y = t * h;
      const w = 0.26 * (1 - t * 0.7) * (0.8 + 0.4 * Math.sin(t * 9 + b));
      for (let k = 0; k < 2; k++) {
        const v = base + s * 2 + k;
        const side = k === 0 ? -1 : 1;
        pos[v * 3] = cx + wx * w * side;
        pos[v * 3 + 1] = y;
        pos[v * 3 + 2] = cz + wz * w * side;
        nrm[v * 3] = Math.cos(ang);
        nrm[v * 3 + 1] = 0.3;
        nrm[v * 3 + 2] = Math.sin(ang);
        ah[v] = t * (h / KELP_H);
      }
      if (s < segs) {
        const a = base + s * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('aH', new BufferAttribute(ah, 1));
  g.setIndex(idx);
  return g;
}

const sampler: DecorSampler = {
  field: (lon, lat, out) => engine.world.sampleField(lon, lat, out),
};

/** 해저 바위·해초(05 문서 6절). 플레이어 주변 5×5 지리 셀, 셀이 바뀌거나 rebase·타일 로드 때 재배치 */
export function SeabedDecor() {
  const rocks = useMemo(() => {
    const m = new InstancedMesh(rockGeometry(), createDecorMaterial(false), MAX_ROCKS);
    m.frustumCulled = false;
    m.setColorAt(0, WHITE); // instanceColor를 처음부터 만들어 셰이더 재컴파일 방지
    m.count = 0;
    return m;
  }, []);
  const kelp = useMemo(() => {
    const m = new InstancedMesh(kelpGeometry(), createDecorMaterial(true), MAX_KELP);
    m.frustumCulled = false;
    m.setColorAt(0, WHITE); // instanceColor를 처음부터 만들어 셰이더 재컴파일 방지
    m.count = 0;
    return m;
  }, []);

  useEffect(() => {
    const items: DecorItem[] = [];
    const sample = createSample();
    const local = { x: 0, z: 0 };
    const m4 = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const v = new Vector3();
    const s = new Vector3();
    const col = new Color();
    const rockTints = ROCK_TINTS.map((c) => new Color(c));
    const kelpTints = KELP_TINTS.map((c) => new Color(c));
    let lastIx = NaN;
    let lastIz = NaN;
    let lastVersion = -1;
    let dirty = true;
    let cooldown = 0;

    const rebuild = () => {
      const cix = Math.floor(player.geo.lon / DECOR_CELL_DEG);
      const ciz = Math.floor(player.geo.lat / DECOR_CELL_DEG);
      let nr = 0;
      let nk = 0;
      for (let dz = -DECOR_RADIUS; dz <= DECOR_RADIUS; dz++) {
        for (let dx = -DECOR_RADIUS; dx <= DECOR_RADIUS; dx++) {
          decorForCell(cix + dx, ciz + dz, sampler, items);
          for (const it of items) {
            engine.world.sample(it.lon, it.lat, sample);
            if (sample.isLand) continue;
            geoToLocal(it, engine.origin, local);
            if (it.kind === 'rock') {
              const sc = it.scale;
              v.set(local.x, sample.seabedY - 0.3 * sc, local.z);
              q.setFromAxisAngle(up, it.yaw);
              s.set(sc * (0.9 + it.r * 0.5), sc * (0.75 + it.r * 0.4), sc);
              m4.compose(v, q, s);
              rocks.setMatrixAt(nr, m4);
              col.copy(rockTints[it.tint]).multiplyScalar(0.85 + it.r * 0.3);
              rocks.setColorAt(nr, col);
              nr++;
            } else {
              // 수면을 뚫지 않게 높이를 수심 안쪽으로 제한
              const room = -sample.seabedY - 1.2;
              const sc = Math.min(it.scale, room / KELP_H);
              if (sc < 0.25) continue;
              v.set(local.x, sample.seabedY - 0.2, local.z);
              q.setFromAxisAngle(up, it.yaw);
              s.set(Math.max(0.8, sc), sc, Math.max(0.8, sc));
              m4.compose(v, q, s);
              kelp.setMatrixAt(nk, m4);
              col.copy(kelpTints[it.tint]).multiplyScalar(0.85 + it.r * 0.3);
              kelp.setColorAt(nk, col);
              nk++;
            }
          }
        }
      }
      rocks.count = nr;
      kelp.count = nk;
      decorStats.rocks = nr;
      decorStats.kelp = nk;
      rocks.instanceMatrix.needsUpdate = true;
      kelp.instanceMatrix.needsUpdate = true;
      if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
      if (kelp.instanceColor) kelp.instanceColor.needsUpdate = true;
      lastIx = cix;
      lastIz = ciz;
      lastVersion = engine.world.version;
    };

    const offRebase = onRebase(() => {
      dirty = true;
    });

    const offSys = registerSystem(ORDER.terrain, (dt) => {
      cooldown -= dt;
      const cix = Math.floor(player.geo.lon / DECOR_CELL_DEG);
      const ciz = Math.floor(player.geo.lat / DECOR_CELL_DEG);
      if (cix !== lastIx || ciz !== lastIz) dirty = true;
      // 타일이 새로 들어오면 높이가 바뀌므로 0.5초 간격으로 반영
      if (engine.world.version !== lastVersion && cooldown <= 0) dirty = true;
      if (dirty) {
        dirty = false;
        cooldown = 0.5;
        rebuild();
      }
    });

    return () => {
      offRebase();
      offSys();
    };
  }, [rocks, kelp]);

  useEffect(
    () => () => {
      for (const m of [rocks, kelp]) {
        m.geometry.dispose();
        if (!Array.isArray(m.material)) m.material.dispose();
        m.dispose();
      }
    },
    [rocks, kelp],
  );

  return (
    <>
      <primitive object={rocks} />
      <primitive object={kelp} />
    </>
  );
}

export const decorStats = { rocks: 0, kelp: 0 };
