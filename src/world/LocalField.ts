/**
 * 플레이어 주변 3000u × 3000u의 해안 거리/수심 텍스처(04 문서 4.5).
 * 여러 프레임에 나눠 생성(프레임당 rowsPerStep행)하고, 끝나면 버퍼를 교체한다.
 */
import { DataUtils } from 'three';
import { type Geo, localToGeo } from './geo';

export interface FieldSampler {
  sampleField(lon: number, lat: number, out: { coastUnits: number; depthM: number }): void;
}

export class LocalField {
  readonly size: number;
  readonly extent: number;
  /** 현재 표시 중인 텍스처의 중심(로컬) */
  center = { x: 0, z: 0 };
  hasData = false;
  private front: Uint16Array;
  private back: Uint16Array;
  private build: { row: number; cx: number; cz: number; origin: Geo; version: number } | null = null;
  private builtVersion = -1;
  private sinceVersionCheck = 0;
  private readonly geo: Geo = { lon: 0, lat: 0 };
  private readonly s = { coastUnits: 0, depthM: 0 };

  constructor(size = 256, extent = 3000) {
    this.size = size;
    this.extent = extent;
    this.front = new Uint16Array(size * size * 2);
    this.back = new Uint16Array(size * size * 2);
  }

  get data(): Uint16Array {
    return this.front;
  }

  /** 텍스처 최소 xz(로컬) */
  get originX(): number {
    return this.center.x - this.extent / 2;
  }
  get originZ(): number {
    return this.center.z - this.extent / 2;
  }

  /** rebase: 로컬 좌표가 -Δ 이동. 진행 중인 생성은 다시 시작 */
  shift(dx: number, dz: number): void {
    this.center.x -= dx;
    this.center.z -= dz;
    this.build = null;
    this.builtVersion = -1;
  }

  /** 재생성이 필요하면 시작 */
  maybeStart(px: number, pz: number, origin: Geo, worldVersion: number, dt: number): void {
    if (this.build) return;
    this.sinceVersionCheck += dt;
    const far = Math.hypot(px - this.center.x, pz - this.center.z) > this.extent * 0.2;
    const stale = worldVersion !== this.builtVersion && this.sinceVersionCheck > 1;
    if (!this.hasData || far || stale) {
      this.sinceVersionCheck = 0;
      this.build = { row: 0, cx: px, cz: pz, origin: { ...origin }, version: worldVersion };
    }
  }

  /** 생성 단계 진행. 완료되면 true(호출자가 텍스처 갱신) */
  step(world: FieldSampler, rowsPerStep: number): boolean {
    const b = this.build;
    if (!b) return false;
    const n = this.size;
    const cell = this.extent / n;
    const x0 = b.cx - this.extent / 2;
    const z0 = b.cz - this.extent / 2;
    const end = Math.min(n, b.row + rowsPerStep);
    for (let j = b.row; j < end; j++) {
      const z = z0 + (j + 0.5) * cell;
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + 0.5) * cell;
        localToGeo(x, z, b.origin, this.geo);
        world.sampleField(this.geo.lon, this.geo.lat, this.s);
        const o = (j * n + i) * 2;
        this.back[o] = DataUtils.toHalfFloat(Math.max(-3000, Math.min(3000, this.s.coastUnits)));
        this.back[o + 1] = DataUtils.toHalfFloat(this.s.depthM / 11000);
      }
    }
    b.row = end;
    if (end < n) return false;
    const t = this.front;
    this.front = this.back;
    this.back = t;
    this.center.x = b.cx;
    this.center.z = b.cz;
    this.builtVersion = b.version;
    this.hasData = true;
    this.build = null;
    return true;
  }

  /** 즉시 전체 생성(테스트/첫 로딩) */
  buildNow(world: FieldSampler, px: number, pz: number, origin: Geo, version: number): void {
    this.build = { row: 0, cx: px, cz: pz, origin: { ...origin }, version };
    this.step(world, this.size);
  }
}
