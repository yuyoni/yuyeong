'use client';
/**
 * 우측 상단 세계 미니맵: world-map.png 전체 + 내 위치(점·퍼지는 링·진행 방향 화살표) + 다른 플레이어 점.
 * 캔버스를 약 15fps로 직접 그린다(React 리렌더 없음). 클릭하면 세계 지도(M).
 */
import { useEffect, useRef } from 'react';
import { BASE_PATH } from '@/src/lib/constants';
import { formatLatLon, lonLatToMap } from '@/src/lib/format';
import { player } from '@/src/game/player/playerState';
import { remotePeers } from '@/src/net/peerRegistry';
import { useGame } from '@/src/store/game';

const LAGOON = '#5FD4D6';
const FOAM = '#E6F7F9';

export function Minimap({ width, height }: { width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const togglePanel = useGame((s) => s.togglePanel);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    const img = new Image();
    img.src = `${BASE_PATH}/world/world-map.png`;
    const pt = { x: 0, y: 0 };
    let raf = 0;
    let last = 0;
    let lastCaption = 0;

    // 경도 wrap: 가장자리 근처 점은 반대편에도 그린다
    const dotWrapped = (x: number, y: number, r: number) => {
      for (const ox of [0, -width, width]) {
        const px = x + ox;
        if (px < -r * 4 || px > width + r * 4) continue;
        g.beginPath();
        g.arc(px, y, r, 0, Math.PI * 2);
        g.fill();
      }
    };

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 66) return;
      last = t;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);
      if (img.complete && img.naturalWidth > 0) g.drawImage(img, 0, 0, width, height);
      // 다른 플레이어
      g.fillStyle = FOAM;
      for (const p of remotePeers.values()) {
        lonLatToMap(p.lat, p.lon, width, height, pt);
        dotWrapped(pt.x, pt.y, 1.5);
      }
      // 나: 퍼지는 링 + 점 + 진행 방향 화살표
      lonLatToMap(player.geo.lat, player.geo.lon, width, height, pt);
      const ph = (t % 1600) / 1600;
      for (const ox of [0, -width, width]) {
        const x = pt.x + ox;
        if (x < -20 || x > width + 20) continue;
        g.strokeStyle = `rgba(95, 212, 214, ${(1 - ph) * 0.8})`;
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(x, pt.y, 2.5 + ph * 7, 0, Math.PI * 2);
        g.stroke();
        // 화살표: heading(로컬 -Z=북) → 지도(위=북)
        const h = player.heading;
        const dx = -Math.sin(h);
        const dy = -Math.cos(h);
        g.fillStyle = LAGOON;
        g.beginPath();
        g.moveTo(x + dx * 8, pt.y + dy * 8);
        g.lineTo(x + dx * 3.5 - dy * 2.6, pt.y + dy * 3.5 + dx * 2.6);
        g.lineTo(x + dx * 3.5 + dy * 2.6, pt.y + dy * 3.5 - dx * 2.6);
        g.closePath();
        g.fill();
        g.beginPath();
        g.arc(x, pt.y, 2.5, 0, Math.PI * 2);
        g.fill();
      }
      if (t - lastCaption > 250 && caption.current) {
        lastCaption = t;
        caption.current.textContent = formatLatLon(player.geo.lat, player.geo.lon);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [width, height]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label="세계 지도 열기 (M)"
        title="세계 지도 (M)"
        onClick={() => togglePanel('map')}
        className="glass pointer-events-auto block overflow-hidden !rounded-xl p-0 transition-transform hover:scale-[1.02]"
        style={{ width, height }}
      >
        <canvas ref={canvas} style={{ width, height, display: 'block' }} />
      </button>
      <div ref={caption} className="glass tabular !rounded-full px-2 py-0.5 text-caption text-foam" />
    </div>
  );
}
