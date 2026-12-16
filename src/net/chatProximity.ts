/**
 * 근거리 채팅(순수 로직): 반경 필터, 로그 이름 표기, 머리 위 말풍선 스택.
 * 받은 메시지는 보낸 사람의 "보간된" 위치가 CHAT.radius 안일 때만 보인다. 내 메시지는 항상 보인다.
 */
import { CHAT } from '@/src/lib/constants';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/** 로컬 좌표 거리(1u = 1m) */
export function chatDistance(a: Vec3Like, b: Vec3Like): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * 받은 채팅을 보여 줄지. sender가 null(아직 위치를 모르는 피어)이면 보이지 않는다.
 * 반환: 보이면 거리(m), 아니면 null
 */
export function acceptChat(me: Vec3Like, sender: Vec3Like | null, radius: number = CHAT.radius): number | null {
  if (!sender) return null;
  const d = chatDistance(me, sender);
  if (!Number.isFinite(d) || d > radius) return null;
  return d;
}

/** 로그 표기 "해파리 (12m)", 다른 곳에 있으면 "해파리 (🚀 우주)". 내 메시지·거리 없음은 이름만 */
export function chatLogName(name: string, dist: number | undefined, where?: ChatWhere): string {
  if (where) return `${name} (${where === 'space' ? '🚀 우주' : '🌊 바다'})`;
  if (dist === undefined) return name;
  return `${name} (${Math.round(dist)}m)`;
}

export type ChatWhere = 'space' | 'ocean';

/**
 * 보낸 사람이 나와 다른 곳에 있으면 그곳('space'|'ocean'), 같은 곳이면 null(거리로 판정).
 * peerInSpace/peerInOcean: 그 사람의 우주/바다 스냅샷이 있는가
 */
export function chatWhere(myRealm: 'ocean' | 'space', peerInSpace: boolean, peerInOcean: boolean): ChatWhere | null {
  if (myRealm === 'ocean' && peerInSpace && !peerInOcean) return 'space';
  if (myRealm === 'space' && peerInOcean && !peerInSpace) return 'ocean';
  return null;
}

export interface Bubble {
  key: number;
  text: string;
  at: number;
}

export interface BubbleView extends Bubble {
  /** 0~1: 표시 6초 후 1초 동안 페이드 */
  alpha: number;
}

/** 사람별 말풍선 스택(최대 CHAT.bubbleStack개, bubbleMs + bubbleFadeMs 후 만료) */
export class BubbleStacks {
  private stacks = new Map<string, Bubble[]>();
  private seq = 1;

  add(id: string, text: string, now: number): void {
    const list = this.stacks.get(id) ?? [];
    list.push({ key: this.seq++, text, at: now });
    while (list.length > CHAT.bubbleStack) list.shift();
    this.stacks.set(id, list);
  }

  /** 아직 살아 있는 말풍선(오래된 것 → 최신 순) */
  list(id: string, now: number): BubbleView[] {
    const list = this.stacks.get(id);
    if (!list) return [];
    const life = CHAT.bubbleMs + CHAT.bubbleFadeMs;
    const out: BubbleView[] = [];
    for (const b of list) {
      const age = now - b.at;
      if (age >= life || age < 0) continue;
      const alpha = age <= CHAT.bubbleMs ? 1 : 1 - (age - CHAT.bubbleMs) / CHAT.bubbleFadeMs;
      out.push({ ...b, alpha });
    }
    return out;
  }

  /** 만료된 말풍선 제거. 남은 것이 있으면 다음 만료 시각, 없으면 null */
  prune(now: number): number | null {
    const life = CHAT.bubbleMs + CHAT.bubbleFadeMs;
    let next: number | null = null;
    for (const [id, list] of this.stacks) {
      const alive = list.filter((b) => now - b.at < life);
      if (alive.length === 0) this.stacks.delete(id);
      else {
        this.stacks.set(id, alive);
        for (const b of alive) {
          const end = b.at + life;
          if (next === null || end < next) next = end;
        }
      }
    }
    return next;
  }

  clear(id?: string): void {
    if (id === undefined) this.stacks.clear();
    else this.stacks.delete(id);
  }
}

/** 말풍선 화면 글자 크기(px): 기준 거리(기본 카메라 거리 7u)에서 14px, 거리에 반비례하되 11~15px로 고정 */
export const BUBBLE_FONT = { base: 14, min: 11, max: 15, refDist: 7 } as const;
export function bubbleFontPx(dist: number): number {
  const px = (BUBBLE_FONT.base * BUBBLE_FONT.refDist) / Math.max(0.01, dist);
  return Math.min(BUBBLE_FONT.max, Math.max(BUBBLE_FONT.min, px));
}
/** CSS scale 배율(말풍선은 14px 기준으로 그린다) */
export const bubbleScale = (dist: number): number => bubbleFontPx(dist) / BUBBLE_FONT.base;
