'use client';
/**
 * 세계 지도 모달(M, 02 문서 3.5): world-map.png + 30° 격자 + 방문 국가 육지 sun 35% 오버레이,
 * 내 위치(lagoon 10px 점 + 퍼지는 링), 다른 플레이어(foam 5px). 휠 줌 1~6배, 드래그 팬.
 * 캔버스는 열려 있는 동안만 rAF로 그린다(React 리렌더 없음).
 */
import { Compass } from './Compass';
import { MapPin, X } from 'lucide-react';
import { copyMyLocation } from './shareLink';
import { useEffect, useRef } from 'react';
import { BASE_PATH, RASTER } from '@/src/lib/constants';
import { lonLatToMap } from '@/src/lib/format';
import { engine } from '@/src/game/engine';
import { player } from '@/src/game/player/playerState';
import { remotePeers } from '@/src/net/peerRegistry';
import { useGame } from '@/src/store/game';
import { useRealm } from '@/src/space/flightState';
import { formatKm, usePassport } from '@/src/store/passport';
import { IconButton, useFocusTrap } from './components/controls';
import { clampView, zoomAt } from '@/src/lib/mapView';

/** 방문 국가 육지 오버레이(lowres 2048×1024 → 캔버스). 국가 인덱스 집합이 같으면 재사용 */
function buildVisitedOverlay(visited: Set<number>): HTMLCanvasElement | null {
  const px = engine.world.lowresPixels();
  if (!px || visited.size === 0) return null;
  const w = RASTER.lowresWidth;
  const h = RASTER.lowresHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    // R < 128 = 육지(SDF 음수), B = 국가 인덱스
    if (px[o] < 128 && visited.has(px[o + 2])) {
      d[o] = 255;
      d[o + 1] = 210;
      d[o + 2] = 122;
      d[o + 3] = 89; // 35%
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function WorldMap() {
  // 우주에서는 우주 지도(SpaceMap)가 대신 열린다
  const mapOpen = useGame((s) => s.panels.map);
  const inSpace = useRealm((s) => s.realm === 'space');
  const open = mapOpen && !inSpace;
  const togglePanel = useGame((s) => s.togglePanel);
  const stamps = usePassport((s) => s.stamps);
  const km = usePassport((s) => s.distanceKm);
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useFocusTrap(root, open);

  useEffect(() => {
    if (!open) return;
    const c = canvas.current;
    const b = box.current;
    if (!c || !b) return;
    const g = c.getContext('2d');
    if (!g) return;
    const img = new Image();
    img.src = `${BASE_PATH}/world/world-map.png`;
    const visited = new Set<number>();
    for (const s of stamps) {
      const e = engine.regions.countryByA3(s.a3);
      if (e) visited.add(e.i);
    }
    const overlay = buildVisitedOverlay(visited);

    // 처음엔 내 위치 중심, 2배
    const me = lonLatToMap(player.geo.lat, player.geo.lon, 1, 1);
    let view = clampView({ zoom: 2, cx: me.x, cy: me.y });
    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      const r = b.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width;
      h = r.height;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(b);

    const pt = { x: 0, y: 0 };
    const toScreen = (lat: number, lon: number) => {
      lonLatToMap(lat, lon, 1, 1, pt);
      pt.x = (pt.x - view.cx) * view.zoom * w + w / 2;
      pt.y = (pt.y - view.cy) * view.zoom * h + h / 2;
      return pt;
    };

    let raf = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#031B2E';
      g.fillRect(0, 0, w, h);
      // 지도 원본에서 보이는 영역만 잘라 그린다
      const sx0 = view.cx - 0.5 / view.zoom;
      const sy0 = view.cy - 0.5 / view.zoom;
      const sw = 1 / view.zoom;
      g.imageSmoothingEnabled = view.zoom < 3;
      if (img.complete && img.naturalWidth > 0) {
        g.drawImage(img, sx0 * img.naturalWidth, sy0 * img.naturalHeight, sw * img.naturalWidth, sw * img.naturalHeight, 0, 0, w, h);
      }
      if (overlay) g.drawImage(overlay, sx0 * overlay.width, sy0 * overlay.height, sw * overlay.width, sw * overlay.height, 0, 0, w, h);
      // 30° 격자(mist 15%)
      g.strokeStyle = 'rgba(159, 195, 204, 0.15)';
      g.lineWidth = 1;
      g.beginPath();
      for (let lon = -180; lon <= 180; lon += 30) {
        const x = toScreen(0, lon === 180 ? 179.9999 : lon).x;
        g.moveTo(x, 0);
        g.lineTo(x, h);
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        const y = toScreen(lat, 0).y;
        g.moveTo(0, y);
        g.lineTo(w, y);
      }
      g.stroke();
      // 다른 플레이어
      g.fillStyle = '#E6F7F9';
      for (const p of remotePeers.values()) {
        toScreen(p.lat, p.lon);
        g.beginPath();
        g.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
        g.fill();
      }
      // 나
      toScreen(player.geo.lat, player.geo.lon);
      const ph = (t % 1600) / 1600;
      g.strokeStyle = `rgba(95, 212, 214, ${(1 - ph) * 0.85})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(pt.x, pt.y, 5 + ph * 16, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#1FA2B8';
      g.strokeStyle = '#E6F7F9';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    };
    raf = requestAnimationFrame(draw);

    // 휠 줌(커서 기준), 드래그 팬
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      view = zoomAt(view, Math.exp(-e.deltaY * 0.0015), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    let drag: { x: number; y: number; cx: number; cy: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
      c.setPointerCapture(e.pointerId);
      c.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      view = clampView({ zoom: view.zoom, cx: drag.cx - (e.clientX - drag.x) / (w * view.zoom), cy: drag.cy - (e.clientY - drag.y) / (h * view.zoom) });
    };
    const onUp = () => {
      drag = null;
      c.style.cursor = 'grab';
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    c.addEventListener('pointerdown', onDown);
    c.addEventListener('pointermove', onMove);
    c.addEventListener('pointerup', onUp);
    c.addEventListener('pointercancel', onUp);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener('wheel', onWheel);
      c.removeEventListener('pointerdown', onDown);
      c.removeEventListener('pointermove', onMove);
      c.removeEventListener('pointerup', onUp);
      c.removeEventListener('pointercancel', onUp);
    };
  }, [open, stamps]);

  if (!open) return null;
  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="세계 지도"
      className="anim-fade fixed inset-0 z-30 flex flex-col bg-abyss/85 p-[max(12px,env(safe-area-inset-top))] sm:p-8"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) togglePanel('map', false);
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-title font-bold text-foam">세계 지도</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void copyMyLocation()}
            className="glass flex h-9 items-center gap-1.5 !rounded-[10px] px-3 text-caption font-semibold text-foam hover:bg-ocean/60"
          >
            <MapPin size={16} aria-hidden /> 내 위치 링크 복사
          </button>
          <IconButton label="닫기 (Esc)" onClick={() => togglePanel('map', false)} side="left">
            <X size={18} />
          </IconButton>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {/* 2:1 비율 유지 */}
        <div ref={box} className="relative aspect-[2/1] max-h-full w-full overflow-hidden rounded-2xl border border-foam/10" style={{ maxWidth: 'calc((100vh - 180px) * 2)' }}>
          <canvas ref={canvas} aria-label="세계 지도 캔버스(휠로 확대, 드래그로 이동)" className="block h-full w-full cursor-grab touch-none" />
          <div className="pointer-events-none absolute right-3 top-3">
            <Compass fixed size={48} />
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-caption text-mist">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-lagoon ring-2 ring-foam/70" /> 나
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-foam" /> 다른 사람
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm bg-sun/35" /> 방문한 나라
        </span>
        <span className="tabular text-body text-foam">
          방문 {stamps.length}개국 · 총 유영 거리 {formatKm(km)}
        </span>
        <span>휠로 확대 · 드래그로 이동</span>
      </div>
    </div>
  );
}
