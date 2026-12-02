// 시점(고개 돌리기) 정의 — 의자에 앉은 눈 위치는 고정, 고개만 돌린다.
//   front 슬롯머신 / left 약 38° (ATM·지급표) / right 약 39° (선반) / down 아래 (탁자·전화기)
import * as THREE from 'three';

export const EYE = new THREE.Vector3(0, 1.3, 0.45);
export const VIEWS = {
  front: { yaw: 0,     pitch: -0.04, name: '슬롯머신' },
  left:  { yaw: 0.66,  pitch: -0.02, name: 'ATM' },
  right: { yaw: -0.68, pitch: -0.1,  name: '선반' },
  down:  { yaw: 0,     pitch: -0.8,  name: '탁자' },
};
export const VIEW_TURN = 0.35;         // 시점 전환 시간(초)
export const VIEW_ORDER = ['right', 'front', 'left'];   // 좌우 이동 순서
