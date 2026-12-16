/**
 * 바다생물 서식 지역(경위도 박스). 실제 분포를 큰 상자 몇 개로 근사한다.
 * 박스: [위도 최소, 위도 최대, 경도 최소, 경도 최대] (경도 −180..180, 날짜변경선을 넘으면 두 개로 나눈다)
 */

export type Box = readonly [latMin: number, latMax: number, lonMin: number, lonMax: number];

export type AreaId =
  | 'kr_east'
  | 'kr_west'
  | 'kr_south'
  | 'jeju'
  | 'japan'
  | 'taiwan_ph'
  | 'sea_reef'
  | 'gbr'
  | 'au_south'
  | 'hawaii'
  | 'california'
  | 'caribbean'
  | 'mediterranean'
  | 'n_atlantic'
  | 's_africa'
  | 'red_sea'
  | 'maldives'
  | 'indian'
  | 's_ocean'
  | 'arctic'
  | 'tropics'
  | 'temperate_n'
  | 'world';

export interface Area {
  id: AreaId;
  /** 도감 지역 탭 이름 */
  ko: string;
  boxes: readonly Box[];
  /** 도감 지역 탭에 따로 보여 주는가(광역 분포용 tropics/temperate_n/world는 "넓은 바다"로 묶음) */
  tab: boolean;
}

export const AREAS: Record<AreaId, Area> = {
  kr_east: { id: 'kr_east', ko: '한국 동해', boxes: [[35.3, 38.7, 128.9, 131.2]], tab: true },
  kr_west: { id: 'kr_west', ko: '한국 서해', boxes: [[34.3, 38.8, 124.0, 126.9]], tab: true },
  kr_south: { id: 'kr_south', ko: '한국 남해', boxes: [[33.9, 35.3, 126.0, 129.3]], tab: true },
  jeju: { id: 'jeju', ko: '제주', boxes: [[32.9, 33.7, 125.9, 127.1]], tab: true },
  japan: {
    id: 'japan',
    ko: '일본',
    boxes: [
      [31, 45.5, 129.5, 146],
      [24, 31, 122.5, 132],
    ],
    tab: true,
  },
  taiwan_ph: { id: 'taiwan_ph', ko: '대만·필리핀', boxes: [[5, 26, 117, 127]], tab: true },
  sea_reef: { id: 'sea_reef', ko: '동남아 산호초', boxes: [[-11, 8, 95, 141]], tab: true },
  gbr: { id: 'gbr', ko: '호주 대보초', boxes: [[-25, -10, 142, 154.5]], tab: true },
  au_south: { id: 'au_south', ko: '호주 남부', boxes: [[-44, -30, 113, 154]], tab: true },
  hawaii: { id: 'hawaii', ko: '하와이', boxes: [[18, 23, -161, -154]], tab: true },
  california: { id: 'california', ko: '캘리포니아', boxes: [[22, 42, -126, -109]], tab: true },
  caribbean: { id: 'caribbean', ko: '카리브해', boxes: [[9, 28, -90, -59]], tab: true },
  mediterranean: { id: 'mediterranean', ko: '지중해', boxes: [[30, 46, -6, 37]], tab: true },
  n_atlantic: { id: 'n_atlantic', ko: '북대서양', boxes: [[40, 72, -70, 12]], tab: true },
  s_africa: { id: 's_africa', ko: '남아프리카', boxes: [[-37, -25, 14, 34]], tab: true },
  red_sea: { id: 'red_sea', ko: '홍해', boxes: [[12, 30, 32, 44]], tab: true },
  maldives: { id: 'maldives', ko: '몰디브', boxes: [[-1.5, 8, 71.5, 74.5]], tab: true },
  indian: { id: 'indian', ko: '인도양', boxes: [[-30, 10, 40, 100]], tab: true },
  s_ocean: { id: 's_ocean', ko: '남극해', boxes: [[-78, -55, -180, 180]], tab: true },
  arctic: { id: 'arctic', ko: '북극해', boxes: [[66, 85, -180, 180]], tab: true },
  tropics: { id: 'tropics', ko: '넓은 바다', boxes: [[-25, 25, -180, 180]], tab: false },
  temperate_n: { id: 'temperate_n', ko: '넓은 바다', boxes: [[25, 55, -180, 180]], tab: false },
  world: { id: 'world', ko: '넓은 바다', boxes: [[-80, 85, -180, 180]], tab: false },
};

/** 박스 안인가(경도는 −180..180으로 감아서 비교) */
export function inBox(lat: number, lon: number, b: Box): boolean {
  const l = ((((lon + 180) % 360) + 360) % 360) - 180;
  return lat >= b[0] && lat <= b[1] && l >= b[2] && l <= b[3];
}

export function inAnyBox(lat: number, lon: number, boxes: readonly Box[]): boolean {
  for (const b of boxes) if (inBox(lat, lon, b)) return true;
  return false;
}
