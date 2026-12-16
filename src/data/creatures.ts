/**
 * 바다생물 도감 데이터(Phase A-1). 실제 분포를 근사한 지역 상자 + 수심·시간·계절 조건.
 * 설명문은 직접 작성(사실 기반 요약). 보호종(고래·돌고래·바다거북·물범·펭귄·대형 상어 등)은
 * 잡지 않고 "만나기(encounter)"로만 등록한다.
 */
import { AREAS, type AreaId, type Box } from './creatureRegions';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'legendary'];
export const RARITY_KO: Record<Rarity, string> = { common: '흔함', uncommon: '조금 드묾', rare: '희귀', legendary: '전설' };

export type Interaction = 'catch' | 'encounter';
export type Coast = 'coastal' | 'offshore' | 'both';
export type TimeOfDay = 'day' | 'night' | 'any';

/** 분류(도감 분류 탭) */
export type Taxon = 'bony' | 'cartilaginous' | 'mammal' | 'reptile' | 'bird' | 'cephalopod' | 'cnidarian' | 'crustacean' | 'invertebrate';
export const TAXON_KO: Record<Taxon, string> = {
  bony: '경골어류',
  cartilaginous: '연골어류',
  mammal: '해양 포유류',
  reptile: '파충류',
  bird: '바닷새',
  cephalopod: '두족류',
  cnidarian: '해파리·자포동물',
  crustacean: '갑각류',
  invertebrate: '기타 무척추동물',
};

/** 형태 프리셋(B-1 렌더링) */
export type Shape =
  | 'fusiform'
  | 'compressed'
  | 'ray'
  | 'eel'
  | 'puffer'
  | 'shark'
  | 'whale'
  | 'dolphin'
  | 'turtle'
  | 'jelly'
  | 'octopus'
  | 'squid'
  | 'crustacean'
  | 'seahorse'
  | 'penguin'
  | 'seal';
export const SHAPES: readonly Shape[] = [
  'fusiform',
  'compressed',
  'ray',
  'eel',
  'puffer',
  'shark',
  'whale',
  'dolphin',
  'turtle',
  'jelly',
  'octopus',
  'squid',
  'crustacean',
  'seahorse',
  'penguin',
  'seal',
];

export type PatternKind = 'plain' | 'stripes' | 'bands' | 'spots' | 'countershade' | 'gradient' | 'glow';

export interface ColorPattern {
  base: string;
  accent: string;
  kind: PatternKind;
}

export interface Creature {
  id: string;
  ko: string;
  en: string;
  /** 학명 */
  sci: string;
  taxon: Taxon;
  rarity: Rarity;
  interaction: Interaction;
  /** 서식 지역(도감 지역 탭) */
  areas: readonly AreaId[];
  /** 서식 지역 상자(areas에서 펼침) */
  regions: readonly Box[];
  /** 서식 수심 m [최소, 최대] */
  depth: readonly [number, number];
  /** 위도대 [최소, 최대](지역 상자와 함께 검사) */
  latBand: readonly [number, number];
  coast: Coast;
  time: TimeOfDay;
  /** 나타나는 달(북반구 기준 1~12, 남반구는 6개월 뒤집어 비교). 없으면 연중 */
  months?: readonly number[];
  /** 폭풍 뒤에만 */
  weather?: 'afterStorm';
  /** 보름달 밤에만(±1일) */
  moon?: 'full';
  /** 크기 cm: 평균, 표준편차 */
  size: { mean: number; sd: number };
  shape: Shape;
  color: ColorPattern;
  /** 무리를 이룸(렌더링 때 여러 마리, 스폰 수 1로 셈) */
  school: boolean;
  /** 야광(밤에 발광) */
  glow: boolean;
  /** 도감 설명(사실 기반) */
  desc: string;
  /** 미발견 힌트 */
  hint: string;
}

type R = 'c' | 'u' | 'r' | 'l' | Rarity;
interface Raw {
  id: string;
  ko: string;
  en: string;
  sci: string;
  tx: Taxon;
  r: R;
  at: AreaId[];
  d: [number, number];
  co: Coast;
  t?: TimeOfDay;
  sz: [number, number];
  sh: Shape;
  col: [string, string, PatternKind];
  desc: string;
  hint: string;
  months?: number[];
  weather?: 'afterStorm';
  moon?: 'full';
  lat?: [number, number];
  school?: boolean;
  glow?: boolean;
  /** 보호종(어류지만 만나기 전용) */
  prot?: boolean;
}

const RAW: Raw[] = [
  // ───────── 한국 동해 ─────────
  { id: 'chub-mackerel', ko: '고등어', en: 'Chub mackerel', sci: 'Scomber japonicus', tx: 'bony', r: 'c', at: ['kr_east', 'kr_south', 'jeju', 'japan'], d: [0, 250], co: 'both', sz: [35, 5], sh: 'fusiform', col: ['#2F6E8E', '#14303F', 'stripes'], school: true, desc: '등에 물결 같은 검푸른 줄무늬가 있는 등푸른생선. 큰 무리를 지어 빠르게 헤엄치며 한국 사람이 가장 많이 먹는 생선 중 하나예요.', hint: '동해와 남해, 물 위쪽을 떼 지어 다녀요.' },
  { id: 'filefish', ko: '쥐치', en: 'Thread-sail filefish', sci: 'Stephanolepis cirrhifer', tx: 'bony', r: 'c', at: ['kr_east', 'kr_south', 'jeju', 'japan'], d: [2, 60], co: 'coastal', sz: [18, 4], sh: 'compressed', col: ['#9C8B6A', '#5E5240', 'spots'], desc: '몸이 옆으로 납작하고 거친 껍질을 가진 물고기. 등의 가시를 세워 바위틈에 몸을 고정해요. 말려서 쥐포로 만들어요.', hint: '동해 바위 연안, 해조 숲 근처에서 찾아봐요.' },
  { id: 'pacific-saury', ko: '꽁치', en: 'Pacific saury', sci: 'Cololabis saira', tx: 'bony', r: 'c', at: ['kr_east', 'japan', 'temperate_n'], d: [0, 50], co: 'offshore', sz: [30, 3], sh: 'eel', col: ['#3B6F95', '#C8D6E0', 'countershade'], school: true, months: [9, 10, 11, 12], lat: [30, 50], desc: '주둥이가 뾰족하고 몸이 가늘고 긴 가을 생선. 북태평양을 회유하다가 가을에 동해 쪽으로 내려와요.', hint: '가을의 동해 먼바다, 수면 가까이.' },
  { id: 'snow-crab', ko: '대게', en: 'Snow crab', sci: 'Chionoecetes opilio', tx: 'crustacean', r: 'u', at: ['kr_east', 'japan', 'n_atlantic', 'arctic'], d: [50, 1200], co: 'offshore', sz: [25, 5], sh: 'crustacean', col: ['#C9714A', '#F0D9C4', 'countershade'], months: [12, 1, 2, 3, 4, 5], lat: [35, 80], desc: '다리가 대나무처럼 곧고 긴 게. 차가운 깊은 바닥에 살며, 한국에서는 영덕·울진 대게가 유명해요.', hint: '겨울과 봄, 동해의 차갑고 깊은 바닥.' },
  { id: 'pollock', ko: '명태', en: 'Alaska pollock', sci: 'Gadus chalcogrammus', tx: 'bony', r: 'r', at: ['kr_east', 'japan', 'arctic'], d: [30, 500], co: 'offshore', sz: [45, 7], sh: 'fusiform', col: ['#7D7458', '#D9D2BC', 'spots'], school: true, months: [11, 12, 1, 2, 3], lat: [36, 70], desc: '한때 동해에서 가장 많이 잡히던 국민 생선이지만 수온이 오르고 남획되며 우리 바다에서 거의 사라졌어요. 북태평양 찬물에 살아요.', hint: '겨울, 동해 북쪽의 아주 차가운 물.' },
  { id: 'cuttlefish-golden', ko: '갑오징어', en: 'Golden cuttlefish', sci: 'Sepia esculenta', tx: 'cephalopod', r: 'u', at: ['kr_west', 'kr_south', 'japan'], d: [5, 100], co: 'coastal', sz: [18, 3], sh: 'squid', col: ['#B08A5B', '#5A3E22', 'stripes'], desc: '몸 안에 석회질 뼈(갑)가 있는 오징어. 피부색과 무늬를 순식간에 바꿔 주변에 숨어요.', hint: '서해와 남해 모래 바닥 근처.' },
  { id: 'japanese-flying-squid', ko: '살오징어', en: 'Japanese flying squid', sci: 'Todarodes pacificus', tx: 'cephalopod', r: 'c', at: ['kr_east', 'kr_south', 'japan'], d: [0, 300], co: 'offshore', t: 'night', sz: [28, 4], sh: 'squid', col: ['#D8B8A8', '#8C4A3A', 'spots'], school: true, desc: '우리가 흔히 "오징어"라고 부르는 종. 밤이 되면 수면 가까이 올라와서 오징어잡이 배의 집어등 불빛에 모여요.', hint: '밤, 동해 먼바다 위쪽. 낮에는 깊이 숨어요.' },
  { id: 'spotted-seal', ko: '점박이물범', en: 'Spotted seal', sci: 'Phoca largha', tx: 'mammal', r: 'r', at: ['kr_west', 'kr_east'], d: [0, 80], co: 'coastal', sz: [160, 15], sh: 'seal', col: ['#A9A69C', '#3E3B36', 'spots'], months: [3, 4, 5, 6, 7, 8, 9, 10, 11], desc: '회색 몸에 검은 점이 흩어진 물범. 겨울엔 중국 랴오둥만 얼음 위에서 새끼를 낳고 봄부터 가을까지 백령도에 와서 쉬어요. 천연기념물이에요.', hint: '봄부터 가을, 서해 북쪽 섬 근처 바위.' },
  // ───────── 한국 서해 ─────────
  { id: 'yellow-croaker', ko: '참조기', en: 'Small yellow croaker', sci: 'Larimichthys polyactis', tx: 'bony', r: 'c', at: ['kr_west', 'kr_south'], d: [10, 120], co: 'both', sz: [22, 3], sh: 'fusiform', col: ['#D9B04A', '#F4E3A5', 'gradient'], school: true, desc: '배가 노랗게 빛나는 물고기. 말려서 굴비로 만들어요. 산란기에는 "구구" 하는 소리를 내며 무리 지어 올라와요.', hint: '서해의 탁하고 얕은 바다, 봄에 많아요.' },
  { id: 'blue-crab', ko: '꽃게', en: 'Gazami crab', sci: 'Portunus trituberculatus', tx: 'crustacean', r: 'c', at: ['kr_west', 'kr_south', 'japan'], d: [3, 50], co: 'coastal', sz: [17, 3], sh: 'crustacean', col: ['#4F6C8C', '#E8E2CF', 'spots'], desc: '마지막 다리가 노처럼 넓적해서 헤엄을 잘 치는 게. 서해 연평도 근처 꽃게가 유명해요.', hint: '서해의 모래와 펄 바닥.' },
  { id: 'webfoot-octopus', ko: '주꾸미', en: 'Webfoot octopus', sci: 'Amphioctopus fangsiao', tx: 'cephalopod', r: 'c', at: ['kr_west', 'kr_south', 'japan'], d: [2, 40], co: 'coastal', t: 'night', sz: [15, 3], sh: 'octopus', col: ['#9A6B52', '#E6C79A', 'spots'], months: [3, 4, 5, 9, 10, 11], desc: '눈 아래에 금빛 고리 무늬가 있는 작은 문어. 빈 소라 껍데기에 숨는 습성이 있어 소라방으로 잡아요.', hint: '봄과 가을 밤, 서해 펄 바닥의 빈 껍데기 속.' },
  { id: 'finless-porpoise', ko: '상괭이', en: 'Narrow-ridged finless porpoise', sci: 'Neophocaena asiaeorientalis', tx: 'mammal', r: 'r', at: ['kr_west', 'kr_south', 'japan'], d: [0, 50], co: 'coastal', sz: [160, 15], sh: 'dolphin', col: ['#8E989C', '#C9D0D2', 'plain'], desc: '등지느러미가 없고 웃는 얼굴처럼 보이는 작은 돌고래. 서해와 남해 얕은 바다에 사는 우리 고유의 해양보호생물이에요.', hint: '서해와 남해 얕은 연안. 등지느러미가 없어요.' },
  { id: 'sand-lance', ko: '까나리', en: 'Pacific sand lance', sci: 'Ammodytes personatus', tx: 'bony', r: 'c', at: ['kr_west', 'kr_east', 'japan'], d: [2, 60], co: 'coastal', sz: [12, 2], sh: 'eel', col: ['#8FB3B8', '#E8EEEE', 'countershade'], school: true, desc: '가늘고 긴 은빛 물고기. 모래 속에 파고들어 잠을 자고, 까나리액젓의 재료예요.', hint: '모래 바닥이 있는 연안.' },
  // ───────── 한국 남해 ─────────
  { id: 'red-seabream', ko: '참돔', en: 'Red seabream', sci: 'Pagrus major', tx: 'bony', r: 'u', at: ['kr_south', 'jeju', 'japan', 'taiwan_ph'], d: [10, 200], co: 'both', sz: [45, 10], sh: 'compressed', col: ['#E07A7A', '#7DC4E0', 'spots'], desc: '분홍빛 몸에 파란 점이 반짝이는 도미. 오래 살고 크게 자라서 "바다의 여왕"이라 불려요.', hint: '남해와 제주의 암초 지대.' },
  { id: 'anchovy', ko: '멸치', en: 'Japanese anchovy', sci: 'Engraulis japonicus', tx: 'bony', r: 'c', at: ['kr_south', 'kr_west', 'kr_east', 'jeju', 'japan'], d: [0, 80], co: 'both', sz: [10, 2], sh: 'fusiform', col: ['#9DB7C4', '#E9F0F2', 'countershade'], school: true, desc: '손가락만 한 은빛 물고기로 수만 마리가 공처럼 뭉쳐 다녀요. 바다 먹이사슬을 떠받치는 중요한 물고기예요.', hint: '남해 연안 위쪽에서 반짝이는 큰 무리.' },
  { id: 'black-rockfish', ko: '조피볼락', en: 'Korean rockfish', sci: 'Sebastes schlegelii', tx: 'bony', r: 'c', at: ['kr_south', 'kr_west', 'kr_east', 'japan'], d: [3, 100], co: 'coastal', sz: [30, 6], sh: 'fusiform', col: ['#4A4A3E', '#7D7A62', 'spots'], desc: '흔히 "우럭"이라고 불러요. 바위틈에 숨어 지내고 알이 아니라 새끼를 낳는 물고기예요.', hint: '바위가 많은 연안, 바닥 가까이.' },
  { id: 'seahorse-crowned', ko: '해마', en: 'Crowned seahorse', sci: 'Hippocampus coronatus', tx: 'bony', r: 'r', at: ['kr_south', 'japan'], d: [1, 20], co: 'coastal', sz: [9, 2], sh: 'seahorse', col: ['#B9905A', '#6A4A2A', 'plain'], desc: '머리 위에 왕관 같은 돌기가 있는 해마. 꼬리로 잘피를 붙잡고 서 있으며 수컷이 배주머니에서 새끼를 길러요.', hint: '남해 잘피밭, 아주 얕은 곳.' },
  { id: 'moon-jelly', ko: '보름달물해파리', en: 'Moon jellyfish', sci: 'Aurelia coerulea', tx: 'cnidarian', r: 'c', at: ['kr_south', 'kr_west', 'kr_east', 'japan', 'temperate_n'], d: [0, 30], co: 'coastal', sz: [20, 6], sh: 'jelly', col: ['#D6E9F2', '#B9A2D8', 'plain'], months: [5, 6, 7, 8, 9], desc: '반투명한 우산 가운데 네잎클로버 모양 생식선이 비쳐요. 여름 연안에 대량으로 나타나곤 해요.', hint: '여름, 잔잔한 만과 항구 근처.' },
  { id: 'nomura-jelly', ko: '노무라입깃해파리', en: "Nomura's jellyfish", sci: 'Nemopilema nomurai', tx: 'cnidarian', r: 'u', at: ['kr_west', 'kr_south', 'kr_east', 'japan'], d: [0, 40], co: 'both', sz: [100, 30], sh: 'jelly', col: ['#E6D7B8', '#A6835A', 'plain'], months: [7, 8, 9, 10], desc: '우산 지름이 1m를 넘기도 하는 거대 해파리. 중국 연안에서 생겨 해류를 타고 여름에 우리 바다로 와요. 독이 있으니 조심!', hint: '한여름에서 가을, 서해와 남해 위쪽.' },
  { id: 'yellowtail', ko: '방어', en: 'Japanese amberjack', sci: 'Seriola quinqueradiata', tx: 'bony', r: 'u', at: ['jeju', 'kr_south', 'kr_east', 'japan'], d: [0, 150], co: 'both', sz: [80, 12], sh: 'fusiform', col: ['#5C7FA3', '#E8D24A', 'stripes'], school: true, months: [11, 12, 1, 2], desc: '옆구리에 노란 줄이 지나가는 힘센 물고기. 겨울에 제주 마라도 근처로 내려와 기름지게 살이 올라요.', hint: '겨울, 제주 남쪽 물살 센 곳.' },
  // ───────── 제주 ─────────
  { id: 'indo-pacific-bottlenose', ko: '남방큰돌고래', en: 'Indo-Pacific bottlenose dolphin', sci: 'Tursiops aduncus', tx: 'mammal', r: 'rare', at: ['jeju', 'japan', 'taiwan_ph', 'red_sea', 's_africa', 'gbr'], d: [0, 50], co: 'coastal', sz: [240, 20], sh: 'dolphin', col: ['#7F8C93', '#D3D9DC', 'countershade'], school: true, desc: '제주 바다에 100여 마리가 사는 돌고래. 해안을 따라 무리 지어 다니며, 수족관에서 돌아온 "제돌이"도 이 종이에요. 법인격 논의가 있을 만큼 소중한 이웃이에요.', hint: '제주 서쪽·남쪽 해안을 따라 무리 지어 다녀요.' },
  { id: 'damselfish-pearl', ko: '자리돔', en: 'Pearl-spot chromis', sci: 'Chromis notata', tx: 'bony', r: 'c', at: ['jeju', 'japan', 'kr_south'], d: [2, 40], co: 'coastal', sz: [12, 2], sh: 'compressed', col: ['#5D6470', '#F2F2F2', 'spots'], school: true, desc: '등에 하얀 점 하나가 있는 손바닥만 한 물고기. 제주 사람들은 자리물회로 여름을 나요.', hint: '제주 바위 연안, 무리 지어 떠 있어요.' },
  { id: 'striped-beakperch', ko: '돌돔', en: 'Barred knifejaw', sci: 'Oplegnathus fasciatus', tx: 'bony', r: 'u', at: ['jeju', 'kr_south', 'japan'], d: [3, 30], co: 'coastal', sz: [40, 8], sh: 'compressed', col: ['#C9C9B8', '#222222', 'bands'], desc: '검은 세로 띠 일곱 줄이 선명한 물고기. 새 부리처럼 단단한 이빨로 소라와 성게를 깨 먹어요.', hint: '제주와 남해 바위 절벽 근처.' },
  { id: 'horned-turban', ko: '뿔소라', en: 'Horned turban', sci: 'Turbo sazae', tx: 'invertebrate', r: 'c', at: ['jeju', 'kr_south', 'kr_east', 'japan'], d: [0, 20], co: 'coastal', sz: [10, 2], sh: 'puffer', col: ['#6A6B4E', '#B9A27A', 'plain'], desc: '껍데기에 뿔 같은 돌기가 솟은 소라. 제주 해녀들이 가장 많이 캐는 해산물 중 하나예요.', hint: '제주 얕은 바위 바닥, 해녀가 물질하는 곳.' },
  { id: 'jeju-soft-coral', ko: '해송', en: 'Black coral (Myriopathes)', sci: 'Myriopathes japonica', tx: 'cnidarian', r: 'r', at: ['jeju'], d: [15, 60], co: 'coastal', sz: [80, 20], sh: 'jelly', col: ['#E7E1D4', '#3A2A20', 'plain'], desc: '소나무처럼 가지를 뻗는 검은 산호. 제주 문섬·범섬 바다에서 볼 수 있는 천연기념물이에요.', hint: '서귀포 앞바다의 깊은 바위벽.' },
  // ───────── 일본 ─────────
  { id: 'firefly-squid', ko: '반딧불오징어', en: 'Firefly squid', sci: 'Watasenia scintillans', tx: 'cephalopod', r: 'u', at: ['japan'], d: [0, 400], co: 'both', t: 'night', sz: [7, 1], sh: 'squid', col: ['#3A4A9A', '#5FD8FF', 'glow'], school: true, glow: true, months: [3, 4, 5, 6], desc: '몸 전체에 발광기가 있어 파란 빛을 내는 작은 오징어. 봄밤 일본 도야마만 해안이 파랗게 빛나는 장관을 만들어요.', hint: '봄밤, 일본 바다에서 파랗게 빛나요.' },
  { id: 'red-king-crab', ko: '왕게', en: 'Red king crab', sci: 'Paralithodes camtschaticus', tx: 'crustacean', r: 'r', at: ['japan', 'arctic', 'n_atlantic'], d: [20, 400], co: 'offshore', sz: [28, 5], sh: 'crustacean', col: ['#B23A2A', '#E8B9A0', 'spots'], lat: [40, 75], desc: '다리를 펴면 1.5m가 넘는 거대한 게. 사실은 게보다 소라게에 가까운 무리예요. 오호츠크해와 베링해에 살아요.', hint: '북쪽 차가운 바다의 깊은 바닥.' },
  { id: 'japanese-spider-crab', ko: '키다리게', en: 'Japanese spider crab', sci: 'Macrocheira kaempferi', tx: 'crustacean', r: 'rare', at: ['japan'], d: [50, 600], co: 'offshore', sz: [300, 50], sh: 'crustacean', col: ['#D27A3E', '#F2E0C8', 'spots'], desc: '다리를 펼치면 3m가 넘는, 세상에서 다리가 가장 긴 게. 일본 남쪽 깊은 바다에 살고 100년 가까이 산다고 알려져 있어요.', hint: '일본 남쪽 바다 깊은 곳.' },
  { id: 'pacific-bluefin', ko: '참다랑어', en: 'Pacific bluefin tuna', sci: 'Thunnus orientalis', tx: 'bony', r: 'r', at: ['japan', 'kr_east', 'kr_south', 'temperate_n'], d: [0, 500], co: 'offshore', sz: [180, 40], sh: 'fusiform', col: ['#1E3A66', '#C9D4DE', 'countershade'], school: true, lat: [15, 48], desc: '시속 70km로 헤엄치는 바다의 스프린터. 체온을 바닷물보다 높게 유지해 찬물에서도 빠르게 움직여요.', hint: '먼바다를 빠르게 지나가요. 쫓아가기 힘들 거예요.' },
  // ───────── 대만·필리핀 ─────────
  { id: 'sardine-run-ph', ko: '정어리 떼(모알보알)', en: 'Sardine ball', sci: 'Sardinella lemuru', tx: 'bony', r: 'u', at: ['taiwan_ph', 'sea_reef'], d: [0, 30], co: 'coastal', sz: [15, 2], sh: 'fusiform', col: ['#7FA3B8', '#E8F0F4', 'countershade'], school: true, desc: '필리핀 세부 모알보알 해안에 사는 수백만 마리 정어리 떼. 포식자가 오면 하나의 거대한 생물처럼 모양을 바꿔요.', hint: '필리핀 해안 절벽 바로 앞.' },
  { id: 'thresher-pelagic', ko: '환도상어', en: 'Pelagic thresher', sci: 'Alopias pelagicus', tx: 'cartilaginous', r: 'r', at: ['taiwan_ph', 'red_sea', 'indian'], d: [0, 150], co: 'both', t: 'day', sz: [300, 40], sh: 'shark', col: ['#5A6A8A', '#E2E6EE', 'countershade'], prot: true, desc: '몸길이 절반이 꼬리인 상어. 긴 꼬리를 채찍처럼 휘둘러 작은 물고기를 기절시켜 잡아요. 필리핀 말라파스쿠아에서 이른 아침에 볼 수 있어요.', hint: '필리핀 바다, 이른 아침 청소 정거장 근처.' },
  { id: 'mandarinfish', ko: '만다린피시', en: 'Mandarinfish', sci: 'Synchiropus splendidus', tx: 'bony', r: 'u', at: ['taiwan_ph', 'sea_reef', 'gbr'], d: [1, 18], co: 'coastal', t: 'night', sz: [6, 1], sh: 'fusiform', col: ['#2E6BD0', '#F28A1E', 'stripes'], desc: '파랑과 주황의 화려한 무늬를 가진 작은 물고기. 해 질 녘에 산호 잔해 사이에서 짝을 지어 춤추듯 올라와요.', hint: '해가 진 뒤 산호 잔해 사이.' },
  // ───────── 동남아 산호초 ─────────
  { id: 'clown-triggerfish', ko: '피카소트리거피시', en: 'Clown triggerfish', sci: 'Balistoides conspicillum', tx: 'bony', r: 'u', at: ['sea_reef', 'gbr', 'maldives', 'red_sea', 'taiwan_ph'], d: [1, 75], co: 'coastal', sz: [35, 6], sh: 'compressed', col: ['#1A1F2E', '#F2E04A', 'spots'], desc: '검은 몸 아래쪽에 커다란 흰 점이 박힌 물고기. 입 주변이 노랗게 칠해져 있어 광대처럼 보여요.', hint: '산호초 바깥 비탈.' },
  { id: 'humphead-parrotfish', ko: '혹등비늘돔', en: 'Bumphead parrotfish', sci: 'Bolbometopon muricatum', tx: 'bony', r: 'r', at: ['sea_reef', 'gbr', 'red_sea', 'maldives'], d: [1, 30], co: 'coastal', t: 'day', sz: [110, 15], sh: 'compressed', col: ['#4E7A6A', '#A8C9B4', 'plain'], school: true, desc: '이마에 혹이 솟은 가장 큰 비늘돔. 산호를 부숴 먹고 고운 모래로 배출해서 산호섬의 하얀 모래를 만들어요.', hint: '산호초 위를 무리 지어 다니며 쿵쿵 산호를 깨는 소리.' },
  { id: 'banded-sea-krait', ko: '넓은띠큰바다뱀', en: 'Banded sea krait', sci: 'Laticauda colubrina', tx: 'reptile', r: 'u', at: ['sea_reef', 'taiwan_ph', 'gbr'], d: [0, 30], co: 'coastal', sz: [100, 20], sh: 'eel', col: ['#9EB3C9', '#1A1A1A', 'bands'], desc: '푸른 몸에 검은 고리 무늬가 있는 바다뱀. 독이 강하지만 성격은 온순해요. 알을 낳으러 육지로 올라와요.', hint: '산호초 바위틈을 들락날락.' },
  { id: 'pygmy-seahorse', ko: '피그미해마', en: "Bargibant's pygmy seahorse", sci: 'Hippocampus bargibanti', tx: 'bony', r: 'r', at: ['sea_reef', 'taiwan_ph'], d: [10, 40], co: 'coastal', sz: [2, 0.4], sh: 'seahorse', col: ['#E8A0B0', '#C0506A', 'spots'], desc: '쌀알만 한 해마. 사는 부채산호와 색과 돌기 모양이 똑같아서 전문가도 찾기 힘들어요.', hint: '부채산호를 아주 자세히 들여다봐요.' },
  { id: 'cuttlefish-flamboyant', ko: '플랑보얀트갑오징어', en: 'Flamboyant cuttlefish', sci: 'Metasepia pfefferi', tx: 'cephalopod', r: 'r', at: ['sea_reef', 'gbr'], d: [3, 86], co: 'coastal', t: 'day', sz: [7, 1.5], sh: 'squid', col: ['#5A3A2A', '#F2C94A', 'glow'], desc: '보라·노랑·빨강으로 깜빡이는 작은 갑오징어. 헤엄치기보다 바닥을 걷듯 다녀요. 화려한 색은 독이 있다는 경고예요.', hint: '모래 바닥을 걸어 다니는 무지갯빛.' },
  { id: 'blue-ringed-octopus', ko: '파란고리문어', en: 'Greater blue-ringed octopus', sci: 'Hapalochlaena lunulata', tx: 'cephalopod', r: 'r', at: ['sea_reef', 'gbr', 'taiwan_ph', 'japan'], d: [0, 20], co: 'coastal', sz: [10, 2], sh: 'octopus', col: ['#C9A64A', '#2A7AFF', 'spots'], desc: '골프공만 한 작은 문어지만 맹독(테트로도톡신)이 있어요. 놀라면 몸의 파란 고리가 번쩍여요. 절대 만지면 안 돼요.', hint: '얕은 바위 웅덩이. 파란 고리가 번쩍이면 피하세요.' },
  // ───────── 호주 대보초 ─────────
  { id: 'clownfish', ko: '흰동가리', en: 'Clown anemonefish', sci: 'Amphiprion percula', tx: 'bony', r: 'c', at: ['gbr', 'sea_reef'], d: [1, 15], co: 'coastal', sz: [9, 1.5], sh: 'compressed', col: ['#F2741E', '#FFFFFF', 'bands'], desc: '주황 몸에 검은 테두리 흰 띠 세 줄. 독이 있는 말미잘 속에 살며 말미잘과 서로 도와요. 무리의 가장 큰 개체가 암컷이 돼요.', hint: '대보초의 말미잘 속을 들여다봐요.' },
  { id: 'blue-tang', ko: '블루탱', en: 'Palette surgeonfish', sci: 'Paracanthurus hepatus', tx: 'bony', r: 'c', at: ['gbr', 'sea_reef', 'indian', 'maldives'], d: [2, 40], co: 'coastal', sz: [25, 4], sh: 'compressed', col: ['#2756D8', '#F2D21E', 'stripes'], school: true, desc: '선명한 파란 몸에 노란 꼬리. 꼬리 옆에 칼처럼 날카로운 가시가 숨어 있어서 "외과의사 물고기" 무리라고 불려요.', hint: '물살이 있는 산호초 위.' },
  { id: 'green-turtle-gbr', ko: '푸른바다거북', en: 'Green sea turtle', sci: 'Chelonia mydas', tx: 'reptile', r: 'u', at: ['gbr', 'sea_reef', 'maldives', 'red_sea', 'caribbean', 'taiwan_ph', 'jeju'], d: [0, 40], co: 'coastal', sz: [100, 12], sh: 'turtle', col: ['#6A7A4A', '#C9B98A', 'spots'], desc: '지방이 초록빛이라 이름이 붙은 바다거북. 어른이 되면 해초를 뜯어 먹는 초식동물이에요. 태어난 해변으로 돌아와 알을 낳아요.', hint: '해초밭과 산호초 근처에서 숨 쉬러 올라와요.' },
  { id: 'giant-clam', ko: '대왕조개', en: 'Giant clam', sci: 'Tridacna gigas', tx: 'invertebrate', r: 'u', at: ['gbr', 'sea_reef'], d: [1, 20], co: 'coastal', sz: [100, 20], sh: 'puffer', col: ['#2A6A9A', '#7AE0C9', 'spots'], desc: '1m가 넘게 자라는 가장 큰 조개. 외투막 속 조류가 햇빛으로 만든 양분을 나눠 받아 살아요. 100년 넘게 살기도 해요.', hint: '햇빛이 잘 드는 얕은 산호초 바닥.' },
  { id: 'dugong', ko: '듀공', en: 'Dugong', sci: 'Dugong dugon', tx: 'mammal', r: 'rare', at: ['gbr', 'red_sea', 'sea_reef'], d: [1, 20], co: 'coastal', t: 'day', sz: [270, 25], sh: 'seal', col: ['#9A8A7A', '#C9BBAA', 'plain'], desc: '해초만 먹는 바다의 소. 꼬리가 고래처럼 갈라져 있어요. 인어 전설의 주인공으로 꼽히기도 해요.', hint: '얕은 해초밭에서 풀을 뜯어요.' },
  { id: 'maori-wrasse', ko: '나폴레옹피시', en: 'Humphead wrasse', sci: 'Cheilinus undulatus', tx: 'bony', r: 'r', at: ['gbr', 'red_sea', 'maldives', 'sea_reef'], d: [2, 60], co: 'coastal', t: 'day', sz: [150, 25], sh: 'compressed', col: ['#2E8A7A', '#9AE0C9', 'stripes'], prot: true, desc: '이마가 불룩한 거대한 놀래기. 호기심이 많아 다이버에게 다가와요. 남획으로 줄어들어 보호받는 종이에요.', hint: '산호초 비탈에서 다가오는 거대한 초록 물고기.' },
  // ───────── 호주 남부 ─────────
  { id: 'leafy-seadragon', ko: '나뭇잎해룡', en: 'Leafy seadragon', sci: 'Phycodurus eques', tx: 'bony', r: 'r', at: ['au_south'], d: [4, 30], co: 'coastal', sz: [30, 4], sh: 'seahorse', col: ['#B8A040', '#7A9A3A', 'stripes'], desc: '온몸에 해조 잎 같은 돌기가 달린 해마의 친척. 해조 숲에서 떠다니면 정말 해조처럼 보여요. 남호주의 상징이에요.', hint: '남호주 해조 숲을 천천히 살펴봐요.' },
  { id: 'great-white', ko: '백상아리', en: 'Great white shark', sci: 'Carcharodon carcharias', tx: 'cartilaginous', r: 'rare', at: ['au_south', 's_africa', 'california', 'mediterranean'], d: [0, 250], co: 'both', sz: [450, 60], sh: 'shark', col: ['#6A7480', '#EDEDED', 'countershade'], prot: true, desc: '가장 큰 육식성 어류. 물범이 많은 차가운 바다를 돌아다녀요. 무서운 이미지와 달리 사람을 일부러 노리지 않아요.', hint: '물범이 사는 차가운 바다.' },
  { id: 'australian-sea-lion', ko: '호주바다사자', en: 'Australian sea lion', sci: 'Neophoca cinerea', tx: 'mammal', r: 'u', at: ['au_south'], d: [0, 100], co: 'coastal', sz: [200, 25], sh: 'seal', col: ['#9A8466', '#D9CBB0', 'countershade'], desc: '호주에만 사는 바다사자. 장난기가 많아 다이버 주위를 빙빙 돌며 놀아요. 멸종위기종이에요.', hint: '남호주 섬 근처에서 장난을 걸어와요.' },
  // ───────── 하와이 ─────────
  { id: 'hawaiian-green-turtle', ko: '하와이바다거북(호누)', en: 'Hawaiian green sea turtle', sci: 'Chelonia mydas', tx: 'reptile', r: 'c', at: ['hawaii'], d: [0, 40], co: 'coastal', sz: [95, 12], sh: 'turtle', col: ['#5A6A3A', '#BBA97A', 'spots'], desc: '하와이 말로 "호누". 해변에 올라와 햇볕을 쬐는 독특한 습성이 있어요. 보호 덕분에 개체 수가 많이 회복됐어요.', hint: '하와이 해안, 바위 근처에서 쉬고 있어요.' },
  { id: 'humpback-hawaii', ko: '혹등고래', en: 'Humpback whale', sci: 'Megaptera novaeangliae', tx: 'mammal', r: 'rare', at: ['hawaii'], d: [0, 200], co: 'both', sz: [1400, 150], sh: 'whale', col: ['#2E3440', '#E6E8EA', 'spots'], months: [12, 1, 2, 3, 4], desc: '긴 가슴지느러미와 노래로 유명한 고래. 여름엔 알래스카에서 먹고, 겨울(12~4월)엔 하와이 따뜻한 바다로 와서 새끼를 낳아요.', hint: '겨울에서 봄, 하와이 섬 사이 바다에서 노랫소리가.' },
  { id: 'reef-triggerfish', ko: '후무후무누쿠누쿠아푸아아', en: 'Reef triggerfish', sci: 'Rhinecanthus rectangulus', tx: 'bony', r: 'c', at: ['hawaii', 'indian', 'red_sea'], d: [0, 20], co: 'coastal', sz: [22, 3], sh: 'compressed', col: ['#C9B79A', '#1A1A1A', 'stripes'], desc: '하와이 주의 물고기. 이름은 "돼지 같은 주둥이의 납작한 물고기"라는 뜻이에요. 놀라면 꿀꿀 소리를 내요.', hint: '하와이 얕은 산호초. 이름을 끝까지 불러 보세요.' },
  { id: 'hawaiian-monk-seal', ko: '하와이몽크물범', en: 'Hawaiian monk seal', sci: 'Neomonachus schauinslandi', tx: 'mammal', r: 'rare', at: ['hawaii'], d: [0, 100], co: 'coastal', sz: [220, 20], sh: 'seal', col: ['#7A7A72', '#C9C6BA', 'countershade'], desc: '하와이에만 사는 열대 물범. 1,600마리 정도만 남은 멸종위기종이에요. 해변에서 쉬고 있으면 멀리서 지켜봐 주세요.', hint: '하와이 북서쪽 외딴 섬 해변.' },
  { id: 'spinner-dolphin', ko: '긴부리돌고래', en: 'Spinner dolphin', sci: 'Stenella longirostris', tx: 'mammal', r: 'u', at: ['hawaii', 'red_sea', 'maldives', 'tropics'], d: [0, 100], co: 'both', t: 'day', sz: [190, 15], sh: 'dolphin', col: ['#5A6470', '#D9DCE0', 'countershade'], school: true, lat: [-30, 30], desc: '물 위로 뛰어올라 몸을 여러 바퀴 돌리는 돌고래. 낮에는 만에서 쉬고 밤에 먼바다로 사냥을 나가요.', hint: '열대 바다의 만, 낮에 물 위로 빙글빙글.' },
  // ───────── 캘리포니아 ─────────
  { id: 'garibaldi', ko: '가리발디', en: 'Garibaldi', sci: 'Hypsypops rubicundus', tx: 'bony', r: 'c', at: ['california'], d: [1, 30], co: 'coastal', sz: [25, 4], sh: 'compressed', col: ['#F2701E', '#FF9A4A', 'plain'], desc: '온몸이 선명한 주황색인 자리돔. 캘리포니아 주의 바다 물고기로 지정되어 보호받아요. 자기 영역을 용감하게 지켜요.', hint: '캘리포니아 켈프 숲의 주황색 점.' },
  { id: 'sea-otter', ko: '해달', en: 'Sea otter', sci: 'Enhydra lutris', tx: 'mammal', r: 'u', at: ['california', 'japan'], d: [0, 20], co: 'coastal', lat: [33, 60], sz: [130, 12], sh: 'seal', col: ['#5A4030', '#C9B090', 'plain'], desc: '배 위에 돌을 올려 조개를 깨 먹는 해양 포유류. 잘 때는 떠내려가지 않게 켈프를 몸에 감아요. 성게를 먹어 켈프 숲을 지켜요.', hint: '켈프 숲 위에 누워 둥둥 떠 있어요.' },
  { id: 'california-sea-lion', ko: '캘리포니아바다사자', en: 'California sea lion', sci: 'Zalophus californianus', tx: 'mammal', r: 'c', at: ['california'], d: [0, 200], co: 'coastal', sz: [220, 25], sh: 'seal', col: ['#6A5034', '#A88A60', 'plain'], desc: '귀가 밖으로 나와 있고 앞지느러미로 걸을 수 있는 바다사자. 시끄럽게 짖으며 부두 위에 무리 지어 누워 있어요.', hint: '항구 부두 근처에서 짖는 소리.' },
  { id: 'gray-whale', ko: '귀신고래', en: 'Gray whale', sci: 'Eschrichtius robustus', tx: 'mammal', r: 'rare', at: ['california', 'japan', 'kr_east'], d: [0, 120], co: 'coastal', sz: [1300, 120], sh: 'whale', col: ['#6A6E70', '#C9CBC8', 'spots'], months: [12, 1, 2, 3, 4], desc: '따개비와 흰 반점으로 얼룩덜룩한 고래. 겨울엔 멕시코 바하 캘리포니아 석호에서 새끼를 낳아요. 옛날엔 우리 동해(울산 앞바다)에도 다녀갔어요.', hint: '겨울, 북미 서해안을 따라 남쪽으로.' },
  { id: 'grunion', ko: '그루니온', en: 'California grunion', sci: 'Leuresthes tenuis', tx: 'bony', r: 'r', at: ['california'], d: [0, 15], co: 'coastal', t: 'night', moon: 'full', months: [3, 4, 5, 6, 7, 8], sz: [15, 2], sh: 'fusiform', col: ['#8AA0A8', '#E8EEF0', 'stripes'], school: true, desc: '보름달 직후 밤, 파도를 타고 모래사장 위로 올라와 알을 낳는 신기한 물고기. 다음 보름 사리 때 알이 파도에 씻겨 부화해요.', hint: '봄·여름 보름달 밤, 캘리포니아 모래사장 파도 끝.' },
  { id: 'kelp-bass', ko: '켈프배스', en: 'Kelp bass', sci: 'Paralabrax clathratus', tx: 'bony', r: 'c', at: ['california'], d: [2, 60], co: 'coastal', sz: [45, 8], sh: 'fusiform', col: ['#6A6A4A', '#C9C29A', 'spots'], desc: '켈프 숲에 사는 농어. 숲 속 그늘에 숨어 있다가 작은 물고기를 덮쳐요.', hint: '켈프 숲 중간층.' },
  // ───────── 카리브해 ─────────
  { id: 'queen-angelfish', ko: '퀸엔젤피시', en: 'Queen angelfish', sci: 'Holacanthus ciliaris', tx: 'bony', r: 'u', at: ['caribbean'], d: [1, 70], co: 'coastal', sz: [35, 6], sh: 'compressed', col: ['#2A9AD8', '#F2D21E', 'gradient'], desc: '이마에 파란 점으로 된 "왕관"이 있는 엔젤피시. 파랑과 노랑이 어우러진 카리브해 산호초의 보석이에요.', hint: '카리브해 산호초, 이마의 왕관을 찾아봐요.' },
  { id: 'spotted-eagle-ray', ko: '점박이매가오리', en: 'Spotted eagle ray', sci: 'Aetobatus narinari', tx: 'cartilaginous', r: 'u', at: ['caribbean', 'hawaii', 'red_sea', 'maldives', 'sea_reef'], d: [1, 80], co: 'both', sz: [200, 30], sh: 'ray', col: ['#2A2E3A', '#F2F2F2', 'spots'], desc: '검은 등에 흰 점이 가득한 가오리. 새처럼 날개를 펄럭이며 헤엄치고 때로 물 위로 뛰어올라요.', hint: '모래 바닥 위를 날아가듯.' },
  { id: 'caribbean-reef-squid', ko: '카리브리프오징어', en: 'Caribbean reef squid', sci: 'Sepioteuthis sepioidea', tx: 'cephalopod', r: 'c', at: ['caribbean'], d: [0, 20], co: 'coastal', sz: [20, 3], sh: 'squid', col: ['#A89070', '#4AB0D0', 'spots'], school: true, desc: '줄지어 떠 있는 작은 오징어 무리. 피부색을 바꿔 서로 신호를 주고받아요.', hint: '카리브해 얕은 산호초 위에 줄지어.' },
  { id: 'west-indian-manatee', ko: '서인도매너티', en: 'West Indian manatee', sci: 'Trichechus manatus', tx: 'mammal', r: 'rare', at: ['caribbean'], d: [0, 10], co: 'coastal', sz: [320, 30], sh: 'seal', col: ['#8A8478', '#B9B2A2', 'plain'], desc: '둥근 주걱 꼬리를 가진 느긋한 초식동물. 따뜻한 얕은 물에서 해초를 먹으며 천천히 지내요. 배와 부딪히는 사고로 위협받아요.', hint: '따뜻하고 얕은 만, 아주 천천히 움직여요.' },
  { id: 'lionfish', ko: '쏠배감펭', en: 'Red lionfish', sci: 'Pterois volitans', tx: 'bony', r: 'c', at: ['caribbean', 'sea_reef', 'taiwan_ph', 'gbr', 'red_sea'], d: [1, 80], co: 'coastal', sz: [30, 5], sh: 'compressed', col: ['#C0402A', '#F2EDE0', 'bands'], desc: '깃털 같은 독가시 지느러미를 펼친 물고기. 원래 인도-태평양에 살지만 카리브해에 퍼져 토종 물고기를 위협하는 침입종이 됐어요.', hint: '산호초 그늘에서 지느러미를 활짝.' },
  { id: 'hawksbill', ko: '매부리바다거북', en: 'Hawksbill sea turtle', sci: 'Eretmochelys imbricata', tx: 'reptile', r: 'rare', at: ['caribbean', 'red_sea', 'maldives', 'sea_reef', 'gbr'], d: [0, 50], co: 'coastal', sz: [85, 10], sh: 'turtle', col: ['#7A4A2A', '#E0B060', 'spots'], desc: '매 부리처럼 뾰족한 입으로 해면을 먹는 바다거북. 아름다운 등껍질(대모갑) 때문에 남획되어 위급(CR) 종이 됐어요.', hint: '산호초 틈에 입을 넣고 먹이를 찾아요.' },
  // ───────── 지중해 ─────────
  { id: 'mediterranean-moray', ko: '지중해곰치', en: 'Mediterranean moray', sci: 'Muraena helena', tx: 'bony', r: 'c', at: ['mediterranean'], d: [1, 80], co: 'coastal', t: 'night', sz: [100, 20], sh: 'eel', col: ['#4A3A2A', '#E0C060', 'spots'], desc: '노란 점무늬 곰치. 낮에는 바위 구멍에 숨어 입을 벌렸다 닫으며 숨 쉬고, 밤에 사냥하러 나와요.', hint: '지중해 바위 구멍, 밤에 나와요.' },
  { id: 'dusky-grouper', ko: '능성어(지중해)', en: 'Dusky grouper', sci: 'Epinephelus marginatus', tx: 'bony', r: 'u', at: ['mediterranean', 's_africa'], d: [5, 200], co: 'coastal', sz: [90, 15], sh: 'fusiform', col: ['#5A4A3A', '#C9B08A', 'spots'], desc: '두툼한 입술의 커다란 바리과 물고기. 모두 암컷으로 태어나 자라면서 수컷이 돼요. 해양보호구역에서 다시 늘어나고 있어요.', hint: '바위 동굴 입구를 지키고 있어요.' },
  { id: 'mauve-stinger', ko: '야광원양해파리', en: 'Mauve stinger', sci: 'Pelagia noctiluca', tx: 'cnidarian', r: 'u', at: ['mediterranean', 'n_atlantic', 'kr_south', 'japan'], d: [0, 100], co: 'both', t: 'night', sz: [8, 2], sh: 'jelly', col: ['#B060C0', '#6FE8FF', 'glow'], glow: true, school: true, desc: '건드리면 푸르게 빛나는 해파리. 학명 noctiluca는 "밤의 빛"이라는 뜻이에요. 쏘이면 아프니 보기만 하세요.', hint: '밤바다에서 푸르게 깜빡이는 작은 우산.' },
  { id: 'loggerhead', ko: '붉은바다거북', en: 'Loggerhead sea turtle', sci: 'Caretta caretta', tx: 'reptile', r: 'u', at: ['mediterranean', 'japan', 'caribbean', 'gbr', 'jeju'], d: [0, 200], co: 'both', sz: [95, 12], sh: 'turtle', col: ['#8A4A2A', '#E0B07A', 'plain'], desc: '머리가 크고 턱이 강해서 소라와 게를 깨 먹는 바다거북. 그리스·일본 해변에 알을 낳아요.', hint: '지중해 따뜻한 바다, 그리스 해변 근처.' },
  { id: 'octopus-common', ko: '참문어', en: 'Common octopus', sci: 'Octopus vulgaris', tx: 'cephalopod', r: 'c', at: ['mediterranean', 'n_atlantic', 's_africa', 'caribbean', 'kr_south', 'jeju'], d: [0, 150], co: 'coastal', t: 'night', sz: [60, 15], sh: 'octopus', col: ['#9A5A3A', '#E0A07A', 'spots'], desc: '머리가 좋기로 유명한 문어. 병뚜껑을 열고 미로를 풀어요. 피부의 색소세포로 순식간에 바위색이 돼요.', hint: '밤, 바위 틈에서 슬그머니.' },
  { id: 'bluefin-atlantic', ko: '대서양참다랑어', en: 'Atlantic bluefin tuna', sci: 'Thunnus thynnus', tx: 'bony', r: 'rare', at: ['mediterranean', 'n_atlantic'], d: [0, 500], co: 'offshore', sz: [200, 40], sh: 'fusiform', col: ['#1A2E5A', '#C9D4DE', 'countershade'], school: true, months: [5, 6, 7], desc: '3m 넘게 자라는 거대한 다랑어. 봄과 초여름에 지중해로 들어와 알을 낳아요. 한때 남획으로 급감했다가 관리로 회복 중이에요.', hint: '초여름, 지중해 먼바다.' },
  // ───────── 북대서양 ─────────
  { id: 'atlantic-puffin', ko: '대서양퍼핀', en: 'Atlantic puffin', sci: 'Fratercula arctica', tx: 'bird', r: 'u', at: ['n_atlantic'], d: [0, 60], co: 'both', t: 'day', months: [4, 5, 6, 7, 8], lat: [50, 72], sz: [30, 3], sh: 'penguin', col: ['#1A1A1A', '#F27A1E', 'countershade'], desc: '알록달록한 부리를 가진 바닷새. 날개로 물속을 날 듯 헤엄쳐 까나리를 한 번에 여러 마리 물어 와요.', hint: '여름, 북대서양 섬 근처 바다에서 잠수해요.' },
  { id: 'atlantic-cod', ko: '대서양대구', en: 'Atlantic cod', sci: 'Gadus morhua', tx: 'bony', r: 'c', at: ['n_atlantic', 'arctic'], d: [10, 600], co: 'both', sz: [80, 15], sh: 'fusiform', col: ['#7A6A4A', '#D9CDA8', 'spots'], school: true, desc: '턱 아래 수염이 하나 있는 대구. 바이킹 시대부터 유럽을 먹여 살렸지만 1990년대 남획으로 캐나다 어장이 무너졌어요.', hint: '북대서양 차가운 바닥 근처.' },
  { id: 'atlantic-herring', ko: '대서양청어', en: 'Atlantic herring', sci: 'Clupea harengus', tx: 'bony', r: 'c', at: ['n_atlantic'], d: [0, 200], co: 'both', sz: [30, 4], sh: 'fusiform', col: ['#3A6A8A', '#E8EEF0', 'countershade'], school: true, desc: '수십억 마리가 큰 무리를 이루는 은빛 물고기. 고래와 바닷새, 대구 모두의 중요한 먹이예요.', hint: '북대서양 위쪽을 휩쓰는 은빛 물결.' },
  { id: 'basking-shark', ko: '돌묵상어', en: 'Basking shark', sci: 'Cetorhinus maximus', tx: 'cartilaginous', r: 'rare', at: ['n_atlantic', 'mediterranean', 'japan', 'kr_east'], d: [0, 200], co: 'both', months: [5, 6, 7, 8, 9], sz: [800, 100], sh: 'shark', col: ['#4A4E54', '#9A9EA2', 'plain'], prot: true, desc: '두 번째로 큰 물고기. 입을 크게 벌리고 천천히 헤엄치며 플랑크톤을 걸러 먹어요. 크지만 온순해요.', hint: '여름, 수면 가까이 입을 쩍 벌리고.' },
  { id: 'orca', ko: '범고래', en: 'Orca', sci: 'Orcinus orca', tx: 'mammal', r: 'rare', at: ['n_atlantic', 'california', 's_ocean', 'arctic', 'japan', 'world'], d: [0, 300], co: 'both', sz: [700, 80], sh: 'dolphin', col: ['#111111', '#F4F4F4', 'countershade'], school: true, desc: '가장 큰 돌고래. 가족 무리마다 고유한 "사투리"와 사냥법을 대대로 물려줘요. 바다 먹이사슬의 꼭대기예요.', hint: '차가운 바다에서 검고 높은 등지느러미.' },
  { id: 'harbor-seal', ko: '잔점박이물범', en: 'Harbor seal', sci: 'Phoca vitulina', tx: 'mammal', r: 'u', at: ['n_atlantic', 'california', 'japan'], d: [0, 80], co: 'coastal', lat: [30, 72], sz: [160, 15], sh: 'seal', col: ['#8A8678', '#3A3630', 'spots'], desc: '항구와 하구 모래톱에서 쉬는 물범. 동그란 눈으로 물 밖을 빼꼼 내다보곤 해요.', hint: '조용한 만과 하구 모래톱 근처.' },
  { id: 'lions-mane', ko: '사자갈기해파리', en: "Lion's mane jellyfish", sci: 'Cyanea capillata', tx: 'cnidarian', r: 'u', at: ['n_atlantic', 'arctic', 'kr_east', 'japan'], d: [0, 40], co: 'both', months: [5, 6, 7, 8, 9], lat: [35, 80], sz: [100, 40], sh: 'jelly', col: ['#C0502A', '#F2B07A', 'plain'], desc: '촉수가 30m 넘게 늘어지기도 하는 가장 큰 해파리. 사자 갈기처럼 붉은 촉수가 풍성해요. 찬물을 좋아해요.', hint: '여름, 차가운 바다 위쪽에 늘어진 붉은 갈기.' },
  { id: 'portuguese-man-o-war', ko: '작은부레관해파리', en: "Portuguese man o' war", sci: 'Physalia physalis', tx: 'cnidarian', r: 'rare', at: ['n_atlantic', 'caribbean', 'tropics'], d: [0, 2], co: 'both', weather: 'afterStorm', sz: [25, 5], sh: 'jelly', col: ['#8A7AE0', '#3A6AF2', 'gradient'], school: true, desc: '푸른 풍선 같은 공기주머니로 수면에 떠다니는 군체 생물. 바람이 센 폭풍 뒤에 해안으로 대량으로 밀려와요. 강한 독이 있어요.', hint: '폭풍이 지나간 뒤, 수면 위 보랏빛 풍선.' },
  { id: 'atlantic-wolffish', ko: '이리치', en: 'Atlantic wolffish', sci: 'Anarhichas lupus', tx: 'bony', r: 'u', at: ['n_atlantic', 'arctic'], d: [20, 500], co: 'both', sz: [100, 15], sh: 'eel', col: ['#6A6E78', '#3A3E48', 'bands'], desc: '튼튼한 송곳니로 성게와 조개를 깨 먹는 물고기. 피에 부동 단백질이 있어 아주 찬물에서도 얼지 않아요.', hint: '북쪽 바다 바위 바닥의 굴.' },
  { id: 'northern-gannet', ko: '북방가넷', en: 'Northern gannet', sci: 'Morus bassanus', tx: 'bird', r: 'u', at: ['n_atlantic'], d: [0, 20], co: 'both', t: 'day', sz: [95, 6], sh: 'penguin', col: ['#F4F4F0', '#E0C070', 'plain'], desc: '하늘 30m 높이에서 시속 100km로 물속에 내리꽂혀 물고기를 잡는 바닷새. 몸 속 공기주머니가 충격을 줄여 줘요.', hint: '북대서양, 위에서 물속으로 꽂혀 들어와요.' },
  // ───────── 남아프리카 ─────────
  { id: 'african-penguin', ko: '아프리카펭귄', en: 'African penguin', sci: 'Spheniscus demersus', tx: 'bird', r: 'u', at: ['s_africa'], d: [0, 60], co: 'coastal', sz: [65, 5], sh: 'penguin', col: ['#1A1A1A', '#F4F4F4', 'countershade'], desc: '아프리카에 사는 유일한 펭귄. 당나귀처럼 우는 소리 때문에 "자카스 펭귄"이라고도 해요. 위급(CR) 종이에요.', hint: '케이프타운 근처 바위 해변.' },
  { id: 'sardine-run', ko: '정어리 대이동', en: 'Sardine run', sci: 'Sardinops sagax', tx: 'bony', r: 'rare', at: ['s_africa'], d: [0, 40], co: 'coastal', months: [12, 1], sz: [20, 3], sh: 'fusiform', col: ['#4A7A9A', '#E8F0F4', 'countershade'], school: true, desc: '남반구 겨울(6~7월), 수십억 마리 정어리가 남아공 동해안을 따라 북상해요. 돌고래·상어·가넷이 몰려드는 "바다의 대이동"이에요.', hint: '남반구 겨울, 남아공 동쪽 해안.' },
  { id: 'cape-fur-seal', ko: '남아프리카물개', en: 'Cape fur seal', sci: 'Arctocephalus pusillus', tx: 'mammal', r: 'c', at: ['s_africa', 'au_south'], d: [0, 200], co: 'coastal', sz: [190, 20], sh: 'seal', col: ['#5A4A3A', '#9A8A70', 'plain'], school: true, desc: '빽빽한 털을 가진 물개. 큰 섬에 수만 마리가 모여 살고, 백상아리의 주된 먹이이기도 해요.', hint: '남아공 섬 주변에서 무리 지어 놀아요.' },
  { id: 'coelacanth', ko: '실러캔스', en: 'West Indian Ocean coelacanth', sci: 'Latimeria chalumnae', tx: 'bony', r: 'l', at: ['s_africa', 'indian'], d: [100, 400], co: 'offshore', t: 'day', lat: [-30, -5], sz: [180, 20], sh: 'fusiform', col: ['#2A3A6A', '#E0E4F0', 'spots'], prot: true, desc: '6,600만 년 전에 멸종한 줄 알았다가 1938년 남아공에서 다시 발견된 "살아 있는 화석". 다리처럼 생긴 지느러미를 번갈아 움직여요. 낮에는 깊은 동굴에서 쉬어요.', hint: '남아프리카·코모로의 깊은 동굴 벽. 아주 드물어요.' },
  { id: 'ragged-tooth', ko: '모래뱀상어', en: 'Sand tiger shark', sci: 'Carcharias taurus', tx: 'cartilaginous', r: 'u', at: ['s_africa', 'au_south', 'n_atlantic', 'japan'], d: [5, 190], co: 'coastal', sz: [250, 30], sh: 'shark', col: ['#8A7A5A', '#E0D8C0', 'spots'], prot: true, desc: '이빨이 밖으로 삐죽 나와 무섭게 생겼지만 순한 상어. 수면에서 공기를 삼켜 부력을 조절해 물속에 가만히 떠 있어요.', hint: '해안 동굴과 난파선 근처에 가만히 떠 있어요.' },
  // ───────── 홍해 ─────────
  { id: 'red-sea-anthias', ko: '바다금붕어', en: 'Sea goldie', sci: 'Pseudanthias squamipinnis', tx: 'bony', r: 'c', at: ['red_sea', 'maldives', 'sea_reef', 'gbr', 'indian'], d: [1, 35], co: 'coastal', sz: [12, 2], sh: 'compressed', col: ['#F27A2A', '#C050C0', 'gradient'], school: true, desc: '주황빛 작은 물고기가 산호 위에 구름처럼 떠 있어요. 무리의 수컷이 사라지면 암컷 하나가 수컷으로 바뀌어요.', hint: '산호 꼭대기 위의 주황 구름.' },
  { id: 'napoleon-red', ko: '홍해나비고기', en: 'Red Sea racoon butterflyfish', sci: 'Chaetodon fasciatus', tx: 'bony', r: 'c', at: ['red_sea'], d: [1, 25], co: 'coastal', sz: [20, 3], sh: 'compressed', col: ['#F2C21E', '#1A1A1A', 'stripes'], desc: '노란 몸에 검은 눈띠가 있어 너구리처럼 보이는 나비고기. 홍해에서만 볼 수 있어요.', hint: '홍해 산호초에서 짝 지어 다녀요.' },
  { id: 'oceanic-whitetip', ko: '장완흉상어', en: 'Oceanic whitetip shark', sci: 'Carcharhinus longimanus', tx: 'cartilaginous', r: 'rare', at: ['red_sea', 'caribbean', 'tropics'], d: [0, 150], co: 'offshore', sz: [270, 30], sh: 'shark', col: ['#6A6E70', '#F4F4F4', 'countershade'], prot: true, desc: '지느러미 끝이 하얗고 가슴지느러미가 아주 긴 외양 상어. 상어 지느러미 남획으로 크게 줄어든 위급(CR) 종이에요.', hint: '홍해와 열대의 먼바다, 수면 가까이.' },
  { id: 'blue-spotted-ray', ko: '파란점가오리', en: 'Bluespotted ribbontail ray', sci: 'Taeniura lymma', tx: 'cartilaginous', r: 'c', at: ['red_sea', 'maldives', 'sea_reef', 'gbr'], d: [1, 30], co: 'coastal', sz: [35, 6], sh: 'ray', col: ['#9A8A5A', '#2A8AF2', 'spots'], desc: '갈색 몸에 선명한 파란 점이 박힌 작은 가오리. 산호 밑 모래에 숨어 있다가 밀물 때 나와요.', hint: '산호 밑 모래에서 파란 점이 반짝.' },
  // ───────── 몰디브·인도양 ─────────
  { id: 'whale-shark', ko: '고래상어', en: 'Whale shark', sci: 'Rhincodon typus', tx: 'cartilaginous', r: 'l', at: ['maldives', 'taiwan_ph', 'red_sea', 'indian'], d: [0, 100], co: 'both', t: 'day', sz: [1000, 150], sh: 'shark', col: ['#3A4E66', '#F2F2EA', 'spots'], prot: true, desc: '세상에서 가장 큰 물고기. 버스만 한 몸으로 입을 벌리고 플랑크톤을 걸러 먹는 온순한 거인이에요. 몰디브 남아리 환초에서는 1년 내내 볼 수 있어요.', hint: '몰디브 남쪽 환초 바깥, 낮에 수면 가까이.' },
  { id: 'reef-manta', ko: '쥐가오리(리프만타)', en: 'Reef manta ray', sci: 'Mobula alfredi', tx: 'cartilaginous', r: 'rare', at: ['maldives', 'gbr', 'hawaii', 'red_sea', 'sea_reef'], d: [0, 120], co: 'both', sz: [350, 50], sh: 'ray', col: ['#1A1E26', '#F2F2F2', 'countershade'], prot: true, months: [5, 6, 7, 8, 9, 10, 11], desc: '날개폭 3~5m의 거대한 가오리. 뇌가 커서 거울 속 자신을 알아본다는 연구도 있어요. 몰디브 하니파루 만에서는 우기에 수백 마리가 모여요.', hint: '몰디브 우기, 플랑크톤이 많은 만.' },
  { id: 'oriental-sweetlips', ko: '줄무늬어름돔', en: 'Oriental sweetlips', sci: 'Plectorhinchus vittatus', tx: 'bony', r: 'c', at: ['maldives', 'indian', 'sea_reef', 'gbr'], d: [2, 25], co: 'coastal', sz: [50, 8], sh: 'compressed', col: ['#F4F0E0', '#1A1A1A', 'stripes'], school: true, desc: '흰 몸에 검은 줄, 두툼한 노란 입술의 물고기. 낮에는 산호 아래에 모여 쉬어요.', hint: '산호 그늘에 줄지어 쉬어요.' },
  { id: 'moorish-idol', ko: '깃대돔', en: 'Moorish idol', sci: 'Zanclus cornutus', tx: 'bony', r: 'c', at: ['maldives', 'indian', 'sea_reef', 'gbr', 'hawaii', 'taiwan_ph', 'red_sea'], d: [3, 180], co: 'coastal', sz: [18, 3], sh: 'compressed', col: ['#F2E0A0', '#1A1A1A', 'bands'], desc: '등지느러미가 깃발처럼 길게 늘어진 물고기. 흑·백·노랑 띠가 선명해서 산호초를 대표하는 얼굴이에요.', hint: '산호초 어디서나 깃발을 휘날려요.' },
  { id: 'napoleon-snapper', ko: '파란줄도미', en: 'Bluestripe snapper', sci: 'Lutjanus kasmira', tx: 'bony', r: 'c', at: ['maldives', 'indian', 'red_sea', 'sea_reef', 'hawaii'], d: [3, 150], co: 'coastal', sz: [30, 4], sh: 'compressed', col: ['#F2C21E', '#2A8AF2', 'stripes'], school: true, desc: '노란 몸에 파란 줄 네 개가 지나가는 도미. 낮에는 큰 무리를 이뤄 산호초 위에 머물러요.', hint: '노란 물고기 떼 사이 파란 줄.' },
  { id: 'grey-reef-shark', ko: '회색암초상어', en: 'Grey reef shark', sci: 'Carcharhinus amblyrhynchos', tx: 'cartilaginous', r: 'u', at: ['maldives', 'indian', 'sea_reef', 'gbr', 'red_sea', 'hawaii'], d: [1, 280], co: 'both', sz: [170, 20], sh: 'shark', col: ['#7A7E84', '#F2F2F2', 'countershade'], prot: true, desc: '산호초 수로를 순찰하는 날렵한 상어. 위협을 느끼면 등을 굽히고 몸을 비트는 경고 행동을 해요.', hint: '환초의 물살 센 수로.' },
  // ───────── 남극해 ─────────
  { id: 'emperor-penguin', ko: '황제펭귄', en: 'Emperor penguin', sci: 'Aptenodytes forsteri', tx: 'bird', r: 'u', at: ['s_ocean'], d: [0, 500], co: 'both', sz: [115, 8], sh: 'penguin', col: ['#1A1A1A', '#F2C21E', 'countershade'], desc: '가장 큰 펭귄. 500m 넘게 잠수하고, 남극의 한겨울에 수컷이 발 위에 알을 올려 두 달 넘게 굶으며 품어요.', hint: '남극 얼음 가장자리에서 깊이 잠수해요.' },
  { id: 'adelie-penguin', ko: '아델리펭귄', en: 'Adélie penguin', sci: 'Pygoscelis adeliae', tx: 'bird', r: 'c', at: ['s_ocean'], d: [0, 170], co: 'both', sz: [70, 5], sh: 'penguin', col: ['#1A1A1A', '#F4F4F4', 'countershade'], school: true, desc: '눈 둘레에 흰 테가 있는 작고 씩씩한 펭귄. 돌멩이를 모아 둥지를 짓고, 이웃 둥지 돌을 몰래 훔치기도 해요.', hint: '남극 해안, 무리 지어 물속으로 뛰어들어요.' },
  { id: 'antarctic-krill', ko: '남극크릴', en: 'Antarctic krill', sci: 'Euphausia superba', tx: 'crustacean', r: 'c', at: ['s_ocean'], d: [0, 200], co: 'both', sz: [5, 1], sh: 'crustacean', col: ['#F2A08A', '#FF5A3A', 'glow'], school: true, glow: true, desc: '손가락 한 마디만 한 새우 같은 생물이지만 남극 바다 생태계 전체를 떠받쳐요. 모든 크릴의 무게를 합치면 지구에서 손꼽히게 많은 동물이에요.', hint: '남극 바다를 붉게 물들이는 큰 무리.' },
  { id: 'leopard-seal', ko: '표범물범', en: 'Leopard seal', sci: 'Hydrurga leptonyx', tx: 'mammal', r: 'rare', at: ['s_ocean'], d: [0, 80], co: 'both', sz: [320, 30], sh: 'seal', col: ['#5A5E64', '#C9CCD0', 'spots'], desc: '표범 같은 점무늬와 큰 입을 가진 남극의 사냥꾼. 펭귄을 사냥하지만 사진작가에게 펭귄을 "선물"하려 한 기록도 있어요.', hint: '펭귄 무리 근처 얼음 가장자리.' },
  { id: 'weddell-seal', ko: '웨들해물범', en: 'Weddell seal', sci: 'Leptonychotes weddellii', tx: 'mammal', r: 'u', at: ['s_ocean'], d: [0, 600], co: 'both', sz: [290, 25], sh: 'seal', col: ['#3A3E48', '#9AA0AA', 'spots'], desc: '가장 남쪽에 사는 포유류. 이빨로 얼음에 숨구멍을 갈아 내고, 한 번에 1시간 넘게 잠수해요.', hint: '두꺼운 해빙 아래 숨구멍 근처.' },
  { id: 'icefish', ko: '빙어(남극 얼음물고기)', en: 'Blackfin icefish', sci: 'Chaenocephalus aceratus', tx: 'bony', r: 'u', at: ['s_ocean'], d: [5, 770], co: 'both', sz: [60, 8], sh: 'fusiform', col: ['#C9D0D8', '#8A9AAA', 'plain'], desc: '피에 적혈구와 헤모글로빈이 없어 피가 투명한 물고기. 산소가 많이 녹는 아주 찬 남극 바다라서 가능한 일이에요.', hint: '남극 바다 바닥 근처, 투명한 피.' },
  { id: 'antarctic-toothfish', ko: '남극이빨고기', en: 'Antarctic toothfish', sci: 'Dissostichus mawsoni', tx: 'bony', r: 'rare', at: ['s_ocean'], d: [100, 2200], co: 'offshore', sz: [150, 25], sh: 'fusiform', col: ['#4A4E54', '#9A9EA2', 'plain'], desc: '2m 가까이 자라는 남극의 큰 물고기. 피 속 부동 단백질 덕분에 −2°C 바다에서도 얼지 않아요. 한국 원양어선도 조업하는 종이에요.', hint: '남극 대륙붕 아래 깊은 바다.' },
  { id: 'antarctic-minke', ko: '남극밍크고래', en: 'Antarctic minke whale', sci: 'Balaenoptera bonaerensis', tx: 'mammal', r: 'u', at: ['s_ocean'], d: [0, 200], co: 'both', sz: [850, 80], sh: 'whale', col: ['#3A3E48', '#D0D4D8', 'countershade'], desc: '해빙 사이를 누비는 작은 수염고래. 얼음 틈에서 크릴을 먹고, 뾰족한 주둥이로 얼음을 뚫고 숨을 쉬기도 해요.', hint: '남극 해빙 틈새.' },
  // ───────── 북극해 ─────────
  { id: 'narwhal', ko: '일각고래', en: 'Narwhal', sci: 'Monodon monoceros', tx: 'mammal', r: 'l', at: ['arctic'], d: [0, 1500], co: 'both', sz: [450, 50], sh: 'whale', col: ['#6A6E70', '#D9DCDA', 'spots'], school: true, desc: '수컷의 왼쪽 앞니가 2~3m 길이의 나선 뿔로 자라요. 뿔에는 신경이 가득해 바닷물 변화를 느낀다고 해요. 전설 속 유니콘의 정체이기도 했어요.', hint: '북극 얼음 틈, 바다의 유니콘.' },
  { id: 'beluga', ko: '흰고래(벨루가)', en: 'Beluga whale', sci: 'Delphinapterus leucas', tx: 'mammal', r: 'u', at: ['arctic'], d: [0, 800], co: 'both', sz: [400, 40], sh: 'whale', col: ['#EEF0F0', '#C9D0D0', 'plain'], school: true, desc: '온몸이 하얀 고래. 다양한 소리를 내서 "바다의 카나리아"라고 불려요. 목뼈가 붙어 있지 않아 고개를 돌릴 수 있어요.', hint: '북극 하구와 얼음 가장자리에서 노래해요.' },
  { id: 'walrus', ko: '바다코끼리', en: 'Walrus', sci: 'Odobenus rosmarus', tx: 'mammal', r: 'rare', at: ['arctic'], d: [0, 80], co: 'coastal', sz: [300, 30], sh: 'seal', col: ['#9A6A50', '#E0B9A0', 'plain'], desc: '긴 엄니로 얼음 위에 몸을 끌어올리는 거대한 해양 포유류. 예민한 수염으로 바닥의 조개를 찾아 하루 수천 개를 먹어요.', hint: '북극 얕은 대륙붕, 얼음 위에서 쉬어요.' },
  { id: 'arctic-cod', ko: '북극대구', en: 'Polar cod', sci: 'Boreogadus saida', tx: 'bony', r: 'c', at: ['arctic'], d: [0, 400], co: 'both', sz: [20, 4], sh: 'fusiform', col: ['#8A8A7A', '#E0E0D0', 'countershade'], school: true, desc: '해빙 아래에 사는 작은 대구. 바닷새, 물범, 고래가 모두 이 물고기에 기대 살아서 북극 먹이사슬의 기둥이에요.', hint: '북극 해빙 바로 아래.' },
  { id: 'greenland-shark', ko: '그린란드상어', en: 'Greenland shark', sci: 'Somniosus microcephalus', tx: 'cartilaginous', r: 'rare', at: ['arctic', 'n_atlantic'], d: [100, 2200], co: 'offshore', lat: [55, 85], sz: [500, 60], sh: 'shark', col: ['#4A4440', '#7A746E', 'plain'], prot: true, desc: '400년 가까이 사는 것으로 추정되는, 척추동물 중 가장 오래 사는 동물. 아주 느리게 헤엄치고 150살쯤 되어야 어른이 돼요.', hint: '북극의 깊고 차가운 바다, 아주 느리게.' },
  { id: 'bowhead', ko: '북극고래', en: 'Bowhead whale', sci: 'Balaena mysticetus', tx: 'mammal', r: 'rare', at: ['arctic'], d: [0, 200], co: 'both', sz: [1500, 150], sh: 'whale', col: ['#1A1A1A', '#F0F0F0', 'spots'], desc: '두개골로 30cm 두께 얼음을 깨고 숨을 쉬는 고래. 200년 넘게 사는 개체가 확인됐어요. 입이 몸의 3분의 1이나 돼요.', hint: '북극 해빙 아래, 머리로 얼음을 깨요.' },
  // ───────── 심해(전 세계) ─────────
  { id: 'humpback-anglerfish', ko: '초롱아귀', en: 'Humpback anglerfish', sci: 'Melanocetus johnsonii', tx: 'bony', r: 'u', at: ['world'], d: [200, 4500], co: 'offshore', sz: [15, 4], sh: 'puffer', col: ['#1A1A1E', '#7AE8FF', 'glow'], glow: true, desc: '머리의 낚싯대 끝에서 세균이 내는 빛으로 먹이를 꾀는 심해 아귀. 수컷은 아주 작아서 암컷 몸에 붙어 살기도 해요.', hint: '햇빛이 닿지 않는 깊은 바다에서 작은 불빛.' },
  { id: 'giant-squid', ko: '대왕오징어', en: 'Giant squid', sci: 'Architeuthis dux', tx: 'cephalopod', r: 'l', at: ['world'], d: [300, 1000], co: 'offshore', t: 'night', sz: [1000, 200], sh: 'squid', col: ['#B04A3A', '#E0907A', 'plain'], prot: true, desc: '촉완까지 12m가 넘는 거대한 오징어. 눈은 농구공만 해서 동물 중 가장 커요. 2004년에야 처음으로 살아 있는 모습이 촬영됐어요.', hint: '밤의 깊은 바다. 거대한 눈이 당신을 볼지도.' },
  { id: 'vampire-squid', ko: '흡혈오징어', en: 'Vampire squid', sci: 'Vampyroteuthis infernalis', tx: 'cephalopod', r: 'r', at: ['world'], d: [600, 1200], co: 'offshore', lat: [-50, 50], sz: [28, 4], sh: 'octopus', col: ['#5A1A2A', '#5AE0FF', 'glow'], glow: true, desc: '이름과 달리 피를 빨지 않고 바다눈(유기물 부스러기)을 먹어요. 위험하면 망토처럼 다리를 뒤집어써요. 산소가 아주 적은 물에서도 살아요.', hint: '산소가 적은 깊은 바다의 붉은 망토.' },
  { id: 'gulper-eel', ko: '펠리컨장어', en: 'Pelican eel', sci: 'Eurypharynx pelecanoides', tx: 'bony', r: 'r', at: ['world'], d: [500, 3000], co: 'offshore', lat: [-50, 60], sz: [70, 10], sh: 'eel', col: ['#1A1A1A', '#E04A8A', 'glow'], glow: true, desc: '입이 몸보다 클 만큼 거대하게 벌어지는 심해 장어. 꼬리 끝의 작은 발광기로 먹이를 꾀는 것으로 추정돼요.', hint: '깊은 바다, 거대한 입과 빛나는 꼬리 끝.' },
  { id: 'barreleye', ko: '배럴아이', en: 'Barreleye', sci: 'Macropinna microstoma', tx: 'bony', r: 'r', at: ['world'], d: [600, 800], co: 'offshore', lat: [20, 60], sz: [15, 2], sh: 'fusiform', col: ['#2A2A2A', '#7AF2B0', 'glow'], desc: '머리가 투명한 돔처럼 생겨 그 안의 초록 눈이 보이는 물고기. 통 모양 눈을 위로 돌려 먹이의 그림자를 찾아요.', hint: '북태평양 깊은 바다, 투명한 머리.' },
  { id: 'dumbo-octopus', ko: '덤보문어', en: 'Dumbo octopus', sci: 'Grimpoteuthis sp.', tx: 'cephalopod', r: 'r', at: ['world'], d: [1000, 4000], co: 'offshore', sz: [25, 6], sh: 'octopus', col: ['#F2A0A0', '#E07A7A', 'plain'], desc: '귀처럼 생긴 지느러미를 팔랑이며 헤엄치는 심해 문어. 아기 코끼리 덤보를 닮아서 붙은 이름이에요. 가장 깊이 사는 문어예요.', hint: '아주 깊은 바닥 위를 팔랑팔랑.' },
  { id: 'atolla-jelly', ko: '코로나해파리', en: 'Atolla jellyfish', sci: 'Atolla wyvillei', tx: 'cnidarian', r: 'u', at: ['world'], d: [500, 4000], co: 'offshore', sz: [12, 3], sh: 'jelly', col: ['#B01A2A', '#4AA0FF', 'glow'], glow: true, desc: '공격받으면 파란 빛을 빙글빙글 돌리며 깜빡여요. 더 큰 포식자를 불러 자신을 공격한 녀석을 쫓아내려는 "도난 경보"라는 해석이 있어요.', hint: '깊은 바다에서 파란 빛이 원을 그려요.' },
  { id: 'lanternfish', ko: '샛비늘치', en: 'Lanternfish', sci: 'Myctophidae', tx: 'bony', r: 'c', at: ['world'], d: [200, 1000], co: 'offshore', t: 'any', lat: [-70, 70], sz: [8, 2], sh: 'fusiform', col: ['#3A4A5A', '#6AF2FF', 'glow'], glow: true, school: true, desc: '몸 옆에 발광점이 줄지어 있는 작은 물고기. 밤마다 수백 m를 올라왔다 내려가는, 지구에서 가장 큰 동물 이동에 참여해요.', hint: '먼바다 깊은 곳, 줄지어 빛나는 점.' },
  { id: 'giant-isopod', ko: '대왕구족충', en: 'Giant isopod', sci: 'Bathynomus giganteus', tx: 'crustacean', r: 'u', at: ['world'], d: [170, 2100], co: 'offshore', lat: [-40, 40], sz: [35, 6], sh: 'crustacean', col: ['#C9B8A8', '#8A7A6A', 'bands'], desc: '쥐며느리의 친척으로 50cm까지 자라요. 심해 바닥에 떨어진 고래 사체 등을 먹고, 몇 년을 먹지 않고도 버텨요.', hint: '깊은 바다 바닥을 기어다니는 거대한 쥐며느리.' },
  { id: 'frilled-shark', ko: '주름상어', en: 'Frilled shark', sci: 'Chlamydoselachus anguineus', tx: 'cartilaginous', r: 'r', at: ['world'], d: [500, 1500], co: 'offshore', lat: [-45, 50], sz: [150, 20], sh: 'eel', col: ['#5A4A3A', '#9A8A70', 'plain'], prot: true, desc: '뱀장어처럼 긴 몸에 세 갈래 이빨 300여 개를 가진 원시 상어. 임신 기간이 3년 반에 이를 수 있다고 알려져 있어요.', hint: '깊은 바다, 뱀처럼 생긴 상어.' },
  { id: 'megamouth', ko: '메가마우스상어', en: 'Megamouth shark', sci: 'Megachasma pelagios', tx: 'cartilaginous', r: 'l', at: ['world'], d: [120, 1000], co: 'offshore', t: 'night', lat: [-40, 40], sz: [500, 60], sh: 'shark', col: ['#4A4440', '#E0DCD8', 'countershade'], prot: true, desc: '1976년에야 처음 발견된 거대한 입의 상어. 지금까지 확인된 개체가 몇백 마리에 불과해요. 밤엔 얕은 곳으로 올라와 플랑크톤을 먹어요.', hint: '밤, 열대·온대의 먼바다. 거의 아무도 본 적 없어요.' },
  { id: 'oarfish', ko: '산갈치', en: 'Giant oarfish', sci: 'Regalecus glesne', tx: 'bony', r: 'l', at: ['world'], d: [20, 1000], co: 'offshore', weather: 'afterStorm', lat: [-60, 60], sz: [500, 100], sh: 'eel', col: ['#D8DCE0', '#E02A3A', 'stripes'], prot: true, desc: '8m가 넘게 자라는 세상에서 가장 긴 경골어류. 머리에 붉은 볏이 있어 "바다뱀 전설"의 주인공이에요. 폭풍 뒤 해안에서 발견되곤 해요.', hint: '폭풍이 지나간 다음, 먼바다의 은빛 리본.' },
  { id: 'ocean-sunfish', ko: '개복치', en: 'Ocean sunfish', sci: 'Mola mola', tx: 'bony', r: 'l', at: ['temperate_n', 'mediterranean', 'california', 'japan', 'kr_east', 'kr_south', 'au_south', 's_africa'], d: [0, 600], co: 'offshore', t: 'day', lat: [-45, 50], sz: [250, 40], sh: 'compressed', col: ['#8A9AA8', '#D8DEE2', 'plain'], prot: true, desc: '가장 무거운 경골어류(2톤 이상). 깊이 잠수한 뒤 수면에 옆으로 누워 햇볕을 쬐며 체온을 올리고, 바닷새가 몸의 기생충을 청소해 줘요.', hint: '맑은 날, 온대 먼바다 수면에 누워 있어요.' },
  // ───────── 넓은 바다(열대·온대 외양) ─────────
  { id: 'flying-fish', ko: '날치', en: 'Flying fish', sci: 'Exocoetidae', tx: 'bony', r: 'c', at: ['tropics', 'jeju', 'japan', 'caribbean', 'hawaii'], d: [0, 20], co: 'offshore', t: 'day', lat: [-35, 35], sz: [28, 4], sh: 'fusiform', col: ['#2A5A9A', '#C9D8E8', 'countershade'], school: true, desc: '넓은 가슴지느러미를 펴고 물 위를 최대 200m 넘게 활공하는 물고기. 포식자를 피해 날아올라요.', hint: '따뜻한 먼바다 수면 위로 날아올라요.' },
  { id: 'mahi-mahi', ko: '만새기', en: 'Mahi-mahi', sci: 'Coryphaena hippurus', tx: 'bony', r: 'u', at: ['tropics', 'hawaii', 'caribbean', 'jeju', 'japan'], d: [0, 85], co: 'offshore', lat: [-40, 40], sz: [100, 20], sh: 'fusiform', col: ['#2AB07A', '#F2D21E', 'gradient'], desc: '초록과 금빛으로 번쩍이는 물고기. 떠다니는 물체 그늘에 모이는 습성이 있고, 물 밖으로 나오면 색이 빠르게 바래요.', hint: '먼바다에 떠다니는 물체 아래.' },
  { id: 'sailfish', ko: '돛새치', en: 'Indo-Pacific sailfish', sci: 'Istiophorus platypterus', tx: 'bony', r: 'rare', at: ['tropics', 'indian', 'taiwan_ph', 'jeju'], d: [0, 200], co: 'offshore', t: 'day', lat: [-35, 40], sz: [270, 30], sh: 'fusiform', col: ['#1A3A7A', '#8AB0E0', 'stripes'], desc: '돛처럼 커다란 등지느러미를 펼치는 바다의 단거리 선수. 무리로 정어리 떼를 몰고, 긴 주둥이를 휘둘러 사냥해요.', hint: '열대 먼바다, 수면 가까이 펼쳐진 돛.' },
  { id: 'olive-ridley', ko: '올리브각시바다거북', en: 'Olive ridley sea turtle', sci: 'Lepidochelys olivacea', tx: 'reptile', r: 'u', at: ['tropics', 'indian', 'sea_reef'], d: [0, 150], co: 'both', lat: [-30, 30], sz: [65, 6], sh: 'turtle', col: ['#6A6A4A', '#B9B08A', 'plain'], desc: '가장 작고 흔한 바다거북. "아리바다"라고 부르는 집단 산란 때 수천~수십만 마리가 같은 해변에 한꺼번에 올라와요.', hint: '열대 먼바다 수면.' },
  { id: 'leatherback', ko: '장수거북', en: 'Leatherback sea turtle', sci: 'Dermochelys coriacea', tx: 'reptile', r: 'rare', at: ['world'], d: [0, 1200], co: 'offshore', lat: [-60, 65], sz: [180, 20], sh: 'turtle', col: ['#1A1E22', '#E0E4E8', 'spots'], desc: '딱딱한 등껍질 대신 가죽 같은 피부를 가진 가장 큰 거북. 해파리를 주로 먹고 1,000m 넘게 잠수하며 대양을 가로질러요. 비닐봉지를 해파리로 착각해 먹는 피해가 커요.', hint: '넓은 바다를 가로지르는 가죽 등껍질.' },
  { id: 'blue-whale', ko: '대왕고래', en: 'Blue whale', sci: 'Balaenoptera musculus', tx: 'mammal', r: 'l', at: ['world'], d: [0, 500], co: 'offshore', lat: [-70, 70], sz: [2500, 300], sh: 'whale', col: ['#4A6A8A', '#9AB0C8', 'spots'], desc: '지구에 살았던 동물 중 가장 큰 동물. 길이 30m, 심장이 작은 자동차만 해요. 하루 크릴 4톤을 먹고, 그 울음은 수백 km 밖까지 들려요.', hint: '먼바다 어딘가, 지구에서 가장 큰 숨소리.' },
  { id: 'sperm-whale', ko: '향유고래', en: 'Sperm whale', sci: 'Physeter macrocephalus', tx: 'mammal', r: 'rare', at: ['world'], d: [0, 2000], co: 'offshore', lat: [-60, 60], sz: [1500, 200], sh: 'whale', col: ['#3A3634', '#8A8480', 'plain'], school: true, desc: '네모난 거대한 머리를 가진 가장 큰 이빨고래. 2,000m 넘게 잠수해 대왕오징어를 사냥해요. 딸깍 소리로 대화하는 가족 무리를 이뤄 살아요.', hint: '깊은 바다 위, 비스듬히 뿜는 물줄기.' },
  { id: 'common-dolphin', ko: '참돌고래', en: 'Short-beaked common dolphin', sci: 'Delphinus delphis', tx: 'mammal', r: 'c', at: ['temperate_n', 'mediterranean', 'california', 'kr_east', 'kr_south', 'jeju', 'japan', 'n_atlantic', 's_africa', 'au_south'], d: [0, 200], co: 'offshore', sz: [200, 15], sh: 'dolphin', col: ['#2A2E38', '#E8C870', 'countershade'], school: true, desc: '옆구리에 모래시계 모양 노란 무늬가 있는 돌고래. 수백~수천 마리가 함께 물살을 가르며 뛰어올라요. 동해에서 자주 보여요.', hint: '먼바다에서 수백 마리가 함께 뛰어올라요.' },
  { id: 'bottlenose', ko: '큰돌고래', en: 'Common bottlenose dolphin', sci: 'Tursiops truncatus', tx: 'mammal', r: 'u', at: ['caribbean', 'mediterranean', 'california', 'n_atlantic', 'tropics', 'japan'], d: [0, 300], co: 'both', sz: [300, 30], sh: 'dolphin', col: ['#6A7078', '#D0D4D8', 'countershade'], school: true, desc: '가장 잘 알려진 돌고래. 저마다 고유한 "이름 휘파람"이 있어서 서로를 이름으로 불러요.', hint: '따뜻한 연안과 먼바다 어디든.' },
  { id: 'blue-shark', ko: '청새리상어', en: 'Blue shark', sci: 'Prionace glauca', tx: 'cartilaginous', r: 'u', at: ['world'], d: [0, 350], co: 'offshore', lat: [-50, 60], sz: [250, 40], sh: 'shark', col: ['#2A5AC0', '#F2F4F8', 'countershade'], prot: true, desc: '날씬한 몸이 선명한 파란색인 외양 상어. 대양을 수천 km씩 이동해요. 상어 중 가장 많이 잡혀 개체 수가 걱정되는 종이에요.', hint: '먼바다 위쪽을 미끄러지듯.' },
  { id: 'hammerhead', ko: '귀상어', en: 'Scalloped hammerhead', sci: 'Sphyrna lewini', tx: 'cartilaginous', r: 'rare', at: ['tropics', 'red_sea', 'hawaii', 'taiwan_ph', 'jeju'], d: [0, 500], co: 'both', lat: [-35, 40], sz: [300, 40], sh: 'shark', col: ['#6A747E', '#E8ECEE', 'countershade'], school: true, prot: true, desc: '망치 모양 머리 양끝에 눈이 달린 상어. 넓은 머리로 모래 속 가오리의 전기 신호를 감지해요. 낮에 수백 마리가 해산 위에 모이기도 해요.', hint: '열대 해산 위, 망치 머리의 무리.' },
  { id: 'barracuda', ko: '창꼬치', en: 'Great barracuda', sci: 'Sphyraena barracuda', tx: 'bony', r: 'u', at: ['tropics', 'caribbean', 'red_sea', 'maldives', 'sea_reef', 'gbr'], d: [1, 100], co: 'both', sz: [120, 20], sh: 'eel', col: ['#8A9AA8', '#2A3038', 'bands'], school: true, desc: '창처럼 길쭉한 몸과 날카로운 이빨의 사냥꾼. 어릴 땐 무리 지어 회오리를 만들고, 다 자라면 혼자 다녀요.', hint: '산호초 바깥, 은빛 회오리.' },
  { id: 'giant-trevally', ko: '무명갈전갱이', en: 'Giant trevally', sci: 'Caranx ignobilis', tx: 'bony', r: 'u', at: ['tropics', 'maldives', 'hawaii', 'gbr', 'sea_reef', 'red_sea', 'jeju'], d: [1, 190], co: 'both', lat: [-30, 35], sz: [100, 20], sh: 'compressed', col: ['#6A7480', '#C9D0D8', 'spots'], desc: '1.5m까지 자라는 힘센 전갱이. 물 밖으로 뛰어올라 날아가는 새끼 바닷새를 잡아채는 모습이 촬영되기도 했어요.', hint: '환초의 물살 센 곳, 거칠게 사냥해요.' },
  { id: 'yellowfin-tuna', ko: '황다랑어', en: 'Yellowfin tuna', sci: 'Thunnus albacares', tx: 'bony', r: 'u', at: ['tropics', 'hawaii', 'indian', 'maldives', 'taiwan_ph'], d: [0, 250], co: 'offshore', lat: [-35, 35], sz: [150, 25], sh: 'fusiform', col: ['#1A3A6A', '#F2D21E', 'countershade'], school: true, desc: '노란 지느러미가 길게 뻗은 다랑어. 돌고래 무리와 함께 다니는 습성이 있어요.', hint: '열대 먼바다, 돌고래 무리 근처.' },
  { id: 'pacific-jack-mackerel', ko: '전갱이', en: 'Japanese jack mackerel', sci: 'Trachurus japonicus', tx: 'bony', r: 'c', at: ['kr_south', 'jeju', 'kr_east', 'japan', 'taiwan_ph'], d: [0, 275], co: 'both', sz: [25, 4], sh: 'fusiform', col: ['#5A7A8A', '#E0E8EA', 'countershade'], school: true, desc: '옆줄을 따라 "모비늘"이라는 단단한 비늘이 줄지어 있는 물고기. 남해와 제주에서 흔히 무리 지어 다녀요.', hint: '남해와 제주의 중층, 은빛 무리.' },
  { id: 'hairtail', ko: '갈치', en: 'Largehead hairtail', sci: 'Trichiurus lepturus', tx: 'bony', r: 'u', at: ['jeju', 'kr_south', 'japan', 'taiwan_ph'], d: [0, 350], co: 'both', t: 'night', sz: [100, 15], sh: 'eel', col: ['#D8DCE0', '#F4F6F8', 'plain'], school: true, desc: '칼처럼 납작하고 은빛으로 빛나는 물고기. 머리를 위로 하고 서서 헤엄쳐요. 비늘 대신 은빛 가루(구아닌)로 덮여 있어요.', hint: '밤, 제주 앞바다에서 꼿꼿이 서서.' },
  { id: 'flounder-olive', ko: '넙치', en: 'Olive flounder', sci: 'Paralichthys olivaceus', tx: 'bony', r: 'c', at: ['kr_south', 'kr_west', 'kr_east', 'jeju', 'japan'], d: [10, 200], co: 'coastal', sz: [50, 10], sh: 'ray', col: ['#7A6A4A', '#B9A882', 'spots'], desc: '흔히 "광어"라고 불러요. 어릴 땐 평범한 물고기 모양이다가 자라면서 오른쪽 눈이 왼쪽으로 옮겨 와요. 모래 색으로 몸을 바꿔 숨어요.', hint: '모래 바닥과 똑같은 색. 눈 두 개가 한쪽에.' },
  { id: 'red-stingray', ko: '노랑가오리', en: 'Red stingray', sci: 'Hemitrygon akajei', tx: 'cartilaginous', r: 'u', at: ['kr_south', 'kr_west', 'japan', 'taiwan_ph'], d: [5, 100], co: 'coastal', sz: [80, 15], sh: 'ray', col: ['#8A6A4A', '#E0A85A', 'gradient'], desc: '배 가장자리가 노란 가오리. 꼬리에 독가시가 있어 모래에 숨은 녀석을 밟지 않게 조심해야 해요.', hint: '남해 모래 바닥, 꼬리의 가시 조심.' },
  { id: 'sea-cucumber', ko: '돌기해삼', en: 'Japanese sea cucumber', sci: 'Apostichopus japonicus', tx: 'invertebrate', r: 'c', at: ['kr_east', 'kr_south', 'kr_west', 'jeju', 'japan'], d: [0, 40], co: 'coastal', t: 'night', sz: [20, 5], sh: 'eel', col: ['#4A4A3A', '#8A7A5A', 'spots'], desc: '바닥의 모래를 먹고 유기물만 걸러 내는 바다의 청소부. 위협받으면 내장을 내뿜고 나중에 다시 자라게 해요.', hint: '연안 바위 바닥, 밤에 더 활발해요.' },
  { id: 'purple-sea-urchin', ko: '보라성게', en: 'Purple sea urchin', sci: 'Heliocidaris crassispina', tx: 'invertebrate', r: 'c', at: ['jeju', 'kr_south', 'kr_east', 'japan'], d: [0, 20], co: 'coastal', sz: [7, 1.5], sh: 'puffer', col: ['#3A1A3A', '#6A3A6A', 'plain'], desc: '보랏빛 가시가 빽빽한 성게. 너무 많아지면 해조류를 다 먹어 치워 바다가 하얗게 되는 "갯녹음"이 생겨요.', hint: '얕은 바위 위, 보랏빛 가시공.' },
  { id: 'king-penguin', ko: '임금펭귄', en: 'King penguin', sci: 'Aptenodytes patagonicus', tx: 'bird', r: 'u', at: ['s_ocean'], d: [0, 300], co: 'both', lat: [-60, -45], sz: [95, 6], sh: 'penguin', col: ['#1A1A1A', '#F28A1E', 'countershade'], school: true, desc: '목에 주황빛 무늬가 있는 두 번째로 큰 펭귄. 남극 주변 섬에서 수십만 마리가 모여 번식해요.', hint: '남극 주변 섬의 바다.' },
  { id: 'chinstrap-penguin', ko: '턱끈펭귄', en: 'Chinstrap penguin', sci: 'Pygoscelis antarcticus', tx: 'bird', r: 'c', at: ['s_ocean'], d: [0, 70], co: 'both', school: true, sz: [72, 4], sh: 'penguin', col: ['#1A1A1A', '#F4F4F4', 'countershade'], desc: '턱 아래 검은 끈 같은 줄무늬가 있는 펭귄. 하루에 1만 번 넘게 쪽잠을 잔다는 연구가 있어요. 한국 세종기지 근처에도 살아요.', hint: '남극반도 해안, 턱의 검은 끈.' },
  { id: 'crabeater-seal', ko: '게잡이물범', en: 'Crabeater seal', sci: 'Lobodon carcinophaga', tx: 'mammal', r: 'c', at: ['s_ocean'], d: [0, 200], co: 'both', sz: [230, 20], sh: 'seal', col: ['#A8A49A', '#6A665E', 'plain'], desc: '이름과 달리 게가 아니라 크릴을 먹어요. 톱니 같은 이빨로 크릴만 걸러 내요. 지구에서 가장 많은 물범이에요.', hint: '남극 해빙 위에서 쉬어요.' },
  { id: 'arctic-ringed-seal', ko: '고리무늬물범', en: 'Ringed seal', sci: 'Pusa hispida', tx: 'mammal', r: 'c', at: ['arctic'], d: [0, 100], co: 'both', sz: [140, 15], sh: 'seal', col: ['#5A5E62', '#C9CCCE', 'spots'], desc: '등에 고리 모양 무늬가 있는 작은 물범. 눈 더미 아래 굴을 파서 새끼를 키우고 북극곰의 주요 먹이예요.', hint: '북극 해빙 아래 숨구멍.' },
  { id: 'comb-jelly', ko: '빗해파리', en: 'Comb jelly', sci: 'Ctenophora', tx: 'cnidarian', r: 'c', at: ['world'], d: [0, 300], co: 'both', sz: [6, 2], sh: 'jelly', col: ['#E8F2F8', '#FF7AE0', 'glow'], glow: true, desc: '몸의 섬모 줄이 빛을 흩어 무지갯빛으로 반짝여요. 해파리처럼 보이지만 전혀 다른 무리이고, 쏘는 세포가 없어요.', hint: '어디든, 무지개 줄이 흐르는 투명한 공.' },
  { id: 'sea-angel', ko: '클리오네', en: 'Sea angel', sci: 'Clione limacina', tx: 'invertebrate', r: 'u', at: ['arctic', 'japan', 'n_atlantic', 's_ocean'], d: [0, 500], co: 'both', lat: [-80, -50], sz: [3, 0.6], sh: 'jelly', col: ['#E8F0F4', '#F27A6A', 'plain'], desc: '날개 같은 지느러미로 팔랑이는 투명한 고둥. "바다의 천사"로 불리지만 먹이를 잡을 땐 머리에서 촉수 6개가 튀어나와요.', hint: '차가운 바다, 팔랑이는 작은 천사.' },
  { id: 'nudibranch-spanish', ko: '스페니시댄서', en: 'Spanish dancer', sci: 'Hexabranchus sanguineus', tx: 'invertebrate', r: 'u', at: ['red_sea', 'sea_reef', 'gbr', 'maldives', 'hawaii', 'taiwan_ph'], d: [1, 50], co: 'coastal', t: 'night', sz: [25, 5], sh: 'ray', col: ['#D81A2A', '#F2E0E0', 'gradient'], desc: '붉은 치맛자락처럼 몸을 펄럭이며 헤엄치는 큰 갯민숭달팽이. 플라멩코 무용수를 닮아 이름이 붙었어요.', hint: '밤, 산호초에서 붉은 치마가 너울너울.' },
  { id: 'mantis-shrimp', ko: '공작갯가재', en: 'Peacock mantis shrimp', sci: 'Odontodactylus scyllarus', tx: 'crustacean', r: 'u', at: ['sea_reef', 'gbr', 'taiwan_ph', 'maldives', 'indian'], d: [3, 40], co: 'coastal', sz: [12, 3], sh: 'crustacean', col: ['#2AB04A', '#F24A6A', 'spots'], desc: '권총 탄환 같은 속도로 앞다리를 뻗어 조개를 깨부수는 갯가재. 사람보다 훨씬 많은 종류의 색 수용체를 가진 눈을 가졌어요.', hint: '산호 모래 바닥의 굴 입구.' },
  { id: 'cleaner-shrimp', ko: '청소새우', en: 'Pacific cleaner shrimp', sci: 'Lysmata amboinensis', tx: 'crustacean', r: 'c', at: ['sea_reef', 'gbr', 'red_sea', 'maldives', 'hawaii', 'taiwan_ph'], d: [5, 40], co: 'coastal', sz: [6, 1], sh: 'crustacean', col: ['#F2D21E', '#D81A1A', 'stripes'], desc: '등에 빨간 줄과 흰 줄이 있는 새우. "청소 정거장"을 열어 큰 물고기 입속의 기생충까지 청소해 줘요.', hint: '바위틈 청소 정거장, 물고기들이 줄 서 있어요.' },
  { id: 'giant-pacific-octopus', ko: '대문어', en: 'Giant Pacific octopus', sci: 'Enteroctopus dofleini', tx: 'cephalopod', r: 'u', at: ['kr_east', 'japan', 'california'], d: [5, 1500], co: 'both', t: 'night', lat: [33, 60], sz: [300, 60], sh: 'octopus', col: ['#B04A2A', '#E08A6A', 'plain'], desc: '팔을 펼치면 4m가 넘기도 하는 가장 큰 문어. 동해 찬물에 살고, 사람 얼굴을 알아보는 영리함으로 유명해요.', hint: '밤, 동해 차가운 바위 굴.' },
  { id: 'ulleung-sea-lily', ko: '해양 보호구역의 홍산호', en: 'Red coral', sci: 'Corallium rubrum', tx: 'cnidarian', r: 'r', at: ['mediterranean'], d: [10, 300], co: 'coastal', sz: [20, 5], sh: 'jelly', col: ['#D82A2A', '#F2F2F2', 'plain'], desc: '보석으로 쓰이는 붉은 산호. 1년에 몇 mm밖에 자라지 않아요. 지중해 동굴 천장과 절벽 그늘에 붙어 흰 폴립을 펼쳐요.', hint: '지중해 바위 동굴의 그늘진 천장.' },
  { id: 'sea-butterfly-pteropod', ko: '바다나비', en: 'Sea butterfly', sci: 'Limacina helicina', tx: 'invertebrate', r: 'c', at: ['arctic', 's_ocean', 'n_atlantic'], d: [0, 300], co: 'offshore', sz: [1, 0.3], sh: 'jelly', col: ['#C9B8E0', '#7A6AA8', 'plain'], school: true, desc: '껍데기를 가진 아주 작은 고둥이 날개처럼 발을 펄럭여 헤엄쳐요. 바다가 산성화되면 껍데기가 녹아 기후 변화의 지표가 돼요.', hint: '극지 바다 위쪽, 아주 작은 날갯짓.' },
  { id: 'swordfish', ko: '황새치', en: 'Swordfish', sci: 'Xiphias gladius', tx: 'bony', r: 'rare', at: ['world'], d: [0, 600], co: 'offshore', t: 'night', lat: [-45, 50], sz: [300, 50], sh: 'fusiform', col: ['#3A3A4A', '#B0B4BA', 'countershade'], desc: '납작한 칼 같은 주둥이를 가진 물고기. 눈 옆의 특별한 기관이 눈과 뇌를 데워 차갑고 깊은 바다에서도 잘 볼 수 있어요.', hint: '밤, 먼바다 위쪽으로 올라와요.' },
  { id: 'pacific-herring-kr', ko: '청어', en: 'Pacific herring', sci: 'Clupea pallasii', tx: 'bony', r: 'u', at: ['kr_east', 'japan', 'california'], d: [0, 250], co: 'both', months: [12, 1, 2, 3], lat: [34, 60], sz: [28, 4], sh: 'fusiform', col: ['#3A6A8A', '#E8EEF0', 'countershade'], school: true, desc: '겨울에 동해로 내려오는 은빛 물고기. 꾸덕하게 말린 과메기의 원래 재료가 청어였어요.', hint: '겨울, 동해 남쪽 연안의 은빛 무리.' },
  { id: 'eel-japanese', ko: '뱀장어', en: 'Japanese eel', sci: 'Anguilla japonica', tx: 'bony', r: 'r', at: ['kr_south', 'kr_west', 'japan', 'taiwan_ph'], d: [0, 30], co: 'coastal', t: 'night', sz: [60, 12], sh: 'eel', col: ['#3A3A2A', '#B9B08A', 'countershade'], desc: '강에서 자라다 수천 km 떨어진 마리아나 해역 깊은 바다로 가서 알을 낳는 신비로운 물고기. 산란 장소는 2009년에야 확인됐어요.', hint: '밤, 강 하구와 연안.' },
  { id: 'cownose-ray', ko: '소코가오리', en: 'Cownose ray', sci: 'Rhinoptera bonasus', tx: 'cartilaginous', r: 'u', at: ['caribbean', 'n_atlantic'], d: [0, 25], co: 'coastal', lat: [10, 42], sz: [90, 12], sh: 'ray', col: ['#8A6A4A', '#E8E0D0', 'countershade'], school: true, desc: '소 코처럼 생긴 머리의 가오리. 수천 마리가 한꺼번에 이동하는 장관을 보여 줘요.', hint: '따뜻한 대서양 연안, 갈색 날개 무리.' },
  { id: 'arctic-char', ko: '북극곤들매기', en: 'Arctic char', sci: 'Salvelinus alpinus', tx: 'bony', r: 'u', at: ['arctic', 'n_atlantic'], d: [0, 70], co: 'coastal', lat: [60, 82], months: [6, 7, 8], sz: [55, 10], sh: 'fusiform', col: ['#3A5A6A', '#E04A2A', 'spots'], desc: '가장 북쪽에 사는 연어 무리 물고기. 여름에만 바다로 나가 살을 찌우고 다시 강과 호수로 돌아가요. 번식기엔 배가 빨갛게 물들어요.', hint: '여름, 북극 하구 근처.' },
  { id: 'chum-salmon', ko: '연어', en: 'Chum salmon', sci: 'Oncorhynchus keta', tx: 'bony', r: 'u', at: ['kr_east', 'japan', 'temperate_n'], d: [0, 250], co: 'both', months: [9, 10, 11], lat: [35, 65], sz: [70, 8], sh: 'fusiform', col: ['#4A6A7A', '#C9A0A0', 'bands'], school: true, desc: '북태평양을 몇 년 돌다가 가을에 태어난 강으로 돌아오는 물고기. 강원도 양양 남대천으로도 거슬러 올라와요.', hint: '가을, 동해안 강 하구 근처.' },
  { id: 'cuttlefish-giant', ko: '호주갑오징어', en: 'Giant cuttlefish', sci: 'Sepia apama', tx: 'cephalopod', r: 'u', at: ['au_south'], d: [0, 100], co: 'coastal', months: [11, 12, 1, 2], sz: [50, 10], sh: 'squid', col: ['#8A5A7A', '#E0B0D0', 'glow'], desc: '가장 큰 갑오징어. 남반구 겨울(5~8월) 남호주 와이알라에 수만 마리가 모여 피부색을 번쩍이며 구애해요. 작은 수컷은 암컷인 척 위장하기도 해요.', hint: '남반구 겨울, 남호주 바위 바닥.' },
  { id: 'weedy-seadragon', ko: '풀잎해룡', en: 'Weedy seadragon', sci: 'Phyllopteryx taeniolatus', tx: 'bony', r: 'u', at: ['au_south'], d: [3, 50], co: 'coastal', sz: [40, 5], sh: 'seahorse', col: ['#C0502A', '#F2D21E', 'spots'], desc: '빨강·노랑 몸에 작은 잎 같은 돌기를 단 해룡. 수컷이 꼬리 아래에 알을 붙이고 다니며 돌봐요.', hint: '남호주 해조 숲 가장자리.' },
  { id: 'port-jackson', ko: '포트잭슨상어', en: 'Port Jackson shark', sci: 'Heterodontus portusjacksoni', tx: 'cartilaginous', r: 'c', at: ['au_south'], d: [1, 275], co: 'coastal', t: 'night', sz: [120, 15], sh: 'shark', col: ['#B9A88A', '#3A2A1A', 'bands'], desc: '돼지처럼 뭉툭한 머리와 어금니 같은 이빨로 성게를 씹어 먹는 상어. 나선형 나사 모양의 알을 바위틈에 끼워 둬요.', hint: '밤, 남호주 바위 바닥.' },
  { id: 'nautilus', ko: '앵무조개', en: 'Chambered nautilus', sci: 'Nautilus pompilius', tx: 'cephalopod', r: 'r', at: ['sea_reef', 'gbr', 'taiwan_ph'], d: [100, 700], co: 'offshore', t: 'night', sz: [20, 3], sh: 'puffer', col: ['#F4EEE0', '#B04A2A', 'stripes'], desc: '5억 년 전 모습을 거의 그대로 간직한 "살아 있는 화석" 두족류. 껍데기 속 방에 기체를 채우고 빼서 잠수함처럼 오르내려요.', hint: '밤, 산호초 바깥 깊은 비탈에서 올라와요.' },
  { id: 'christmas-tree-worm', ko: '크리스마스트리웜', en: 'Christmas tree worm', sci: 'Spirobranchus giganteus', tx: 'invertebrate', r: 'c', at: ['sea_reef', 'gbr', 'red_sea', 'maldives', 'caribbean', 'taiwan_ph', 'hawaii'], d: [1, 30], co: 'coastal', sz: [4, 1], sh: 'jelly', col: ['#F27A1E', '#2A8AF2', 'plain'], desc: '산호에 박힌 관 속에 사는 갯지렁이. 성탄 트리 모양 깃털 촉수 두 개로 먹이를 걸러요. 그림자만 비쳐도 쏙 숨어요.', hint: '산호 표면의 작은 알록달록 트리. 가까이 가면 숨어요.' },
];

/** 같은 개체군인데 위에서 한 번 더 쓴 항목을 다른 지역으로 보강한 추가 종 */
const EXTRA: Raw[] = [
  { id: 'humpback-australia', ko: '혹등고래(동호주)', en: 'Humpback whale (east Australia)', sci: 'Megaptera novaeangliae', tx: 'mammal', r: 'r', at: ['gbr', 'au_south'], d: [0, 200], co: 'both', months: [12, 1, 2, 3, 4, 5], sz: [1400, 150], sh: 'whale', col: ['#2E3440', '#E6E8EA', 'spots'], desc: '남극에서 여름을 난 혹등고래가 남반구 겨울(6~11월) 호주 동해안을 따라 대보초 따뜻한 바다로 올라와 새끼를 낳아요.', hint: '남반구 겨울, 호주 동해안을 따라 북쪽으로.' },
  { id: 'southern-right-whale', ko: '남방긴수염고래', en: 'Southern right whale', sci: 'Eubalaena australis', tx: 'mammal', r: 'r', at: ['s_africa', 'au_south'], d: [0, 60], co: 'coastal', months: [12, 1, 2, 3, 4, 5], sz: [1500, 150], sh: 'whale', col: ['#1A1A1A', '#E8E0D0', 'spots'], desc: '머리의 하얀 굳은살 무늬로 개체를 구별하는 고래. 남반구 겨울에 남아공 허마너스 앞바다까지 들어와 육지에서도 보여요.', hint: '남반구 겨울, 남아공과 남호주의 얕은 만.' },
  { id: 'scalloped-ribbonfish', ko: '리본장어', en: 'Ribbon eel', sci: 'Rhinomuraena quaesita', tx: 'bony', r: 'r', at: ['sea_reef', 'taiwan_ph', 'gbr', 'maldives'], d: [1, 60], co: 'coastal', sz: [100, 15], sh: 'eel', col: ['#2A4AF2', '#F2D21E', 'plain'], desc: '선명한 파란 몸에 노란 주둥이를 가진 곰치. 어릴 땐 검은색이다가 수컷(파랑)이 되고, 마지막엔 암컷(노랑)으로 바뀌어요.', hint: '모래 속 구멍에서 머리만 내밀고 입을 뻐끔.' },
  { id: 'garden-eel', ko: '가든일', en: 'Spotted garden eel', sci: 'Heteroconger hassi', tx: 'bony', r: 'c', at: ['red_sea', 'maldives', 'sea_reef', 'taiwan_ph', 'jeju', 'japan'], d: [7, 50], co: 'coastal', sz: [40, 6], sh: 'eel', col: ['#F4F4EE', '#1A1A1A', 'spots'], school: true, desc: '모래 구멍에서 몸 반쪽만 내밀고 물살에 실려 오는 플랑크톤을 먹어요. 수백 마리가 정원의 풀처럼 흔들려요. 가까이 가면 쏙 들어가요.', hint: '모래 언덕의 작은 정원. 천천히 다가가요.' },
  { id: 'frogfish', ko: '씬벵이', en: 'Giant frogfish', sci: 'Antennarius commerson', tx: 'bony', r: 'r', at: ['sea_reef', 'taiwan_ph', 'red_sea', 'maldives', 'hawaii', 'jeju'], d: [1, 70], co: 'coastal', sz: [30, 6], sh: 'puffer', col: ['#E0C02A', '#C04A2A', 'plain'], desc: '해면과 똑같이 생겨 거의 움직이지 않는 물고기. 앞지느러미로 걷고, 0.006초 만에 입을 벌려 먹이를 삼켜요.', hint: '해면인 줄 알았는데 눈이 있다면?' },
  { id: 'porcupinefish', ko: '가시복', en: 'Porcupinefish', sci: 'Diodon holocanthus', tx: 'bony', r: 'c', at: ['jeju', 'japan', 'taiwan_ph', 'sea_reef', 'caribbean', 'red_sea', 'hawaii'], d: [2, 100], co: 'coastal', t: 'night', sz: [30, 5], sh: 'puffer', col: ['#C9B88A', '#3A3A2A', 'spots'], desc: '위협을 느끼면 물을 들이마셔 공처럼 부풀고 가시를 곤두세워요. 큰 눈으로 밤에 성게와 게를 찾아 먹어요.', hint: '밤, 바위 아래 큰 눈의 가시공.' },
  { id: 'tiger-puffer', ko: '자주복', en: 'Tiger puffer', sci: 'Takifugu rubripes', tx: 'bony', r: 'u', at: ['kr_south', 'kr_west', 'jeju', 'japan'], d: [5, 150], co: 'coastal', sz: [45, 8], sh: 'puffer', col: ['#3A3E3A', '#F4F4F0', 'spots'], desc: '옆구리에 흰 테두리 검은 점이 있는 복어. 강한 독(테트로도톡신)이 있어 자격증을 가진 요리사만 다룰 수 있어요.', hint: '남해 모래 바닥, 검은 점 하나.' },
  { id: 'kelp-rockfish', ko: '볼락', en: 'Dark-banded rockfish', sci: 'Sebastes inermis', tx: 'bony', r: 'c', at: ['kr_south', 'kr_east', 'jeju', 'japan'], d: [2, 100], co: 'coastal', t: 'night', sz: [20, 4], sh: 'fusiform', col: ['#6A5A3A', '#B9A07A', 'bands'], school: true, desc: '눈이 크고 해조 숲 근처에 무리 지어 떠 있는 물고기. 밤에 더 활발하게 먹이를 찾아요.', hint: '밤, 남해 해조 숲 가장자리.' },
  { id: 'jellyfish-upside', ko: '거꾸로해파리', en: 'Upside-down jellyfish', sci: 'Cassiopea andromeda', tx: 'cnidarian', r: 'c', at: ['red_sea', 'caribbean', 'sea_reef', 'hawaii', 'mediterranean'], d: [0, 10], co: 'coastal', t: 'day', sz: [20, 5], sh: 'jelly', col: ['#8A9A5A', '#E0E8C0', 'spots'], desc: '우산을 바닥에 대고 거꾸로 누워 있는 해파리. 촉수 속 조류가 햇빛을 받도록 일광욕을 해요.', hint: '얕은 맹그로브 바닥에 뒤집힌 해파리.' },
  { id: 'sea-otter-kurile', ko: '줄무늬전갱이', en: 'Pilot fish', sci: 'Naucrates ductor', tx: 'bony', r: 'u', at: ['tropics', 'mediterranean', 'hawaii'], d: [0, 300], co: 'offshore', lat: [-40, 45], sz: [35, 5], sh: 'fusiform', col: ['#3A4A6A', '#C9D0E0', 'bands'], school: true, desc: '상어나 거북, 배 옆을 따라다니는 줄무늬 물고기. 큰 동물 곁에서 보호를 받고 먹다 남은 먹이를 얻어요.', hint: '큰 상어나 거북 바로 옆을 따라다녀요.' },
  { id: 'remora', ko: '빨판상어', en: 'Common remora', sci: 'Remora remora', tx: 'bony', r: 'c', at: ['tropics', 'maldives', 'caribbean', 'red_sea', 'indian'], d: [0, 200], co: 'offshore', lat: [-40, 40], sz: [40, 6], sh: 'fusiform', col: ['#4A4A4A', '#9A9A9A', 'plain'], desc: '이름에 "상어"가 붙었지만 상어가 아니에요. 머리 위 빨판으로 고래상어·만타·거북에 붙어 공짜로 여행해요.', hint: '큰 동물 배에 달라붙어 있어요.' },
  { id: 'needlefish', ko: '동갈치', en: 'Houndfish', sci: 'Tylosurus crocodilus', tx: 'bony', r: 'c', at: ['tropics', 'jeju', 'japan', 'red_sea', 'maldives', 'caribbean'], d: [0, 15], co: 'coastal', lat: [-35, 38], sz: [80, 12], sh: 'eel', col: ['#3A7AA8', '#E0ECF4', 'countershade'], school: true, desc: '부리처럼 긴 주둥이의 물고기. 수면 바로 아래를 빠르게 헤엄치고, 놀라면 물 위로 튀어 오르며 스치듯 달려요.', hint: '수면 바로 아래, 반짝이는 바늘.' },
  { id: 'black-tip-reef', ko: '흑기흉상어', en: 'Blacktip reef shark', sci: 'Carcharhinus melanopterus', tx: 'cartilaginous', r: 'c', at: ['maldives', 'red_sea', 'sea_reef', 'gbr', 'indian'], d: [0, 75], co: 'coastal', sz: [140, 15], sh: 'shark', col: ['#8A8E92', '#F2F2F2', 'countershade'], prot: true, desc: '지느러미 끝이 까만 작은 상어. 발목까지 오는 얕은 석호에서도 등지느러미를 내밀고 돌아다녀요. 겁이 많아요.', hint: '얕은 석호, 물 밖으로 나온 검은 지느러미 끝.' },
  { id: 'nurse-shark', ko: '수염상어', en: 'Nurse shark', sci: 'Ginglymostoma cirratum', tx: 'cartilaginous', r: 'c', at: ['caribbean'], d: [1, 75], co: 'coastal', t: 'night', sz: [250, 30], sh: 'shark', col: ['#9A7A5A', '#C9B090', 'plain'], prot: true, desc: '낮에는 바위 밑에 여러 마리가 포개져 자고, 밤에 바닥을 훑으며 먹이를 빨아들여요. 입가의 수염으로 먹이를 찾아요.', hint: '낮엔 바위 밑에서 쿨쿨, 밤에 움직여요.' },
  { id: 'lobster-spiny', ko: '닭새우', en: 'Japanese spiny lobster', sci: 'Panulirus japonicus', tx: 'crustacean', r: 'u', at: ['jeju', 'japan', 'kr_south'], d: [1, 30], co: 'coastal', t: 'night', sz: [30, 5], sh: 'crustacean', col: ['#7A2A1A', '#E0A07A', 'bands'], desc: '집게발이 없고 긴 더듬이가 굵은 바닷가재. 밤에 바위틈에서 나와 먹이를 찾고, 더듬이를 비벼 끽끽 소리를 내요.', hint: '밤, 제주 바위틈에서 긴 더듬이가.' },
  { id: 'abalone', ko: '참전복', en: 'Disk abalone', sci: 'Haliotis discus hannai', tx: 'invertebrate', r: 'u', at: ['jeju', 'kr_south', 'kr_east', 'japan'], d: [0, 20], co: 'coastal', t: 'night', sz: [12, 2], sh: 'ray', col: ['#6A5A4A', '#9AD0C9', 'plain'], desc: '귀 모양 껍데기에 숨구멍이 줄지어 뚫린 조개. 해조류를 먹고 살며 껍데기 안쪽이 무지갯빛 자개로 빛나요.', hint: '해녀가 들어가는 바위 아래, 밤에 움직여요.' },
];

/** 짧은 희귀도 코드 + 잘못 쓴 긴 이름('rare') 둘 다 허용 */
function toRarity(r: string): Rarity {
  switch (r) {
    case 'c':
    case 'common':
      return 'common';
    case 'u':
    case 'uncommon':
      return 'uncommon';
    case 'r':
    case 'rare':
      return 'rare';
    case 'l':
    case 'legendary':
      return 'legendary';
    default:
      throw new Error(`unknown rarity ${r}`);
  }
}

const PROTECTED_TAXA: ReadonlySet<Taxon> = new Set<Taxon>(['mammal', 'reptile', 'bird']);

function build(raw: Raw): Creature {
  const boxes: Box[] = [];
  for (const a of raw.at) boxes.push(...AREAS[a].boxes);
  let latMin = 90;
  let latMax = -90;
  for (const b of boxes) {
    latMin = Math.min(latMin, b[0]);
    latMax = Math.max(latMax, b[1]);
  }
  const latBand: [number, number] = raw.lat ? [Math.max(latMin, raw.lat[0]), Math.min(latMax, raw.lat[1])] : [latMin, latMax];
  return {
    id: raw.id,
    ko: raw.ko,
    en: raw.en,
    sci: raw.sci,
    taxon: raw.tx,
    rarity: toRarity(raw.r),
    interaction: PROTECTED_TAXA.has(raw.tx) || raw.prot ? 'encounter' : 'catch',
    areas: raw.at,
    regions: boxes,
    depth: raw.d,
    latBand,
    coast: raw.co,
    time: raw.t ?? 'any',
    months: raw.months,
    weather: raw.weather,
    moon: raw.moon,
    size: { mean: raw.sz[0], sd: raw.sz[1] },
    shape: raw.sh,
    color: { base: raw.col[0], accent: raw.col[1], kind: raw.col[2] },
    school: raw.school ?? false,
    glow: raw.glow ?? raw.col[2] === 'glow',
    desc: raw.desc,
    hint: raw.hint,
  };
}

export const CREATURES: readonly Creature[] = [...RAW, ...EXTRA].map(build);

export const CREATURE_BY_ID: ReadonlyMap<string, Creature> = new Map(CREATURES.map((c) => [c.id, c]));
