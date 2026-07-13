const state = { dashboard: null };
const byId = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dateTime = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function escapeHtml(value) {
  const node = document.createElement("div");
  node.textContent = String(value ?? "");
  return node.innerHTML;
}

function toast(message) {
  const element = byId("toast");
  element.textContent = message;
  element.classList.add("show");
  window.setTimeout(() => element.classList.remove("show"), 3200);
}

async function request(options = {}) {
  const response = await fetch("/api/parking", {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function renderSlots(slots) {
  byId("parking-grid").innerHTML = slots.map((slot) => `
    <article class="slot ${slot.occupied ? "occupied" : ""} ${slot.vip ? "vip-slot" : ""}">
      <span class="slot-number">SLOT ${String(slot.slotNumber).padStart(2, "0")}</span>
      <span class="slot-icon">${slot.occupied ? (slot.vehicleType === "Bike" ? "◒" : slot.vehicleType === "Truck" ? "▰" : "◆") : "·"}</span>
      <div class="slot-info"><strong>${slot.occupied ? escapeHtml(slot.vehicleNumber) : "Available"}</strong><small>${slot.occupied ? `${escapeHtml(slot.vehicleType)}${slot.vip ? " · VIP" : ""}` : "Ready for arrival"}</small></div>
    </article>`).join("");
}

function renderActivity(history) {
  const body = byId("activity-body");
  byId("activity-empty").hidden = history.length > 0;
  body.innerHTML = history.map((record) => `
    <tr><td>#${record.ticketId}</td><td><strong>${escapeHtml(record.vehicleNumber)}</strong><br><small>${dateTime.format(new Date(record.entryTime))}</small></td><td>${escapeHtml(record.vehicleType)}</td><td>${String(record.slotNumber).padStart(2, "0")}</td><td><span class="badge ${record.active ? "active" : ""}">${record.active ? "Parked" : "Exited"}</span></td><td>${record.parkingFee ? money.format(record.parkingFee) : "—"}</td></tr>`).join("");
}

function render(data) {
  state.dashboard = data;
  byId("available-stat").textContent = String(data.stats.availableSlots).padStart(2, "0");
  byId("occupied-stat").textContent = String(data.stats.occupiedSlots).padStart(2, "0");
  byId("occupancy-stat").textContent = `${data.stats.occupancy}% capacity used`;
  byId("revenue-stat").textContent = money.format(data.stats.dailyRevenue).replace(".00", "");
  byId("vehicles-stat").textContent = String(data.stats.totalVehicles).padStart(2, "0");
  renderSlots(data.slots);
  renderActivity(data.history);
}

async function loadDashboard(showMessage = false) {
  try {
    const data = await request();
    render(data);
    if (showMessage) toast("Dashboard refreshed");
  } catch (error) {
    byId("parking-grid").innerHTML = `<div class="empty-state">${escapeHtml(error.message)} Refresh the page to try again.</div>`;
    toast(error.message);
  }
}

function bindDialog(openSelector, dialogId) {
  const dialog = byId(dialogId);
  document.querySelectorAll(openSelector).forEach((button) => button.addEventListener("click", () => dialog.showModal()));
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
}

async function submitForm(form, method, successMessage) {
  const button = form.querySelector("button[type=submit]");
  const error = form.querySelector(".form-error");
  const values = Object.fromEntries(new FormData(form));
  values.vip = values.vip === "on";
  button.disabled = true;
  error.textContent = "";
  try {
    const data = await request({ method, body: JSON.stringify(values) });
    form.closest("dialog").close();
    form.reset();
    toast(successMessage(data));
    await loadDashboard();
  } catch (caught) {
    error.textContent = caught.message;
  } finally {
    button.disabled = false;
  }
}

bindDialog("[data-open-park]", "park-dialog");
bindDialog("[data-open-exit]", "exit-dialog");
byId("park-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitForm(event.currentTarget, "POST", (data) => `${data.record.vehicleNumber} parked in slot ${data.record.slotNumber}`);
});
byId("exit-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitForm(event.currentTarget, "DELETE", (data) => `Exit complete · ${money.format(data.record.parkingFee)}`);
});
byId("refresh-button").addEventListener("click", () => loadDashboard(true));
byId("search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const result = byId("search-result");
  result.hidden = false;
  result.classList.remove("error");
  result.textContent = "Searching…";
  try {
    const query = encodeURIComponent(byId("search-input").value.trim());
    const response = await fetch(`/api/parking?q=${query}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Search is temporarily unavailable.");
    if (!data.record) throw new Error("No matching parking record found.");
    result.innerHTML = `<strong>${escapeHtml(data.record.vehicleNumber)}</strong><br>Ticket #${data.record.ticketId} · Slot ${data.record.slotNumber}<br>${escapeHtml(data.record.vehicleType)} · ${data.record.active ? "Currently parked" : `Exited · ${money.format(data.record.parkingFee)}`}`;
  } catch (error) {
    result.classList.add("error");
    result.textContent = error.message;
  }
});

loadDashboard();
