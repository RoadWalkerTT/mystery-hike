import {
  CELL,
  CHECK_IN_M,
  DRAW_RADIUS_M,
  acceptFix,
  cellCenter,
  distance,
  pathPoints,
  placeVisible,
  revealAt,
} from "./explore.js";

const { t } = window.i18n;
const SAVE_KEY = "hiking-adventure-demo";
const SAMPLE_FRIENDS = [
  { id: "shan", xp: 420 },
  { id: "hai", xp: 260 },
];

const statsEl = document.querySelector("#stats");
const statusEl = document.querySelector("#status");
const levelEl = document.querySelector("#level");
const sheet = document.querySelector("#sheet");
const sheetBody = document.querySelector("#sheet-body");

let data = null;
let map = null;
let markers = new Map();
let fogCanvas = null;
let watchId = null;
let walking = false;
let walkToken = 0;
let fragmentTotals = new Map();

const state = loadState();

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
    return {
      cells: saved.cells || {},
      checked: saved.checked || {},
      xp: saved.xp || 0,
      here: Array.isArray(saved.here) ? saved.here : null,
    };
  } catch {
    return { cells: {}, checked: {}, xp: 0, here: null };
  }
}

function saveState() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

function label(item) {
  const names = item.name || {};
  return names[window.i18n.locale] || names.en || item.id;
}

function percent(part, total) {
  if (!total) return "0%";
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function fragmentOf(lat, lng) {
  return data.fragments.find(
    (fragment) => lat >= fragment.south && lat < fragment.north && lng >= fragment.west && lng < fragment.east,
  );
}

function countFragmentCells(fragment) {
  let total = 0;
  const i0 = Math.floor(fragment.south / CELL);
  const i1 = Math.floor((fragment.north - 0.0000001) / CELL);
  const j0 = Math.floor(fragment.west / CELL);
  const j1 = Math.floor((fragment.east - 0.0000001) / CELL);
  for (let i = i0; i <= i1; i += 1) {
    for (let j = j0; j <= j1; j += 1) {
      const [lat, lng] = cellCenter(`${i}:${j}`);
      if (lat >= fragment.south && lat < fragment.north && lng >= fragment.west && lng < fragment.east) total += 1;
    }
  }
  return total;
}

function revealedIn(fragment) {
  let count = 0;
  for (const key of Object.keys(state.cells)) {
    const [lat, lng] = cellCenter(key);
    if (lat >= fragment.south && lat < fragment.north && lng >= fragment.west && lng < fragment.east) count += 1;
  }
  return count;
}

function cityTotals() {
  let revealed = 0;
  let total = 0;
  for (const fragment of data.fragments) {
    revealed += revealedIn(fragment);
    total += fragmentTotals.get(fragment.id) || 0;
  }
  return { revealed, total };
}

function level() {
  return 1 + Math.floor(state.xp / 40);
}

function badges() {
  const earned = [];
  if (Object.keys(state.checked).length > 0) earned.push(t("badgeFirst"));
  if (Object.keys(state.cells).length >= 20) earned.push(t("badgeFog"));
  return earned;
}

function setStatus(message, isError = false) {
  statusEl.textContent = message || "";
  statusEl.classList.toggle("error", Boolean(isError && message));
}

function renderStats() {
  const city = cityTotals();
  const here = fragmentOf(map.getCenter().lat, map.getCenter().lng);
  const fragmentText = here
    ? t("fragmentProgress", {
        name: label(here),
        percent: percent(revealedIn(here), fragmentTotals.get(here.id)),
      })
    : "";
  statsEl.textContent = [t("cityProgress", { percent: percent(city.revealed, city.total) }), fragmentText, t("footprint", { n: Object.keys(state.cells).length })]
    .filter(Boolean)
    .join(" · ");
  levelEl.textContent = t("level", { n: level() });
  document.querySelector("#walk").textContent = walking ? t("walking") : t("walk");
  document.querySelector("#gps").textContent = watchId == null ? t("gps") : t("gpsOn");
}

function reveal(lat, lng) {
  const added = revealAt(state.cells, lat, lng);
  if (added) state.xp += added * 2;
  return added;
}

function checkIn(lat, lng) {
  for (const place of data.places) {
    if (state.checked[place.id]) continue;
    if (distance(lat, lng, place.lat, place.lng) > CHECK_IN_M) continue;
    state.checked[place.id] = { note: "" };
    state.xp += 50;
    setStatus(t("checkedIn", { name: label(place) }));
    refreshMarkers();
  }
}

function visit(lat, lng) {
  state.here = [lat, lng];
  reveal(lat, lng);
  checkIn(lat, lng);
  saveState();
  refreshMarkers();
  drawFog();
  renderStats();
}

function drawFog() {
  if (!fogCanvas || !map) return;
  const size = map.getSize();
  L.DomUtil.setPosition(fogCanvas, map.containerPointToLayerPoint([0, 0]));
  const ratio = window.devicePixelRatio || 1;
  fogCanvas.width = size.x * ratio;
  fogCanvas.height = size.y * ratio;
  fogCanvas.style.width = `${size.x}px`;
  fogCanvas.style.height = `${size.y}px`;
  const ctx = fogCanvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size.x, size.y);
  ctx.fillStyle = "rgba(12, 24, 18, 0.78)";
  ctx.fillRect(0, 0, size.x, size.y);
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  for (const key of Object.keys(state.cells)) {
    const [lat, lng] = cellCenter(key);
    const center = map.latLngToContainerPoint([lat, lng]);
    const edge = map.latLngToContainerPoint([lat, lng + DRAW_RADIUS_M / (111320 * Math.cos((lat * Math.PI) / 180))]);
    const radius = Math.max(8, Math.abs(edge.x - center.x));
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}

function refreshMarkers() {
  for (const place of data.places) {
    const marker = markers.get(place.id);
    const visible = placeVisible(place, state);
    if (!visible) {
      if (map.hasLayer(marker)) map.removeLayer(marker);
      continue;
    }
    if (!map.hasLayer(marker)) marker.addTo(map);
    const checked = Boolean(state.checked[place.id]);
    marker.setStyle({
      color: checked ? "#1f6b45" : "#a33b24",
      fillColor: checked ? "#2f6b4f" : "#f6f1e4",
      fillOpacity: 0.95,
    });
    marker.bindTooltip(`${label(place)} · ${checked ? t("checked") : t("locked")}`, { direction: "top" });
  }
}

async function sampleWalk() {
  if (walking) return;
  walking = true;
  const token = ++walkToken;
  renderStats();
  const points = pathPoints(data.walk, 40);
  map.setView(points[0], 15);
  for (let index = 0; index < points.length; index += 1) {
    if (token !== walkToken) return;
    const [lat, lng] = points[index];
    visit(lat, lng);
    if (index % 2 === 0) {
      map.panTo([lat, lng], { animate: false });
      await new Promise((resolve) => setTimeout(resolve, 160));
    }
  }
  walking = false;
  renderStats();
}

function toggleGps() {
  if (watchId != null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    renderStats();
    return;
  }
  if (!navigator.geolocation) {
    setStatus(t("gpsNeed"), true);
    return;
  }
  watchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, accuracy } = position.coords;
      if (!acceptFix(accuracy)) {
        setStatus(t("gpsWeak", { n: Math.round(accuracy || 0) }));
        return;
      }
      visit(latitude, longitude);
      map.panTo([latitude, longitude]);
    },
    () => {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      renderStats();
      setStatus(t("gpsDenied"), true);
    },
    { enableHighAccuracy: true, maximumAge: 2000 },
  );
  renderStats();
}

function openSheet(title, kicker, html) {
  document.querySelector("#sheet-kicker").textContent = kicker;
  document.querySelector("#sheet-title").textContent = title;
  sheetBody.innerHTML = html;
  sheet.hidden = false;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function showFragments() {
  const items = data.fragments
    .map((fragment) => {
      const opened = revealedIn(fragment);
      const total = fragmentTotals.get(fragment.id);
      return `<li><strong>${escapeHtml(label(fragment))}</strong> ${percent(opened, total)}</li>`;
    })
    .join("");
  openSheet(t("fragments"), t("brand"), `<ul class="sheet-list">${items}</ul>`);
}

function showPlaces() {
  const items = data.places
    .map((place) => {
      const kind = place.kind === "peak" ? t("kindPeak") : t("kindAttraction");
      if (!placeVisible(place, state)) {
        return `<li><strong>${escapeHtml(label(place))}</strong> <span>${kind} · ${t("hidden")}</span></li>`;
      }
      const checked = Boolean(state.checked[place.id]);
      return `<li><button type="button" data-place="${place.id}">${escapeHtml(label(place))}</button> <span>${kind} · ${checked ? t("checked") : t("locked")}</span></li>`;
    })
    .join("");
  openSheet(t("placesTitle"), t("places"), `<p>${t("placesHelp")}</p><ul class="sheet-list">${items}</ul>`);
  sheetBody.querySelectorAll("[data-place]").forEach((button) => {
    button.addEventListener("click", () => {
      const place = data.places.find((item) => item.id === button.dataset.place);
      map.setView([place.lat, place.lng], 15);
      sheet.hidden = true;
    });
  });
}

function showBook() {
  const blocks = data.places
    .map((place) => {
      const visitRecord = state.checked[place.id];
      if (!visitRecord) {
        return `<article><h3>${escapeHtml(label(place))}</h3><p>${t("locked")}</p></article>`;
      }
      const tip = place.tip?.[window.i18n.locale] || place.tip?.en || t("noTip");
      return `<article data-book="${place.id}">
        <h3>${escapeHtml(label(place))}</h3>
        <p>${escapeHtml(tip)}</p>
        <label>${t("yourNote")}</label>
        <textarea>${escapeHtml(visitRecord.note || "")}</textarea>
        <button type="button" class="primary" data-save="${place.id}">${t("saveNote")}</button>
      </article>`;
    })
    .join("");
  openSheet(t("bookTitle"), t("book"), `<p>${t("bookHelp")}</p>${blocks}`);
  sheetBody.querySelectorAll("[data-save]").forEach((button) => {
    button.addEventListener("click", () => {
      const article = button.closest("[data-book]");
      state.checked[button.dataset.save].note = article.querySelector("textarea").value.trim();
      saveState();
      setStatus(t("savedNote"));
    });
  });
}

function showRanks() {
  const rows = [
    { name: t("you"), xp: state.xp },
    { name: t("sampleA"), xp: SAMPLE_FRIENDS[0].xp },
    { name: t("sampleB"), xp: SAMPLE_FRIENDS[1].xp },
  ].sort((a, b) => b.xp - a.xp);
  const earned = badges();
  openSheet(
    t("ranksTitle"),
    t("ranks"),
    `<p>${t("ranksHelp")}</p>
     <ol class="sheet-list">${rows.map((row) => `<li><strong>${escapeHtml(row.name)}</strong> ${t("xp", { n: row.xp })}</li>`).join("")}</ol>
     <h3>${t("badges")}</h3>
     <p>${earned.length ? earned.map(escapeHtml).join(" · ") : t("noneYet")}</p>
     <button type="button" class="danger" id="reset-demo">${t("reset")}</button>`,
  );
  document.querySelector("#reset-demo").addEventListener("click", () => {
    if (!confirm(t("confirmReset"))) return;
    walkToken += 1;
    walking = false;
    state.cells = {};
    state.checked = {};
    state.xp = 0;
    state.here = null;
    saveState();
    refreshMarkers();
    drawFog();
    renderStats();
    sheet.hidden = true;
    setStatus("");
  });
}

function setupMap() {
  map = L.map("map", { zoomControl: true }).setView([22.279, 114.155], 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(map);
  fogCanvas = document.createElement("canvas");
  fogCanvas.className = "fog-canvas";
  map.getPane("overlayPane").appendChild(fogCanvas);
  for (const place of data.places) {
    const marker = L.circleMarker([place.lat, place.lng], {
      radius: 8,
      weight: 2,
      color: "#a33b24",
      fillColor: "#f6f1e4",
      fillOpacity: 0.95,
    });
    marker.on("click", () => {
      map.setView([place.lat, place.lng], 16);
      showBook();
    });
    markers.set(place.id, marker);
  }
  map.on("move zoom resize", () => {
    drawFog();
    renderStats();
  });
  refreshMarkers();
  drawFog();
  renderStats();
}

document.querySelector("#walk").addEventListener("click", () => sampleWalk());
document.querySelector("#gps").addEventListener("click", () => toggleGps());
document.querySelector("#open-fragments").addEventListener("click", () => showFragments());
document.querySelector("#open-places").addEventListener("click", () => showPlaces());
document.querySelector("#open-book").addEventListener("click", () => showBook());
document.querySelector("#open-ranks").addEventListener("click", () => showRanks());
document.querySelector("#close-sheet").addEventListener("click", () => {
  sheet.hidden = true;
});
window.addEventListener("localechange", () => {
  refreshMarkers();
  renderStats();
  if (!sheet.hidden) sheet.hidden = true;
});

const response = await fetch("/places.json");
data = await response.json();
for (const fragment of data.fragments) fragmentTotals.set(fragment.id, countFragmentCells(fragment));
setupMap();
