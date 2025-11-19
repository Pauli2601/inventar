const apiBase = window.location.origin; // wenn Frontend und API auf Render zusammen laufen

async function loadItems() {
  const res = await fetch(apiBase + "/items");
  const items = await res.json();
  const ul = document.getElementById("items");
  ul.innerHTML = "";
  items.forEach(i => {
    const li = document.createElement("li");
    li.textContent = `${i.id} | ${i.Artikelname} | ${i.MHD} | ${i.Anzahl}`;
    ul.appendChild(li);
  });
}

document.getElementById("scanBtn").addEventListener("click", async () => {
  // einfacher Kameratest: zeigt Video-Stream
  const wrap = document.getElementById("videoWrap");
  wrap.innerHTML = "";
  const video = document.createElement("video");
  video.width = 300;
  video.autoplay = true;
  wrap.appendChild(video);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = stream;
    // Für Barcode-Scan später: hier ZXing/Quagga integrieren und Frames auswerten
  } catch (e) {
    alert("Kamera-Zugriff fehlgeschlagen: " + e);
  }
});

loadItems();