'use client';
/**
 * 방위 스트립(B-3, 선택): 화면 상단 중앙 320px. 카메라 방향 ±90° 범위의 방위 눈금이 스크롤되고,
 * 기준 방위는 나침반과 같은 카메라 방위(lib/compass.compassView). 주변 다른 플레이어(1km 안, 각자 색 점)와 가까운 해안 방향(🏝)을 표시한다. 데스크톱 전용.
 */
import { useEffect, useRef } from 'react';
import { input } from '@/src/input/state';
import { player } from '@/src/game/player/playerState';
import { engine } from '@/src/game/engine';
import { remotePeers } from '@/src/net/peerRegistry';
import { bearingBetween, bearingFromXZ, compassView, octant, relativeBearing, stripTicks, type CompassView } from '@/src/lib/compass';
import { DEG, unitsPerDegLon } from '@/src/world/geo';

const W = 320;
const H = 34;
const RANGE = 90;
const PEER_MAX_U = 1000;
/** 해안 SDF(px) 이하일 때만 해안 마커(≈ 2.6km) */
const COAST_MAX_PX = 60;

export function HeadingStrip() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    g.scale(dpr, dpr);
    const ticks: { rel: number; deg: number }[] = [];
    const grad = { x: 0, z: 0 };
    let coastBearing = -1;
    let lastCoast = -1e9;
    let raf = 0;
    const view: CompassView = { cam: 0, dialRot: 0, needleRot: 0, caption: '' };
    const px = (rel: number) => W / 2 + (rel / RANGE) * (W / 2 - 8);
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const cam = compassView(input.yaw, player.heading, view).cam;
      g.clearRect(0, 0, W, H);
      // 눈금: 15°마다, 45°마다 글자
      const n = stripTicks(cam, RANGE, 15, ticks);
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      for (let i = 0; i < n; i++) {
        const k = ticks[i];
        const x = px(k.rel);
        const fade = 1 - Math.abs(k.rel) / RANGE;
        const cardinal = k.deg % 45 === 0;
        g.globalAlpha = 0.25 + 0.75 * fade;
        g.strokeStyle = k.deg === 0 ? '#ff7a6b' : 'rgba(230,247,249,0.7)';
        g.lineWidth = cardinal ? 1.6 : 1;
        g.beginPath();
        g.moveTo(x, H - 4);
        g.lineTo(x, H - (cardinal ? 12 : 8));
        g.stroke();
        if (cardinal) {
          g.font = k.deg % 90 === 0 ? '700 12px Pretendard Variable, sans-serif' : '600 10px Pretendard Variable, sans-serif';
          g.fillStyle = k.deg === 0 ? '#ff7a6b' : '#e6f7f9';
          g.fillText(octant(k.deg), x, H - 15);
        }
      }
      g.globalAlpha = 1;
      // 해안 방향(0.5초마다 계산)
      if (t - lastCoast > 500) {
        lastCoast = t;
        coastBearing = -1;
        const coastPx = engine.world.sampleCoast(player.geo.lon, player.geo.lat);
        if (coastPx < COAST_MAX_PX) {
          engine.world.coastGradient(player.geo.lon, player.geo.lat, grad);
          // 기울기는 바다 쪽(+): 해안은 반대 방향
          if (grad.x !== 0 || grad.z !== 0) coastBearing = bearingFromXZ(-grad.x, -grad.z);
        }
      }
      if (coastBearing >= 0) {
        const rel = relativeBearing(coastBearing, cam);
        if (Math.abs(rel) <= RANGE) {
          g.font = '12px sans-serif';
          g.fillText('🏝', px(rel), 13);
        }
      }
      // 주변 사람
      const lat0 = player.geo.lat;
      const lon0 = player.geo.lon;
      const kx = unitsPerDegLon(lat0);
      for (const p of remotePeers.values()) {
        let dLon = (p.lon - lon0) % 360;
        if (dLon > 180) dLon -= 360;
        if (dLon <= -180) dLon += 360;
        const dist = Math.hypot(dLon * kx, (p.lat - lat0) * DEG);
        if (dist > PEER_MAX_U || dist < 1) continue;
        const rel = relativeBearing(bearingBetween(lat0, lon0, p.lat, p.lon), cam);
        if (Math.abs(rel) > RANGE) continue;
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(px(rel), 7, 3.5, 0, Math.PI * 2);
        g.fill();
      }
      // 가운데 기준선
      g.fillStyle = '#5fd4d6';
      g.beginPath();
      g.moveTo(W / 2 - 4, H);
      g.lineTo(W / 2 + 4, H);
      g.lineTo(W / 2, H - 5);
      g.closePath();
      g.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="pointer-events-none fixed left-1/2 top-3 z-10 -translate-x-1/2">
      <div className="glass !rounded-xl" style={{ width: W, height: H }}>
        <canvas ref={canvas} style={{ width: W, height: H, display: 'block' }} aria-hidden />
      </div>
    </div>
  );
}
