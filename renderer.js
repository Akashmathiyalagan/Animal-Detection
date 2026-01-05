/* -----------------------------------------------------------
   renderer.js — FINAL (MATCHES BACKEND)
   Backend stream endpoint:
     http://PI_IP:5000/video/<CAM_ID>

   Example:
     http://10.113.156.217:5000/video/CAMERA_PI_01
------------------------------------------------------------ */

console.log("💚 renderer.js loaded (FINAL)");

// --------------------------------------------------
// CONFIG
// --------------------------------------------------
const YOLO_STREAM_BASE = "http://10.113.156.217:5000/video/";
const DEFAULT_PI_CAM_ID = "CAMERA_PI_01";
const DEFAULT_PI_STREAM = YOLO_STREAM_BASE + DEFAULT_PI_CAM_ID;

// Firebase (frontend only – safe)
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAQto8-sBACZwVjQKY6sNyBjxc-giAgdSk",
  authDomain: "animal-detection-d1e6b.firebaseapp.com",
  databaseURL: "https://animal-detection-d1e6b-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "animal-detection-d1e6b",
  storageBucket: "animal-detection-d1e6b.appspot.com",
  messagingSenderId: "589547379410",
  appId: "1:589547379410:web:6614d9ba5a97c5b3ae2b0b",
};

// --------------------------------------------------
// DOM HELPERS
// --------------------------------------------------
const el = id => document.getElementById(id);

// --------------------------------------------------
// FIREBASE INIT
// --------------------------------------------------
let db = null;
try {
  firebase.initializeApp(FIREBASE_CONFIG);
  db = firebase.database();
  el("firebaseStatusText").textContent = "Firebase Linked";
  console.log("✅ Firebase connected");
} catch (e) {
  console.error("Firebase init failed", e);
  el("firebaseStatusText").textContent = "Firebase Error";
}

// --------------------------------------------------
// CCTV GRID
// --------------------------------------------------
const cctvGrid = el("cctvGrid");
const cameraTiles = {}; // camId -> elements

function createCameraTile(camId, camData = {}) {
  if (cameraTiles[camId]) return;

  const cell = document.createElement("div");
  cell.className = "cctv-cell";
  cell.id = `tile_${camId}`;

  const title = document.createElement("div");
  title.className = "cctv-title";
  title.textContent = camData.name || camId;

  const img = document.createElement("img");
  img.className = "cctv-video";
  img.alt = camId;
  img.src = `${YOLO_STREAM_BASE}${camId}?cb=${Date.now()}`;
  img.style.background = "#000";

  const status = document.createElement("div");
  status.className = "cctv-status";
  status.textContent = "Connecting...";

  img.onload = () => {
    status.textContent = "Online";
    status.style.color = "#22c55e";
  };

  img.onerror = () => {
    status.textContent = "Offline";
    status.style.color = "#ef4444";
  };

  cell.appendChild(title);
  cell.appendChild(img);
  cell.appendChild(status);
  cctvGrid.appendChild(cell);

  cameraTiles[camId] = { cell, img, status };
}

// --------------------------------------------------
// DEFAULT PI CAMERA (AUTO LOAD)
// --------------------------------------------------
function loadDefaultPiCamera() {
  createCameraTile(DEFAULT_PI_CAM_ID, { name: "Pi Camera" });
}

// --------------------------------------------------
// FIREBASE: CAMERAS LIST
// --------------------------------------------------
if (db) {
  db.ref("cameras").on("value", snap => {
    const cams = snap.val() || {};

    // remove placeholder text
    const noCams = el("noCams");
    if (noCams) noCams.remove();

    Object.entries(cams).forEach(([camId, camData]) => {
      createCameraTile(camId, camData);
    });
  });
}

// --------------------------------------------------
// FIREBASE: DETECTIONS
// --------------------------------------------------
if (db) {
  db.ref("detections").on("value", snap => {
    const detections = snap.val() || {};

    Object.entries(detections).forEach(([camId, det]) => {
      const tile = cameraTiles[camId];
      if (!tile || !det) return;

      const animals = Array.isArray(det.animal_detected)
        ? det.animal_detected.join(", ")
        : det.animal_detected;

      tile.status.textContent = animals
        ? `DETECTED: ${animals}`
        : "Online";

      tile.status.style.color = animals ? "#f59e0b" : "#22c55e";

      // update intel panel
      el("intelLastAnimal").textContent = animals || "-";
      el("intelLastCamera").textContent = `Camera: ${camId}`;
      el("intelLastTime").textContent = det.time || "-";
      el("intelLastLocation").textContent =
        `Lat: ${det.lat ?? "-"}, Lon: ${det.lon ?? "-"}`;
    });
  });
}

// --------------------------------------------------
// ADD CAMERA MODAL
// --------------------------------------------------
el("addCamBtn")?.addEventListener("click", () => {
  el("addCamModal").style.display = "flex";
});

el("closeCamBtn")?.addEventListener("click", () => {
  el("addCamModal").style.display = "none";
});

el("saveCamBtn")?.addEventListener("click", async () => {
  const camId = el("camIdInput").value.trim();
  const camName = el("camNameInput").value.trim();
  const camUrl = el("camUrlInput").value.trim();
  const camLat = el("camLatInput").value || null;
  const camLon = el("camLonInput").value || null;

  if (!camId || !camUrl) {
    alert("Camera ID and URL required");
    return;
  }

  await db.ref(`cameras/${camId}`).set({
    name: camName || camId,
    url: camUrl,
    lat: camLat,
    lon: camLon
  });

  el("addCamModal").style.display = "none";
  alert("Camera added ✅");
});

// --------------------------------------------------
// MAP (BASIC)
// --------------------------------------------------
let map = null;
try {
  map = L.map("map").setView([20.5937, 78.9629], 5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(map);
} catch (e) {
  console.warn("Map not loaded");
}

// --------------------------------------------------
// INIT
// --------------------------------------------------
window.addEventListener("load", () => {
  loadDefaultPiCamera();
  console.log("💚 Dashboard initialized");
});
