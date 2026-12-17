/**
 * 원격 피어 상태(순수 로직, 06 문서 3·5·7·8절).
 *  - 네트워크 식별은 sessionId(탭마다 새로). 내 sessionId 메시지는 버린다(같은 브라우저 두 탭도 서로 다른 사람).
 *  - hello 전에 온 state도 기본 닉네임 "…"·기본 외형으로 바로 렌더하고, hello를 요청한다.
 *  - seq 중복/역순 제거, 수신 측 스팸 제한(채팅 1초, 이모트 0.5초, 상태 15Hz).
 *  - 위치를 아직 모르는 피어의 채팅은 2초 보류 후 재판정.
 *  - 6초 무응답이거나 leave면 제거.
 */
import { hashString } from '@/src/lib/math';
import { apWithLogo } from '@/src/game/player/appearance';
import { DEFAULT_PEER_COLOR, DEFAULT_PEER_NAME, type NetMsg } from './protocol';
import { SnapshotBuffer } from './interpolation';
import { SpaceSnapshotBuffer } from './spaceInterp';
import type { EmoteKind } from '@/src/game/player/swimAnimation';

export const PEER = {
  timeoutMs: 6000,
  chatHoldMs: 2000,
  chatMinGapMs: 1000,
  emoteMinGapMs: 500,
  stateMaxHz: 15,
  helloReqGapMs: 2000,
} as const;

export interface RemotePeer {
  id: string;
  name: string;
  color: string;
  /** 외형 키(appearance.apWithLogo: 패킹 외형 + 수영모 로고). appearanceFromAp로 푼다 */
  ap: number;
  /** 리듬 행성 버전별 최고 점수(보통·어려움·매우 어려움)·금메달 사진 포즈 */
  rb: number[];
  rp: number;
  hasHello: boolean;
  snaps: SnapshotBuffer;
  /** 우주에 있을 때의 스냅샷(바다 snaps와 동시에 차지 않는다: 한쪽이 오면 다른 쪽을 비운다) */
  space: SpaceSnapshotBuffer;
  lastSeen: number;
  lastSeq: number;
  lastChatAt: number;
  lastEmoteAt: number;
  lastHelloReqAt: number;
  /** 최근 1초 상태 수신 시각(15Hz 제한) */
  stateTimes: number[];
  /** 이 피어를 본 트랜스포트 id들(P2P 방별 peerId, ws는 방 이름) */
  transports: Set<string>;
}

export type PeerEvent =
  | { kind: 'join'; peer: RemotePeer }
  | { kind: 'hello'; peer: RemotePeer }
  | { kind: 'helloRequest'; to: string }
  | { kind: 'sendHello' }
  | { kind: 'chat'; peer: RemotePeer; text: string }
  | { kind: 'emote'; peer: RemotePeer; k: EmoteKind }
  | { kind: 'leave'; id: string }
  | { kind: 'drop'; reason: string };

/** 바다나 우주 어느 쪽이든 위치를 아는가 */
export const hasPosition = (p: RemotePeer): boolean => p.snaps.size > 0 || p.space.size > 0;
interface HeldChat {
  id: string;
  text: string;
  until: number;
}

export class PeerStore {
  readonly peers = new Map<string, RemotePeer>();
  private held: HeldChat[] = [];

  constructor(readonly selfId: string) {}

  private ensure(id: string, now: number, out: PeerEvent[]): RemotePeer {
    let p = this.peers.get(id);
    if (!p) {
      p = {
        id,
        name: DEFAULT_PEER_NAME,
        color: DEFAULT_PEER_COLOR,
        ap: hashString(id) >>> 0,
        rb: [0, 0, 0],
        rp: 0,
        hasHello: false,
        snaps: new SnapshotBuffer(),
        space: new SpaceSnapshotBuffer(),
        lastSeen: now,
        lastSeq: -1,
        lastChatAt: -1e12,
        lastEmoteAt: -1e12,
        lastHelloReqAt: -1e12,
        stateTimes: [],
        transports: new Set(),
      };
      this.peers.set(id, p);
      out.push({ kind: 'join', peer: p });
      // 처음 보는 사람: 내 hello를 보내 상대도 나를 바로 알 수 있게
      out.push({ kind: 'sendHello' });
    }
    return p;
  }

  /** 검증된 메시지 하나 처리. from: 트랜스포트 쪽 발신자 id */
  handle(msg: NetMsg, from: string, now: number, out: PeerEvent[] = []): PeerEvent[] {
    out.length = 0;
    if (msg.id === this.selfId) {
      out.push({ kind: 'drop', reason: 'self' });
      return out;
    }
    if (msg.t === 'l') {
      const p = this.peers.get(msg.id);
      if (!p) return out;
      if (msg.x === 1) {
        // 서버가 알린 소켓 종료: 그 방 경로만 끊는다(셀 이동 중인 사람은 다른 방으로 계속 보임)
        p.transports.delete(from);
        if (p.transports.size > 0) return out;
      }
      this.peers.delete(msg.id);
      out.push({ kind: 'leave', id: msg.id });
      return out;
    }
    if (msg.t === 'r') {
      // 나에게 온 hello 요청만
      if (msg.to === this.selfId) out.push({ kind: 'sendHello' });
      return out;
    }
    const p = this.ensure(msg.id, now, out);
    p.lastSeen = now;
    p.transports.add(from);
    switch (msg.t) {
      case 'h':
        p.name = msg.n;
        p.color = msg.c;
        // 외형 키 = 패킹 외형 + 수영모 로고(appearance.apWithLogo). 아바타는 이 키가 바뀌면 다시 만든다
        if (msg.ap >= 0) p.ap = apWithLogo(msg.ap, msg.cl ?? 0);
        p.rb = [msg.rb ?? 0, msg.rb2 ?? 0, msg.rb3 ?? 0];
        p.rp = msg.rp ?? 0;
        p.hasHello = true;
        out.push({ kind: 'hello', peer: p });
        return out;
      case 's':
      case 'S': {
        if (msg.q <= p.lastSeq) {
          out.push({ kind: 'drop', reason: 'seq' });
          return out;
        }
        p.stateTimes = p.stateTimes.filter((t) => now - t < 1000);
        if (p.stateTimes.length >= PEER.stateMaxHz) {
          out.push({ kind: 'drop', reason: 'rate' });
          return out;
        }
        p.stateTimes.push(now);
        p.lastSeq = msg.q;
        if (msg.t === 's') {
          if (p.space.size > 0) p.space.clear();
          p.snaps.push({ t: now, lon: msg.lo, lat: msg.la, y: msg.y, yaw: msg.h, pitch: msg.p, vx: msg.vx, vy: msg.vy, vz: msg.vz, stroke: msg.a });
        } else {
          if (p.snaps.size > 0) p.snaps.clear();
          p.space.push({ t: now, x: msg.x, y: msg.y, z: msg.z, yaw: msg.h, pitch: msg.p, vx: msg.vx, vy: msg.vy, vz: msg.vz, stroke: msg.a });
        }
        if (!p.hasHello && now - p.lastHelloReqAt > PEER.helloReqGapMs) {
          p.lastHelloReqAt = now;
          out.push({ kind: 'helloRequest', to: p.id });
        }
        return out;
      }
      case 'c': {
        if (msg.q <= p.lastSeq) {
          out.push({ kind: 'drop', reason: 'seq' });
          return out;
        }
        p.lastSeq = msg.q;
        if (now - p.lastChatAt < PEER.chatMinGapMs) {
          out.push({ kind: 'drop', reason: 'rate' });
          return out;
        }
        p.lastChatAt = now;
        if (!hasPosition(p)) this.held.push({ id: p.id, text: msg.m, until: now + PEER.chatHoldMs });
        else out.push({ kind: 'chat', peer: p, text: msg.m });
        return out;
      }
      case 'e': {
        if (msg.q <= p.lastSeq) {
          out.push({ kind: 'drop', reason: 'seq' });
          return out;
        }
        p.lastSeq = msg.q;
        if (now - p.lastEmoteAt < PEER.emoteMinGapMs) {
          out.push({ kind: 'drop', reason: 'rate' });
          return out;
        }
        p.lastEmoteAt = now;
        out.push({ kind: 'emote', peer: p, k: msg.k });
        return out;
      }
    }
    return out;
  }

  /**
   * 보류 채팅 재판정: 위치가 생긴 피어의 채팅은 내보내고(이후 반경 판정은 호출자), 2초가 지나도 위치가 없으면 버린다.
   */
  releaseHeld(now: number): { peer: RemotePeer; text: string }[] {
    const ready: { peer: RemotePeer; text: string }[] = [];
    this.held = this.held.filter((h) => {
      const p = this.peers.get(h.id);
      if (!p) return false;
      if (hasPosition(p)) {
        ready.push({ peer: p, text: h.text });
        return false;
      }
      return now < h.until;
    });
    return ready;
  }

  get heldCount(): number {
    return this.held.length;
  }

  /** 트랜스포트 쪽 퇴장(P2P 피어 연결 끊김 등). 모든 트랜스포트에서 사라지면 제거 */
  transportLeft(from: string): string[] {
    const removed: string[] = [];
    for (const [id, p] of this.peers) {
      if (!p.transports.delete(from)) continue;
      if (p.transports.size === 0) {
        this.peers.delete(id);
        removed.push(id);
      }
    }
    return removed;
  }

  /** 6초 무응답 제거 */
  prune(now: number): string[] {
    const removed: string[] = [];
    for (const [id, p] of this.peers) {
      if (now - p.lastSeen > PEER.timeoutMs) {
        this.peers.delete(id);
        removed.push(id);
      }
    }
    return removed;
  }

  clear(): void {
    this.peers.clear();
    this.held = [];
  }
}
