/** 태양/하늘 상태(모듈 싱글톤). 셰이더 uniform은 shaders/uniforms.ts의 shared를 갱신 */
export const skyState = {
  /** 태양 고도(라디안) */
  elevation: 0.8,
  azimuth: 3,
  dir: { x: 0.3, y: 0.7, z: -0.5 },
  /** 0..1: 수면 위 태양 강도(밤 0) */
  sunIntensity: 1,
  /** 0..1: 1이면 밤 */
  night: 0,
  /** sin(고도)를 0..1로 클램프 */
  sunHeight: 0.7,
};
