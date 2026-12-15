'use client';

import { useEffect, useMemo } from 'react';
import { controls } from '@/src/input/state';
import { debugState } from '@/src/lib/debug';
import { clamp, damp, dampAngle } from '@/src/lib/math';
import { useGame } from '@/src/store/game';
import { engine, maybeRebase } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { EmoteFx } from '@/src/game/fx/EmoteFx';
import { ChatBubbles } from '@/src/game/fx/ChatBubbles';
import { SELF_ID } from '@/src/net/chat';
import { onLocalEmote, player, playerFx, triggerEmote } from './playerState';
import { Stroke } from './PlayerController';
import { createSwimmer } from './Swimmer';
import { appearanceFromSeed } from './appearance';
import { EMOTES, SwimAnimator } from './swimAnimation';

const faceState = { speed: 0, breathing: false, happy: false };

export function Player() {
  const profile = useGame((s) => s.profile);
  // 외형은 시드(profile.ap)로 고정, 색 변경은 아래 effect에서 반영
  const rig = useMemo(() => createSwimmer(appearanceFromSeed(profile.ap), profile.color), [profile.ap]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(), []);

  useEffect(() => rig.setColor(profile.color), [rig, profile.color]);
  useEffect(() => () => rig.dispose(), [rig]);

  useEffect(() => {
    let yaw = player.heading;
    let vPitch = 0;
    const offs = [
      registerSystem(ORDER.player, (dt) => {
        if (useGame.getState().screen !== 'playing') {
          // 시작/로딩 화면: 수면에 떠 있기만
          player.waveH = engine.waveHeightAt(player.pos.x, player.pos.z);
          player.pos.y = player.waveH - 0.25;
          player.stroke = Stroke.Tread;
          return;
        }
        player.speedMul = debugState.speedMul;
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
        maybeRebase(player.pos);
      }),
      registerSystem(ORDER.tiles, () => {
        const g = player.geo;
        if (player.cruising) {
          const v = player.vel;
          const len = Math.hypot(v.x, v.z) || 1;
          engine.world.stream(g.lon, g.lat, v.x / len, -v.z / len);
        } else engine.world.stream(g.lon, g.lat);
      }),
      registerSystem(ORDER.fx, (dt) => {
        const wrapped = anim.update(dt, player.stroke, player.speed);
        if (wrapped) playerFx.strokeCount++;
        playerFx.strokePhase = anim.phase - Math.floor(anim.phase);
        if (!anim.emote) playerFx.emote = null;
        rig.applyPose(anim.pose);
        // 표정: 수면에서 숨쉬기(입 "o"), 하트 이모트 때 웃는 눈, 그 외 3~6초마다 깜박임
        faceState.speed = player.speed;
        faceState.breathing = player.depth < 0.8 && !player.airborne && player.speed < 2.5 && Math.sin(engine.time * 1.3) > 0.55;
        faceState.happy = anim.emote === 'heart';
        rig.update(dt, faceState);

        // 진행 방향(yaw)과 속도 방향 피치를 부드럽게 따라간다
        yaw = dampAngle(yaw, player.heading, 12, dt); // 약 0.25초에 이동 방향으로
        const v = player.vel;
        const hs = Math.hypot(v.x, v.z);
        const moving = player.speed > 0.6 || player.airborne;
        const target = moving ? Math.atan2(v.y, Math.max(hs, 0.001)) : 0;
        vPitch = damp(vPitch, target, player.airborne ? 10 : 4, dt);
        const w = anim.weights;
        const jumpW = anim.emote === 'jump' || player.airborne ? 1 : 0;
        const horiz = clamp(w[Stroke.Dive] + w[Stroke.Freestyle] + w[Stroke.Cruise] + jumpW, 0, 1);
        rig.setBody(player.pos.x, player.pos.y, player.pos.z, yaw, vPitch * horiz);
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
      <primitive object={rig.root} />
      <EmoteFx anchor={rig.headTop} subscribe={onLocalEmote} />
      <ChatBubbles anchor={rig.headTop} id={SELF_ID} />
    </>
  );
}
