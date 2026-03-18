// === State ===
const state = {
  maxSlots: 4,
  openTasks: [],
  slots: [null, null, null, null],
  parkDay: {
    active: false,
    occupiedSlots: [],   // filtered list of { slotIndex, task }
    currentStep: 0,
    decisions: [],       // "done" | "continue" | "return" | "drop"
  },
  selectedOpenTask: null, // id of task selected for click-to-place
  nextId: 1,
  editingNoteSlot: null,  // slot index currently editing note
};

// === Helpers ===
function generateId() {
  return state.nextId++;
}

function occupiedCount() {
  return state.slots.filter(s => s !== null).length;
}

function formatDate() {
  const d = new Date();
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

// === Rendering ===
function render() {
  renderHeader();
  renderSlots();
  renderOpenList();
}

function renderHeader() {
  document.getElementById("header-date").textContent = formatDate();
  const parkBtn = document.getElementById("park-btn");
  parkBtn.disabled = occupiedCount() === 0;
}

function renderSlots() {
  const container = document.getElementById("today-slots");
  let html = "";

  for (let i = 0; i < state.maxSlots; i++) {
    const task = state.slots[i];
    if (task) {
      const doneClass = task.status === "done" ? " slot-card--done" : "";
      const noteHtml = state.editingNoteSlot === i
        ? `<input class="slot-note-input" data-action="note-input" data-slot="${i}" value="${escapeHtml(task.note || "")}" placeholder="Where I left off...">`
        : task.note
          ? `<p class="slot-note">${escapeHtml(task.note)}</p>`
          : "";

      html += `
        <div class="slot-card slot-card--occupied${doneClass}" data-slot="${i}" data-task-id="${task.id}">
          <button class="slot-checkbox" data-action="toggle-done" data-slot="${i}" aria-label="Toggle done"></button>
          <div class="slot-content">
            <div class="slot-task-title">${escapeHtml(task.title)}</div>
            ${noteHtml}
          </div>
          <div class="slot-actions">
            <button class="slot-action-btn" data-action="edit-note" data-slot="${i}" title="Add note">✎</button>
            <button class="slot-action-btn" data-action="return-to-open" data-slot="${i}" title="Return to open">↩</button>
          </div>
        </div>`;
    } else {
      html += `
        <div class="slot-card slot-card--empty" data-slot="${i}">
          <span class="slot-empty-label">available</span>
        </div>`;
    }
  }

  container.innerHTML = html;

  const label = document.getElementById("capacity-label");
  const count = occupiedCount();
  label.textContent = `${count} of ${state.maxSlots} committed`;
}

function renderOpenList() {
  const container = document.getElementById("open-list");
  let html = "";

  for (let i = 0; i < state.openTasks.length; i++) {
    const task = state.openTasks[i];
    const selectedClass = state.selectedOpenTask === task.id ? " selected" : "";
    html += `
      <div class="open-item${selectedClass}" draggable="true" data-open-index="${i}" data-task-id="${task.id}">
        <span class="open-item-title">${escapeHtml(task.title)}</span>
        <button class="open-item-delete" data-action="delete-open" data-open-index="${i}" title="Remove">×</button>
      </div>`;
  }

  if (state.openTasks.length > 0) {
    html += `<p class="open-count">${state.openTasks.length} task${state.openTasks.length !== 1 ? "s" : ""}</p>`;
  }

  container.innerHTML = html;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// === Open List: Add Task ===
function addOpenTask(title) {
  const trimmed = title.trim();
  if (!trimmed) return;
  state.openTasks.push({
    id: generateId(),
    title: trimmed,
    createdAt: Date.now(),
  });
  render();
}

function deleteOpenTask(index) {
  state.openTasks.splice(index, 1);
  render();
}

// === Slot Actions ===
function moveToSlot(taskId, slotIndex) {
  // Find task in open list
  const openIndex = state.openTasks.findIndex(t => t.id === taskId);
  if (openIndex === -1) return;

  const task = state.openTasks[openIndex];

  // If slot is occupied, displace existing task back to open
  if (state.slots[slotIndex] !== null) {
    const displaced = state.slots[slotIndex];
    // Remove slot-specific fields
    const returnedTask = { id: displaced.id, title: displaced.title, createdAt: Date.now() };
    state.openTasks.unshift(returnedTask);
    // Mark for highlight animation
    setTimeout(() => {
      const el = document.querySelector(`.open-item[data-task-id="${returnedTask.id}"]`);
      if (el) {
        el.classList.add("just-returned");
        el.addEventListener("animationend", () => el.classList.remove("just-returned"), { once: true });
      }
    }, 50);
  }

  // Remove from open and place in slot
  state.openTasks.splice(openIndex, 1);
  state.slots[slotIndex] = {
    id: task.id,
    title: task.title,
    status: "active",
    note: "",
  };

  state.selectedOpenTask = null;
  render();

  // Animate the newly placed slot
  const slotEl = document.querySelector(`.slot-card[data-slot="${slotIndex}"]`);
  if (slotEl) {
    slotEl.classList.add("just-placed");
    slotEl.addEventListener("animationend", () => slotEl.classList.remove("just-placed"), { once: true });
  }
}

function toggleDone(slotIndex) {
  const task = state.slots[slotIndex];
  if (!task) return;
  task.status = task.status === "done" ? "active" : "done";
  render();
}

function returnToOpen(slotIndex) {
  const task = state.slots[slotIndex];
  if (!task) return;
  state.openTasks.unshift({ id: task.id, title: task.title, createdAt: Date.now() });
  state.slots[slotIndex] = null;
  render();

  setTimeout(() => {
    const el = document.querySelector(`.open-item[data-task-id="${task.id}"]`);
    if (el) {
      el.classList.add("just-returned");
      el.addEventListener("animationend", () => el.classList.remove("just-returned"), { once: true });
    }
  }, 50);
}

// === Drag and Drop ===
let dragTaskId = null;
let dragSourceOpenIndex = null;

function setupDragAndDrop() {
  const openList = document.getElementById("open-list");
  const slotsContainer = document.getElementById("today-slots");

  // Drag start on open items
  openList.addEventListener("dragstart", (e) => {
    const item = e.target.closest(".open-item");
    if (!item) return;
    dragTaskId = Number(item.dataset.taskId);
    dragSourceOpenIndex = Number(item.dataset.openIndex);
    item.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(dragTaskId));
  });

  openList.addEventListener("dragend", (e) => {
    const item = e.target.closest(".open-item");
    if (item) item.classList.remove("dragging");
    dragTaskId = null;
    dragSourceOpenIndex = null;
    // Clean up all drag-over states
    document.querySelectorAll(".slot-card.drag-over").forEach(el => el.classList.remove("drag-over"));
  });

  // Drag over / leave / drop on slots
  slotsContainer.addEventListener("dragover", (e) => {
    e.preventDefault();
    const slot = e.target.closest(".slot-card");
    if (slot) {
      e.dataTransfer.dropEffect = "move";
      slot.classList.add("drag-over");
    }
  });

  slotsContainer.addEventListener("dragleave", (e) => {
    const slot = e.target.closest(".slot-card");
    if (slot && !slot.contains(e.relatedTarget)) {
      slot.classList.remove("drag-over");
    }
  });

  slotsContainer.addEventListener("drop", (e) => {
    e.preventDefault();
    const slot = e.target.closest(".slot-card");
    if (!slot || dragTaskId === null) return;
    slot.classList.remove("drag-over");
    const slotIndex = Number(slot.dataset.slot);
    moveToSlot(dragTaskId, slotIndex);
    dragTaskId = null;
    dragSourceOpenIndex = null;
  });
}

// === Click-to-Place (mobile fallback) ===
function setupClickToPlace() {
  const openList = document.getElementById("open-list");
  const slotsContainer = document.getElementById("today-slots");

  openList.addEventListener("click", (e) => {
    const item = e.target.closest(".open-item");
    const deleteBtn = e.target.closest("[data-action='delete-open']");
    if (deleteBtn) return; // let delete handler handle it
    if (!item) return;

    const taskId = Number(item.dataset.taskId);
    if (state.selectedOpenTask === taskId) {
      state.selectedOpenTask = null;
    } else {
      state.selectedOpenTask = taskId;
    }
    render();
  });

  slotsContainer.addEventListener("click", (e) => {
    if (state.selectedOpenTask === null) return;
    const slot = e.target.closest(".slot-card");
    const actionBtn = e.target.closest("[data-action]");
    if (actionBtn) return; // let action handlers handle it
    if (!slot) return;

    const slotIndex = Number(slot.dataset.slot);
    moveToSlot(state.selectedOpenTask, slotIndex);
  });
}

// === Slot Event Delegation ===
function setupSlotActions() {
  const slotsContainer = document.getElementById("today-slots");

  slotsContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    const slotIndex = Number(btn.dataset.slot);

    switch (action) {
      case "toggle-done":
        toggleDone(slotIndex);
        break;
      case "return-to-open":
        returnToOpen(slotIndex);
        break;
      case "edit-note":
        state.editingNoteSlot = state.editingNoteSlot === slotIndex ? null : slotIndex;
        render();
        // Focus the input
        const input = document.querySelector(`.slot-note-input[data-slot="${slotIndex}"]`);
        if (input) input.focus();
        break;
    }
  });

  // Handle note input
  slotsContainer.addEventListener("keydown", (e) => {
    if (e.target.matches(".slot-note-input") && e.key === "Enter") {
      const slotIndex = Number(e.target.dataset.slot);
      const task = state.slots[slotIndex];
      if (task) task.note = e.target.value.trim();
      state.editingNoteSlot = null;
      render();
    }
  });

  slotsContainer.addEventListener("focusout", (e) => {
    if (e.target.matches(".slot-note-input")) {
      const slotIndex = Number(e.target.dataset.slot);
      const task = state.slots[slotIndex];
      if (task) task.note = e.target.value.trim();
      state.editingNoteSlot = null;
      render();
    }
  });
}

// === Open List Event Delegation ===
function setupOpenListActions() {
  const openList = document.getElementById("open-list");

  openList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='delete-open']");
    if (!btn) return;
    e.stopPropagation();
    const index = Number(btn.dataset.openIndex);
    deleteOpenTask(index);
  });
}

// === Park the Day ===
function setupParkDay() {
  const parkBtn = document.getElementById("park-btn");
  parkBtn.addEventListener("click", openParkDay);
}

function openParkDay() {
  const occupied = [];
  for (let i = 0; i < state.maxSlots; i++) {
    if (state.slots[i] !== null) {
      occupied.push({ slotIndex: i, task: { ...state.slots[i] } });
    }
  }

  if (occupied.length === 0) return;

  state.parkDay = {
    active: true,
    occupiedSlots: occupied,
    currentStep: 0,
    decisions: [],
  };

  renderParkModal();
  showModal();
}

function renderParkModal() {
  const modal = document.getElementById("park-modal");
  const { occupiedSlots, currentStep, decisions } = state.parkDay;

  // Summary screen
  if (currentStep >= occupiedSlots.length) {
    const counts = { done: 0, continue: 0, return: 0, drop: 0 };
    decisions.forEach(d => counts[d]++);

    const lines = [];
    if (counts.done > 0) lines.push(`${counts.done} completed`);
    if (counts.continue > 0) lines.push(`${counts.continue} continuing tomorrow`);
    if (counts.return > 0) lines.push(`${counts.return} returned to open`);
    if (counts.drop > 0) lines.push(`${counts.drop} let go`);

    modal.innerHTML = `
      <div class="modal-summary">
        <h3>Day parked.</h3>
        <ul class="modal-summary-list">
          ${lines.map(l => `<li>${l}</li>`).join("")}
        </ul>
        <button class="modal-close-btn" id="park-close-btn">Close</button>
      </div>`;

    document.getElementById("park-close-btn").addEventListener("click", closeParkDay);
    return;
  }

  const { task } = occupiedSlots[currentStep];
  const statusLabel = task.status === "done" ? "Completed" : "In progress";

  modal.innerHTML = `
    <div class="modal-header">
      <div class="modal-title">Park the Day</div>
      <div class="modal-progress">Task ${currentStep + 1} of ${occupiedSlots.length}</div>
    </div>
    <div class="modal-task">
      <div class="modal-task-title">${escapeHtml(task.title)}</div>
      <div class="modal-task-status">${statusLabel}</div>
      ${task.note ? `<div class="modal-task-note">"${escapeHtml(task.note)}"</div>` : ""}
    </div>
    <div class="modal-actions">
      <button class="modal-action-btn modal-action-btn--done" data-decision="done">Done</button>
      <button class="modal-action-btn" data-decision="continue">Continue Tomorrow</button>
      <button class="modal-action-btn" data-decision="return">Return to Open</button>
      <button class="modal-action-btn" data-decision="drop">Let Go</button>
    </div>`;

  // Attach decision handlers
  modal.querySelectorAll("[data-decision]").forEach(btn => {
    btn.addEventListener("click", () => {
      handleParkDecision(btn.dataset.decision);
    });
  });
}

function handleParkDecision(decision) {
  const { occupiedSlots, currentStep } = state.parkDay;
  const { slotIndex } = occupiedSlots[currentStep];

  state.parkDay.decisions.push(decision);

  switch (decision) {
    case "done":
      state.slots[slotIndex] = null;
      break;
    case "continue":
      // Task stays in slot
      break;
    case "return":
      const task = state.slots[slotIndex];
      if (task) {
        state.openTasks.push({ id: task.id, title: task.title, createdAt: Date.now() });
      }
      state.slots[slotIndex] = null;
      break;
    case "drop":
      state.slots[slotIndex] = null;
      break;
  }

  state.parkDay.currentStep++;
  renderParkModal();
}

function closeParkDay() {
  state.parkDay = {
    active: false,
    occupiedSlots: [],
    currentStep: 0,
    decisions: [],
  };
  hideModal();
  render();
}

function showModal() {
  const overlay = document.getElementById("park-overlay");
  overlay.hidden = false;
  // Force reflow for transition
  overlay.offsetHeight;
  overlay.classList.add("visible");
}

function hideModal() {
  const overlay = document.getElementById("park-overlay");
  overlay.classList.remove("visible");
  overlay.addEventListener("transitionend", () => {
    overlay.hidden = true;
  }, { once: true });
}

// Close modal on overlay click (outside card)
document.getElementById("park-overlay").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) {
    closeParkDay();
  }
});

// === Input Handler ===
document.getElementById("open-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    addOpenTask(e.target.value);
    e.target.value = "";
  }
});

// === Initialize ===
function init() {
  setupDragAndDrop();
  setupClickToPlace();
  setupSlotActions();
  setupOpenListActions();
  setupParkDay();
  render();
}

init();
