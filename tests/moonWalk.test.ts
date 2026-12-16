import { describe, expect, it } from 'vitest';
import { SpaceController, type SpaceControls } from '@/src/space/SpaceController';
import { SPACE, createFrame, dirToView, localFrame, viewDir } from '@/src/space/spaceMath';
import { PHOTO_POSES, applyPhotoPose, isPhotoPose, jumpLift } from '@/src/space/moonRabbits/photoPoses';
import { createPose, P } from '@/src/game/player/swimAnimation';
import { walkPose } from '@/src/space/walkPose';
import { nextMelodyNote } from '@/src/space/audio/SpaceAudio';

const idle: SpaceControls = { forward: 0, strafe: 0, up: 0, fast: false, camYaw: 0, camPitch: 0 };
const gap = (c: SpaceController) => Math.hypot(c.pos.x - c.moon.x, c.pos.y - c.moon.y, c.pos.z - c.moon.z) - SPACE.moonR;

/** 달(원점 −Z 1800) 위 +Z 쪽(지구 쪽) 표면 바로 위에서 시작 */
function onMoon(): SpaceController {
  const c = new SpaceController();
  c.moon.x = 0;
  c.moon.y = 0;
  c.moon.z = -SPACE.moonDist;
  c.reset({ x: 0, y: 0, z: -SPACE.moonDist + SPACE.moonR + 1.3 });
  c.update(1 / 60, idle);
  return c;
}
const run = (c: SpaceController, sec: number, ctl: SpaceControls) => {
  const ev: string[] = [];
  for (let i = 0; i < sec * 60; i++) {
    c.update(1 / 60, ctl);
    ev.push(...c.events);
  }
  return ev;
};

describe('달 걷기', () => {
  it('표면 가까이 오면 내려앉아 걷기 모드, 서 있는 높이 유지', () => {
    const c = onMoon();
    expect(c.walking).toBe(true);
    run(c, 1, idle);
    expect(gap(c)).toBeCloseTo(SPACE.walk.stand, 3);
  });

  it('WASD로 표면을 따라 걷고(높이 그대로), 걸음마다 발소리 이벤트', () => {
    const c = onMoon();
    const start = { ...c.pos };
    const ev = run(c, 4, { ...idle, forward: 1 });
    const moved = Math.hypot(c.pos.x - start.x, c.pos.y - start.y, c.pos.z - start.z);
    expect(moved).toBeGreaterThan(SPACE.walk.speed * 3);
    expect(gap(c)).toBeCloseTo(SPACE.walk.stand, 3);
    expect(ev.filter((e) => e === 'step').length).toBeGreaterThan(3);
    // Shift는 달리기
    const d = onMoon();
    const s2 = { ...d.pos };
    run(d, 4, { ...idle, forward: 1, fast: true });
    expect(Math.hypot(d.pos.x - s2.x, d.pos.y - s2.y, d.pos.z - s2.z)).toBeGreaterThan(moved * 1.8);
  });

  it('Q 질주: 손을 떼도 빠르게 달리고, Q나 S로 멈춘다', () => {
    const c = onMoon();
    run(c, 0.5, idle);
    c.update(1 / 60, { ...idle, cruiseToggle: true });
    expect(c.sprinting).toBe(true);
    expect(c.events).toContain('sprintOn');
    run(c, 2, idle);
    expect(c.speed).toBeGreaterThan(SPACE.walk.run * 1.8);
    expect(gap(c)).toBeCloseTo(SPACE.walk.stand, 3);
    c.update(1 / 60, { ...idle, forward: -1 });
    expect(c.sprinting).toBe(false);
    c.update(1 / 60, { ...idle, cruiseToggle: true });
    expect(c.sprinting).toBe(true);
    c.update(1 / 60, { ...idle, cruiseToggle: true });
    expect(c.sprinting).toBe(false);
    expect(c.events).toContain('sprintOff');
  });

  it('Space 점프: 약한 중력으로 올라갔다 내려와 착지', () => {
    const c = onMoon();
    run(c, 1, idle);
    c.update(1 / 60, { ...idle, jump: true });
    expect(c.events).toContain('jump');
    let peak = 0;
    const ev: string[] = [];
    for (let i = 0; i < 240; i++) {
      c.update(1 / 60, idle);
      peak = Math.max(peak, c.hop);
      ev.push(...c.events);
    }
    expect(peak).toBeGreaterThan(1.8);
    expect(peak).toBeLessThan(SPACE.walk.liftoffH);
    expect(c.walking).toBe(true);
    expect(c.hop).toBe(0);
    expect(ev).toContain('touchdown');
  });

  it('점프 후 Space를 꾹 누르면 떠올라 다시 우주 유영(바깥쪽 속도 유지)', () => {
    const c = onMoon();
    run(c, 1, idle);
    c.update(1 / 60, { ...idle, jump: true, up: 1 });
    const ev = run(c, 10, { ...idle, up: 1 });
    expect(ev).toContain('liftoff');
    expect(c.walking).toBe(false);
    // 다음 프레임에 곧바로 다시 내려앉지 않는다
    run(c, 0.5, idle);
    expect(c.walking).toBe(false);
    expect(gap(c)).toBeGreaterThan(SPACE.walk.landGap);
  });
});

describe('지역 좌표계와 카메라 방향 변환', () => {
  it('축은 직교 정규, 월드 ↔ 지역 yaw/pitch 왕복', () => {
    for (const n of [
      { x: 0, y: 0, z: 1 },
      { x: 0.3, y: 0.9, z: -0.2 },
      { x: 0, y: 1, z: 0 },
      { x: -1, y: 0, z: 0 },
    ]) {
      const f = localFrame(n.x, n.y, n.z, createFrame());
      for (const [a, b] of [
        [f.r, f.n],
        [f.n, f.b],
        [f.r, f.b],
      ]) {
        expect(a.x * b.x + a.y * b.y + a.z * b.z).toBeCloseTo(0, 9);
      }
      for (const [yaw, pitch] of [
        [0.3, 0.2],
        [-2.5, -0.6],
        [3, 1.1],
      ]) {
        const d = viewDir(yaw, pitch, f, { x: 0, y: 0, z: 0 });
        const w = dirToView(d, null, { yaw: 0, pitch: 0 });
        const back = dirToView(viewDir(w.yaw, w.pitch, null, { x: 0, y: 0, z: 0 }), f, { yaw: 0, pitch: 0 });
        expect(back.pitch).toBeCloseTo(pitch, 6);
        expect(Math.cos(back.yaw - yaw)).toBeCloseTo(1, 6);
      }
    }
  });
});

describe('사진 포즈', () => {
  it('포즈 5개, id 검증, 팔을 실제로 움직인다', () => {
    expect(PHOTO_POSES.length).toBe(5);
    expect(isPhotoPose('bunny')).toBe(true);
    expect(isPhotoPose('dab')).toBe(false);
    const base = applyPhotoPose(createPose(), 'v', 0).slice();
    for (const p of PHOTO_POSES) {
      const pose = applyPhotoPose(createPose(), p.id, 1);
      expect(pose.every((x) => Number.isFinite(x))).toBe(true);
      if (p.id !== 'v') expect(pose.some((x, i) => Math.abs(x - base[i]) > 0.2)).toBe(true);
    }
    expect(applyPhotoPose(createPose(), 'manse', 0)[P.shLspread]).toBeGreaterThan(2.4);
  });
  it('점프 포즈만 몸이 뜨고, 셔터(0.45초) 때 가장 높다', () => {
    expect(jumpLift('v', 0.45)).toBe(0);
    expect(jumpLift('jump', 0)).toBe(0);
    expect(jumpLift('jump', 0.45)).toBeCloseTo(0.7);
    expect(jumpLift('jump', 0.2)).toBeLessThan(0.7);
  });
  it('걷기 포즈: 정지면 차렷, 걸으면 팔다리가 엇갈린다', () => {
    const still = walkPose(0.5, 0, 0, 0, createPose());
    expect(Math.abs(still[P.hipL])).toBeLessThan(1e-6);
    const w = walkPose(0.5, 3.2, 0, 0, createPose());
    expect(w[P.hipL]).toBeGreaterThan(0.3);
    expect(w[P.hipR]).toBeLessThan(-0.3);
    expect(Math.sign(w[P.shLx])).toBe(-Math.sign(w[P.hipL]));
  });
});

describe('우주 음악', () => {
  it('멜로디는 음계 안에서 두 칸 이내로 움직인다', () => {
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const calm = [72, 74, 76, 79, 81, 84];
    let n = 79;
    for (let i = 0; i < 200; i++) {
      const next = nextMelodyNote(n, false, rng);
      expect(calm).toContain(next);
      expect(Math.abs(calm.indexOf(next) - calm.indexOf(n))).toBeLessThanOrEqual(2);
      n = next;
    }
  });
});
