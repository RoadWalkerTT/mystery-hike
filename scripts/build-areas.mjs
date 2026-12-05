import { writeFile } from "node:fs/promises";
import { CELL, cellCenter } from "../public/explore.js";
import districts from "../data/osm/districts.json" with { type: "json" };
import places from "../data/osm/places.json" with { type: "json" };

const LAT_STEP = 0.012;
const LNG_STEP = 0.013;
const ORIGIN_LAT = 22.19;
const ORIGIN_LNG = 114.1;
const MIN_CELLS = 8;
const NAME_LIMIT_M = 2200;

const DISTRICT_ORDER = [
  {
    id: "central-western",
    source: "central-western",
    name: { "zh-Hant": "中西區", en: "Central and Western" },
  },
  {
    id: "wan-chai",
    source: "wan-chai",
    name: { "zh-Hant": "灣仔區", en: "Wan Chai" },
  },
  {
    id: "eastern",
    source: "eastern",
    name: { "zh-Hant": "東區", en: "Eastern" },
  },
  {
    id: "southern",
    source: "southern",
    name: { "zh-Hant": "南區", en: "Southern" },
  },
];

const COMPASS = [
  { id: "n", en: "North", "zh-Hant": "北" },
  { id: "ne", en: "Northeast", "zh-Hant": "東北" },
  { id: "e", en: "East", "zh-Hant": "東" },
  { id: "se", en: "Southeast", "zh-Hant": "東南" },
  { id: "s", en: "South", "zh-Hant": "南" },
  { id: "sw", en: "Southwest", "zh-Hant": "西南" },
  { id: "w", en: "West", "zh-Hant": "西" },
  { id: "nw", en: "Northwest", "zh-Hant": "西北" },
];

function ringContains(ring, lng, lat) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = (yi > lat) !== (yj > lat);
    if (crosses && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function multiContains(multi, lng, lat) {
  for (const polygon of multi.coordinates) {
    if (!ringContains(polygon[0], lng, lat)) continue;
    const inHole = polygon.slice(1).some((hole) => ringContains(hole, lng, lat));
    if (!inHole) return true;
  }
  return false;
}

function bbox(multi) {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const polygon of multi.coordinates) {
    for (const [lng, lat] of polygon[0]) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  return { south, north, west, east };
}

function squaresFor(multi) {
  const bounds = bbox(multi);
  const squares = [];
  for (let south = ORIGIN_LAT; south < bounds.north; south += LAT_STEP) {
    if (south + LAT_STEP <= bounds.south) continue;
    for (let west = ORIGIN_LNG; west < bounds.east; west += LNG_STEP) {
      if (west + LNG_STEP <= bounds.west) continue;
      const lat = south + LAT_STEP / 2;
      const lng = west + LNG_STEP / 2;
      if (!multiContains(multi, lng, lat)) continue;
      squares.push({ south, north: +(south + LAT_STEP).toFixed(6), west, east: +(west + LNG_STEP).toFixed(6), lat, lng });
      squares[squares.length - 1].south = +south.toFixed(6);
      squares[squares.length - 1].west = +west.toFixed(6);
    }
  }
  return squares;
}

function cellsFor(square, multi, used) {
  const keys = [];
  const i0 = Math.floor(square.south / CELL);
  const i1 = Math.floor((square.north - 1e-9) / CELL);
  const j0 = Math.floor(square.west / CELL);
  const j1 = Math.floor((square.east - 1e-9) / CELL);
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      const key = `${i}:${j}`;
      if (used.has(key)) continue;
      const [lat, lng] = cellCenter(key);
      if (lat < square.south || lat >= square.north || lng < square.west || lng >= square.east) continue;
      if (!multiContains(multi, lng, lat)) continue;
      keys.push(key);
    }
  }
  return keys;
}

function nearestPlace(placesInDistrict, lat, lng) {
  let best = null;
  let bestDistance = Infinity;
  for (const place of placesInDistrict) {
    const dLat = (place.lat - lat) * 111320;
    const dLng = (place.lng - lng) * 111320 * Math.cos((lat * Math.PI) / 180);
    const distance = Math.hypot(dLat, dLng);
    if (distance < bestDistance) {
      best = place;
      bestDistance = distance;
    }
  }
  return bestDistance <= NAME_LIMIT_M ? { place: best, distance: bestDistance } : null;
}

function compassOf(place, lat, lng) {
  const angle = Math.atan2(lng - place.lng, lat - place.lat);
  const index = Math.round(angle / (Math.PI / 4));
  return COMPASS[(index + 8) % 8];
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const namedPlaces = places.elements
  .map((element) => {
    const tags = element.tags || {};
    const en = tags["name:en"] || tags.name;
    const zh = tags["name:zh-Hant"] || tags["name:zh"] || tags.name;
    if (!en || !zh) return null;
    return { id: String(element.id), lat: element.lat, lng: element.lon, en, zh };
  })
  .filter(Boolean);

const used = new Set();
const areas = [];
for (const district of DISTRICT_ORDER) {
  const multi = districts[district.source];
  const localPlaces = namedPlaces.filter((place) => multiContains(multi, place.lng, place.lat));
  const squares = squaresFor(multi)
    .map((square) => ({ ...square, cells: cellsFor(square, multi, used) }))
    .filter((square) => square.cells.length >= MIN_CELLS);
  for (const square of squares) for (const key of square.cells) used.add(key);
  const groups = new Map();
  let plain = 0;
  for (const square of squares) {
    const near = nearestPlace(localPlaces, square.lat, square.lng);
    if (!near) {
      plain += 1;
      areas.push({
        id: `${district.id}-plain-${plain}`,
        districtId: district.id,
        name: {
          "zh-Hant": `${district.name["zh-Hant"]} ${plain}`,
          en: `${district.name.en} ${plain}`,
        },
        south: square.south,
        north: square.north,
        west: square.west,
        east: square.east,
        cells: square.cells,
      });
      continue;
    }
    if (!groups.has(near.place.id)) groups.set(near.place.id, { place: near.place, squares: [] });
    groups.get(near.place.id).squares.push(square);
  }
  for (const group of groups.values()) {
    const closest = group.squares.reduce((best, square) => {
      const dLat = (square.lat - group.place.lat) * 111320;
      const dLng = (square.lng - group.place.lng) * 111320 * Math.cos((square.lat * Math.PI) / 180);
      const distance = Math.hypot(dLat, dLng);
      return distance < best.distance ? { square, distance } : best;
    }, { square: null, distance: Infinity }).square;
    const usedIds = new Set(areas.map((area) => area.id));
    for (const square of group.squares) {
      const compass = square === closest ? null : compassOf(group.place, square.lat, square.lng);
      let id = slug(`${district.id}-${group.place.en}-${compass ? compass.id : "core"}`);
      let nameEn = compass ? `${group.place.en} ${compass.en}` : group.place.en;
      let nameZh = compass ? `${group.place.zh}${compass["zh-Hant"]}` : group.place.zh;
      let extra = 2;
      while (usedIds.has(id)) {
        id = slug(`${district.id}-${group.place.en}-${compass ? compass.id : "core"}-${extra}`);
        nameEn = `${compass ? `${group.place.en} ${compass.en}` : group.place.en} ${extra}`;
        nameZh = `${compass ? `${group.place.zh}${compass["zh-Hant"]}` : group.place.zh} ${extra}`;
        extra += 1;
      }
      usedIds.add(id);
      areas.push({
        id,
        districtId: district.id,
        name: { "zh-Hant": nameZh, en: nameEn },
        south: square.south,
        north: square.north,
        west: square.west,
        east: square.east,
        cells: square.cells,
      });
    }
  }
}

const payload = {
  source: "OpenStreetMap",
  license: "ODbL",
  fetched: "2026-12-06",
  note: "Hong Kong Island districts, split into about 1.3 km squares and named from the nearest OpenStreetMap neighbourhood inside the district.",
  districts: DISTRICT_ORDER.map(({ id, name }) => ({ id, name })),
  areas,
};

await writeFile(new URL("../public/areas.json", import.meta.url), `${JSON.stringify(payload)}\n`);
const counts = new Map();
for (const area of areas) counts.set(area.districtId, (counts.get(area.districtId) || 0) + 1);
console.log(
  `areas ${areas.length}`,
  [...counts.entries()].map(([id, count]) => `${id}:${count}`).join(" "),
  `cells ${areas.reduce((sum, area) => sum + area.cells.length, 0)}`,
);
for (const area of areas) console.log(`${area.districtId}  ${area.cells.length.toString().padStart(3)}  ${area.name.en} / ${area.name["zh-Hant"]}`);
