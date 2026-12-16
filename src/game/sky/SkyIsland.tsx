'use client';

import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, useState } from 'react';
import { Color, Group } from 'three';
import { useGame } from '@/src/store/game';
import { geoToLocal, localToGeo } from '@/src/world/geo';
import { engine } from '@/src/game/engine';
import { player } from '@/src/game/player/playerState';
import { skyIsland, type SkyIslandData } from './islandState';

type LandmarkStyle = 'pagoda' | 'torii' | 'dome' | 'pyramid' | 'lighthouse' | 'windmill' | 'stiltHouse' | 'tower';

const STYLE_BY_COUNTRY: Record<string, LandmarkStyle> = {
  KOR: 'pagoda', JPN: 'torii', CHN: 'pagoda', THA: 'pagoda', MMR: 'pagoda', KHM: 'pagoda',
  IND: 'dome', PAK: 'dome', TUR: 'dome', MAR: 'dome', UZB: 'dome',
  EGY: 'pyramid', MEX: 'pyramid', PER: 'pyramid',
  FRA: 'tower', GBR: 'tower', DEU: 'tower', USA: 'lighthouse', CAN: 'lighthouse',
  NLD: 'windmill', ESP: 'windmill',
  IDN: 'stiltHouse', PHL: 'stiltHouse', VNM: 'stiltHouse', BRA: 'stiltHouse',
};
const STYLES: LandmarkStyle[] = ['pagoda', 'torii', 'dome', 'pyramid', 'lighthouse', 'windmill', 'stiltHouse', 'tower'];
const HUES = ['#45a989', '#4b9ac1', '#c47a58', '#8b78c8', '#d3a448', '#559c70', '#ca7182', '#5795a9'];
const GOLD = new Color('#ffcc55');

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function randomFrom(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createIsland(countryIndex: number): SkyIslandData | null {
  const country = engine.regions.country(countryIndex);
  if (!country) return null;
  const a3 = country.a3;
  const seed = hash(`${a3}:${Date.now()}:${Math.random()}`);
  const rand = randomFrom(seed);
  const anchor = { lon: player.geo.lon, lat: player.geo.lat };
  const sample = { x: 0, z: 0 };
  const worldSample = { coastPx: 0, coastUnits: 0, isLand: false, depthM: 0, seabedY: 0, countryIndex: 0 };
  // Find a nearby random point which is still inside this country's airspace.
  for (let i = 0; i < 80; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 18 + rand() * 90;
    geoToLocal(anchor, engine.origin, sample);
    localToGeo(sample.x + Math.cos(angle) * radius, sample.z + Math.sin(angle) * radius, engine.origin, anchor);
    engine.world.sample(anchor.lon, anchor.lat, worldSample);
    if (worldSample.countryIndex === countryIndex) break;
    anchor.lon = player.geo.lon;
    anchor.lat = player.geo.lat;
  }
  const treasures = Array.from({ length: 3 }, (_, i) => {
    const angle = rand() * Math.PI * 2;
    const radius = 5 + rand() * 8;
    return { id: `${a3}-${i}`, x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, reward: 1 + Math.floor(rand() * 4), collected: false };
  });
  return {
    countryIndex,
    a3,
    name: engine.regions.countryName(country),
    flag: engine.regions.info(countryIndex, anchor.lon, anchor.lat).flag,
    geo: { ...anchor },
    heightAboveSea: Math.max(17, Math.min(34, player.pos.y - player.waveH - 10)),
    radius: 19,
    seed,
    treasures,
  };
}

function CultureLandmark({ style, color, accent }: { style: LandmarkStyle; color: string; accent: string }) {
  if (style === 'torii') return (
    <group position={[0, 1.2, -3]}>
      <mesh position={[-2.1, 1.7, 0]}><boxGeometry args={[0.38, 3.4, 0.38]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[2.1, 1.7, 0]}><boxGeometry args={[0.38, 3.4, 0.38]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 3.35, 0]}><boxGeometry args={[5.8, 0.42, 0.7]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 2.8, 0]}><boxGeometry args={[4.6, 0.28, 0.42]} /><meshStandardMaterial color={accent} /></mesh>
    </group>
  );
  if (style === 'dome') return (
    <group position={[0, 1, -3]}>
      <mesh position={[0, 1.1, 0]}><cylinderGeometry args={[2.8, 3.3, 2.2, 12]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 2.5, 0]} scale={[1, 0.72, 1]}><sphereGeometry args={[2.25, 16, 12]} /><meshStandardMaterial color={accent} /></mesh>
      <mesh position={[0, 4.8, 0]}><coneGeometry args={[0.45, 1.2, 8]} /><meshStandardMaterial color={color} /></mesh>
    </group>
  );
  if (style === 'pyramid') return <mesh position={[0, 2.5, -3]} rotation-y={Math.PI / 4}><coneGeometry args={[4.3, 5, 4]} /><meshStandardMaterial color={color} flatShading /></mesh>;
  if (style === 'windmill') return (
    <group position={[0, 0, -3]}>
      <mesh position={[0, 2, 0]}><cylinderGeometry args={[1.05, 1.6, 4, 8]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 4.1, 0]} rotation-z={Math.PI / 4}><boxGeometry args={[0.24, 5.4, 0.22]} /><meshStandardMaterial color={accent} /></mesh>
      <mesh position={[0, 4.1, 0]} rotation-z={-Math.PI / 4}><boxGeometry args={[0.24, 5.4, 0.22]} /><meshStandardMaterial color={accent} /></mesh>
    </group>
  );
  if (style === 'stiltHouse') return (
    <group position={[0, 0, -3]}>
      {[-1.7, 1.7].map((x) => [-1.3, 1.3].map((z) => <mesh key={`${x}-${z}`} position={[x, 1.2, z]}><cylinderGeometry args={[0.13, 0.18, 2.4, 6]} /><meshStandardMaterial color={accent} /></mesh>))}
      <mesh position={[0, 2.8, 0]}><boxGeometry args={[4.2, 1.3, 3.6]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 3.8, 0]}><coneGeometry args={[3.3, 2, 4]} /><meshStandardMaterial color={accent} /></mesh>
    </group>
  );
  if (style === 'lighthouse') return (
    <group position={[0, 0, -3]}>
      <mesh position={[0, 2.7, 0]}><cylinderGeometry args={[1.05, 1.7, 5.4, 10]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 5.7, 0]}><cylinderGeometry args={[1.3, 1.3, 0.55, 10]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.25} /></mesh>
      <mesh position={[0, 6.3, 0]}><coneGeometry args={[1.55, 1.1, 10]} /><meshStandardMaterial color={color} /></mesh>
    </group>
  );
  if (style === 'tower') return (
    <group position={[0, 0, -3]}>
      <mesh position={[0, 2.2, 0]}><boxGeometry args={[2.8, 4.4, 2.8]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 5.1, 0]}><coneGeometry args={[2.2, 2, 4]} /><meshStandardMaterial color={accent} /></mesh>
      <mesh position={[0, 5.9, 0]}><sphereGeometry args={[0.45, 10, 8]} /><meshStandardMaterial color={accent} /></mesh>
    </group>
  );
  return (
    <group position={[0, 0, -3]}>
      <mesh position={[0, 1.4, 0]}><cylinderGeometry args={[1.1, 1.4, 2.8, 8]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 3.1, 0]}><coneGeometry args={[2.1, 1.5, 6]} /><meshStandardMaterial color={accent} /></mesh>
      <mesh position={[0, 4.6, 0]}><cylinderGeometry args={[0.62, 0.82, 1.5, 8]} /><meshStandardMaterial color={color} /></mesh>
      <mesh position={[0, 5.5, 0]}><coneGeometry args={[1.4, 1.1, 6]} /><meshStandardMaterial color={accent} /></mesh>
    </group>
  );
}

export function SkyIsland() {
  const root = useRef<Group>(null);
  const treasureRefs = useRef<(Group | null)[]>([]);
  const catalog = useRef(new Map<string, SkyIslandData>());
  const currentCode = useRef('');
  const collectedTreasures = useRef(new Set<string>());
  const [island, setIsland] = useState<SkyIslandData | null>(null);
  const theme = island ? HUES[island.seed % HUES.length] : HUES[0];
  const accent = island ? HUES[(island.seed >>> 4) % HUES.length] : HUES[1];
  const style = island ? STYLE_BY_COUNTRY[island.a3] ?? STYLES[island.seed % STYLES.length] : 'tower';
  useFrame(({ clock }) => {
    if (!player.skyMode) {
      currentCode.current = '';
      skyIsland.active = null;
      skyIsland.grounded = false;
      skyIsland.groundLocked = false;
      skyIsland.jumping = false;
      skyIsland.takeoffBoost = 0;
      if (island) setIsland(null);
      return;
    }
    const country = engine.regions.country(player.sample.countryIndex);
    const code = country?.a3 ?? '';
    const owner = skyIsland.active;
    let holdOwner = false;
    if (owner) {
      const ownerLocal = { x: 0, z: 0 };
      geoToLocal(owner.geo, engine.origin, ownerLocal);
      holdOwner = skyIsland.grounded || Math.hypot(player.pos.x - ownerLocal.x, player.pos.z - ownerLocal.z) < 260;
    }
    if (holdOwner && owner) {
      // The land raster can flicker at borders; keep the island owner until the player flies away.
      currentCode.current = owner.a3;
    } else if (code !== currentCode.current) {
      currentCode.current = code;
      skyIsland.grounded = false;
      skyIsland.groundLocked = false;
      skyIsland.jumping = false;
      skyIsland.takeoffBoost = 0;
      let next = code ? catalog.current.get(code) : undefined;
      const discovered = Boolean(country && !next);
      if (country && !next) {
        next = createIsland(player.sample.countryIndex) ?? undefined;
        if (next) catalog.current.set(code, next);
      }
      skyIsland.active = next ?? null;
      setIsland(next ?? null);
      if (discovered && next) {
        useGame.getState().pushToast({
          title: `${next.flag} ${next.name} 하늘섬 발견!`,
          sub: '섬에 내려 랜드마크를 둘러보고 떠다니는 보물을 찾아보세요.',
          tone: 'first',
          key: `sky-island-${next.a3}`,
        });
      }
    }
    if (!island || !root.current) return;
    const local = { x: 0, z: 0 };
    geoToLocal(island.geo, engine.origin, local);
    const waterY = engine.waveHeightAt(local.x, local.z);
    root.current.position.set(local.x, waterY + island.heightAboveSea, local.z);
    const elapsed = clock.elapsedTime;
    root.current.rotation.y = Math.sin(elapsed * 0.12 + island.seed) * 0.035;

    for (let i = 0; i < island.treasures.length; i++) {
      const treasure = island.treasures[i];
      const chest = treasureRefs.current[i];
      if (!chest) continue;
      chest.rotation.y = elapsed * 0.7 + i;
      chest.position.y = 0.5 + Math.sin(elapsed * 2 + i * 1.7) * 0.18;
      if (collectedTreasures.current.has(treasure.id)) {
        chest.visible = false;
        continue;
      }
      chest.visible = true;
      const dx = player.pos.x - (local.x + treasure.x);
      const dz = player.pos.z - (local.z + treasure.z);
      const dy = player.pos.y - (waterY + island.heightAboveSea + 1.2);
      if (Math.hypot(dx, dz) < 2.6 && Math.abs(dy) < 3.5) {
        collectedTreasures.current.add(treasure.id);
        skyIsland.treasuresFound += treasure.reward;
        chest.visible = false;
        useGame.getState().pushToast({
          title: `${island.flag} ${island.name} 하늘섬 보물 획득!`,
          sub: `구름 조각 +${treasure.reward} · 누적 ${skyIsland.treasuresFound}`,
          tone: 'first',
          key: `sky-treasure-${treasure.id}`,
        });
      }
    }
  });

  if (!island) return null;
  return (
    <group ref={root}>
      <mesh position={[0, -2.7, 0]} castShadow>
        <cylinderGeometry args={[18, 23, 5.4, 12]} />
        <meshStandardMaterial color={theme} roughness={0.94} flatShading />
      </mesh>
      <mesh position={[0, -0.18, 0]} receiveShadow>
        <cylinderGeometry args={[17.8, 18.2, 0.38, 12]} />
        <meshStandardMaterial color="#77b97e" roughness={1} />
      </mesh>
      <mesh position={[0, -7.2, 0]} rotation-x={Math.PI}>
        <coneGeometry args={[21, 11, 10]} />
        <meshStandardMaterial color="#6c6a75" roughness={1} flatShading />
      </mesh>
      <mesh position={[-8, 0.5, 4]}>
        <sphereGeometry args={[2.7, 10, 8]} />
        <meshStandardMaterial color="#6ab77a" roughness={1} />
      </mesh>
      <mesh position={[8, 0.4, 5]}>
        <sphereGeometry args={[2.2, 10, 8]} />
        <meshStandardMaterial color="#79c68b" roughness={1} />
      </mesh>
      <CultureLandmark style={style} color={theme} accent={accent} />
      <Html position={[0, 8, 0]} center distanceFactor={34} style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
        <div className="rounded-full border border-white/30 bg-slate-950/60 px-3 py-1.5 text-sm font-semibold text-white shadow-lg backdrop-blur">
          {island.flag} {island.name} 하늘섬
        </div>
      </Html>
      {island.treasures.map((treasure, i) => (
        <group key={treasure.id} ref={(node) => { treasureRefs.current[i] = node; }} position={[treasure.x, 0.5, treasure.z]}>
          <mesh castShadow>
            <boxGeometry args={[1.15, 0.78, 0.85]} />
            <meshStandardMaterial color="#8d5430" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <boxGeometry args={[1.22, 0.18, 0.92]} />
            <meshStandardMaterial color="#f1bf4a" metalness={0.55} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0, 0.45]}>
            <boxGeometry args={[0.18, 0.34, 0.08]} />
            <meshStandardMaterial color="#ffe69a" metalness={0.5} roughness={0.25} emissive={GOLD} emissiveIntensity={0.2} />
          </mesh>
          <mesh position={[0, 1.05, 0]}>
            <octahedronGeometry args={[0.28, 0]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
