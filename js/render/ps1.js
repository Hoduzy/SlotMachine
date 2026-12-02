// ─────────────────────────────────────────────────────────────
//  PS1 스타일 렌더 파이프라인
//   1) 장면을 저해상도(높이 240) 렌더 타깃에 그림  (정점 스내핑 머티리얼)
//   2) 전체 화면 쿼드: nearest 확대 + 16색 팔레트 강제 + 4x4 Bayer 디더링
//      + 필름 노이즈 + 비네팅 + (연출용) 틴트/페이드
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';

// 칙칙한 녹회색 / 어두운 갈색 / 탁한 적갈색 + 강조색(LED 주황, 레버·버튼 빨강)
export const PALETTE = [
  '#0a0b09', '#171a14', '#252a20', '#363d2f', '#4d5543', '#6a725c', '#8d937b', '#b9b9a0',
  '#1d150f', '#36281b', '#55412d', '#7a6145',
  '#46201a', '#6e3326',
  '#ff8a1e', '#cc2a1d',
];
export const LOW_HEIGHT = 240;

const snap = { value: new THREE.Vector2(160, 120) };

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

/** PS1 머티리얼 팩토리 */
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

void main() {
  vec2 px = floor(vUv * uRes);
  vec2 uv = (px + 0.5) / uRes;
  vec3 c = texture2D(tDiffuse, uv).rgb;
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));            // linear → sRGB
  c = mix(c, uTint, uTintAmt);
  vec2 d = uv - 0.5;
  c *= 1.0 - dot(d, d) * 1.25;                       // 비네팅
  c += (hash(px + floor(uTime * 24.0) * vec2(17.3, 91.7)) - 0.5) * uNoise;  // 필름 노이즈
  c *= 1.0 - uFade;
  c += (bayer(px) - 0.5) * 0.085;                     // 4x4 Bayer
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
    this.rt = new THREE.WebGLRenderTarget(320, 240, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true,
    });
    this.uniforms = {
      tDiffuse: { value: this.rt.texture },
      uRes: { value: new THREE.Vector2(320, 240) },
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

  /** 화면 크기에 맞춰 저해상도 타깃 크기 결정 (짧은 변 240 고정 → 가로 320x240 정도, 세로 240x320 정도) */
  setSize(w, h) {
    let lw, lh;
    if (w >= h) { lh = LOW_HEIGHT; lw = Math.min(560, Math.round(lh * w / h)); }
    else { lw = LOW_HEIGHT; lh = Math.min(560, Math.round(lw * h / w)); }
    this.rt.setSize(lw, lh);
    this.uniforms.uRes.value.set(lw, lh);
    snap.value.set(lw / 2, lh / 2); // 스내핑 격자 = 저해상도 픽셀의 2배 → 눈에 띄는 떨림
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
