'use client';
/** 우주에서의 내 캐릭터: 바다와 같은 아바타(시드/수영복 색)를 무중력 자세로 띄운다 */
import { useEffect, useMemo } from 'react';
import { controls, input } from '@/src/input/state';
import { dampAngle, damp } from '@/src/lib/math';
import { lookKey as lookKeyOf, lookToAppearance } from '@/src/game/player/appearance';
import { Stroke } from '@/src/game/player/PlayerController';
import { onLocalEmote, triggerEmote, playerFx } from '@/src/game/player/playerState';
import { EmoteFx } from '@/src/game/fx/EmoteFx';
import { ChatBubbles } from '@/src/game/fx/ChatBubbles';
import { SELF_ID } from '@/src/net/chat';
import { pitchAdd, travelPitch } from '@/src/game/player/posture';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { EMOTES, SwimAnimator } from '@/src/game/player/swimAnimation';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { SPACE, altitudeOf, dirToGeo, unitsToKm } from './spaceMath';
import { returnToEarth } from './realm';
import { spaceFlight } from './flightState';
import { useSpaceHud } from './hudStore';
import { walkPose } from './walkPose';
import { spaceSfx } from './audio/spaceSfx';
import { LAYOUT, photoActive, photoT, rabbitRt, spotToWorld, usePhoto } from './moonRabbits/rabbitState';
import { applyPhotoPose } from './moonRabbits/photoPoses';
import { raceActive } from './mars/elonState';
import { rhythmActive } from './rhythm/rhythmUi';
import { groundName } from './SpaceClickTargets';
import { useMedal } from './rhythm/useMedal';
import { iAmTotalChampion, useRhythm } from './rhythm/rhythmStore';
import { engine } from '@/src/game/engine';
import { Matrix4, Quaternion, Vector3 } from 'three';

const faceState = { speed: 0, breathing: false, happy: false };
const subGeo = { lon: 0, lat: 0 };
const photoPos = { x: 0, y: 0, z: 0 };
const photoBasis = new Matrix4();
const photoQuat = new Quaternion();
const faceCam = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
const ax = [new Vector3(), new Vector3(), new Vector3()] as const;
const photoSmooth = new Quaternion();
const walkQuat = new Quaternion();
const yawQuat = new Quaternion();
const Y_AXIS = new Vector3(0, 1, 0);

export function SpacePlayer() {
  const profile = useGame((s) => s.profile);
  // 바다(Player.tsx)와 같이 명시적 외형(profile.look) 사용
  const lookKey = lookKeyOf(profile.look);
  const rig = useMemo(() => createSwimmer(lookToAppearance(profile.look), profile.color), [lookKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(Stroke.Float), []);
  useEffect(() => rig.setColor(profile.color), [rig, profile.color]);
  // 리듬 행성 1등이면 금메달
  useMedal(rig, useRhythm(iAmTotalChampion));
  // rig.dispose()(= removeFromParent)를 effect cleanup에서 부르지 않는다: StrictMode의 가짜 언마운트 때
  // 씬에서 빠진 채 다시 붙지 않아 캐릭터가 사라졌다. <primitive>가 언마운트 때 알아서 떼어 낸다.
  useEffect(() => {
    const ctrl = spaceFlight.ctrl;
    // 첫 몸 방향: 카메라가 바라보는 쪽(발사 때는 동쪽)
    let yaw = input.yaw;
    let vPitch = 0;
    let hudAcc = 0;
    let wasPhoto = false;
    let wasWalk = false;
    let moonSeen = false;
    let marsSeen = false;
    const offs = [
      registerSystem(ORDER.player, (dt) => {
        // 달토끼와 사진: 조작을 멈추고 토끼 사이 자리로 부드럽게 이동
        if (photoActive()) {
          spotToWorld(rabbitRt.spot, LAYOUT.player.x, LAYOUT.player.y, LAYOUT.player.z, photoPos);
          const k = 1 - Math.exp(-6 * dt);
          ctrl.pos.x += (photoPos.x - ctrl.pos.x) * k;
          ctrl.pos.y += (photoPos.y - ctrl.pos.y) * k;
          ctrl.pos.z += (photoPos.z - ctrl.pos.z) * k;
          ctrl.vel.x = ctrl.vel.y = ctrl.vel.z = 0;
          ctrl.speed = 0;
          return;
        }
        // 테슬라 레이스 중엔 그 자리에 멈춰 있는다(키 입력은 레이스 화면이 쓴다)
        if (raceActive() || rhythmActive()) {
          ctrl.vel.x = ctrl.vel.y = ctrl.vel.z = 0;
          ctrl.speed = 0;
          ctrl.cruising = ctrl.sprinting = false;
          return;
        }
        ctrl.update(dt, controls);
        for (const e of ctrl.events) {
          const toast = useGame.getState().pushToast;
          if (e === 'autoArrive' && ctrl.autopilot) toast({ title: `${groundName(ctrl.autopilot.target)}에 도착! 내려앉는 중`, key: 'autopilot', ttl: 2500 });
          else if (e === 'autoCancel') toast({ title: '자동 돌진을 멈췄어요', key: 'autopilot', ttl: 2000 });
          else if (e === 'cruiseOn') toast({ title: '🚀 돌진!', sub: 'Q나 S로 멈춰요', key: 'space-cruise', ttl: 2200 });
          else if (e === 'cruiseMoon') toast({ title: '🌙 달이 가까워서 돌진을 멈췄어요', key: 'space-cruise-moon', ttl: 2500 });
          else if (e === 'cruiseRhythm') toast({ title: '🎵 리듬 행성이 가까워서 돌진을 멈췄어요', key: 'space-cruise-rhythm', ttl: 2500 });
          else if (e === 'cruiseWakppu') toast({ title: '🫧 왁뿌 행성이 가까워서 돌진을 멈췄어요', key: 'space-cruise-wakppu', ttl: 2500 });
          else if (e === 'cruiseMars') toast({ title: '🔴 화성이 가까워서 돌진을 멈췄어요', key: 'space-cruise-mars', ttl: 2500 });
          else if (e === 'land' && ctrl.ground !== 'wakppu')
            toast({
              title: ctrl.ground === 'mars' ? '🔴 화성에 내려왔어요!' : ctrl.ground === 'rhythm' ? '🎵 리듬 행성에 내려왔어요!' : '🌙 달에 내려왔어요!',
              sub: 'WASD 걷기 · Space 점프 · Space 꾹 누르면 다시 우주로',
              key: 'moon-land',
              ttl: 4500,
            });
          else if (e === 'sprintOn') toast({ title: ctrl.ground === 'mars' ? '🏃 화성 위를 질주!' : '🐇 달 위를 질주!', sub: 'Q나 S로 멈춰요', key: 'moon-sprint', ttl: 2000 });
          else if (e === 'liftoff') toast({ title: '🌌 다시 우주 유영!', key: 'moon-liftoff', ttl: 2000 });
          // 왁뿌 행성 발소리는 빠지직(WakppuPlanet)이 대신한다
          if (e === 'step' && ctrl.walking && ctrl.ground === 'wakppu') continue;
          spaceSfx.emit(e);
        }
        // 이모트(1~4). 돌고래 점프는 물 위 전용이라 건너뛴다
        if (controls.emote > 0) {
          const kind = EMOTES[controls.emote - 1];
          if (kind !== 'jump') triggerEmote(kind);
        }
        // 대기권 진입: 지구 가까이 내려오면 그 아래 바다로
        if (!spaceFlight.busy && ctrl.altitude < SPACE.reenterAlt) {
          useGame.getState().pushToast({ title: '🌍 대기권에 진입해요', key: 'reenter', ttl: 2500 });
          void returnToEarth();
        }
      }),
      registerSystem(ORDER.fx, (dt) => {
        const v = ctrl.vel;
        const photo = photoActive();
        const walking = ctrl.walking && !photo;
        const moving = ctrl.speed > 1.2;
        // 사진 땐 똑바로 선 자세(입영)
        // 돌진 중엔 바다의 물살 타기 자세(슈퍼맨)
        const stroke = photo || walking ? Stroke.Tread : ctrl.cruising ? Stroke.Cruise : moving ? Stroke.Dive : Stroke.Float;
        anim.update(dt, stroke, ctrl.cruising ? 9 : ctrl.speed * 0.18);
        if (photo) {
          // 사진: 선 자세 + 고른 포즈(photoPoses.ts)
          applyPhotoPose(anim.pose, usePhoto.getState().pose, photoT());
        } else if (walking) {
          walkPose(ctrl.stride, ctrl.speed, Math.min(1, ctrl.hop / 0.6), engine.time, anim.pose);
        }
        if (!anim.emote) playerFx.emote = null;
        rig.applyPose(anim.pose);
        faceState.speed = ctrl.speed * 0.2;
        faceState.breathing = false;
        faceState.happy = anim.emote === 'heart';
        rig.update(dt, faceState);
        // 진행 방향으로 몸을 눕힌다(수평 기준 ±80°). 정지하면 마지막 방향을 유지한 채 둥둥
        if (Math.hypot(v.x, v.z) > 0.3) yaw = dampAngle(yaw, Math.atan2(-v.x, -v.z), 8, dt);
        vPitch = damp(vPitch, travelPitch(v.x, v.y, v.z, moving), 4, dt);
        const add = pitchAdd(anim.weights, vPitch, false);
        rig.setBody(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z, yaw, add, dt);
        if (walking) {
          // 달 표면 법선으로 서서 걷는 방향을 본다
          const f = ctrl.frame;
          photoBasis.makeBasis(ax[0].set(f.r.x, f.r.y, f.r.z), ax[1].set(f.n.x, f.n.y, f.n.z), ax[2].set(f.b.x, f.b.y, f.b.z));
          walkQuat.setFromRotationMatrix(photoBasis).multiply(yawQuat.setFromAxisAngle(Y_AXIS, ctrl.walkYaw));
          if (!wasWalk) photoSmooth.copy(rig.root.quaternion);
          photoSmooth.slerp(walkQuat, 1 - Math.exp(-10 * dt));
          rig.root.quaternion.copy(photoSmooth);
        }
        wasWalk = walking;
        if (photo) {
          // 달 표면 기준으로 서서 카메라(토끼 앞쪽)를 본다
          const sp = rabbitRt.spot;
          photoBasis.makeBasis(ax[0].set(sp.right.x, sp.right.y, sp.right.z), ax[1].set(sp.up.x, sp.up.y, sp.up.z), ax[2].set(sp.fwd.x, sp.fwd.y, sp.fwd.z));
          photoQuat.setFromRotationMatrix(photoBasis).multiply(faceCam);
          // setBody의 slerp와 섞이지 않게 자체 보간 값을 덮어쓴다
          if (!wasPhoto) photoSmooth.copy(rig.root.quaternion);
          photoSmooth.slerp(photoQuat, 1 - Math.exp(-8 * dt));
          rig.root.quaternion.copy(photoSmooth);
        }
        wasPhoto = photo;
        // 네트워크 송신용
        // 걷는 중엔 지역 yaw(원격이 달 표면 기준으로 세운다)
        spaceFlight.yaw = walking ? ctrl.walkYaw : yaw;
        spaceFlight.pitch = vPitch;
        spaceFlight.stroke = walking ? Stroke.Tread : stroke;
      }),
      // HUD(초당 5회): 고도, 속도, 바로 아래 지점, 달 접근 안내
      registerSystem(ORDER.hud, (dt) => {
        hudAcc += dt;
        if (hudAcc < 0.2) return;
        hudAcc = 0;
        dirToGeo(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z, subGeo);
        const m = ctrl.moon;
        const moonAlt = Math.hypot(ctrl.pos.x - m.x, ctrl.pos.y - m.y, ctrl.pos.z - m.z) - SPACE.moonR;
        const marsAlt = ctrl.gap('mars');
        useSpaceHud.setState({
          altKm: Math.max(0, Math.round(unitsToKm(altitudeOf(ctrl.pos)))),
          speedKps: Math.round(unitsToKm(ctrl.speed)),
          lat: subGeo.lat,
          lon: subGeo.lon,
          nearEarth: ctrl.altitude < SPACE.reenterAlt * 4,
          walkOn: ctrl.walking ? ctrl.ground : null,
          cruising: ctrl.cruising,
          autoTarget: ctrl.autopilot ? ctrl.autopilot.target : null,
          sprinting: ctrl.sprinting,
        });
        if (moonAlt < 220 && !moonSeen) {
          moonSeen = true;
          useGame.getState().pushToast({ title: '🌙 달에 가까워졌어요', key: 'moon', ttl: 3500 });
        } else if (moonAlt > 600) moonSeen = false;
        if (marsAlt < 260 && !marsSeen) {
          marsSeen = true;
          useGame.getState().pushToast({ title: '🔴 화성에 가까워졌어요', sub: '지구 쪽 면에 일론 머스크가 있어요', key: 'mars', ttl: 3500 });
        } else if (marsAlt > 700) marsSeen = false;
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [rig, anim]);
  // 이모트: 키보드(1~4)·모바일 버튼 모두 triggerEmote → onLocalEmote로 온다. 돌고래 점프는 물 위 전용
  useEffect(
    () =>
      onLocalEmote((kind) => {
        if (kind !== 'jump') anim.playEmote(kind);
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
