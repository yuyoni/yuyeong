/**
 * 도감 카드용 생물 그림(SVG, 형태 프리셋별 실루엣 + 기본색/강조색 무늬). 못 찾은 종은 흐린 실루엣.
 */
import type { Creature, Shape } from '@/src/data/creatures';

type Kind = 'fish' | 'tall' | 'shark' | 'eel' | 'puffer' | 'ray' | 'whale' | 'turtle' | 'jelly' | 'octopus' | 'squid' | 'crab' | 'seahorse' | 'penguin';

const KIND: Record<Shape, Kind> = {
  fusiform: 'fish',
  compressed: 'tall',
  ray: 'ray',
  eel: 'eel',
  puffer: 'puffer',
  shark: 'shark',
  whale: 'whale',
  dolphin: 'whale',
  turtle: 'turtle',
  jelly: 'jelly',
  octopus: 'octopus',
  squid: 'squid',
  crustacean: 'crab',
  seahorse: 'seahorse',
  penguin: 'penguin',
  seal: 'whale',
};

/** 몸 실루엣(viewBox 0 0 120 60, 머리 오른쪽) */
const BODY: Record<Kind, string> = {
  fish: 'M12 30 L2 18 L4 30 L2 42 Z M14 30 C30 14 70 12 96 22 C108 26 112 30 112 30 C112 30 108 34 96 38 C70 48 30 46 14 30 Z',
  tall: 'M14 30 L3 16 L5 30 L3 44 Z M16 30 C26 6 64 2 90 16 C104 24 108 30 108 30 C108 30 104 36 90 44 C64 58 26 54 16 30 Z',
  shark: 'M8 30 L0 10 L12 28 L4 44 Z M12 30 C30 20 66 18 100 26 L116 30 L100 34 C66 42 30 40 12 30 Z M56 22 L66 6 L74 22 Z M60 36 L50 50 L72 36 Z',
  eel: 'M6 32 C20 22 34 40 50 30 C64 22 80 38 96 30 C104 26 112 28 116 30 C112 33 104 35 96 34 C80 42 64 28 50 36 C34 46 20 30 6 34 Z',
  puffer: 'M20 30 L8 20 L10 30 L8 40 Z M22 30 C22 8 92 6 98 30 C92 54 22 52 22 30 Z',
  ray: 'M60 8 C80 12 112 26 114 30 C112 34 80 46 60 52 C40 46 8 34 6 30 C8 26 40 12 60 8 Z M58 50 L54 60 L60 52 Z',
  whale: 'M10 30 L0 20 L6 30 L0 40 Z M12 30 C28 16 78 14 104 24 C114 28 116 32 112 34 C90 44 32 46 12 30 Z M60 38 L52 50 L68 40 Z',
  turtle: 'M30 30 C30 12 90 12 92 30 C90 48 30 48 30 30 Z M92 30 C98 24 110 26 112 30 C110 34 98 36 92 30 Z M44 16 L30 4 L56 14 Z M44 44 L30 56 L56 46 Z M78 16 L90 6 L84 18 Z M78 44 L90 54 L84 42 Z',
  jelly: 'M30 30 C30 6 90 6 90 30 Z M36 30 C34 42 40 50 36 58 M50 30 C48 44 54 50 50 58 M64 30 C62 44 68 50 64 58 M78 30 C76 42 82 50 78 58',
  octopus: 'M40 26 C40 4 80 4 80 26 C80 34 74 38 60 38 C46 38 40 34 40 26 Z M44 34 C34 44 28 52 20 54 M52 38 C48 48 46 56 40 58 M68 38 C72 48 74 56 80 58 M76 34 C86 44 92 52 100 54',
  squid: 'M8 30 L20 18 L24 30 L20 42 Z M20 30 C30 22 60 20 80 26 L84 30 L80 34 C60 40 30 38 20 30 Z M84 28 C96 26 106 22 116 20 M84 30 L116 30 M84 32 C96 34 106 38 116 40',
  crab: 'M36 30 C36 16 84 16 84 30 C84 42 36 42 36 30 Z M40 36 L24 48 M48 38 L38 52 M72 38 L82 52 M80 36 L96 48 M38 26 L22 16 C18 10 28 8 30 14 M82 26 L98 16 C102 10 92 8 90 14',
  seahorse: 'M62 8 C76 8 78 20 70 24 L86 24 L70 28 C80 34 74 46 66 50 C58 54 56 46 62 46 C68 46 66 40 60 38 C50 34 48 16 62 8 Z',
  penguin: 'M14 30 C26 18 78 16 100 24 L114 28 L100 32 C78 42 26 42 14 30 Z M52 32 L40 46 L62 34 Z M10 30 L2 26 L2 34 Z',
};

const STROKE_KINDS: ReadonlySet<Kind> = new Set(['jelly', 'octopus', 'squid', 'crab']);

export function CreatureIcon({ c, found }: { c: Creature; found: boolean }) {
  const kind = KIND[c.shape];
  const base = found ? c.color.base : '#2a4656';
  const acc = found ? c.color.accent : '#2a4656';
  const id = `g-${c.id}`;
  const pat = c.color.kind;
  return (
    <svg viewBox="0 0 120 60" className="h-16 w-full" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2={pat === 'gradient' ? '1' : '0'} y2={pat === 'gradient' ? '0' : '1'}>
          <stop offset="0" stopColor={pat === 'gradient' ? acc : base} />
          <stop offset="1" stopColor={pat === 'countershade' || pat === 'gradient' ? (pat === 'gradient' ? base : acc) : base} />
        </linearGradient>
        <clipPath id={`${id}-c`}>
          <path d={BODY[kind]} />
        </clipPath>
      </defs>
      <path d={BODY[kind]} fill={`url(#${id})`} fillOpacity={found ? 1 : 0.6} stroke={STROKE_KINDS.has(kind) ? base : 'none'} strokeWidth={STROKE_KINDS.has(kind) ? 3 : 0} strokeLinecap="round" />
      {found && (
        <g clipPath={`url(#${id}-c)`} opacity={0.85}>
          {pat === 'stripes' && [22, 30, 38].map((y) => <rect key={y} x={0} y={y - 1.5} width={120} height={3} fill={acc} />)}
          {pat === 'bands' && [34, 50, 66, 82].map((x) => <rect key={x} x={x} y={0} width={6} height={60} fill={acc} />)}
          {pat === 'spots' &&
            [
              [40, 24],
              [56, 34],
              [70, 22],
              [84, 32],
              [48, 40],
              [64, 28],
              [30, 32],
            ].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={3} fill={acc} />)}
          {(pat === 'glow' || c.glow) &&
            [30, 44, 58, 72, 86].map((x) => <circle key={x} cx={x} cy={36} r={2} fill={acc} />)}
        </g>
      )}
      {found && kind !== 'jelly' && kind !== 'crab' && kind !== 'octopus' && <circle cx={kind === 'ray' ? 78 : kind === 'seahorse' ? 66 : 98} cy={kind === 'seahorse' ? 16 : 27} r={2.2} fill="#0b1a22" />}
    </svg>
  );
}
