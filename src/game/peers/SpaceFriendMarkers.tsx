'use client';
/**
 * 바다에서 보는 우주 친구: 그 친구가 떠 있는 곳 쪽 낮은 하늘에 "🚀 이름 · 우주에 있어요" 표지.
 * 우주 친구는 출발지 바다 셀에도 상태를 보내므로(cells.realmRooms) 바다에 남은 사람도 계속 보인다.
 * 머리 위 말풍선(채팅)도 이 표지에 뜬다.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { Object3D, type Group } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { engine } from '@/src/game/engine';
import { player } from '@/src/game/player/playerState';
import { ChatBubbles } from '@/src/game/fx/ChatBubbles';
import { net } from '@/src/net/NetClient';
import { geoToLocal } from '@/src/world/geo';
import { dirToGeo } from '@/src/space/spaceMath';

/** 표지를 보여 줄 수평 거리(u) */
/**
 * maxDist: 보여 줄 수평 거리(u), minDist·height: 바로 머리 위면 카메라로 못 올려다보니
 * 최소 이 거리만큼 떨어진 낮은 하늘(고도 약 13°)에 둔다
 */
export const MARKER = { maxDist: 3000, minDist: 35, height: 8, max: 12 } as const;

/** 표지 위치(순수): 내 위치 → 친구 바로 아래 지점 방향으로, 최소 minDist. 겹치면 북쪽 */
export function markerSpot(meX: number, meZ: number, subX: number, subZ: number, out: { x: number; z: number }): number {
  let dx = subX - meX;
  let dz = subZ - meZ;
  let d = Math.hypot(dx, dz);
  if (d < 1e-3) {
    dx = 0;
    dz = -1;
    d = 0;
  } else {
    dx /= d;
    dz /= d;
  }
  const r = Math.max(MARKER.minDist, d);
  out.x = meX + dx * r;
  out.z = meZ + dz * r;
  return d;
}

export function SpaceFriendMarkers() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let acc = 0.5;
    let key = '';
    return registerSystem(ORDER.peers - 0.1, (dt) => {
      acc += dt;
      if (acc < 0.5) return;
      acc = 0;
      const next: string[] = [];
      for (const p of net.store.peers.values()) if (p.space.size > 0 && p.snaps.size === 0) next.push(p.id);
      next.sort();
      const k = next.slice(0, MARKER.max).join(',');
      if (k !== key) {
        key = k;
        setIds(next.slice(0, MARKER.max));
      }
    });
  }, []);
  return (
    <>
      {ids.map((id) => (
        <SpaceFriendMarker key={id} id={id} />
      ))}
    </>
  );
}

function SpaceFriendMarker({ id }: { id: string }) {
  const group = useRef<Group>(null);
  const label = useRef<HTMLDivElement>(null);
  const anchor = useMemo(() => new Object3D(), []);
  const peer = net.store.peers.get(id);
  const [name, setName] = useState(peer?.name ?? '…');
  const [color, setColor] = useState(peer?.color ?? '#5FD4D6');
  useEffect(() => {
    const geo = { lon: 0, lat: 0 };
    const loc = { x: 0, z: 0 };
    const spot = { x: 0, z: 0 };
    let acc = 1;
    return registerSystem(ORDER.peers, (dt) => {
      const p = net.store.peers.get(id);
      const g = group.current;
      const q = p?.space.last;
      if (!p || !g || !q) return;
      dirToGeo(q.x, q.y, q.z, geo);
      geoToLocal(geo, engine.origin, loc);
      const d = markerSpot(player.pos.x, player.pos.z, loc.x, loc.z, spot);
      // 둥실둥실
      g.position.set(spot.x, MARKER.height + Math.sin(engine.time * 1.4 + id.length) * 0.6, spot.z);
      g.visible = d <= MARKER.maxDist;
      acc += dt;
      if (acc > 0.5) {
        acc = 0;
        if (p.name !== name) setName(p.name);
        if (p.color !== color) setColor(p.color);
        if (label.current) label.current.style.display = g.visible ? '' : 'none';
      }
    });
  }, [id, anchor, name, color]);
  return (
    <group ref={group}>
      <primitive object={anchor} />
      <Html center zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={label} className="name-tag !gap-1.5">
          <span className="name-tag-dot" style={{ background: color }} />
          🚀 {name} · 우주에 있어요
        </div>
      </Html>
      <ChatBubbles anchor={anchor} id={id} tagPx={22} />
    </group>
  );
}
