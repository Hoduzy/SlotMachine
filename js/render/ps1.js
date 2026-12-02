// ─────────────────────────────────────────────────────────────
//  PS1 스타일 렌더 파이프라인
//   1) 장면을 저해상도(짧은 변 360px → 가로 480x360 정도) 렌더 타깃에 그림 (정점 스내핑)
//   2) 전체 화면 쿼드: nearest 확대 + 16색 팔레트 + 4x4 Bayer 디더링 + 노이즈 + 비네팅
//
//  글자 화면(screen 머티리얼)은 렌더 타깃 알파 채널에 0 을 써서 표시한다.
//  (일반 머티리얼은 알파 1) → 후처리에서 알파 0 픽셀은 팔레트 변환·디더링을 건너뛰고,
//  노이즈/비네팅은 약하게만, 대신 주변으로 같은 색의 약한 글로우를 번지게 한다.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

// 칙칙한 녹회색 / 어두운 갈색 / 탁한 적갈색 + 강조색(LED 주황, 레버·버튼 빨강)
export const PALETTE = [
  '#0a0b09', '#171a14', '#252a20', '#363d2f', '#4d5543', '#6a725c', '#8d937b', '#b9b9a0',
  '#1d150f', '#36281b', '#55412d', '#7a6145',
  '#46201a', '#6e3326',
  '#ff8a1e', '#cc2a1d',
];
export const LOW_SHORT_SIDE = 360;   // 가로 화면: 높이 360, 세로 화면: 폭 360
export const LOW_MAX = 720;

const snap = { value: new THREE.Vector2(240, 180) };

/** 기존 머티리얼에 정점 스내핑(폴리곤 떨림) 주입 */
export function ps1ify(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uSnap = snap;
    shader.vertexShader = 'uniform vec2 uSnap;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 sp = gl_Position;
        sp.xyz /= sp.w;
        sp.xy = floor(sp.xy * uSnap + 0.5) / uSnap;
        sp.xyz *= sp.w;
        gl_Position = sp;
      }`);
  };
  material.customProgramCacheKey = () => 'ps1-' + material.type;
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
  return ps1ify(m);
}

// ── screen 머티리얼 ──────────────────────────────────────────
// 조명 영향 없음(Basic 과 동일하게 텍스처 색 그대로), 정점 스내핑은 동일하게 적용,
// 알파 채널에 0 을 기록해서 후처리가 "글자 화면" 픽셀임을 알 수 있게 한다.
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
export function screenMat(map, { cut = false, gain = 1, side = THREE.FrontSide } = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uSnap: snap, uGain: { value: gain }, uCut: { value: cut ? 1 : 0 } },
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
varying vec2 vUv;

float bayer(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  return m[i] / 16.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// screen 픽셀이면 표시색(감마 보정 후), 아니면 0
vec3 scrCol(vec2 p) {
  vec4 n = texture2D(tDiffuse, p);
  return n.a < 0.5 ? pow(max(n.rgb, 0.0), vec3(1.0 / 2.2)) : vec3(0.0);
}

void main() {
  vec2 px = floor(vUv * uRes);
  vec2 uv = (px + 0.5) / uRes;
  vec2 tx = 1.0 / uRes;
  vec4 s = texture2D(tDiffuse, uv);
  vec3 c = pow(max(s.rgb, 0.0), vec3(1.0 / 2.2));        // linear → sRGB
  bool scr = s.a < 0.5;

  // 글로우: 주변 screen 픽셀 색을 약하게 번지게 (가까울수록 강함)
  vec3 glow = vec3(0.0);
  glow += scrCol(uv + vec2( tx.x, 0.0)) + scrCol(uv + vec2(-tx.x, 0.0));
  glow += scrCol(uv + vec2(0.0,  tx.y)) + scrCol(uv + vec2(0.0, -tx.y));
  glow += 0.7 * (scrCol(uv + tx) + scrCol(uv - tx) + scrCol(uv + vec2(tx.x, -tx.y)) + scrCol(uv + vec2(-tx.x, tx.y)));
  glow += 0.5 * (scrCol(uv + vec2(2.0 * tx.x, 0.0)) + scrCol(uv - vec2(2.0 * tx.x, 0.0)) + scrCol(uv + vec2(0.0, 2.0 * tx.y)) + scrCol(uv - vec2(0.0, 2.0 * tx.y)));
  glow /= 8.8;

  vec2 d = uv - 0.5;
  float vig = dot(d, d);

  if (scr) {
    // 글자 화면: 팔레트·디더링 없음. 노이즈/비네팅은 아주 약하게.
    c += glow * 0.45;
    c *= 1.0 - vig * 0.35;
    c += (hash(px + floor(uTime * 24.0) * vec2(17.3, 91.7)) - 0.5) * uNoise * 0.3;
    c = mix(c, uTint, uTintAmt * 0.5);
    c *= 1.0 - uFade;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    return;
  }

  c += glow * 0.55;                                       // 화면 주변 벽에 번지는 빛
  c = mix(c, uTint, uTintAmt);
  c *= 1.0 - vig * 1.25;                                  // 비네팅
  c += (hash(px + floor(uTime * 24.0) * vec2(17.3, 91.7)) - 0.5) * uNoise;  // 필름 노이즈
  c *= 1.0 - uFade;
  c += (bayer(px) - 0.5) * 0.085;                         // 4x4 Bayer
  float best = 1e9;
  vec3 outc = uPal[0];
  for (int i = 0; i < 16; i++) {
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
    this.uniforms = {
      tDiffuse: { value: this.rt.texture },
      uRes: { value: new THREE.Vector2(480, 360) },
      uTime: { value: 0 },
      uPal: { value: PALETTE.map(hexToVec3) },
      uTint: { value: new THREE.Vector3(0.6, 0.05, 0.03) },
      uTintAmt: { value: 0 },
      uFade: { value: 0 },
      uNoise: { value: 0.035 },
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
  setSize(w, h) {
    let lw, lh;
    if (w >= h) { lh = LOW_SHORT_SIDE; lw = Math.min(LOW_MAX, Math.round(lh * w / h)); }
    else { lw = LOW_SHORT_SIDE; lh = Math.min(LOW_MAX, Math.round(lw * h / w)); }
    this.rt.setSize(lw, lh);
    this.uniforms.uRes.value.set(lw, lh);
    snap.value.set(lw / 2, lh / 2);
    this.lowW = lw; this.lowH = lh;
  }

  setTint(r, g, b, amt) { this.uniforms.uTint.value.set(r, g, b); this.uniforms.uTintAmt.value = amt; }

  render(scene, camera, time) {
    const r = this.renderer;
    this.uniforms.uTime.value = time;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
