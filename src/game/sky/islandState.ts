import type { Geo } from '@/src/world/geo';

export interface IslandTreasure {
  id: string;
  x: number;
  z: number;
  reward: number;
  collected: boolean;
}

export interface SkyIslandData {
  countryIndex: number;
  a3: string;
  name: string;
  flag: string;
  geo: Geo;
  heightAboveSea: number;
  radius: number;
  seed: number;
  treasures: IslandTreasure[];
}

export const skyIsland = {
  active: null as SkyIslandData | null,
  grounded: false,
  groundLocked: false,
  jumping: false,
  takeoffBoost: 0,
  treasuresFound: 0,
};
