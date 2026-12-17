/**
 * 플레이어 이동 순수 로직(렌더 의존 없음, 단위 테스트 대상).
 * 입력 → 목표 속도 → 관성 → 적분 → 충돌(수면/해저/육지/극지) → 지리 좌표.
 */
import { ACCEL, CRUISE, LAT_LIMIT, PLAYER, SPEED } from '@/src/lib/constants';
import { damp, dampAngle } from '@/src/lib/math';
import { DRIFT, computeDrift, driftApply, driftNoise, yawToward, type DriftInput } from './drift';
import { type Geo, DEG, geoToLocal, localToGeo } from '@/src/world/geo';
import { createSample, type WorldSample } from '@/src/world/WorldData';
import type { ControlFrame } from '@/src/input/state';
import { skyIsland } from '@/src/game/sky/islandState';

export interface WorldQuery {
  sample(lon: number, lat: number, out: WorldSample): void;
  coastGradient(lon: number, lat: number, out: { x: number; z: number }): void;
}

export type PlayerEvent =
  | 'polar'
  | 'land'
  | 'cruiseOn'
  | 'cruiseOff'
  | 'cruiseSurfaceOnly'
  | 'cruiseCoast'
  | 'enterWater'
  | 'exitWater'
  | 'jump'
  | 'splash';

/** 영법 상태(06 문서 a 필드와 같은 번호) */
export const Stroke = { Tread: 0, Freestyle: 1, Dive: 2, Float: 3, Cruise: 4 } as const;
export type Stroke = (typeof Stroke)[keyof typeof Stroke];

/** 수면에 떠 있을 때 몸 중심 y = 파도 높이 + FLOAT_OFFSET */
export const FLOAT_OFFSET = -0.25;
const GRAVITY = 14;

/** 수중 속도 배율: 수면에 떠 있는 깊이(0.25) → 1.0, 깊이 2 이상 → SPEED.underwaterMul, 사이는 smoothstep */
export function underwaterSpeedMul(depth: number): number {
  const t = Math.min(1, Math.max(0, (depth + FLOAT_OFFSET) / (2 + FLOAT_OFFSET)));
  return 1 + (SPEED.underwaterMul - 1) * t * t * (3 - 2 * t);
}
const JUMP_V = 6.5;
/** 돌고래 점프 이모트: 체공 약 1.2초 */
export const DOLPHIN_V = 8.4;

export class PlayerController {
  readonly pos = { x: 0, y: FLOAT_OFFSET, z: 0 };
  readonly vel = { x: 0, y: 0, z: 0 };
  readonly geo: Geo = { lon: 0, lat: 0 };
  readonly sample: WorldSample = createSample();
  cruising = false;
  airborne = false;
  /** Free flight mode above the ocean surface. */
  skyMode = false;
  /** 수면 아래 깊이(파도 기준, 양수=수중) */
  depth = 0;
  waveH = 0;
  speed = 0;
  stroke: Stroke = Stroke.Tread;
  /** 진행 방향 yaw(아바타용) */
  heading = 0;
  speedMul = 1;
  /** 바람 표류(drift.ts): 날씨는 매 프레임 외부(Player.tsx)에서 채운다 */
  readonly driftIn: DriftInput = { wind: 0, windDir: 0, waveDir: 0, period: 6, eta: 0, depth: 0, coastUnits: 0, noiseDir: 0, noiseStr: 0 };
  driftEnabled = true;
  /** 이번 프레임 실제 적용된 표류 속도(u/s, 수평) */
  readonly drift = { x: 0, z: 0, speed: 0 };
  /** 입력 없이 표류한 연속 시간(초): 캡션용 */
  driftIdleSec = 0;
  private time = 0;
  private readonly noise = { dir: 0, str: 0 };
  private wasUnder = false;
  private wasCruising = false;
  /** 직전 프레임의 수면 기준 y(파도 추적용) */
  private lastSY = Number.NaN;
  private readonly grad = { x: 0, z: 0 };
  private readonly tmp = { x: 0, z: 0 };

  constructor(
    private readonly origin: () => Geo,
    private readonly onEvent: (e: PlayerEvent) => void = () => {},
  ) {}

  /** 지리 좌표로 배치(로컬은 현재 origin 기준) */
  placeAt(geo: Geo, y = FLOAT_OFFSET): void {
    geoToLocal(geo, this.origin(), this.tmp);
    this.pos.x = this.tmp.x;
    this.pos.z = this.tmp.z;
    this.pos.y = y;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.cruising = false;
    this.airborne = false;
    this.skyMode = false;
    this.lastSY = Number.NaN;
    this.geo.lon = geo.lon;
    this.geo.lat = geo.lat;
  }

  /** 돌고래 점프 이모트. 수면 근처에서만 가능, 성공 여부 반환 */
  emoteJump(): boolean {
    if (this.airborne || this.cruising || this.depth > 3) return false;
    this.airborne = true;
    this.vel.y = DOLPHIN_V;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs < 4) {
      // 정지 상태면 바라보는 방향으로 앞으로 튀어 나간다
      this.vel.x = -Math.sin(this.heading) * 4;
      this.vel.z = -Math.cos(this.heading) * 4;
    }
    this.onEvent('jump');
    return true;
  }

  /** rebase: 로컬 좌표만 이동, 지리 좌표 불변 */
  shift(dx: number, dz: number): void {
    this.pos.x -= dx;
    this.pos.z -= dz;
  }

  update(dt: number, c: ControlFrame, world: WorldQuery, waveHeightAt: (x: number, z: number) => number): void {
    const p = this.pos;
    const v = this.vel;
    localToGeo(p.x, p.z, this.origin(), this.geo);
    world.sample(this.geo.lon, this.geo.lat, this.sample);
    this.waveH = waveHeightAt(p.x, p.z);
    this.depth = this.waveH - p.y;
    const surfaceY = this.waveH + FLOAT_OFFSET;
    const atSurface = !this.airborne && p.y > surfaceY - 1.2;
    let islandTop = 0;
    let insideIsland = false;
    if (this.skyMode && skyIsland.active) {
      geoToLocal(skyIsland.active.geo, this.origin(), this.tmp);
      islandTop = waveHeightAt(this.tmp.x, this.tmp.z) + skyIsland.active.heightAboveSea + 1.35;
      const ix = p.x - this.tmp.x;
      const iz = p.z - this.tmp.z;
      insideIsland = ix * ix + iz * iz < (skyIsland.active.radius - 2) ** 2;
    }
    if (this.skyMode && insideIsland && c.groundToggle) {
      if (skyIsland.grounded && skyIsland.groundLocked) {
        skyIsland.groundLocked = false;
        skyIsland.grounded = false;
        skyIsland.jumping = false;
        skyIsland.takeoffBoost = 0.9;
        this.airborne = true;
      } else {
        skyIsland.groundLocked = true;
      }
    }
    const onIsland = this.skyMode && skyIsland.grounded;
    if (onIsland && insideIsland && c.up === 0 && !c.jump) {
      // Keep a landed swimmer planted when there is no vertical input.
      p.y = islandTop;
      v.y = 0;
      this.airborne = false;
      skyIsland.jumping = false;
    }
    const groundLockApproach = skyIsland.groundLocked && insideIsland && p.y > islandTop && p.y < islandTop + 40;

    // ── 물살 타기 토글 ──
    if (c.cruiseToggle && !this.skyMode) {
      if (this.cruising) {
        this.cruising = false;
        this.onEvent('cruiseOff');
      } else if (this.depth >= CRUISE.maxDepth) {
        this.onEvent('cruiseSurfaceOnly');
      } else if (this.sample.coastUnits < CRUISE.coastStopUnits) {
        this.onEvent('cruiseCoast');
      } else {
        this.cruising = true;
        this.onEvent('cruiseOn');
      }
    }
    if (this.cruising && c.forward < -0.5) {
      this.cruising = false;
      this.onEvent('cruiseOff');
    }

    // ── 목표 속도 ──
    const sy = Math.sin(c.camYaw);
    const cy = Math.cos(c.camYaw);
    // 시선(카메라 → 플레이어) 방향. pitch>0이면 위에서 내려다봄
    const cp = Math.cos(c.camPitch);
    const sp = Math.sin(c.camPitch);
    let tx = 0;
    let ty = 0;
    let tz = 0;
    let hasInput = false;
    const mul = this.speedMul;

    if (this.cruising) {
      const s = SPEED.cruise * mul;
      tx = -sy * s + cy * c.strafe * SPEED.base * mul;
      tz = -cy * s - sy * c.strafe * SPEED.base * mul;
      ty = (surfaceY - p.y) * 3;
      hasInput = true;
    } else {
      const fwd = c.forward;
      const str = c.strafe;
      const mag = Math.hypot(fwd, str);
      if (mag > 0.01 || c.up !== 0) hasInput = true;
      // 수중 속도 보너스: 깊이 0~2에서 smoothstep으로 ×1.3까지(수면 경계에서 튀지 않게)
      const base = this.skyMode
        ? (onIsland ? (c.fast ? 10 : 5.5) : c.fast ? 21 : 11) * mul
        : (c.fast ? SPEED.fast : SPEED.base) * mul * underwaterSpeedMul(this.depth);
      const nf = mag > 1 ? fwd / mag : fwd;
      const ns = mag > 1 ? str / mag : str;
      const fSpeed = nf * base;
      const sSpeed = ns * base;
      // 카메라 기준 4방향. 수면에서는 수평 이동만, 수중에서 앞으로 갈 때만 카메라 피치를 반영
      const use3d = !atSurface && nf > 0 && !onIsland;
      const hx = -sy;
      const hz = -cy;
      if (use3d) {
        tx = hx * cp * fSpeed;
        tz = hz * cp * fSpeed;
        ty = -sp * fSpeed;
      } else {
        tx = hx * fSpeed;
        tz = hz * fSpeed;
      }
      tx += cy * sSpeed;
      tz += -sy * sSpeed;
      ty += onIsland ? 0 : c.up * base * 0.8;
      if (groundLockApproach) ty = -Math.min(8, Math.max(2, (p.y - islandTop) * 0.8));
      // 수면에서 Space는 점프(위 입력은 수면 위로 더 못 올라감)
      if (atSurface && c.up > 0) ty = Math.min(ty, 0);
    }

    // ── 관성 ──
    const k = this.skyMode ? (hasInput ? 2.1 : 8) : hasInput ? ACCEL.k : ACCEL.stopK;
    // 공중에서는 수평 관성을 유지한다(포물선)
    if (!this.airborne || this.skyMode) {
      v.x = damp(v.x, tx, k, dt);
      v.z = damp(v.z, tz, k, dt);
    }
    if (this.airborne && !this.skyMode) {
      v.y -= GRAVITY * dt;
    } else if (this.skyMode) {
      if (skyIsland.takeoffBoost > 0) {
        v.y = 10;
        skyIsland.takeoffBoost = Math.max(0, skyIsland.takeoffBoost - dt);
      } else if (onIsland && skyIsland.groundLocked) {
        v.y = 0;
      } else if (onIsland && c.jump) {
        v.y = 8;
        skyIsland.grounded = false;
        skyIsland.jumping = true;
      } else if (skyIsland.jumping) {
        v.y -= GRAVITY * 1.25 * dt;
      } else {
        v.y = damp(v.y, ty, k, dt);
      }
    } else {
      let tyFinal = ty;
      // 부력: 수직 입력이 없고 얕으면 천천히 떠오른다
      if (!this.cruising && Math.abs(ty) < 0.01 && this.depth < 2 && p.y < surfaceY - 0.05) tyFinal = SPEED.buoyancy;
      v.y = damp(v.y, tyFinal, k, dt);
    }

    // ── 점프 ──
    if (c.jump && atSurface && !this.cruising && !this.airborne && !this.skyMode) {
      this.airborne = true;
      v.y = JUMP_V;
      this.onEvent('jump');
    }

    // ── 바람 표류: 속도(v)와 별개의 변위라 영법 판정·진행 방향에 섞이지 않는다 ──
    this.time += dt;
    const apply = this.airborne || this.skyMode ? 0 : driftApply(this.driftEnabled, hasInput, this.cruising);
    const d = this.drift;
    if (this.skyMode) {
      d.x = d.z = d.speed = 0;
    } else if (apply > 0) {
      const di = this.driftIn;
      driftNoise(this.geo.lon, this.geo.lat, this.time, this.noise);
      di.noiseDir = this.noise.dir;
      di.noiseStr = this.noise.str;
      di.eta = this.waveH;
      di.depth = this.depth;
      di.coastUnits = this.sample.coastUnits;
      computeDrift(di, d);
      d.x *= apply;
      d.z *= apply;
      d.speed *= apply;
    } else {
      d.x = d.z = d.speed = 0;
    }
    this.driftIdleSec = !hasInput && d.speed > DRIFT.captionMinSpeed ? this.driftIdleSec + dt : 0;

    // ── 적분 ──
    p.x += (v.x + d.x) * dt;
    p.y += v.y * dt;
    p.z += (v.z + d.z) * dt;

    if (this.skyMode && skyIsland.active) {
      const island = skyIsland.active;
      geoToLocal(island.geo, this.origin(), this.tmp);
      const islandTop = waveHeightAt(this.tmp.x, this.tmp.z) + island.heightAboveSea + 1.35;
      const dx = p.x - this.tmp.x;
      const dz = p.z - this.tmp.z;
      const inside = dx * dx + dz * dz < (island.radius - 2) ** 2;
      const groundLockReach = skyIsland.groundLocked && inside && Math.abs(p.y - islandTop) < 4;
      if (groundLockReach || (inside && p.y <= islandTop && p.y >= islandTop - 3.5 && v.y <= 0)) {
        p.y = islandTop;
        v.y = 0;
        skyIsland.grounded = true;
        skyIsland.jumping = false;
        this.airborne = false;
      } else {
        skyIsland.grounded = false;
        this.airborne = true;
      }
    } else {
      skyIsland.grounded = false;
      skyIsland.groundLocked = false;
      skyIsland.jumping = false;
      skyIsland.takeoffBoost = 0;
      if (this.skyMode) this.airborne = true;
    }

    // ── 극지 ──
    localToGeo(p.x, p.z, this.origin(), this.geo);
    if (Math.abs(this.geo.lat) > LAT_LIMIT) {
      const lim = Math.sign(this.geo.lat) * LAT_LIMIT;
      p.z = -(lim - this.origin().lat) * DEG;
      if ((lim > 0 && v.z < 0) || (lim < 0 && v.z > 0)) v.z = 0;
      this.cruising = false;
      this.onEvent('polar');
      localToGeo(p.x, p.z, this.origin(), this.geo);
    }

    // ── 육지 충돌: SDF 기울기 방향으로 밀어내고 미끄러지기 ──
    world.sample(this.geo.lon, this.geo.lat, this.sample);
    if (!this.skyMode && this.sample.coastUnits < PLAYER.radius) {
      world.coastGradient(this.geo.lon, this.geo.lat, this.grad);
      const g = this.grad;
      if (g.x !== 0 || g.z !== 0) {
        const push = PLAYER.radius - this.sample.coastUnits;
        p.x += g.x * push;
        p.z += g.z * push;
        const into = -(v.x * g.x + v.z * g.z);
        if (into > 0) {
          v.x += g.x * into;
          v.z += g.z * into;
        }
      } else {
        // 기울기 없음(완전 내륙): 이동 취소
        p.x -= v.x * dt;
        p.z -= v.z * dt;
        v.x = 0;
        v.z = 0;
      }
      if (this.cruising) this.cruising = false;
      this.onEvent('land');
      localToGeo(p.x, p.z, this.origin(), this.geo);
      world.sample(this.geo.lon, this.geo.lat, this.sample);
    }

    // ── 물살 타기 자동 해제 ──
    if (this.cruising && this.sample.coastUnits < CRUISE.coastStopUnits) {
      this.cruising = false;
      this.onEvent('cruiseCoast');
    }
    // 물살 타기가 끝나면 남은 관성을 빠르게 헤엄 속도로 제한(해안으로 미끄러져 올라가지 않게)
    if (this.wasCruising && !this.cruising) {
      const hs = Math.hypot(v.x, v.z);
      const cap = SPEED.fast * mul;
      if (hs > cap) {
        v.x *= cap / hs;
        v.z *= cap / hs;
      }
    }
    this.wasCruising = this.cruising;

    // ── 수면/해저 클램프 ──
    this.waveH = waveHeightAt(p.x, p.z);
    const sY = this.waveH + FLOAT_OFFSET;
    if (this.skyMode) {
      const minAltitude = this.waveH + 8;
      const maxAltitude = this.waveH + 180;
      if (p.y < minAltitude) {
        p.y = minAltitude;
        v.y = Math.max(0, v.y);
      } else if (p.y > maxAltitude) {
        p.y = maxAltitude;
        v.y = Math.min(0, v.y);
      }
    }
    if (this.airborne && !this.skyMode) {
      if (p.y > this.waveH + PLAYER.jumpAboveSurface) {
        p.y = this.waveH + PLAYER.jumpAboveSurface;
        v.y = Math.min(v.y, 0);
      }
      if (v.y < 0 && p.y <= sY) {
        this.airborne = false;
        v.y *= 0.3;
        this.onEvent('splash');
      }
    } else if (!this.skyMode) {
      if (p.y > this.waveH + PLAYER.maxAboveSurface) p.y = this.waveH + PLAYER.maxAboveSurface;
      // 수면 근처에서 아래로 가려는 의도가 없으면 파도에 맞춰 출렁인다
      const diving = v.y < -0.3;
      if (p.y > sY - 1.2 && !diving) {
        // 파도는 그대로 따라가고(지연 없음), 수면 기준과의 차이만 부드럽게 줄인다
        const ref = Number.isFinite(this.lastSY) ? this.lastSY : sY;
        const off = damp(p.y - ref, 0, 8, dt);
        p.y = sY + off;
        if (v.y > 0) v.y = 0;
      }
    }
    const floor = this.sample.seabedY + PLAYER.seabedClearance;
    if (!this.skyMode && p.y < floor) {
      p.y = floor;
      if (v.y < 0) v.y = 0;
    }

    this.lastSY = sY;
    this.depth = this.waveH - p.y;
    // 히스테리시스: 파도에 출렁일 때 수중/수면 판정이 깜빡이지 않게
    const under = this.wasUnder ? this.depth > 0.45 : this.depth > 0.8;
    if (under !== this.wasUnder) {
      this.onEvent(under ? 'enterWater' : 'exitWater');
      this.wasUnder = under;
    }

    // ── 상태/진행 방향 ──
    this.speed = Math.hypot(v.x, v.y, v.z);
    const hs = Math.hypot(v.x, v.z);
    if (hs > 0.3) this.heading = Math.atan2(-v.x, -v.z);
    // 입력 없이 표류 중이면 몸이 약 4초에 걸쳐 바람 불어가는 쪽으로 돌아간다(둥둥 떠 있는 느낌)
    else if (!hasInput && d.speed > 0.05) this.heading = dampAngle(this.heading, yawToward(Math.atan2(-d.z, d.x)), DRIFT.yawLambda, dt);
    if (this.skyMode && skyIsland.grounded) this.stroke = Stroke.Tread;
    else if (this.skyMode || this.cruising) this.stroke = Stroke.Cruise;
    else if (under) this.stroke = this.speed > 0.5 ? Stroke.Dive : Stroke.Float;
    else this.stroke = this.speed > 0.5 ? Stroke.Freestyle : Stroke.Tread;
  }
}
