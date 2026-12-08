import { clamp } from './math';

export interface RingPoint { x: number; z: number }
export interface CameraPose {
  position: { x: number; y: number; z: number };
  lookAt: { x: number; y: number; z: number };
}

/**
 * Ringside camera tuning. The camera sits on the perpendicular bisector of the
 * fighters' axis, which is the only framing in which two fighters at punching
 * range (1.05 units apart, ~2.4 units wide) do not overlap on screen: a camera
 * on the axis always puts one rig in front of the other.
 */
export const CAMERA_TUNING = {
  /** Vertical field of view for wide viewports, degrees. */
  baseFov: 52,
  /** Narrow viewports widen the vertical FOV so the pair still fits sideways. */
  targetHorizontalFov: 62,
  maxFov: 74,
  /** Distance from the midpoint between the fighters. */
  distanceBase: 3.9,
  distancePerSeparation: 0.45,
  distanceMin: 3.7,
  distanceMax: 10,
  /** Horizontal padding around the pair, and the fighter width used to fit it. */
  fitMargin: 1.22,
  rigSpan: 1.15,
  /** Height of the point the camera looks at (chest height). */
  lookHeight: 1.25,
  elevationSlope: 0.42,
  heightMin: 2.8,
  heightMax: 6.2,
} as const;

/** Vertical FOV that keeps a usable horizontal FOV on portrait viewports. */
export function cameraFov(aspect: number): number {
  const safeAspect = clamp(Number.isFinite(aspect) && aspect > 0 ? aspect : 1, 0.3, 4);
  if (safeAspect >= 1) return CAMERA_TUNING.baseFov;
  const target = (CAMERA_TUNING.targetHorizontalFov * Math.PI) / 360;
  const vertical = (2 * Math.atan(Math.tan(target) / safeAspect) * 180) / Math.PI;
  return clamp(vertical, CAMERA_TUNING.baseFov, CAMERA_TUNING.maxFov);
}

export function computeCameraPose(
  player: RingPoint,
  opponent: RingPoint,
  aspect: number,
  /** Lower the framing while a fighter is on the canvas. */
  focusHeight: number = CAMERA_TUNING.lookHeight,
): CameraPose {
  const dx = opponent.x - player.x;
  const dz = opponent.z - player.z;
  const separation = Math.hypot(dx, dz);
  const ax = separation > 1e-4 ? dx / separation : 0;
  const az = separation > 1e-4 ? dz / separation : 1;
  const midX = (player.x + opponent.x) / 2;
  const midZ = (player.z + opponent.z) / 2;

  // Perpendicular with the opponent to screen-right, so the player is always on
  // the left of the frame and the camera never has to flip sides mid-fight.
  const px = -az;
  const pz = ax;

  const tanHalfV = Math.tan((cameraFov(aspect) * Math.PI) / 360);
  const tanHalfH = tanHalfV * clamp(aspect, 0.3, 4);
  const halfSpan = ((separation + CAMERA_TUNING.rigSpan) / 2) * CAMERA_TUNING.fitMargin;
  const fitDistance = halfSpan / Math.max(tanHalfH, 0.05);
  const distance = clamp(
    Math.max(CAMERA_TUNING.distanceBase + separation * CAMERA_TUNING.distancePerSeparation, fitDistance),
    CAMERA_TUNING.distanceMin,
    CAMERA_TUNING.distanceMax,
  );
  const height = clamp(
    CAMERA_TUNING.lookHeight + distance * CAMERA_TUNING.elevationSlope,
    CAMERA_TUNING.heightMin,
    CAMERA_TUNING.heightMax,
  );

  return {
    position: { x: midX + px * distance, y: height, z: midZ + pz * distance },
    lookAt: { x: midX, y: focusHeight, z: midZ },
  };
}
