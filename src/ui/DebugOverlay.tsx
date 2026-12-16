'use client';

import { useEffect, useState } from 'react';
import { engine } from '@/src/game/engine';
import { player } from '@/src/game/player/playerState';
import { cameraState } from '@/src/game/player/CameraRig';
import { debugState } from '@/src/lib/debug';
import { tileOf } from '@/src/world/tiles';
import { useNet } from '@/src/store/net';
import { creatureStats } from '@/src/game/creatures/Creatures';

/** ?debug=1 좌상단 통계(4Hz 갱신) */
export function DebugOverlay() {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const id = window.setInterval(() => {
      const g = player.geo;
      const s = player.sample;
      const t = tileOf(g.lon, g.lat);
      const st = engine.stats;
      setLines([
        `FPS ${st.fps.toFixed(0)} · draw ${st.calls} · tri ${(st.triangles / 1000).toFixed(0)}k · geo ${st.geometries} · tex ${st.textures}`,
        `lat ${g.lat.toFixed(5)} lon ${g.lon.toFixed(5)}`,
        `local x ${player.pos.x.toFixed(1)} y ${player.pos.y.toFixed(2)} z ${player.pos.z.toFixed(1)}`,
        `origin ${engine.origin.lat.toFixed(4)}, ${engine.origin.lon.toFixed(4)} · rebase ${engine.rebaseCount}`,
        `tile t_${t.col}_${t.row} ${engine.world.isReady(g.lon, g.lat) ? '✓' : '(lowres)'} · cache ${engine.world.loadedTileCount}`,
        `coast ${s.coastPx.toFixed(2)}px ${s.coastUnits.toFixed(0)}u · depth ${s.depthM.toFixed(0)}m · seabedY ${s.seabedY.toFixed(1)} · c#${s.countryIndex}`,
        `v ${player.speed.toFixed(1)} · stroke ${player.stroke} · cam depth ${cameraState.depth.toFixed(2)} · speed×${debugState.speedMul}${debugState.timeOverride != null ? ` · time ${debugState.timeOverride}` : ''}`,
        `peers ${useNet.getState().peerCount} · creatures ${creatureStats.entities}/${creatureStats.instances} · flee ${creatureStats.alarmed} · near ${Number.isFinite(creatureStats.nearest) ? creatureStats.nearest.toFixed(0) : '-'}u`,
      ]);
    }, 250);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="pointer-events-none fixed left-2 top-2 z-50 rounded-lg bg-black/60 px-2 py-1 font-mono text-[11px] leading-4 text-lime-300 tabular">
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
}
