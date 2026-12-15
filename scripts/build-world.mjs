#!/usr/bin/env node
/**
 * 유영 지도 데이터 파이프라인 (docs/04-WORLD-DATA.md 3절)
 *
 * Natural Earth(퍼블릭 도메인) GeoJSON → public/world/ 의 래스터 타일 + JSON
 *   1. 다운로드와 캐시(scripts/.cache)
 *   2. 국가 래스터화
 *   3. 육지 마스크
 *   4. 부호 거리장(SDF, Felzenszwalb EDT, 경도 wrap)
 *   5. 수심(계단 → 대륙붕 보간 → 마스크 가우시안 블러)
 *   6. EEZ 근사(다중 시드 BFS, 75px)
 *   7. 타일/저해상도/표시용 지도 PNG
 *   8. 메타데이터 JSON
 *   9. 자체 검증(실패 시 exit 1)
 *
 * 실행: npm run world   (node --max-old-space-size=6144)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE = path.join(__dirname, '.cache');
const OUT = path.join(ROOT, 'public', 'world');
const TILES_OUT = path.join(OUT, 'tiles');

const W = 8192;
const H = 4096;
const TILE = 256;
const COLS = W / TILE; // 32
const ROWS = H / TILE; // 16
const LW = 2048;
const LH = 1024;
const PAD = 256; // EDT 경도 wrap 패딩
const EEZ_PX = 75;
const RAW_BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const LIST_URL = 'https://api.github.com/repos/nvkelso/natural-earth-vector/contents/geojson';

const BATHY = [
  ['ne_10m_bathymetry_L_0', 0],
  ['ne_10m_bathymetry_K_200', 200],
  ['ne_10m_bathymetry_J_1000', 1000],
  ['ne_10m_bathymetry_I_2000', 2000],
  ['ne_10m_bathymetry_H_3000', 3000],
  ['ne_10m_bathymetry_G_4000', 4000],
  ['ne_10m_bathymetry_F_5000', 5000],
  ['ne_10m_bathymetry_E_6000', 6000],
  ['ne_10m_bathymetry_D_7000', 7000],
  ['ne_10m_bathymetry_C_8000', 8000],
  ['ne_10m_bathymetry_B_9000', 9000],
  ['ne_10m_bathymetry_A_10000', 10000],
];
const FILES = [
  'ne_10m_land',
  'ne_10m_minor_islands',
  'ne_10m_admin_0_countries',
  'ne_10m_geography_marine_polys',
  ...BATHY.map((b) => b[0]),
];

const SPAWNS = [
  { id: 'busan', name: '부산 해운대', lat: 35.156, lon: 129.165 },
  { id: 'jeju', name: '제주 협재', lat: 33.396, lon: 126.23 },
  { id: 'gangneung', name: '강릉 경포', lat: 37.808, lon: 128.915 },
  { id: 'okinawa', name: '오키나와', lat: 26.34, lon: 127.74 },
  { id: 'waikiki', name: '하와이 와이키키', lat: 21.27, lon: -157.83 },
  { id: 'bondi', name: '시드니 본다이', lat: -33.892, lon: 151.28 },
  { id: 'nice', name: '프랑스 니스', lat: 43.69, lon: 7.26 },
  { id: 'copacabana', name: '리우 코파카바나', lat: -22.975, lon: -43.18 },
  { id: 'capetown', name: '케이프타운', lat: -33.91, lon: 18.4 },
  { id: 'maldives', name: '몰디브', lat: 4.175, lon: 73.51 },
];

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...a);

// ───────────────────────────── 1. 다운로드 ─────────────────────────────
function similarity(a, b) {
  a = a.toLowerCase();
  b = b.toLowerCase();
  if (a === b) return 1;
  // 공통 접두 길이 + bigram 겹침
  const grams = (s) => {
    const g = new Map();
    for (let i = 0; i < s.length - 1; i++) g.set(s.slice(i, i + 2), (g.get(s.slice(i, i + 2)) ?? 0) + 1);
    return g;
  };
  const ga = grams(a);
  const gb = grams(b);
  let inter = 0;
  for (const [k, v] of ga) inter += Math.min(v, gb.get(k) ?? 0);
  return (2 * inter) / (a.length + b.length - 2);
}

async function resolveNames() {
  const map = new Map(FILES.map((f) => [f, `${f}.geojson`]));
  try {
    const res = await fetch(LIST_URL, { headers: { 'User-Agent': 'yuyeong-build-world' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = await res.json();
    const names = list.map((e) => e.name).filter((n) => n.endsWith('.geojson'));
    for (const f of FILES) {
      const want = `${f}.geojson`;
      if (names.includes(want)) continue;
      let best = want;
      let score = -1;
      for (const n of names) {
        const s = similarity(want, n);
        if (s > score) {
          score = s;
          best = n;
        }
      }
      log(`파일명 매칭: ${want} → ${best} (유사도 ${score.toFixed(2)})`);
      map.set(f, best);
    }
  } catch (e) {
    log(`파일 목록 확인 실패(${e.message}), 기본 파일명 사용`);
  }
  return map;
}

async function download() {
  fs.mkdirSync(CACHE, { recursive: true });
  const needed = FILES.filter((f) => !fs.existsSync(path.join(CACHE, `${f}.geojson`)));
  if (needed.length === 0) {
    log('캐시된 원본 사용');
    return;
  }
  const names = await resolveNames();
  for (const f of needed) {
    const url = RAW_BASE + names.get(f);
    log(`다운로드 ${url}`);
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        JSON.parse(buf.toString('utf8')); // 유효성
        fs.writeFileSync(path.join(CACHE, `${f}.geojson`), buf);
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      }
    }
    if (lastErr) {
      console.error(`다운로드 실패: ${f} (${lastErr.message})`);
      console.error(
        `대안: https://naciscdn.org/naturalearth/10m/physical/${f}.zip 을 받아 GeoJSON으로 변환한 뒤 scripts/.cache/${f}.geojson 에 두세요.`,
      );
      process.exit(1);
    }
  }
}

const readGeo = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, `${f}.geojson`), 'utf8'));

// ───────────────────────────── 래스터라이저 ─────────────────────────────
// Natural Earth는 ±180°에서 이미 잘려 있으므로 평면 경위도(plate carrée)로 스캔라인 채우기.
// 안티앨리어싱 없음, even-odd 규칙, 픽셀 중심 샘플링.
function polygonsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(polygonsOf);
  return [];
}

/** rings(경위도) → 각 행의 채움 구간을 cb(y, x0, x1Exclusive)로 전달. x는 wrap 전 값. */
function scanPolygon(rings, width, height, cb) {
  const sx = width / 360;
  const sy = height / 180;
  let n = 0;
  for (const r of rings) n += r.length;
  const ex0 = new Float64Array(n);
  const ey0 = new Float64Array(n);
  const ex1 = new Float64Array(n);
  const ey1 = new Float64Array(n);
  let m = 0;
  let minRow = Infinity;
  let maxRow = -Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const a = r[i];
      const b = r[(i + 1) % r.length];
      const ax = (a[0] + 180) * sx;
      const ay = (90 - a[1]) * sy;
      const bx = (b[0] + 180) * sx;
      const by = (90 - b[1]) * sy;
      if (ay === by) continue;
      if (ay < by) {
        ex0[m] = ax;
        ey0[m] = ay;
        ex1[m] = bx;
        ey1[m] = by;
      } else {
        ex0[m] = bx;
        ey0[m] = by;
        ex1[m] = ax;
        ey1[m] = ay;
      }
      const r0 = Math.max(0, Math.ceil(ey0[m] - 0.5));
      const r1 = Math.min(height - 1, Math.ceil(ey1[m] - 0.5) - 1);
      if (r1 < r0) continue;
      if (r0 < minRow) minRow = r0;
      if (r1 > maxRow) maxRow = r1;
      m++;
    }
  }
  if (m === 0) return;
  // 시작 행 기준 버킷
  const order = new Int32Array(m);
  for (let i = 0; i < m; i++) order[i] = i;
  const startRow = (i) => Math.max(0, Math.ceil(ey0[i] - 0.5));
  order.sort((a, b) => startRow(a) - startRow(b));
  const active = [];
  let next = 0;
  const xs = [];
  for (let y = minRow; y <= maxRow; y++) {
    const yc = y + 0.5;
    while (next < m && startRow(order[next]) <= y) active.push(order[next++]);
    xs.length = 0;
    let w = 0;
    for (let k = 0; k < active.length; k++) {
      const e = active[k];
      if (ey1[e] <= yc) continue; // 만료
      active[w++] = e;
      if (ey0[e] <= yc) xs.push(ex0[e] + ((yc - ey0[e]) * (ex1[e] - ex0[e])) / (ey1[e] - ey0[e]));
    }
    active.length = w;
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.ceil(xs[k] - 0.5);
      const b = Math.ceil(xs[k + 1] - 0.5);
      if (b > a) cb(y, a, b);
    }
  }
}

function fillGeometry(geom, width, height, target, value) {
  for (const poly of polygonsOf(geom)) {
    scanPolygon(poly, width, height, (y, a, b) => {
      const row = y * width;
      for (let x = a; x < b; x++) target[row + (((x % width) + width) % width)] = value;
    });
  }
}

// ───────────────────────────── EDT (Felzenszwalb & Huttenlocher) ─────────────────────────────
const INF = 1e20;
function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** feature(mask==want) 픽셀까지의 유클리드 거리(px). 경도 wrap(패딩). */
function distanceTo(mask, want) {
  const WP = W + 2 * PAD;
  const grid = new Float32Array(WP * H);
  for (let y = 0; y < H; y++) {
    for (let xp = 0; xp < WP; xp++) {
      const x = (((xp - PAD) % W) + W) % W;
      grid[y * WP + xp] = mask[y * W + x] === want ? 0 : INF;
    }
  }
  const maxN = Math.max(WP, H);
  const f = new Float64Array(maxN);
  const d = new Float64Array(maxN);
  const v = new Int32Array(maxN);
  const z = new Float64Array(maxN + 1);
  // 세로
  for (let x = 0; x < WP; x++) {
    for (let y = 0; y < H; y++) f[y] = grid[y * WP + x];
    edt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) grid[y * WP + x] = d[y];
  }
  // 가로
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * WP;
    for (let x = 0; x < WP; x++) f[x] = grid[row + x];
    edt1d(f, WP, d, v, z);
    for (let x = 0; x < W; x++) out[y * W + x] = Math.sqrt(d[x + PAD]);
  }
  return out;
}

// ───────────────────────────── 블러 ─────────────────────────────
function maskedGaussianBlur(values, mask, radius) {
  const sigma = radius / 2;
  const kernel = [];
  for (let i = -radius; i <= radius; i++) kernel.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const tmpV = new Float32Array(W * H);
  const tmpW = new Float32Array(W * H);
  // 가로(wrap)
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let sv = 0;
      let sw = 0;
      for (let k = -radius; k <= radius; k++) {
        const xx = (((x + k) % W) + W) % W;
        const m = mask[row + xx];
        if (!m) continue;
        const kw = kernel[k + radius];
        sv += values[row + xx] * kw;
        sw += kw;
      }
      tmpV[row + x] = sv;
      tmpW[row + x] = sw;
    }
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      let sv = 0;
      let sw = 0;
      for (let k = -radius; k <= radius; k++) {
        const yy = Math.min(H - 1, Math.max(0, y + k));
        const j = yy * W + x;
        const kw = kernel[k + radius];
        sv += tmpV[j] * kw;
        sw += tmpW[j] * kw;
      }
      out[i] = sw > 0 ? sv / sw : values[i];
    }
  }
  return out;
}

// ───────────────────────────── PNG ─────────────────────────────
function writePng(file, width, height, rgb) {
  const png = new PNG({ width, height, colorType: 2, inputColorType: 2, inputHasAlpha: false, bitDepth: 8 });
  png.data = Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength);
  const buf = PNG.sync.write(png, { colorType: 2, inputColorType: 2, inputHasAlpha: false, deflateLevel: 9 });
  fs.writeFileSync(file, buf);
  return buf.length;
}

// ───────────────────────────── 단순화 (Visvalingam) ─────────────────────────────
function triArea(a, b, c) {
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
}
function visvalingam(ring, keepRatio) {
  // ring: 닫힌 링(첫=끝). 반환도 닫힌 링.
  const pts = ring.slice(0, -1);
  const n = pts.length;
  const target = Math.max(3, Math.round(n * keepRatio));
  if (n <= target) return ring;
  const prev = new Int32Array(n);
  const next = new Int32Array(n);
  const area = new Float64Array(n);
  const alive = new Uint8Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    prev[i] = (i - 1 + n) % n;
    next[i] = (i + 1) % n;
  }
  // 이진 힙(area 기준) with lazy deletion
  const heap = [];
  const ver = new Int32Array(n);
  const push = (i) => {
    heap.push([area[i], i, ver[i]]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1;
        const r = l + 1;
        let s = c;
        if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
        if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
        if (s === c) break;
        [heap[s], heap[c]] = [heap[c], heap[s]];
        c = s;
      }
    }
    return top;
  };
  for (let i = 0; i < n; i++) {
    area[i] = triArea(pts[prev[i]], pts[i], pts[next[i]]);
    push(i);
  }
  let count = n;
  let maxArea = 0;
  while (count > target && heap.length) {
    const [a, i, vv] = pop();
    if (!alive[i] || vv !== ver[i]) continue;
    maxArea = Math.max(maxArea, a);
    alive[i] = 0;
    count--;
    const p = prev[i];
    const q = next[i];
    next[p] = q;
    prev[q] = p;
    for (const j of [p, q]) {
      area[j] = Math.max(maxArea, triArea(pts[prev[j]], pts[j], pts[next[j]]));
      ver[j]++;
      push(j);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (alive[i]) out.push(pts[i]);
  out.push(out[0]);
  return out;
}
const round3 = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

function planarArea(rings) {
  // 경위도 평면 면적(deg²) × cos(평균 위도)
  let total = 0;
  rings.forEach((r, idx) => {
    let s = 0;
    let latSum = 0;
    for (let i = 0; i < r.length - 1; i++) {
      s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
      latSum += r[i][1];
    }
    const a = (Math.abs(s) / 2) * Math.cos(((latSum / Math.max(1, r.length - 1)) * Math.PI) / 180);
    total += idx === 0 ? a : -a;
  });
  return Math.max(0, total);
}

// ───────────────────────────── 메인 ─────────────────────────────
async function main() {
  await download();
  fs.mkdirSync(TILES_OUT, { recursive: true });

  // 2. 국가 래스터화 (임시 id = feature index + 1, Uint16)
  log('국가 래스터화');
  const countriesGeo = readGeo('ne_10m_admin_0_countries');
  const feats = countriesGeo.features;
  const countryTmp = new Uint16Array(W * H);
  feats.forEach((f, i) => fillGeometry(f.geometry, W, H, countryTmp, i + 1));

  // 3. 육지 마스크
  log('육지 마스크');
  const land = new Uint8Array(W * H);
  fillGeometry({ type: 'GeometryCollection', geometries: readGeo('ne_10m_land').features.map((f) => f.geometry) }, W, H, land, 1);
  fillGeometry(
    { type: 'GeometryCollection', geometries: readGeo('ne_10m_minor_islands').features.map((f) => f.geometry) },
    W,
    H,
    land,
    1,
  );
  for (let i = 0; i < W * H; i++) if (countryTmp[i]) land[i] = 1;

  // 국가 인덱스: 해안선이 있는 국가만
  log('해안 국가 선정');
  const coastalPixels = new Uint32Array(feats.length + 1);
  const pixelCount = new Uint32Array(feats.length + 1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const c = countryTmp[i];
      if (!c) continue;
      pixelCount[c]++;
      let coastal = false;
      for (let dy = -1; dy <= 1 && !coastal; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = (x + dx + W) % W;
          if (!land[yy * W + xx]) {
            coastal = true;
            break;
          }
        }
      }
      if (coastal) coastalPixels[c]++;
    }
  }
  let coastalIds = [];
  for (let c = 1; c <= feats.length; c++) if (coastalPixels[c] > 0) coastalIds.push(c);
  if (coastalIds.length > 254) {
    coastalIds.sort((a, b) => pixelCount[b] - pixelCount[a]);
    coastalIds = coastalIds.slice(0, 254);
    coastalIds.sort((a, b) => a - b);
  }
  const tmpToIndex = new Uint8Array(feats.length + 1);
  const countries = [];
  const valid2 = (s) => typeof s === 'string' && /^[A-Z]{2}$/.test(s);
  coastalIds.forEach((c, k) => {
    const p = feats[c - 1].properties;
    tmpToIndex[c] = k + 1;
    const a2 = valid2(p.ISO_A2) ? p.ISO_A2 : valid2(p.ISO_A2_EH) ? p.ISO_A2_EH : valid2(p.WB_A2) ? p.WB_A2 : '';
    const en = p.NAME_EN || p.NAME || p.ADMIN || p.ADM0_A3;
    countries.push({ i: k + 1, a3: p.ADM0_A3, a2, ko: (p.NAME_KO && String(p.NAME_KO).trim()) || en, en });
  });
  const countryLand = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (countryTmp[i]) countryLand[i] = tmpToIndex[countryTmp[i]];
  log(`해안 국가 ${countries.length}개`);

  // 4. SDF
  log('거리장(바다→육지)');
  const distToLand = distanceTo(land, 1);
  log('거리장(육지→바다)');
  const distToSea = distanceTo(land, 0);
  const sdf = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) sdf[i] = land[i] ? -(distToSea[i] - 0.5) : distToLand[i] - 0.5;

  // 5. 수심
  log('수심 래스터화');
  const step = new Uint16Array(W * H);
  // 각 층은 "해당 깊이보다 깊은 영역" → 구간 중앙값으로 채운다(L_0은 0: 대륙붕 보간 대상)
  BATHY.forEach(([file, depth], k) => {
    const g = readGeo(file);
    const nextDepth = k + 1 < BATHY.length ? BATHY[k + 1][1] : 11000;
    const value = depth === 0 ? 0 : Math.round((depth + nextDepth) / 2);
    fillGeometry({ type: 'GeometryCollection', geometries: g.features.map((f) => f.geometry) }, W, H, step, value);
  });
  log('수심 보간 + 블러');
  const sea = new Uint8Array(W * H);
  const depthRaw = new Float32Array(W * H);
  const shelf = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (land[i]) continue;
    sea[i] = 1;
    shelf[i] = Math.min(200, 8 + Math.max(0, sdf[i]) * 18);
    depthRaw[i] = step[i] === 0 ? shelf[i] : Math.max(step[i], shelf[i]);
  }
  const blurred = maskedGaussianBlur(depthRaw, sea, 4);
  const depth = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!sea[i]) continue;
    // 블러 후 대륙붕 보간값 이상, 그리고 좁은 해구가 블러로 사라지지 않게 계단값의 90%는 보장
    depth[i] = Math.min(11000, Math.max(blurred[i], shelf[i], step[i] * 0.9));
  }

  // 6. EEZ 근사 BFS
  log('EEZ BFS');
  const owner = new Uint8Array(W * H);
  const queue = new Int32Array(W * H);
  let qh = 0;
  let qt = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!countryLand[i]) continue;
      let coastal = false;
      for (let dy = -1; dy <= 1 && !coastal; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (sea[yy * W + ((x + dx + W) % W)]) {
            coastal = true;
            break;
          }
        }
      }
      if (coastal) {
        owner[i] = countryLand[i];
        queue[qt++] = i;
      }
    }
  }
  while (qh < qt) {
    const i = queue[qh++];
    const y = (i / W) | 0;
    const x = i - y * W;
    const o = owner[i];
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const j = yy * W + ((x + dx + W) % W);
        if (!sea[j] || owner[j] || sdf[j] > EEZ_PX) continue;
        owner[j] = o;
        queue[qt++] = j;
      }
    }
  }
  const countryAll = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) countryAll[i] = land[i] ? countryLand[i] : owner[i];

  // 인코딩
  const encR = (i) => Math.max(0, Math.min(255, Math.round(128 + sdf[i] * 2)));
  const encG = (i) => (sea[i] ? Math.round(255 * Math.sqrt(depth[i] / 11000)) : 0);

  // 7. 타일
  log('타일 저장');
  for (const f of fs.readdirSync(TILES_OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(TILES_OUT, f));
  let tilesBytes = 0;
  const trgb = new Uint8Array(TILE * TILE * 3);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const i = (row * TILE + y) * W + col * TILE + x;
          const o = (y * TILE + x) * 3;
          trgb[o] = encR(i);
          trgb[o + 1] = encG(i);
          trgb[o + 2] = countryAll[i];
        }
      }
      tilesBytes += writePng(path.join(TILES_OUT, `t_${col}_${row}.png`), TILE, TILE, trgb);
    }
  }

  log('저해상도/표시용 지도');
  const lrgb = new Uint8Array(LW * LH * 3);
  const mrgb = new Uint8Array(LW * LH * 3);
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const SHALLOW = hex('#0E6E86');
  const DEEP = hex('#031B2E');
  const LAND = hex('#1E3A34');
  const BORDER = hex('#2C5249');
  const COAST = hex('#5FD4D6');
  for (let y = 0; y < LH; y++) {
    for (let x = 0; x < LW; x++) {
      const i = (y * 4 + 2) * W + (x * 4 + 2);
      const o = (y * LW + x) * 3;
      lrgb[o] = encR(i);
      lrgb[o + 1] = encG(i);
      lrgb[o + 2] = countryAll[i];
      let c;
      if (land[i]) {
        c = LAND;
        // 국경: 오른쪽/아래 이웃(저해상도 기준) 육지 국가가 다르면
        const ir = (y * 4 + 2) * W + (((x + 1) % LW) * 4 + 2);
        const id = Math.min(H - 1, y * 4 + 6) * W + (x * 4 + 2);
        if ((land[ir] && countryLand[ir] !== countryLand[i]) || (land[id] && countryLand[id] !== countryLand[i])) c = BORDER;
      } else {
        const t = Math.min(1, Math.sqrt(depth[i] / 6000));
        c = SHALLOW.map((s, k) => Math.round(s + (DEEP[k] - s) * t));
        if (sdf[i] < 8) c = c.map((v, k) => Math.round(v * 0.6 + COAST[k] * 0.4));
      }
      mrgb[o] = c[0];
      mrgb[o + 1] = c[1];
      mrgb[o + 2] = c[2];
    }
  }
  const lowBytes = writePng(path.join(OUT, 'world-lowres.png'), LW, LH, lrgb);
  const mapBytes = writePng(path.join(OUT, 'world-map.png'), LW, LH, mrgb);

  // 8. 메타데이터
  log('메타데이터 JSON');
  fs.writeFileSync(path.join(OUT, 'countries.json'), JSON.stringify(countries));

  const marineGeo = readGeo('ne_10m_geography_marine_polys');
  const marineOut = { type: 'FeatureCollection', features: [] };
  for (const f of marineGeo.features) {
    const polys = polygonsOf(f.geometry)
      .map((poly) =>
        poly
          .map((ring) => visvalingam(ring, 0.05).map(round3))
          .filter((ring) => ring.length >= 4),
      )
      .filter((poly) => poly.length > 0);
    if (polys.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const poly of polys)
      for (const [lx, ly] of poly[0]) {
        if (lx < minX) minX = lx;
        if (lx > maxX) maxX = lx;
        if (ly < minY) minY = ly;
        if (ly > maxY) maxY = ly;
      }
    const p = f.properties;
    const en = p.name_en || p.name || '';
    marineOut.features.push({
      type: 'Feature',
      properties: {
        ko: (p.name_ko && String(p.name_ko).trim()) || en,
        en,
        bbox: [minX, minY, maxX, maxY].map((v) => Math.round(v * 1000) / 1000),
        area: Math.round(polys.reduce((s, poly) => s + planarArea(poly), 0) * 1000) / 1000,
      },
      geometry: { type: 'MultiPolygon', coordinates: polys },
    });
  }
  const marineJson = JSON.stringify(marineOut);
  fs.writeFileSync(path.join(OUT, 'marine.json'), marineJson);

  const overridesFile = path.join(OUT, 'name-overrides.json');
  if (!fs.existsSync(overridesFile)) fs.writeFileSync(overridesFile, JSON.stringify({ marine: {}, country: {} }, null, 2) + '\n');

  // 스폰 보정
  const pxOf = (lat, lon) => {
    const x = Math.min(W - 1, Math.max(0, Math.floor(((lon + 180) / 360) * W)));
    const y = Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H)));
    return [x, y];
  };
  const spawns = SPAWNS.map((s) => {
    const [x, y] = pxOf(s.lat, s.lon);
    const i = y * W + x;
    if (encR(i) >= 136) return { ...s, corrected: false };
    let best = null;
    for (let r = 1; r <= 64 && !best; r++) {
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const yy = y + dy;
          if (yy < 0 || yy >= H) continue;
          const xx = (x + dx + W) % W;
          if (encR(yy * W + xx) < 140) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = [xx, yy];
          }
        }
      }
    }
    if (!best) throw new Error(`스폰 보정 실패: ${s.id}`);
    const lon = -180 + ((best[0] + 0.5) * 360) / W;
    const lat = 90 - ((best[1] + 0.5) * 180) / H;
    return { ...s, lat: Math.round(lat * 10000) / 10000, lon: Math.round(lon * 10000) / 10000, corrected: true };
  });
  fs.writeFileSync(path.join(OUT, 'spawns.json'), JSON.stringify(spawns, null, 2) + '\n');

  fs.writeFileSync(
    path.join(OUT, 'meta.json'),
    JSON.stringify(
      {
        version: 1,
        width: W,
        height: H,
        tileSize: TILE,
        cols: COLS,
        rows: ROWS,
        generatedAt: new Date().toISOString(),
        source: 'Natural Earth 5.x',
      },
      null,
      2,
    ) + '\n',
  );

  // 9. 자체 검증
  log('자체 검증');
  const at = (lat, lon) => {
    const [x, y] = pxOf(lat, lon);
    const i = y * W + x;
    const c = countryAll[i];
    return { land: !!land[i], sdf: sdf[i], depth: sea[i] ? depth[i] : 0, a3: c ? countries[c - 1].a3 : null, R: encR(i) };
  };
  const checks = [
    ['서울 37.56,126.97: 육지, KOR', () => { const s = at(37.56, 126.97); return s.land && s.a3 === 'KOR'; }],
    ['부산 앞바다 35.10,129.30: 바다, KOR, <300m', () => { const s = at(35.1, 129.3); return !s.land && s.a3 === 'KOR' && s.depth < 300; }],
    ['대한해협 남동 34.20,129.60: 바다, KOR|JPN', () => { const s = at(34.2, 129.6); return !s.land && (s.a3 === 'KOR' || s.a3 === 'JPN'); }],
    // 문서의 33.00,131.50은 오이타현 내륙이라 규슈 동쪽 바다(분고 수도)로 옮김 — docs/DECISIONS.md
    ['규슈 동쪽 바다 33.00,132.20: 바다, JPN', () => { const s = at(33.0, 132.2); return !s.land && s.a3 === 'JPN'; }],
    ['태평양 0,-150: 바다, >3000m, 공해|KIR', () => { const s = at(0, -150); return !s.land && s.depth > 3000 && (s.a3 === null || s.a3 === 'KIR'); }],
    ['마리아나 11.35,142.20: >7000m', () => at(11.35, 142.2).depth > 7000],
    ['파리 48.85,2.35: 육지, FRA', () => { const s = at(48.85, 2.35); return s.land && s.a3 === 'FRA'; }],
    ['날짜변경선 30,±179.95: 바다, SDF 차 < 4', () => { const a = at(30, 179.95); const b = at(30, -179.95); return !a.land && !b.land && Math.abs(a.R - b.R) < 4; }],
  ];
  let failed = 0;
  for (const [name, fn] of checks) {
    const ok = fn();
    if (!ok) failed++;
    console.log(`  ${ok ? '✓' : '✗'} ${name}`);
  }
  for (const [lat, lon] of [[37.56, 126.97], [35.1, 129.3], [34.2, 129.6], [33.0, 132.2], [0, -150], [11.35, 142.2], [48.85, 2.35], [30, 179.95], [30, -179.95]]) {
    const s = at(lat, lon);
    console.log(`    (${lat}, ${lon}) land=${s.land} sdf=${s.sdf.toFixed(1)} depth=${s.depth.toFixed(0)} country=${s.a3}`);
  }

  const totalBytes = (() => {
    let s = 0;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else s += fs.statSync(p).size;
      }
    };
    walk(OUT);
    return s;
  })();
  console.log('\n요약');
  console.log(`  국가 수: ${countries.length}`);
  console.log(`  타일 수: ${COLS * ROWS} (${(tilesBytes / 1e6).toFixed(2)}MB)`);
  console.log(`  world-lowres.png: ${(lowBytes / 1e6).toFixed(2)}MB, world-map.png: ${(mapBytes / 1e6).toFixed(2)}MB`);
  console.log(`  marine.json: ${(marineJson.length / 1e3).toFixed(0)}KB (${marineOut.features.length} 피처)`);
  console.log(`  스폰 보정: ${spawns.filter((s) => s.corrected).map((s) => s.id).join(', ') || '없음'}`);
  for (const s of spawns) {
    const o = SPAWNS.find((x) => x.id === s.id);
    const km = Math.hypot((s.lat - o.lat) * 111, (s.lon - o.lon) * 111 * Math.cos((o.lat * Math.PI) / 180));
    console.log(`    ${s.id}: ${s.lat}, ${s.lon} (${km.toFixed(1)}km 이동)`);
  }
  console.log(`  총 용량: ${(totalBytes / 1e6).toFixed(2)}MB (목표 < 15MB)`);
  if (totalBytes >= 15e6) {
    console.error('총 용량이 15MB를 넘었습니다');
    failed++;
  }
  if (failed > 0) {
    console.error(`\n자체 검증 실패 ${failed}건`);
    process.exit(1);
  }
  log('완료');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
