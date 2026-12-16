'use client';
/**
 * 별자리 도감(우주): 실제 별자리 별은 늘 하늘에 보이고, 그 방향에 떠 있는 "별자리 조각"에 닿으면
 * 별 사이에 선이 이어지며 이름이 뜬다(도감 등록, localStorage).
 * - 하늘(별·선·이름)은 카메라를 따라다녀 무한히 먼 천구처럼 보인다.
 * - 조각은 우주 공간의 고정 위치. 멀리서도 빛 점으로 보이고, 가장 가까운 조각엔 이름·거리 표시.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  type Group,
  LineBasicMaterial,
  OctahedronGeometry,
  MeshBasicMaterial,
  type Mesh,
  ShaderMaterial,
  type Sprite,
  SRGBColorSpace,
} from 'three';
import { useGame } from '@/src/store/game';
import { useStarbook } from '@/src/store/starbook';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine } from '@/src/game/engine';
import { unitsToKm } from './spaceMath';
import { spaceFlight } from './flightState';
import { CONSTELLATIONS, FRAGMENT_RADIUS, constellationCenter, fragmentPosition, skyDir, type Constellation } from './constellations';
import { useSpaceHud } from './hudStore';
import { spaceSfx } from './audio/spaceSfx';

const SKY_R = 27000;
const KNOWN = new Set(CONSTELLATIONS.map((c) => c.id));
/** 발견 직후 선이 밝게 빛나는 시간(초) */
const GLOW_SEC = 5;

/** 조각 위치(지구 중심 좌표, 고정) */
const FRAGS = CONSTELLATIONS.map((c) => ({ c, p: fragmentPosition(c, { x: 0, y: 0, z: 0 }) }));

function glowTexture(): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.12, 'rgba(255,236,170,0.95)');
    grad.addColorStop(0.35, 'rgba(255,200,90,0.35)');
    grad.addColorStop(1, 'rgba(255,180,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    // 네 갈래 반짝임
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,240,200,0.55)';
    g.fillRect(62, 6, 4, 116);
    g.fillRect(6, 62, 116, 4);
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const starVert = /* glsl */ `
attribute float aSize;
uniform float uScale;
void main() {
  gl_PointSize = aSize * uScale;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const starFrag = /* glsl */ `
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * a * a * 2.2, 1.0);
}`;

/** 하늘: 모든 별자리 별(밝기별 크기) + 발견한 별자리 선·이름 */
function ConstellationSky() {
  const group = useRef<Group>(null);
  const found = useStarbook((s) => s.found);
  const foundIds = useMemo(() => new Set(found.map((f) => f.id)), [found]);
  const starsGeo = useMemo(() => {
    const all = CONSTELLATIONS.flatMap((c) => c.stars);
    const pos = new Float32Array(all.length * 3);
    const size = new Float32Array(all.length);
    const d = { x: 0, y: 0, z: 0 };
    all.forEach((s, i) => {
      skyDir(s.ra, s.dec, d);
      pos[i * 3] = d.x * SKY_R;
      pos[i * 3 + 1] = d.y * SKY_R;
      pos[i * 3 + 2] = d.z * SKY_R;
      // 0등성 ≈ 6.5px, 5등성 ≈ 2px
      size[i] = Math.max(1.8, 6.5 - s.mag * 0.95);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSize', new BufferAttribute(size, 1));
    return g;
  }, []);
  const starsMat = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uScale: { value: 1 } },
        vertexShader: starVert,
        fragmentShader: starFrag,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  const lines = useMemo(
    () =>
      CONSTELLATIONS.map((c) => {
        const pos = new Float32Array(c.lines.length * 6);
        const a = { x: 0, y: 0, z: 0 };
        const b = { x: 0, y: 0, z: 0 };
        c.lines.forEach(([i, j], k) => {
          skyDir(c.stars[i].ra, c.stars[i].dec, a);
          skyDir(c.stars[j].ra, c.stars[j].dec, b);
          pos.set([a.x * SKY_R, a.y * SKY_R, a.z * SKY_R, b.x * SKY_R, b.y * SKY_R, b.z * SKY_R], k * 6);
        });
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(pos, 3));
        const m = new LineBasicMaterial({ color: '#9fd8ff', transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, fog: false });
        return { g, m };
      }),
    [],
  );
  const labels = useMemo(
    () =>
      CONSTELLATIONS.map((c) => {
        const d = constellationCenter(c, { x: 0, y: 0, z: 0 });
        return [d.x * SKY_R * 0.98, d.y * SKY_R * 0.98, d.z * SKY_R * 0.98] as [number, number, number];
      }),
    [],
  );
  useEffect(
    () => () => {
      starsGeo.dispose();
      starsMat.dispose();
      for (const l of lines) {
        l.g.dispose();
        l.m.dispose();
      }
    },
    [starsGeo, starsMat, lines],
  );
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.5, (_dt, state) => {
        group.current?.position.copy(state.camera.position);
        starsMat.uniforms.uScale.value = state.viewport.dpr;
        // 발견 직후 GLOW_SEC 동안 밝게 → 평소 밝기
        const glow = spaceGlow;
        lines.forEach((l, i) => {
          const id = CONSTELLATIONS[i].id;
          const t = glow.id === id ? Math.max(0, 1 - (engine.time - glow.at) / GLOW_SEC) : 0;
          l.m.opacity = 0.5 + t * 0.5 + Math.sin(engine.time * 6) * 0.15 * t;
          l.m.color.setRGB(0.62 + t * 0.38, 0.85 + t * 0.1, 1);
        });
      }),
    [starsMat, lines],
  );
  return (
    <group ref={group}>
      <points geometry={starsGeo} material={starsMat} renderOrder={-2} frustumCulled={false} />
      {CONSTELLATIONS.map((c, i) => {
        const on = foundIds.has(c.id);
        return (
          <group key={c.id}>
            <lineSegments geometry={lines[i].g} material={lines[i].m} renderOrder={-2} frustumCulled={false} visible={on} />
            {/* Html은 늘 마운트(조건부로 떼면 React 19에서 removeChild 오류), 숨김만 바꾼다 */}
            <group position={labels[i]}>
              <Html center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
                <div
                  className="whitespace-nowrap text-[12px] font-semibold tracking-wide text-[#bfe6ff] [text-shadow:0_0_6px_rgba(0,0,0,0.9)]"
                  style={{ display: on ? '' : 'none' }}
                >
                  {c.name}
                </div>
              </Html>
            </group>
          </group>
        );
      })}
    </group>
  );
}

/** 발견 연출 상태(모듈 싱글톤, 렌더 루프에서 읽음) */
const spaceGlow = { id: '', at: -1e9 };

/** 별자리 조각 하나: 멀리선 빛 점(화면 크기 고정), 가까이선 회전하는 결정 */
function Fragment({ c, pos, nearest, collected }: { c: Constellation; pos: { x: number; y: number; z: number }; nearest: boolean; collected: boolean }) {
  const sprite = useRef<Sprite>(null);
  const crystal = useRef<Mesh>(null);
  const label = useRef<HTMLDivElement>(null);
  const tex = useMemo(() => glowTexture(), []);
  const geo = useMemo(() => new OctahedronGeometry(3.2, 0), []);
  const mat = useMemo(() => new MeshBasicMaterial({ color: '#ffe7a8', transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }), []);
  useEffect(
    () => () => {
      tex.dispose();
      geo.dispose();
      mat.dispose();
    },
    [tex, geo, mat],
  );
  useEffect(() => {
    let acc = 1;
    return registerSystem(ORDER.fx, (dt) => {
      const me = spaceFlight.ctrl.pos;
      const d = Math.hypot(pos.x - me.x, pos.y - me.y, pos.z - me.z);
      const pulse = 1 + Math.sin(engine.time * 2.4 + c.dist) * 0.18;
      const s = sprite.current;
      // sizeAttenuation=false: 화면 비율 크기. 멀리선 작은 점, 가까이 오면 커진다
      if (s) {
        const k = (0.035 + 0.12 * Math.max(0, 1 - d / 400)) * pulse * (nearest ? 1.3 : 1);
        s.scale.set(k, k, 1);
      }
      const m = crystal.current;
      if (m) {
        m.rotation.y += dt * 1.2;
        m.rotation.x += dt * 0.5;
        m.visible = d < 800;
      }
      acc += dt;
      if (acc > 0.2 && label.current) {
        acc = 0;
        label.current.textContent = `✦ ${c.name} 조각 · ${Math.round(unitsToKm(Math.max(0, d - FRAGMENT_RADIUS))).toLocaleString('ko-KR')}km`;
      }
    });
  }, [c, pos, nearest]);
  return (
    <group position={[pos.x, pos.y, pos.z]} visible={!collected}>
      <sprite ref={sprite} frustumCulled={false} renderOrder={3}>
        <spriteMaterial map={tex} sizeAttenuation={false} blending={AdditiveBlending} depthWrite={false} transparent toneMapped={false} />
      </sprite>
      <mesh ref={crystal} geometry={geo} material={mat} />
      {/* 이름표는 늘 마운트하고 숨김만 바꾼다(drei Html을 조건부로 떼면 React 19에서 removeChild 오류) */}
      <Html center position={[0, 9, 0]} zIndexRange={[16, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={label} className="glass whitespace-nowrap !rounded-full px-3 py-1 text-caption font-semibold text-sun" style={{ display: nearest && !collected ? '' : 'none' }} />
      </Html>
    </group>
  );
}

/** 조각들 + 줍기 판정 + HUD(가장 가까운 조각) */
function Fragments() {
  const found = useStarbook((s) => s.found);
  const foundIds = useMemo(() => new Set(found.map((f) => f.id)), [found]);
  const nearestId = useSpaceHud((s) => s.fragmentId);
  useEffect(() => {
    let acc = 1;
    return registerSystem(ORDER.player + 0.5, (dt) => {
      const me = spaceFlight.ctrl.pos;
      const book = useStarbook.getState();
      const have = new Set(book.found.map((f) => f.id));
      // 줍기: 부스트(240u/s)로 지나쳐도 놓치지 않게 매 프레임
      for (const f of FRAGS) {
        if (have.has(f.c.id)) continue;
        if (Math.hypot(f.p.x - me.x, f.p.y - me.y, f.p.z - me.z) > FRAGMENT_RADIUS) continue;
        if (!book.collect(f.c.id, KNOWN)) continue;
        have.add(f.c.id);
        spaceGlow.id = f.c.id;
        spaceGlow.at = engine.time;
        spaceSfx.emit(have.size === CONSTELLATIONS.length ? 'starAll' : 'star');
        useGame.getState().pushToast({
          title: `✨ ${f.c.name}를 찾았어요!`,
          sub: `별자리 도감 ${have.size} / ${CONSTELLATIONS.length} · B로 보기`,
          tone: 'first',
          key: `star-${f.c.id}`,
          ttl: 5000,
        });
        if (have.size === CONSTELLATIONS.length) {
          useGame.getState().pushToast({ title: '🌌 별자리 도감을 모두 채웠어요!', tone: 'first', key: 'star-all', ttl: 7000 });
        }
      }
      // HUD: 가장 가까운 미발견 조각(초당 5회)
      acc += dt;
      if (acc < 0.2) return;
      acc = 0;
      let best: (typeof FRAGS)[number] | null = null;
      let bestD = Infinity;
      for (const f of FRAGS) {
        if (have.has(f.c.id)) continue;
        const d = Math.hypot(f.p.x - me.x, f.p.y - me.y, f.p.z - me.z);
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      const h = useSpaceHud.getState();
      const id = best?.c.id ?? null;
      const km = best ? Math.round(unitsToKm(Math.max(0, bestD - FRAGMENT_RADIUS))) : 0;
      if (h.fragmentId !== id || h.fragmentKm !== km) useSpaceHud.setState({ fragmentId: id, fragmentName: best?.c.name ?? '', fragmentKm: km });
    });
  }, []);
  return (
    <>
      {FRAGS.map((f) => (
        <Fragment key={f.c.id} c={f.c} pos={f.p} nearest={f.c.id === nearestId} collected={foundIds.has(f.c.id)} />
      ))}
    </>
  );
}

export function SpaceConstellations() {
  return (
    <>
      <ConstellationSky />
      <Fragments />
    </>
  );
}
