'use client';
/**
 * 바다 하늘의 달: 우주의 달(지구 고정 자리, spaceMath.MOON_GEO 상공)이 있는 쪽 하늘에 크게 뜨고,
 * 앞면에 떡방아 찧는 토끼 무늬가 보인다(공이가 쿵쿵 움직임). 7초마다 "줴줴이야~" 말풍선.
 * - 방위는 내 위치에서 실제 달 중심 쪽을 쓰고, 고도는 9~16°로 맞춘다: 기본 카메라(살짝 내려다봄)로
 *   헤엄치면서도 지평선 위에 크게 떠 있는 달이 보이고, 지구 반대편에서도 보인다.
 * - 낮에는 옅게, 밤에는 밝게. 물속에서는 숨긴다.
 * - 누르면 우주로(달을 바라보며 발사). 마우스를 올리면 말풍선이 "눌러서 달나라로!"로 바뀐다.
 */
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, type Group, type Sprite, SRGBColorSpace } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { useGame } from '@/src/store/game';
import { anyModalOpen } from '@/src/ui/panelControl';
import { canLaunch, launchToSpace } from '@/src/space/realm';
import { smoothstep } from '@/src/lib/math';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine } from '@/src/game/engine';
import { shared } from '@/src/game/shaders/uniforms';
import { player } from '@/src/game/player/playerState';
import { MOON_GEO, SPACE, positionAbove } from '@/src/space/spaceMath';
import { drawRabbitPattern } from '@/src/space/moonRabbits/rabbitArt';
import { skyState } from './skyState';

const RAD = Math.PI / 180;
const DIST = 1900;
const ELEV = { min: 9 * RAD, max: 16 * RAD };
/** 화면에 보이는 지름(도): 실제 각지름을 이 범위로 맞춘다 */
const DIAM = { min: 9, max: 15 };
const SIZE = 256;
/** 캔버스 위쪽에 말풍선 자리(px). 달 원판은 아래 SIZE×SIZE */
const TOP = 84;
const H = SIZE + TOP;

/** 내 위치(경위도)에서 본 달 방향(로컬: +X 동, +Y 위, −Z 북)과 각지름(도). 순수 */
export function moonInSky(lat: number, lon: number, out: { x: number; y: number; z: number }): number {
  const m = positionAbove(MOON_GEO, SPACE.moonDist - SPACE.earthR, { x: 0, y: 0, z: 0 });
  const p = positionAbove({ lat, lon }, 0, { x: 0, y: 0, z: 0 });
  const dx = m.x - p.x;
  const dy = m.y - p.y;
  const dz = m.z - p.z;
  const d = Math.hypot(dx, dy, dz);
  const la = lat * RAD;
  const lo = lon * RAD;
  const east = dx * Math.cos(lo) - dz * Math.sin(lo);
  const north = -dx * Math.sin(la) * Math.sin(lo) + dy * Math.cos(la) - dz * Math.sin(la) * Math.cos(lo);
  const up = (dx * Math.cos(la) * Math.sin(lo) + dy * Math.sin(la) + dz * Math.cos(la) * Math.cos(lo)) / d;
  let elev = Math.asin(Math.max(-1, Math.min(1, up)));
  const az = Math.atan2(east, north);
  elev = Math.max(ELEV.min, Math.min(ELEV.max, elev));
  out.x = Math.sin(az) * Math.cos(elev);
  out.y = Math.sin(elev);
  out.z = -Math.cos(az) * Math.cos(elev);
  const real = (2 * Math.asin(Math.min(1, SPACE.moonR / d))) / RAD;
  return Math.max(DIAM.min, Math.min(DIAM.max, real));
}

function drawBubble(g: CanvasRenderingContext2D, text = '줴줴이야~ 🐰🐰'): void {
  g.font = '700 30px Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const w = Math.min(SIZE - 8, g.measureText(text).width + 30);
  const h = 48;
  const x = (SIZE - w) / 2;
  const y = 8;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.roundRect(x, y, w, h, 20);
  g.fill();
  g.beginPath();
  g.moveTo(SIZE / 2 - 11, y + h - 1);
  g.lineTo(SIZE / 2, y + h + 14);
  g.lineTo(SIZE / 2 + 11, y + h - 1);
  g.fill();
  g.fillStyle = '#e2557a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, SIZE / 2, y + h / 2 + 1);
}

function drawMoon(g: CanvasRenderingContext2D, pound: number, talk: boolean, hover: boolean): void {
  g.clearRect(0, 0, SIZE, H);
  if (hover) drawBubble(g, '🚀 눌러서 달나라로!');
  else if (talk) drawBubble(g);
  g.save();
  g.translate(0, TOP);
  const c = SIZE / 2;
  const r = SIZE * 0.47;
  g.save();
  g.beginPath();
  g.arc(c, c, r, 0, Math.PI * 2);
  g.clip();
  const grad = g.createRadialGradient(c - r * 0.3, c - r * 0.3, r * 0.1, c, c, r);
  grad.addColorStop(0, '#fffbe8');
  grad.addColorStop(1, '#e9dfbf');
  g.fillStyle = grad;
  g.fillRect(0, 0, SIZE, SIZE);
  // 크레이터
  g.fillStyle = 'rgba(160,150,120,0.22)';
  for (const [x, y, k] of [
    [0.25, 0.25, 0.06],
    [0.78, 0.3, 0.045],
    [0.7, 0.8, 0.07],
    [0.2, 0.75, 0.04],
    [0.5, 0.15, 0.035],
  ]) {
    g.beginPath();
    g.arc(x * SIZE, y * SIZE, k * SIZE, 0, Math.PI * 2);
    g.fill();
  }
  // 우주 달과 같은 비율(셰이더: 앞면 반지름의 0.78이 캔버스 한 변)
  const span = r * 2 * 0.78;
  g.translate(c - span / 2, c - span / 2);
  g.filter = 'blur(1.2px)';
  g.fillStyle = 'rgba(105,95,80,0.82)';
  drawRabbitPattern(g, span, pound);
  g.restore();
  // 가장자리 빛
  const halo = g.createRadialGradient(c, c, r * 0.96, c, c, r * 1.06);
  halo.addColorStop(0, 'rgba(255,248,220,0.5)');
  halo.addColorStop(1, 'rgba(255,248,220,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, SIZE, SIZE);
  g.restore();
}

export function RabbitMoon() {
  const group = useRef<Group>(null);
  const sprite = useRef<Sprite>(null);
  const hoverRef = useRef(false);
  const setHover = (v: boolean) => {
    hoverRef.current = v;
    document.body.style.cursor = v ? 'pointer' : '';
  };
  useEffect(() => () => setHover(false), []);
  /** 플레이 중이고 패널이 닫혀 있을 때만 누를 수 있다 */
  const clickable = () => {
    const g = useGame.getState();
    return g.screen === 'playing' && !anyModalOpen(g.panels) && !g.panels.chat && canLaunch();
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    // 시점 드래그가 끝난 것이면 무시
    if (e.delta > 6 || !clickable()) return;
    e.stopPropagation();
    setHover(false);
    void launchToSpace({ faceMoon: true });
  };
  const { canvas, tex } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = H;
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    return { canvas, tex };
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => {
    const g = canvas.getContext('2d');
    const dir = { x: 0, y: 1, z: 0 };
    let acc = 1;
    let lastKey = '';
    let diam = 12;
    return registerSystem(ORDER.ocean - 0.3, (dt, state) => {
      const grp = group.current;
      const sp = sprite.current;
      if (!grp || !sp) return;
      // 방향·크기는 초당 4회만(위치가 천천히 바뀜)
      acc += dt;
      if (acc > 0.25) {
        acc = 0;
        diam = moonInSky(player.geo.lat, player.geo.lon, dir);
      }
      const cam = state.camera.position;
      grp.position.set(cam.x + dir.x * DIST, cam.y + dir.y * DIST, cam.z + dir.z * DIST);
      const w = 2 * DIST * Math.tan((diam * RAD) / 2);
      sp.scale.set(w, (w * H) / SIZE, 1);
      // 낮 옅게, 밤 밝게
      const night = 1 - smoothstep(-6 * RAD, 10 * RAD, skyState.elevation);
      sp.material.opacity = 0.9 + night * 0.1;
      // 밝은 낮 하늘에서도 묻히지 않게 낮엔 회색빛으로 눌러 대비를 준다
      const k = 0.62 + night * 0.38;
      sp.material.color.setRGB(k, k * 0.98, k * 0.94);
      grp.visible = shared.uUnderwater.value < 0.5;
      // 공이: 1.2초마다 쿵(8단계로만 다시 그린다)
      const t = engine.time;
      const pound = Math.round(Math.max(0, Math.sin(t * 5.2)) * 4) / 4;
      // 7초마다 2.6초 동안 "줴줴이야~"(말풍선도 캔버스에 그린다: drei Html은 장면 전환 때 removeChild 오류)
      const talk = t % 7 < 2.6;
      const hover = hoverRef.current;
      const key = `${pound}|${talk}|${hover}`;
      if (g && key !== lastKey) {
        lastKey = key;
        drawMoon(g, pound, talk, hover);
        tex.needsUpdate = true;
      }
    });
  }, [canvas, tex]);
  return (
    <group ref={group}>
      {/* center: 스프라이트 기준점을 달 원판 중심(아래에서 SIZE/2)에 둔다 */}
      <sprite
        ref={sprite}
        renderOrder={-1}
        frustumCulled={false}
        center={[0.5, SIZE / 2 / H]}
        onClick={onClick}
        onPointerOver={(e) => {
          if (!clickable()) return;
          e.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      >
        <spriteMaterial map={tex} transparent depthWrite={false} fog={false} toneMapped={false} />
      </sprite>
    </group>
  );
}
