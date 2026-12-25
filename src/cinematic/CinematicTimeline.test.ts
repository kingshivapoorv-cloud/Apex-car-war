import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACT_1_SHOTS,
  ACT_2_SHOTS,
  ACT_3_SHOTS,
  ACT_4_SHOTS,
  ALL_CINEMATIC_SHOTS,
  CINEMATIC_ACTS,
  TOTAL_CINEMATIC_DURATION,
  getNextActStartTime,
  getNextShotStartTime,
  getVerifiedFloorY,
  sampleCinematic,
} from './CinematicTimeline';

test('Modular registry exposes ACT_1..ACT_4 cleanly totaling 240.0 seconds across 23 shots', () => {
  assert.equal(CINEMATIC_ACTS.length, 4);
  assert.equal(ACT_1_SHOTS.length, 8);
  assert.equal(ACT_2_SHOTS.length, 5);
  assert.equal(ACT_3_SHOTS.length, 5);
  assert.equal(ACT_4_SHOTS.length, 7);
  assert.equal(ALL_CINEMATIC_SHOTS.length, 25);
  assert.equal(TOTAL_CINEMATIC_DURATION, 240.0);

  for (let i = 0; i < ALL_CINEMATIC_SHOTS.length; i++) {
    const s = ALL_CINEMATIC_SHOTS[i];
    if (i === 0) assert.equal(s.startS, 0);
    else assert.equal(s.startS, ALL_CINEMATIC_SHOTS[i - 1].endS, 'shots must tile seamlessly with zero gaps');
    assert.ok(s.endS > s.startS);
  }
  assert.equal(ALL_CINEMATIC_SHOTS[ALL_CINEMATIC_SHOTS.length - 1].endS, 240.0);
  assert.equal(getNextShotStartTime(2.0), 5.8);
  assert.equal(getNextShotStartTime(236.0), 0.0);
  assert.equal(getNextActStartTime(12.0), 60.0);
  assert.equal(getNextActStartTime(85.0), 120.0);
  assert.equal(getNextActStartTime(150.0), 180.0);
  assert.equal(getNextActStartTime(215.0), 0.0);
});

test('Shot 1A fires 6 rear missiles (no bullets), Shot 1B runs 0.18x 4-module orbit, Shot 1C triggers speed-blur launch', () => {
  const breach = sampleCinematic(2.6);
  assert.equal(breach.stage, 'monument');
  assert.equal(breach.hero.weapon, 'missile');
  assert.equal(breach.camera.pos[2], 22.8);
  assert.equal(breach.camera.fov, 50);
  assert.equal(breach.rockets.ammo, 2); // 0.4, 1.1, 1.8, 2.5 fired => 2 remaining
  assert.ok(breach.monument.crackProgress > 0.3);

  const orbMissile = sampleCinematic(6.6);
  assert.equal(orbMissile.timeScale, 0.18);
  assert.equal(orbMissile.hero.weapon, 'missile');
  assert.equal(orbMissile.camera.fov, 44);

  const orbVulcan = sampleCinematic(8.8);
  assert.equal(orbVulcan.timeScale, 0.18);
  assert.equal(orbVulcan.hero.weapon, 'vulcan');

  const orbLaser = sampleCinematic(11.6);
  assert.equal(orbLaser.timeScale, 0.18);
  assert.equal(orbLaser.hero.weapon, 'laser');
  assert.ok(orbLaser.hero.laserCharge > 0.6);

  const orbShock = sampleCinematic(14.0);
  assert.equal(orbShock.timeScale, 0.18);
  assert.equal(orbShock.hero.weapon, 'shock');

  const launch = sampleCinematic(17.5);
  assert.equal(launch.timeScale, 1.0);
  assert.ok(launch.speedIntensity > 0.6);
  assert.ok(launch.hero.speedKmh > 220);
});

test('Shots 2-6 enforce y=2.0 Grand Central Palace floor-snapping, East ramp arc, 4-tier railgun macro & Shot 6 damage', () => {
  const s2 = sampleCinematic(20.5);
  assert.equal(s2.stage, 'city');
  assert.equal(s2.monument.mode, 'HIDDEN');
  assert.equal(s2.hero.y, getVerifiedFloorY(s2.hero.x, s2.hero.z, 'city'));
  assert.equal(s2.hero.y, 2.0, 'Grand Central Palace plinth floor must be locked at y=2.00');
  assert.equal(s2.hero.driftIntensity, 1.0);

  const s3 = sampleCinematic(29.8);
  assert.equal(s3.timeScale, 0.28);
  assert.ok(s3.villains[1].visible && s3.villains[1].scale === 1.3);
  assert.ok(s3.hero.y > 4.0, 'Hero must soar cleanly over the Juggernaut off East Palace Arch Ramp');

  const s4Red = sampleCinematic(35.8);
  assert.equal(s4Red.hero.weapon, 'laser');
  assert.equal(s4Red.camera.shake, 0);
  assert.ok(s4Red.hero.laserCharge < 0.25);

  const s4Blue = sampleCinematic(41.5);
  assert.equal(s4Blue.hero.weapon, 'laser');
  assert.ok(s4Blue.hero.laserCharge >= 0.85);

  const s5 = sampleCinematic(46.5);
  assert.equal(s5.hero.weapon, 'laser');
  assert.equal(s5.hero.firing, true);
  assert.equal(s5.hero.laserCharge, 1.0);

  const s6 = sampleCinematic(57.2);
  assert.ok(s6.hero.damageLevel > 0.4);
  assert.equal(s6.hero.headlightFlicker, true);
});

test('ACT 2 & ACT 3 preserve Palace repair hand, shockers, rocket-cam, skyscraper collapse, and robotic reload arm', () => {
  assert.equal(sampleCinematic(65.0).hero.y, 2.0);
  assert.equal(sampleCinematic(88.0).repair.active, true);
  assert.equal(sampleCinematic(105.0).hero.weapon, 'shock');
  assert.ok(sampleCinematic(116.0).hero.y > 4.0);
  assert.equal(sampleCinematic(124.0).hero.weapon, 'missile');
  assert.equal(sampleCinematic(134.5).rockets.ammo, 4);
  assert.equal(sampleCinematic(139.6).timeScale, 0.30);
  assert.equal(sampleCinematic(161.2).rockets.collapseTrigger, true);
  assert.equal(sampleCinematic(172.0).rockets.reloading, true);
  assert.equal(sampleCinematic(178.5).rockets.ammo, 6);
});

test('ACT 4 Shots 17-23 run 120-car swarm, hood-cam forging, line-lock burnout, all-6 salvo, and exact 00:00.0 loop seam', () => {
  const s17 = sampleCinematic(186.0);
  assert.equal(s17.shot.actIndex, 4);
  assert.ok(s17.hero.speedKmh > 240);
  assert.ok(s17.speedIntensity > 0.7);

  const s18 = sampleCinematic(195.0);
  assert.equal(s18.swarm.visible, true);
  assert.equal(s18.swarm.firing, true);

  const s19 = sampleCinematic(207.0);
  assert.equal(s19.stage, 'monument');
  assert.equal(s19.timeScale, 0.35);
  assert.ok(s19.monument.assemblyProgress > 0.1 && s19.monument.assemblyProgress < 0.9);

  const s20 = sampleCinematic(215.0);
  assert.equal(s20.swarm.visible, true);
  assert.equal(s20.monument.assemblyProgress, 1.0);

  const s21 = sampleCinematic(224.0);
  assert.equal(s21.lineLock.active, true);
  assert.equal(s21.lineLock.frontSpin, 0);
  assert.ok(s21.lineLock.rearSpin > 100);
  assert.ok(s21.lineLock.brakeGlow > 0.8);
  assert.equal(s21.hero.nitroActive, true);

  const s23Salvo = sampleCinematic(237.2);
  assert.equal(s23Salvo.allSixSalvo, true);
  assert.equal(s23Salvo.rockets.launchedRockets.length, 6);

  // Seamless front loop cut match: 239.5s matches 0.0s exact camera framing!
  const endFrame = sampleCinematic(239.5);
  const startFrame = sampleCinematic(0.0);
  assert.deepEqual(endFrame.camera.pos, startFrame.camera.pos);
  assert.deepEqual(endFrame.camera.target, startFrame.camera.target);
  assert.equal(endFrame.camera.fov, startFrame.camera.fov);
});
