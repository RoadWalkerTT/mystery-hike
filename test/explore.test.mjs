import assert from "node:assert/strict";
import test from "node:test";
import places from "../public/places.json" with { type: "json" };
import areasFile from "../public/areas.json" with { type: "json" };
import {
  acceptFix,
  areaProgress,
  cityProgress,
  collectAreaBonuses,
  footprintParts,
  indexAreas,
  pathPoints,
  placeVisible,
  revealAt,
  CHECK_IN_M,
  distance,
} from "../public/explore.js";

function walked() {
  const cells = {};
  let here = null;
  for (const [lat, lng] of pathPoints(places.walk, 40)) {
    revealAt(cells, lat, lng);
    here = [lat, lng];
  }
  return { cells, here, checked: {} };
}

test("sample walk opens one connected ribbon", () => {
  const state = walked();
  assert.equal(footprintParts(state.cells), 1);
  assert.ok(Object.keys(state.cells).length > 20);
});

test("sample walk reveals Garden Road and Victoria Peak only", () => {
  const state = walked();
  const visible = places.places.filter((place) => placeVisible(place, state)).map((place) => place.id);
  assert.deepEqual(visible.sort(), ["garden-road", "victoria-peak"]);
  const reached = places.places.filter(
    (place) => distance(state.here[0], state.here[1], place.lat, place.lng) <= CHECK_IN_M,
  );
  assert.deepEqual(reached.map((place) => place.id), ["victoria-peak"]);
});

test("a checked-in place stays visible away from the walk", () => {
  const place = places.places.find((item) => item.id === "lion-rock");
  assert.equal(placeVisible(place, { cells: {}, checked: {}, here: null }), false);
  assert.equal(placeVisible(place, { cells: {}, checked: { "lion-rock": { note: "" } }, here: null }), true);
});

test("the sample walk opens several Hong Kong Island areas and does not finish one", () => {
  const state = walked();
  const progress = cityProgress(areasFile.areas, state.cells);
  assert.ok(progress.revealed > 20);
  assert.ok(progress.revealed < progress.total);
  const opened = areasFile.areas.filter((area) => areaProgress(area, state.cells) > 0);
  assert.ok(opened.length >= 2);
  assert.equal(opened.every((area) => area.districtId === "central-western"), true);
  const bonus = collectAreaBonuses(areasFile.areas, state.cells, []);
  assert.equal(bonus.xp, 0);
});

test("finishing an area pays the bonus once", () => {
  const area = { id: "tiny", cells: ["1:1", "1:2"] };
  const first = collectAreaBonuses([area], { "1:1": 1, "1:2": 1 }, []);
  assert.equal(first.xp, 200);
  assert.deepEqual(first.completed, ["tiny"]);
  const second = collectAreaBonuses([area], { "1:1": 1, "1:2": 1 }, first.awarded);
  assert.equal(second.xp, 0);
});

test("island area cells do not overlap", () => {
  const index = indexAreas(areasFile.areas);
  const listed = areasFile.areas.reduce((sum, area) => sum + area.cells.length, 0);
  assert.equal(index.size, listed);
  assert.equal(areasFile.districts.length, 4);
});

test("a GPS fix wider than 50 m is rejected", () => {
  assert.equal(acceptFix(49), true);
  assert.equal(acceptFix(50), true);
  assert.equal(acceptFix(51), false);
  assert.equal(acceptFix(undefined), false);
});
