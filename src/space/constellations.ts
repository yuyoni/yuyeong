/**
 * 별자리 도감 데이터(순수). 주요 별의 실제 적경(시)·적위(도), J2000 근사값.
 * 하늘 좌표 → 우주 좌표: 천구 북극 = +Y(지구 자전축), 적경은 경도와 같은 식(spaceMath.geoToDir)으로 놓는다.
 * 그래서 지구 안쪽에서 보는 하늘과 좌우가 뒤집히지 않는다.
 *
 * 각 별자리의 "별자리 조각"은 그 별자리 방향으로 지구 중심에서 dist(u)만큼 떨어진 곳에 떠 있다.
 * 별자리 쪽으로 날아가면 만나고, 닿으면 도감에 등록된다.
 */
import { SPACE, geoToDir, type Vec3 } from './spaceMath';

export interface ConStar {
  name: string;
  /** 적경(시) */
  ra: number;
  /** 적위(도) */
  dec: number;
  /** 겉보기 등급(밝을수록 작다) */
  mag: number;
}

export interface Constellation {
  id: string;
  name: string;
  /** 계절·위치 힌트(미발견 카드에 표시) */
  hint: string;
  story: string;
  stars: ConStar[];
  /** stars 인덱스 쌍 */
  lines: [number, number][];
  /** 조각까지 지구 중심 거리(u). 지구 반지름 1000, 달 1800(반지름 260), 소행성대 2300~3000 */
  dist: number;
}

export const CONSTELLATIONS: Constellation[] = [
  {
    id: 'uma',
    name: '큰곰자리 (북두칠성)',
    hint: '북쪽 하늘 높이, 국자 모양',
    story: '국자 끝 두 별(두베·메라크)을 다섯 배 이으면 북극성에 닿아요.',
    stars: [
      { name: '두베', ra: 11.062, dec: 61.75, mag: 1.8 },
      { name: '메라크', ra: 11.031, dec: 56.38, mag: 2.4 },
      { name: '페크다', ra: 11.897, dec: 53.69, mag: 2.4 },
      { name: '메그레즈', ra: 12.257, dec: 57.03, mag: 3.3 },
      { name: '알리오스', ra: 12.9, dec: 55.96, mag: 1.8 },
      { name: '미자르', ra: 13.399, dec: 54.93, mag: 2.2 },
      { name: '알카이드', ra: 13.792, dec: 49.31, mag: 1.9 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
    dist: 1250,
  },
  {
    id: 'umi',
    name: '작은곰자리 (북극성)',
    hint: '하늘의 북극, 거의 움직이지 않는 별',
    story: '꼬리 끝의 북극성은 천구 북극에 있어서 밤새 제자리를 지켜요.',
    stars: [
      { name: '북극성', ra: 2.53, dec: 89.26, mag: 2.0 },
      { name: '일디룬', ra: 17.537, dec: 86.59, mag: 4.4 },
      { name: '엡실론', ra: 16.766, dec: 82.04, mag: 4.2 },
      { name: '제타', ra: 15.734, dec: 77.79, mag: 4.3 },
      { name: '코카브', ra: 14.845, dec: 74.16, mag: 2.1 },
      { name: '페르카드', ra: 15.346, dec: 71.83, mag: 3.0 },
      { name: '에타', ra: 16.292, dec: 75.76, mag: 5.0 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
    dist: 2300,
  },
  {
    id: 'cas',
    name: '카시오페이아자리',
    hint: '북쪽 하늘, W 모양',
    story: '북두칠성의 반대편에서 북극성을 찾을 때 쓰는 W자 별자리예요.',
    stars: [
      { name: '카프', ra: 0.153, dec: 59.15, mag: 2.3 },
      { name: '셰다르', ra: 0.675, dec: 56.54, mag: 2.2 },
      { name: '나비', ra: 0.945, dec: 60.72, mag: 2.2 },
      { name: '루크바', ra: 1.43, dec: 60.24, mag: 2.7 },
      { name: '세긴', ra: 1.907, dec: 63.67, mag: 3.4 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
    dist: 1400,
  },
  {
    id: 'ori',
    name: '오리온자리',
    hint: '겨울 남쪽 하늘, 나란한 세 별',
    story: '허리띠의 세 별 위로 붉은 베텔게우스, 아래로 푸른 리겔이 빛나요.',
    stars: [
      { name: '베텔게우스', ra: 5.919, dec: 7.41, mag: 0.5 },
      { name: '벨라트릭스', ra: 5.419, dec: 6.35, mag: 1.6 },
      { name: '알니탁', ra: 5.679, dec: -1.94, mag: 1.8 },
      { name: '알닐람', ra: 5.604, dec: -1.2, mag: 1.7 },
      { name: '민타카', ra: 5.533, dec: -0.3, mag: 2.2 },
      { name: '사이프', ra: 5.796, dec: -9.67, mag: 2.1 },
      { name: '리겔', ra: 5.242, dec: -8.2, mag: 0.1 },
      { name: '메이사', ra: 5.585, dec: 9.93, mag: 3.4 },
    ],
    lines: [
      [7, 0],
      [7, 1],
      [0, 1],
      [0, 2],
      [1, 4],
      [4, 3],
      [3, 2],
      [2, 5],
      [4, 6],
    ],
    dist: 1300,
  },
  {
    id: 'tau',
    name: '황소자리',
    hint: '겨울 하늘, 붉은 눈과 좀생이별',
    story: '붉은 알데바란이 황소의 눈, 근처의 플레이아데스는 한국말로 좀생이별이에요.',
    stars: [
      { name: '알데바란', ra: 4.599, dec: 16.51, mag: 0.9 },
      { name: '엘나스', ra: 5.438, dec: 28.61, mag: 1.7 },
      { name: '제타', ra: 5.627, dec: 21.14, mag: 3.0 },
      { name: '세타', ra: 4.478, dec: 15.87, mag: 3.4 },
      { name: '감마', ra: 4.33, dec: 15.63, mag: 3.6 },
      { name: '델타', ra: 4.382, dec: 17.54, mag: 3.8 },
      { name: '엡실론', ra: 4.477, dec: 19.18, mag: 3.5 },
      { name: '알키오네', ra: 3.791, dec: 24.11, mag: 2.9 },
    ],
    lines: [
      [2, 0],
      [0, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 1],
    ],
    dist: 2100,
  },
  {
    id: 'gem',
    name: '쌍둥이자리',
    hint: '겨울 하늘, 나란한 두 밝은 별',
    story: '카스토르와 폴룩스, 사이좋은 쌍둥이 형제의 머리예요.',
    stars: [
      { name: '카스토르', ra: 7.577, dec: 31.89, mag: 1.6 },
      { name: '폴룩스', ra: 7.755, dec: 28.03, mag: 1.1 },
      { name: '알헤나', ra: 6.629, dec: 16.4, mag: 1.9 },
      { name: '메부스타', ra: 6.732, dec: 25.13, mag: 3.0 },
      { name: '테자트', ra: 6.383, dec: 22.51, mag: 2.9 },
      { name: '와사트', ra: 7.335, dec: 21.98, mag: 3.5 },
      { name: '메크부다', ra: 7.068, dec: 20.57, mag: 3.9 },
    ],
    lines: [
      [0, 1],
      [0, 3],
      [3, 4],
      [1, 5],
      [5, 6],
      [6, 2],
    ],
    dist: 2600,
  },
  {
    id: 'leo',
    name: '사자자리',
    hint: '봄 하늘, 거꾸로 된 물음표',
    story: '물음표 모양의 머리 끝에 레굴루스, 꼬리 끝에 데네볼라가 있어요.',
    stars: [
      { name: '레굴루스', ra: 10.139, dec: 11.97, mag: 1.4 },
      { name: '에타', ra: 10.122, dec: 16.76, mag: 3.5 },
      { name: '알기에바', ra: 10.333, dec: 19.84, mag: 2.0 },
      { name: '아다페라', ra: 10.278, dec: 23.42, mag: 3.4 },
      { name: '라스엘라세드', ra: 9.879, dec: 26.01, mag: 3.9 },
      { name: '알게누비', ra: 9.764, dec: 23.77, mag: 3.0 },
      { name: '조스마', ra: 11.235, dec: 20.52, mag: 2.6 },
      { name: '셰르탄', ra: 11.237, dec: 15.43, mag: 3.3 },
      { name: '데네볼라', ra: 11.818, dec: 14.57, mag: 2.1 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [2, 6],
      [6, 8],
      [8, 7],
      [7, 0],
      [7, 6],
    ],
    dist: 1700,
  },
  {
    id: 'lyr',
    name: '거문고자리 (직녀성)',
    hint: '여름 하늘 머리 위, 가장 밝은 흰 별',
    story: '베가는 견우와 직녀 이야기의 직녀성이에요. 은하수 건너 견우성이 있어요.',
    stars: [
      { name: '베가(직녀성)', ra: 18.616, dec: 38.78, mag: 0.0 },
      { name: '엡실론', ra: 18.739, dec: 39.67, mag: 4.7 },
      { name: '제타', ra: 18.746, dec: 37.61, mag: 4.4 },
      { name: '델타', ra: 18.908, dec: 36.9, mag: 4.3 },
      { name: '술라파트', ra: 18.982, dec: 32.69, mag: 3.3 },
      { name: '셸리아크', ra: 18.835, dec: 33.36, mag: 3.5 },
    ],
    lines: [
      [0, 1],
      [0, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 2],
    ],
    dist: 1500,
  },
  {
    id: 'aql',
    name: '독수리자리 (견우성)',
    hint: '여름 하늘, 은하수 남쪽 기슭',
    story: '알타이르는 견우성. 칠월 칠석에 직녀성과 만난다는 전설이 있어요.',
    stars: [
      { name: '알타이르(견우성)', ra: 19.846, dec: 8.87, mag: 0.8 },
      { name: '타라제드', ra: 19.771, dec: 10.61, mag: 2.7 },
      { name: '알샤인', ra: 19.922, dec: 6.41, mag: 3.7 },
      { name: '델타', ra: 19.425, dec: 3.11, mag: 3.4 },
      { name: '제타', ra: 19.09, dec: 13.86, mag: 3.0 },
      { name: '세타', ra: 20.188, dec: -0.82, mag: 3.2 },
      { name: '람다', ra: 19.104, dec: -4.88, mag: 3.4 },
    ],
    lines: [
      [1, 0],
      [0, 2],
      [2, 5],
      [0, 3],
      [3, 6],
      [3, 4],
    ],
    dist: 2900,
  },
  {
    id: 'cyg',
    name: '백조자리',
    hint: '여름 하늘 은하수 위, 큰 십자가',
    story: '꼬리의 데네브, 직녀성, 견우성을 이으면 여름의 대삼각형이에요.',
    stars: [
      { name: '데네브', ra: 20.69, dec: 45.28, mag: 1.3 },
      { name: '사드르', ra: 20.37, dec: 40.26, mag: 2.2 },
      { name: '알비레오', ra: 19.512, dec: 27.96, mag: 3.1 },
      { name: '기에나', ra: 20.77, dec: 33.97, mag: 2.5 },
      { name: '델타', ra: 19.75, dec: 45.13, mag: 2.9 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [4, 1],
      [1, 3],
    ],
    dist: 2000,
  },
  {
    id: 'sco',
    name: '전갈자리',
    hint: '여름 남쪽 하늘 낮게, 붉은 심장',
    story: '붉은 안타레스는 전갈의 심장. 오리온과는 하늘 반대편에 있어 함께 뜨지 않아요.',
    stars: [
      { name: '안타레스', ra: 16.49, dec: -26.43, mag: 1.0 },
      { name: '아크라브', ra: 16.091, dec: -19.81, mag: 2.6 },
      { name: '주바', ra: 16.006, dec: -22.62, mag: 2.3 },
      { name: '파이', ra: 15.981, dec: -26.11, mag: 2.9 },
      { name: '알니야트', ra: 16.353, dec: -25.59, mag: 2.9 },
      { name: '타우', ra: 16.598, dec: -28.22, mag: 2.8 },
      { name: '라르와크', ra: 16.836, dec: -34.29, mag: 2.3 },
      { name: '뮤', ra: 16.864, dec: -38.05, mag: 3.0 },
      { name: '제타', ra: 16.91, dec: -42.36, mag: 3.6 },
      { name: '에타', ra: 17.203, dec: -43.24, mag: 3.3 },
      { name: '사르가스', ra: 17.622, dec: -43.0, mag: 1.9 },
      { name: '이오타', ra: 17.793, dec: -40.13, mag: 3.0 },
      { name: '기르타브', ra: 17.708, dec: -39.03, mag: 2.4 },
      { name: '샤울라', ra: 17.56, dec: -37.1, mag: 1.6 },
    ],
    lines: [
      [1, 2],
      [2, 3],
      [2, 4],
      [4, 0],
      [0, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 10],
      [10, 11],
      [11, 12],
      [12, 13],
    ],
    dist: 3300,
  },
  {
    id: 'peg',
    name: '페가수스자리 (가을 사각형)',
    hint: '가을 하늘, 커다란 네모',
    story: '네 별이 큰 사각형을 이루어 가을밤 별자리를 찾는 길잡이가 돼요.',
    stars: [
      { name: '알페라츠', ra: 0.14, dec: 29.09, mag: 2.1 },
      { name: '셰아트', ra: 23.063, dec: 28.08, mag: 2.4 },
      { name: '마르카브', ra: 23.079, dec: 15.21, mag: 2.5 },
      { name: '알게니브', ra: 0.22, dec: 15.18, mag: 2.8 },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ],
    dist: 1800,
  },
  {
    id: 'cru',
    name: '남십자자리',
    hint: '남반구 하늘, 작은 십자가',
    story: '가장 작은 별자리지만, 남반구 뱃사람들이 남쪽을 찾던 길잡이였어요.',
    stars: [
      { name: '아크룩스', ra: 12.443, dec: -63.1, mag: 0.8 },
      { name: '미모사', ra: 12.795, dec: -59.69, mag: 1.3 },
      { name: '가크룩스', ra: 12.519, dec: -57.11, mag: 1.6 },
      { name: '델타', ra: 12.252, dec: -58.75, mag: 2.8 },
      { name: '엡실론', ra: 12.356, dec: -60.4, mag: 3.6 },
    ],
    lines: [
      [0, 2],
      [1, 3],
    ],
    dist: 3800,
  },
];

const tmpGeo = { lat: 0, lon: 0 };

/** 적경(시)·적위(도) → 단위 방향(우주 좌표) */
export function skyDir(ra: number, dec: number, out: Vec3): Vec3 {
  tmpGeo.lat = dec;
  tmpGeo.lon = ra * 15 > 180 ? ra * 15 - 360 : ra * 15;
  return geoToDir(tmpGeo, out);
}

/** 별자리 중심 방향(별 방향 벡터 평균, 정규화) */
export function constellationCenter(c: Constellation, out: Vec3): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  const d = { x: 0, y: 0, z: 0 };
  for (const s of c.stars) {
    skyDir(s.ra, s.dec, d);
    x += d.x;
    y += d.y;
    z += d.z;
  }
  const len = Math.hypot(x, y, z) || 1;
  out.x = x / len;
  out.y = y / len;
  out.z = z / len;
  return out;
}

/** 별자리 조각 위치(지구 중심 좌표 u) */
export function fragmentPosition(c: Constellation, out: Vec3): Vec3 {
  constellationCenter(c, out);
  out.x *= c.dist;
  out.y *= c.dist;
  out.z *= c.dist;
  return out;
}

/** 조각을 줍는 거리(u) */
export const FRAGMENT_RADIUS = 28;

/** 아직 안 모은 조각 중 pos에서 가장 가까운 것. 다 모았으면 null */
export function nearestFragment(pos: Vec3, found: ReadonlySet<string>): { c: Constellation; dist: number } | null {
  const p = { x: 0, y: 0, z: 0 };
  let best: { c: Constellation; dist: number } | null = null;
  for (const c of CONSTELLATIONS) {
    if (found.has(c.id)) continue;
    fragmentPosition(c, p);
    const d = Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z);
    if (!best || d < best.dist) best = { c, dist: d };
  }
  return best;
}

/** 이번 위치에서 주운 조각(FRAGMENT_RADIUS 안, 아직 안 모은 것) */
export function fragmentsInReach(pos: Vec3, found: ReadonlySet<string>, out: Constellation[] = []): Constellation[] {
  out.length = 0;
  const p = { x: 0, y: 0, z: 0 };
  for (const c of CONSTELLATIONS) {
    if (found.has(c.id)) continue;
    fragmentPosition(c, p);
    if (Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z) <= FRAGMENT_RADIUS) out.push(c);
  }
  return out;
}

/**
 * 도감 카드용 2D 투영(별자리 중심을 정면으로 보는 접평면, 0..1 정규화, 위 = 북쪽).
 * 천구 안쪽에서 본 모습이라 동쪽(적경 +)이 왼쪽이다.
 */
export function projectStars(c: Constellation): { x: number; y: number; mag: number }[] {
  const n = constellationCenter(c, { x: 0, y: 0, z: 0 });
  // 북쪽 기준 접평면 축: east = normalize(Y × n), north = n × east
  let ex = n.z;
  let ez = -n.x;
  const el = Math.hypot(ex, ez) || 1;
  ex /= el;
  ez /= el;
  const nx = n.y * ez;
  const ny = n.z * ex - n.x * ez;
  const nz = -n.y * ex;
  const d = { x: 0, y: 0, z: 0 };
  const pts = c.stars.map((s) => {
    skyDir(s.ra, s.dec, d);
    const dot = d.x * n.x + d.y * n.y + d.z * n.z;
    const u = (d.x * ex + d.z * ez) / dot;
    const v = (d.x * nx + d.y * ny + d.z * nz) / dot;
    return { x: -u, y: v, mag: s.mag };
  });
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const ox = (span - (maxX - minX)) / 2;
  const oy = (span - (maxY - minY)) / 2;
  return pts.map((p) => ({ x: (p.x - minX + ox) / span, y: 1 - (p.y - minY + oy) / span, mag: p.mag }));
}

/** 조각이 지구 안이나 달 궤도 밖에 있지 않은지(데이터 검증용) */
export const fragmentDistOk = (c: Constellation): boolean => c.dist > SPACE.earthR + SPACE.reenterAlt + 100 && c.dist < SPACE.maxFragDist;
