import assert from 'node:assert/strict';
import test from 'node:test';
import {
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

test('city layout builds 960x960 8x8 open grid with 3 layers, 5 archetypes, and CityRegistry', () => {
  const layout = createCityLayout();
  assert.equal(CITY_SIZE, 960);
  assert.ok(layout.blocks.length >= 45, 'should populate dense 8x8 city grid minus plaza & bay');
  assert.equal(layout.registry.length, layout.blocks.length, 'CityRegistry matches all buildings');
  assert.equal(layout.sidewalks.length, layout.blocks.length, 'every city block has a raised sidewalk');
  assert.ok(layout.intersections.length >= 20, 'grid has real crosswalk intersections');
  assert.ok(layout.props.length >= 120, 'sidewalks populated with urban furniture');
  assert.equal(layout.ramps.length, 2, 'dual jump ramps flank Central Nexus Plaza');

  const archetypes = new Set(layout.blocks.map((b) => b.archetype));
  assert.equal(archetypes.size, 5, 'all 5 architectural archetypes represented');

  const districts = new Set([
    ...layout.blocks.map((b) => b.district),
    ...layout.ramps.map((r) => r.district),
    ...layout.repairPads.map((p) => p.district),
  ]);
  assert.equal(districts.size, 4, 'all 4 districts represented');
  assert.equal(getDistrictAt(0, 0).id, 'nexus');
  assert.equal(getDistrictAt(240, -240).id, 'shinjuku');
  assert.equal(getDistrictAt(-240, 240).id, 'foundry');
  assert.equal(getDistrictAt(240, 240).id, 'coast');
});

test('city block collision pushes cars outside solid building walls and seawall', () => {
  const layout = createCityLayout();
  const blk = layout.blocks[0];
  const res = resolveCityCollision(layout, blk.x, blk.z, 2.5);
  assert.equal(res.collided, true);

  const sea = resolveCityCollision(layout, COAST_WATERLINE_X + 60, COAST_WATERLINE_Z + 60, 2.5);
  assert.equal(sea.collided, true);
  assert.ok(sea.x <= COAST_WATERLINE_X || sea.z <= COAST_WATERLINE_Z);

  const plaza = resolveCityCollision(layout, 0, 0, 2.5);
  assert.equal(plaza.collided, false);
});

test('laser raycast stops on skyscraper cover and reports buildingId', () => {
  const layout = createCityLayout();
  const blk = layout.blocks[0];
  const hit = raycastCityBuildings(layout, blk.x - blk.w, blk.z, 1, 0, blk.w * 3);
  assert.equal(hit.hit, true);
  assert.equal(hit.buildingId, blk.id);
});

test('findOpenSpawnPoint and getNearestStreetPoint return safe lane coordinates', () => {
  const layout = createCityLayout();
  const pt = findOpenSpawnPoint(layout, 0, 0, 30, 80, 0.3);
  assert.equal(resolveCityCollision(layout, pt.x, pt.z, 2.2).collided, false);
  const st = getNearestStreetPoint(132, -108);
  assert.equal(st.x, 120);
  assert.equal(st.z, -120);
});
