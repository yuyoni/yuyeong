'use client';
/**
 * 나침반(B-3, 02 문서 3.3.1).
 * - 다이얼: 카메라 방향 기준으로 회전(화면 위 = 카메라가 보는 쪽). N은 coral, 8방위 눈금.
 * - 바늘: 플레이어 몸 방향(진행 방향). 캡션 "NE 42°"는 카메라 방위(방위 스트립 중앙과 같은 값).
 * - 계산은 lib/compass.compassView 하나로(스트립과 공통).
 * - 클릭: 카메라가 0.6초에 걸쳐 북쪽을 바라본다.
 * 매 프레임 값은 rAF에서 DOM transform/text를 직접 갱신한다(React 리렌더 없음).
 * `fixed`면 세계 지도용 정적 나침반(북쪽 위 고정, 바늘 없음).
 */
import { useEffect, useRef } from 'react';
import { input } from '@/src/input/state';
import { player } from '@/src/game/player/playerState';
import { requestFaceNorth } from '@/src/game/player/CameraRig';
import { compassView, type CompassView } from '@/src/lib/compass';

const CARDINAL = [
  { deg: 0, label: 'N' },
  { deg: 90, label: 'E' },
  { deg: 180, label: 'S' },
  { deg: 270, label: 'W' },
] as const;
const TICKS = [0, 45, 90, 135, 180, 225, 270, 315];

function Dial() {
  return (
    <>
      {TICKS.map((d) => {
        const major = d % 90 === 0;
        return (
          <line
            key={d}
            x1="50"
            y1={major ? 6 : 8}
            x2="50"
            y2={major ? 13 : 12}
            stroke={d === 0 ? 'var(--color-coral)' : 'rgba(230,247,249,0.55)'}
            strokeWidth={major ? 2.4 : 1.6}
            strokeLinecap="round"
            transform={`rotate(${d} 50 50)`}
          />
        );
      })}
      {CARDINAL.map((c) => {
        const a = (c.deg * Math.PI) / 180;
        const r = 29;
        return (
          <text
            key={c.label}
            x={50 + Math.sin(a) * r}
            y={50 - Math.cos(a) * r}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={c.label === 'N' ? 17 : 13}
            fontWeight={c.label === 'N' ? 800 : 600}
            fill={c.label === 'N' ? 'var(--color-coral)' : 'var(--color-foam)'}
            data-cardinal={c.label}
          >
            {c.label}
          </text>
        );
      })}
    </>
  );
}

export function Compass({ size = 52, fixed = false }: { size?: number; fixed?: boolean }) {
  const dial = useRef<SVGGElement>(null);
  const needle = useRef<SVGGElement>(null);
  const caption = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (fixed) return;
    let raf = 0;
    let lastText = 0;
    const texts = dial.current ? Array.from(dial.current.querySelectorAll('text')) : [];
    const view: CompassView = { cam: 0, dialRot: 0, needleRot: 0, caption: '' };
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      compassView(input.yaw, player.heading, view);
      const cam = view.cam;
      dial.current?.setAttribute('transform', `rotate(${view.dialRot.toFixed(2)} 50 50)`);
      // 글자는 항상 똑바로: 다이얼 회전을 상쇄
      for (const el of texts) el.setAttribute('transform', `rotate(${cam.toFixed(2)} ${el.getAttribute('x')} ${el.getAttribute('y')})`);
      needle.current?.setAttribute('transform', `rotate(${view.needleRot.toFixed(2)} 50 50)`);
      if (t - lastText > 100 && caption.current) {
        lastText = t;
        const s = view.caption;
        if (caption.current.textContent !== s) caption.current.textContent = s;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [fixed]);

  const svg = (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <g ref={dial}>
        <Dial />
      </g>
      {!fixed && (
        <g ref={needle}>
          <path d="M50 22 L55 50 L50 46 L45 50 Z" fill="var(--color-shallow)" />
          <circle cx="50" cy="50" r="3.2" fill="var(--color-foam)" />
        </g>
      )}
    </svg>
  );

  if (fixed) {
    return (
      <div className="glass grid place-items-center !rounded-full" style={{ width: size, height: size }} role="img" aria-label="나침반: 위쪽이 북쪽">
        {svg}
      </div>
    );
  }

  return (
    <div className="pointer-events-auto flex items-center gap-1">
      <div ref={caption} className="glass tabular whitespace-nowrap !rounded-full px-1.5 text-[11px] leading-[16px] text-foam" aria-live="off">
        N 0°
      </div>
      <button
        type="button"
        onClick={requestFaceNorth}
        aria-label="북쪽 보기"
        title="북쪽 보기"
        className="glass grid place-items-center !rounded-full p-0 transition-transform hover:scale-105 active:scale-95"
        style={{ width: size, height: size }}
      >
        {svg}
      </button>
    </div>
  );
}
