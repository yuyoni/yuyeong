/**
 * 원격 플레이어 위치 레지스트리(미니맵/세계 지도용). Phase 9 네트워크가 채운다.
 * 매 프레임 값이므로 React state가 아니라 Map을 직접 읽는다.
 */
export interface PeerGeo {
  lat: number;
  lon: number;
  color: string;
}
export const remotePeers = new Map<string, PeerGeo>();
