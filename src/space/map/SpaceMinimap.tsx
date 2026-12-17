'use client';
/**
 * 우주 미니맵(우측 상단, 바다 미니맵 자리): 지구 위에서 내려다본 고정 지도(큰 우주 지도 M과 같은 방향).
 * 지도는 돌지 않고, 내 위치 점과 보는 방향 화살표만 움직인다. 행성은 실제 크기 비율의 원 + 아이콘(작아도 최소 크기),
 * 별자리 조각은 점(찾은 것은 금색), 우주 친구는 그 사람 색 점, 길 안내 목표는 노란 테두리와 점선.
 * 캔버스를 약 15fps로 직접 그린다(React 리렌더 없음). 클릭하면 우주 지도(M).
 */
import { useEffect, useRef } from 'react';
import { useGame } from '@/src/store/game';
import { useStarbook } from '@/src/store/starbook';
import { net } from '@/src/net/NetClient';
import { spaceFlight } from '../flightState';
import { headingOnMap, mapExtent, spaceTargets, topDown, useSpaceNav, viewBasis } from './spaceTargets';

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
      const R = W / 2 - 4 * dpr;
      const cx = W / 2;
      const cy = W / 2;
      const me = spaceFlight.ctrl.pos;
      const found = new Set(useStarbook.getState().found.map((f) => f.id));
      const nav = useSpaceNav.getState().target;
      const targets = spaceTargets(spaceFlight.ctrl, found);
      const scale = R / mapExtent(targets);
      g.clearRect(0, 0, W, W);
      // 바탕(원) + 지구 중심 거리 링
      g.save();
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.clip();
      g.fillStyle = 'rgba(8,10,30,0.88)';
      g.fillRect(0, 0, W, W);
      g.strokeStyle = 'rgba(230,247,249,0.08)';
      g.lineWidth = dpr;
      for (const r of [1000, 2000, 3000, 4000, 5000]) {
        g.beginPath();
        g.arc(cx, cy, r * scale, 0, Math.PI * 2);
        g.stroke();
      }
      const mp = topDown(me, cx, cy, scale);
      // 길 안내 점선
      const navT = targets.find((t) => t.id === nav);
      if (navT) {
        const tp = topDown(navT.pos, cx, cy, scale);
        g.setLineDash([3 * dpr, 3 * dpr]);
        g.strokeStyle = 'rgba(255,210,122,0.85)';
        g.lineWidth = 1.2 * dpr;
        g.beginPath();
        g.moveTo(mp.x, mp.y);
        g.lineTo(tp.x, tp.y);
        g.stroke();
        g.setLineDash([]);
      }
      // 별자리 조각 먼저, 행성은 위에
      for (const t of targets) {
        if (t.kind !== 'star') continue;
        const p = topDown(t.pos, cx, cy, scale);
        g.fillStyle = t.color;
        g.globalAlpha = t.found ? 0.55 : 0.95;
        g.beginPath();
        g.arc(p.x, p.y, (t.found ? 1.3 : 1.8) * dpr, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
        if (t.id === nav) {
          g.strokeStyle = '#ffd27a';
          g.lineWidth = 1.5 * dpr;
          g.beginPath();
          g.arc(p.x, p.y, 5 * dpr, 0, Math.PI * 2);
          g.stroke();
        }
      }
      for (const t of targets) {
        if (t.kind !== 'planet') continue;
        const p = topDown(t.pos, cx, cy, scale);
        const r = Math.max(3.5 * dpr, t.radius * scale);
        g.fillStyle = t.color;
        g.globalAlpha = t.id === 'earth' ? 0.8 : 1;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
        if (t.id !== 'earth') {
          g.font = `${11 * dpr}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(t.emoji, p.x, p.y - r - 6 * dpr);
        }
        if (t.id === nav) {
          g.strokeStyle = '#ffd27a';
          g.lineWidth = 1.5 * dpr;
          g.beginPath();
          g.arc(p.x, p.y, r + 3 * dpr, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // 우주 친구
      for (const peer of net.store.peers.values()) {
        const q = peer.space.last;
        if (!q) continue;
        const p = topDown(q, cx, cy, scale);
        g.fillStyle = peer.color;
        g.strokeStyle = '#ffffff';
        g.lineWidth = dpr;
        g.beginPath();
        g.arc(p.x, p.y, 2.6 * dpr, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      // 나: 퍼지는 링 + 보는 방향 화살표(지도는 그대로, 화살표만 돈다)
      const pulse = (now / 900) % 1;
      g.strokeStyle = `rgba(95,212,214,${1 - pulse})`;
      g.lineWidth = 1.5 * dpr;
      g.beginPath();
      g.arc(mp.x, mp.y, (4 + pulse * 9) * dpr, 0, Math.PI * 2);
      g.stroke();
      const head = headingOnMap(viewBasis.fwd);
      g.save();
      g.translate(mp.x, mp.y);
      g.fillStyle = '#5FD4D6';
      g.strokeStyle = '#05071a';
      g.lineWidth = dpr;
      if (head === null) {
        g.beginPath();
        g.arc(0, 0, 3.5 * dpr, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else {
        g.rotate(head);
        g.beginPath();
        g.moveTo(8 * dpr, 0);
        g.lineTo(-5 * dpr, -5 * dpr);
        g.lineTo(-2 * dpr, 0);
        g.lineTo(-5 * dpr, 5 * dpr);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.restore();
      g.restore();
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
