import assert from "node:assert/strict";
import test from "node:test";
import places from "../public/places.json" with { type: "json" };
import {
  acceptFix,
  footprintParts,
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

test("a GPS fix wider than 50 m is rejected", () => {
  assert.equal(acceptFix(49), true);
  assert.equal(acceptFix(50), true);
  assert.equal(acceptFix(51), false);
  assert.equal(acceptFix(undefined), false);
});
