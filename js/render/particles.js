// ─────────────────────────────────────────────────────────────
//  화면 맨 앞 파티클 레이어 (코인 + 주황·빨강 사각 불꽃)
//   · InstancedMesh 한 번의 draw call. 후처리(팔레트·디더링)가 끝난 화면 위에 그려서 기계에 가려지지 않고 색이 쨍하다.
//   · 코인은 coin_spin.png 4프레임을 코인마다 다른 속도로 돌려 회전하는 것처럼. NearestFilter.
//   · 화면 아래 끝 근처에서 서서히 투명해지며 화면 밖으로 떨어져 사라진다. 전체 400개 초과 시 오래된 것부터 삭제.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { getCoinSheet, onCoinChange, FRAME_W, FRAMES, COIN_H } from '../coin.js';

export const MAX_PARTICLES = 400, MAX_BURST = 250;
const SPARK = [[0xff, 0x7a, 0x1a], [0xe8, 0x23, 0x1c], [0xff, 0xb0, 0x2e]];

export class ParticleLayer {
  constructor(pipeline) {
    this.pipeline = pipeline;
    this.list = [];
    this.scene = new THREE.Scene();
    this.cam = new THREE.Camera();
    this.tex = new THREE.CanvasTexture(getCoinSheet());
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.colorSpace = THREE.NoColorSpace;
    onCoinChange(() => { this.tex.dispose(); this.tex.needsUpdate = true; this.sheetW = getCoinSheet().width; this.u.uSheet.value.set(this.sheetW, getCoinSheet().height); });
    this.sheetW = getCoinSheet().width;
    const geo = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv);
    const N = MAX_PARTICLES;
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(THREE.DynamicDrawUsage);
    this.aInfo = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(THREE.DynamicDrawUsage);   // x: 프레임(0~3) 또는 불꽃 색(4~6), y: 알파
    geo.setAttribute('aPos', this.aPos); geo.setAttribute('aSize', this.aSize); geo.setAttribute('aInfo', this.aInfo);
    geo.instanceCount = 0;
    this.u = { uRes: { value: new THREE.Vector2(1, 1) }, uTex: { value: this.tex }, uSheet: { value: new THREE.Vector2(getCoinSheet().width, getCoinSheet().height) }, uCell: { value: new THREE.Vector2(FRAME_W, COIN_H) } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `
        uniform vec2 uRes; attribute vec2 aPos; attribute vec2 aSize; attribute vec2 aInfo;
        varying vec2 vUv; varying vec2 vInfo;
        void main() {
          vUv = uv; vInfo = aInfo;
          vec2 p = aPos + vec2(position.x, -position.y) * aSize;          // 화면 픽셀 좌표 (y 아래로)
          gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uTex; uniform vec2 uSheet; uniform vec2 uCell;
        varying vec2 vUv; varying vec2 vInfo;
        void main() {
          if (vInfo.x < 3.5) {
            float f = floor(vInfo.x + 0.5);
            vec2 uv = vec2((f * uCell.x + vUv.x * uCell.x) / uSheet.x, vUv.y);
            vec4 c = texture2D(uTex, uv);
            if (c.a < 0.5) discard;
            gl_FragColor = vec4(c.rgb, vInfo.y);
          } else {
            vec3 col = vInfo.x < 4.5 ? vec3(1.0, 0.478, 0.102) : vInfo.x < 5.5 ? vec3(0.91, 0.137, 0.11) : vec3(1.0, 0.69, 0.18);
            gl_FragColor = vec4(col, vInfo.y);
          }
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.geo = geo;
    this.scene.add(this.mesh);
    this.W = 1; this.H = 1; this.ps = 2;
  }
  resize(w, h, lowW) { this.W = w; this.H = h; this.ps = w / lowW; this.u.uRes.value.set(w, h); }
  get count() { return this.list.length; }

  /** 저사양 모드: 동시에 그리는 파티클 수를 줄인다 */
  setLowSpec(on) { this.cap = on ? 220 : MAX_PARTICLES; }
  _push(p) { const cap = this.cap || MAX_PARTICLES; this.list.push(p); if (this.list.length > cap) this.list.splice(0, this.list.length - cap); }

  /** origins: [[x,y],...] 화면 픽셀 — 패턴의 칸들. n 개가 위쪽·양옆으로 팍 튀어나온다 (코인 70% + 주황·빨강 불꽃 30%) */
  burst(origins, n, power = 1) {
    n = Math.max(5, Math.min(MAX_BURST, Math.round(n)));
    const k = this.H / 820;
    for (let i = 0; i < n; i++) {
      const o = origins[(Math.random() * origins.length) | 0];
      const spark = Math.random() < 0.3;
      const a = (-Math.PI / 2) + (Math.random() - 0.5) * Math.PI * 1.15;          // 위쪽과 양옆
      const sp = (260 + Math.random() * 900) * k * power;
      this._push({ x: o[0] + (Math.random() - 0.5) * 20 * k, y: o[1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120 * k, g: 1900 * k, spark,
        frame: Math.random() * FRAMES, spin: (spark ? 0 : 5 + Math.random() * 22) * (Math.random() < 0.5 ? -1 : 1), col: 4 + ((Math.random() * 3) | 0),
        m: spark ? (0.6 + Math.random() * 1.0) : (Math.random() < 0.25 ? 1.5 : 1) });
    }
  }
  /** 주황·노랑 불꽃만 (짧게 튀고 사라짐) — 자발적 행운의 "지직" 불꽃 */
  sparks(origins, n, power = 1) {
    const k = this.H / 820;
    for (let i = 0; i < n; i++) {
      const o = origins[(Math.random() * origins.length) | 0];
      const a = Math.random() * Math.PI * 2, sp = (120 + Math.random() * 520) * k * power;
      this._push({ x: o[0] + (Math.random() - 0.5) * 16 * k, y: o[1] + (Math.random() - 0.5) * 16 * k, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60 * k, g: 900 * k, spark: true,
        frame: 0, spin: 0, col: Math.random() < 0.7 ? 4 : 6, m: 0.5 + Math.random() * 0.9, life: 0.25 + Math.random() * 0.4 });
    }
  }
  /** 위에서 비처럼 쏟아짐 */
  rain(n) {
    const k = this.H / 820;
    for (let i = 0; i < Math.min(n, MAX_BURST); i++) {
      const spark = Math.random() < 0.2;
      this._push({ x: Math.random() * this.W, y: -30 * k - Math.random() * 120 * k, vx: (Math.random() - 0.5) * 80 * k, vy: (200 + Math.random() * 500) * k, g: 700 * k, spark,
        frame: Math.random() * FRAMES, spin: (spark ? 0 : 6 + Math.random() * 18), col: 4 + ((Math.random() * 3) | 0), m: Math.random() < 0.3 ? 1.5 : 1 });
    }
  }
  clear() { this.list.length = 0; }

  update(dt) {
    const H = this.H, ps = this.ps;
    const keep = [];
    for (const p of this.list) {
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.frame += p.spin * dt;
      if (p.life != null && (p.life -= dt) <= 0) continue;
      const h = (p.spark ? 3 : COIN_H * 0.5) * ps * p.m;
      if (p.y - h > H) continue;                                                    // 화면 아래 밖으로 사라짐
      keep.push(p);
    }
    this.list = keep;
    const n = Math.min(this.list.length, this.cap || MAX_PARTICLES);
    const pos = this.aPos.array, size = this.aSize.array, info = this.aInfo.array;
    for (let i = 0; i < n; i++) {
      const p = this.list[i];
      const u = ps * 0.5 * p.m;                                                      // 코인 한 칸 = 화면 약 1.1px × m (크기 1 또는 1.5배)
      const w = p.spark ? 3 * ps * p.m : FRAME_W * u, h = p.spark ? 3 * ps * p.m : COIN_H * u;
      pos[i * 2] = Math.round(p.x); pos[i * 2 + 1] = Math.round(p.y);
      size[i * 2] = w; size[i * 2 + 1] = h;
      const fade = Math.max(0, Math.min(1, (H - p.y) / (H * 0.16))) * (p.life != null ? Math.min(1, p.life / 0.15) : 1);               // 화면 아래 끝 근처에서 서서히 투명
      info[i * 2] = p.spark ? p.col : ((Math.floor(p.frame) % FRAMES) + FRAMES) % FRAMES; info[i * 2 + 1] = fade;
    }
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aInfo.needsUpdate = true;
    this.geo.instanceCount = n;
  }
}
