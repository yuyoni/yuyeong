'use client';
/**
 * 행성을 누르면 그 행성으로 자동 돌진(SpaceController.engage). 실제 행성 메시는 삼각형이 많아
 * 마우스를 움직일 때마다 광선 판정하면 무거우므로, 보이지 않는 저해상도 구를 행성마다 겹쳐 두고 그것만 판정한다.
 * 카메라를 드래그하다 손을 뗀 것(이동 6px 넘음)은 클릭으로 치지 않는다.
 * 토끼·일론·리듬 머신처럼 가까운 것은 자기 클릭을 먼저 받고 stopPropagation 하므로 겹쳐도 괜찮다.
 */
import { useEffect, useMemo, useRef } from 'react';
import { type Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { anyModalOpen } from '@/src/ui/panelControl';
import { spaceFlight } from './flightState';
import { groundRadius, type Ground } from './spaceMath';
import { photoActive } from './moonRabbits/rabbitState';
import { raceActive } from './mars/elonState';
import { rhythmActive } from './rhythm/rhythmUi';
import { faceTarget } from './faceTarget';

const NAMES: Record<Ground, string> = { moon: '🌙 달', mars: '🔴 화성', wakppu: '🫧 왁뿌 행성', rhythm: '🎵 리듬 행성' };
const TARGETS: readonly Ground[] = ['moon', 'mars', 'wakppu', 'rhythm'];

/** 자동 돌진 시작 + 카메라를 그쪽으로 + 안내. 지도에서도 쓴다 */
export function flyTo(g: Ground): void {
  const c = spaceFlight.ctrl;
  if (spaceFlight.busy || photoActive() || raceActive() || rhythmActive()) return;
  if (!c.engage(g)) return;
  faceTarget(c.autoAim(g, 0, { x: 0, y: 0, z: 0 }));
  useGame.getState().pushToast({ title: `🚀 ${NAMES[g]}(으)로 돌진!`, sub: '도착하면 저절로 내려앉아요 · Q나 S로 멈추기', key: 'autopilot', ttl: 3000 });
}

export const groundName = (g: Ground): string => NAMES[g];

const geo = new SphereGeometry(1, 24, 16);
// 보이지 않지만 광선 판정은 된다(three는 visible과 무관하게 판정, 그리지만 않게 colorWrite·depthWrite 끔)
const mat = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

function Target({ g }: { g: Ground }) {
  const ref = useRef<Mesh>(null);
  useEffect(
    () =>
      registerSystem(ORDER.camera + 0.4, () => {
        const m = ref.current;
        if (!m) return;
        const c = spaceFlight.ctrl.groundCenter(g);
        m.position.set(c.x, c.y, c.z);
      }),
    [g],
  );
  // 표면과 같은 크기: 표면 위의 토끼·일론·무대는 바깥이라 자기 클릭을 먼저 받는다
  const scale = useMemo(() => groundRadius(g), [g]);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    const game = useGame.getState();
    if (anyModalOpen(game.panels) || game.panels.chat) return;
    // 지금 서 있는 행성을 누른 건 무시(땅을 누른 것)
    const c = spaceFlight.ctrl;
    if (c.walking && c.ground === g) return;
    e.stopPropagation();
    flyTo(g);
  };
  return <mesh ref={ref} geometry={geo} material={mat} scale={scale} renderOrder={-10} onClick={onClick} />;
}

export function SpaceClickTargets() {
  return (
    <>
      {TARGETS.map((g) => (
        <Target key={g} g={g} />
      ))}
    </>
  );
}
