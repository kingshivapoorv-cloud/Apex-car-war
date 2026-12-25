import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTIVE_SECTOR_RADIUS,
  CITY_SIZE,
  COAST_WATERLINE_X,
  COAST_WATERLINE_Z,
  createCityLayout,
  findOpenSpawnPoint,
  getDistrictAt,
  getNearestStreetPoint,
  raycastCityBuildings,
  resolveCityCollision,
} from './cityLayout';

test('10x city layout builds 2400x2400 grid with 7 districts, 6 skyscraper templates, 6 villas, and flush colliders', () => {
  const layout = createCityLayout();
  assert.equal(CITY_SIZE, 2400);
  assert.equal(ACTIVE_SECTOR_RADIUS, 240);
  assert.ok(layout.blocks.length >= 60, 'should populate sprawling 10x city map across diverse districts');
  assert.equal(layout.registry.length, layout.blocks.length, 'CityRegistry matches all blocks');
  assert.ok(layout.sidewalks.length >= 120 && layout.sidewalks.length <= layout.blocks.length, 'urban blocks have sidewalks');
  assert.equal(layout.ramps.length, 2, 'dual jump ramps flank Grand Central Palace');

  // Strict zero-padding flush bounds (podiumH = 0, yaw = 0)
  for (const b of layout.blocks) {
    assert.equal(b.podiumH, 0);
    assert.ok(Math.abs(Math.sin(b.yaw)) < 1e-6, `building ${b.id} must be axis-aligned for flush collider`);
  }

  const skyTemplates = new Set(layout.blocks.filter((b) => b.archetype.startsWith('tower-')).map((b) => b.archetype));
  assert.equal(skyTemplates.size, 6, 'all 6 distinct skyscraper templates represented');

  const villaTemplates = new Set(layout.blocks.filter((b) => b.archetype.startsWith('villa-')).map((b) => b.archetype));
  assert.equal(villaTemplates.size, 6, 'all 6 distinct luxury villa templates represented');

  const districts = new Set(layout.blocks.map((b) => b.district));
  assert.ok(districts.has('downtown'));
  assert.ok(districts.has('hospital'));
  assert.ok(districts.has('university'));
  assert.ok(districts.has('residential'));
  assert.ok(districts.has('villas'));

  assert.equal(getDistrictAt(0, 0).id, 'palace');
  assert.equal(getDistrictAt(640, 380).id, 'f1');
  assert.equal(getDistrictAt(-480, -480).id, 'hospital');
  assert.equal(getDistrictAt(-320, 640).id, 'villas');
  assert.equal(getDistrictAt(-480, 320).id, 'university');
  assert.equal(getDistrictAt(320, -320).id, 'downtown');
});

test('flush building collision pushes cars out, skips collapsed IDs, and keeps palace clear', () => {
  const layout = createCityLayout();
  const blk = layout.blocks[0];
  const res = resolveCityCollision(layout, blk.x, blk.z, 2.5);
  assert.equal(res.collided, true);

  // When marked collapsed, the building footprint opens up for driving through debris!
  const collapsed = new Set<string>([blk.id]);
  const resCollapsed = resolveCityCollision(layout, blk.x, blk.z, 2.5, collapsed);
  assert.equal(resCollapsed.collided, false);

  const sea = resolveCityCollision(layout, COAST_WATERLINE_X + 80, COAST_WATERLINE_Z + 80, 2.5);
  assert.equal(sea.collided, true);
  assert.ok(sea.x <= COAST_WATERLINE_X || sea.z <= COAST_WATERLINE_Z);

  const palace = resolveCityCollision(layout, 0, 0, 2.5);
  assert.equal(palace.collided, false);
});

test('laser raycast hits building facade and skips collapsed buildings', () => {
  const layout = createCityLayout();
  const blk = layout.blocks[0];
  const hit = raycastCityBuildings(layout, blk.x - blk.w, blk.z, 1, 0, blk.w * 3);
  assert.equal(hit.hit, true);
  assert.equal(hit.buildingId, blk.id);

  const miss = raycastCityBuildings(layout, blk.x - blk.w, blk.z, 1, 0, blk.w * 3, new Set([blk.id]));
  assert.notEqual(miss.buildingId, blk.id);
});

test('findOpenSpawnPoint and getNearestStreetPoint align to 160u cell grid', () => {
  const layout = createCityLayout();
  const pt = findOpenSpawnPoint(layout, 0, 0, 30, 120, 0.3);
  assert.equal(resolveCityCollision(layout, pt.x, pt.z, 2.2).collided, false);
  const st = getNearestStreetPoint(290, -40);
  assert.equal(st.x, 320);
  assert.equal(st.z, 0);
});
