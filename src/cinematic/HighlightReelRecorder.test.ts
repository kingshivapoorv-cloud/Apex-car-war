import test from 'node:test';
import assert from 'node:assert/strict';
import {
  curateHighlightFrames,
  solveDirectorCamera,
  type HighlightSnapshot,
} from './HighlightReelRecorder';

function makeSnap(t: number, overrides: Partial<HighlightSnapshot> = {}): HighlightSnapshot {
  return {
    t,
    heroX: 0,
    heroY: 0,
    heroZ: t * 20,
    heroPitch: 0,
    heroYaw: 0,
    heroRoll: 0,
    steer: 0,
    wheelSpin: t * 10,
    speedKmh: 90,
    weaponSlot: 'vulcan',
    firing: false,
    laserIntensity: 0,
    damageLevel: 0,
    repairProgress: 0,
    airtimeSec: 0,
    driftDeg: 0,
    enemies: [],
    tags: [],
    ...overrides,
  };
}

test('curateHighlightFrames keeps -1.8s..+2.2s around events and trims dead idle frames', () => {
  const snaps: HighlightSnapshot[] = [];
  for (let i = 0; i < 150; i++) {
    const t = i / 10; // 0..15s
    const idle = t < 2.0 || (t > 10.0 && t < 15.0);
    snaps.push(
      makeSnap(t, {
        speedKmh: idle ? 0 : 110,
        tags: i === 60 ? ['ENEMY_KILL'] : [],
      })
    );
  }
  const curated = curateHighlightFrames(snaps);
  assert.ok(curated.length > 20 && curated.length < 50);
  assert.ok(curated[0].t >= 4.1 && curated[0].t <= 4.3);
  assert.ok(curated[curated.length - 1].t >= 8.0 && curated[curated.length - 1].t <= 8.3);
});

test('solveDirectorCamera picks non-POV angles and 0.35x slow-mo on impact', () => {
  const normal = solveDirectorCamera(makeSnap(1, { driftDeg: 28 }), 0.5, 0);
  assert.equal(normal.cameraId, 'FRONT_3Q_DRIFT_HERO');
  assert.equal(normal.playbackRate, 1.0);
  // Looking BACK at car from ahead (+Z)
  assert.ok(normal.pos[2] > 20);

  const slow = solveDirectorCamera(makeSnap(2, { tags: ['ENEMY_KILL'] }), 1.2, 0.9);
  assert.equal(slow.cameraId, 'ORBIT_EXPLOSION_SLOWMO_CAM');
  assert.equal(slow.playbackRate, 0.35);

  const stunt = solveDirectorCamera(makeSnap(3, { airtimeSec: 0.7 }), 2.0, 0);
  assert.equal(stunt.cameraId, 'LOW_BELLY_STUNT_CAM');
});
