/**
 * 바다생물 무리 움직임(B-1, 순수 로직 + 테스트). 할당 없음.
 * 무리 하나(혼자 다니는 개체는 1마리 무리) = Group. 무리 안에서만 boids(분리·정렬·응집)를 하고,
 * 집(anchor) 근처를 배회하며, 위협(플레이어)이 가까우면 도망친다. 만나기 대상(호기심)은 천천히 다가온다.
 */

export interface Group {
  n: number;
  /** 위치·속도 [x, y, z] × n */
  pos: Float32Array;
  vel: Float32Array;
  /** 개체별 배회 위상 */
  phase: Float32Array;
  /** 집(스폰 위치) */
  ax: number;
  ay: number;
  az: number;
  /** 몸길이(u) */
  size: number;
  /** 순항 속도(u/s) */
  cruise: number;
  /** 수심 한계(y) */
  yMin: number;
  yMax: number;
  /** 집에서 벗어날 수 있는 거리(u) */
  leash: number;
  /** 위협 반응: 1 = 도망, 0 = 무시, −1 = 호기심(다가옴) */
  temper: number;
  /** 지금 도망 중인 정도(0..1, 렌더링 헤엄 세기용) */
  alarm: number;
}

export interface Threat {
  x: number;
  y: number;
  z: number;
  /** 위협이 물속에 있어 반응 대상인가 */
  active: boolean;
  /** 위협 속도(u/s): 빠르게 다가오면 더 멀리서 놀란다 */
  speed: number;
}

export function createGroup(n: number): Group {
  return {
    n,
    pos: new Float32Array(n * 3),
    vel: new Float32Array(n * 3),
    phase: new Float32Array(n),
    ax: 0,
    ay: 0,
    az: 0,
    size: 1,
    cruise: 1,
    yMin: -100,
    yMax: -0.5,
    leash: 10,
    temper: 1,
    alarm: 0,
  };
}

/** 놀라는 거리(u): 몸이 클수록, 위협이 빠를수록 멀리서 */
export function fleeRadius(size: number, threatSpeed: number): number {
  return 3 + Math.min(6, size * 1.5) + Math.min(5, threatSpeed * 0.5);
}

/** 개체 i를 집 주변 위상 기반 위치에 배치(결정적) */
export function scatterGroup(g: Group, seed: number): void {
  const spread = g.n > 1 ? Math.max(g.size * 2, Math.cbrt(g.n) * g.size * 1.6) : 0;
  for (let i = 0; i < g.n; i++) {
    const a = seed * 12.9898 + i * 78.233;
    const r1 = fract(Math.sin(a) * 43758.5453);
    const r2 = fract(Math.sin(a + 1.7) * 43758.5453);
    const r3 = fract(Math.sin(a + 3.1) * 43758.5453);
    g.pos[i * 3] = g.ax + (r1 - 0.5) * spread;
    g.pos[i * 3 + 1] = clamp(g.ay + (r2 - 0.5) * spread * 0.4, g.yMin, g.yMax);
    g.pos[i * 3 + 2] = g.az + (r3 - 0.5) * spread;
    const h = r1 * Math.PI * 2 + seed;
    g.vel[i * 3] = Math.sin(h) * g.cruise;
    g.vel[i * 3 + 1] = 0;
    g.vel[i * 3 + 2] = Math.cos(h) * g.cruise;
    g.phase[i] = r2 * 100;
  }
}

function fract(v: number): number {
  return v - Math.floor(v);
}
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 한 단계 적분. time은 배회 위상용 절대 시간(초).
 * 반환: 이 무리가 위협을 감지했는가
 */
export function stepGroup(g: Group, dt: number, time: number, threat: Threat): boolean {
  if (dt <= 0) return false;
  const n = g.n;
  const P = g.pos;
  const V = g.vel;
  const size = g.size;
  // 무리 중심·평균 속도
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (let i = 0; i < n; i++) {
    cx += P[i * 3];
    cy += P[i * 3 + 1];
    cz += P[i * 3 + 2];
    mx += V[i * 3];
    my += V[i * 3 + 1];
    mz += V[i * 3 + 2];
  }
  cx /= n;
  cy /= n;
  cz /= n;
  mx /= n;
  my /= n;
  mz /= n;
  const fr = fleeRadius(size, threat.speed);
  const sepR = size * 1.3;
  let alarmed = false;
  const maxSpeed = g.cruise * (g.temper > 0 ? 3.2 : 1.6);
  for (let i = 0; i < n; i++) {
    const ix = i * 3;
    const px = P[ix];
    const py = P[ix + 1];
    const pz = P[ix + 2];
    let ax = 0;
    let ay = 0;
    let az = 0;
    if (n > 1) {
      // 응집 + 정렬
      ax += (cx - px) * 0.6 + (mx - V[ix]) * 1.2;
      ay += (cy - py) * 0.6 + (my - V[ix + 1]) * 1.2;
      az += (cz - pz) * 0.6 + (mz - V[ix + 2]) * 1.2;
      // 분리
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = px - P[j * 3];
        const dy = py - P[j * 3 + 1];
        const dz = pz - P[j * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < sepR * sepR && d2 > 1e-8) {
          const k = (sepR * sepR - d2) / (sepR * sepR) / Math.sqrt(d2);
          ax += dx * k * 6 * size;
          ay += dy * k * 6 * size;
          az += dz * k * 6 * size;
        }
      }
    }
    // 배회: 개체별 천천히 도는 목표 방향
    const ph = g.phase[i] + time * 0.13;
    ax += Math.sin(ph) * g.cruise * 0.5;
    az += Math.cos(ph * 0.83) * g.cruise * 0.5;
    ay += Math.sin(ph * 0.61) * g.cruise * 0.15;
    // 집으로 끌림(줄 길이 밖에서 강하게)
    const hx = g.ax - px;
    const hy = g.ay - py;
    const hz = g.az - pz;
    const hd = Math.hypot(hx, hy, hz);
    if (hd > g.leash * 0.5) {
      const k = ((hd - g.leash * 0.5) / g.leash) * 2 * g.cruise / Math.max(hd, 1e-6);
      ax += hx * k;
      ay += hy * k;
      az += hz * k;
    }
    // 위협
    if (threat.active && g.temper !== 0) {
      const tx = px - threat.x;
      const ty = py - threat.y;
      const tz = pz - threat.z;
      const td = Math.hypot(tx, ty, tz);
      if (g.temper > 0 && td < fr) {
        alarmed = true;
        const k = ((fr - td) / fr) * g.cruise * 9 / Math.max(td, 0.2);
        ax += tx * k;
        ay += ty * k * 0.5;
        az += tz * k;
      } else if (g.temper < 0 && td < fr * 3 && td > 3 + size) {
        // 호기심: 천천히 다가오되 몸 크기 + 3u 안으로는 안 들어온다
        const k = (g.cruise * 0.6) / Math.max(td, 1e-6);
        ax -= tx * k;
        ay -= ty * k;
        az -= tz * k;
      } else if (g.temper < 0 && td <= 3 + size) {
        const k = (g.cruise * 2) / Math.max(td, 0.2);
        ax += tx * k;
        ay += ty * k;
        az += tz * k;
      }
    }
    // 수직 경계(수면·해저) 반발
    if (py > g.yMax - size) ay -= (py - (g.yMax - size)) * 4 + g.cruise;
    if (py < g.yMin + size) ay += (g.yMin + size - py) * 4 + g.cruise;
    let vx = V[ix] + ax * dt;
    let vy = V[ix + 1] + ay * dt;
    let vz = V[ix + 2] + az * dt;
    // 물고기는 수직보다 수평으로 헤엄친다
    vy *= Math.exp(-dt * 1.5);
    const sp = Math.hypot(vx, vy, vz);
    const minSp = g.cruise * 0.35;
    if (sp > maxSpeed) {
      const k = maxSpeed / sp;
      vx *= k;
      vy *= k;
      vz *= k;
    } else if (sp < minSp && sp > 1e-6) {
      const k = minSp / sp;
      vx *= k;
      vy *= k;
      vz *= k;
    }
    V[ix] = vx;
    V[ix + 1] = vy;
    V[ix + 2] = vz;
    P[ix] = px + vx * dt;
    P[ix + 1] = clamp(py + vy * dt, g.yMin, g.yMax);
    P[ix + 2] = pz + vz * dt;
  }
  // 경보는 빠르게 오르고 천천히 가라앉는다
  g.alarm = alarmed ? Math.min(1, g.alarm + dt * 4) : Math.max(0, g.alarm - dt * 0.5);
  return alarmed;
}

/** 원점 이동(rebase): 모든 좌표를 (−dx, −dz)만큼 */
export function shiftGroup(g: Group, dx: number, dz: number): void {
  g.ax -= dx;
  g.az -= dz;
  for (let i = 0; i < g.n; i++) {
    g.pos[i * 3] -= dx;
    g.pos[i * 3 + 2] -= dz;
  }
}

/** 실제 수심(m) → 로컬 y. 월드 해저는 압축돼 있으므로 그 지점 해저 깊이에 대한 비율로 맵핑 */
export function depthToY(depthM: number, seafloorM: number, seabedY: number, size: number): number {
  const ratio = seafloorM > 0 ? Math.min(0.95, Math.max(0.02, depthM / seafloorM)) : 0.5;
  const y = seabedY * ratio;
  return Math.min(-0.6 - size * 0.3, Math.max(seabedY + 0.5 + size * 0.3, y));
}
