import { describe, expect, it } from 'vitest';
import { CAMERA_TUNING, cameraFov, computeCameraPose, type CameraPose } from '../src/game/camera';

describe('regression: both fighters stay visible at every range', () => {
  const project = (point: { x: number; z: number }, pose: CameraPose, aspect: number) => {
    const eye = pose.position;
    const forward = { x: pose.lookAt.x - eye.x, y: pose.lookAt.y - eye.y, z: pose.lookAt.z - eye.z };
    const forwardLength = Math.hypot(forward.x, forward.y, forward.z);
    const f = { x: forward.x / forwardLength, y: forward.y / forwardLength, z: forward.z / forwardLength };
    const right = { x: -f.z, y: 0, z: f.x };
    const rightLength = Math.hypot(right.x, right.z);
    const r = { x: right.x / rightLength, z: right.z / rightLength };
    const v = { x: point.x - eye.x, y: CAMERA_TUNING.lookHeight - eye.y, z: point.z - eye.z };
    const depth = v.x * f.x + v.y * f.y + v.z * f.z;
    const across = v.x * r.x + v.z * r.z;
    const tanHalfH = Math.tan((cameraFov(aspect) * Math.PI) / 360) * aspect;
    return { ndcX: across / (depth * tanHalfH), halfWidth: CAMERA_TUNING.rigSpan / 2 / (depth * tanHalfH), depth, tanHalfH };
  };

  it('never puts one fighter in front of the other, on any aspect ratio', () => {
    for (const aspect of [16 / 9, 4 / 3, 1, 390 / 844]) {
      for (const separation of [1.05, 1.3, 1.85, 2.6, 4.2]) {
        for (const angle of [0, 0.7, 2.2, 4.1, 5.6]) {
          const half = separation / 2;
          const player = { x: Math.sin(angle) * half, z: Math.cos(angle) * half };
          const opponent = { x: -player.x, z: -player.z };
          const pose = computeCameraPose(player, opponent, aspect);
          const a = project(player, pose, aspect);
          const b = project(opponent, pose, aspect);
          const label = `aspect ${aspect.toFixed(2)} separation ${separation} angle ${angle}`;
          // The camera must not sit on the fighter axis: from there one rig always
          // stands in front of the other.
          const axis = { x: opponent.x - player.x, z: opponent.z - player.z };
          const offset = { x: pose.position.x - (player.x + opponent.x) / 2, z: pose.position.z - (player.z + opponent.z) / 2 };
          const alongAxis = (offset.x * axis.x + offset.z * axis.z) / (separation * Math.hypot(offset.x, offset.z));
          expect(Math.abs(alongAxis), label).toBeLessThan(0.02);
          // Both fighters are at the same depth, so the gap between them on screen
          // keeps its full width instead of collapsing into an overlap.
          const screenGap = (b.ndcX - a.ndcX) * ((a.depth + b.depth) / 2) * b.tanHalfH;
          expect(screenGap / separation, label).toBeGreaterThan(0.95);
          // Both stay fully in frame, and the player always reads on the left.
          expect(Math.abs(a.ndcX) + a.halfWidth, label).toBeLessThan(1.02);
          expect(Math.abs(b.ndcX) + b.halfWidth, label).toBeLessThan(1.02);
          expect(b.ndcX, label).toBeGreaterThan(a.ndcX);
        }
      }
    }
  });
});
