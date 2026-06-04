// ── State ────────────────────────────────────────────────────────────────────

const state = {
  projects: [],
  activeProject: null,
  tasks: [],
  projectLinks: [],
  taskLinks: [],
  taskImages: [],
  filterStatus: "",
  editingTask: null,
  linkTarget: null, // { type: 'project'|'task', id }
  dailyEntries: [],
  editingEntry: null,
  currentView: "projects", // 'projects' or 'daily'
};

// ── API helpers ───────────────────────────────────────────────────────────────

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(await res.text());
  if (res.status === 204) return null;
  return res.json();
}

const get  = (p)    => api("GET",    p);
const post = (p, b) => api("POST",   p, b);
const put  = (p, b) => api("PUT",    p, b);
const del  = (p)    => api("DELETE", p);

// ── Project CRUD ──────────────────────────────────────────────────────────────

async function loadProjects() {
  state.projects = await get("/api/projects");
  renderProjectList();
}

async function selectProject(id) {
  state.activeProject = state.projects.find(p => p.id === id) || null;
  state.filterStatus = "";
  switchView("projects");
  if (!state.activeProject) return renderProjectView();
  [state.tasks, state.projectLinks] = await Promise.all([
    get(`/api/projects/${id}/tasks`),
    get(`/api/projects/${id}/links`),
  ]);
  renderProjectView();
}

function openProjectModal(project = null) {
  const isEdit = !!project;
  document.getElementById("project-modal-title").textContent = isEdit ? "Edit Project" : "New Project";
  document.getElementById("pm-name").value    = project?.name        || "";
  document.getElementById("pm-desc").value    = project?.description || "";
  document.getElementById("pm-color").value   = project?.color       || "#6366f1";
  document.getElementById("project-modal-backdrop").dataset.editId = isEdit ? project.id : "";
  show("project-modal-backdrop");
  document.getElementById("pm-name").focus();
}

document.getElementById("pm-save").onclick = async () => {
  const name  = document.getElementById("pm-name").value.trim();
  if (!name) return;
  const payload = {
    name,
    description: document.getElementById("pm-desc").value.trim(),
    color:       document.getElementById("pm-color").value,
  };
  const editId = document.getElementById("project-modal-backdrop").dataset.editId;
  let project;
  if (editId) {
    project = await put(`/api/projects/${editId}`, payload);
    const idx = state.projects.findIndex(p => p.id === +editId);
    if (idx !== -1) state.projects[idx] = { ...state.projects[idx], ...project };
    if (state.activeProject?.id === +editId) state.activeProject = project;
  } else {
    project = await post("/api/projects", payload);
    state.projects.unshift({ ...project, task_count: 0 });
  }
  hide("project-modal-backdrop");
  renderProjectList();
  if (editId) renderProjectView();
  else selectProject(project.id);
};

document.getElementById("pm-cancel").onclick = () => hide("project-modal-backdrop");
document.getElementById("btn-new-project").onclick = () => openProjectModal();
document.getElementById("btn-edit-project").onclick = () => openProjectModal(state.activeProject);

document.getElementById("btn-delete-project").onclick = async () => {
  if (!state.activeProject) return;
  if (!confirm(`Delete project "${state.activeProject.name}" and all its tasks?`)) return;
  await del(`/api/projects/${state.activeProject.id}`);
  state.projects = state.projects.filter(p => p.id !== state.activeProject.id);
  state.activeProject = null;
  renderProjectList();
  renderProjectView();
};

// ── Task CRUD ─────────────────────────────────────────────────────────────────

function openTaskModal(task = null) {
  state.editingTask = task;
  state.taskLinks   = [];
  state.taskImages  = [];
  document.getElementById("task-modal-title").textContent = task ? "Edit Task" : "New Task";
  document.getElementById("tm-title").value    = task?.title       || "";
  document.getElementById("tm-desc").value     = task?.description || "";
  document.getElementById("tm-status").value   = task?.status      || "todo";
  document.getElementById("tm-priority").value = task?.priority    || "medium";
  document.getElementById("tm-due").value      = task?.due_date    || "";
  document.getElementById("tm-image-input").value = "";
  hide("task-links-section");
  hide("task-images-section");
  if (task) {
    loadTaskLinksInModal(task.id);
    loadTaskImagesInModal(task.id);
  }
  show("task-modal-backdrop");
  document.getElementById("tm-title").focus();
}

async function loadTaskLinksInModal(tid) {
  state.taskLinks = await get(`/api/tasks/${tid}/links`);
  show("task-links-section");
  renderTaskLinksInModal();
}

async function loadTaskImagesInModal(tid) {
  state.taskImages = await get(`/api/tasks/${tid}/images`);
  show("task-images-section");
  renderTaskImagesInModal();
}

async function deleteImage(id) {
  await del(`/api/images/${id}`);
  state.taskImages = state.taskImages.filter(img => img.id !== id);
  renderTaskImagesInModal();
}

function renderTaskImagesInModal() {
  const gallery = document.getElementById("task-image-gallery");
  gallery.innerHTML = state.taskImages.map(img => `
    <div class="image-thumb" title="${esc(img.original_name)}">
      <img src="${esc(img.url)}" alt="${esc(img.original_name)}" data-src="${esc(img.url)}" />
      <button class="image-delete-btn" data-id="${img.id}" title="Remove">×</button>
    </div>`).join("");
  gallery.querySelectorAll(".image-delete-btn").forEach(b =>
    b.onclick = () => deleteImage(+b.dataset.id)
  );
  gallery.querySelectorAll("img").forEach(img =>
    img.onclick = () => openLightbox(img.dataset.src, img.alt)
  );
}

document.getElementById("tm-image-input").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file || !state.editingTask) return;
  const fd = new FormData();
  fd.append("image", file);
  const res = await fetch(`/api/tasks/${state.editingTask.id}/images`, { method: "POST", body: fd });
  if (!res.ok) { alert("Upload failed: " + await res.text()); return; }
  const img = await res.json();
  state.taskImages.unshift(img);
  renderTaskImagesInModal();
  e.target.value = "";
};

document.getElementById("tm-save").onclick = async () => {
  const title = document.getElementById("tm-title").value.trim();
  if (!title || !state.activeProject) return;
  const payload = {
    title,
    description: document.getElementById("tm-desc").value.trim(),
    status:      document.getElementById("tm-status").value,
    priority:    document.getElementById("tm-priority").value,
    due_date:    document.getElementById("tm-due").value || null,
  };
  if (state.editingTask) {
    const updated = await put(`/api/tasks/${state.editingTask.id}`, payload);
    const idx = state.tasks.findIndex(t => t.id === updated.id);
    if (idx !== -1) state.tasks[idx] = updated;
  } else {
    const task = await post(`/api/projects/${state.activeProject.id}/tasks`, payload);
    state.tasks.unshift(task);
    incrementProjectCount(state.activeProject.id, 1);
  }
  hide("task-modal-backdrop");
  renderTasks();
};

document.getElementById("tm-cancel").onclick = () => hide("task-modal-backdrop");
document.getElementById("btn-new-task").onclick = () => openTaskModal();

async function deleteTask(id) {
  await del(`/api/tasks/${id}`);
  state.tasks = state.tasks.filter(t => t.id !== id);
  incrementProjectCount(state.activeProject.id, -1);
  renderTasks();
}

async function toggleTaskDone(id, done) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  const updated = await put(`/api/tasks/${id}`, {
    ...task,
    status: done ? "done" : "todo",
  });
  const idx = state.tasks.findIndex(t => t.id === id);
  if (idx !== -1) state.tasks[idx] = updated;
  renderTasks();
}

// ── Filter tabs ───────────────────────────────────────────────────────────────

document.getElementById("filter-tabs").onclick = async (e) => {
  const tab = e.target.closest(".tab");
  if (!tab || !state.activeProject) return;
  state.filterStatus = tab.dataset.status;
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
  tab.classList.add("active");
  const url = `/api/projects/${state.activeProject.id}/tasks` +
    (state.filterStatus ? `?status=${state.filterStatus}` : "");
  state.tasks = await get(url);
  renderTasks();
};

// ── Links ─────────────────────────────────────────────────────────────────────

function openLinkModal(target) {
  state.linkTarget = target;
  document.getElementById("lm-url").value   = "";
  document.getElementById("lm-title").value = "";
  show("link-modal-backdrop");
  document.getElementById("lm-url").focus();
}

document.getElementById("btn-add-project-link").onclick = () =>
  openLinkModal({ type: "project", id: state.activeProject.id });

document.getElementById("btn-add-task-link").onclick = () =>
  openLinkModal({ type: "task", id: state.editingTask.id });

document.getElementById("lm-save").onclick = async () => {
  const url   = document.getElementById("lm-url").value.trim();
  const title = document.getElementById("lm-title").value.trim();
  if (!url || !state.linkTarget) return;
  const { type, id } = state.linkTarget;
  if (type === "project") {
    const link = await post(`/api/projects/${id}/links`, { url, title });
    state.projectLinks.unshift(link);
    hide("link-modal-backdrop");
    renderProjectLinks();
  } else {
    const link = await post(`/api/tasks/${id}/links`, { url, title });
    state.taskLinks.unshift(link);
    hide("link-modal-backdrop");
    renderTaskLinksInModal();
  }
};

document.getElementById("lm-cancel").onclick = () => hide("link-modal-backdrop");

async function deleteLink(id, type) {
  await del(`/api/links/${id}`);
  if (type === "project") {
    state.projectLinks = state.projectLinks.filter(l => l.id !== id);
    renderProjectLinks();
  } else {
    state.taskLinks = state.taskLinks.filter(l => l.id !== id);
    renderTaskLinksInModal();
  }
}

// ── Daily Entries State ──────────────────────────────────────────────────────

const dailyState = {
  currentWeekStart: getMonday(new Date()),
  currentTimePickerTarget: null, // which field is being edited
};

// ── Week Navigation Utilities ─────────────────────────────────────────────────

function getMonday(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0); // Reset to midnight
  return new Date(d);
}

function formatWeekDisplay(startDate) {
  const start = new Date(startDate);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const options = { month: "short", day: "numeric" };
  const startStr = start.toLocaleDateString("en-US", options);
  const endStr = end.toLocaleDateString("en-US", { ...options, year: "numeric" });
  return `${startStr} - ${endStr}`;
}

function getDateString(date) {
  return date.toISOString().split('T')[0];
}

// ── Daily Entries CRUD ────────────────────────────────────────────────────────

async function loadDailyEntries() {
  state.dailyEntries = await get("/api/daily_entries");
  dailyState.currentWeekStart = getMonday(new Date());
  renderDailyList();
  loadWeeklyHours();
}

async function loadWeeklyHours() {
  const data = await get("/api/weekly_hours");
  document.getElementById("weekly-hours-total").textContent = `${data.weekly_hours} hrs`;
}

// ── Week Navigation ──────────────────────────────────────────────────────────

document.getElementById("btn-prev-week").onclick = () => {
  const d = new Date(dailyState.currentWeekStart);
  d.setDate(d.getDate() - 7);
  dailyState.currentWeekStart = getMonday(d);
  renderDailyList();
};

document.getElementById("btn-next-week").onclick = () => {
  const d = new Date(dailyState.currentWeekStart);
  d.setDate(d.getDate() + 7);
  dailyState.currentWeekStart = getMonday(d);
  renderDailyList();
};

// ── Calendar Picker ──────────────────────────────────────────────────────────

function renderCalendar(year, month, selectedDate = null) {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDate = new Date(firstDay);
  startDate.setDate(startDate.getDate() - firstDay.getDay());
  
  const container = document.getElementById("em-calendar-picker");
  
  const header = document.createElement("div");
  header.className = "calendar-header";
  const prevBtn = document.createElement("button");
  prevBtn.textContent = "‹";
  prevBtn.type = "button";
  const monthYear = document.createElement("div");
  monthYear.className = "calendar-month-year";
  monthYear.textContent = new Date(year, month).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const nextBtn = document.createElement("button");
  nextBtn.textContent = "›";
  nextBtn.type = "button";
  
  prevBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (month === 0) renderCalendar(year - 1, 11, selectedDate);
    else renderCalendar(year, month - 1, selectedDate);
  };
  nextBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (month === 11) renderCalendar(year + 1, 0, selectedDate);
    else renderCalendar(year, month + 1, selectedDate);
  };
  
  header.appendChild(prevBtn);
  header.appendChild(monthYear);
  header.appendChild(nextBtn);
  
  const weekdaysDiv = document.createElement("div");
  weekdaysDiv.className = "calendar-weekdays";
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(day => {
    const el = document.createElement("div");
    el.className = "calendar-weekday";
    el.textContent = day;
    weekdaysDiv.appendChild(el);
  });
  
  const daysDiv = document.createElement("div");
  daysDiv.className = "calendar-days";
  
  let currentDate = new Date(startDate);
  const today = getDateString(new Date());
  
  for (let i = 0; i < 42; i++) {
    const el = document.createElement("button");
    el.className = "calendar-day";
    el.textContent = currentDate.getDate();
    el.type = "button";
    
    const dateStr = getDateString(currentDate);
    if (currentDate.getMonth() !== month) el.classList.add("other-month");
    if (dateStr === today) el.classList.add("today");
    if (dateStr === selectedDate) el.classList.add("selected");
    
    el.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const clickedDate = new Date(currentDate);
      const clickedDateStr = getDateString(clickedDate);
      document.getElementById("em-date").value = clickedDateStr;
      document.getElementById("em-date-display").value = formatDateDisplay(clickedDateStr);
      hide("em-calendar-picker");
    };
    
    daysDiv.appendChild(el);
    currentDate.setDate(currentDate.getDate() + 1);
  }
  
  container.innerHTML = "";
  container.appendChild(header);
  container.appendChild(weekdaysDiv);
  container.appendChild(daysDiv);
}

document.getElementById("em-date-picker-input").onclick = (e) => {
  if (e.target.tagName === "BUTTON") {
    e.preventDefault();
    e.stopPropagation();
    const currentDate = document.getElementById("em-date").value;
    const picker = document.getElementById("em-calendar-picker");
    
    if (picker.classList.contains("hidden")) {
      // Show calendar
      if (currentDate) {
        const d = new Date(currentDate + "T00:00:00");
        renderCalendar(d.getFullYear(), d.getMonth(), currentDate);
      } else {
        const d = new Date();
        renderCalendar(d.getFullYear(), d.getMonth());
      }
      picker.classList.remove("hidden");
    } else {
      // Hide calendar
      picker.classList.add("hidden");
    }
  }
};

// ── Time Picker ──────────────────────────────────────────────────────────────

// Convert 24-hour to 12-hour format
function formatTime12Hour(time24) {
  if (!time24) return "--:-- --";
  const [hours, minutes] = time24.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const hours12 = hours % 12 || 12;
  return `${String(hours12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${period}`;
}

// Convert 12-hour to 24-hour format
function formatTime24Hour(hours12, minutes, period) {
  let hours24 = parseInt(hours12);
  if (period === "PM" && hours24 !== 12) hours24 += 12;
  if (period === "AM" && hours24 === 12) hours24 = 0;
  return `${String(hours24).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function showTimePicker(fieldId) {
  const currentValue = document.getElementById(fieldId).value;
  let hours = 9, minutes = 0, period = "AM";
  
  if (currentValue) {
    const [h, m] = currentValue.split(":").map(Number);
    period = h >= 12 ? "PM" : "AM";
    hours = h % 12 || 12;
    minutes = m;
  }
  
  dailyState.currentTimePickerTarget = fieldId;
  dailyState.currentPeriod = period;
  
  // Populate hour scroll (1-12)
  const hourScroll = document.getElementById("hour-scroll");
  hourScroll.innerHTML = "";
  for (let i = 1; i <= 12; i++) {
    const div = document.createElement("div");
    div.className = "time-picker-item";
    div.textContent = String(i).padStart(2, "0");
    div.dataset.value = i;
    hourScroll.appendChild(div);
  }
  
  // Populate minute scroll
  const minuteScroll = document.getElementById("minute-scroll");
  minuteScroll.innerHTML = "";
  for (let i = 0; i < 60; i += 5) {
    const div = document.createElement("div");
    div.className = "time-picker-item";
    div.textContent = String(i).padStart(2, "0");
    div.dataset.value = i;
    minuteScroll.appendChild(div);
  }
  
  // Populate period scroll (AM/PM)
  const periodScroll = document.getElementById("period-scroll");
  periodScroll.innerHTML = "";
  ["AM", "PM"].forEach(p => {
    const div = document.createElement("div");
    div.className = "time-picker-item";
    div.textContent = p;
    div.dataset.value = p;
    periodScroll.appendChild(div);
  });
  
  // Scroll to selected
  setTimeout(() => {
    scrollToItem(hourScroll, hours);
    scrollToItem(minuteScroll, minutes);
    scrollToItem(periodScroll, period);
  }, 0);
  
  show("time-picker-popup");
}

function scrollToItem(scrollContainer, value) {
  const items = scrollContainer.querySelectorAll(".time-picker-item");
  const targetItem = Array.from(items).find(item => item.dataset.value == value);
  if (targetItem) {
    targetItem.scrollIntoView({ block: "center" });
  }
}

function updatePickerSelection(scrollContainer) {
  const items = scrollContainer.querySelectorAll(".time-picker-item");
  items.forEach(item => item.classList.remove("selected"));
  
  // Find the item closest to the center
  const centerPos = scrollContainer.scrollTop + scrollContainer.clientHeight / 2;
  let closest = items[0];
  let closestDist = Math.abs(closest.offsetTop + closest.clientHeight / 2 - centerPos);
  
  items.forEach(item => {
    const itemCenter = item.offsetTop + item.clientHeight / 2;
    const dist = Math.abs(itemCenter - centerPos);
    if (dist < closestDist) {
      closest = item;
      closestDist = dist;
    }
  });
  
  closest.classList.add("selected");
}

// Scroll selection tracking - update on scroll
document.getElementById("hour-scroll").addEventListener("scroll", function() {
  updatePickerSelection(this);
});

document.getElementById("minute-scroll").addEventListener("scroll", function() {
  updatePickerSelection(this);
});

document.getElementById("period-scroll").addEventListener("scroll", function() {
  updatePickerSelection(this);
});

document.getElementById("time-picker-confirm").onclick = () => {
  const hourScroll = document.getElementById("hour-scroll");
  const minuteScroll = document.getElementById("minute-scroll");
  const periodScroll = document.getElementById("period-scroll");
  
  const selectedHour = hourScroll.querySelector(".time-picker-item.selected")?.dataset.value || "12";
  const selectedMinute = minuteScroll.querySelector(".time-picker-item.selected")?.dataset.value || "00";
  const selectedPeriod = periodScroll.querySelector(".time-picker-item.selected")?.dataset.value || "AM";
  
  // Convert to 24-hour format for storage
  const timeValue = formatTime24Hour(selectedHour, selectedMinute, selectedPeriod);
  
  document.getElementById(dailyState.currentTimePickerTarget).value = timeValue;
  const displayId = dailyState.currentTimePickerTarget + "-display";
  document.getElementById(displayId).value = formatTime12Hour(timeValue);
  
  updateTotalHours();
  hide("time-picker-popup");
};

document.getElementById("time-picker-cancel").onclick = () => hide("time-picker-popup");

// Time picker input handlers
["em-time-in", "em-lunch-in", "em-lunch-out", "em-time-out"].forEach(id => {
  document.getElementById(id + "-input").onclick = (e) => {
    if (e.target.tagName === "BUTTON") {
      showTimePicker(id);
    }
  };
});

// ── Modal Functions ──────────────────────────────────────────────────────────

function formatDateDisplay(dateString) {
  // Parse date string directly to avoid timezone issues
  const [year, month, day] = dateString.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[month - 1]} ${day}, ${year}`;
}

function openEntryModal(entry = null) {
  state.editingEntry = entry;
  document.getElementById("entry-modal-title").textContent = entry ? "Edit Daily Entry" : "New Daily Entry";
  
  const dateValue = entry?.date || getDateString(new Date());
  document.getElementById("em-date").value = dateValue;
  document.getElementById("em-date-display").value = formatDateDisplay(dateValue);
  
  const timeFields = ["em-time-in", "em-lunch-in", "em-lunch-out", "em-time-out"];
  timeFields.forEach(id => {
    const value = entry?.[id.replace("em-", "")] || "";
    document.getElementById(id).value = value;
    document.getElementById(id + "-display").value = value ? formatTime12Hour(value) : "--:-- --";
  });
  
  document.getElementById("em-total-hours").value = entry?.total_hours_worked || "";
  document.getElementById("em-accomplishments").value = entry?.accomplishments || "";
  
  show("entry-modal-backdrop");
}

// Auto-calculate total hours when time fields change
function updateTotalHours() {
  const timeIn = document.getElementById("em-time-in").value;
  const lunchIn = document.getElementById("em-lunch-in").value;
  const lunchOut = document.getElementById("em-lunch-out").value;
  const timeOut = document.getElementById("em-time-out").value;
  
  if (timeIn && lunchIn && lunchOut && timeOut) {
    const tIn = new Date(`2000-01-01T${timeIn}`);
    const lIn = new Date(`2000-01-01T${lunchIn}`);
    const lOut = new Date(`2000-01-01T${lunchOut}`);
    const tOut = new Date(`2000-01-01T${timeOut}`);
    
    const lunchDuration = (lOut - lIn) / (1000 * 60);
    const totalDuration = (tOut - tIn) / (1000 * 60);
    const hoursWorked = (totalDuration - lunchDuration) / 60;
    
    document.getElementById("em-total-hours").value = hoursWorked > 0 ? hoursWorked.toFixed(2) : "";
  }
}

document.getElementById("em-save").onclick = async () => {
  const date = document.getElementById("em-date").value.trim();
  if (!date) return;
  
  const payload = {
    date,
    time_in: document.getElementById("em-time-in").value || null,
    lunch_in: document.getElementById("em-lunch-in").value || null,
    lunch_out: document.getElementById("em-lunch-out").value || null,
    time_out: document.getElementById("em-time-out").value || null,
    accomplishments: document.getElementById("em-accomplishments").value.trim(),
  };
  
  if (state.editingEntry) {
    const updated = await put(`/api/daily_entries/${state.editingEntry.date}`, payload);
    const idx = state.dailyEntries.findIndex(e => e.date === updated.date);
    if (idx !== -1) state.dailyEntries[idx] = updated;
  } else {
    const entry = await post("/api/daily_entries", payload);
    state.dailyEntries.unshift(entry);
  }
  hide("entry-modal-backdrop");
  renderDailyList();
  loadWeeklyHours();
};

document.getElementById("em-cancel").onclick = () => hide("entry-modal-backdrop");
document.getElementById("btn-new-entry").onclick = () => openEntryModal();

async function deleteEntry(date) {
  if (!confirm(`Delete entry for ${date}?`)) return;
  await del(`/api/daily_entries/${date}`);
  state.dailyEntries = state.dailyEntries.filter(e => e.date !== date);
  renderDailyList();
  loadWeeklyHours();
}

function renderDailyList() {
  // Update week display
  document.getElementById("week-display").textContent = formatWeekDisplay(dailyState.currentWeekStart);
  
  // Get entries for the current week
  const weekEnd = new Date(dailyState.currentWeekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  
  const weekEntries = state.dailyEntries.filter(e => {
    const eDate = new Date(e.date + "T00:00:00");
    return eDate >= dailyState.currentWeekStart && eDate <= weekEnd;
  }).sort((a, b) => b.date.localeCompare(a.date));
  
  const ul = document.getElementById("daily-list");
  
  if (weekEntries.length === 0) {
    ul.innerHTML = `<li style="color:var(--text-muted);padding:12px 0">No entries this week.</li>`;
    return;
  }
  
  ul.innerHTML = weekEntries.map(e => {
    const dateObj = new Date(e.date + "T00:00:00");
    const dayName = dateObj.toLocaleDateString("en-US", { weekday: "short" });
    const dateFormatted = dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    
    return `
      <li class="daily-card">
        <div class="daily-header-row">
          <div>
            <strong class="daily-date">${dateFormatted}</strong>
            <span style="color: var(--text-muted); font-size: 12px; margin-left: 8px;">${dayName}</span>
          </div>
          <div class="daily-times">
            ${e.time_in ? `<span class="time-badge">In: ${formatTime12Hour(e.time_in)}</span>` : ""}
            ${e.time_out ? `<span class="time-badge">Out: ${formatTime12Hour(e.time_out)}</span>` : ""}
            ${e.total_hours_worked ? `<span class="hours-badge">${e.total_hours_worked} hrs</span>` : ""}
          </div>
        </div>
        ${e.accomplishments ? `<div class="daily-accomplishments">${esc(e.accomplishments)}</div>` : ""}
        <div class="daily-actions">
          <button class="btn-sm" data-action="edit-entry" data-date="${e.date}">Edit</button>
          <button class="btn-sm danger" data-action="delete-entry" data-date="${e.date}">Delete</button>
        </div>
      </li>`;
  }).join("");
  
  ul.querySelectorAll("[data-action='edit-entry']").forEach(b =>
    b.onclick = () => openEntryModal(state.dailyEntries.find(e => e.date === b.dataset.date))
  );
  ul.querySelectorAll("[data-action='delete-entry']").forEach(b =>
    b.onclick = () => deleteEntry(b.dataset.date)
  );
}

// ── View switching ────────────────────────────────────────────────────────────

document.getElementById("nav-projects-tab").onclick = () => switchView("projects");
document.getElementById("nav-daily-tab").onclick = () => switchView("daily");

function switchView(view) {
  state.currentView = view;
  
  // Update tab active states
  document.querySelectorAll(".nav-tab").forEach(t => t.classList.remove("active"));
  document.querySelector(`[data-view="${view}"]`).classList.add("active");
  
  // Update main content visibility
  if (view === "projects") {
    document.getElementById("daily-view").classList.add("hidden");
    document.getElementById("project-view").classList.toggle("hidden", !state.activeProject);
    document.getElementById("empty-state").classList.toggle("hidden", !!state.activeProject);
  } else {
    document.getElementById("project-view").classList.add("hidden");
    document.getElementById("empty-state").classList.add("hidden");
    document.getElementById("daily-view").classList.remove("hidden");
    loadDailyEntries();
  }
}

// ── Render ────────────────────────────────────────────────────────────────────

function renderProjectList() {
  const list = document.getElementById("project-list");
  list.innerHTML = state.projects.map(p => `
    <li class="project-item ${p.id === state.activeProject?.id ? "active" : ""}"
        data-id="${p.id}">
      <span class="project-dot-sm" style="background:${p.color}"></span>
      <span class="project-item-name">${esc(p.name)}</span>
      <span class="project-item-count">${p.task_count}</span>
    </li>`).join("");
  list.querySelectorAll(".project-item").forEach(el =>
    el.onclick = () => selectProject(+el.dataset.id)
  );
}

function renderProjectView() {
  const view  = document.getElementById("project-view");
  const empty = document.getElementById("empty-state");
  if (!state.activeProject) {
    view.classList.add("hidden");
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");
  view.classList.remove("hidden");
  document.getElementById("project-dot").style.background = state.activeProject.color;
  document.getElementById("project-name").textContent = state.activeProject.name;
  document.getElementById("project-desc").textContent = state.activeProject.description || "";
  renderProjectLinks();
  renderTasks();
}

function renderProjectLinks() {
  const ul = document.getElementById("project-link-list");
  ul.innerHTML = state.projectLinks.map(l => `
    <li class="link-chip">
      <a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.url)}</a>
      <button data-id="${l.id}" data-type="project" title="Remove">×</button>
    </li>`).join("");
  ul.querySelectorAll("button").forEach(b =>
    b.onclick = () => deleteLink(+b.dataset.id, b.dataset.type)
  );
}

function renderTaskLinksInModal() {
  const ul = document.getElementById("task-link-list");
  ul.innerHTML = state.taskLinks.map(l => `
    <li class="link-chip">
      <a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title || l.url)}</a>
      <button data-id="${l.id}" data-type="task" title="Remove">×</button>
    </li>`).join("");
  ul.querySelectorAll("button").forEach(b =>
    b.onclick = () => deleteLink(+b.dataset.id, b.dataset.type)
  );
}

function renderTasks() {
  const ul = document.getElementById("task-list");
  const today = new Date().toISOString().slice(0, 10);
  ul.innerHTML = state.tasks.map(t => {
    const overdue = t.due_date && t.due_date < today && t.status !== "done";
    return `
    <li class="task-card ${t.status === "done" ? "done" : ""}" data-id="${t.id}">
      <input class="task-checkbox" type="checkbox" ${t.status === "done" ? "checked" : ""}
             data-id="${t.id}" />
      <div class="task-body">
        <div class="task-title">${esc(t.title)}</div>
        ${t.description ? `<div class="task-desc">${esc(t.description)}</div>` : ""}
        <div class="task-meta">
          <span class="badge badge-status-${t.status}">${statusLabel(t.status)}</span>
          <span class="badge badge-priority-${t.priority}">${cap(t.priority)}</span>
          ${t.due_date ? `<span class="task-due ${overdue ? "overdue" : ""}">Due ${t.due_date}</span>` : ""}
        </div>
      </div>
      <div class="task-actions">
        <button class="btn-sm" data-action="edit" data-id="${t.id}">Edit</button>
        <button class="btn-sm danger" data-action="delete" data-id="${t.id}">Del</button>
      </div>
    </li>`;
  }).join("") || `<li style="color:var(--text-muted);padding:12px 0">No tasks yet.</li>`;

  ul.querySelectorAll(".task-checkbox").forEach(cb =>
    cb.onchange = () => toggleTaskDone(+cb.dataset.id, cb.checked)
  );
  ul.querySelectorAll("[data-action='edit']").forEach(b =>
    b.onclick = () => openTaskModal(state.tasks.find(t => t.id === +b.dataset.id))
  );
  ul.querySelectorAll("[data-action='delete']").forEach(b =>
    b.onclick = () => deleteTask(+b.dataset.id)
  );
}

// ── Utils ─────────────────────────────────────────────────────────────────────

function show(id) { document.getElementById(id).classList.remove("hidden"); }
function hide(id) { document.getElementById(id).classList.add("hidden"); }
function esc(s)   { return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function cap(s)   { return s ? s[0].toUpperCase() + s.slice(1) : ""; }
function statusLabel(s) {
  return { todo: "To Do", in_progress: "In Progress", done: "Done" }[s] ?? s;
}
function incrementProjectCount(id, delta) {
  const p = state.projects.find(p => p.id === id);
  if (p) { p.task_count = (p.task_count || 0) + delta; renderProjectList(); }
}

// Close modals on backdrop click
["project-modal-backdrop","task-modal-backdrop","link-modal-backdrop","entry-modal-backdrop"].forEach(id => {
  document.getElementById(id).addEventListener("click", e => {
    if (e.target.id === id) hide(id);
  });
});

// ── Lightbox ──────────────────────────────────────────────────────────────────

const lb = {
  scale: 1, minScale: 0.1, maxScale: 8,
  offsetX: 0, offsetY: 0,
  dragging: false, startX: 0, startY: 0, originX: 0, originY: 0,
};

function openLightbox(src, alt) {
  const img   = document.getElementById("lightbox-img");
  const stage = document.getElementById("lightbox-stage");
  img.src = src;
  img.alt = alt || "";
  lb.scale = 1; lb.offsetX = 0; lb.offsetY = 0;
  applyLightboxTransform();
  stage.classList.remove("dragging");
  show("lightbox");
}

function closeLightbox() { hide("lightbox"); }

function applyLightboxTransform() {
  const img = document.getElementById("lightbox-img");
  img.style.transform = `translate(${lb.offsetX}px, ${lb.offsetY}px) scale(${lb.scale})`;
  document.getElementById("lb-zoom-label").textContent = Math.round(lb.scale * 100) + "%";
}

function lbZoom(delta, cx, cy) {
  const img   = document.getElementById("lightbox-img");
  const rect  = img.getBoundingClientRect();
  const prevScale = lb.scale;
  lb.scale = Math.min(lb.maxScale, Math.max(lb.minScale, lb.scale * delta));
  // Zoom toward the cursor/center point
  const ratio = lb.scale / prevScale;
  const imgCX = rect.left + rect.width  / 2;
  const imgCY = rect.top  + rect.height / 2;
  lb.offsetX += (cx - imgCX) * (1 - ratio);
  lb.offsetY += (cy - imgCY) * (1 - ratio);
  applyLightboxTransform();
}

// Wheel zoom
document.getElementById("lightbox-stage").addEventListener("wheel", e => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
  lbZoom(factor, e.clientX, e.clientY);
}, { passive: false });

// Button zoom
document.getElementById("lb-zoom-in").onclick  = () => lbZoom(1.25, window.innerWidth / 2, window.innerHeight / 2);
document.getElementById("lb-zoom-out").onclick  = () => lbZoom(1 / 1.25, window.innerWidth / 2, window.innerHeight / 2);
document.getElementById("lb-reset").onclick     = () => { lb.scale = 1; lb.offsetX = 0; lb.offsetY = 0; applyLightboxTransform(); };
document.getElementById("lightbox-close").onclick = closeLightbox;

// Click backdrop (stage) to close when not dragging
document.getElementById("lightbox-stage").addEventListener("click", e => {
  if (e.target === document.getElementById("lightbox-stage")) closeLightbox();
});

// Drag to pan
const stage = document.getElementById("lightbox-stage");
stage.addEventListener("mousedown", e => {
  if (e.button !== 0) return;
  lb.dragging = true;
  lb.startX = e.clientX - lb.offsetX;
  lb.startY = e.clientY - lb.offsetY;
  lb.originX = lb.offsetX;
  lb.originY = lb.offsetY;
  stage.classList.add("dragging");
});
window.addEventListener("mousemove", e => {
  if (!lb.dragging) return;
  lb.offsetX = e.clientX - lb.startX;
  lb.offsetY = e.clientY - lb.startY;
  applyLightboxTransform();
});
window.addEventListener("mouseup", e => {
  if (!lb.dragging) return;
  lb.dragging = false;
  stage.classList.remove("dragging");
  // If barely moved, treat as close-backdrop click
  const moved = Math.abs(lb.offsetX - lb.originX) + Math.abs(lb.offsetY - lb.originY);
  if (moved < 4 && e.target === stage) closeLightbox();
});

// Double-click: toggle fit ↔ 200%
document.getElementById("lightbox-stage").addEventListener("dblclick", e => {
  if (e.target === stage) return;
  if (lb.scale !== 1) { lb.scale = 1; lb.offsetX = 0; lb.offsetY = 0; }
  else lbZoom(2, e.clientX, e.clientY);
  applyLightboxTransform();
});

// Keyboard
document.addEventListener("keydown", e => {
  if (document.getElementById("lightbox").classList.contains("hidden")) return;
  if (e.key === "Escape") closeLightbox();
  if (e.key === "+" || e.key === "=") lbZoom(1.25, window.innerWidth / 2, window.innerHeight / 2);
  if (e.key === "-")                   lbZoom(1 / 1.25, window.innerWidth / 2, window.innerHeight / 2);
  if (e.key === "0")                   { lb.scale = 1; lb.offsetX = 0; lb.offsetY = 0; applyLightboxTransform(); }
});

// ── Init ──────────────────────────────────────────────────────────────────────

loadProjects();
