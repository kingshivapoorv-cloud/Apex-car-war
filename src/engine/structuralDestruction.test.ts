import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_COLLAPSE_DEBRIS_POOL,
  applyStructuralDamage,
  classifySupportQuadrant,
  createBuildingStructuralState,
  stepBuildingStructuralState,
} from './structuralDestruction';

test('structuralDestruction pools 80 debris slabs and ignores light Vulcan glass hits for support failure', () => {
  assert.equal(MAX_COLLAPSE_DEBRIS_POOL, 80);
  const s = createBuildingStructuralState('b1', 0, 0, 40, 40, 80);
  const res = applyStructuralDamage(s, 15, 15, 'vulcan', 10);
  assert.equal(res.enteredTilt, false);
  assert.equal(res.shatteredGlass, true);
  assert.equal(s.stage, 'INTACT');
  assert.equal(classifySupportQuadrant(12, 12, 0, 0), 'SE');
  assert.equal(classifySupportQuadrant(-12, -12, 0, 0), 'NW');
});

test('heavy asymmetric blast triggers Stage 1 tilt toward weak side then Stage 2 directional topple', () => {
  const s = createBuildingStructuralState('tower-x', 0, 0, 40, 40, 90);
  const r1 = applyStructuralDamage(s, 14, 14, 'blast', 120);
  assert.equal(r1.enteredTilt, true);
  assert.equal(s.stage, 'SHAKING_TILT');
  const tiltDeg = (s.targetTiltRad * 180) / Math.PI;
  assert.ok(tiltDeg >= 4 && tiltDeg <= 16);

  // Heavy follow-up blast collapses remaining supports into directional topple!
  const r2 = applyStructuralDamage(s, 14, 14, 'blast', 240);
  const r3 = applyStructuralDamage(s, -14, -14, 'blast', 240);
  assert.ok(r2.enteredCollapse || r3.enteredCollapse);
  assert.equal(s.stage, 'TOPPLE_COLLAPSING');

  for (let i = 0; i < 160; i++) {
    stepBuildingStructuralState(s, 0.05);
  }
  assert.equal(s.stage, 'COLLAPSED');
  assert.ok((s.currentTiltRad * 180) / Math.PI >= 84);
});
