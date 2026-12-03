// ─────────────────────────────────────────────────────────────
//  소품 모델: assets/models/<name>.glb 가 있으면 그걸, 없으면 코드로 만든 도형.
//  어느 쪽이든 같은 크기(fit)로 맞추고 PS1 머티리얼을 입힌다.
//  (슬롯머신·ATM·LED·트랩도어는 machine.js / room.js 에서 코드로만 만든다)
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ASSET_PATHS, hasAsset } from '../assets.js';
import { mat } from './ps1.js';
import { getTexture } from './textures.js';

const loader = new GLTFLoader();
const glbCache = new Map();

export function loadGLB(name) {
  if (!glbCache.has(name)) {
    glbCache.set(name, hasAsset(ASSET_PATHS.model(name)).then(ok => (!ok ? null : new Promise(resolve => {
      try { loader.load(ASSET_PATHS.model(name), g => resolve(g.scene), undefined, () => resolve(null)); }
      catch (e) { resolve(null); }
    }))));
  }
  return glbCache.get(name).then(s => (s ? s.clone(true) : null));
}

/**
 * 오브젝트를 목표 크기에 맞춤: 가장 긴 변(또는 axis 지정) = size, 바닥 y=0, xz 중앙 정렬
 */
export function fit(obj, size, axis = 'max') {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const s = box.getSize(new THREE.Vector3());
  const cur = axis === 'max' ? Math.max(s.x, s.y, s.z) : s[axis];
  if (cur > 0) obj.scale.multiplyScalar(size / cur);
  obj.updateMatrixWorld(true);
  box.setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
  return obj;
}

const M = {}; // 공유 머티리얼
export function material(key) {
  if (M[key]) return M[key];
  const d = {
    wood:      { map: getTexture('wood_stained'), color: 0x9a8a78 },
    metalDark: { map: getTexture('metal_dark'), color: 0x8a8a80 },
    blackMetal:{ map: getTexture('metal_dark'), color: 0x66665e },
    rust:      { map: getTexture('metal_rust') },
    olive:     { map: getTexture('metal_olive') },
    paper:     { map: getTexture('paper_old'), color: 0xd8d0b8 },
    cardboard: { map: getTexture('wood_stained'), color: 0xb89a70 },
    pill:      { map: getTexture('paper_old'), color: 0xff8a2a },
    pillCap:   { map: getTexture('paper_old'), color: 0xf0ece0 },
    ceramic:   { map: getTexture('paper_old'), color: 0xcfc8b0 },
    bag:       { map: getTexture('metal_dark'), color: 0x26281f },
    cig:       { map: getTexture('paper_old'), color: 0xe6e0cc },
    ash:       { map: getTexture('metal_dark'), color: 0x5a5a52 },
    tube:      { basic: true, color: 0xd8e6c8 },
    glass:     { color: 0x8a8a6a, emissive: 0x15140c },
  }[key];
  M[key] = mat(d);
  return M[key];
}

// ── 코드로 만든 대체 모델 ────────────────────────────────────
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (rt, rb, h, m, seg = 8, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); return o; };
const group = (...ch) => { const g = new THREE.Group(); ch.forEach(c => g.add(c)); return g; };

export const FALLBACK = {
  table() {
    const w = material('wood');
    const g = group(box(1, 0.06, 1, w, 0, 0.77, 0));
    for (const [x, z] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) g.add(box(0.06, 0.74, 0.06, w, x, 0.37, z));
    return g;
  },
  chair() {
    const m = material('olive');
    const g = group(box(0.46, 0.05, 0.46, m, 0, 0.46, 0), box(0.46, 0.5, 0.04, m, 0, 0.74, 0.21));
    for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) g.add(box(0.035, 0.46, 0.035, m, x, 0.23, z));
    return g;
  },
  ashtray() {
    return group(cyl(0.08, 0.07, 0.03, material('ash'), 10, 0, 0.015, 0), cyl(0.06, 0.06, 0.01, material('bag'), 10, 0, 0.031, 0));
  },
  cigarette() { return group(cyl(0.005, 0.005, 0.08, material('cig'), 5, 0, 0.04, 0)); },
  pillbottle() {
    return group(cyl(0.035, 0.035, 0.09, material('pill'), 8, 0, 0.045, 0), cyl(0.038, 0.038, 0.025, material('pillCap'), 8, 0, 0.1, 0));
  },
  coffeemug() {
    const m = material('ceramic');
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 4, 8), m);
    h.position.set(0.055, 0.05, 0);
    return group(cyl(0.045, 0.04, 0.1, m, 10, 0, 0.05, 0), h);
  },
  newspaper() {
    const geo = new THREE.PlaneGeometry(0.45, 0.3, 6, 4);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(Math.sin(i * 12.9898) * 0.025));
    geo.computeVertexNormals();
    return group(new THREE.Mesh(geo, material('paper')));
  },
  phone() {
    const m = material('blackMetal');
    const handset = group(box(0.26, 0.05, 0.06, m, 0, 0.16, 0), box(0.06, 0.06, 0.08, m, -0.11, 0.13, 0), box(0.06, 0.06, 0.08, m, 0.11, 0.13, 0));
    handset.name = 'handset';
    const dial = cyl(0.07, 0.07, 0.02, material('ceramic'), 12, 0, 0.115, 0.07);
    dial.rotation.x = 1.1;
    return group(box(0.3, 0.1, 0.24, m, 0, 0.05, 0), box(0.22, 0.04, 0.16, m, 0, 0.11, -0.02), handset, dial);
  },
  bulb() { return group(cyl(0.015, 0.015, 0.04, material('metalDark'), 6, 0, 0.16, 0), new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), material('glass'))); },
  fluorescent() {
    return group(box(1.2, 0.05, 0.14, material('olive'), 0, 0.03, 0), cyl(0.02, 0.02, 1.1, material('tube'), 6, 0, -0.01, 0.03).rotateZ(Math.PI / 2));
  },
  box01() { return group(box(0.46, 0.54, 0.54, material('cardboard'), 0, 0.27, 0)); },
  box02() { return group(box(0.68, 0.34, 0.68, material('cardboard'), 0, 0.17, 0)); },
  trashbag() { const s = new THREE.Mesh(new THREE.SphereGeometry(0.33, 7, 5), material('bag')); s.scale.y = 0.9; s.position.y = 0.3; return group(s); },
  beercan() { return group(cyl(0.033, 0.033, 0.12, material('rust'), 8, 0, 0.06, 0)); },
};

/**
 * 소품 생성. 즉시 코드 모델이 들어간 Group을 반환하고,
 * GLB가 로드되면 같은 크기로 맞춰 교체한다.
 * @param name    assets/models/<name>.glb
 * @param size    목표 크기(m)
 * @param matKey  GLB에 입힐 머티리얼 (문자열 또는 mesh => 키)
 */
export function prop(name, size, matKey, { axis = 'max' } = {}) {
  const holder = new THREE.Group();
  holder.name = name;
  const fb = (FALLBACK[name] || (() => box(size, size, size, material('metalDark'), 0, size / 2, 0)))();
  const inner = new THREE.Group();
  inner.add(fb);
  fit(inner, size, axis);
  holder.add(inner);
  holder.userData.source = 'procedural';
  holder.userData.ready = loadGLB(name).then(scene => {
    if (!scene) return holder;
    scene.traverse(o => {
      if (o.isMesh) {
        o.material = material(typeof matKey === 'function' ? matKey(o) : matKey);
        o.geometry.computeBoundingBox();
      }
    });
    const g = new THREE.Group();
    g.add(scene);
    fit(g, size, axis);
    holder.remove(inner);
    holder.add(g);
    holder.userData.source = 'file';
    return holder;
  });
  return holder;
}
