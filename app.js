/* app.js - Firestore + static frontend (CRUD + Barcode Scan)
 *
 * Voraussetzungen:
 * - In index.html sind die Firebase-SDKs geladen (firebase-app.js + firebase-firestore.js)
 * - Für Scan: zxing wird dynamisch per CDN importiert
 *
 * Trage deine Firebase-Config weiter unten ein.
 */

/* =========================
   Firebase-Konfiguration
   =========================
   Ersetze die Platzhalter hier mit deinen Werten aus:
   Firebase Console -> Project settings -> Your apps -> SDK snippet
*/
const firebaseConfig = {
  apiKey: "FILL_IN_API_KEY",
  authDomain: "FILL_IN_AUTHDOMAIN",
  projectId: "FILL_IN_PROJECTID",
  storageBucket: "FILL_IN_STORAGEBUCKET",
  messagingSenderId: "FILL_IN_MSG_SENDER",
  appId: "FILL_IN_APPID"
};

// Initialize Firebase (namespaced API expected in index.html scripts)
if (!window.firebase || !window.firebase.initializeApp) {
  console.error("Firebase SDK nicht gefunden. Stelle sicher, dass firebase-app.js und firebase-firestore.js in index.html eingebunden sind.");
} else {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();

// ----------------- DOM Selektoren -----------------
const tbody = document.querySelector("#items-table tbody");
const emptyMsg = document.getElementById("empty-msg");
const btnNew = document.getElementById("btn-new");
const btnScan = document.getElementById("btn-scan");
const searchInput = document.getElementById("search");
const modal = document.getElementById("modal");
const scannerModal = document.getElementById("scanner");
const itemForm = document.getElementById("item-form");
const modalTitle = document.getElementById("modal-title");
const cancelBtn = document.getElementById("cancel");
const stopScanBtn = document.getElementById("stop-scan");
const videoContainer = document.getElementById("video-container");

let editId = null;
let currentItems = [];
let codeReader = null;

// ----------------- Firestore CRUD -----------------
async function loadItems(filter = "") {
  try {
    const snapshot = await db.collection("items").orderBy("addedAt", "desc").get();
    const items = snapshot.docs.map(doc => {
      const d = doc.data();
      return {
        id: doc.id,
        name: d.name || d.artikelname || "",
        quantity: d.quantity ?? d.anzahl ?? 0,
        unit: d.unit || "",
        expiry: d.expiry || d.mhd || null,
        category: d.category || d.kategorie || "",
        barcode: d.barcode || "",
        notes: d.notes || "",
        addedAt: d.addedAt ? (d.addedAt.toDate ? d.addedAt.toDate() : new Date(d.addedAt)) : null
      };
    });

    // Client-side filter (einfache Suche)
    const f = (filter || "").toLowerCase();
    currentItems = items.filter(i =>
      !f ||
      (i.name && i.name.toLowerCase().includes(f)) ||
      (i.barcode && i.barcode.includes(f))
    );

    renderTable(currentItems);
  } catch (err) {
    console.error("loadItems:", err);
    alert("Fehler beim Laden der Items. Siehe Konsole.");
  }
}

async function createItem(item) {
  try {
    const toSave = {
      name: item.name || null,
      quantity: typeof item.quantity === "number" ? item.quantity : Number(item.quantity) || 0,
      unit: item.unit || null,
      expiry: item.expiry || null,
      category: item.category || null,
      barcode: item.barcode || null,
      notes: item.notes || null,
      addedAt: firebase.firestore.Timestamp.now()
    };
    const ref = await db.collection("items").add(toSave);
    return ref.id;
  } catch (err) {
    throw err;
  }
}

async function updateItem(id, updates) {
  try {
    const toUpdate = Object.assign({}, updates);
    // Wenn expiry als string übergeben wurde, belassen wir es als string; optional konvertieren
    await db.collection("items").doc(id).update(toUpdate);
  } catch (err) {
    throw err;
  }
}

async function deleteItem(id) {
  try {
    await db.collection("items").doc(id).delete();
  } catch (err) {
    throw err;
  }
}

// ----------------- UI Render -----------------
function renderTable(items) {
  tbody.innerHTML = "";
  if (!items || items.length === 0) {
    emptyMsg.style.display = "block";
    return;
  }
  emptyMsg.style.display = "none";

  for (const it of items) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(it.name || "")}</td>
      <td>${it.expiry ? formatDate(it.expiry) : ""}</td>
      <td>${it.quantity ?? ""}</td>
      <td>${escapeHtml(it.category || "")}</td>
      <td>${escapeHtml(it.barcode || "")}</td>
      <td class="actions">
        <button data-action="edit" data-id="${it.id}">Bearbeiten</button>
        <button data-action="plus" data-id="${it.id}">+1</button>
        <button data-action="del" data-id="${it.id}" style="background:#d32f2f;color:#fff">Löschen</button>
      </td>
    `;
    tbody.appendChild(tr);
  }
}

function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, s => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[s]));
}

function formatDate(d) {
  if (!d) return "";
  const dt = (d instanceof Date) ? d : new Date(d);
  return dt.toLocaleDateString();
}

// ----------------- Events -----------------
btnNew.addEventListener("click", () => openModal());
cancelBtn.addEventListener("click", closeModal);
searchInput.addEventListener("input", (e) => loadItems(e.target.value));

// Table-Buttons
tbody.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("button");
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;
  if (action === "edit") {
    const item = currentItems.find(x => String(x.id) === String(id));
    if (item) openModal(item);
  } else if (action === "plus") {
    try {
      const item = currentItems.find(x => String(x.id) === String(id));
      const newQty = (item.quantity || 0) + 1;
      await updateItem(id, { quantity: newQty });
      await loadItems(searchInput.value);
    } catch (e) { console.error(e); alert("Fehler beim Aktualisieren"); }
  } else if (action === "del") {
    if (!confirm("Wirklich löschen?")) return;
    try {
      await deleteItem(id);
      await loadItems(searchInput.value);
    } catch (e) { console.error(e); alert("Fehler beim Löschen"); }
  }
});

// Formular Submit
itemForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(itemForm);
  const payload = {
    name: fd.get("artikelname") || null,
    expiry: fd.get("mhd") || null,
    quantity: fd.get("anzahl") ? Number(fd.get("anzahl")) : 0,
    category: fd.get("kategorie") || null,
    barcode: fd.get("barcode") || null,
    notes: fd.get("notes") || null,
    unit: fd.get("unit") || null
  };

  try {
    if (editId) {
      await updateItem(editId, payload);
    } else {
      await createItem(payload);
    }
    closeModal();
    itemForm.reset();
    editId = null;
    await loadItems(searchInput.value);
  } catch (err) {
    console.error("save:", err);
    alert("Fehler beim Speichern. Siehe Konsole.");
  }
});

// ----------------- Modal -----------------
function openModal(item = null) {
  modal.classList.remove("hidden");
  if (item) {
    modalTitle.textContent = "Artikel bearbeiten";
    editId = item.id;
    itemForm.artikelname.value = item.name || "";
    itemForm.mhd.value = item.expiry ? (typeof item.expiry === "string" ? item.expiry : item.expiry.toISOString().split("T")[0]) : "";
    itemForm.anzahl.value = item.quantity ?? 1;
    itemForm.kategorie.value = item.category || "";
    itemForm.barcode.value = item.barcode || "";
    itemForm.notes ? itemForm.notes.value = item.notes || "" : null;
    itemForm.unit ? itemForm.unit.value = item.unit || "" : null;
  } else {
    modalTitle.textContent = "Neuer Artikel";
    editId = null;
    itemForm.reset();
    itemForm.anzahl.value = 1;
  }
}
function closeModal() {
  modal.classList.add("hidden");
  editId = null;
}

// ----------------- Barcode Scan (zxing) -----------------
btnScan.addEventListener("click", startScan);
stopScanBtn.addEventListener("click", stopScan);

async function startScan() {
  scannerModal.classList.remove("hidden");
  videoContainer.innerHTML = "";
  try {
    const ZXing = await import("https://cdn.jsdelivr.net/npm/@zxing/library@0.19.1/esm/index.min.js");
    codeReader = new ZXing.BrowserMultiFormatReader();
    const videoEl = document.createElement("video");
    videoContainer.appendChild(videoEl);

    await codeReader.decodeFromVideoDevice(null, videoEl, (result, err) => {
      if (result) {
        const code = result.getText();
        onBarcodeDetected(code);
        stopScan();
      } else if (err && !(err instanceof ZXing.NotFoundException)) {
        console.warn(err);
      }
    });
  } catch (err) {
    console.error("startScan:", err);
    alert("Fehler beim Starten der Kamera. Erlaube Kamera und versuche es erneut.");
    stopScan();
  }
}

function stopScan() {
  try {
    if (codeReader) codeReader.reset();
  } catch (e) { /* ignore */ }
  scannerModal.classList.add("hidden");
  videoContainer.innerHTML = "";
}

async function onBarcodeDetected(code) {
  try {
    const snapshot = await db.collection("items").where("barcode", "==", code).limit(1).get();
    if (!snapshot.empty) {
      const doc = snapshot.docs[0];
      const data = doc.data();
      openModal({
        id: doc.id,
        name: data.name || "",
        quantity: data.quantity ?? 0,
        expiry: data.expiry || null,
        category: data.category || "",
        barcode: data.barcode || "",
        notes: data.notes || ""
      });
      alert(`Barcode gefunden: ${code}. Artikel wird zur Bearbeitung geöffnet.`);
    } else {
      openModal();
      itemForm.barcode.value = code;
      alert(`Kein Eintrag mit Barcode ${code} gefunden. Erstelle neuen Artikel.`);
    }
  } catch (err) {
    console.error("onBarcodeDetected:", err);
    alert("Fehler bei Suche nach Barcode.");
  }
}

// ----------------- Init -----------------
window.addEventListener("load", () => {
  loadItems();
});