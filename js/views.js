// 시점(고개 돌리기) — 눈 위치는 방 한가운데 고정, 90도씩 한 바퀴. 각 시점의 pitch/fov 는 기계 크기에 맞춰 계산(ui3d.computePoses).
import * as THREE from 'three';

export const EYE = new THREE.Vector3(0, 1.3, 0);
export const VIEWS = {
  front: { yaw: 0,              name: '슬롯머신' },
  left:  { yaw: Math.PI / 2,    name: 'ATM' },
  back:  { yaw: Math.PI,        name: '전화기' },
  right: { yaw: -Math.PI / 2,   name: '선반' },
};
export const VIEW_NAMES = ['front', 'left', 'back', 'right'];   // yaw = index * 90° (왼쪽으로 돌수록 +)
export const VIEW_TURN = 0.35;                                  // 시점 전환 시간(초)
export const FILL = 0.7;                                        // 기계가 화면 세로를 채우는 비율
