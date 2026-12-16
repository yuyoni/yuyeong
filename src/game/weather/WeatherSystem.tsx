'use client';
/**
 * 날씨 시스템: 1초마다 목표 날씨(결정적 랜덤 또는 고정)를 계산하고, 매 프레임 실제 값을 damp한다.
 * 파도 세트, 수면/하늘 uniform, 번개를 갱신한다. 비 파티클과 흐린 하늘 돔도 여기서 그린다.
 */
import { useEffect } from 'react';
import { damp, dampAngle } from '@/src/lib/math';
import { useSettings } from '@/src/store/settings';
import { ORDER, registerSystem } from '@/src/game/systems';
import { shared } from '@/src/game/shaders/uniforms';
import { player } from '@/src/game/player/playerState';
import { setWaveWeather } from '@/src/game/ocean/gerstner';
import { oceanWeather } from '@/src/game/ocean/oceanRuntime';
import { presetWeather, weatherAt } from '@/src/weather/randomWeather';
import { emitLightning, useWeatherUi, weatherState } from '@/src/weather/weatherState';
import { Rain } from './Rain';
import { OvercastDome } from './OvercastDome';

/** 실제 값이 목표를 따라가는 속도(1/s): /weather 전환이 약 8초에 걸쳐 부드럽게 */
const LAMBDA = 0.4;

export function WeatherSystem() {
  useEffect(() => {
    let acc = 999;
    let uiAcc = 0;
    let first = true;
    let nextFlash = 8 + Math.random() * 10;
    let flashT = -1;
    const cur = weatherState.current;
    const tgt = weatherState.target;

    return registerSystem(ORDER.tiles + 1.2, (dt) => {
      acc += dt;
      if (acc >= 1) {
        acc = 0;
        const mode = useSettings.getState().weather;
        const { lat, lon } = player.geo;
        if (mode === 'auto') weatherAt(lat, lon, Date.now(), tgt);
        else presetWeather(mode, lat, lon, tgt);
        if (first) {
          Object.assign(cur, tgt);
          first = false;
        }
      }
      cur.kind = tgt.kind;
      cur.hs = damp(cur.hs, tgt.hs, LAMBDA, dt);
      cur.period = damp(cur.period, tgt.period, LAMBDA, dt);
      cur.wind = damp(cur.wind, tgt.wind, LAMBDA, dt);
      cur.cloud = damp(cur.cloud, tgt.cloud, LAMBDA, dt);
      cur.rain = damp(cur.rain, tgt.rain, LAMBDA, dt);
      cur.storm = damp(cur.storm, tgt.storm, LAMBDA, dt);
      cur.waveDir = dampAngle(cur.waveDir, tgt.waveDir, LAMBDA * 0.5, dt);
      cur.windDir = dampAngle(cur.windDir, tgt.windDir, LAMBDA * 0.5, dt);

      setWaveWeather(cur);
      oceanWeather.wind = cur.wind;
      oceanWeather.windDir = cur.windDir;
      shared.uRain.value = cur.rain;
      shared.uCloud.value = cur.cloud;

      // 번개: 폭풍이면 10~30초 간격, 두 번 번쩍이는 엔벨로프 0.5초
      if (cur.storm > 0.5) {
        nextFlash -= dt;
        if (nextFlash <= 0) {
          nextFlash = 10 + Math.random() * 20;
          flashT = 0;
          emitLightning(1 + Math.random() * 2, 0.6 + Math.random() * 0.4);
        }
      }
      if (flashT >= 0) {
        flashT += dt;
        const a = Math.exp(-Math.pow((flashT - 0.05) / 0.04, 2));
        const b = Math.exp(-Math.pow((flashT - 0.25) / 0.07, 2)) * 0.8;
        weatherState.lightning = Math.max(a, b) * cur.storm;
        if (flashT > 0.6) {
          flashT = -1;
          weatherState.lightning = 0;
        }
      }
      shared.uLightning.value = weatherState.lightning;

      uiAcc += dt;
      if (uiAcc > 0.5) {
        uiAcc = 0;
        const ui = useWeatherUi.getState();
        const hs = Math.round(cur.hs * 10) / 10;
        const wind = Math.round(cur.wind);
        if (ui.kind !== cur.kind || ui.hs !== hs || ui.wind !== wind) useWeatherUi.setState({ kind: cur.kind, hs, wind });
      }
    });
  }, []);

  return (
    <>
      <OvercastDome />
      <Rain />
    </>
  );
}
