import { describe, expect, it } from 'vitest';
import { createGroup, depthToY, fleeRadius, scatterGroup, shiftGroup, stepGroup, type Group, type Threat } from '@/src/game/creatures/boids';

const calm: Threat = { x: 1e6, y: 0, z: 0, active: false, speed: 0 };

function school(n: number, temper = 1): Group {
  const g = createGroup(n);
  g.ax = 0;
  g.ay = -10;
  g.az = 0;
  g.size = 0.3;
  g.cruise = 0.4;
  g.yMin = -30;
  g.yMax = -1;
  g.leash = 8;
  g.temper = temper;
  scatterGroup(g, 7);
  return g;
}

function centroid(g: Group) {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < g.n; i++) {
    x += g.pos[i * 3];
    y += g.pos[i * 3 + 1];
    z += g.pos[i * 3 + 2];
  }
  return { x: x / g.n, y: y / g.n, z: z / g.n };
}

function run(g: Group, sec: number, threat: Threat) {
  for (let t = 0; t < sec; t += 1 / 30) stepGroup(g, 1 / 30, t, threat);
}

describe('바다생물 무리(boids)', () => {
  it('배치는 결정적이고 수심 범위 안', () => {
    const a = school(20);
    const b = school(20);
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    for (let i = 0; i < a.n; i++) {
      expect(a.pos[i * 3 + 1]).toBeGreaterThanOrEqual(a.yMin);
      expect(a.pos[i * 3 + 1]).toBeLessThanOrEqual(a.yMax);
    }
  });

  it('위협이 없으면 무리가 집 근처에 뭉쳐 있다(60초)', () => {
    const g = school(24);
    run(g, 60, calm);
    const c = centroid(g);
    expect(Math.hypot(c.x - g.ax, c.z - g.az)).toBeLessThan(g.leash * 1.5);
    for (let i = 0; i < g.n; i++) {
      const d = Math.hypot(g.pos[i * 3] - c.x, g.pos[i * 3 + 1] - c.y, g.pos[i * 3 + 2] - c.z);
      expect(d).toBeLessThan(6);
      expect(Number.isFinite(g.pos[i * 3])).toBe(true);
    }
    expect(g.alarm).toBe(0);
  });

  it('플레이어가 가까이 오면 도망친다(거리 증가, 경보)', () => {
    const g = school(12);
    run(g, 5, calm);
    const c = centroid(g);
    const threat: Threat = { x: c.x + 1, y: c.y, z: c.z, active: true, speed: 2 };
    const before = Math.hypot(c.x - threat.x, c.y - threat.y, c.z - threat.z);
    run(g, 1.5, threat);
    const c2 = centroid(g);
    const after = Math.hypot(c2.x - threat.x, c2.y - threat.y, c2.z - threat.z);
    expect(after).toBeGreaterThan(before + 1);
    expect(g.alarm).toBeGreaterThan(0.5);
  });

  it('물 밖 위협(inactive)에는 반응하지 않는다', () => {
    const g = school(6);
    const c = centroid(g);
    run(g, 1, { x: c.x, y: c.y, z: c.z, active: false, speed: 3 });
    expect(g.alarm).toBe(0);
  });

  it('호기심 많은 생물은 다가오되 일정 거리 안으로는 안 들어온다', () => {
    const g = createGroup(1);
    g.ax = 0;
    g.ay = -10;
    g.az = 0;
    g.size = 2;
    g.cruise = 1.5;
    g.yMin = -40;
    g.yMax = -1;
    g.leash = 40;
    g.temper = -1;
    scatterGroup(g, 3);
    const threat: Threat = { x: 18, y: -10, z: 0, active: true, speed: 0 };
    const d0 = Math.hypot(g.pos[0] - threat.x, g.pos[1] - threat.y, g.pos[2] - threat.z);
    let minD = Infinity;
    for (let t = 0; t < 30; t += 1 / 30) {
      stepGroup(g, 1 / 30, t, threat);
      minD = Math.min(minD, Math.hypot(g.pos[0] - threat.x, g.pos[1] - threat.y, g.pos[2] - threat.z));
    }
    expect(minD).toBeLessThan(d0 - 3);
    expect(minD).toBeGreaterThan(2.5);
  });

  it('놀라는 거리: 클수록·빠를수록 멀다', () => {
    expect(fleeRadius(2, 0)).toBeGreaterThan(fleeRadius(0.2, 0));
    expect(fleeRadius(0.2, 6)).toBeGreaterThan(fleeRadius(0.2, 0));
  });

  it('rebase 이동은 모든 좌표를 같이 옮긴다', () => {
    const g = school(3);
    const x0 = g.pos[0];
    shiftGroup(g, 100, -50);
    expect(g.pos[0]).toBeCloseTo(x0 - 100, 4);
    expect(g.ax).toBe(-100);
    expect(g.az).toBe(50);
  });

  it('수심 → y: 해저와 수면 사이, 깊을수록 아래', () => {
    const seabedY = -60;
    const a = depthToY(10, 400, seabedY, 0.3);
    const b = depthToY(300, 400, seabedY, 0.3);
    expect(b).toBeLessThan(a);
    expect(a).toBeLessThan(-0.6);
    expect(b).toBeGreaterThan(seabedY);
    // 큰 생물도 수면 위로 나오지 않는다
    expect(depthToY(0, 10, -8, 3)).toBeLessThanOrEqual(-0.6 - 0.9);
  });
});
