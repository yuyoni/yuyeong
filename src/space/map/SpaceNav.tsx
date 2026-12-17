'use client';
/**
 * 길 안내 표시(DOM): 지도에서 고른 목표가 화면 안이면 그 자리에 핀, 밖이면 화면 가장자리에 화살표 + 거리.
 * 매 프레임 카메라 축을 viewBasis에 채워 미니맵이 읽게 한다(카메라 갱신 뒤).
 */
import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import { X } from 'lucide-react';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useStarbook } from '@/src/store/starbook';
import { spaceFlight } from '../flightState';
import { unitsToKm } from '../spaceMath';
import { spaceTargets, surfaceDist, useSpaceNav, viewBasis, type SpaceTarget } from './spaceTargets';

const v = new Vector3();
const fwd = new Vector3();

/** compact(터치): 안내 버튼을 홈바(미니맵 + 버튼 줄) 아래에 둔다 */
export function SpaceNav({ compact = false }: { compact?: boolean }) {
  const target = useSpaceNav((s) => s.target);
  const setTarget = useSpaceNav((s) => s.set);
  const pin = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  // 카메라 축(항상)
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.6, (_dt, state) => {
        const cam = state.camera;
        cam.getWorldDirection(fwd);
        viewBasis.fwd.x = fwd.x;
        viewBasis.fwd.y = fwd.y;
        viewBasis.fwd.z = fwd.z;
        viewBasis.up.x = cam.up.x;
        viewBasis.up.y = cam.up.y;
        viewBasis.up.z = cam.up.z;
        v.copy(fwd).cross(cam.up).normalize();
        viewBasis.right.x = v.x;
        viewBasis.right.y = v.y;
        viewBasis.right.z = v.z;
      }),
    [],
  );

  useEffect(() => {
    if (!target) return;
    let t: SpaceTarget | undefined;
    let acc = 1;
    return registerSystem(ORDER.camera + 0.7, (dt, state) => {
      acc += dt;
      // 목록(별자리 등록 여부 포함)은 가끔만 다시 만든다
      if (acc > 0.5 || !t) {
        acc = 0;
        t = spaceTargets(spaceFlight.ctrl, new Set(useStarbook.getState().found.map((f) => f.id))).find((x) => x.id === target);
        if (!t) return;
        if (label.current) label.current.textContent = `${t.emoji} ${t.name} · ${Math.round(unitsToKm(surfaceDist(t, spaceFlight.ctrl.pos))).toLocaleString('ko-KR')} km`;
      }
      if (!t) return;
      const W = state.size.width;
      const H = state.size.height;
      v.set(t.pos.x, t.pos.y, t.pos.z).project(state.camera);
      // 카메라 뒤면 반대로 뒤집어 가장자리로
      const behind = v.z > 1;
      let x = v.x;
      let y = v.y;
      if (behind) {
        x = -x;
        y = -y;
      }
      const inside = !behind && Math.abs(x) < 0.92 && Math.abs(y) < 0.86;
      const p = pin.current;
      const a = arrow.current;
      if (!p || !a) return;
      if (inside) {
        p.style.display = '';
        a.style.display = 'none';
        p.style.transform = `translate(${((x + 1) / 2) * W}px, ${((1 - y) / 2) * H}px) translate(-50%, -100%)`;
      } else {
        p.style.display = 'none';
        a.style.display = '';
        const ang = Math.atan2(-y, x);
        const k = Math.min(0.88 / Math.abs(Math.cos(ang) || 1e-6), 0.8 / Math.abs(Math.sin(ang) || 1e-6));
        const ex = ((Math.cos(ang) * k + 1) / 2) * W;
        const ey = ((Math.sin(ang) * k + 1) / 2) * H;
        a.style.transform = `translate(${ex}px, ${ey}px) translate(-50%, -50%) rotate(${ang}rad)`;
      }
    });
  }, [target]);

  if (!target) return null;
  return (
    <>
      <div ref={pin} className="pointer-events-none fixed left-0 top-0 z-[15] flex flex-col items-center" style={{ display: 'none' }}>
        <div className="glass whitespace-nowrap px-2.5 py-1 text-caption font-bold text-foam">
          <span ref={label} />
        </div>
        <div className="h-3 w-0.5 bg-sun" />
        <div className="h-2.5 w-2.5 rounded-full bg-sun shadow-[0_0_12px_#ffd27a]" />
      </div>
      <div ref={arrow} className="pointer-events-none fixed left-0 top-0 z-[15]" style={{ display: 'none' }}>
        <div className="h-0 w-0 border-y-[10px] border-l-[18px] border-y-transparent border-l-sun drop-shadow-[0_0_6px_#ffd27a]" />
      </div>
      <div className={`pointer-events-none fixed inset-x-0 z-[16] flex justify-center ${compact ? 'top-[calc(max(12px,env(safe-area-inset-top))+172px)]' : 'top-20'}`}>
        <button type="button" onClick={() => setTarget(null)} className="glass pointer-events-auto flex h-8 items-center gap-1.5 !rounded-full px-3 text-caption font-semibold text-foam hover:bg-ocean/60">
          🧭 길 안내 중 <X size={14} aria-label="안내 끄기" />
        </button>
      </div>
    </>
  );
}
