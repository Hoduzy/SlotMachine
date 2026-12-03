// ─────────────────────────────────────────────────────────────
//  PS1 스타일 렌더 파이프라인
//   1) 장면을 저해상도(짧은 변 360px → 가로 480x360 정도) 렌더 타깃에 그림 (정점 스내핑)
//   2) 전체 화면 쿼드: nearest 확대 + 16색 팔레트 + 4x4 Bayer 디더링 + 노이즈 + 비네팅
//
//  렌더 타깃의 알파 채널을 3단계 마커로 쓴다.
//    1.0  일반 픽셀      → 팔레트 변환 + 디더링
//    0.5  "화면 요소"    → 일반과 같이 팔레트·디더링을 거치되, 최대 밝기를 LED 글자의 60% 로 제한
//    0.0  "글자 획"      → LED/ATM 숫자, 버튼 라벨의 글자 획 픽셀만. 팔레트·디더링 제외 + 약한 글로우
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { LED_ON } from './led.js';

// 칙칙한 녹회색 / 어두운 갈색 / 탁한 적갈색 + 강조색(LED 주황, 레버·버튼 빨강)
export const PALETTE = [
  '#0a0b09', '#171a14', '#252a20', '#363d2f', '#4d5543', '#6a725c', '#8d937b', '#b9b9a0',
  '#1d150f', '#36281b', '#55412d', '#7a6145',
  '#46201a', '#6e3326',
  '#ff8a1e', '#cc2a1d',
];
export const LOW_SHORT_SIDE = 360;   // 가로 화면: 높이 360, 세로 화면: 폭 360
export const LOW_MAX = 720;
export const FLAG_CAP = 0.5;        // 화면 요소 마커 (밝기 제한)
export const CAP_RATIO = 0.6;       // 화면 요소 최대 밝기 = LED 글자 밝기의 60%
export const ROOM_CAP_RATIO = 0.9;  // 그 외 모든 픽셀 최대 밝기 = LED 글자 밝기의 90%
export const EXPOSURE = 0.85;       // 전체 노출 (일반 픽셀)

const snap = { value: new THREE.Vector2(240, 180) };

/** 기존 머티리얼에 정점 스내핑(폴리곤 떨림) 주입 */
export const STAGE_BYPASS = { value: 0 };           // 연출 2단계~: stage 머티리얼(슬롯머신 앞판)이 팔레트·디더링을 건너뛴다
export const setStageBypass = v => { STAGE_BYPASS.value = v ? 1 : 0; };

export function ps1ify(material, flag = 1, noSnap = false, stage = false) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uSnap = snap;
    if (!noSnap) shader.vertexShader = 'uniform vec2 uSnap;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 sp = gl_Position;
        sp.xyz /= sp.w;
        sp.xy = floor(sp.xy * uSnap + 0.5) / uSnap;
        sp.xyz *= sp.w;
        gl_Position = sp;
      }`);
    // 알파 마커 기록 (flag != 1 이면 불투명 픽셀의 알파를 마커 값으로 덮어씀)
    if (stage) shader.uniforms.uStageBypass = STAGE_BYPASS;
    if (flag !== 1 || stage) shader.fragmentShader = (stage ? 'uniform float uStageBypass;\n' : '') + shader.fragmentShader.replace(
      '#include <dithering_fragment>', `#include <dithering_fragment>\n  gl_FragColor.a = ${stage ? 'uStageBypass > 0.5 ? 0.0 : ' : ''}${flag.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => 'ps1-' + material.type + '-' + flag + (noSnap ? '-ns' : '') + (stage ? '-st' : '');
  return material;
}

/** PS1 머티리얼 팩토리 (조명 받는 일반 오브젝트용) */
export function mat(o = {}) {
  const opts = {
    map: o.map || null,
    color: o.color ?? 0xffffff,
    transparent: !!o.transparent,
    side: o.side ?? THREE.FrontSide,
    alphaTest: o.alphaTest ?? 0,
    depthWrite: o.depthWrite ?? true,
  };
  const m = o.basic ? new THREE.MeshBasicMaterial(opts)
    : new THREE.MeshLambertMaterial({ ...opts, emissive: o.emissive ?? 0x000000, emissiveMap: o.emissiveMap || null });
  if (o.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; }
  return ps1ify(m, o.flag ?? 1, !!o.noSnap, !!o.stage);
}

// ── 글자 획 머티리얼 (screenMat) ─────────────────────────────
// 조명 영향 없음(텍스처 색 그대로), 정점 스내핑은 동일하게 적용, 알파 0 을 기록.
// 투명 픽셀은 버리므로 "글자 획 픽셀"만 남는다. (배경은 별도 레이어로 일반 파이프라인)
const SCREEN_VERT = /* glsl */`
uniform vec2 uSnap;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  p.xyz /= p.w;
  p.xy = floor(p.xy * uSnap + 0.5) / uSnap;
  p.xyz *= p.w;
  gl_Position = p;
}`;
const SCREEN_FRAG = /* glsl */`
uniform sampler2D map;
uniform float uGain;
uniform float uCut;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(map, vUv);
  if (uCut > 0.5 && t.a < 0.5) discard;
  gl_FragColor = vec4(t.rgb * uGain, 0.0);   // a = 0  ⇒ screen 픽셀
}`;

/**
 * @param map   CanvasTexture (NearestFilter)
 * @param cut   true 면 투명 픽셀 버림 (아이콘용)
 * @param gain  밝기 배수
 */
export function screenMat(map, { cut = false, gain = 1, side = THREE.FrontSide, snapOff = false } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uSnap: snapOff ? { value: new THREE.Vector2(16384, 16384) } : snap, uGain: { value: gain }, uCut: { value: cut ? 1 : 0 } },
    vertexShader: SCREEN_VERT,
    fragmentShader: SCREEN_FRAG,
    blending: THREE.NoBlending,
    transparent: false,
    depthWrite: true,
    side,
  });
  m.userData.isScreen = true;
  return m;
}

function hexToVec3(h) {
  const n = parseInt(h.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const POST_FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uPal[16];
uniform vec3 uTint;
uniform float uTintAmt;
uniform float uFade;
uniform float uNoise;
uniform float uPalLuma[16];
uniform float uCap;
uniform float uRoomCap;
uniform float uExposure;
uniform sampler2D tMask;      // 상호작용 외곽선용 실루엣 마스크 (선택된 오브젝트 = 흰색)
uniform float uOutlineOn;
uniform float uHeat;          // 행운 10+ 열기 왜곡 세기 (0~1)
uniform vec2 uHeatC;          // 왜곡 중심 (uv)
uniform float uHeatR;         // 왜곡 반경 (세로 길이 비율)
uniform vec3 uOutlineCol;
uniform float uPulse;
varying vec2 vUv;

float bayer(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  return m[i] / 16.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float mk(vec2 p) { return texture2D(tMask, p).r; }

// screen 픽셀이면 표시색(감마 보정 후), 아니면 0
vec3 scrCol(vec2 p) {
  vec4 n = texture2D(tDiffuse, p);
  return n.a < 0.25 ? pow(max(n.rgb, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
}

void main() {
  vec2 px = floor(vUv * uRes);
  vec2 uv = (px + 0.5) / uRes;
  vec2 tx = 1.0 / uRes;
  vec2 wob = vec2(0.0);                  // 열기 왜곡: 기계 주변만 가로로 출렁이는 정수 픽셀 단위 흔들림 (아지랑이)
  if (uHeat > 0.001) {
    float asp = uRes.x / uRes.y;
    float m = smoothstep(uHeatR, uHeatR * 0.4, distance(uv * vec2(asp, 1.0), uHeatC * vec2(asp, 1.0)));
    float sx = sin(px.y * 0.42 + uTime * 9.0) + 0.6 * sin(px.y * 0.17 - uTime * 5.0);
    float sy = 0.5 * sin(px.x * 0.31 + uTime * 7.0);
    wob = floor(vec2(sx, sy) * 1.7 * uHeat * m + 0.5) * tx;
  }
  vec4 s = texture2D(tDiffuse, uv + wob);
  vec3 c = pow(max(s.rgb, 0.0), vec3(1.0 / 2.2));        // linear → sRGB
  bool txt = s.a < 0.25;                 // 글자 획
  bool capped = !txt && s.a < 0.75;      // 화면 요소 (밝기 제한)

  // 글로우: 주변 screen 픽셀 색을 약하게 번지게 (가까울수록 강함)
  vec3 glow = vec3(0.0);
  glow += scrCol(uv + vec2( tx.x, 0.0)) + scrCol(uv + vec2(-tx.x, 0.0));
  glow += scrCol(uv + vec2(0.0,  tx.y)) + scrCol(uv + vec2(0.0, -tx.y));
  glow += 0.7 * (scrCol(uv + tx) + scrCol(uv - tx) + scrCol(uv + vec2(tx.x, -tx.y)) + scrCol(uv + vec2(-tx.x, tx.y)));
  glow += 0.5 * (scrCol(uv + vec2(2.0 * tx.x, 0.0)) + scrCol(uv - vec2(2.0 * tx.x, 0.0)) + scrCol(uv + vec2(0.0, 2.0 * tx.y)) + scrCol(uv - vec2(0.0, 2.0 * tx.y)));
  glow /= 8.8;

  // 상호작용 외곽선: 마스크 실루엣 바깥 2px 는 선(노랑), 그 바깥 4px 는 약한 빛
  float og = 0.0;
  if (uOutlineOn > 0.5 && mk(uv) < 0.5) {
    float n1 = 0.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) if (i != 0 || j != 0) n1 = max(n1, mk(uv + vec2(float(i), float(j)) * tx));
    if (n1 > 0.5) { gl_FragColor = vec4(uOutlineCol * (0.85 + 0.15 * uPulse), 1.0); return; }
    float n2 = 0.0;
    for (int k = 0; k < 8; k++) {
      float a = float(k) * 0.7853982;
      n2 = max(n2, mk(uv + vec2(cos(a), sin(a)) * 3.5 * tx));
      n2 = max(n2, mk(uv + vec2(cos(a), sin(a)) * 5.0 * tx));
    }
    og = n2 * (0.35 + 0.25 * uPulse);
  }
  vec2 d = uv - 0.5;
  float vig = dot(d, d);

  if (txt) {
    // 글자 획만: 팔레트·디더링 없음. 노이즈/비네팅은 아주 약하게.
    c += uOutlineCol * og * 0.5;
    c *= 1.0 - vig * 0.35;                  // 글자 획 색은 그대로 (글로우를 더하면 노랗게 떠서 제외)
    c += (hash(px + floor(uTime * 24.0) * vec2(17.3, 91.7)) - 0.5) * uNoise * 0.3;
    c = mix(c, uTint, uTintAmt * 0.5);
    c *= 1.0 - uFade;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    return;
  }

  c += glow * 0.55;                                       // 글자 주변으로 번지는 빛
  c += uOutlineCol * og * 0.6;                            // 상호작용 외곽선의 빛
  c *= uExposure;                                         // 전체 노출
  c = mix(c, uTint, uTintAmt);
  c *= 1.0 - vig * 1.25;                                  // 비네팅
  c += (hash(px + floor(uTime * 24.0) * vec2(17.3, 91.7)) - 0.5) * uNoise;  // 필름 노이즈
  c *= 1.0 - uFade;
  c += (bayer(px) - 0.5) * 0.085;                         // 4x4 Bayer
  // 밝기 상한: 화면 요소는 LED 글자의 60%, 그 외 모든 픽셀도 LED 글자의 90% (방에서 가장 밝은 건 LED 글자)
  float capL = capped ? uCap : uRoomCap;
  {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    if (l > capL) c *= capL / l;
  }
  float best = 1e9;
  vec3 outc = uPal[0];
  for (int i = 0; i < 16; i++) {
    if (uPalLuma[i] > capL + 0.002) continue;             // 상한보다 밝은 팔레트 색은 쓰지 않음
    vec3 e = c - uPal[i];
    float dist = dot(e * e, vec3(0.30, 0.55, 0.15));
    if (dist < best) { best = dist; outc = uPal[i]; }
  }
  gl_FragColor = vec4(outc, 1.0);
}`;

export class PS1Pipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(480, 360, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, format: THREE.RGBAFormat,
    });
    this.mask = new THREE.WebGLRenderTarget(480, 360, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    this.maskMat = ps1ify(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    this.outlined = new Set();
    this.uniforms = {
      tDiffuse: { value: this.rt.texture },
      uRes: { value: new THREE.Vector2(480, 360) },
      uTime: { value: 0 },
      uPal: { value: PALETTE.map(hexToVec3) },
      uTint: { value: new THREE.Vector3(0.6, 0.05, 0.03) },
      uTintAmt: { value: 0 },
      uFade: { value: 0 },
      uHeat: { value: 0 }, uHeatC: { value: new THREE.Vector2(0.5, 0.5) }, uHeatR: { value: 0.5 },
      uNoise: { value: 0.035 },
      uPalLuma: { value: PALETTE.map(h => { const v = hexToVec3(h); return 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z; }) },
      uCap: { value: CAP_RATIO * (() => { const v = hexToVec3(LED_ON); return 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z; })() },
      uRoomCap: { value: ROOM_CAP_RATIO * (() => { const v = hexToVec3(LED_ON); return 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z; })() },
      uExposure: { value: EXPOSURE },
      tMask: { value: this.mask.texture },
      uOutlineOn: { value: 0 },
      uOutlineCol: { value: new THREE.Vector3(1.0, 0.824, 0.227) },   // #ffd23a
      uPulse: { value: 0 },
    };
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: POST_FRAG,
      depthTest: false, depthWrite: false,
    }));
    this.quadScene.add(quad);
  }

  /** 짧은 변 360px 고정: 가로 화면 480x360(비율대로 가로 확장), 세로 화면 360x480 */
  /** 저사양 모드: 내부 렌더 해상도를 한 단계 낮춘다 (짧은 변 360 → 288) */
  setLowSpec(on) { this.shortSide = on ? 288 : LOW_SHORT_SIDE; if (this._w) this.setSize(this._w, this._h); }
  setSize(w, h) {
    this._w = w; this._h = h;
    const SS = this.shortSide || LOW_SHORT_SIDE;
    let lw, lh;
    if (w >= h) { lh = SS; lw = Math.min(LOW_MAX, Math.round(lh * w / h)); }
    else { lw = SS; lh = Math.min(LOW_MAX, Math.round(lw * h / w)); }
    this.rt.setSize(lw, lh); this.mask.setSize(lw, lh);
    this.uniforms.uRes.value.set(lw, lh);
    snap.value.set(lw / 2, lh / 2);
    this.lowW = lw; this.lowH = lh;
    if (this.overlay) this.overlay.resize(w, h, lw);
  }

  /** 외곽선을 그릴 메시 목록 (레이어 1 로 마스크 패스에 포함시킨다) */
  setOutline(meshes) {
    const next = new Set(meshes);
    for (const m of this.outlined) if (!next.has(m)) m.layers.disable(1);
    for (const m of next) m.layers.enable(1);
    this.outlined = next;
    this.uniforms.uOutlineOn.value = next.size ? 1 : 0;
  }

  setHeat(amt, cx = 0.5, cy = 0.5, r = 0.5) { this.uniforms.uHeat.value = amt; this.uniforms.uHeatC.value.set(cx, cy); this.uniforms.uHeatR.value = r; }
  setTint(r, g, b, amt) { this.uniforms.uTint.value.set(r, g, b); this.uniforms.uTintAmt.value = amt; }

  render(scene, camera, time) {
    const r = this.renderer;
    this.uniforms.uTime.value = time;
    this.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(time * 5);
    if (this.outlined.size) {                       // 마스크 패스: 선택된 오브젝트만 흰색 실루엣으로
      const bg = scene.background, fog = scene.fog;
      scene.background = null; scene.fog = null; scene.overrideMaterial = this.maskMat;
      camera.layers.set(1);
      r.setRenderTarget(this.mask);
      r.setClearColor(0x000000, 1);
      r.render(scene, camera);
      camera.layers.set(0);
      scene.overrideMaterial = null; scene.background = bg; scene.fog = fog;
      this.uniforms.tMask.value = this.mask.texture;
    }
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
    if (this.overlay) {                              // 후처리 뒤 맨 앞 레이어 (팔레트·디더링 없음)
      const ac = r.autoClear; r.autoClear = false; r.clearDepth(); r.render(this.overlay.scene, this.overlay.cam); r.autoClear = ac;
    }
  }
}
