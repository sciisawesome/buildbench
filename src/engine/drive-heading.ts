/** Pose yaw: 0 faces +X; positive yaw turns toward +Z (the car's right). */
export function headingFromYaw(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: Math.sin(yaw) };
}

/**
 * Three.js `rotation.y = θ` aims local +X toward `(cos θ, −sin θ)`.
 * Pose yaw uses the opposite Z sign, so the rendered chassis uses `−yaw`.
 */
export function threeRotationYFromYaw(yaw: number): number {
  return -yaw;
}

/** World XZ of local +X after a Three.js Y rotation. */
export function noseFromThreeRotationY(rotationY: number): { x: number; z: number } {
  return { x: Math.cos(rotationY), z: -Math.sin(rotationY) };
}

/** Chase camera sits behind the pose heading. */
export function chaseCameraOffset(yaw: number, distance = 190): { x: number; z: number } {
  const heading = headingFromYaw(yaw);
  return { x: -heading.x * distance, z: -heading.z * distance };
}

/** Forward travel along local +X rolls the wheel with negative rotation about +Z. */
export function wheelSpinRadians(travel: number, radius: number): number {
  return radius > 0 ? -travel / radius : 0;
}
