/**
 * 오디오 파라미터(순수 함수, 05 문서 9.1). 상태 → 각 레이어 볼륨/필터.
 * 파도 소리는 파고(Hs)에, 바람은 풍속에, 빗소리는 비 세기에 연동한다.
 */
export interface AudioInput {
  /** 수중 블렌드 0..1 */
  underwaterT: number;
  /** 수심(u=m, +수중) */
  depth: number;
  /** 해안까지 거리(u) */
  coastUnits: number;
  /** 이동 속도 u/s */
  speed: number;
  /** 태양 높이 0..1 */
  sunHeight: number;
  cruising: boolean;
  /** 파고 Hs(m) */
  waveHs: number;
  /** 풍속 m/s */
  wind: number;
  /** 비 0..1 */
  rain: number;
}

export interface AudioParams {
  surfaceGain: number;
  underwaterGain: number;
  /** 마스터 로우패스(수중이면 900Hz) */
  masterCutoff: number;
  waveGain: number;
  waveCutoff: number;
  breakerGain: number;
  windGain: number;
  windCenter: number;
  rainGain: number;
  /** 수중에서 들리는 아주 작고 먹먹한 빗소리 */
  rainUnderGain: number;
  rumbleFreq: number;
  rumbleGain: number;
  cruiseGain: number;
  /** 거품 방울 평균 간격(초) */
  bubbleInterval: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function computeAudioParams(i: AudioInput, out?: AudioParams): AudioParams {
  const o =
    out ??
    ({
      surfaceGain: 0,
      underwaterGain: 0,
      masterCutoff: 20000,
      waveGain: 0,
      waveCutoff: 800,
      breakerGain: 0,
      windGain: 0,
      windCenter: 600,
      rainGain: 0,
      rainUnderGain: 0,
      rumbleFreq: 55,
      rumbleGain: 0,
      cruiseGain: 0,
      bubbleInterval: 1.5,
    } as AudioParams);
  const uw = clamp01(i.underwaterT);
  const rough = smooth(0.3, 4.5, i.waveHs);
  o.surfaceGain = 1 - uw;
  o.underwaterGain = uw;
  // 20kHz → 900Hz (지수 보간이 귀에 자연스럽다)
  o.masterCutoff = 20000 * Math.pow(900 / 20000, uw);
  // 파도: 잔잔하면 작고 부드럽게, 거칠면 크고 밝게
  o.waveGain = 0.3 + 0.7 * rough;
  o.waveCutoff = 450 + 1350 * rough;
  // 해안 쇄파: 400u부터 커지고 20u에서 최대, 파고가 크면 더 크게
  o.breakerGain = smooth(400, 20, i.coastUnits) * (0.45 + 0.55 * rough) * (i.coastUnits < -20 ? 0 : 1);
  // 바람: 0 → 거의 무음, 15 m/s 이상 최대. 물살 타기 때 증폭
  const w = smooth(0.5, 15, i.wind);
  o.windGain = Math.min(1, w * 0.85 + (i.cruising ? 0.35 : 0));
  o.windCenter = 400 + 500 * w;
  o.rainGain = clamp01(i.rain) * 0.7 * (1 - uw);
  o.rainUnderGain = clamp01(i.rain) * 0.08 * uw;
  o.rumbleFreq = 60 - 15 * smooth(0, 200, i.depth);
  o.rumbleGain = uw * (0.15 + 0.2 * smooth(0, 120, i.depth));
  o.cruiseGain = i.cruising ? 0.6 : 0;
  // 이동할수록 거품이 자주(0.3~2초)
  o.bubbleInterval = 2 - 1.7 * smooth(0, 16, i.speed);
  return o;
}
