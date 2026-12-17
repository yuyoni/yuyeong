/**
 * 네트워크 런타임(싱글톤, 06 문서 3·6·8절).
 *  - 화면이 playing일 때 start, 그 외(메인 메뉴·탭 닫기)는 stop(leave 송신). start/stop은 멱등(StrictMode 재마운트 안전).
 *  - 모드: ws(기본) → 3회 연속 연결 실패면 p2p로 자동 전환(토스트). WS_URL이 없으면 처음부터 p2p.
 *  - 셀: 10° 셀 2×2 구독(빠진 셀 3초 유예), 발행은 현재 셀.
 *  - 송신: hello(join 시 + 10초마다 + 새 피어를 봤을 때), state(이동 6Hz / 표류 3Hz / 정지·백그라운드 1Hz), chat, emote, leave.
 *  - 수신: 검증(protocol.parseMsg) → PeerStore. 버린 메시지는 사유별로 센다(진단).
 */
import { useGame } from '@/src/store/game';
import { packLook } from '@/src/game/player/appearance';
import { useRhythm } from '@/src/space/rhythm/rhythmStore';
import { useNet } from '@/src/store/net';
import { player, onLocalEmote } from '@/src/game/player/playerState';
import { travelPitch } from '@/src/game/player/posture';
import type { EmoteKind } from '@/src/game/player/swimAnimation';
import { engine } from '@/src/game/engine';
import { geoToLocal } from '@/src/world/geo';
import { remotePeers } from './peerRegistry';
import { chatHooks, receiveChat } from './chat';
import { netConfig, type NetMode } from './config';
import { RoomSet, SPACE_ROOM, realmRooms, stateFitsRealm } from './cells';
import { PeerStore, type PeerEvent, type RemotePeer } from './peerStore';
import { PROTOCOL_VERSION, makeSpaceState, makeState, parseMsg, sendIntervalMs, type NetMsg } from './protocol';
import { createSpaceSample } from './spaceInterp';
import { CHAT } from '@/src/lib/constants';
import { spaceFlight, type Realm } from '@/src/space/flightState';
import { dirToGeo } from '@/src/space/spaceMath';
import { chatWhere } from './chatProximity';
import { INTERP, createSample, type Sample } from './interpolation';
import { sessionId } from './session';
import type { Transport } from './Transport';
import { WsTransport } from './WsTransport';
import { P2PTransport } from './P2PTransport';

const HELLO_EVERY_MS = 10000;
const HELLO_MIN_GAP_MS = 1000;
const LOG_SIZE = 20;

export interface TrafficEntry {
  at: number;
  dir: 'in' | 'out';
  t: string;
  bytes: number;
  peer: string;
}

type EmoteCb = (peerId: string, k: EmoteKind) => void;

class NetClient {
  readonly sessionId = sessionId;
  readonly store = new PeerStore(sessionId);
  transport: Transport | null = null;
  mode: NetMode | 'off' = 'off';
  /** ws → p2p 전환 사유 */
  fallbackReason = '';
  /** 진단 */
  readonly traffic: TrafficEntry[] = [];
  readonly drops: Record<string, number> = {};
  readonly events: string[] = [];
  /** ?netdebug=1&room=test: 셀 계산 없이 고정 방 하나 */
  testRoom = false;
  /** 바다는 10° 셀 방, 우주는 SPACE_ROOM 하나 */
  realm: Realm = 'ocean';
  private roomSet = new RoomSet(3000);
  private publishRoom = '';
  private roomsKey = '';
  private seq = 0;
  private lastSend = 0;
  private lastHello = -1e9;
  private lastYaw = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private offs: (() => void)[] = [];
  private emoteCbs = new Set<EmoteCb>();
  private evs: PeerEvent[] = [];
  private sample: Sample = createSample();
  private tmp = { x: 0, z: 0 };

  get running(): boolean {
    return this.transport !== null;
  }

  log(s: string): void {
    const line = `${new Date().toISOString().slice(11, 19)} ${s}`;
    this.events.push(line);
    if (this.events.length > 40) this.events.shift();
    console.info(`[net] ${s}`);
  }

  /**
   * 바다 ↔ 우주 전환. 두 세계는 섞지 않는다(cells.realmRooms):
   * 떠나는 세계의 방에 leave를 보내 그쪽 사람 화면에서 바로 사라지고, 내 화면의 그쪽 사람도 지운 뒤
   * 새 세계의 방으로 곧장 옮겨(유예 없이) hello를 보낸다.
   */
  setRealm(realm: Realm): void {
    if (this.realm === realm) return;
    if (this.transport) this.sendLeave();
    this.realm = realm;
    for (const id of [...this.store.peers.keys()]) this.removed(id);
    this.store.clear();
    useNet.getState().setPeerCount(0);
    if (!this.transport) return;
    this.roomSet.clear();
    this.roomsKey = '';
    this.lastSend = 0;
    this.log(`realm → ${realm}`);
    this.slowTick();
  }
  /** 입수(playing) 시. 멱등 */
  start(): void {
    if (this.transport || netConfig.mode === 'off') {
      if (netConfig.mode === 'off') useNet.getState().setStatus('offline');
      return;
    }
    const initial: NetMode = netConfig.mode;
    this.log(`start mode=${initial} requested=${netConfig.requested} app=${netConfig.appId} session=${sessionId.slice(0, 8)}${netConfig.note ? ` (${netConfig.note})` : ''}`);
    this.useTransport(initial === 'ws' && !this.fallbackReason ? 'ws' : 'p2p');
    chatHooks.send = (text) => this.send({ t: 'c', id: sessionId, q: ++this.seq, m: text });
    this.offs.push(onLocalEmote((k) => this.send({ t: 'e', id: sessionId, q: ++this.seq, k })));
    // 캐릭터·이름·색을 저장하면 바로 hello 재전송(주변 사람 화면에 즉시 반영)
    this.offs.push(
      useGame.subscribe(
        (s) => s.profile,
        () => this.sendHello(true),
      ),
    );
    // 리듬 기록·사진 포즈가 바뀌어도 바로 알린다
    this.offs.push(
      useRhythm.subscribe((s, prev) => {
        if (s.best.join() !== prev.best.join() || s.pose !== prev.pose) this.sendHello(true);
      }),
    );
    const onHide = () => this.sendLeave();
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    this.offs.push(() => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
    });
    // 4Hz: 방 갱신, 만료 제거, HUD
    this.timer = setInterval(() => this.slowTick(), 250);
    this.slowTick();
  }

  private useTransport(mode: 'ws' | 'p2p'): void {
    this.transport?.dispose();
    this.roomsKey = '';
    const t: Transport =
      mode === 'ws'
        ? new WsTransport(
            netConfig.wsUrl,
            sessionId,
            (reason) => this.fallback(reason),
            (s) => this.log(s),
            (room) => this.roomRejected(room),
          )
        : new P2PTransport(netConfig, (s) => this.log(s));
    this.transport = t;
    this.mode = mode;
    useNet.getState().setMode(mode);
    t.onMessage((raw, from) => this.receive(raw, from));
    t.onPeerLeave((from) => {
      for (const id of this.store.transportLeft(from)) this.removed(id);
    });
  }

  /** ws 3회 연속 실패 → p2p */
  private fallback(reason: string): void {
    if (this.mode !== 'ws') return;
    this.fallbackReason = reason;
    this.log(`ws 3회 연속 실패 → p2p 전환 (${reason})`);
    // 안내 문구는 띄우지 않는다(P2P로도 잘 연결되어 혼란만 줬다). 진단 패널(?netdebug=1)과 로그에만 남긴다
    // 콜백 안에서 dispose하지 않도록 다음 틱에
    setTimeout(() => {
      if (!this.transport) return;
      this.useTransport('p2p');
      this.slowTick();
    }, 0);
  }

  /** 서버가 방 하나만 거절(옛 릴레이가 우주 방을 모름). 바다 연결은 유지, 안내 문구 없이 로그만 */
  private roomRejected(room: string): void {
    if (room === SPACE_ROOM) this.log('우주 방은 이 서버에서 안 열림(릴레이 재배포 필요). 바다 셀로만 연결');
  }

  /** 메인 메뉴·탭 닫기. 멱등 */
  stop(): void {
    if (!this.transport) return;
    this.sendLeave();
    this.transport.dispose();
    this.transport = null;
    this.mode = 'off';
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const f of this.offs) f();
    this.offs = [];
    chatHooks.send = () => {};
    for (const id of this.store.peers.keys()) this.removed(id);
    this.store.clear();
    this.roomSet.clear();
    this.roomsKey = '';
    useNet.getState().setStatus('offline');
    useNet.getState().setPeerCount(0);
    this.log('stop');
  }

  private sendLeave(): void {
    this.send({ t: 'l', id: sessionId });
  }

  private send(msg: NetMsg, to?: string): void {
    const t = this.transport;
    if (!t) return;
    t.send(msg, to);
    this.record('out', msg.t, JSON.stringify(msg).length, to ?? this.publishRoom);
  }

  private record(dir: 'in' | 'out', t: string, bytes: number, peer: string): void {
    // 상태 메시지는 진단 로그를 가득 채우므로 1/6만 기록
    if (t === 's' && Math.random() > 1 / 6) return;
    this.traffic.push({ at: Date.now(), dir, t, bytes, peer });
    if (this.traffic.length > LOG_SIZE) this.traffic.shift();
  }

  private drop(reason: string): void {
    this.drops[reason] = (this.drops[reason] ?? 0) + 1;
  }

  private sendHello(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastHello < HELLO_MIN_GAP_MS) return;
    this.lastHello = now;
    const p = useGame.getState().profile;
    const rh = useRhythm.getState();
    this.send({ t: 'h', id: sessionId, n: p.name, c: p.color, ap: packLook(p.look), v: PROTOCOL_VERSION, cl: p.look.capLogo ?? 0, rb: rh.best[0], rb2: rh.best[1], rb3: rh.best[2], rp: rh.pose });
  }

  private receive(raw: unknown, from: string): void {
    const r = parseMsg(raw);
    const size = typeof raw === 'string' ? raw.length : 0;
    if (!r.ok) {
      this.drop(r.reason);
      return;
    }
    this.record('in', r.msg.t, size, r.msg.id.slice(0, 8));
    // 세계를 옮기는 순간 늦게 도착한 다른 세계 상태는 버린다(그 사람이 내 화면에 다시 생기지 않게)
    if (!stateFitsRealm(this.realm, r.msg.t)) {
      this.drop('realm');
      return;
    }
    const now = performance.now();
    for (const e of this.store.handle(r.msg, from, now, this.evs)) this.apply(e, from);
  }

  private apply(e: PeerEvent, from: string): void {
    switch (e.kind) {
      case 'drop':
        this.drop(e.reason);
        break;
      case 'sendHello':
        this.sendHello();
        break;
      case 'helloRequest':
        // P2P는 그 사람에게만, ws는 발행 방으로
        this.send({ t: 'r', id: sessionId, to: e.to }, this.mode === 'p2p' ? from : undefined);
        break;
      case 'join':
        this.log(`peer join ${e.peer.id.slice(0, 8)} via ${from}`);
        // 새로 온 사람이 1초(정지 주기)를 기다리지 않고 내 위치를 바로 받게
        this.lastSend = 0;
        break;
      case 'hello':
        {
          const g = remotePeers.get(e.peer.id);
          if (g) g.color = e.peer.color;
          // 리듬 행성 기록: 지금까지 본 1등보다 높으면 전광판에
          const pr = e.peer;
          if (pr.rb.some((x) => x > 0)) useRhythm.getState().seen({ who: pr.id, name: pr.name, ap: pr.ap, color: pr.color, scores: pr.rb, pose: pr.rp, at: Date.now() });
        }
        break;
      case 'chat':
        this.showChat(e.peer, e.text);
        break;
      case 'emote':
        for (const cb of this.emoteCbs) cb(e.peer.id, e.k);
        break;
      case 'leave':
        this.removed(e.id);
        break;
    }
  }

  /** 피어의 보간된 로컬 위치(채팅 반경 판정용). 위치를 모르면 null */
  peerLocal(p: RemotePeer, out: { x: number; y: number; z: number }): boolean {
    if (!p.snaps.sample(performance.now() - INTERP.delayMs, this.sample)) return false;
    geoToLocal(this.sample, engine.origin, this.tmp);
    out.x = this.tmp.x;
    out.y = this.sample.y;
    out.z = this.tmp.z;
    return true;
  }

  private chatPos = { x: 0, y: 0, z: 0 };
  private spaceSample = createSpaceSample();
  private subGeo = { lon: 0, lat: 0 };
  private showChat(p: RemotePeer, text: string): void {
    // 나와 다른 곳(바다 ↔ 우주)에 있는 친구: 출발지 셀로 연결된 사이라 거리와 상관없이 보여 준다
    const where = chatWhere(this.realm, p.space.size > 0, p.snaps.size > 0);
    if (where) {
      receiveChat(p.id, p.name, p.color, text, null, undefined, undefined, where);
      return;
    }
    if (this.realm === 'space') {
      const has = p.space.sample(performance.now() - INTERP.delayMs, this.spaceSample);
      receiveChat(p.id, p.name, p.color, text, has ? this.spaceSample : null, spaceFlight.ctrl.pos, CHAT.spaceRadius);
      return;
    }
    const has = this.peerLocal(p, this.chatPos);
    receiveChat(p.id, p.name, p.color, text, has ? this.chatPos : null);
  }

  private removed(id: string): void {
    remotePeers.delete(id);
    this.log(`peer leave ${id.slice(0, 8)}`);
  }

  onRemoteEmote(cb: EmoteCb): () => void {
    this.emoteCbs.add(cb);
    return () => this.emoteCbs.delete(cb);
  }

  /** 4Hz: 방 갱신, 만료 제거, 보류 채팅 재판정, HUD, 미니맵, 주기 hello */
  private slowTick(): void {
    // 백그라운드 탭은 rAF(useFrame)가 멈추므로 상태 송신을 타이머가 대신한다(브라우저가 1Hz로 줄임)
    if (typeof document !== 'undefined' && document.hidden) this.tick();
    const t = this.transport;
    if (!t) return;
    const now = Date.now();
    const pnow = performance.now();
    // 방
    const rr = realmRooms(this.realm, player.geo.lon, player.geo.lat, this.testRoom);
    this.publishRoom = rr.publish;
    const active = this.roomSet.update(rr.rooms, now);
    const key = `${active.join(',')}|${this.publishRoom}|${rr.also.join(',')}`;
    if (key !== this.roomsKey) {
      this.roomsKey = key;
      t.setRooms(active, this.publishRoom, rr.also);
      this.log(`rooms [${active.join(', ')}] pub=${[this.publishRoom, ...rr.also].join('+')}`);
      this.sendHello(true);
    }
    if (now - this.lastHello > HELLO_EVERY_MS) this.sendHello(true);
    for (const id of this.store.prune(pnow)) this.removed(id);
    for (const h of this.store.releaseHeld(pnow)) this.showChat(h.peer, h.text);
    // 미니맵(우주 친구는 바로 아래 지점)
    for (const p of this.store.peers.values()) {
      const s = p.snaps.last;
      if (s) remotePeers.set(p.id, { lat: s.lat, lon: s.lon, color: p.color });
      else {
        const q = p.space.last;
        if (q) {
          dirToGeo(q.x, q.y, q.z, this.subGeo);
          remotePeers.set(p.id, { lat: this.subGeo.lat, lon: this.subGeo.lon, color: p.color });
        }
      }
    }
    const n = useNet.getState();
    const st = t.status();
    if (n.status !== st) n.setStatus(st);
    if (n.peerCount !== this.store.peers.size) n.setPeerCount(this.store.peers.size);
  }

  /** 매 프레임(ORDER.net): 상태 송신 */
  tick(): void {
    if (!this.transport) return;
    if (this.realm === 'space') {
      this.tickSpace();
      return;
    }
    const now = performance.now();
    const moving = player.speed > 0.2 || Math.abs(Math.atan2(Math.sin(player.heading - this.lastYaw), Math.cos(player.heading - this.lastYaw))) > 0.05;
    const drifting = player.drift.speed > 0.15;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (now - this.lastSend < sendIntervalMs({ moving, drifting, hidden })) return;
    this.lastSend = now;
    this.lastYaw = player.heading;
    const v = player.vel;
    this.send(
      makeState(sessionId, ++this.seq, {
        lon: player.geo.lon,
        lat: player.geo.lat,
        y: player.pos.y,
        yaw: player.heading,
        pitch: travelPitch(v.x, v.y, v.z, player.speed > 0.6),
        vx: v.x + player.drift.x,
        vy: v.y,
        vz: v.z + player.drift.z,
        stroke: player.stroke,
      }),
    );
  }

  /** 우주 상태 송신: 이동 6Hz, 정지 1Hz */
  private tickSpace(): void {
    const now = performance.now();
    const f = spaceFlight;
    const c = f.ctrl;
    const turned = Math.abs(Math.atan2(Math.sin(f.yaw - this.lastYaw), Math.cos(f.yaw - this.lastYaw))) > 0.05;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (now - this.lastSend < sendIntervalMs({ moving: c.speed > 0.5 || turned, drifting: false, hidden })) return;
    this.lastSend = now;
    this.lastYaw = f.yaw;
    this.send(
      makeSpaceState(sessionId, ++this.seq, {
        x: c.pos.x,
        y: c.pos.y,
        z: c.pos.z,
        yaw: f.yaw,
        pitch: f.pitch,
        vx: c.vel.x,
        vy: c.vel.y,
        vz: c.vel.z,
        stroke: f.stroke,
      }),
    );
  }
  /** 진단 패널 */
  diag() {
    const t = this.transport;
    return {
      mode: this.mode,
      requested: netConfig.requested,
      note: netConfig.note,
      fallback: this.fallbackReason,
      wsUrl: netConfig.wsUrl || '(없음)',
      appId: netConfig.appId,
      sessionId,
      profileId: useGame.getState().profile.id,
      status: t ? t.status() : 'offline',
      rooms: t ? t.rooms() : [],
      extra: t ? t.extra() : {},
      peers: [...this.store.peers.values()].map((p) => ({ id: p.id.slice(0, 8), name: p.name, hello: p.hasHello, snaps: p.snaps.size + p.space.size, age: Math.round(performance.now() - p.lastSeen) })),
      held: this.store.heldCount,
      traffic: [...this.traffic],
      drops: { ...this.drops },
      events: [...this.events],
    };
  }

  /** 진단 패널이 열려 있을 때 ICE candidate 타입 갱신 */
  refreshIce(): void {
    if (this.transport instanceof P2PTransport) void this.transport.refreshIce();
  }
}

export const net = new NetClient();
