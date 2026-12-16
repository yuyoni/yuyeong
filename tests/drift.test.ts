import { describe, expect, it } from 'vitest';
import {
  DRIFT,
  computeDrift,
  coastFadeFactor,
  depthAttenuation,
  dirToXZ,
  downwindFromWindFrom,
  driftApply,
  driftSpeed,
  screenArrowAngle,
  type DriftInput,
} from '@/src/game/player/drift';

const inp = (o: Partial<DriftInput> = {}): DriftInput => ({
  wind: 8,
  windDir: 0,
  waveDir: 0,
  period: 6,
  eta: 0,
  depth: 0,
  coastUnits: 500,
  noiseDir: 0,
  noiseStr: 0,
  ...o,
});
const out = () => ({ x: 0, z: 0, speed: 0 });

describe('바람 표류', () => {
  it('무풍이면 0', () => {
    const d = computeDrift(inp({ wind: 0, eta: 0.5 }), out());
    expect(d.speed).toBe(0);
    expect(Math.abs(d.x)).toBe(0);
    expect(Math.abs(d.z)).toBe(0);
  });
  it('수면 세기 = 풍속 × 0.09', () => {
    expect(driftSpeed(10, 0)).toBeCloseTo(0.9);
    expect(computeDrift(inp({ wind: 10 }), out()).speed).toBeCloseTo(0.9);
  });
  it('수심 10 이상이면 거의 없음', () => {
    expect(depthAttenuation(10)).toBeLessThan(0.14);
    expect(driftSpeed(20, 10)).toBeLessThan(0.25);
    expect(driftSpeed(20, 20)).toBeLessThan(0.04);
  });
  it('최대 1.8u/s로 제한(노이즈·궤도 속도를 더해도)', () => {
    expect(driftSpeed(100, 0)).toBe(DRIFT.max);
    const d = computeDrift(inp({ wind: 40, noiseStr: 1, eta: 3, period: 4 }), out());
    expect(d.speed).toBeLessThanOrEqual(DRIFT.max + 1e-9);
    expect(Math.hypot(d.x, d.z)).toBeLessThanOrEqual(DRIFT.max + 1e-9);
  });
  it('해안 15u 안에서 0으로 페이드', () => {
    expect(coastFadeFactor(0)).toBe(0);
    expect(coastFadeFactor(15)).toBe(1);
    expect(computeDrift(inp({ coastUnits: 0 }), out()).speed).toBe(0);
    const near = computeDrift(inp({ coastUnits: 5 }), out()).speed;
    const far = computeDrift(inp({ coastUnits: 100 }), out()).speed;
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(far);
  });
  it('풍향 변환: 불어오는 쪽 + 180° = 불어가는 쪽, 북(−Z)으로 진행하는 바람이면 −Z로 떠밀림', () => {
    // 남풍(남쪽에서 불어옴, 기상 각도로 −π/2) → 북쪽으로 진행
    const to = downwindFromWindFrom(-Math.PI / 2);
    const v = dirToXZ(to, { x: 0, z: 0 });
    expect(v.x).toBeCloseTo(0);
    expect(v.z).toBeCloseTo(-1);
    const d = computeDrift(inp({ windDir: Math.PI / 2, waveDir: Math.PI / 2 }), out());
    expect(d.z).toBeLessThan(0);
    expect(Math.abs(d.x)).toBeLessThan(1e-9);
  });
  it('노이즈는 방향 ±20°, 세기 ±30% 안에서만 흔든다', () => {
    const base = computeDrift(inp(), out());
    const j = computeDrift(inp({ noiseDir: 1, noiseStr: 1 }), out());
    expect(j.speed / base.speed).toBeCloseTo(1.3);
    const ang = Math.atan2(-j.z, j.x);
    expect(ang).toBeCloseTo((20 * Math.PI) / 180);
  });
  it('파도 마루에서 빠르고 골에서 느리다', () => {
    const crest = computeDrift(inp({ eta: 0.6 }), out()).speed;
    const trough = computeDrift(inp({ eta: -0.6 }), out()).speed;
    expect(crest).toBeGreaterThan(trough);
  });
  it('적용 비율: 입력 없음 1, 헤엄 0.4, 물살 타기·꺼짐 0', () => {
    expect(driftApply(true, false, false)).toBe(1);
    expect(driftApply(true, true, false)).toBe(0.4);
    expect(driftApply(true, false, true)).toBe(0);
    expect(driftApply(false, false, false)).toBe(0);
  });
  it('날씨 칩 화살표: 카메라가 바라보는 쪽으로 부는 바람은 화면 위(0)', () => {
    // 카메라 yaw 0 = 북(−Z)을 바라봄, 북쪽으로 진행하는 바람(π/2)
    expect(screenArrowAngle(Math.PI / 2, 0)).toBeCloseTo(0);
    // 동쪽으로 부는 바람은 화면 오른쪽(+90°)
    expect(screenArrowAngle(0, 0)).toBeCloseTo(Math.PI / 2);
  });
});
