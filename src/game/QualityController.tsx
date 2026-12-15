'use client';

import { useEffect } from 'react';
import { useSettings } from '@/src/store/settings';
import { ORDER, registerSystem } from './systems';
import { isMobileDevice, stepPreset, useQuality, type Preset } from './quality';

const MAX_AUTO_CHANGES = 4;

/**
 * 그래픽 프리셋 적용 + "자동" 모드 성능 조정(05 문서 2절):
 * 시작은 보통(모바일은 낮음), 평균 fps < 45가 3초 지속되면 한 단계 내리고, > 58이 10초 지속되면 올린다(세션당 최대 4회).
 */
export function QualityController() {
  useEffect(() => {
    const apply = (g: string) => {
      if (g === 'auto') useQuality.getState().setPreset(isMobileDevice() ? 'low' : 'medium');
      else useQuality.getState().setPreset(g as Preset);
    };
    apply(useSettings.getState().graphics);
    const offPreset = useQuality.subscribe((q) => document.body.classList.toggle('glass-lite', q.preset === 'low'));
    document.body.classList.toggle('glass-lite', useQuality.getState().preset === 'low');
    const offSettings = useSettings.subscribe(
      (s) => s.graphics,
      (g) => apply(g),
    );
    return () => {
      offPreset();
      offSettings();
    };
  }, []);

  useEffect(() => {
    let frames = 0;
    let time = 0;
    let last = performance.now();
    let lowSec = 0;
    let highSec = 0;
    return registerSystem(ORDER.hud + 0.5, () => {
      // 시스템 dt는 0.05로 클램프되므로 실제 경과 시간을 쓴다
      const now = performance.now();
      time += (now - last) / 1000;
      last = now;
      if (useSettings.getState().graphics !== 'auto') return;
      frames++;
      if (time < 1) return;
      const fps = frames / time;
      frames = 0;
      time = 0;
      lowSec = fps < 45 ? lowSec + 1 : 0;
      highSec = fps > 58 ? highSec + 1 : 0;
      const q = useQuality.getState();
      if (q.autoChanges >= MAX_AUTO_CHANGES) return;
      if (lowSec >= 3 && q.preset !== 'low') {
        useQuality.setState({ preset: stepPreset(q.preset, -1), autoChanges: q.autoChanges + 1 });
        lowSec = 0;
      } else if (highSec >= 10 && q.preset !== 'high') {
        useQuality.setState({ preset: stepPreset(q.preset, 1), autoChanges: q.autoChanges + 1 });
        highSec = 0;
      }
    });
  }, []);
  return null;
}
