let socket = null;
let patient = JSON.parse(sessionStorage.getItem("cvm_patient") || "null");
let samples = [];
let beatTimes = [];
let lastPeakTime = 0;

const canvas = document.getElementById("ecgCanvas");
const ctx = canvas.getContext("2d");
const pageIds = ["home", "patient", "monitor", "electrodes"];

function showPage(pageId) {
  pageIds.forEach((id) => {
    document.getElementById(id).classList.toggle("active", id === pageId);
  });

  document.querySelectorAll("[data-page]").forEach((button) => {
    button.classList.toggle("active", button.dataset.page === pageId);
  });

  history.replaceState(null, "", `#${pageId}`);

  if (pageId === "monitor") {
    window.setTimeout(drawGraph, 50);
  }
}

function setStatus(text, connected) {
  document.getElementById("statusText").textContent = text;
  document.getElementById("warning").classList.toggle("hidden", connected);
  document.getElementById("graphPanel").classList.toggle("hidden", !connected);
}

function updatePatient() {
  document.getElementById("patientName").textContent = patient?.fullName || "Not saved";
}

function connectDevice() {
  const ip = document.getElementById("espIp").value.trim();
  if (!ip) {
    alert("Enter the NodeMCU IP address from Arduino Serial Monitor.");
    return;
  }

  disconnectDevice();

  const wsUrl = `ws://${ip}:81`;
  document.getElementById("wsPreview").textContent = wsUrl;
  setStatus("Connecting...", false);
  samples = [];
  beatTimes = [];
  lastPeakTime = 0;
  document.getElementById("bpmText").textContent = "--";

  socket = new WebSocket(wsUrl);

  socket.onopen = () => {
    setStatus("Device Connected Successfully", true);
    document.getElementById("qualityText").textContent = "receiving";
  };

  socket.onmessage = (event) => {
    const payload = JSON.parse(event.data);

    if (!payload.connected || payload.leadsOff) {
      document.getElementById("qualityText").textContent = "electrodes off";
      setStatus(payload.message || "Electrodes disconnected", false);
      return;
    }

    setStatus(payload.message || "Device Connected Successfully", true);
    addSample(Number(payload.raw ?? payload.value), Number(payload.timestamp));
  };

  socket.onerror = () => {
    setStatus("Connection failed. Check NodeMCU IP and WiFi network.", false);
    document.getElementById("qualityText").textContent = "failed";
  };

  socket.onclose = () => {
    setStatus("Device not connected", false);
    document.getElementById("qualityText").textContent = "disconnected";
  };
}

function disconnectDevice() {
  if (socket) {
    socket.close();
    socket = null;
  }
}

function addSample(rawValue, timestamp) {
  samples.push({ value: rawValue, timestamp });
  samples = samples.slice(-520);
  updateBpm(rawValue, timestamp);
  updateQuality();
  drawGraph();
}

function updateBpm(value, timestamp) {
  if (samples.length < 40) return;

  const recent = samples.slice(-120).map((item) => item.value);
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const spread = max - min;
  const threshold = min + spread * 0.68;
  const previous = samples[samples.length - 2]?.value ?? value;

  if (spread > 25 && previous <= threshold && value > threshold && timestamp - lastPeakTime > 320) {
    beatTimes.push(timestamp);
    lastPeakTime = timestamp;
  }

  beatTimes = beatTimes.filter((beatTime) => timestamp - beatTime <= 10000);
  const bpm = beatTimes.length * 6;
  document.getElementById("bpmText").textContent = bpm > 0 ? bpm : "--";
}

function updateQuality() {
  if (samples.length < 40) {
    document.getElementById("qualityText").textContent = "initializing";
    return;
  }
  const recent = samples.slice(-120).map((item) => item.value);
  const spread = Math.max(...recent) - Math.min(...recent);
  if (spread < 12) document.getElementById("qualityText").textContent = "poor";
  else if (spread > 850) document.getElementById("qualityText").textContent = "noisy";
  else document.getElementById("qualityText").textContent = "good";
}

function drawGraph() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const width = rect.width;
  const height = rect.height;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#030712";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#13213d";
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 42) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  if (samples.length < 2) return;

  const visibleValues = samples.map((sample) => sample.value);
  let min = Math.min(...visibleValues);
  let max = Math.max(...visibleValues);
  const padding = Math.max((max - min) * 0.18, 24);
  min -= padding;
  max += padding;
  if (max === min) {
    max += 1;
    min -= 1;
  }

  ctx.strokeStyle = "#ff3159";
  ctx.shadowColor = "#ff3159";
  ctx.shadowBlur = 14;
  ctx.lineWidth = 3;
  ctx.beginPath();

  samples.forEach((sample, index) => {
    const x = (index / 519) * width;
    const y = height - ((sample.value - min) / (max - min)) * height;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#dbeafe";
  ctx.font = "13px Arial";
  ctx.fillText(`min ${Math.round(min)}  max ${Math.round(max)}`, 14, 22);
}

document.getElementById("espIp").addEventListener("input", (event) => {
  const ip = event.target.value.trim() || "NODEMCU_IP";
  document.getElementById("wsPreview").textContent = `ws://${ip}:81`;
});

document.querySelectorAll("[data-page]").forEach((button) => {
  button.addEventListener("click", () => showPage(button.dataset.page));
});

document.getElementById("connectBtn").addEventListener("click", connectDevice);
document.getElementById("disconnectBtn").addEventListener("click", disconnectDevice);
document.getElementById("resetGraph").addEventListener("click", () => {
  samples = [];
  beatTimes = [];
  lastPeakTime = 0;
  document.getElementById("bpmText").textContent = "--";
  drawGraph();
});

document.getElementById("clearSession").addEventListener("click", () => {
  sessionStorage.removeItem("cvm_patient");
  patient = null;
  updatePatient();
  samples = [];
  beatTimes = [];
  lastPeakTime = 0;
  drawGraph();
});

document.getElementById("patientForm").addEventListener("submit", (event) => {
  event.preventDefault();
  patient = Object.fromEntries(new FormData(event.currentTarget).entries());
  sessionStorage.setItem("cvm_patient", JSON.stringify(patient));
  updatePatient();
  showPage("monitor");
});

document.querySelectorAll("[data-electrode]").forEach((button) => {
  button.addEventListener("click", () => {
    const electrode = button.dataset.electrode;
    document.querySelectorAll("[data-electrode]").forEach((item) => {
      item.classList.toggle("active", item.dataset.electrode === electrode);
    });
    document.querySelectorAll(".electrode-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${electrode}`);
    });
  });
});

window.addEventListener("resize", drawGraph);
updatePatient();
setStatus("Device not connected", false);
showPage(pageIds.includes(location.hash.replace("#", "")) ? location.hash.replace("#", "") : "home");
