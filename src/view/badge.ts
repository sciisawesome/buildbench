import * as THREE from 'three';
import { rearX } from '../engine/layout';
import type { ParamValues } from '../framework/types';
import { PALETTE } from './palette';

const RADIUS = 4.4;

/** The studio's icon as a small flat badge on the tail, where the drive and the share picture both see it. */
export function makeBadge(build: ParamValues, url: string): THREE.Object3D {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const pen = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const badge = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 48), new THREE.MeshBasicMaterial({ map: texture }));
  if (pen) {
    pen.fillStyle = PALETTE.clayCream;
    pen.fillRect(0, 0, 256, 256);
    const icon = new Image();
    icon.onload = () => {
      pen.drawImage(icon, 30, 30, 196, 196);
      texture.needsUpdate = true;
      badge.userData.ready = true;
    };
    icon.src = url; // the car is complete without it, so a failed download only leaves the badge out
  }
  badge.name = 'studio-badge';
  // Lies on the tail's back slope and reads upright from behind the car.
  const tail = rearX(build) - 10;
  badge.position.set(tail + 5.6, 11.2, 0);
  badge.rotation.order = 'YXZ';
  badge.rotation.set(-Math.PI / 2 + 0.2, -Math.PI / 2, 0);
  return badge;
}
