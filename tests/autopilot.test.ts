import { describe, expect, it } from 'vitest';
import { SpaceController, type SpaceControls } from '@/src/space/SpaceController';
import { GROUNDS, SPACE, marsCenter, moonCenter, positionAbove, rhythmCenter, wakppuCenter, type Ground } from '@/src/space/spaceMath';

const idle: SpaceControls = { forward: 0, strafe: 0, up: 0, fast: false, camYaw: 1.2, camPitch: -0.4 };

function make(): SpaceController {
  const c = new SpaceController();
  moonCenter(c.moon);
  marsCenter(c.mars);
  wakppuCenter(c.wakppu);
  rhythmCenter(c.rhythm);
  // 부산 앞바다 위에서 발사한 자리
  c.reset(positionAbove({ lat: 35, lon: 129 }, SPACE.launchAlt, { x: 0, y: 0, z: 0 }));
  return c;
}

let minAlt = Infinity;
function fly(c: SpaceController, sec: number, ctl: SpaceControls = idle): string[] {
  const ev: string[] = [];
  minAlt = Infinity;
  for (let i = 0; i < sec * 60; i++) {
    c.update(1 / 60, ctl);
    ev.push(...c.events);
    minAlt = Math.min(minAlt, c.altitude);
    if (c.walking) break;
  }
  return ev;
}

describe('행성을 누르면 자동 돌진', () => {
  for (const g of ['moon', 'mars', 'wakppu', 'rhythm'] as Ground[]) {
    it(`${g}: 카메라와 상관없이 날아가서 지구 쪽 면에 내려앉는다`, () => {
      const c = make();
      expect(c.engage(g)).toBe(true);
      const ev = fly(c, 60);
      expect(ev[0]).toBe('autoOn');
      // 출발 신호는 한 번만, 지구 반대편 행성이어도 대기권(바다로 떨어지는 고도)에 닿지 않는다
      expect(ev.filter((e) => e === 'autoOn').length).toBe(1);
      expect(minAlt).toBeGreaterThan(SPACE.reenterAlt);
      expect(ev).toContain('autoArrive');
      expect(ev).toContain('land');
      expect(c.walking).toBe(true);
      expect(c.ground).toBe(g);
      expect(c.autopilot).toBeNull();
      // 지구 쪽 표면 중심 근처(60u 안)
      const a = c.autoAim(g, 0, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(c.pos.x - a.x, c.pos.y - a.y, c.pos.z - a.z)).toBeLessThan(60);
    });
  }
  it('다른 행성 위에 서 있다가 눌러도 출발한다(떠나는 행성 옆이라고 멈추지 않는다)', () => {
    const c = make();
    c.engage('moon');
    fly(c, 60);
    expect(c.ground).toBe('moon');
    expect(c.engage('rhythm')).toBe(true);
    expect(c.walking).toBe(false);
    const ev = fly(c, 60);
    expect(ev).not.toContain('cruiseMoon');
    expect(c.walking && c.ground).toBe('rhythm');
  });
  it('서 있는 행성을 다시 누르면 무시', () => {
    const c = make();
    c.engage('mars');
    fly(c, 60);
    expect(c.engage('mars')).toBe(false);
  });
  it('Q나 S를 누르면 취소하고 감속', () => {
    for (const ctl of [{ ...idle, cruiseToggle: true }, { ...idle, forward: -1 }]) {
      const c = make();
      c.engage('mars');
      fly(c, 2);
      expect(c.speed).toBeGreaterThan(300);
      c.update(1 / 60, ctl);
      expect(c.events).toContain('autoCancel');
      expect(c.autopilot).toBeNull();
      fly(c, 2);
      expect(c.speed).toBeLessThan(40);
    }
  });
  it('목표는 모든 걸을 수 있는 천체', () => {
    expect([...GROUNDS].sort()).toEqual(['mars', 'moon', 'rhythm', 'wakppu']);
  });
});
