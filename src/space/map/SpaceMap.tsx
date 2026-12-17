'use client';
/**
 * 우주 지도(M, 우주에서): 지구 위에서 내려다본 평면에 행성·별자리 조각·나·우주 친구.
 * 휠·핀치로 확대, 드래그로 이동. 오른쪽 목록에서 고르면 "길 안내"(화면에 핀·화살표) 또는 "그쪽 보기"(카메라를 돌린다).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigation, Eye, Rocket, X } from 'lucide-react';
import { flyTo } from '../SpaceClickTargets';
import { useGame } from '@/src/store/game';
import { useStarbook } from '@/src/store/starbook';
import { net } from '@/src/net/NetClient';
import { IconButton } from '@/src/ui/components/controls';
import { spaceFlight, useRealm } from '../flightState';
import { unitsToKm, type Ground } from '../spaceMath';
import { faceTarget } from '../faceTarget';
import { headingOnMap, mapExtent, spaceTargets, surfaceDist, topDown, useSpaceNav, viewBasis, type SpaceTarget } from './spaceTargets';

const fmt = (n: number) => Math.round(n).toLocaleString('ko-KR');

export function SpaceMap() {
  const open = useGame((s) => s.panels.map);
  const space = useRealm((s) => s.realm === 'space');
  return open && space ? <MapPanel /> : null;
}

function MapPanel() {
  const togglePanel = useGame((s) => s.togglePanel);
  const foundList = useStarbook((s) => s.found);
  const nav = useSpaceNav((s) => s.target);
  const setNav = useSpaceNav((s) => s.set);
  const [sel, setSel] = useState<string | null>(nav);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef({ scale: 0, ox: 0, oy: 0 });
  const targets = useMemo(() => spaceTargets(spaceFlight.ctrl, new Set(foundList.map((f) => f.id))), [foundList]);
  const me = spaceFlight.ctrl.pos;
  const rows = useMemo(
    () => targets.map((t) => ({ t, km: unitsToKm(surfaceDist(t, me)) })).sort((a, b) => (a.t.kind === b.t.kind ? a.km - b.km : a.t.kind === 'planet' ? -1 : 1)),
    [targets, me],
  );
  const close = () => togglePanel('map', false);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = () => {
      c.width = Math.round(c.clientWidth * dpr);
      c.height = Math.round(c.clientHeight * dpr);
      if (view.current.scale === 0) view.current.scale = Math.min(c.width, c.height) / (2 * mapExtent(targets));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    // 확대·이동
    let drag: { x: number; y: number } | null = null;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const k = Math.exp(-e.deltaY * 0.0015);
      view.current.scale = Math.max(0.01 * dpr, Math.min(3 * dpr, view.current.scale * k));
    };
    const onDown = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      view.current.ox += (e.clientX - drag.x) * dpr;
      view.current.oy += (e.clientY - drag.y) * dpr;
      drag = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => {
      drag = null;
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    c.addEventListener('pointerdown', onDown);
    c.addEventListener('pointermove', onMove);
    c.addEventListener('pointerup', onUp);
    c.addEventListener('pointercancel', onUp);
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const W = c.width;
      const H = c.height;
      const { scale, ox, oy } = view.current;
      const cx = W / 2 + ox;
      const cy = H / 2 + oy;
      g.fillStyle = '#05071a';
      g.fillRect(0, 0, W, H);
      // 거리 링(지구 중심 1,000·2,000·3,000·4,000u)
      g.strokeStyle = 'rgba(230,247,249,0.08)';
      g.lineWidth = dpr;
      for (const r of [1000, 2000, 3000, 4000]) {
        g.beginPath();
        g.arc(cx, cy, r * scale, 0, Math.PI * 2);
        g.stroke();
      }
      const now = spaceFlight.ctrl.pos;
      const navId = useSpaceNav.getState().target;
      // 나 → 길 안내 목표 선
      const navT = targets.find((t) => t.id === navId);
      const mp = topDown(now, cx, cy, scale);
      if (navT) {
        const tp = topDown(navT.pos, cx, cy, scale);
        g.setLineDash([6 * dpr, 6 * dpr]);
        g.strokeStyle = 'rgba(255,210,122,0.7)';
        g.beginPath();
        g.moveTo(mp.x, mp.y);
        g.lineTo(tp.x, tp.y);
        g.stroke();
        g.setLineDash([]);
      }
      for (const t of targets) {
        const p = topDown(t.pos, cx, cy, scale);
        const r = Math.max(t.kind === 'planet' ? 5 * dpr : 2.5 * dpr, t.radius * scale);
        g.fillStyle = t.color;
        g.globalAlpha = t.kind === 'star' && t.found ? 0.55 : 1;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
        if (t.id === sel || t.id === navId) {
          g.strokeStyle = '#ffd27a';
          g.lineWidth = 2 * dpr;
          g.beginPath();
          g.arc(p.x, p.y, r + 5 * dpr, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = 'rgba(230,247,249,0.85)';
        g.font = `${(t.kind === 'planet' ? 13 : 10) * dpr}px Pretendard, "Apple SD Gothic Neo", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'top';
        g.fillText(t.kind === 'planet' ? `${t.emoji} ${t.name}` : t.name, p.x, p.y + r + 4 * dpr);
      }
      for (const peer of net.store.peers.values()) {
        const q = peer.space.last;
        if (!q) continue;
        const p = topDown(q, cx, cy, scale);
        g.fillStyle = peer.color;
        g.beginPath();
        g.arc(p.x, p.y, 4 * dpr, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(230,247,249,0.8)';
        g.font = `${10 * dpr}px Pretendard, sans-serif`;
        g.fillText(peer.name, p.x, p.y + 6 * dpr);
      }
      // 나(깜박이는 링)
      const pulse = 6 + 4 * Math.sin(performance.now() / 250);
      g.strokeStyle = '#5FD4D6';
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.arc(mp.x, mp.y, pulse * dpr, 0, Math.PI * 2);
      g.stroke();
      // 보는 방향 화살표(미니맵과 같다)
      const head = headingOnMap(viewBasis.fwd);
      g.save();
      g.translate(mp.x, mp.y);
      g.fillStyle = '#5FD4D6';
      g.beginPath();
      if (head === null) g.arc(0, 0, 3.5 * dpr, 0, Math.PI * 2);
      else {
        g.rotate(head);
        g.moveTo(11 * dpr, 0);
        g.lineTo(-6 * dpr, -6 * dpr);
        g.lineTo(-2 * dpr, 0);
        g.lineTo(-6 * dpr, 6 * dpr);
        g.closePath();
      }
      g.fill();
      g.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener('wheel', onWheel);
      c.removeEventListener('pointerdown', onDown);
      c.removeEventListener('pointermove', onMove);
      c.removeEventListener('pointerup', onUp);
      c.removeEventListener('pointercancel', onUp);
    };
  }, [targets, sel]);

  const pick = (t: SpaceTarget) => {
    setSel(t.id);
    // 지도를 그 목표 쪽으로 옮긴다
    const c = canvas.current;
    if (c) {
      view.current.ox = -t.pos.x * view.current.scale;
      view.current.oy = -t.pos.z * view.current.scale;
    }
  };
  const selT = targets.find((t) => t.id === sel) ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="우주 지도"
      className="anim-fade fixed inset-0 z-30 flex flex-col bg-abyss/85 p-[max(12px,env(safe-area-inset-top))] sm:p-8"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-title font-bold text-foam">🌌 우주 지도</h2>
        <IconButton label="닫기 (Esc)" onClick={close} side="left">
          <X size={18} />
        </IconButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
        <div className="relative min-h-[240px] flex-1 overflow-hidden rounded-2xl border border-foam/10">
          <canvas ref={canvas} aria-label="우주 지도 캔버스(휠로 확대, 드래그로 이동)" className="block h-full w-full cursor-grab touch-none" />
          <p className="pointer-events-none absolute bottom-2 left-3 text-caption text-mist">지구 위에서 내려다본 모습 · 휠 확대 · 드래그 이동</p>
        </div>
        <div className="glass flex max-h-[40vh] w-full flex-col md:max-h-none md:w-80">
          {selT && (
            <div className="border-b border-foam/10 p-3">
              <div className="text-body font-bold text-foam">
                {selT.emoji} {selT.name}
              </div>
              <div className="text-caption text-mist">
                {selT.hint} · {fmt(unitsToKm(surfaceDist(selT, me)))} km
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNav(nav === selT.id ? null : selT.id);
                    if (nav !== selT.id) {
                      faceTarget(selT.pos);
                      close();
                    }
                  }}
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-lagoon text-body font-bold text-abyss hover:bg-shallow"
                >
                  <Navigation size={16} /> {nav === selT.id ? '안내 끄기' : '길 안내'}
                </button>
                {selT.kind === 'planet' && selT.id !== 'earth' && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      flyTo(selT.id as Ground);
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-xl bg-sun px-3 text-body font-bold text-abyss hover:brightness-110"
                  >
                    <Rocket size={16} /> 돌진
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    faceTarget(selT.pos);
                    close();
                  }}
                  className="glass flex h-9 items-center gap-1.5 !rounded-xl px-3 text-body font-semibold text-foam hover:bg-ocean/60"
                >
                  <Eye size={16} /> 그쪽 보기
                </button>
              </div>
            </div>
          )}
          <ul className="min-h-0 flex-1 overflow-y-auto p-2">
            {rows.map(({ t, km }) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => pick(t)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-body text-foam hover:bg-ocean/50 ${t.id === sel ? 'bg-ocean/60' : ''}`}
                >
                  <span className="truncate">
                    {t.emoji} {t.name}
                    {t.kind === 'star' && t.found && <span className="ml-1 text-caption text-sun">등록</span>}
                  </span>
                  <span className="shrink-0 text-caption text-mist tabular">{fmt(km)} km</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
