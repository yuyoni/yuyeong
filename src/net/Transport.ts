/**
 * 전송 계층 인터페이스(06 문서 3절). WsTransport(기본)와 P2PTransport(폴백)가 구현한다.
 */
import type { NetMsg } from './protocol';

export type TransportStatus = 'connected' | 'searching' | 'offline';

export interface RoomDiag {
  room: string;
  /** ws: 소켓 상태, p2p: 연결된 피어 수 */
  state: string;
  peers: number;
  publish: boolean;
}

export interface Transport {
  readonly mode: 'ws' | 'p2p';
  /**
   * 구독 방과 발행 방. 멱등(같은 값이면 아무 일도 없음).
   * alsoPublish: 함께 발행할 방(우주에 있을 때 = 출발한 바다 셀, 바다 친구들에게도 보이도록). rooms에 들어 있어야 한다
   */
  setRooms(rooms: readonly string[], publishRoom: string, alsoPublish?: readonly string[]): void;
  /** 발행 방(+ alsoPublish)으로 송신. to(트랜스포트 피어 id)가 있으면 가능한 경우 그 사람에게만 */
  send(msg: NetMsg, to?: string): void;
  /** 수신: 원문(검증 전) + 트랜스포트 쪽 발신자 id(ws는 방 이름, p2p는 방:peerId) */
  onMessage(cb: (raw: unknown, from: string) => void): () => void;
  /** 트랜스포트 쪽 퇴장(p2p 피어 연결 끊김, ws 방 소켓 종료) */
  onPeerLeave(cb: (from: string) => void): () => void;
  status(): TransportStatus;
  /** 진단 패널용 */
  rooms(): RoomDiag[];
  /** 진단 패널용 추가 정보(릴레이 소켓, ICE 상태 등) */
  extra(): Record<string, string>;
  dispose(): void;
}
