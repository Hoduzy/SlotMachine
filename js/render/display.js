// ─────────────────────────────────────────────────────────────
//  2레이어 디스플레이
//   · bg : 배경/테두리/꺼진 세그먼트 — 일반 파이프라인(팔레트+디더링), 최대 밝기 제한(화면 요소)
//   · fg : 글자 "획" 픽셀만 — 후처리의 팔레트·디더링 제외 (LED/ATM 숫자, 버튼 라벨)
//  fg 는 bg 보다 4mm 앞에 놓인 투명 배경 평면이다.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { mat, screenMat, FLAG_CAP } from './ps1.js';
import { canvasTexture } from './textures.js';

export function makeDisplay(w, h, pw, ph, { lift = 0.004 } = {}) {
  const mk = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx, tex: canvasTexture(canvas) };
  };
  const bg = mk(), fg = mk();
  const group = new THREE.Group();
  const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat({ basic: true, map: bg.tex, flag: FLAG_CAP }));
  const fgMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), screenMat(fg.tex, { cut: true }));
  fgMesh.position.z = lift;
  group.add(bgMesh, fgMesh);
  return {
    group, bg, fg, meshes: [bgMesh, fgMesh],
    clear(bgColor) { bg.ctx.fillStyle = bgColor; bg.ctx.fillRect(0, 0, w, h); fg.ctx.clearRect(0, 0, w, h); },
    flush() { bg.tex.needsUpdate = true; fg.tex.needsUpdate = true; },
    setAction(a) { for (const m of [bgMesh, fgMesh]) m.userData.action = a; },
  };
}
