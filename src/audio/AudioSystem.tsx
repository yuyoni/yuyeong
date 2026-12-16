'use client';
/** 오디오 연동: 게임 상태 → params.ts → AudioEngine (20Hz), 이벤트 효과음, 볼륨, 탭 숨김 시 일시정지 */
import { useEffect } from 'react';
import { Vector3 } from 'three';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useSettings } from '@/src/store/settings';
import { player, playerFx, onLocalEmote, onPlayerEvent } from '@/src/game/player/playerState';
import { underwaterState } from '@/src/game/underwater/underwaterState';
import { cameraState } from '@/src/game/player/CameraRig';
import { skyState } from '@/src/game/sky/skyState';
import { onLightning, weatherState } from '@/src/weather/weatherState';
import { computeAudioParams, type AudioInput } from './params';
import { audio } from './AudioEngine';
import { ShoreBreakDetector, shoreStrengthTs } from '@/src/game/shaders/shoreline';
import { setFactor } from '@/src/weather/waveParams';
import { waveState } from '@/src/game/ocean/gerstner';
import { shared } from '@/src/game/shaders/uniforms';
import { engine } from '@/src/game/engine';
import { input as controlInput } from '@/src/input/state';
import { ASMR, coastPan } from './asmrParams';
import { controls } from '@/src/input/state';
import { swimEventsBetween, isSurfaceEvent, type SwimEvent } from './swim/events';
import { SWIM_AUDIO, lappingActive, swimIntensity } from './swim/swimParams';
import type { SwimFrame } from './swim/SwimAudio';

export function AudioSystem() {
  useEffect(() => {
    const input: AudioInput = {
      underwaterT: 0,
      depth: 0,
      coastUnits: 9999,
      speed: 0,
      sunHeight: 1,
      cruising: false,
      waveHs: 0.5,
      wind: 2,
      rain: 0,
    };
    const params = computeAudioParams(input);
    const shoreBreaks = new ShoreBreakDetector();
    // ASMR: lead초 앞의 위상을 미리 보고 밀려옴을 먼저 시작 → 쇄파 순간이 화면과 맞는다
    const shoreAhead = new ShoreBreakDetector();
    const grad = { x: 0, z: 0 };
    let acc = 0;
    // 헤엄 이벤트: 애니메이션 위상(직전 프레임 → 이번 프레임)이 지난 슬롯(swim/events.ts)
    let lastStroke: number = -1;
    let lastPhase = 0;
    const events: SwimEvent[] = [];
    const frame: SwimFrame = { underT: 0, speed: 0, cruising: false, fast: false, asmr: true, intensity: 1 };
    let nextExhale = 2;
    let nextLap = 3;
    const fwd = new Vector3();

    const offSys = registerSystem(ORDER.audio, (dt, state) => {
      const phase = playerFx.strokePhase;
      const stroke = player.stroke;
      if (stroke === lastStroke) {
        swimEventsBetween(stroke, lastPhase, phase, playerFx.strokeCount, events);
        if (events.length > 0) {
          const fast = controls.fast && !player.cruising;
          const k = swimIntensity(player.speed, fast);
          const under = underwaterState.blend > 0.5;
          for (const e of events) {
            // 수면 위/아래와 맞지 않는 세트의 이벤트는 건너뛴다(경계 크로스페이드는 SwimAudio가)
            if (isSurfaceEvent(e.type) === under && player.depth > 0.3) continue;
            audio.swimEvent(e, k, fast);
          }
        }
      }
      lastStroke = stroke;
      lastPhase = phase;

      // 수중 기포 "보글보글"(3~5초마다), 표류 정지 중 찰랑임(4~7초마다)
      const uw = underwaterState.blend;
      if (uw > 0.6) {
        nextExhale -= dt;
        if (nextExhale <= 0) {
          nextExhale = SWIM_AUDIO.exhaleMin + Math.random() * (SWIM_AUDIO.exhaleMax - SWIM_AUDIO.exhaleMin);
          audio.swim?.exhale();
        }
      }
      if (lappingActive(player.speed, uw, player.cruising) && player.depth < 1) {
        nextLap -= dt;
        if (nextLap <= 0) {
          nextLap = SWIM_AUDIO.lapMin + Math.random() * (SWIM_AUDIO.lapMax - SWIM_AUDIO.lapMin);
          if (audio.running) audio.swim?.lap();
        }
      }

      acc += dt;
      if (acc < 0.05) return;
      frame.underT = uw;
      frame.speed = player.speed;
      frame.cruising = player.cruising;
      frame.fast = controls.fast;
      frame.asmr = useSettings.getState().asmr;
      audio.swimUpdate(acc, frame);
      const cam = state.camera;
      cam.getWorldDirection(fwd);
      audio.setListener(cam.position.x, cam.position.y, cam.position.z, fwd.x, fwd.y, fwd.z);
      const step = acc;
      acc = 0;
      const w = weatherState.current;
      input.underwaterT = underwaterState.blend;
      input.depth = Math.max(0, cameraState.depth);
      input.coastUnits = player.sample.coastUnits;
      input.speed = player.speed;
      input.sunHeight = skyState.sunHeight;
      input.cruising = player.cruising;
      input.waveHs = w.hs;
      input.wind = w.wind;
      input.rain = w.rain;
      computeAudioParams(input, params);
      let pan = 0;
      if (input.coastUnits < 400) {
        engine.world.coastGradient(player.geo.lon, player.geo.lat, grad);
        pan = coastPan(controlInput.yaw, grad.x, grad.z);
      }
      audio.shoreUpdate(input.coastUnits, input.underwaterT, pan);
      audio.update(step, params);
      // 해안 쇄파음: 수면/해변 셰이더와 같은 위상(shoreline.ts)에서 파면이 부서지는 순간
      if (input.coastUnits < 400) {
        const px = player.pos.x + shared.uNoiseOffset.value.x;
        const pz = player.pos.z + shared.uNoiseOffset.value.y;
        const strength = shoreStrengthTs(setFactor(player.pos.x, player.pos.z, waveState.setPhase), shared.uMaxHeight.value);
        const hit = shoreBreaks.update(px, pz, shared.uTime.value, strength);
        if (hit > 0) audio.breakerHit(Math.min(1.3, 0.4 + hit));
        const ahead = shoreAhead.update(px, pz, shared.uTime.value + ASMR.lead, strength);
        if (ahead > 0) audio.shoreOffer(Math.min(1.3, 0.4 + ahead), ASMR.lead);
      }
    });

    const offEvt = onPlayerEvent((e) => {
      if (e === 'enterWater') audio.splash(1, true);
      else if (e === 'exitWater') {
        audio.splash(0.4);
        audio.breathe();
      } else if (e === 'splash') audio.splash(1.3);
      else if (e === 'jump') audio.splash(0.5);
    });
    const offEmote = onLocalEmote((k) => {
      if (k === 'bubbles') for (let i = 0; i < 10; i++) setTimeout(() => audio.bubble(0.1), i * 60);
      else audio.pop();
    });
    const timers = new Set<number>();
    const offLightning = onLightning((delay, power) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        audio.thunder(power);
      }, delay * 1000);
      timers.add(id);
    });

    const applyVol = () => {
      const s = useSettings.getState();
      audio.setVolumes(s.volMaster / 100, s.volAmbient / 100, s.volSfx / 100);
      audio.setAsmr(s.asmr);
    };
    applyVol();
    const offVol = useSettings.subscribe(
      (s) => [s.volMaster, s.volAmbient, s.volSfx, s.asmr].join(','),
      applyVol,
    );
    const onVis = () => {
      if (document.hidden) audio.suspend();
      else audio.resume();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      offSys();
      offEvt();
      offEmote();
      offLightning();
      offVol();
      timers.forEach((t) => clearTimeout(t));
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return null;
}
