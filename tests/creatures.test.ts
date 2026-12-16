import { describe, expect, it } from 'vitest';
import { CREATURES, CREATURE_BY_ID, SHAPES } from '@/src/data/creatures';
import { AREAS, inAnyBox, type AreaId } from '@/src/data/creatureRegions';

describe('creatures 데이터', () => {
  it('120종 이상, id 중복 없음, 필드가 올바르다', () => {
    expect(CREATURES.length).toBeGreaterThanOrEqual(120);
    expect(CREATURE_BY_ID.size).toBe(CREATURES.length);
    for (const c of CREATURES) {
      expect(c.ko.length, c.id).toBeGreaterThan(0);
      expect(c.sci.length, c.id).toBeGreaterThan(0);
      expect(c.desc.length, c.id).toBeGreaterThan(20);
      expect(c.hint.length, c.id).toBeGreaterThan(4);
      expect(c.depth[0], c.id).toBeLessThanOrEqual(c.depth[1]);
      expect(c.size.mean, c.id).toBeGreaterThan(0);
      expect(c.size.sd, c.id).toBeGreaterThanOrEqual(0);
      expect(c.latBand[0], c.id).toBeLessThanOrEqual(c.latBand[1]);
      expect(c.regions.length, c.id).toBeGreaterThan(0);
      expect(SHAPES).toContain(c.shape);
      expect(c.color.base).toMatch(/^#[0-9A-F]{6}$/i);
      for (const m of c.months ?? []) expect(m >= 1 && m <= 12, c.id).toBe(true);
    }
  });

  it('보호종(포유류·파충류·바닷새·대형 상어)은 만나기 전용', () => {
    for (const c of CREATURES) {
      if (c.taxon === 'mammal' || c.taxon === 'reptile' || c.taxon === 'bird') expect(c.interaction, c.id).toBe('encounter');
    }
    for (const id of ['whale-shark', 'great-white', 'reef-manta', 'basking-shark']) expect(CREATURE_BY_ID.get(id)?.interaction).toBe('encounter');
    expect(CREATURE_BY_ID.get('chub-mackerel')?.interaction).toBe('catch');
  });

  it('희귀도 구성: 전설 5~10종, 모든 희귀도가 있다', () => {
    const n = (r: string) => CREATURES.filter((c) => c.rarity === r).length;
    expect(n('legendary')).toBeGreaterThanOrEqual(5);
    expect(n('legendary')).toBeLessThanOrEqual(10);
    expect(n('common')).toBeGreaterThan(n('rare'));
  });

  it('지역마다 3종 이상', () => {
    for (const a of Object.values(AREAS)) {
      if (!a.tab) continue;
      const n = CREATURES.filter((c) => c.areas.includes(a.id as AreaId)).length;
      expect(n, a.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('명세의 필수 예시가 있다', () => {
    const has = (id: string, lat: number, lon: number) => {
      const c = CREATURE_BY_ID.get(id);
      expect(c, id).toBeDefined();
      expect(inAnyBox(lat, lon, c!.regions), id).toBe(true);
      return c!;
    };
    has('chub-mackerel', 37.5, 129.5); // 동해
    has('filefish', 37.5, 129.5);
    has('indo-pacific-bottlenose', 33.3, 126.2); // 제주
    has('hawaiian-green-turtle', 21.3, -157.9);
    expect(has('humpback-hawaii', 21.0, -157.0).months).toEqual([12, 1, 2, 3, 4]);
    has('clownfish', -18, 147); // 대보초
    has('emperor-penguin', -70, 0);
    has('humpback-anglerfish', 0, -150);
    expect(has('japanese-flying-squid', 37.5, 130).time).toBe('night');
    const glowJelly = has('mauve-stinger', 38, 15);
    expect(glowJelly.time).toBe('night');
    expect(glowJelly.glow).toBe(true);
    expect(has('whale-shark', 3.5, 72.8).rarity).toBe('legendary'); // 몰디브
    expect(has('giant-squid', 0, 0).rarity).toBe('legendary');
    expect(has('ocean-sunfish', 40, 150).rarity).toBe('legendary');
    expect(has('grunion', 33.5, -118).moon).toBe('full');
    expect(has('oarfish', 30, 140).weather).toBe('afterStorm');
  });
});
