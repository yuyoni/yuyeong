/**
 * 우주 유영 이동(순수 로직, 렌더 의존 없음, 단위 테스트 대상).
 * 6자유도 무중력: 카메라가 바라보는 방향으로 그대로 날아가고, 입력을 놓으면 아주 천천히 멈춘다.
 * 지구/달/화성 표면은 밀어낸다(통과 불가). 달·화성에 내려앉으면 표면을 걷는다.
 */
import { damp } from '@/src/lib/math';
import { GROUNDS, SPACE, altitudeOf, createFrame, groundRadius, localFrame, type Frame, type Ground, type Vec3 } from './spaceMath';

export interface SpaceControls {
  /** Q(엣지): 돌진 켜기/끄기 */
  cruiseToggle?: boolean;
  /** Space(엣지): 달 위에서 점프 */
  jump?: boolean;
  forward: number;
  strafe: number;
  up: number;
  fast: boolean;
  camYaw: number;
  camPitch: number;
}

export type SpaceEvent = 'autoOn' | 'autoArrive' | 'autoCancel' | 'cruiseOn' | 'cruiseOff' | 'cruiseMoon' | 'cruiseMars' | 'cruiseWakppu' | 'cruiseRhythm' | 'land' | 'jump' | 'touchdown' | 'liftoff' | 'step' | 'sprintOn' | 'sprintOff';

/** 자동 돌진: 목표 위 높이(u), 이 거리 안이면 내려앉기 시작, 내려앉는 최고 속도(u/s) */
export const AUTO = { lift: 60, slowDist: 170, landSpeed: 60, avoid: 450 } as const;
const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };

/** 몸이 천체 표면에서 떨어져 있어야 하는 거리(u) */
const CLEARANCE = 1.2;

export class SpaceController {
  readonly pos: Vec3 = { x: 0, y: 0, z: SPACE.earthR + SPACE.launchAlt };
  readonly vel: Vec3 = { x: 0, y: 0, z: 0 };
  readonly moon: Vec3 = { x: 0, y: 0, z: -SPACE.moonDist };
  readonly mars: Vec3 = { x: 0, y: SPACE.marsDist, z: 0 };
  readonly wakppu: Vec3 = { x: SPACE.wakppuDist, y: 0, z: 0 };
  readonly rhythm: Vec3 = { x: -SPACE.rhythmDist, y: 0, z: 0 };
  speed = 0;
  /** 지표 위 고도(u) */
  altitude: number = SPACE.launchAlt;
  /** 입력이 있었는지(애니메이션/카메라용) */
  thrusting = false;
  /** Q 돌진 중: 카메라가 보는 쪽으로 계속 빠르게 날아간다(바다의 물살 타기와 같은 조작) */
  cruising = false;
  /** 돌진이 끝난 뒤 기본 속도까지 빠르게 감속 중 */
  private braking = false;
  /**
   * 달·화성 위를 걷는 중(어느 쪽인지는 ground). 몸은 표면 법선(frame.n)에 맞춰 서고, WASD는 표면을 따라 걷는다.
   * Space 점프(약한 중력), 공중에서 Space를 계속 누르면 떠올라 liftoffH를 넘으면 다시 우주 유영.
   */
  walking = false;
  /** 걷는(마지막으로 내린) 천체 */
  ground: Ground = 'moon';
  /**
   * 자동 돌진(행성을 눌렀을 때): 그 행성의 지구 쪽 면(토끼·일론·무대가 있는 곳) 위 지점으로 돌진 속도로 날아가고,
   * 가까워지면 속도를 줄여 그 자리에 내려앉는다. 카메라를 돌려도 방향은 그대로. Q·S로 취소.
   * phase: 'cruise' = 돌진, 'land' = 내려앉는 중
   */
  autopilot: { target: Ground; phase: 'cruise' | 'land' } | null = null;
  /** 달 위: 지면 위 높이(u, 0 = 서 있음), 수직 속도 */
  hop = 0;
  hopV = 0;
  /** 달 위: 지역 좌표계(카메라·몸 방향 기준)와 진행 방향(지역 yaw) */
  readonly frame: Frame = createFrame();
  walkYaw = 0;
  /** 달 위 Q 질주(바다의 물살 타기처럼 켜고 끄는 방식): 앞으로 계속 빠르게 달린다 */
  sprinting = false;
  /** 걸음 위상(발소리·다리 애니메이션) */
  stride = 0;
  /** 이번 update에서 생긴 일(호출자가 토스트 등으로 처리) */
  readonly events: SpaceEvent[] = [];

  reset(pos: Vec3): void {
    this.pos.x = pos.x;
    this.pos.y = pos.y;
    this.pos.z = pos.z;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.speed = 0;
    this.altitude = altitudeOf(pos);
    this.thrusting = false;
    this.cruising = false;
    this.braking = false;
    this.walking = false;
    this.ground = 'moon';
    this.autopilot = null;
    this.sprinting = false;
    this.hop = this.hopV = 0;
    this.events.length = 0;
  }

  /** 자동 돌진 시작. 지금 걷고 있으면 살짝 떠오른 뒤 출발한다. 같은 천체 위를 걷는 중이면 무시 */
  engage(target: Ground): boolean {
    if (this.walking && this.ground === target) return false;
    if (this.walking) {
      const n = this.frame.n;
      this.walking = false;
      this.sprinting = false;
      this.pos.x += n.x * 4;
      this.pos.y += n.y * 4;
      this.pos.z += n.z * 4;
      this.hop = this.hopV = 0;
    }
    this.autopilot = { target, phase: 'cruise' };
    this.cruising = true;
    this.braking = false;
    this.autoStarted = true;
    return true;
  }

  /**
   * 자동 돌진 목표 지점: 지구 쪽 표면 중심에서 법선으로 lift(u) 위. 지구 쪽 = 천체 중심 → 지구(원점) 방향
   */
  autoAim(g: Ground, lift: number, out: Vec3): Vec3 {
    const c = this.groundCenter(g);
    const l = Math.hypot(c.x, c.y, c.z) || 1;
    const R = groundRadius(g) + lift;
    out.x = c.x - (c.x / l) * R;
    out.y = c.y - (c.y / l) * R;
    out.z = c.z - (c.z / l) * R;
    return out;
  }

  private readonly aim: Vec3 = { x: 0, y: 0, z: 0 };
  /** 자동 돌진으로 내려앉았다(카메라가 보기 좋은 각도로 바꾼 뒤 끈다) */
  landedByAuto = false;
  /** engage() 직후 첫 update에서 'autoOn'을 한 번 낸다 */
  private autoStarted = false;

  /**
   * 자동 돌진 방향(단위 벡터 d)을 목표가 아닌 천체(지구 포함) 근처에서 비켜 가게 고친다.
   * 천체 쪽으로 파고드는 성분을 없애고 표면을 따라 돌아가는 방향 + 살짝 바깥으로. 가까울수록 세게.
   */
  private avoid(d: Vec3, target: Ground): void {
    const bodies: [Vec3, number][] = [[ORIGIN, SPACE.earthR]];
    for (const g of GROUNDS) if (g !== target) bodies.push([this.groundCenter(g), groundRadius(g)]);
    for (const [c, R] of bodies) {
      const nx = this.pos.x - c.x;
      const ny = this.pos.y - c.y;
      const nz = this.pos.z - c.z;
      const dist = Math.hypot(nx, ny, nz) || 1;
      const gap = dist - R;
      if (gap > AUTO.avoid) continue;
      const ux = nx / dist;
      const uy = ny / dist;
      const uz = nz / dist;
      const inward = -(d.x * ux + d.y * uy + d.z * uz);
      if (inward <= 0) continue;
      const w = Math.min(1, 1 - gap / AUTO.avoid);
      // 접선 방향(파고드는 성분 제거). 정면으로 막혀 있으면 아무 옆 방향
      let tx = d.x + ux * inward;
      let ty = d.y + uy * inward;
      let tz = d.z + uz * inward;
      let tl = Math.hypot(tx, ty, tz);
      if (tl < 0.15) {
        tx = uz;
        ty = 0;
        tz = -ux;
        tl = Math.hypot(tx, tz) || 1;
        if (tl < 0.15) {
          tx = 1;
          tz = 0;
          tl = 1;
        }
      }
      tx = tx / tl + ux * 0.35 * w;
      ty = ty / tl + uy * 0.35 * w;
      tz = tz / tl + uz * 0.35 * w;
      const ml = Math.hypot(tx, ty, tz) || 1;
      d.x = d.x * (1 - w) + (tx / ml) * w;
      d.y = d.y * (1 - w) + (ty / ml) * w;
      d.z = d.z * (1 - w) + (tz / ml) * w;
      const dl = Math.hypot(d.x, d.y, d.z) || 1;
      d.x /= dl;
      d.y /= dl;
      d.z /= dl;
    }
  }

  /** 걷는 천체의 중심 */
  groundCenter(g: Ground = this.ground): Vec3 {
    return g === 'mars' ? this.mars : g === 'wakppu' ? this.wakppu : g === 'rhythm' ? this.rhythm : this.moon;
  }

  /** 달·화성 위 걷기 1프레임 */
  private walk(dt: number, c: SpaceControls): void {
    const W = SPACE.walk;
    const p = this.pos;
    const v = this.vel;
    const m = this.groundCenter();
    const f = localFrame(p.x - m.x, p.y - m.y, p.z - m.z, this.frame);
    // 카메라 yaw는 지역 좌표계 기준(SpaceCamera가 전환 때 맞춘다)
    const sy = Math.sin(c.camYaw);
    const cy = Math.cos(c.camYaw);
    // Q 질주 토글, S(뒤로)를 누르면 해제
    if (c.cruiseToggle) {
      this.sprinting = !this.sprinting;
      this.events.push(this.sprinting ? 'sprintOn' : 'sprintOff');
    }
    if (this.sprinting && c.forward < -0.5) {
      this.sprinting = false;
      this.events.push('sprintOff');
    }
    // 질주 중엔 손을 떼도 앞으로 달린다(좌우로 방향만 튼다)
    const fwdIn = this.sprinting ? 1 : c.forward;
    const mag = Math.hypot(fwdIn, c.strafe);
    const nf = mag > 1 ? fwdIn / mag : fwdIn;
    const ns = mag > 1 ? c.strafe / mag : c.strafe;
    const sp = this.sprinting ? W.sprint : c.fast ? W.run : W.speed;
    // 지역 (x: R, z: B). 앞 = (−sin yaw, −cos yaw), 오른쪽 = (cos yaw, −sin yaw)
    const lx = (-sy * nf + cy * ns) * sp;
    const lz = (-cy * nf - sy * ns) * sp;
    const tx = f.r.x * lx + f.b.x * lz;
    const ty = f.r.y * lx + f.b.y * lz;
    const tz = f.r.z * lx + f.b.z * lz;
    // 공중에선 조작이 덜 먹는다
    const k = this.hop > 0.01 ? 2 : 9;
    v.x = damp(v.x, tx, k, dt);
    v.y = damp(v.y, ty, k, dt);
    v.z = damp(v.z, tz, k, dt);
    // 지면에 붙은 속도만 남긴다(법선 성분 제거)
    const vn = v.x * f.n.x + v.y * f.n.y + v.z * f.n.z;
    v.x -= f.n.x * vn;
    v.y -= f.n.y * vn;
    v.z -= f.n.z * vn;
    // 점프 / 공중에서 Space 유지 = 떠오르기
    const grounded = this.hop <= 0.001;
    if (grounded && c.jump) {
      this.hopV = W.jumpV;
      this.events.push('jump');
    }
    let acc = -W.gravity;
    if (!grounded && c.up > 0 && this.hopV > -1) acc += W.thrust;
    this.hopV += acc * dt;
    this.hop += this.hopV * dt;
    if (this.hop <= 0) {
      if (!grounded && this.hopV < -1.5) this.events.push('touchdown');
      this.hop = 0;
      this.hopV = 0;
    }
    // 표면을 따라 이동 후 높이를 다시 맞춘다(구면 위 걷기)
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    const dx = p.x - m.x;
    const dy = p.y - m.y;
    const dz = p.z - m.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const r = groundRadius(this.ground) + W.stand + this.hop;
    p.x = m.x + (dx / d) * r;
    p.y = m.y + (dy / d) * r;
    p.z = m.z + (dz / d) * r;
    const hs = Math.hypot(lx, lz);
    if (hs > 0.3) this.walkYaw = Math.atan2(-lx, -lz);
    const moved = Math.hypot(v.x, v.y, v.z);
    if (grounded) {
      const prev = Math.floor(this.stride);
      this.stride += moved * dt * 0.75;
      if (Math.floor(this.stride) !== prev && moved > 0.5) this.events.push('step');
    }
    this.thrusting = mag > 0.01;
    this.speed = moved;
    this.altitude = altitudeOf(p);
    // 높이 올라가면 다시 우주 유영(바깥쪽 속도를 살려서)
    if (this.hop > W.liftoffH) {
      this.walking = false;
      this.sprinting = false;
      v.x += f.n.x * this.hopV;
      v.y += f.n.y * this.hopV;
      v.z += f.n.z * this.hopV;
      this.hop = this.hopV = 0;
      this.events.push('liftoff');
    }
  }

  /** 천체 표면까지 거리(u) */
  gap(g: Ground): number {
    const m = this.groundCenter(g);
    return Math.hypot(this.pos.x - m.x, this.pos.y - m.y, this.pos.z - m.z) - groundRadius(g);
  }

  /** 가장 가까운 걸을 수 있는 천체 */
  nearestGround(): Ground {
    let best: Ground = 'moon';
    let bestGap = Infinity;
    for (const g of GROUNDS) {
      const d = this.gap(g);
      if (d < bestGap) {
        best = g;
        bestGap = d;
      }
    }
    return best;
  }

  update(dt: number, c: SpaceControls): void {
    const p = this.pos;
    const v = this.vel;
    if (this.walking) {
      this.events.length = 0;
      this.autopilot = null;
      this.walk(dt, c);
      return;
    }
    // 카메라 → 플레이어 시선 방향(ocean의 CameraRig와 같은 규약: pitch>0이면 위에서 내려다봄)
    const sy = Math.sin(c.camYaw);
    const cy = Math.cos(c.camYaw);
    const sp = Math.sin(c.camPitch);
    const cp = Math.cos(c.camPitch);
    const fx = -sy * cp;
    const fy = -sp;
    const fz = -cy * cp;
    // 오른쪽 = 수평(시선 × 위)
    const rx = cy;
    const rz = -sy;
    const mag = Math.hypot(c.forward, c.strafe);
    const nf = mag > 1 ? c.forward / mag : c.forward;
    const ns = mag > 1 ? c.strafe / mag : c.strafe;
    this.events.length = 0;
    if (this.autoStarted) {
      this.autoStarted = false;
      this.events.push('autoOn');
    }
    // ── 자동 돌진: Q·S로 취소, 목표 위 지점 근처에서 내려앉기 단계로 ──
    const ap = this.autopilot;
    let auto: Vec3 | null = null;
    let autoK = 4;
    if (ap) {
      if (c.cruiseToggle || c.forward < -0.5) {
        this.autopilot = null;
        this.cruising = false;
        this.braking = true;
        this.events.push('autoCancel');
      } else if (ap.phase === 'cruise') {
        const a = this.autoAim(ap.target, AUTO.lift, this.aim);
        const dx = a.x - p.x;
        const dy = a.y - p.y;
        const dz = a.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        if (d < AUTO.slowDist) {
          ap.phase = 'land';
          this.cruising = false;
          this.events.push('autoArrive');
        } else {
          this.cruising = true;
          const dir = { x: dx / d, y: dy / d, z: dz / d };
          this.avoid(dir, ap.target);
          auto = { x: dir.x * SPACE.speed.cruise, y: dir.y * SPACE.speed.cruise, z: dir.z * SPACE.speed.cruise };
        }
      }
      if (this.autopilot && this.autopilot.phase === 'land') {
        // 표면 중심점으로 천천히(가까울수록 느리게): 닿으면 아래 착지 판정이 걷기로 바꾼다
        const a = this.autoAim(this.autopilot.target, 0, this.aim);
        const dx = a.x - p.x;
        const dy = a.y - p.y;
        const dz = a.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const sp = Math.max(6, Math.min(AUTO.landSpeed, d * 1.4));
        auto = { x: (dx / d) * sp, y: (dy / d) * sp, z: (dz / d) * sp };
        autoK = 2.5;
      }
    }
    // ── 돌진 토글(Q) / 뒤로(S) 누르면 해제 / 달·화성 가까이서 자동 해제(자동 돌진 중엔 위에서 처리) ──
    const near = this.nearestGround();
    const nearGap = this.gap(near);
    const stopEv: SpaceEvent = near === 'mars' ? 'cruiseMars' : near === 'wakppu' ? 'cruiseWakppu' : near === 'rhythm' ? 'cruiseRhythm' : 'cruiseMoon';
    if (c.cruiseToggle && !ap) {
      if (this.cruising) {
        this.cruising = false;
        this.events.push('cruiseOff');
      } else if (nearGap < SPACE.cruiseMoonStop) {
        this.events.push(stopEv);
      } else {
        this.cruising = true;
        this.events.push('cruiseOn');
      }
    }
    if (this.cruising && !this.autopilot && c.forward < -0.5) {
      this.cruising = false;
      this.events.push('cruiseOff');
    }
    if (this.cruising && !this.autopilot && nearGap < SPACE.cruiseMoonStop) {
      this.cruising = false;
      this.events.push(stopEv);
    }
    const base = c.fast ? SPACE.speed.fast : SPACE.speed.base;
    // 돌진: 앞으로 cruise 속도 고정, 좌우·위아래는 기본 속도로 살짝 조정
    const fwdSpeed = this.cruising ? SPACE.speed.cruise : nf * base;
    const side = this.cruising ? SPACE.speed.base : base;
    const tx = auto ? auto.x : fx * fwdSpeed + rx * ns * side;
    const ty = auto ? auto.y : fy * fwdSpeed + c.up * side * 0.8;
    const tz = auto ? auto.z : fz * fwdSpeed + rz * ns * side;
    this.thrusting = this.cruising || !!auto || mag > 0.01 || c.up !== 0;
    // 돌진은 0.5초 안에 최고 속도, 끝나면 빠르게 감속(해제 직후 멀리 미끄러지지 않게)
    if (this.events.includes('cruiseOff') || this.events.includes(stopEv)) this.braking = true;
    if (this.cruising || this.thrusting || this.speed < 2) this.braking = false;
    // 자동 돌진을 S로 취소해도(S 입력이 이동으로 잡혀도) 빠르게 감속
    if (this.events.includes('autoCancel')) this.braking = true;
    const k = auto ? autoK : this.cruising || this.braking ? 4 : this.thrusting ? SPACE.k : SPACE.stopK;
    v.x = damp(v.x, tx, k, dt);
    v.y = damp(v.y, ty, k, dt);
    v.z = damp(v.z, tz, k, dt);
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    this.collide(p, v, 0, 0, 0, SPACE.earthR);
    this.collide(p, v, this.moon.x, this.moon.y, this.moon.z, SPACE.moonR);
    this.collide(p, v, this.mars.x, this.mars.y, this.mars.z, SPACE.marsR);
    this.collide(p, v, this.wakppu.x, this.wakppu.y, this.wakppu.z, SPACE.wakppuR);
    this.collide(p, v, this.rhythm.x, this.rhythm.y, this.rhythm.z, SPACE.rhythmR);
    this.speed = Math.hypot(v.x, v.y, v.z);
    this.altitude = altitudeOf(p);
    // 달·화성 표면에 내려앉으면 걷기
    const landGap = this.gap(near);
    if (!this.cruising && landGap < SPACE.walk.landGap) {
      this.walking = true;
      this.landedByAuto = !!this.autopilot;
      this.autopilot = null;
      this.ground = near;
      this.cruising = false;
      this.braking = false;
      this.hop = Math.max(0, landGap - SPACE.walk.stand);
      this.hopV = 0;
      v.x = v.y = v.z = 0;
      this.speed = 0;
      this.events.push('land');
    }
  }

  /** 구(중심 c, 반지름 r) 안으로 들어가면 표면 밖으로 밀고 안쪽 속도 성분을 없앤다. 대기권 진입(복귀) 판정은 reenterAlt 기준으로 호출자가 먼저 한다 */
  private collide(p: Vec3, v: Vec3, cx: number, cy: number, cz: number, r: number): void {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dz = p.z - cz;
    const d = Math.hypot(dx, dy, dz);
    const min = r + CLEARANCE;
    if (d >= min || d < 1e-6) return;
    const nx = dx / d;
    const ny = dy / d;
    const nz = dz / d;
    p.x = cx + nx * min;
    p.y = cy + ny * min;
    p.z = cz + nz * min;
    const into = -(v.x * nx + v.y * ny + v.z * nz);
    if (into > 0) {
      v.x += nx * into;
      v.y += ny * into;
      v.z += nz * into;
    }
  }
}
