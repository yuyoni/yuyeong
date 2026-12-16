'use client';
/**
 * 원격 플레이어(06 문서 7절): 180ms 지연 보간 → 로컬 좌표, 가까운 24명만 렌더(0.5초마다 거리 정렬),
 * 400u 밖은 숨김, 80u 밖은 이름표 숨김. 내 아바타와 같은 Swimmer 모델·영법 애니메이션·자세 규칙,
 * 닉네임 태그, 말풍선, 이모트, 헤엄 소리(HRTF 위치 오디오, −6dB, 가까운 4명).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import type { Group } from 'three';
import { NET } from '@/src/lib/constants';
import { damp, dampAngle } from '@/src/lib/math';
import { engine } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { player } from '@/src/game/player/playerState';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { appearanceFromAp } from '@/src/game/player/appearance';
import { SwimAnimator, type EmoteKind } from '@/src/game/player/swimAnimation';
import { POSTURE, pitchAdd, travelPitch } from '@/src/game/player/posture';
import type { Stroke } from '@/src/game/player/PlayerController';
import { EmoteFx } from '@/src/game/fx/EmoteFx';
import { ChatBubbles } from '@/src/game/fx/ChatBubbles';
import { bubbleApi } from '@/src/game/underwater/Bubbles';
import { geoToLocal, localDistance } from '@/src/world/geo';
import { net } from '@/src/net/NetClient';
import { INTERP, createSample } from '@/src/net/interpolation';
import { pickVisible } from '@/src/net/pickVisible';
import { audio } from '@/src/audio/AudioEngine';
import { swimEventsBetween, type SwimEvent } from '@/src/audio/swim/events';
import { swimIntensity } from '@/src/audio/swim/swimParams';
import type { SwimAudio } from '@/src/audio/swim/SwimAudio';

/** 닉네임 태그 높이(px): 말풍선은 그 위 4px */
const TAG_PX = 22;
const VOICE = { max: 4, near: 25, far: 35 } as const;
/** 외형 교체 전환의 절반(초): 작아지기 0.15 + 커지기 0.15 */
const SWAP_HALF = 0.15;
let activeVoices = 0;

export function RemotePlayers() {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    let acc = 0;
    let key = '';
    return registerSystem(ORDER.peers - 0.1, (dt) => {
      acc += dt;
      if (acc < 0.5) return;
      acc = 0;
      const cands: { id: string; dist: number }[] = [];
      for (const p of net.store.peers.values()) {
        const s = p.snaps.last;
        if (!s) continue; // hello만 온 피어는 위치가 생길 때까지 대기
        cands.push({ id: p.id, dist: localDistance(player.geo, s) });
      }
      const next = pickVisible(cands);
      const k = next.join(',');
      if (k !== key) {
        key = k;
        setIds(next);
      }
    });
  }, []);

  return (
    <>
      {ids.map((id) => (
        <RemoteAvatar key={id} id={id} />
      ))}
    </>
  );
}

function RemoteAvatar({ id }: { id: string }) {
  const peer = net.store.peers.get(id);
  const [look, setLook] = useState(() => ({ ap: peer?.ap ?? 0, color: peer?.color ?? '#5FD4D6', name: peer?.name ?? '…', hello: peer?.hasHello ?? false }));
  const rig = useMemo(() => createSwimmer(appearanceFromAp(look.ap), look.color), [look.ap]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(), []);
  const tagGroup = useRef<Group>(null);
  const tagEl = useRef<HTMLDivElement>(null);
  /** 외형 교체 전환(0.3초): 1 = 이전 모습 작아지기, 2 = 새 모습 커지기 */
  const swap = useRef({ phase: 0, t: 0 });

  useEffect(() => rig.setColor(look.color), [rig, look.color]);
  useEffect(() => () => rig.dispose(), [rig]);

  // 이모트: 이 피어 것만
  const subscribe = useMemo(
    () => (cb: (k: EmoteKind) => void) =>
      net.onRemoteEmote((pid, k) => {
        if (pid !== id) return;
        anim.playEmote(k);
        cb(k);
      }),
    [id, anim],
  );

  useEffect(() => {
    const sample = createSample();
    const loc = { x: 0, z: 0 };
    let yaw = 0;
    let vPitch = 0;
    let lastPhase = 0;
    let lastStroke = -1;
    let voice: { swim: SwimAudio; panner: PannerNode; dispose: () => void } | null = null;
    const evs: SwimEvent[] = [];
    const face = { speed: 0, breathing: false, happy: false };
    let lookAcc = 0;
    let first = true;
    const apNow = look.ap;
    const helloNow = look.hello;

    const off = registerSystem(ORDER.peers, (dt) => {
      const p = net.store.peers.get(id);
      if (!p || !p.snaps.sample(performance.now() - INTERP.delayMs, sample)) {
        rig.root.visible = false;
        return;
      }
      // 외형이 바뀌면 0.3초 전환(작아졌다 새 모습으로 커지기 + 거품). 이름·색은 초당 4회만 React에 반영
      const sw = swap.current;
      if (sw.phase === 0 && p.ap !== apNow && !helloNow) {
        // hello 전 기본 외형 → 첫 hello: 전환 없이 바로
        setLook({ ap: p.ap, color: p.color, name: p.name, hello: p.hasHello });
      } else if (sw.phase === 0 && p.ap !== apNow) {
        sw.phase = 1;
        sw.t = 0;
        geoToLocal(sample, engine.origin, loc);
        bubbleApi.burst(loc.x, sample.y + 0.6, loc.z, 14);
      }
      if (sw.phase === 1) {
        sw.t += dt;
        if (sw.t >= SWAP_HALF) {
          sw.phase = 2;
          sw.t = 0;
          setLook({ ap: p.ap, color: p.color, name: p.name, hello: p.hasHello });
        }
      } else if (sw.phase === 2) {
        sw.t += dt;
        if (sw.t >= SWAP_HALF) sw.phase = 0;
      }
      lookAcc += dt;
      if (lookAcc > 0.25 && sw.phase === 0) {
        lookAcc = 0;
        setLook((l) => (l.color === p.color && l.name === p.name && l.hello === p.hasHello ? l : { ap: l.ap, color: p.color, name: p.name, hello: p.hasHello }));
      }
      geoToLocal(sample, engine.origin, loc);
      const dx = loc.x - player.pos.x;
      const dz = loc.z - player.pos.z;
      const dist = Math.hypot(dx, sample.y - player.pos.y, dz);
      rig.root.visible = dist <= NET.cullDist;
      if (sample.jumped) bubbleApi.burst(loc.x, sample.y, loc.z, 16);

      const speed = Math.hypot(sample.vx, sample.vy, sample.vz);
      const stroke = sample.stroke as Stroke;
      anim.update(dt, stroke, speed);
      rig.applyPose(anim.pose);
      face.speed = speed;
      face.happy = anim.emote === 'heart';
      rig.update(dt, face);
      yaw = first ? sample.yaw : dampAngle(yaw, sample.yaw, 12, dt);
      const moving = speed > POSTURE.moveSpeed;
      vPitch = first ? 0 : damp(vPitch, travelPitch(sample.vx, sample.vy, sample.vz, moving), 4, dt);
      first = false;
      rig.setBody(loc.x, sample.y, loc.z, yaw, pitchAdd(anim.weights, vPitch, anim.emote === 'jump'), dt);
      const k = sw.phase === 1 ? 1 - sw.t / SWAP_HALF : sw.phase === 2 ? sw.t / SWAP_HALF : 1;
      rig.root.scale.setScalar(Math.max(0.001, k * k * (3 - 2 * k)));

      // 이름표: 80u 밖 숨김
      const tg = tagGroup.current;
      if (tg) {
        rig.headTop.getWorldPosition(tg.position);
        tg.position.y += 0.23;
      }
      const el = tagEl.current;
      if (el) {
        const want = dist <= NET.tagHideDist ? '' : 'none';
        if (el.style.display !== want) el.style.display = want;
      }

      // 헤엄 소리: 가까운 4명까지 HRTF 위치 오디오
      if (!voice && dist < VOICE.near && activeVoices < VOICE.max && audio.running) {
        voice = audio.createRemoteSwim();
        if (voice) activeVoices++;
      } else if (voice && dist > VOICE.far) {
        voice.dispose();
        voice = null;
        activeVoices--;
      }
      const ph = anim.phase - Math.floor(anim.phase);
      if (voice) {
        const t = audio.ctx?.currentTime ?? 0;
        voice.panner.positionX.setTargetAtTime(loc.x, t, 0.05);
        voice.panner.positionY.setTargetAtTime(sample.y, t, 0.05);
        voice.panner.positionZ.setTargetAtTime(loc.z, t, 0.05);
        if (stroke === lastStroke) {
          swimEventsBetween(stroke, lastPhase, ph, anim.cycles, evs);
          const under = sample.y < -1;
          for (const e of evs) {
            const surf = e.type !== 'uwPull' && e.type !== 'uwKick';
            if (surf === under) continue;
            voice.swim.play(e, swimIntensity(speed, speed > 9), speed > 9);
          }
        }
        voice.swim.update(dt, { underT: sample.y < -1 ? 1 : 0, speed, cruising: stroke === 4, fast: speed > 9, asmr: true, intensity: 1 });
      }
      lastStroke = stroke;
      lastPhase = ph;
    });
    return () => {
      off();
      if (voice) {
        voice.dispose();
        activeVoices--;
      }
    };
  }, [id, rig, anim, look.ap, look.hello]);

  return (
    <>
      <primitive object={rig.root} />
      <group ref={tagGroup}>
        <Html zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={tagEl} className="name-tag">
            <span className="name-tag-dot" style={{ background: look.color }} />
            {look.name}
          </div>
        </Html>
      </group>
      <EmoteFx anchor={rig.headTop} subscribe={subscribe} />
      <ChatBubbles anchor={rig.headTop} id={id} tagPx={TAG_PX} />
    </>
  );
}
