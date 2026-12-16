'use client';
/**
 * 네트워크 수명 주기: 화면이 playing이면 net.start(), 아니면 net.stop()(leave 송신).
 * 매 프레임 상태 송신(ORDER.net). start/stop이 멱등이라 StrictMode 이중 마운트에도 방이 꼬이지 않는다.
 */
import { useEffect } from 'react';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { net } from './NetClient';

export function NetSync() {
  const screen = useGame((s) => s.screen);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    net.testRoom = q.get('netdebug') === '1' && q.get('room') === 'test';
  }, []);

  useEffect(() => {
    if (screen === 'playing') net.start();
    else net.stop();
  }, [screen]);

  useEffect(() => () => net.stop(), []);

  useEffect(() => registerSystem(ORDER.net, () => net.tick()), []);
  return null;
}
