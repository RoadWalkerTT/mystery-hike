export const CELL = 0.0018;
export const REVEAL_M = 280;
export const CHECK_IN_M = 110;
export const NEAR_M = 400;
export const GPS_MAX_ACCURACY_M = 50;
export const DRAW_RADIUS_M = 240;
export const AREA_BONUS_XP = 200;

export function distance(lat1, lng1, lat2, lng2) {
  const earth = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(a));
}

export function cellCenter(key) {
  const [i, j] = key.split(":").map(Number);
  return [(i + 0.5) * CELL, (j + 0.5) * CELL];
}

export function cellKey(lat, lng) {
  return `${Math.floor(lat / CELL)}:${Math.floor(lng / CELL)}`;
}

export function indexAreas(areas) {
  const byCell = new Map();
  for (const area of areas) {
    for (const key of area.cells) {
      if (!byCell.has(key)) byCell.set(key, area.id);
    }
  }
  return byCell;
}

export function areaProgress(area, cells) {
  let revealed = 0;
  for (const key of area.cells) if (cells[key]) revealed += 1;
  return revealed;
}

export function cityProgress(areas, cells) {
  let total = 0;
  let revealed = 0;
  for (const area of areas) {
    total += area.cells.length;
    revealed += areaProgress(area, cells);
  }
  return { revealed, total };
}

export function collectAreaBonuses(areas, cells, awarded) {
  const next = Array.isArray(awarded) ? awarded.slice() : [];
  const have = new Set(next);
  let xp = 0;
  const completed = [];
  for (const area of areas) {
    const id = `area:${area.id}`;
    if (have.has(id) || area.cells.length === 0) continue;
    if (areaProgress(area, cells) < area.cells.length) continue;
    next.push(id);
    have.add(id);
    xp += AREA_BONUS_XP;
    completed.push(area.id);
  }
  return { awarded: next, xp, completed };
}

export function acceptFix(accuracy) {
  return Number.isFinite(accuracy) && accuracy <= GPS_MAX_ACCURACY_M;
}

export function revealAt(cells, lat, lng) {
  const dLat = REVEAL_M / 111320;
  const dLng = REVEAL_M / (111320 * Math.cos((lat * Math.PI) / 180));
  const i0 = Math.floor((lat - dLat) / CELL);
  const i1 = Math.floor((lat + dLat) / CELL);
  const j0 = Math.floor((lng - dLng) / CELL);
  const j1 = Math.floor((lng + dLng) / CELL);
  let added = 0;
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      const key = `${i}:${j}`;
      const [clat, clng] = cellCenter(key);
      if (distance(lat, lng, clat, clng) > REVEAL_M) continue;
      if (cells[key]) continue;
      cells[key] = 1;
      added += 1;
    }
  }
  return added;
}

export function placeVisible(place, state) {
  if (state.checked?.[place.id]) return true;
  if (state.here && distance(state.here[0], state.here[1], place.lat, place.lng) <= NEAR_M) return true;
  for (const key of Object.keys(state.cells || {})) {
    const [lat, lng] = cellCenter(key);
    if (distance(lat, lng, place.lat, place.lng) <= NEAR_M) return true;
  }
  return false;
}

export function pathPoints(coords, stepM) {
  const points = [];
  for (let index = 0; index < coords.length - 1; index += 1) {
    const [lat1, lng1] = coords[index];
    const [lat2, lng2] = coords[index + 1];
    const steps = Math.max(1, Math.ceil(distance(lat1, lng1, lat2, lng2) / stepM));
    for (let step = 0; step < steps; step += 1) {
      const blend = step / steps;
      points.push([lat1 + (lat2 - lat1) * blend, lng1 + (lng2 - lng1) * blend]);
    }
  }
  points.push(coords[coords.length - 1]);
  return points;
}

export function footprintParts(cells) {
  const pending = new Set(Object.keys(cells));
  let parts = 0;
  for (const start of pending) {
    parts += 1;
    const stack = [start];
    pending.delete(start);
    while (stack.length) {
      const [i, j] = stack.pop().split(":").map(Number);
      for (let di = -1; di <= 1; di += 1) {
        for (let dj = -1; dj <= 1; dj += 1) {
          const key = `${i + di}:${j + dj}`;
          if (!pending.has(key)) continue;
          pending.delete(key);
          stack.push(key);
        }
      }
    }
  }
  return parts;
}
