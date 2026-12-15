import { describe, expect, it } from 'vitest';
import { PlayerController, Stroke, underwaterSpeedMul, type PlayerEvent, type WorldQuery } from '@/src/game/player/PlayerController';
import type { ControlFrame } from '@/src/input/state';
import type { WorldSample } from '@/src/world/WorldData';

/** 경도 0.1°(=100u) 동쪽이 육지인 직선 해안. 해안선은 남북 방향 */
const straightCoast: WorldQuery = {
  sample(lon: number, _lat: number, out: WorldSample) {
    out.coastUnits = (0.1 - lon) * 1000;
    out.coastPx = out.coastUnits / 43.9;
    out.isLand = out.coastUnits < 0;
    out.depthM = 100;
    out.seabedY = -50;
    out.countryIndex = 0;
  },
  coastGradient(_lon, _lat, out) {
    out.x = -1;
    out.z = 0;
  },
};

const openSea: WorldQuery = {
  sample(_lon, _lat, out) {
    out.coastUnits = 10000;
    out.coastPx = 200;
    out.isLand = false;
    out.depthM = 4000;
    out.seabedY = -150;
    out.countryIndex = 0;
  },
  coastGradient(_lon, _lat, out) {
    out.x = 0;
    out.z = 0;
  },
};

const ctrl = (p: Partial<ControlFrame> = {}): ControlFrame => ({
  forward: 0,
  strafe: 0,
  up: 0,
  fast: false,
  jump: false,
  cruiseToggle: false,
  emote: 0,
  camYaw: 0,
  camPitch: 0.1,
  ...p,
});
const flat = () => 0;
const DT = 1 / 60;

describe('PlayerController', () => {
  it('관성: 기본 속도 6으로 수렴하고, 입력을 떼면 멈춘다', () => {
    const pc = new PlayerController(() => ({ lon: 0, lat: 0 }));
    pc.placeAt({ lon: 0, lat: 0 });
    for (let i = 0; i < 300; i++) pc.update(DT, ctrl({ forward: 1 }), openSea, flat);
    expect(Math.hypot(pc.vel.x, pc.vel.z)).toBeCloseTo(6, 1);
    expect(pc.vel.z).toBeLessThan(0); // yaw 0 = 북쪽(-Z)
    expect(pc.stroke).toBe(Stroke.Freestyle);
    for (let i = 0; i < 600; i++) pc.update(DT, ctrl(), openSea, flat);
    expect(Math.hypot(pc.vel.x, pc.vel.z)).toBeLessThan(0.01);
    expect(pc.stroke).toBe(Stroke.Tread);
  });

  it('Shift는 16, 뒤(카메라 쪽)도 같은 속도, 대각선은 정규화', () => {
    const pc = new PlayerController(() => ({ lon: 0, lat: 0 }));
    for (let i = 0; i < 400; i++) pc.update(DT, ctrl({ forward: 1, fast: true }), openSea, flat);
    expect(Math.hypot(pc.vel.x, pc.vel.z)).toBeCloseTo(16, 0);
    for (let i = 0; i < 400; i++) pc.update(DT, ctrl({ forward: -1 }), openSea, flat);
    expect(Math.hypot(pc.vel.x, pc.vel.z)).toBeCloseTo(6, 1);
    expect(pc.vel.z).toBeGreaterThan(0); // yaw 0에서 뒤 = 남쪽(+Z, 카메라 쪽)
    // 몸은 이동 방향(카메라 쪽)을 향한다
    expect(Math.abs(Math.abs(pc.heading) - Math.PI)).toBeLessThan(0.01);
    for (let i = 0; i < 400; i++) pc.update(DT, ctrl({ forward: 1, strafe: 1 }), openSea, flat);
    expect(Math.hypot(pc.vel.x, pc.vel.z)).toBeCloseTo(6, 1);
  });

  it('수중 속도 보너스: 깊이 2 이상 ×1.3, 수면은 그대로, 경계에서 연속', () => {
    expect(underwaterSpeedMul(0.25)).toBe(1);
    expect(underwaterSpeedMul(0)).toBe(1);
    expect(underwaterSpeedMul(2)).toBeCloseTo(1.3);
    expect(underwaterSpeedMul(50)).toBeCloseTo(1.3);
    for (let d = 0; d < 3; d += 0.01) expect(Math.abs(underwaterSpeedMul(d + 0.01) - underwaterSpeedMul(d))).toBeLessThan(0.005);
  });

  it('육지 밀어내기: 해안으로 돌진해도 육지에 들어가지 않고 해안을 따라 미끄러진다', () => {
    const events: PlayerEvent[] = [];
    const pc = new PlayerController(
      () => ({ lon: 0, lat: 0 }),
      (e) => events.push(e),
    );
    pc.placeAt({ lon: 0.09, lat: 0 }); // 해안에서 10u
    // 동북쪽(대각)으로 헤엄: yaw = -45°
    const yaw = -Math.PI / 4;
    const z0 = pc.pos.z;
    for (let i = 0; i < 600; i++) pc.update(DT, ctrl({ forward: 1, camYaw: yaw }), straightCoast, flat);
    expect(pc.pos.x).toBeLessThanOrEqual(100 - 0.6 + 1e-6 + 0.5);
    expect(pc.geo.lon).toBeLessThan(0.1);
    expect(events).toContain('land');
    // 북쪽으로는 계속 미끄러져 이동
    expect(z0 - pc.pos.z).toBeGreaterThan(20);
  });

  it('극지 제한: 위도 78°를 넘지 못한다', () => {
    const events: PlayerEvent[] = [];
    const pc = new PlayerController(
      () => ({ lon: 0, lat: 77.99 }),
      (e) => events.push(e),
    );
    pc.placeAt({ lon: 0, lat: 77.99 });
    for (let i = 0; i < 300; i++) pc.update(DT, ctrl({ forward: 1, fast: true }), openSea, flat);
    expect(pc.geo.lat).toBeLessThanOrEqual(78 + 1e-9);
    expect(events).toContain('polar');
  });

  it('물살 타기: 수면에서만 켜지고 해안 30u 이내면 자동 해제', () => {
    const events: PlayerEvent[] = [];
    const pc = new PlayerController(
      () => ({ lon: 0, lat: 0 }),
      (e) => events.push(e),
    );
    pc.placeAt({ lon: 0, lat: 0 });
    pc.update(DT, ctrl({ cruiseToggle: true, camYaw: -Math.PI / 2 }), straightCoast, flat); // 동쪽 = 육지 방향
    expect(pc.cruising).toBe(true);
    for (let i = 0; i < 120 && pc.cruising; i++) pc.update(DT, ctrl({ camYaw: -Math.PI / 2 }), straightCoast, flat);
    expect(pc.cruising).toBe(false);
    expect(events).toContain('cruiseCoast');
    expect(pc.geo.lon).toBeLessThan(0.1);

    const deep = new PlayerController(
      () => ({ lon: 0, lat: 0 }),
      (e) => events.push(e),
    );
    deep.placeAt({ lon: 0, lat: 0 }, -10);
    deep.update(DT, ctrl({ cruiseToggle: true, forward: 0 }), openSea, flat);
    expect(deep.cruising).toBe(false);
    expect(events).toContain('cruiseSurfaceOnly');
  });

  it('잠수와 해저 클램프, 부력', () => {
    const pc = new PlayerController(() => ({ lon: 0, lat: 0 }));
    for (let i = 0; i < 1200; i++) pc.update(DT, ctrl({ up: -1 }), straightCoast, flat);
    expect(pc.pos.y).toBeCloseTo(-50 + 1.2, 3);
    expect(pc.stroke === Stroke.Float || pc.stroke === Stroke.Dive).toBe(true);
    // 얕은 곳에서 입력이 없으면 떠오른다
    pc.placeAt({ lon: 0, lat: 0 }, -1.5);
    for (let i = 0; i < 300; i++) pc.update(DT, ctrl(), openSea, flat);
    expect(pc.pos.y).toBeGreaterThan(-0.5);
  });

  it('rebase shift는 지리 좌표를 바꾸지 않는다', () => {
    let origin = { lon: 0, lat: 0 };
    const pc = new PlayerController(() => origin);
    pc.placeAt({ lon: 0.5, lat: 0.3 });
    pc.update(DT, ctrl(), openSea, flat);
    const before = { ...pc.geo };
    origin = { lon: 0.5, lat: 0.3 };
    pc.shift(pc.pos.x, pc.pos.z);
    pc.update(DT, ctrl(), openSea, flat);
    expect(pc.geo.lon).toBeCloseTo(before.lon, 9);
    expect(pc.geo.lat).toBeCloseTo(before.lat, 9);
  });
});
