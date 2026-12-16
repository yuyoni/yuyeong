'use client';

import { useEffect, useMemo } from 'react';
import { controls } from '@/src/input/state';
import { debugState } from '@/src/lib/debug';
import { damp, dampAngle } from '@/src/lib/math';
import { useGame } from '@/src/store/game';
import { useSettings } from '@/src/store/settings';
import { weatherState } from '@/src/weather/weatherState';
import { engine, maybeRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { EmoteFx } from '@/src/game/fx/EmoteFx';
import { ChatBubbles } from '@/src/game/fx/ChatBubbles';
import { SELF_ID } from '@/src/net/chat';
import { onLocalEmote, player, playerFx, triggerEmote } from './playerState';
import { Stroke } from './PlayerController';
import { createSwimmer } from './Swimmer';
import { lookKey as lookKeyOf, lookToAppearance } from './appearance';
import { EMOTES, P, SwimAnimator } from './swimAnimation';
import { POSTURE, pitchAdd, travelPitch } from './posture';
import { skyWeather } from '@/src/game/sky/skyWeather';
import { skyIsland } from '@/src/game/sky/islandState';
import { useRealm } from '@/src/space/flightState';

const faceState = { speed: 0, breathing: false, happy: false };

export function Player() {
  const inSpace = useRealm((s) => s.realm === 'space');
  const profile = useGame((s) => s.profile);
  // 외형(profile.look)이 바뀌면 다시 만들고, 색 변경은 아래 effect에서 반영
  const lookKey = lookKeyOf(profile.look);
  const rig = useMemo(() => createSwimmer(lookToAppearance(profile.look), profile.color), [lookKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(), []);

  useEffect(() => rig.setColor(profile.color), [rig, profile.color]);
  useEffect(() => () => rig.dispose(), [rig]);

  useEffect(() => {
    let yaw = player.heading;
    let vPitch = 0;
    const offs = [
      registerSystem(ORDER.player, (dt) => {
        if (useRealm.getState().realm === 'space') return;
        if (useGame.getState().screen !== 'playing') {
          // 시작/로딩 화면: 수면에 떠 있기만
          player.waveH = engine.waveHeightAt(player.pos.x, player.pos.z);
          player.pos.y = player.waveH - 0.25;
          player.stroke = Stroke.Tread;
          return;
        }
        player.speedMul = debugState.speedMul;
        // 표류 입력: 현재 날씨(목표로 90초 블렌드 + damp된 값이라 날씨 전환 때 표류도 같이 천천히 바뀐다)
        const w = weatherState.current;
        const di = player.driftIn;
        const flightWeather = player.skyMode ? skyWeather : w;
        di.wind = flightWeather.wind;
        di.windDir = flightWeather.windDir;
        di.waveDir = flightWeather.waveDir;
        di.period = flightWeather.period;
        player.driftEnabled = useSettings.getState().drift && debugState.holdDepth === null;
        player.update(dt, controls, engine.world, engine.waveHeightAt);
        // 디버그 ?depth=: 깊이 고정(시각 검증용)
        const hold = debugState.holdDepth;
        if (hold !== null) {
          const floorY = player.sample.seabedY + 1.5;
          player.pos.y = hold === 'bottom' ? floorY : Math.max(floorY, player.waveH - hold);
          player.vel.y = 0;
        }
        if (controls.emote > 0) triggerEmote(EMOTES[controls.emote - 1]);
      }),
      registerSystem(ORDER.rebase, () => {
        if (useRealm.getState().realm === 'space') return;
        maybeRebase(player.pos);
      }),
      registerSystem(ORDER.tiles, () => {
        if (useRealm.getState().realm === 'space') return;
        const g = player.geo;
        if (player.cruising) {
          const v = player.vel;
          const len = Math.hypot(v.x, v.z) || 1;
          engine.world.stream(g.lon, g.lat, v.x / len, -v.z / len);
        } else engine.world.stream(g.lon, g.lat);
      }),
      registerSystem(ORDER.fx, (dt) => {
        if (useRealm.getState().realm === 'space') return;
        const wrapped = anim.update(dt, player.stroke, player.speed);
        if (wrapped) playerFx.strokeCount++;
        playerFx.strokePhase = anim.phase - Math.floor(anim.phase);
        if (!anim.emote) playerFx.emote = null;
        if (player.skyMode && skyIsland.grounded && !anim.emote) {
          const running = controls.fast;
          const cadence = running ? 12.5 : 7;
          const step = player.speed > 0.8 ? Math.sin(engine.time * cadence) : 0;
          const stride = running ? 0.62 : 0.34;
          const armSwing = running ? 0.3 : 0.16;
          anim.pose[P.bodyPitch] = running ? -0.07 : -0.025;
          anim.pose[P.rootY] = running ? (1 - Math.cos(engine.time * cadence * 2)) * 0.018 : 0;
          anim.pose[P.spine] = step * (running ? 0.035 : 0.018);
          anim.pose[P.shLx] = 0.38 + step * armSwing;
          anim.pose[P.shRx] = 0.38 - step * armSwing;
          anim.pose[P.shLspread] = 0.12;
          anim.pose[P.shRspread] = 0.12;
          anim.pose[P.elL] = 0.08;
          anim.pose[P.elR] = 0.08;
          anim.pose[P.hipL] = step * stride;
          anim.pose[P.hipR] = -step * stride;
          anim.pose[P.knL] = 0.08 + Math.max(0, -step) * stride * 0.72;
          anim.pose[P.knR] = 0.08 + Math.max(0, step) * stride * 0.72;
          anim.pose[P.ankle] = 0.05;
        } else if (player.skyMode && !anim.emote) {
          // Keep the arms wide like wings and sweep them through a smooth, powerful beat.
          const beat = engine.time * (Math.PI * 2 / 1.2);
          const flap = Math.sin(beat) + 0.08 * Math.sin(beat * 2 - 0.4);
          const effort = 0.8 + Math.min(1, player.speed / 12) * 0.2;
          // Negative spread rotates each shoulder away from the torso on this rig.
          anim.pose[P.shLspread] = -1.08;
          anim.pose[P.shRspread] = -1.08;
          anim.pose[P.shLx] = Math.PI + flap * 0.38 * effort;
          anim.pose[P.shRx] = Math.PI + flap * 0.38 * effort;
          const downstroke = Math.max(0, Math.sin(beat - 0.35));
          anim.pose[P.elL] = 0.08 + downstroke * 0.035;
          anim.pose[P.elR] = 0.08 + downstroke * 0.035;
          anim.pose[P.spine] += Math.sin(beat - 0.35) * 0.035;
          anim.pose[P.rootY] += (1 - Math.cos(beat * 2)) * 0.012;
        }
        rig.applyPose(anim.pose);
        // 표정: 수면에서 숨쉬기(입 "o"), 하트 이모트 때 웃는 눈, 그 외 3~6초마다 깜박임
        faceState.speed = player.speed;
        faceState.breathing = player.depth < 0.8 && !player.airborne && player.speed < 2.5 && Math.sin(engine.time * 1.3) > 0.55;
        faceState.happy = anim.emote === 'heart';
        rig.update(dt, faceState);

        // 진행 방향(yaw)과 속도 방향 피치를 부드럽게 따라간다
        yaw = dampAngle(yaw, player.heading, 12, dt); // 약 0.25초에 이동 방향으로
        // 몸 피치 = 이동 방향 피치(수평 기준 ±80°), 수평 영법 가중치만큼(posture.ts). 방향은 0.4초 slerp
        const v = player.vel;
        const moving = player.speed > POSTURE.moveSpeed || player.airborne;
        vPitch = damp(vPitch, travelPitch(v.x, v.y, v.z, moving), player.airborne ? 10 : 4, dt);
        const add = pitchAdd(anim.weights, vPitch, anim.emote === 'jump' || player.airborne);
        rig.setBody(player.pos.x, player.pos.y, player.pos.z, yaw, add, dt);
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [rig, anim]);

  useEffect(
    () =>
      onLocalEmote((kind) => {
        anim.playEmote(kind);
      }),
    [anim],
  );

  return (
    <>
      <group visible={!inSpace}>
        <primitive object={rig.root} />
        <EmoteFx anchor={rig.headTop} subscribe={onLocalEmote} />
        <ChatBubbles anchor={rig.headTop} id={SELF_ID} />
      </group>
    </>
  );
}
