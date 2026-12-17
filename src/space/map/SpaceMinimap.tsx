'use client';
/**
 * 우주 미니맵(우측 상단, 바다 미니맵 자리): 나를 가운데 둔 레이더. 위 = 지금 보는 방향.
 * 거리는 로그 눈금(가운데 링 100km · 1,000km · 10,000km). 행성은 아이콘, 별자리 조각은 점(찾은 것은 금색),
 * 우주 친구는 그 사람 색 점. 내 위·아래에 있으면 ▲▼. 길 안내 목표는 노란 테두리. 클릭하면 우주 지도(M).
 * 캔버스를 약 15fps로 직접 그린다(React 리렌더 없음).
 */
import { useEffect, useRef } from 'react';
import { useGame } from '@/src/store/game';
import { useStarbook } from '@/src/store/starbook';
import { net } from '@/src/net/NetClient';
import { spaceFlight } from '../flightState';
import { SPACE } from '../spaceMath';
import { radarPoint, radarRadius, spaceTargets, useSpaceNav, viewBasis } from './spaceTargets';

/** 로그 눈금: d0(u) 안은 거의 선형, dmax(u)가 가장자리 */
export const RADAR = { d0: 60, dmax: 6000 } as const;
/** 눈금 링(km). 글자는 바깥 두 개만(가운데는 좁아서 겹친다) */
const RINGS_KM = [100, 1000, 10000];

export function SpaceMinimap({ size }: { size: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const togglePanel = useGame((s) => s.togglePanel);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(size * dpr);
    c.height = Math.round(size * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 66) return;
      last = now;
      const W = c.width;
      const R = W / 2 - 6 * dpr;
      const cx = W / 2;
      const cy = W / 2;
      g.clearRect(0, 0, W, W);
      // 바탕
      const bg = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      bg.addColorStop(0, 'rgba(30,40,80,0.85)');
      bg.addColorStop(1, 'rgba(8,10,28,0.85)');
      g.fillStyle = bg;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(230,247,249,0.12)';
      g.lineWidth = dpr;
      g.font = `${9 * dpr}px Pretendard, sans-serif`;
      g.fillStyle = 'rgba(230,247,249,0.35)';
      g.textAlign = 'center';
      for (const km of RINGS_KM) {
        const rr = radarRadius(km / SPACE.kmPerUnit, RADAR.d0, RADAR.dmax) * R;
        g.beginPath();
        g.arc(cx, cy, rr, 0, Math.PI * 2);
        g.stroke();
        if (km >= 1000) g.fillText(km >= 10000 ? '1만km' : '1천km', cx + rr * 0.72, cy + rr * 0.72);
      }
      // 시야(위쪽 부채꼴)
      g.fillStyle = 'rgba(95,212,214,0.08)';
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, R, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
      g.closePath();
      g.fill();
      const me = spaceFlight.ctrl.pos;
      const found = new Set(useStarbook.getState().found.map((f) => f.id));
      const nav = useSpaceNav.getState().target;
      const targets = spaceTargets(spaceFlight.ctrl, found);
      // 별자리 조각 먼저, 행성은 위에
      targets.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'star' ? -1 : 1));
      for (const t of targets) {
        const rel = { x: t.pos.x - me.x, y: t.pos.y - me.y, z: t.pos.z - me.z };
        const p = radarPoint(rel, viewBasis, RADAR.d0, RADAR.dmax);
        const x = cx + p.x * R;
        const y = cy + p.y * R;
        const hl = nav === t.id;
        if (t.kind === 'star') {
          g.fillStyle = t.color;
          g.globalAlpha = t.found ? 0.6 : 0.95;
          g.beginPath();
          g.arc(x, y, (t.found ? 1.6 : 2.2) * dpr, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
        } else {
          // 가까우면 크기(각지름)를 반영한 원, 멀면 아이콘
          g.fillStyle = t.color;
          g.beginPath();
          g.arc(x, y, 3.2 * dpr, 0, Math.PI * 2);
          g.fill();
          g.font = `${11 * dpr}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(t.emoji, x, y - 9 * dpr);
        }
        // 위·아래(30° 넘게)
        if (Math.abs(p.elev) > 0.5 && p.dist > 30) {
          g.fillStyle = 'rgba(230,247,249,0.7)';
          g.font = `${7 * dpr}px sans-serif`;
          g.fillText(p.elev > 0 ? '▲' : '▼', x + 6 * dpr, y + 5 * dpr);
        }
        if (hl) {
          g.strokeStyle = '#ffd27a';
          g.lineWidth = 1.5 * dpr;
          g.beginPath();
          g.arc(x, y, 7 * dpr, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // 우주 친구
      for (const peer of net.store.peers.values()) {
        const q = peer.space.last;
        if (!q) continue;
        const p = radarPoint({ x: q.x - me.x, y: q.y - me.y, z: q.z - me.z }, viewBasis, RADAR.d0, RADAR.dmax);
        g.fillStyle = peer.color;
        g.strokeStyle = '#ffffff';
        g.lineWidth = dpr;
        g.beginPath();
        g.arc(cx + p.x * R, cy + p.y * R, 3 * dpr, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      // 나(가운데 화살표 = 보는 방향)
      g.fillStyle = '#5FD4D6';
      g.beginPath();
      g.moveTo(cx, cy - 7 * dpr);
      g.lineTo(cx - 5 * dpr, cy + 5 * dpr);
      g.lineTo(cx, cy + 2 * dpr);
      g.lineTo(cx + 5 * dpr, cy + 5 * dpr);
      g.closePath();
      g.fill();
      // 테두리
      g.strokeStyle = 'rgba(230,247,249,0.25)';
      g.lineWidth = 1.5 * dpr;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size]);
  return (
    <button
      type="button"
      aria-label="우주 지도 열기 (M)"
      onClick={() => togglePanel('map')}
      className="pointer-events-auto block rounded-full shadow-lg"
      style={{ width: size, height: size }}
    >
      <canvas ref={canvas} style={{ width: size, height: size }} className="block" />
    </button>
  );
}
