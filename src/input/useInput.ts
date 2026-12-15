'use client';

import { useEffect } from 'react';
import { attachKeyboard } from './keyboard';
import { attachPointer } from './pointer';
import { attachTouch } from './touch';

export { input, controls, pollInput, pressVirtual } from './state';

/** 키보드/포인터 리스너 연결. target은 캔버스 래퍼 요소 */
export function useInput(target: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const offKb = attachKeyboard();
    const el = target.current;
    const offPtr = el ? attachPointer(el) : () => {};
    const offTouch = el ? attachTouch(el) : () => {};
    return () => {
      offKb();
      offPtr();
      offTouch();
    };
  }, [target]);
}
