const { Plugin, PluginSettingTab, ItemView, Modal, Setting, Notice, TFolder, TFile, normalizePath } = require("obsidian");

const VIEW_TYPE_HEALTHDECK = "healthdeck-view";

const DEFAULT_SETTINGS = {
  baseFolder: "Health",
  attachmentsFolder: "Health/Attachments",
  defaultCondition: "general",
  conditionTracks: ["Crohn's Disease", "Pancreatitis", "General"],
  summaryDefaultDays: 90,
  mirrorToDailyNote: false,
  dailyNotesFolder: "Daily Notes",
  dailyNoteHeading: "## Health Log"
};

const BIOMARKER_PRESETS = [
  { id: "", label: "Custom biomarker...", unit: "", min: "", max: "", cond: "" },
  { id: "F-Calprotectin", label: "F-Calprotectin (IBD inflammation)", unit: "mg/kg", min: 0, max: 50, cond: "crohns" },
  { id: "CRP", label: "CRP (Systemic inflammation)", unit: "mg/L", min: 0, max: 5, cond: "general" },
  { id: "P-Amylase", label: "P-Amylase (Pancreas)", unit: "ukat/L", min: 0.15, max: 1.1, cond: "pancreatitis" },
  { id: "P-Lipase", label: "P-Lipase (Pancreas)", unit: "ukat/L", min: 0.2, max: 1.0, cond: "pancreatitis" },
  { id: "F-Elastase-1", label: "F-Elastase-1 (Exocrine pancreas)", unit: "ug/g", min: 200, max: 500, cond: "pancreatitis" },
  { id: "Hb", label: "Hb / Hemoglobin", unit: "g/L", min: 134, max: 170, cond: "general" },
  { id: "Ferritin", label: "Ferritin (Iron stores)", unit: "ug/L", min: 30, max: 400, cond: "crohns" },
  { id: "Vitamin B12", label: "Vitamin B12", unit: "pmol/L", min: 150, max: 650, cond: "crohns" },
  { id: "Albumin", label: "Albumin", unit: "g/L", min: 36, max: 48, cond: "crohns" },
  { id: "ALAT", label: "ALAT (Liver)", unit: "ukat/L", min: 0.15, max: 1.1, cond: "general" },
  { id: "Bilirubin", label: "Bilirubin (Biliary / Liver)", unit: "umol/L", min: 5, max: 25, cond: "pancreatitis" },
  { id: "HbA1c", label: "HbA1c (Endocrine pancreas)", unit: "mmol/mol", min: 27, max: 42, cond: "pancreatitis" },
  { id: "Drug Trough", label: "Biologic Trough Level", unit: "mg/L", min: 5, max: 15, cond: "crohns" }
];

function slugifyTrack(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9\u00e5\u00e4\u00f6_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "general";
}

function getConfiguredTracks(settings) {
  const raw = Array.isArray(settings && settings.conditionTracks) && settings.conditionTracks.length > 0
    ? settings.conditionTracks
    : ["Crohn's Disease", "Pancreatitis", "General"];
  const list = [];
  const seen = new Set();
  for (const label of raw) {
    const clean = String(label || "").trim();
    if (!clean) continue;
    const id = clean.toLowerCase() === "crohn's disease" ? "crohns" : slugifyTrack(clean);
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({ id, label: clean });
  }
  if (!seen.has("general")) list.push({ id: "general", label: "General" });
  return list;
}

function normalizeConditionList(cond, settings = null) {
  const out = [];
  const addId = (rawVal) => {
    const clean = String(rawVal || "").trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (low === "both") {
      if (!out.includes("crohns")) out.push("crohns");
      if (!out.includes("pancreatitis")) out.push("pancreatitis");
      return;
    }
    if (settings) {
      const match = getConfiguredTracks(settings).find(
        (t) => t.id === low || t.label.toLowerCase() === low
      );
      if (match) {
        if (!out.includes(match.id)) out.push(match.id);
        return;
      }
    }
    const id = low === "crohn's disease" ? "crohns" : slugifyTrack(clean);
    if (!out.includes(id)) out.push(id);
  };

  if (Array.isArray(cond)) {
    for (const item of cond) addId(item);
  } else if (typeof cond === "string" && cond.trim()) {
    if (cond.includes(",") && !cond.startsWith("[[")) {
      for (const part of cond.split(",")) addId(part);
    } else {
      addId(cond);
    }
  }
  if (out.length === 0) out.push("general");
  return out;
}

function formatConditionLabel(cond, settings = null) {
  const ids = normalizeConditionList(cond, settings);
  const tracks = settings ? getConfiguredTracks(settings) : [];
  return ids.map((id) => {
    const found = tracks.find((t) => t.id === id);
    if (found) return found.label;
    if (id === "crohns") return "Crohn's Disease";
    if (id === "pancreatitis") return "Pancreatitis";
    if (id === "general") return "General";
    return id;
  }).join(", ");
}

function renderTrackMultiPicker(parent, settings, initialList, onChange) {
  const wrap = parent.createDiv({ cls: "hd-pills" });
  const selected = new Set(normalizeConditionList(initialList, settings));
  const tracks = getConfiguredTracks(settings);

  const redraw = () => {
    wrap.empty();
    for (const t of tracks) {
      const active = selected.has(t.id);
      const pill = wrap.createEl("button", {
        type: "button",
        text: (active ? "\u2713 " : "") + t.label,
        cls: `hd-pill ${active ? "is-active" : ""}`
      });
      pill.addEventListener("click", async () => {
        if (selected.has(t.id)) {
          if (selected.size > 1) selected.delete(t.id);
        } else {
          selected.add(t.id);
        }
        redraw();
        await onChange(Array.from(selected));
      });
    }
  };

  redraw();
  return wrap;
}

function formatScheduleSummary(schedule) {
  if (!Array.isArray(schedule) || schedule.length === 0) return "";
  return schedule.map((s) => `${s.dose || ""} ${s.label || ""}`.trim()).filter(Boolean).join(", ");
}

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDoseCheckRegex(dateISO, slot) {
  const label = escapeRegExp((slot.label || "Dose").trim());
  const dosePart = slot.dose ? `\\s*\\(${escapeRegExp(String(slot.dose).trim())}\\)` : "(?:\\s*\\([^)]*\\))?";
  return new RegExp(`^-\\s*\\[([xX])\\]\\s*${escapeRegExp(dateISO)}(?:\\s+(\\d{2}:\\d{2}))?\\s*\\|\\s*${label}${dosePart}\\s*$`, "m");
}

function renderScheduleEditor(container, scheduleList, defaultDose, onChange) {
  const wrap = container.createDiv({ cls: "hd-sched-editor" });
  const presetsRow = wrap.createDiv({ cls: "hd-pills", attr: { style: "margin-bottom: 8px;" } });
  const slotsWrap = wrap.createDiv({ cls: "hd-sched-slots" });

  const redraw = () => {
    slotsWrap.empty();
    scheduleList.forEach((slot, idx) => {
      const row = slotsWrap.createDiv({ cls: "hd-sched-slot-row" });
      const lblInp = row.createEl("input", {
        cls: "hd-input",
        attr: { type: "text", placeholder: "Morning", value: slot.label || "" }
      });
      lblInp.value = slot.label || "";
      lblInp.addEventListener("change", async () => {
        scheduleList[idx].label = lblInp.value.trim();
        await onChange(scheduleList);
      });

      const timeInp = row.createEl("input", {
        cls: "hd-input hd-sched-time",
        attr: { type: "text", placeholder: "08:00", value: slot.time || "" }
      });
      timeInp.value = slot.time || "";
      timeInp.addEventListener("change", async () => {
        scheduleList[idx].time = timeInp.value.trim();
        await onChange(scheduleList);
      });

      const doseInp = row.createEl("input", {
        cls: "hd-input",
        attr: { type: "text", placeholder: "25 mg", value: slot.dose || "" }
      });
      doseInp.value = slot.dose || "";
      doseInp.addEventListener("change", async () => {
        scheduleList[idx].dose = doseInp.value.trim();
        await onChange(scheduleList);
      });

      const delBtn = row.createEl("button", {
        type: "button",
        text: "\u00d7",
        cls: "hd-btn-icon",
        attr: { title: "Remove slot" }
      });
      delBtn.addEventListener("click", async () => {
        scheduleList.splice(idx, 1);
        redraw();
        await onChange(scheduleList);
      });
    });
  };

  for (const [lbl, tm] of [["Morning", "08:00"], ["Lunch", "12:00"], ["Evening", "20:00"], ["Bedtime", "22:00"]]) {
    const b = presetsRow.createEl("button", {
      type: "button",
      text: `+ ${lbl}`,
      cls: "hd-pill"
    });
    b.addEventListener("click", async () => {
      scheduleList.push({ label: lbl, time: tm, dose: defaultDose || "" });
      redraw();
      await onChange(scheduleList);
    });
  }

  redraw();
  return wrap;
}

function addDaysISO(baseISO, days) {
  const clean = String(baseISO || "").trim() || todayISO();
  const parts = clean.split("-").map(Number);
  const dt = parts.length === 3
    ? new Date(parts[0], parts[1] - 1, parts[2])
    : new Date();
  dt.setDate(dt.getDate() + Number(days || 0));
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function inferFrequencyDays(freqStr) {
  const f = String(freqStr || "").toLowerCase().trim();
  if (!f) return null;
  if (/\b(biweekly|every\s*2\s*weeks?|varannan)\b/.test(f)) return 14;
  if (/\b(weekly|every\s*week|1x\/week|once\s*a\s*week|varje\s*vecka)\b/.test(f)) return 7;
  if (/\b(monthly|every\s*month|varje\s*m\u00e5nad)\b/.test(f)) return 30;
  const weekMatch = f.match(/(?:every|var)\s*(\d+)(?::e|:a)?\s*(?:weeks?|veck\w*)/);
  if (weekMatch) return Number(weekMatch[1]) * 7;
  const dayMatch = f.match(/(?:every|var)\s*(\d+)(?::e|:a)?\s*(?:days?|dag\w*)/);
  if (dayMatch) return Number(dayMatch[1]);
  const monthMatch = f.match(/(?:every|var)\s*(\d+)(?::e|:a)?\s*(?:months?|m\u00e5nad\w*)/);
  if (monthMatch) return Number(monthMatch[1]) * 30;
  return null;
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysAgoISO(days) {
  if (!days || days <= 0) return "";
  const d = new Date();
  d.setDate(d.getDate() - Number(days));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function sanitizeFilename(name) {
  return String(name || "Record")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim() || "Record";
}

function computeHBI(data) {
  const wb = Number(data.wellbeing ?? 0);
  const pain = Number(data.pain_score ?? 0);
  const stools = Number(data.stools_per_day ?? 0);
  const mass = Number(data.abdominal_mass ?? 0);
  const comp = Number(data.complications ?? 0);
  if ([wb, pain, stools].every((n) => isNaN(n))) return null;
  return (isNaN(wb) ? 0 : wb) + (isNaN(pain) ? 0 : pain) + (isNaN(stools) ? 0 : stools) + (isNaN(mass) ? 0 : mass) + (isNaN(comp) ? 0 : comp);
}

function evaluateHBIStatus(hbi) {
  if (hbi === null || isNaN(hbi)) return { label: "Logged", cls: "hd-badge-neutral" };
  if (hbi < 5) return { label: `HBI ${hbi} (Remission)`, cls: "hd-badge-ok" };
  if (hbi <= 7) return { label: `HBI ${hbi} (Mild)`, cls: "hd-badge-warn" };
  if (hbi <= 16) return { label: `HBI ${hbi} (Moderate)`, cls: "hd-badge-high" };
  return { label: `HBI ${hbi} (Severe)`, cls: "hd-badge-high" };
}

function extractAttachments(fm) {
  const out = [];
  if (Array.isArray(fm.attachments)) {
    for (const a of fm.attachments) {
      if (a) out.push(String(a).trim());
    }
  } else if (typeof fm.attachments === "string" && fm.attachments.trim()) {
    out.push(fm.attachments.trim());
  }
  if (fm.attachment) {
    const single = String(fm.attachment).trim();
    if (single && !out.includes(single)) out.unshift(single);
  }
  return out;
}

function buildNoteMarkdown(fmObj, bodyText = "") {
  const lines = ["---"];
  for (const [k, v] of Object.entries(fmObj)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      lines.push(`${k}:`);
      for (const item of v) {
        lines.push(`  - "${String(item).replace(/"/g, '\\"')}"`);
      }
    } else if (typeof v === "string" && (v.includes(":") || v.includes("#") || v.startsWith("[["))) {
      lines.push(`${k}: "${v.replace(/"/g, '\\"')}"`);
    } else {
      lines.push(`${k}: ${v}`);
    }
  }
  lines.push("---", "");
  const cleanBody = String(bodyText || "").trim();
  if (cleanBody) {
    lines.push(cleanBody, "");
  }
  return lines.join("\n");
}

class HealthDeckView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.activeTab = "overview";
    this.headerCollapsed = false;
    this.conditionFilter = "all";
    this.searchQuery = "";
    this.subFilter = "all";
    this.selectedPath = null;
    this.items = [];
  }

  getViewType() {
    return VIEW_TYPE_HEALTHDECK;
  }

  getDisplayText() {
    return "HealthDeck";
  }

  getIcon() {
    return "heart-pulse";
  }

  async onOpen() {
    await this.loadData();
    this.render();
  }

  async loadData() {
    this.items = [];
    const base = normalizePath(this.plugin.settings.baseFolder || "Health");
    const root = this.app.vault.getAbstractFileByPath(base);
    if (!(root instanceof TFolder)) return;

    const files = [];
    const walk = (folder) => {
      for (const child of folder.children) {
        if (child instanceof TFolder) walk(child);
        else if (child instanceof TFile && child.extension === "md") files.push(child);
      }
    };
    walk(root);

    for (const file of files) {
      const cache = this.app.metadataCache.getFileCache(file);
      const fm = cache && cache.frontmatter ? { ...cache.frontmatter } : null;
      if (!fm || !fm.type) continue;
      const raw = await this.app.vault.cachedRead(file);
      const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
      this.items.push({
        file,
        path: file.path,
        name: file.basename,
        data: fm,
        attachments: extractAttachments(fm),
        body
      });
    }
  }

  matchesCondition(item) {
    if (this.conditionFilter === "all") return true;
    const list = normalizeConditionList(item.data.condition, this.plugin.settings);
    return list.includes(this.conditionFilter);
  }

  getFilteredItems(typeFilter = null) {
    const q = this.searchQuery.toLowerCase().trim();
    return this.items.filter((item) => {
      if (typeFilter && item.data.type !== typeFilter) return false;
      if (!this.matchesCondition(item)) return false;
      if (q) {
        const hay = `${item.name} ${Object.values(item.data).join(" ")} ${item.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  evaluateLabStatus(data) {
    const val = Number(data.value);
    const min = data.ref_min !== undefined && data.ref_min !== "" ? Number(data.ref_min) : null;
    const max = data.ref_max !== undefined && data.ref_max !== "" ? Number(data.ref_max) : null;
    if (isNaN(val)) return { label: "Logged", cls: "hd-badge-neutral" };
    if (max !== null && val > max) return { label: "High", cls: "hd-badge-high" };
    if (min !== null && val < min) return { label: "Low", cls: "hd-badge-low" };
    if (min !== null || max !== null) return { label: "Normal", cls: "hd-badge-ok" };
    return { label: "Logged", cls: "hd-badge-neutral" };
  }

  render() {
    const container = this.containerEl.children[1];
    container.empty();
    container.addClass("hd-root");
    if (this.headerCollapsed) container.addClass("is-header-collapsed");

    const mobileBar = container.createDiv({ cls: "hd-mobile-bar" });
    mobileBar.createEl("span", { text: "HealthDeck", cls: "hd-mobile-title" });
    const mobileActions = mobileBar.createDiv({ cls: "hd-mobile-bar-actions" });

    const mobAddBtn = mobileActions.createEl("button", { text: "+ Add", cls: "hd-btn-primary" });
    mobAddBtn.addEventListener("click", () => {
      const defaultTab = this.activeTab === "flares" ? "flare" : "lab";
      new AddHealthEntryModal(this.app, this.plugin, defaultTab, async (createdPath) => {
        await this.loadData();
        if (createdPath) this.selectedPath = createdPath;
        this.render();
      }).open();
    });

    const toggleHeaderBtn = mobileActions.createEl("button", {
      text: this.headerCollapsed ? "Show Menu" : "Hide Menu",
      cls: "hd-btn-secondary"
    });
    toggleHeaderBtn.addEventListener("click", () => {
      this.headerCollapsed = !this.headerCollapsed;
      container.toggleClass("is-header-collapsed", this.headerCollapsed);
      toggleHeaderBtn.setText(this.headerCollapsed ? "Show Menu" : "Hide Menu");
    });

    const topbar = container.createDiv({ cls: "hd-topbar" });
    const titleWrap = topbar.createDiv({ cls: "hd-title-wrap" });
    titleWrap.createEl("span", { text: "HealthDeck", cls: "hd-title" });
    titleWrap.createEl("span", { text: "v0.3.10", cls: "hd-version" });

    const tabs = topbar.createDiv({ cls: "hd-tabs" });
    const tabDefs = [
      { id: "overview", label: "Overview" },
      { id: "medications", label: "Medications" },
      { id: "labs", label: "Lab Results" },
      { id: "visits", label: "Visits & Referrals" },
      { id: "flares", label: "Flare & Symptom Log" }
    ];
    for (const t of tabDefs) {
      const btn = tabs.createEl("button", {
        text: t.label,
        cls: `hd-tab ${this.activeTab === t.id ? "is-active" : ""}`
      });
      btn.addEventListener("click", () => {
        this.activeTab = t.id;
        this.subFilter = "all";
        this.render();
      });
    }

    const actions = topbar.createDiv({ cls: "hd-actions" });
    const searchInput = actions.createEl("input", {
      type: "search",
      placeholder: "Search records...",
      cls: "hd-search",
      value: this.searchQuery
    });
    searchInput.addEventListener("input", (e) => {
      this.searchQuery = e.target.value;
      this.renderBody(mainWrap);
    });

    const exportBtn = actions.createEl("button", { text: "Doctor Summary", cls: "hd-btn-secondary" });
    exportBtn.addEventListener("click", () => {
      new DoctorSummaryModal(this.app, this.plugin, this.items).open();
    });

    const settingsBtn = actions.createEl("button", { text: "Settings", cls: "hd-btn-secondary" });
    settingsBtn.addEventListener("click", () => {
      if (this.app.setting && typeof this.app.setting.open === "function") {
        this.app.setting.open();
        this.app.setting.openTabById(this.plugin.manifest.id);
      }
    });

    const addBtn = actions.createEl("button", { text: "+ Add Entry", cls: "hd-btn-primary" });
    addBtn.addEventListener("click", () => {
      const defaultTab = this.activeTab === "flares" ? "flare" : "lab";
      new AddHealthEntryModal(this.app, this.plugin, defaultTab, async (createdPath) => {
        await this.loadData();
        if (createdPath) this.selectedPath = createdPath;
        this.render();
      }).open();
    });

    const condBar = container.createDiv({ cls: "hd-cond-bar" });
    condBar.createSpan({ text: "Condition Track:", cls: "hd-cond-label" });
    const dynamicTracks = getConfiguredTracks(this.plugin.settings);
    const condDefs = [["all", "All Tracks"], ...dynamicTracks.map((t) => [t.id, t.label])];
    for (const [cid, clabel] of condDefs) {
      const pill = condBar.createEl("button", {
        text: clabel,
        cls: `hd-pill ${this.conditionFilter === cid ? "is-active" : ""}`
      });
      pill.addEventListener("click", () => {
        this.conditionFilter = cid;
        this.render();
      });
    }
    const editTracksBtn = condBar.createEl("button", {
      text: "+ Tracks",
      cls: "hd-pill",
      attr: { title: "Customize condition tracks in Settings" }
    });
    editTracksBtn.addEventListener("click", () => {
      if (this.app.setting && typeof this.app.setting.open === "function") {
        this.app.setting.open();
        this.app.setting.openTabById(this.plugin.manifest.id);
      }
    });

    const mainWrap = container.createDiv({ cls: "hd-main" });
    this.renderBody(mainWrap);
  }

  renderBody(mainWrap) {
    mainWrap.empty();
    const contentCol = mainWrap.createDiv({ cls: "hd-content" });

    if (this.activeTab === "overview") this.renderOverview(contentCol);
    else if (this.activeTab === "medications") this.renderMedications(contentCol);
    else if (this.activeTab === "labs") this.renderLabs(contentCol);
    else if (this.activeTab === "visits") this.renderVisits(contentCol);
    else if (this.activeTab === "flares") this.renderFlares(contentCol);

    const selectedItem = this.items.find((i) => i.path === this.selectedPath);
    if (selectedItem) {
      this.renderDetailPanel(mainWrap, selectedItem);
    }
  }

  async renderOverview(parent) {
    const meds = this.getFilteredItems("medication").filter((m) => (m.data.status || "active") === "active");
    const labs = this.getFilteredItems("lab").sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    const visits = this.getFilteredItems("visit").sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    const flares = this.getFilteredItems("flare").sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    const openReferrals = visits.filter((v) => v.data.category === "referral" && v.data.status !== "completed");

    const stats = parent.createDiv({ cls: "hd-stats-row" });
    this.createStatCard(stats, "Active Medications", String(meds.length), "Currently prescribed");
    this.createStatCard(stats, "Lab Entries", String(labs.length), labs[0] ? `Latest: ${labs[0].data.date || "-"}` : "No labs yet");
    this.createStatCard(stats, "Open Referrals", String(openReferrals.length), "Pending or booked");
    this.createStatCard(stats, "Flare / Symptom Logs", String(flares.length), flares[0] ? `Latest: ${flares[0].data.date || "-"}` : "No symptom logs yet");

    await this.renderDailyMedChecklist(parent, meds);

    parent.createEl("h3", { text: "Active Medications", cls: "hd-section-title" });
    if (meds.length === 0) {
      parent.createDiv({ text: "No active medications in this track.", cls: "hd-empty" });
    } else {
      const grid = parent.createDiv({ cls: "hd-card-grid" });
      for (const item of meds) this.renderMedCard(grid, item);
    }

    parent.createEl("h3", { text: "Recent Timeline", cls: "hd-section-title" });
    const allSorted = this.getFilteredItems().sort((a, b) => {
      const da = String(a.data.date || a.data.start_date || "");
      const db = String(b.data.date || b.data.start_date || "");
      return db.localeCompare(da);
    });

    if (allSorted.length === 0) {
      parent.createDiv({ text: "No records found. Click + Add Entry to create your first note.", cls: "hd-empty" });
      return;
    }

    const timeline = parent.createDiv({ cls: "hd-timeline" });
    for (const item of allSorted.slice(0, 18)) {
      const row = timeline.createDiv({ cls: `hd-timeline-row ${this.selectedPath === item.path ? "is-selected" : ""}` });
      const dateStr = item.data.date || item.data.start_date || "No date";
      row.createDiv({ text: dateStr, cls: "hd-tl-date" });
      const badge = row.createDiv({ cls: `hd-type-pill hd-type-${item.data.type}` });
      badge.setText(String(item.data.type).toUpperCase());
      const info = row.createDiv({ cls: "hd-tl-info" });
      const attMark = item.attachments.length > 0 ? ` [${item.attachments.length} file]` : "";
      const cList = normalizeConditionList(item.data.condition, this.plugin.settings);
      const condTag = !(cList.length === 1 && cList[0] === "general") ? ` (${formatConditionLabel(cList, this.plugin.settings)})` : "";
      info.createDiv({ text: `${item.data.title || item.data.biomarker || item.name}${condTag}${attMark}`, cls: "hd-tl-title" });
      info.createDiv({ text: this.getSubtitle(item), cls: "hd-tl-sub" });
      row.addEventListener("click", () => this.toggleSelect(item));
    }
  }

  renderMedications(parent) {
    const pills = parent.createDiv({ cls: "hd-pills" });
    for (const f of ["all", "active", "stopped"]) {
      const p = pills.createEl("button", {
        text: f === "all" ? "All" : f === "active" ? "Active" : "History / Stopped",
        cls: `hd-pill ${this.subFilter === f ? "is-active" : ""}`
      });
      p.addEventListener("click", () => {
        this.subFilter = f;
        this.renderBody(this.containerEl.querySelector(".hd-main"));
      });
    }

    let meds = this.getFilteredItems("medication");
    if (this.subFilter !== "all") {
      meds = meds.filter((m) => (m.data.status || "active") === this.subFilter);
    }

    if (meds.length === 0) {
      parent.createDiv({ text: "No medications match the current filter.", cls: "hd-empty" });
      return;
    }

    const grid = parent.createDiv({ cls: "hd-card-grid" });
    for (const item of meds) this.renderMedCard(grid, item);
  }

  renderMedCard(grid, item) {
    const d = item.data;
    const isSelected = this.selectedPath === item.path;
    const card = grid.createDiv({ cls: `hd-card ${isSelected ? "is-selected" : ""}` });
    const head = card.createDiv({ cls: "hd-card-head" });
    head.createDiv({ text: d.title || item.name, cls: "hd-card-title" });
    const isActive = (d.status || "active") === "active";
    head.createSpan({
      text: isActive ? "Active" : "Stopped",
      cls: `hd-badge ${isActive ? "hd-badge-ok" : "hd-badge-neutral"}`
    });
    const schedSummary = formatScheduleSummary(d.schedule);
    const medMeta = [schedSummary || d.dose, d.frequency].filter(Boolean).join(" \u00b7 ");
    card.createDiv({ text: medMeta, cls: "hd-card-meta" });
    if (d.indication) card.createDiv({ text: `Indication: ${d.indication}`, cls: "hd-card-sub" });
    if (d.next_dose_date) card.createDiv({ text: `Next dose: ${d.next_dose_date}`, cls: "hd-card-sub" });
    const foot = card.createDiv({ cls: "hd-card-foot" });
    foot.createSpan({ text: d.start_date ? `Started: ${d.start_date}` : "" });
    if (isActive && (d.next_dose_date || inferFrequencyDays(d.frequency) !== null)) {
      const quickDoseBtn = foot.createEl("button", {
        text: "✓ Log Dose",
        cls: "hd-pill hd-quick-dose-btn",
        attr: { title: "Log dose taken today and advance next dose date" }
      });
      quickDoseBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        await this.logMedicationDose(item, todayISO());
        const mainWrap = this.containerEl.querySelector(".hd-main");
        if (mainWrap) await this.refreshSelection(mainWrap, item.path);
      });
    } else {
      foot.createSpan({ text: formatConditionLabel(d.condition, this.plugin.settings) });
    }
    card.addEventListener("click", () => this.toggleSelect(item));
  }

  renderLabs(parent) {
    const labs = this.getFilteredItems("lab").sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    if (labs.length === 0) {
      parent.createDiv({ text: "No lab results logged in this track yet.", cls: "hd-empty" });
      return;
    }

    const groups = new Map();
    for (const item of labs) {
      const marker = item.data.biomarker || item.data.title || item.name;
      if (!groups.has(marker)) groups.set(marker, []);
      groups.get(marker).push(item);
    }

    parent.createEl("h3", { text: "Biomarker Summary", cls: "hd-section-title" });
    const grid = parent.createDiv({ cls: "hd-card-grid" });
    for (const [marker, entries] of groups.entries()) {
      const latest = entries[0];
      const d = latest.data;
      const status = this.evaluateLabStatus(d);
      const isSelected = this.selectedPath === latest.path;
      const card = grid.createDiv({ cls: `hd-card ${isSelected ? "is-selected" : ""}` });
      const head = card.createDiv({ cls: "hd-card-head" });
      head.createDiv({ text: marker, cls: "hd-card-title" });
      head.createSpan({ text: status.label, cls: `hd-badge ${status.cls}` });

      card.createDiv({ text: `${d.value ?? "-"} ${d.unit || ""}`.trim(), cls: "hd-lab-bigval" });
      const refStr = (d.ref_min !== undefined || d.ref_max !== undefined)
        ? `Ref: ${d.ref_min ?? ""}\u2013${d.ref_max ?? ""} ${d.unit || ""}`.trim()
        : "No reference range";
      card.createDiv({ text: refStr, cls: "hd-card-sub" });
      card.createDiv({ text: `Date: ${d.date || "-"} \u00b7 ${entries.length} test(s)`, cls: "hd-card-foot" });
      card.addEventListener("click", () => this.toggleSelect(latest));
    }

    parent.createEl("h3", { text: "All Lab Entries", cls: "hd-section-title" });
    const table = parent.createEl("table", { cls: "hd-table" });
    const thead = table.createEl("thead").createEl("tr");
    for (const h of ["Date", "Biomarker", "Value", "Reference", "Tracks", "Status"]) {
      thead.createEl("th", { text: h });
    }
    const tbody = table.createEl("tbody");
    for (const item of labs) {
      const d = item.data;
      const status = this.evaluateLabStatus(d);
      const tr = tbody.createEl("tr", { cls: this.selectedPath === item.path ? "is-selected" : "" });
      tr.createEl("td", { text: d.date || "-" });
      tr.createEl("td", { text: d.biomarker || d.title || item.name });
      tr.createEl("td", { text: `${d.value ?? "-"} ${d.unit || ""}`.trim() });
      tr.createEl("td", { text: (d.ref_min !== undefined || d.ref_max !== undefined) ? `${d.ref_min ?? ""}\u2013${d.ref_max ?? ""}` : "-" });
      tr.createEl("td", { text: formatConditionLabel(d.condition, this.plugin.settings) });
      tr.createEl("td").createSpan({ text: status.label, cls: `hd-badge ${status.cls}` });
      tr.addEventListener("click", () => this.toggleSelect(item));
    }
  }

  renderVisits(parent) {
    const pills = parent.createDiv({ cls: "hd-pills" });
    const cats = [
      { id: "all", label: "All" },
      { id: "visit", label: "Doctor Visits" },
      { id: "epicrisis", label: "Discharge / Epikris" },
      { id: "referral", label: "Referrals" },
      { id: "exam", label: "Imaging & Scopes" }
    ];
    for (const c of cats) {
      const p = pills.createEl("button", {
        text: c.label,
        cls: `hd-pill ${this.subFilter === c.id ? "is-active" : ""}`
      });
      p.addEventListener("click", () => {
        this.subFilter = c.id;
        this.renderBody(this.containerEl.querySelector(".hd-main"));
      });
    }

    let visits = this.getFilteredItems("visit").sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    if (this.subFilter !== "all") {
      visits = visits.filter((v) => (v.data.category || "visit") === this.subFilter);
    }

    if (visits.length === 0) {
      parent.createDiv({ text: "No visits, discharge summaries, or referrals found.", cls: "hd-empty" });
      return;
    }

    const list = parent.createDiv({ cls: "hd-visit-list" });
    for (const item of visits) {
      const d = item.data;
      const isSelected = this.selectedPath === item.path;
      const card = list.createDiv({ cls: `hd-card ${isSelected ? "is-selected" : ""}` });
      const head = card.createDiv({ cls: "hd-card-head" });
      head.createDiv({ text: d.title || item.name, cls: "hd-card-title" });
      head.createSpan({ text: (d.category || "visit").toUpperCase(), cls: "hd-badge hd-badge-neutral" });

      card.createDiv({ text: `${d.date || "-"} \u00b7 ${d.clinic || "Unknown clinic"} ${d.doctor ? `(${d.doctor})` : ""}`, cls: "hd-card-meta" });
      if (d.summary) card.createDiv({ text: d.summary, cls: "hd-card-sub" });
      const foot = card.createDiv({ cls: "hd-card-foot" });
      foot.createSpan({ text: d.status ? `Status: ${d.status}` : "" });
      foot.createSpan({ text: formatConditionLabel(d.condition, this.plugin.settings) });
      card.addEventListener("click", () => this.toggleSelect(item));
    }
  }

  renderFlares(parent) {
    const flares = this.getFilteredItems("flare").sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));

    const headerRow = parent.createDiv({ cls: "hd-pills" });
    const logBtn = headerRow.createEl("button", { text: "+ Log Flare / Daily Symptom Check", cls: "hd-btn-primary" });
    logBtn.addEventListener("click", () => {
      new AddHealthEntryModal(this.app, this.plugin, "flare", async (createdPath) => {
        await this.loadData();
        if (createdPath) this.selectedPath = createdPath;
        this.render();
      }).open();
    });

    if (flares.length === 0) {
      parent.createDiv({
        text: "No flare or symptom logs yet. Click '+ Log Flare / Daily Symptom Check' to record Bristol stool scale, pain, HBI score, or Creon enzyme usage.",
        cls: "hd-empty"
      });
      return;
    }

    const list = parent.createDiv({ cls: "hd-visit-list" });
    for (const item of flares) {
      const d = item.data;
      const isSelected = this.selectedPath === item.path;
      const card = list.createDiv({ cls: `hd-card ${isSelected ? "is-selected" : ""}` });
      const head = card.createDiv({ cls: "hd-card-head" });
      head.createDiv({ text: `${d.date || "-"} \u00b7 ${d.title || "Symptom & Flare Check"}`, cls: "hd-card-title" });

      const hbi = computeHBI(d);
      const cList = normalizeConditionList(d.condition, this.plugin.settings);
      if (hbi !== null && (cList.includes("crohns") || d.stools_per_day !== undefined)) {
        const st = evaluateHBIStatus(hbi);
        head.createSpan({ text: st.label, cls: `hd-badge ${st.cls}` });
      } else {
        head.createSpan({ text: formatConditionLabel(d.condition, this.plugin.settings), cls: "hd-badge hd-badge-neutral" });
      }

      const metrics = [];
      if (d.stools_per_day !== undefined && d.stools_per_day !== "") metrics.push(`Stools: ${d.stools_per_day}/day`);
      if (d.bristol_scale !== undefined && d.bristol_scale !== "") metrics.push(`Bristol: ${d.bristol_scale}`);
      if (d.pain_score !== undefined && d.pain_score !== "") metrics.push(`Pain: ${d.pain_score}/3`);
      if (d.creon_units !== undefined && d.creon_units !== "") metrics.push(`Creon: ${d.creon_units}`);
      if (d.nocturnal_stools) metrics.push("Nocturnal waking");
      if (d.blood_present) metrics.push("Blood");

      card.createDiv({ text: metrics.join(" \u00b7 ") || "Symptom entry", cls: "hd-card-meta" });
      if (d.triggers) card.createDiv({ text: `Triggers: ${d.triggers}`, cls: "hd-card-sub" });
      const foot = card.createDiv({ cls: "hd-card-foot" });
      foot.createSpan({ text: formatConditionLabel(d.condition, this.plugin.settings) });
      if (item.attachments.length > 0) foot.createSpan({ text: `${item.attachments.length} attachment(s)` });
      card.addEventListener("click", () => this.toggleSelect(item));
    }
  }

  async renderDetailPanel(mainWrap, item) {
    const panel = mainWrap.createDiv({ cls: "hd-detail" });
    const head = panel.createDiv({ cls: "hd-detail-head" });
    head.createDiv({ text: item.data.title || item.data.biomarker || item.name, cls: "hd-detail-title" });
    const closeBtn = head.createEl("button", { text: "\u2715", cls: "hd-close-btn" });
    closeBtn.addEventListener("click", () => {
      this.selectedPath = null;
      this.renderBody(mainWrap);
    });

    const d = item.data;

    const trackGrp = panel.createDiv({ cls: "hd-field-group" });
    trackGrp.createEl("label", { text: "Condition Tracks (select one or more)", cls: "hd-label" });
    renderTrackMultiPicker(trackGrp, this.plugin.settings, d.condition, async (selectedList) => {
      await this.updateFrontmatterField(item, "condition", selectedList);
    });

    if (d.type === "medication") {
      if ((d.status || "active") === "active") {
        const doseBox = panel.createDiv({ cls: "hd-field-group" });
        const stepDays = inferFrequencyDays(d.frequency);
        doseBox.createEl("label", {
          text: stepDays ? `Quick Dose Log (auto-advances +${stepDays}d)` : "Quick Dose Log",
          cls: "hd-label"
        });
        const doseRow = doseBox.createDiv({ cls: "hd-field-row-2" });
        const doseDateInp = doseRow.createEl("input", { cls: "hd-input", attr: { type: "date" } });
        doseDateInp.value = todayISO();
        const logDoseBtn = doseRow.createEl("button", {
          text: "✓ Log Dose & Advance",
          cls: "hd-btn-primary"
        });
        logDoseBtn.addEventListener("click", async () => {
          await this.logMedicationDose(item, doseDateInp.value || todayISO());
          await this.refreshSelection(mainWrap, item.path);
        });
      }

      this.addInlineInput(panel, "Medication Name", d.title || item.name, async (v) => {
        await this.updateFrontmatterField(item, "title", v);
      });
      const row2 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(row2, "Dose", d.dose || "", async (v) => {
        await this.updateFrontmatterField(item, "dose", v);
      });
      this.addInlineInput(row2, "Frequency", d.frequency || "", async (v) => {
        await this.updateFrontmatterField(item, "frequency", v);
      });
      const rowDates = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineSelect(rowDates, "Status", d.status || "active", [
        ["active", "Active"],
        ["paused", "Paused"],
        ["stopped", "Stopped"]
      ], async (v) => {
        await this.app.fileManager.processFrontMatter(item.file, (fm) => {
          fm.status = v;
          if (v === "stopped" && !fm.end_date) fm.end_date = todayISO();
        });
        await this.refreshSelection(mainWrap, item.path);
      });
      this.addInlineInput(rowDates, "Start Date", d.start_date || "", async (v) => {
        await this.updateFrontmatterField(item, "start_date", v);
      }, "date");
      const rowExtra = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(rowExtra, "Next Dose / Infusion", d.next_dose_date || "", async (v) => {
        await this.updateFrontmatterField(item, "next_dose_date", v);
      }, "date");
      this.addInlineInput(rowExtra, "Stop Reason (if stopped)", d.stop_reason || "", async (v) => {
        await this.updateFrontmatterField(item, "stop_reason", v);
      });
      this.addInlineInput(panel, "Indication", d.indication || "", async (v) => {
        await this.updateFrontmatterField(item, "indication", v);
      });

      const schedGrp = panel.createDiv({ cls: "hd-field-group" });
      schedGrp.createEl("label", {
        text: "Daily Dose Schedule (e.g. 25 mg Morning, 75 mg Evening)",
        cls: "hd-label"
      });
      const currentSched = Array.isArray(d.schedule) ? d.schedule.map((s) => ({ ...s })) : [];
      renderScheduleEditor(schedGrp, currentSched, d.dose || "", async (updatedList) => {
        const clean = updatedList.filter((s) => (s.label || "").trim() || (s.dose || "").trim());
        await this.updateFrontmatterField(item, "schedule", clean);
        const mainWrapEl = this.containerEl.querySelector(".hd-main");
        if (mainWrapEl) await this.refreshSelection(mainWrapEl, item.path);
      });
    } else if (d.type === "lab") {
      const row1 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(row1, "Biomarker", d.biomarker || "", async (v) => {
        await this.updateFrontmatterField(item, "biomarker", v);
      });
      this.addInlineInput(row1, "Date", d.date || "", async (v) => {
        await this.updateFrontmatterField(item, "date", v);
      }, "date");
      const row2 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(row2, "Value", d.value ?? "", async (v) => {
        await this.updateFrontmatterField(item, "value", v === "" ? "" : Number(v));
      }, "number");
      this.addInlineInput(row2, "Unit", d.unit || "", async (v) => {
        await this.updateFrontmatterField(item, "unit", v);
      });
      const row3 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(row3, "Ref Min", d.ref_min ?? "", async (v) => {
        await this.updateFrontmatterField(item, "ref_min", v === "" ? "" : Number(v));
      }, "number");
      this.addInlineInput(row3, "Ref Max", d.ref_max ?? "", async (v) => {
        await this.updateFrontmatterField(item, "ref_max", v === "" ? "" : Number(v));
      }, "number");

      if (d.biomarker) {
        const series = this.items
          .filter((i) => i.data.type === "lab" && i.data.biomarker === d.biomarker && !isNaN(Number(i.data.value)))
          .sort((a, b) => String(a.data.date || "").localeCompare(String(b.data.date || "")));
        if (series.length >= 2) {
          panel.createEl("div", { text: `Trend: ${d.biomarker}`, cls: "hd-detail-subhead" });
          this.renderSparkline(panel, series);
        }
      }
    } else if (d.type === "visit") {
      this.addInlineInput(panel, "Title", d.title || item.name, async (v) => {
        await this.updateFrontmatterField(item, "title", v);
      });
      const row1 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineSelect(row1, "Category", d.category || "visit", [
        ["visit", "Doctor Visit"],
        ["epicrisis", "Discharge / Epikris"],
        ["referral", "Referral"],
        ["exam", "Imaging / Scope"]
      ], async (v) => {
        await this.updateFrontmatterField(item, "category", v);
      });
      this.addInlineSelect(row1, "Status", d.status || "completed", [
        ["completed", "Completed"],
        ["sent", "Sent"],
        ["booked", "Booked"],
        ["cancelled", "Cancelled"]
      ], async (v) => {
        await this.updateFrontmatterField(item, "status", v);
      });
      const row2 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(row2, "Date", d.date || "", async (v) => {
        await this.updateFrontmatterField(item, "date", v);
      }, "date");
      this.addInlineInput(row2, "Clinic", d.clinic || "", async (v) => {
        await this.updateFrontmatterField(item, "clinic", v);
      });
      this.addInlineInput(panel, "Doctor", d.doctor || "", async (v) => {
        await this.updateFrontmatterField(item, "doctor", v);
      });
      this.addInlineInput(panel, "Summary", d.summary || "", async (v) => {
        await this.updateFrontmatterField(item, "summary", v);
      });
    } else if (d.type === "flare") {
      const row1 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineInput(row1, "Date", d.date || "", async (v) => {
        await this.updateFrontmatterField(item, "date", v);
      }, "date");
      this.addInlineInput(row1, "Stools / Day", d.stools_per_day ?? "", async (v) => {
        await this.updateFrontmatterField(item, "stools_per_day", v === "" ? "" : Number(v));
      }, "number");
      const row2 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineSelect(row2, "Bristol Scale (1-7)", String(d.bristol_scale ?? "4"), [
        ["1", "1 - Separate hard lumps"],
        ["2", "2 - Lumpy sausage"],
        ["3", "3 - Cracked sausage"],
        ["4", "4 - Smooth normal"],
        ["5", "5 - Soft blobs"],
        ["6", "6 - Mushy / liquid"],
        ["7", "7 - Watery diarrhea"]
      ], async (v) => {
        await this.updateFrontmatterField(item, "bristol_scale", Number(v));
      });
      this.addInlineSelect(row2, "Abdominal Pain (0-3)", String(d.pain_score ?? "0"), [
        ["0", "0 - None"],
        ["1", "1 - Mild"],
        ["2", "2 - Moderate"],
        ["3", "3 - Severe"]
      ], async (v) => {
        await this.updateFrontmatterField(item, "pain_score", Number(v));
      });
      const row3 = panel.createDiv({ cls: "hd-field-row-2" });
      this.addInlineSelect(row3, "General Wellbeing (0-4)", String(d.wellbeing ?? "0"), [
        ["0", "0 - Very well"],
        ["1", "1 - Slightly below par"],
        ["2", "2 - Poor"],
        ["3", "3 - Very poor"],
        ["4", "4 - Terrible"]
      ], async (v) => {
        await this.updateFrontmatterField(item, "wellbeing", Number(v));
      });
      this.addInlineInput(row3, "Creon / Enzymes", d.creon_units || "", async (v) => {
        await this.updateFrontmatterField(item, "creon_units", v);
      });
      this.addInlineInput(panel, "Triggers / Meal Notes", d.triggers || "", async (v) => {
        await this.updateFrontmatterField(item, "triggers", v);
      });
    }

    panel.createEl("div", { text: "Attachments (PDF / Documents)", cls: "hd-detail-subhead" });
    const attList = panel.createDiv({ cls: "hd-att-list" });
    item.attachments.forEach((linkStr, idx) => {
      const cleanName = linkStr.replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
      const row = attList.createDiv({ cls: "hd-att-row" });
      const linkEl = row.createSpan({ text: cleanName, cls: "hd-att-link" });
      linkEl.addEventListener("click", () => {
        const dest = this.app.metadataCache.getFirstLinkpathDest(cleanName, item.path);
        if (dest instanceof TFile) {
          this.app.workspace.getLeaf("tab").openFile(dest);
        } else {
          new Notice(`Attachment not found: ${cleanName}`);
        }
      });
      const rmBtn = row.createEl("button", { text: "\u2715", cls: "hd-att-del" });
      rmBtn.addEventListener("click", async () => {
        await this.app.fileManager.processFrontMatter(item.file, (fm) => {
          const updated = item.attachments.filter((_, i) => i !== idx);
          fm.attachments = updated;
          if (fm.attachment !== undefined) delete fm.attachment;
        });
        await this.refreshSelection(mainWrap, item.path);
        new Notice("Attachment unlinked");
      });
    });

    const hiddenUpload = panel.createEl("input", {
      cls: "hd-hidden",
      attr: { type: "file", accept: ".pdf,image/*,.doc,.docx,.txt", multiple: "multiple" }
    });
    const attachBtn = panel.createEl("button", { text: "+ Attach PDF / File", cls: "hd-btn-secondary" });
    attachBtn.addEventListener("click", () => hiddenUpload.click());
    hiddenUpload.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;
      const newLinks = [];
      for (const f of files) {
        const saved = await this.plugin.saveAttachmentFile(f, item.data.title || item.name);
        if (saved) newLinks.push(saved);
      }
      if (newLinks.length > 0) {
        await this.app.fileManager.processFrontMatter(item.file, (fm) => {
          const existing = extractAttachments(fm);
          fm.attachments = [...existing, ...newLinks];
        });
        await this.refreshSelection(mainWrap, item.path);
        new Notice(`Attached ${newLinks.length} file(s)`);
      }
    });

    panel.createEl("div", { text: "Clinical Log", cls: "hd-detail-subhead" });
    const logInputRow = panel.createDiv({ cls: "hd-field-row-2" });
    const logInput = logInputRow.createEl("input", {
      cls: "hd-input",
      attr: { type: "text", placeholder: "Log follow-up note..." }
    });
    const logAddBtn = logInputRow.createEl("button", { text: "+ Log Entry", cls: "hd-btn-secondary" });
    logAddBtn.addEventListener("click", async () => {
      const txt = logInput.value.trim();
      if (!txt) return;
      const line = `- **${todayISO()}**: ${txt}`;
      await this.appendClinicalLog(item.file, line);
      if (this.plugin.settings.mirrorToDailyNote) {
        await this.plugin.mirrorToDailyNote(`[[${item.name}]] \u2014 ${txt}`);
      }
      logInput.value = "";
      await this.refreshSelection(mainWrap, item.path);
      new Notice("Logged to clinical note");
    });

    const logs = await this.readClinicalLogs(item.file);
    if (logs.length > 0) {
      const logList = panel.createDiv({ cls: "hd-log-list" });
      for (const l of logs) {
        logList.createDiv({ cls: "hd-log-item", text: l });
      }
    }

    if (item.body) {
      panel.createEl("div", { text: "Note Content", cls: "hd-detail-subhead" });
      panel.createDiv({ text: item.body, cls: "hd-detail-body" });
    }

    const btnRow = panel.createDiv({ cls: "hd-detail-actions" });
    const openNoteBtn = btnRow.createEl("button", { text: "Open Markdown Note", cls: "hd-btn-secondary" });
    openNoteBtn.addEventListener("click", () => {
      this.app.workspace.getLeaf(false).openFile(item.file);
    });
  }

  addInlineInput(parent, label, value, onSave, inputType = "text") {
    const fg = parent.createDiv({ cls: "hd-field-group" });
    fg.createEl("label", { text: label, cls: "hd-label" });
    const inp = fg.createEl("input", { cls: "hd-input", attr: { type: inputType, step: "any" } });
    inp.value = value !== undefined && value !== null ? String(value) : "";
    inp.addEventListener("change", async (e) => {
      await onSave(e.target.value);
    });
  }

  addInlineSelect(parent, label, currentVal, options, onSave) {
    const fg = parent.createDiv({ cls: "hd-field-group" });
    fg.createEl("label", { text: label, cls: "hd-label" });
    const sel = fg.createEl("select", { cls: "hd-select" });
    for (const [val, text] of options) {
      const opt = sel.createEl("option", { value: val, text });
      if (String(currentVal) === val) opt.selected = true;
    }
    sel.addEventListener("change", async (e) => {
      await onSave(e.target.value);
    });
  }

  async updateFrontmatterField(item, key, value) {
    await this.app.fileManager.processFrontMatter(item.file, (fm) => {
      if (value === "" || value === null || value === undefined) delete fm[key];
      else fm[key] = value;
    });
    const mainWrap = this.containerEl.querySelector(".hd-main");
    if (mainWrap) await this.refreshSelection(mainWrap, item.path);
  }

  async refreshSelection(mainWrap, path) {
    await this.loadData();
    this.selectedPath = path;
    this.renderBody(mainWrap);
  }

  async readClinicalLogs(file) {
    const text = await this.app.vault.read(file);
    const lines = text.split(/\r?\n/);
    const idx = lines.findIndex((l) => /^##\s+Clinical Log/i.test(l.trim()));
    if (idx === -1) return [];
    const logs = [];
    for (let i = idx + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith("## ")) break;
      if (line.startsWith("- ")) logs.push(line.slice(2));
    }
    return logs;
  }

  async renderDailyMedChecklist(parent, activeMeds) {
    const today = todayISO();
    const rows = [];

    for (const med of activeMeds) {
      const sched = Array.isArray(med.data.schedule) ? med.data.schedule : [];
      if (sched.length === 0) continue;
      let content = "";
      try {
        content = await this.app.vault.read(med.file);
      } catch (e) {}

      sched.forEach((slot, idx) => {
        const rx = buildDoseCheckRegex(today, slot);
        const match = content.match(rx);
        rows.push({
          med,
          slot,
          idx,
          checked: Boolean(match),
          checkedTime: match && match[2] ? match[2] : ""
        });
      });
    }

    if (rows.length === 0) return;

    rows.sort((a, b) => String(a.slot.time || "99:99").localeCompare(String(b.slot.time || "99:99")));
    const doneCount = rows.filter((r) => r.checked).length;

    const headRow = parent.createDiv({ cls: "hd-checklist-head" });
    headRow.createEl("h3", { text: "Today's Med Checklist", cls: "hd-section-title" });
    const counterBadge = headRow.createSpan({
      text: `${doneCount} / ${rows.length} taken`,
      cls: `hd-badge ${doneCount === rows.length ? "hd-badge-ok" : "hd-badge-neutral"}`
    });

    const listEl = parent.createDiv({ cls: "hd-checklist" });
    for (const row of rows) {
      const itemEl = listEl.createDiv({ cls: `hd-check-item ${row.checked ? "is-checked" : ""}` });
      const cb = itemEl.createEl("input", { type: "checkbox", cls: "hd-check-box" });
      cb.checked = row.checked;
      cb.style.pointerEvents = "none";

      const info = itemEl.createDiv({ cls: "hd-check-info" });
      const titleTxt = `${row.med.data.title || row.med.name}${row.slot.dose ? ` \u00b7 ${row.slot.dose}` : ""}`;
      info.createDiv({ text: titleTxt, cls: "hd-check-title" });

      const subParts = [
        row.slot.label || "Dose",
        row.slot.time ? `(${row.slot.time})` : "",
        row.checked ? `\u00b7 Taken ${row.checkedTime || "today"}` : ""
      ].filter(Boolean);
      const subEl = info.createDiv({ text: subParts.join(" "), cls: "hd-check-sub" });

      let busy = false;
      itemEl.addEventListener("pointerdown", async (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (busy) return;
        busy = true;

        const nextChecked = !row.checked;
        row.checked = nextChecked;
        cb.checked = nextChecked;
        itemEl.toggleClass("is-checked", nextChecked);
        const nowStr = nowHHMM();
        const optimisticSub = [
          row.slot.label || "Dose",
          row.slot.time ? `(${row.slot.time})` : "",
          nextChecked ? `\u00b7 Taken ${nowStr}` : ""
        ].filter(Boolean);
        subEl.setText(optimisticSub.join(" "));

        const curDone = rows.filter((r) => r.checked).length;
        counterBadge.setText(`${curDone} / ${rows.length} taken`);
        counterBadge.className = `hd-badge ${curDone === rows.length ? "hd-badge-ok" : "hd-badge-neutral"}`;

        try {
          await this.toggleScheduledDoseCheck(row.med, row.idx, nextChecked);
        } finally {
          busy = false;
        }
      });
    }
  }

  async toggleScheduledDoseCheck(item, targetSlotIdx, markChecked) {
    const today = todayISO();
    const nowStr = nowHHMM();
    const sched = Array.isArray(item.data.schedule) ? item.data.schedule : [];

    await this.app.vault.process(item.file, (content) => {
      const checkedTimes = new Map();
      sched.forEach((slot, idx) => {
        const rx = buildDoseCheckRegex(today, slot);
        const m = content.match(rx);
        if (m) checkedTimes.set(idx, m[2] || nowStr);
      });

      if (markChecked) {
        checkedTimes.set(targetSlotIdx, nowStr);
      } else {
        checkedTimes.delete(targetSlotIdx);
      }

      const lines = sched.map((slot, idx) => {
        const lbl = (slot.label || "Dose").trim();
        const dosePart = slot.dose ? ` (${String(slot.dose).trim()})` : "";
        if (checkedTimes.has(idx)) {
          return `- [x] ${today} ${checkedTimes.get(idx)} | ${lbl}${dosePart}`;
        }
        return `- [ ] ${today} | ${lbl}${dosePart}`;
      });

      const sectionBlock = `## Daily Schedule\n${lines.join("\n")}`;

      let cleaned = content.replace(/\n*##\s+Daily Schedule[\s\S]*?(?=\n##\s+|$)/g, "");
      cleaned = cleaned.replace(/##\s+Dose Log[^\n]*\n?/g, (hdr) => `${hdr.trim()}\n`);
      cleaned = cleaned
        .split("\n")
        .filter((l) => !/^-\s*\[[xX ]\]\s*\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?\s*\|/.test(l.trim()))
        .join("\n")
        .trimEnd();

      return `${cleaned}\n\n${sectionBlock}\n`;
    });

    const slotObj = sched[targetSlotIdx];
    if (markChecked && slotObj) {
      new Notice(`Checked off: ${item.data.title || item.name} (${(slotObj.label || "Dose").trim()})`);
    }
  }

  async logMedicationDose(item, doseDateISO = null) {
    const takenDate = String(doseDateISO || "").trim() || todayISO();
    const d = item.data || {};
    const stepDays = inferFrequencyDays(d.frequency);
    let nextDate = "";

    await this.app.fileManager.processFrontMatter(item.file, (fm) => {
      fm.last_dose_date = takenDate;
      if (stepDays !== null) {
        nextDate = addDaysISO(takenDate, stepDays);
        fm.next_dose_date = nextDate;
      }
    });

    const dosePart = d.dose ? ` (${d.dose})` : "";
    const nextPart = nextDate ? ` → Next: ${nextDate}` : "";
    await this.appendClinicalLog(item.file, `- **${takenDate}**: Dose taken${dosePart}${nextPart}`);

    if (this.plugin.settings.mirrorToDailyNote) {
      await this.plugin.mirrorToDailyNote(`[[${item.name}]] — Dose taken${dosePart}`);
    }

    new Notice(
      nextDate
        ? `Logged ${d.title || item.name} (${takenDate}) — Next: ${nextDate}`
        : `Logged ${d.title || item.name} (${takenDate})`
    );
  }

  async appendClinicalLog(file, entryLine) {
    const text = await this.app.vault.read(file);
    const lines = text.split(/\r?\n/);
    const idx = lines.findIndex((l) => /^##\s+Clinical Log/i.test(l.trim()));
    if (idx === -1) {
      const sep = text.endsWith("\n") ? "" : "\n";
      await this.app.vault.modify(file, `${text}${sep}\n## Clinical Log\n${entryLine}\n`);
    } else {
      lines.splice(idx + 1, 0, entryLine);
      await this.app.vault.modify(file, lines.join("\n"));
    }
  }

  renderSparkline(parent, series) {
    const vals = series.map((s) => Number(s.data.value));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const w = 260;
    const h = 70;
    const pad = 10;

    const pts = vals.map((v, idx) => {
      const x = pad + (idx / (vals.length - 1)) * (w - pad * 2);
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");

    const wrap = parent.createDiv({ cls: "hd-spark-wrap" });
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.classList.add("hd-spark-svg");

    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", "currentColor");
    poly.setAttribute("stroke-width", "2");
    poly.setAttribute("points", pts);
    svg.appendChild(poly);

    wrap.appendChild(svg);
    wrap.createDiv({
      text: `${series[0].data.date}: ${vals[0]} \u2192 ${series[series.length - 1].data.date}: ${vals[vals.length - 1]} ${series[0].data.unit || ""}`,
      cls: "hd-spark-caption"
    });
  }

  toggleSelect(item) {
    if (this.selectedPath === item.path) this.selectedPath = null;
    else this.selectedPath = item.path;
    this.renderBody(this.containerEl.querySelector(".hd-main"));
  }

  getSubtitle(item) {
    const d = item.data;
    if (d.type === "medication") return `${d.dose || ""} \u00b7 ${d.frequency || ""} (${d.status || "active"})`;
    if (d.type === "lab") return `${d.biomarker || ""}: ${d.value ?? "-"} ${d.unit || ""}`;
    if (d.type === "visit") return `${d.category || "visit"} \u00b7 ${d.clinic || ""}`;
    if (d.type === "flare") {
      const hbi = computeHBI(d);
      const parts = [];
      if (hbi !== null) parts.push(`HBI ${hbi}`);
      if (d.stools_per_day !== undefined && d.stools_per_day !== "") parts.push(`${d.stools_per_day} stools`);
      if (d.bristol_scale) parts.push(`Bristol ${d.bristol_scale}`);
      if (d.creon_units) parts.push(`Creon ${d.creon_units}`);
      return parts.join(" \u00b7 ") || "Symptom log";
    }
    return "";
  }

  createStatCard(parent, label, value, sub) {
    const box = parent.createDiv({ cls: "hd-stat-card" });
    box.createDiv({ text: label, cls: "hd-stat-label" });
    box.createDiv({ text: value, cls: "hd-stat-val" });
    box.createDiv({ text: sub, cls: "hd-stat-sub" });
  }
}

class DoctorSummaryModal extends Modal {
  constructor(app, plugin, items) {
    super(app);
    this.plugin = plugin;
    this.items = items;
    const defaultDays = Number(this.plugin.settings.summaryDefaultDays ?? 90);
    this.rangePreset = defaultDays > 0 ? String(defaultDays) : "all";
    this.fromDate = defaultDays > 0 ? daysAgoISO(defaultDays) : "";
    this.toDate = todayISO();
    this.conditionScope = "all";
    this.includeActiveMeds = true;
    this.includeStoppedMeds = true;
    this.includeLabs = true;
    this.includeReferrals = true;
    this.includeVisits = true;
    this.includeFlares = true;
    this.includeQuestions = true;
  }

  onOpen() {
    this.renderForm();
  }

  renderForm() {
    const { contentEl } = this;
    contentEl.empty();

    contentEl.createEl("h2", { text: "Export Doctor Summary" });

    const pills = contentEl.createDiv({ cls: "hd-pills" });
    const presets = [
      ["30", "Last 30 days"],
      ["90", "Last 3 months"],
      ["180", "Last 6 months"],
      ["365", "Last 12 months"],
      ["all", "All time"]
    ];
    for (const [val, label] of presets) {
      const btn = pills.createEl("button", {
        text: label,
        cls: `hd-pill ${this.rangePreset === val ? "is-active" : ""}`
      });
      btn.addEventListener("click", () => {
        this.rangePreset = val;
        this.fromDate = val === "all" ? "" : daysAgoISO(Number(val));
        this.toDate = todayISO();
        this.renderForm();
      });
    }

    new Setting(contentEl)
      .setName("From date")
      .setDesc("Leave blank for no start limit")
      .addText((t) => {
        t.inputEl.type = "date";
        t.setValue(this.fromDate);
        t.onChange((v) => {
          this.fromDate = v;
          this.rangePreset = "custom";
        });
      });

    new Setting(contentEl)
      .setName("To date")
      .addText((t) => {
        t.inputEl.type = "date";
        t.setValue(this.toDate);
        t.onChange((v) => {
          this.toDate = v;
          this.rangePreset = "custom";
        });
      });

    new Setting(contentEl)
      .setName("Condition filter")
      .addDropdown((d) => {
        d.addOption("all", "All tracks");
        for (const t of getConfiguredTracks(this.plugin.settings)) d.addOption(t.id, t.label);
        d.setValue(this.conditionScope)
          .onChange((v) => (this.conditionScope = v));
      });

    new Setting(contentEl)
      .setName("Include active medications")
      .addToggle((tg) => tg.setValue(this.includeActiveMeds).onChange((v) => (this.includeActiveMeds = v)));

    new Setting(contentEl)
      .setName("Include stopped medications (in date range)")
      .addToggle((tg) => tg.setValue(this.includeStoppedMeds).onChange((v) => (this.includeStoppedMeds = v)));

    new Setting(contentEl)
      .setName("Include lab results (in date range)")
      .addToggle((tg) => tg.setValue(this.includeLabs).onChange((v) => (this.includeLabs = v)));

    new Setting(contentEl)
      .setName("Include open referrals")
      .addToggle((tg) => tg.setValue(this.includeReferrals).onChange((v) => (this.includeReferrals = v)));

    new Setting(contentEl)
      .setName("Include visits & discharge summaries (in date range)")
      .addToggle((tg) => tg.setValue(this.includeVisits).onChange((v) => (this.includeVisits = v)));

    new Setting(contentEl)
      .setName("Include flare & symptom logs (in date range)")
      .addToggle((tg) => tg.setValue(this.includeFlares).onChange((v) => (this.includeFlares = v)));

    new Setting(contentEl)
      .setName("Add 'Questions for the Doctor' section")
      .addToggle((tg) => tg.setValue(this.includeQuestions).onChange((v) => (this.includeQuestions = v)));

    const footer = contentEl.createDiv({ cls: "hd-modal-footer" });
    const cancelBtn = footer.createEl("button", { text: "Cancel", cls: "hd-btn-secondary" });
    cancelBtn.addEventListener("click", () => this.close());

    const genBtn = footer.createEl("button", { text: "Generate Summary Note", cls: "hd-btn-primary" });
    genBtn.addEventListener("click", async () => {
      await this.plugin.generateDoctorSummary(this.items, {
        fromDate: this.fromDate,
        toDate: this.toDate,
        conditionScope: this.conditionScope,
        includeActiveMeds: this.includeActiveMeds,
        includeStoppedMeds: this.includeStoppedMeds,
        includeLabs: this.includeLabs,
        includeReferrals: this.includeReferrals,
        includeVisits: this.includeVisits,
        includeFlares: this.includeFlares,
        includeQuestions: this.includeQuestions
      });
      this.close();
    });
  }
}

class AddHealthEntryModal extends Modal {
  constructor(app, plugin, initialType, onCreated) {
    super(app);
    this.plugin = plugin;
    this.onCreated = onCreated;
    this.entryType = initialType || "lab";
    this.selectedFiles = [];
    this.previewEl = null;
    this.state = {
      date: todayISO(),
      condition: [this.plugin.settings.defaultCondition || "general"],
      notes: ""
    };
  }

  onOpen() {
    this.renderForm();
  }

  renderForm() {
    const { contentEl } = this;
    contentEl.empty();

    contentEl.createEl("h2", { text: "Add Health Entry" });

    const switchRow = contentEl.createDiv({ cls: "hd-pills" });
    const types = [
      ["lab", "Lab Result"],
      ["medication", "Medication"],
      ["visit", "Visit / Epikris / Referral"],
      ["flare", "Flare / Symptom Log"]
    ];
    for (const [id, label] of types) {
      const b = switchRow.createEl("button", {
        text: label,
        cls: `hd-pill ${this.entryType === id ? "is-active" : ""}`
      });
      b.addEventListener("click", () => {
        this.entryType = id;
        this.selectedFiles = [];
        this.state = {
          date: todayISO(),
          condition: [id === "flare" ? "crohns" : (this.plugin.settings.defaultCondition || "general")],
          notes: ""
        };
        this.renderForm();
      });
    }

    const s = this.state;

    if (this.entryType === "lab") {
      new Setting(contentEl)
        .setName("Quick Biomarker Preset")
        .setDesc("Auto-fills unit and standard clinical reference range")
        .addDropdown((d) => {
          for (const p of BIOMARKER_PRESETS) d.addOption(p.id, p.label);
          d.setValue(s.biomarker || "");
          d.onChange((val) => {
            const preset = BIOMARKER_PRESETS.find((x) => x.id === val);
            if (preset && preset.id) {
              s.biomarker = preset.id;
              s.unit = preset.unit;
              s.ref_min = preset.min;
              s.ref_max = preset.max;
              if (preset.cond) s.condition = [preset.cond];
              this.renderForm();
            }
          });
        });

      new Setting(contentEl).setName("Biomarker").addText((t) => t.setValue(s.biomarker || "").setPlaceholder("e.g. F-Calprotectin, CRP, P-Amylase").onChange((v) => { s.biomarker = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Date").addText((t) => { t.inputEl.type = "date"; t.setValue(s.date).onChange((v) => { s.date = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Value").addText((t) => { t.inputEl.type = "number"; t.inputEl.step = "any"; t.setValue(s.value !== undefined ? String(s.value) : ""); t.onChange((v) => { s.value = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Unit").addText((t) => t.setValue(s.unit || "").setPlaceholder("e.g. mg/kg, mg/L, ukat/L").onChange((v) => { s.unit = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Reference Min").addText((t) => { t.inputEl.type = "number"; t.inputEl.step = "any"; t.setValue(s.ref_min !== undefined ? String(s.ref_min) : ""); t.onChange((v) => { s.ref_min = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Reference Max").addText((t) => { t.inputEl.type = "number"; t.inputEl.step = "any"; t.setValue(s.ref_max !== undefined ? String(s.ref_max) : ""); t.onChange((v) => { s.ref_max = v; this.updatePreview(); }); });
    } else if (this.entryType === "medication") {
      s.status = s.status || "active";
      new Setting(contentEl).setName("Medication Name").addText((t) => t.setPlaceholder("e.g. Adalimumab, Creon 25000, Prednisolon").onChange((v) => { s.title = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Dose").addText((t) => t.setPlaceholder("e.g. 40 mg or 2 capsules/meal").onChange((v) => { s.dose = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Frequency").addText((t) => t.setPlaceholder("e.g. Every 2 weeks, With meals").onChange((v) => { s.frequency = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Start Date").addText((t) => { t.inputEl.type = "date"; t.setValue(s.date).onChange((v) => { s.start_date = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Next Dose / Infusion Date").addText((t) => { t.inputEl.type = "date"; t.onChange((v) => { s.next_dose_date = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Indication").addText((t) => t.setPlaceholder("Reason for prescription").onChange((v) => { s.indication = v; this.updatePreview(); }));
      s.schedule = Array.isArray(s.schedule) ? s.schedule : [];
      const schedSetting = new Setting(contentEl)
        .setName("Daily Dose Schedule (optional)")
        .setDesc("Split doses like 25 mg Morning, 75 mg Evening for Today's Checklist");
      renderScheduleEditor(schedSetting.controlEl, s.schedule, s.dose || "", () => {
        this.updatePreview();
      });
    } else if (this.entryType === "visit") {
      s.category = s.category || "visit";
      s.status = s.status || "completed";
      new Setting(contentEl).setName("Title").addText((t) => t.setPlaceholder("e.g. Gastroenterology follow-up").onChange((v) => { s.title = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Category").addDropdown((d) =>
        d.addOption("visit", "Doctor Visit")
          .addOption("epicrisis", "Discharge Summary (Epikris)")
          .addOption("referral", "Referral (Remiss)")
          .addOption("exam", "Imaging / Endoscopy")
          .setValue("visit")
          .onChange((v) => { s.category = v; this.updatePreview(); })
      );
      new Setting(contentEl).setName("Date").addText((t) => { t.inputEl.type = "date"; t.setValue(s.date).onChange((v) => { s.date = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Clinic / Hospital").addText((t) => t.setPlaceholder("e.g. Gastroenterology Clinic").onChange((v) => { s.clinic = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Doctor").addText((t) => t.setPlaceholder("Optional").onChange((v) => { s.doctor = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Status").addDropdown((d) =>
        d.addOption("completed", "Completed")
          .addOption("sent", "Sent (Referral)")
          .addOption("booked", "Booked")
          .setValue("completed")
          .onChange((v) => { s.status = v; this.updatePreview(); })
      );
      new Setting(contentEl).setName("Short Summary").addText((t) => t.setPlaceholder("Key takeaway").onChange((v) => { s.summary = v; this.updatePreview(); }));
    } else if (this.entryType === "flare") {
      s.wellbeing = 0;
      s.pain_score = 0;
      s.bristol_scale = 4;
      s.stools_per_day = 2;
      new Setting(contentEl).setName("Date").addText((t) => { t.inputEl.type = "date"; t.setValue(s.date).onChange((v) => { s.date = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Label / Title").addText((t) => t.setPlaceholder("e.g. Morning check or Post-meal pain").onChange((v) => { s.title = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Stools per 24h").addText((t) => { t.inputEl.type = "number"; t.setValue("2").onChange((v) => { s.stools_per_day = v; this.updatePreview(); }); });
      new Setting(contentEl).setName("Bristol Stool Scale (1-7)").addDropdown((d) =>
        d.addOption("1", "1 - Separate hard lumps")
          .addOption("2", "2 - Lumpy sausage")
          .addOption("3", "3 - Cracked sausage")
          .addOption("4", "4 - Smooth normal")
          .addOption("5", "5 - Soft blobs")
          .addOption("6", "6 - Mushy / liquid")
          .addOption("7", "7 - Watery diarrhea")
          .setValue("4")
          .onChange((v) => { s.bristol_scale = Number(v); this.updatePreview(); })
      );
      new Setting(contentEl).setName("Abdominal Pain (HBI 0-3)").addDropdown((d) =>
        d.addOption("0", "0 - None")
          .addOption("1", "1 - Mild")
          .addOption("2", "2 - Moderate")
          .addOption("3", "3 - Severe")
          .setValue("0")
          .onChange((v) => { s.pain_score = Number(v); this.updatePreview(); })
      );
      new Setting(contentEl).setName("General Wellbeing (HBI 0-4)").addDropdown((d) =>
        d.addOption("0", "0 - Very well")
          .addOption("1", "1 - Slightly below par")
          .addOption("2", "2 - Poor")
          .addOption("3", "3 - Very poor")
          .addOption("4", "4 - Terrible")
          .setValue("0")
          .onChange((v) => { s.wellbeing = Number(v); this.updatePreview(); })
      );
      new Setting(contentEl).setName("Nocturnal waking / Blood").addToggle((tg) => tg.setValue(false).onChange((v) => { s.nocturnal_stools = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Creon / Enzyme Units").addText((t) => t.setPlaceholder("e.g. 2x 25000 IE with lunch").onChange((v) => { s.creon_units = v; this.updatePreview(); }));
      new Setting(contentEl).setName("Suspected Triggers / Meal").addText((t) => t.setPlaceholder("e.g. High fat meal, stress, fiber").onChange((v) => { s.triggers = v; this.updatePreview(); }));
    }

    const attSetting = new Setting(contentEl)
      .setName("Attachments (PDF / Image)")
      .setDesc(`Saved locally to ${this.plugin.settings.attachmentsFolder || "Health/Attachments"}`);
    const fileInput = attSetting.controlEl.createEl("input", {
      attr: { type: "file", accept: ".pdf,image/*,.doc,.docx,.txt", multiple: "multiple" }
    });
    fileInput.addEventListener("change", (e) => {
      this.selectedFiles = Array.from(e.target.files || []);
      this.updatePreview();
    });

    const condSetting = new Setting(contentEl)
      .setName("Condition Tracks")
      .setDesc("Click to assign one or multiple tracks");
    renderTrackMultiPicker(condSetting.controlEl, this.plugin.settings, s.condition, (selectedList) => {
      s.condition = selectedList;
      this.updatePreview();
    });

    new Setting(contentEl).setName("Notes").addTextArea((t) => t.setPlaceholder("Additional details...").onChange((v) => { s.notes = v; this.updatePreview(); }));

    const previewDetails = contentEl.createEl("details");
    previewDetails.createEl("summary", { text: "Preview YAML & Markdown" });
    this.previewEl = previewDetails.createDiv({ cls: "hd-preview-box" });
    this.updatePreview();

    const footer = contentEl.createDiv({ cls: "hd-modal-footer" });
    const saveBtn = footer.createEl("button", { text: "Create Note", cls: "hd-btn-primary" });
    saveBtn.addEventListener("click", async () => {
      const createdPath = await this.createNote();
      this.close();
      if (this.onCreated) await this.onCreated(createdPath);
    });
  }

  buildFrontmatterObj(attachmentLinks) {
    const s = this.state;
    const condList = normalizeConditionList(s.condition, this.plugin.settings);
    if (this.entryType === "lab") {
      return {
        type: "lab",
        biomarker: s.biomarker || "Lab",
        date: s.date,
        value: s.value !== undefined && s.value !== "" ? Number(s.value) : "",
        unit: s.unit || "",
        ref_min: s.ref_min !== undefined && s.ref_min !== "" ? Number(s.ref_min) : "",
        ref_max: s.ref_max !== undefined && s.ref_max !== "" ? Number(s.ref_max) : "",
        condition: condList,
        attachments: attachmentLinks
      };
    }
    if (this.entryType === "medication") {
      return {
        type: "medication",
        title: s.title || "Medication",
        dose: s.dose || "",
        frequency: s.frequency || "",
        status: s.status || "active",
        start_date: s.start_date || s.date,
        next_dose_date: s.next_dose_date || "",
        indication: s.indication || "",
        schedule: Array.isArray(s.schedule) ? s.schedule.filter((x) => (x.label || "").trim() || (x.dose || "").trim()) : [],
        condition: condList,
        attachments: attachmentLinks
      };
    }
    if (this.entryType === "flare") {
      const fm = {
        type: "flare",
        title: s.title || "Symptom & Flare Check",
        date: s.date,
        condition: condList,
        stools_per_day: s.stools_per_day !== undefined && s.stools_per_day !== "" ? Number(s.stools_per_day) : "",
        bristol_scale: s.bristol_scale !== undefined ? Number(s.bristol_scale) : "",
        pain_score: s.pain_score !== undefined ? Number(s.pain_score) : "",
        wellbeing: s.wellbeing !== undefined ? Number(s.wellbeing) : "",
        nocturnal_stools: Boolean(s.nocturnal_stools),
        creon_units: s.creon_units || "",
        triggers: s.triggers || "",
        attachments: attachmentLinks
      };
      const hbi = computeHBI(fm);
      if (hbi !== null) fm.hbi_score = hbi;
      return fm;
    }
    return {
      type: "visit",
      category: s.category || "visit",
      title: s.title || "Clinical Note",
      date: s.date,
      clinic: s.clinic || "",
      doctor: s.doctor || "",
      status: s.status || "completed",
      summary: s.summary || "",
      condition: condList,
      attachments: attachmentLinks
    };
  }

  updatePreview() {
    if (!this.previewEl) return;
    const fakeLinks = this.selectedFiles.map((f) => `[[${f.name}]]`);
    const fm = this.buildFrontmatterObj(fakeLinks);
    this.previewEl.setText(buildNoteMarkdown(fm, this.state.notes));
  }

  async createNote() {
    const base = normalizePath(this.plugin.settings.baseFolder || "Health");
    const s = this.state;
    let subFolder = "Visits";
    let baseTitle = "Clinical Note";
    let fileName = "";

    if (this.entryType === "lab") {
      subFolder = "Labs";
      baseTitle = s.biomarker || "Lab";
      fileName = `${s.date} - ${sanitizeFilename(baseTitle)}.md`;
    } else if (this.entryType === "medication") {
      subFolder = "Medications";
      baseTitle = s.title || "Medication";
      fileName = `${sanitizeFilename(baseTitle)}.md`;
    } else if (this.entryType === "flare") {
      subFolder = "Flares";
      baseTitle = s.title || "Symptom Check";
      fileName = `${s.date} - ${sanitizeFilename(baseTitle)}.md`;
    } else {
      subFolder = "Visits";
      baseTitle = s.title || "Clinical Note";
      fileName = `${s.date} - ${sanitizeFilename(baseTitle)}.md`;
    }

    const attachmentLinks = [];
    for (const f of this.selectedFiles) {
      const saved = await this.plugin.saveAttachmentFile(f, baseTitle);
      if (saved) attachmentLinks.push(saved);
    }

    const folderPath = normalizePath(`${base}/${subFolder}`);
    await this.plugin.ensureFolder(folderPath);

    let fullPath = normalizePath(`${folderPath}/${fileName}`);
    let counter = 2;
    while (this.app.vault.getAbstractFileByPath(fullPath)) {
      const stem = fileName.replace(/\.md$/, "");
      fullPath = normalizePath(`${folderPath}/${stem} ${counter}.md`);
      counter++;
    }

    const fm = this.buildFrontmatterObj(attachmentLinks);
    const content = buildNoteMarkdown(fm, s.notes);
    await this.app.vault.create(fullPath, content);

    if (this.plugin.settings.mirrorToDailyNote) {
      const noteName = fullPath.split("/").pop().replace(/\.md$/, "");
      await this.plugin.mirrorToDailyNote(`[[${noteName}]] (${this.entryType})`);
    }

    new Notice(`Created ${fileName}`);
    return fullPath;
  }
}

class HealthDeckSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName("Storage & folders").setHeading();

    new Setting(containerEl)
      .setName("Health journal folder")
      .setDesc("Root folder where Medications, Labs, Visits, and Flares subfolders are stored")
      .addText((t) => {
        t.setPlaceholder("Health");
        t.setValue(this.plugin.settings.baseFolder);
        t.onChange(async (v) => {
          this.plugin.settings.baseFolder = v.trim() || "Health";
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Attachments folder")
      .setDesc("Folder for uploaded PDFs, discharge summaries, and lab documents")
      .addText((t) => {
        t.setPlaceholder("Health/Attachments");
        t.setValue(this.plugin.settings.attachmentsFolder);
        t.onChange(async (v) => {
          this.plugin.settings.attachmentsFolder = v.trim() || "Health/Attachments";
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Condition tracks (comma-separated)")
      .setDesc("Customize the filter pills shown at the top of HealthDeck (e.g. Crohn's Disease, Pancreatitis, Migraine, General)")
      .addText((t) => {
        t.setPlaceholder("Crohn's Disease, Pancreatitis, General");
        t.setValue(getConfiguredTracks(this.plugin.settings).map((x) => x.label).join(", "));
        t.onChange(async (v) => {
          const parsed = v.split(",").map((s) => s.trim()).filter(Boolean);
          this.plugin.settings.conditionTracks = parsed.length ? parsed : ["Crohn's Disease", "Pancreatitis", "General"];
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Default condition track")
      .setDesc("Default track selected when creating new entries")
      .addDropdown((d) => {
        for (const t of getConfiguredTracks(this.plugin.settings)) d.addOption(t.id, t.label);
        d.setValue(this.plugin.settings.defaultCondition || "general");
        d.onChange(async (v) => {
          this.plugin.settings.defaultCondition = v;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl).setName("Doctor summary export").setHeading();

    new Setting(containerEl)
      .setName("Default summary lookback period")
      .setDesc("Pre-selected date range when opening the Doctor Summary export modal")
      .addDropdown((d) => {
        d.addOption("30", "Last 30 days")
          .addOption("90", "Last 3 months (90 days)")
          .addOption("180", "Last 6 months (180 days)")
          .addOption("365", "Last 12 months")
          .addOption("0", "All time")
          .setValue(String(this.plugin.settings.summaryDefaultDays ?? 90))
          .onChange(async (v) => {
            this.plugin.settings.summaryDefaultDays = Number(v);
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl).setName("Daily note mirroring").setHeading();

    new Setting(containerEl)
      .setName("Mirror new entries & clinical logs to Daily Note")
      .setDesc("Appends a link to today's daily note when creating records or logging follow-ups")
      .addToggle((tg) => {
        tg.setValue(Boolean(this.plugin.settings.mirrorToDailyNote));
        tg.onChange(async (v) => {
          this.plugin.settings.mirrorToDailyNote = v;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Daily notes folder")
      .setDesc("Supports flat folders or nested YYYY/MM subfolders")
      .addText((t) => {
        t.setPlaceholder("Daily Notes");
        t.setValue(this.plugin.settings.dailyNotesFolder);
        t.onChange(async (v) => {
          this.plugin.settings.dailyNotesFolder = v.trim() || "Daily Notes";
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Daily note heading")
      .addText((t) => {
        t.setPlaceholder("## Health Log");
        t.setValue(this.plugin.settings.dailyNoteHeading);
        t.onChange(async (v) => {
          this.plugin.settings.dailyNoteHeading = v.trim() || "## Health Log";
          await this.plugin.saveSettings();
        });
      });
  }
}

module.exports = class HealthDeckPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());

    this.addSettingTab(new HealthDeckSettingTab(this.app, this));
    this.registerView(VIEW_TYPE_HEALTHDECK, (leaf) => new HealthDeckView(leaf, this));

    this.addRibbonIcon("heart-pulse", "Open HealthDeck", () => {
      this.activateView();
    });

    this.addCommand({
      id: "open-health-journal",
      name: "Open HealthDeck",
      callback: () => this.activateView()
    });

    this.addCommand({
      id: "add-health-entry",
      name: "Add health entry",
      callback: () => {
        new AddHealthEntryModal(this.app, this, "lab", () => this.refreshViews()).open();
      }
    });
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.refreshViews();
  }

  async refreshViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_HEALTHDECK)) {
      if (leaf.view instanceof HealthDeckView) {
        await leaf.view.loadData();
        leaf.view.render();
      }
    }
  }

  async activateView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_HEALTHDECK)[0];
    if (!leaf) {
      leaf = workspace.getLeaf(false);
      await leaf.setViewState({ type: VIEW_TYPE_HEALTHDECK, active: true });
    }
    workspace.revealLeaf(leaf);
  }

  async ensureFolder(folderPath) {
    const clean = normalizePath(String(folderPath || "").trim());
    if (!clean || clean === "." || clean === "/") return;
    const parts = clean.split("/");
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(current)) {
        await this.app.vault.createFolder(current);
      }
    }
  }

  async saveAttachmentFile(browserFile, labelPrefix) {
    try {
      const folder = normalizePath(this.settings.attachmentsFolder || "Health/Attachments");
      await this.ensureFolder(folder);
      const buf = await browserFile.arrayBuffer();
      const orig = sanitizeFilename(browserFile.name || "attachment");
      const targetName = `${todayISO()} - ${sanitizeFilename(labelPrefix)} - ${orig}`;
      const targetPath = normalizePath(`${folder}/${targetName}`);
      if (!this.app.vault.getAbstractFileByPath(targetPath)) {
        await this.app.vault.createBinary(targetPath, buf);
      }
      return `[[${targetName}]]`;
    } catch (err) {
      console.error("HealthDeck attachment error:", err);
      new Notice("Could not save attachment.");
      return null;
    }
  }

  findTodayDailyNote() {
    const base = normalizePath(this.settings.dailyNotesFolder || "Daily Notes");
    const iso = todayISO();
    const root = this.app.vault.getAbstractFileByPath(base);
    if (!(root instanceof TFolder)) return null;

    const search = (folder) => {
      for (const child of folder.children) {
        if (child instanceof TFile && child.extension === "md" && child.basename === iso) {
          return child;
        }
        if (child instanceof TFolder) {
          const found = search(child);
          if (found) return found;
        }
      }
      return null;
    };
    return search(root);
  }

  async mirrorToDailyNote(entryText) {
    const file = this.findTodayDailyNote();
    if (!file) return;
    const heading = (this.settings.dailyNoteHeading || "## Health Log").trim();
    const text = await this.app.vault.read(file);
    const lines = text.split(/\r?\n/);
    const idx = lines.findIndex((l) => l.trim().toLowerCase() === heading.toLowerCase());
    const bullet = `- ${entryText}`;
    if (idx === -1) {
      const sep = text.endsWith("\n") ? "" : "\n";
      await this.app.vault.modify(file, `${text}${sep}\n${heading}\n${bullet}\n`);
    } else {
      lines.splice(idx + 1, 0, bullet);
      await this.app.vault.modify(file, lines.join("\n"));
    }
  }

  async generateDoctorSummary(items, opts = {}) {
    const base = normalizePath(this.settings.baseFolder || "Health");
    await this.ensureFolder(base);
    const iso = todayISO();
    const outPath = normalizePath(`${base}/${iso} - Doctor Summary.md`);

    const fromDate = opts.fromDate || "";
    const toDate = opts.toDate || "";
    const scope = opts.conditionScope || "all";

    const inRange = (dateStr) => {
      const d = String(dateStr || "");
      if (!d) return !fromDate;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    };

    const inScope = (item) => {
      if (scope === "all") return true;
      const list = normalizeConditionList(item.data.condition, this.settings);
      return list.includes(scope);
    };

    const scoped = items.filter(inScope);
    const activeMeds = scoped.filter((i) => i.data.type === "medication" && (i.data.status || "active") === "active");
    const stoppedMeds = scoped.filter((i) => i.data.type === "medication" && i.data.status === "stopped" && inRange(i.data.end_date || i.data.start_date));
    const labs = scoped
      .filter((i) => i.data.type === "lab" && inRange(i.data.date))
      .sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    const openRefs = scoped.filter((i) => i.data.type === "visit" && i.data.category === "referral" && i.data.status !== "completed");
    const visits = scoped
      .filter((i) => i.data.type === "visit" && inRange(i.data.date))
      .sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));
    const flares = scoped
      .filter((i) => i.data.type === "flare" && inRange(i.data.date))
      .sort((a, b) => String(b.data.date || "").localeCompare(String(a.data.date || "")));

    const periodLabel = fromDate ? `${fromDate} to ${toDate || iso}` : `All time up to ${toDate || iso}`;
    const lines = [
      `# Medical Summary (${iso})`,
      `**Period:** ${periodLabel} | **Track:** ${scope === "all" ? "All" : formatConditionLabel(scope, this.settings)}`,
      ""
    ];

    if (opts.includeActiveMeds !== false) {
      lines.push(
        "## Active Medications",
        ...(activeMeds.length
          ? activeMeds.map((m) => `- **${m.data.title || m.name}** \u2014 ${formatScheduleSummary(m.data.schedule) || m.data.dose || ""} (${m.data.frequency || ""}) | Since: ${m.data.start_date || "-"} | Indication: ${m.data.indication || "-"}`)
          : ["- None listed"]),
        ""
      );
    }

    if (opts.includeStoppedMeds) {
      lines.push(
        "## Stopped Medications (in period)",
        ...(stoppedMeds.length
          ? stoppedMeds.map((m) => `- **${m.data.title || m.name}** \u2014 ${m.data.dose || ""} | ${m.data.start_date || "?"} to ${m.data.end_date || "?"}${m.data.stop_reason ? ` | Reason: ${m.data.stop_reason}` : ""}`)
          : ["- None in selected period"]),
        ""
      );
    }

    if (opts.includeLabs !== false) {
      lines.push(
        "## Lab Results",
        ...(labs.length
          ? labs.map((l) => `- **${l.data.date || "-"}** | ${l.data.biomarker || l.name}: **${l.data.value ?? "-"} ${l.data.unit || ""}** (Ref: ${l.data.ref_min ?? ""}-${l.data.ref_max ?? ""})`)
          : ["- None in selected period"]),
        ""
      );
    }

    if (opts.includeReferrals !== false) {
      lines.push(
        "## Open Referrals",
        ...(openRefs.length
          ? openRefs.map((r) => `- **${r.data.date || "-"}** | ${r.data.title || r.name} (${r.data.clinic || "-"}) \u2014 Status: *${r.data.status || "sent"}*`)
          : ["- None"]),
        ""
      );
    }

    if (opts.includeVisits !== false) {
      lines.push(
        "## Visits & Discharge Summaries",
        ...(visits.length
          ? visits.map((v) => `- **${v.data.date || "-"}** | ${v.data.title || v.name} (${v.data.clinic || "-"}): ${v.data.summary || ""}`)
          : ["- None in selected period"]),
        ""
      );
    }

    if (opts.includeFlares) {
      lines.push(
        "## Flare & Symptom Log",
        ...(flares.length
          ? flares.map((f) => {
              const hbi = computeHBI(f.data);
              const extras = [
                hbi !== null ? `HBI: ${hbi}` : "",
                f.data.stools_per_day !== undefined && f.data.stools_per_day !== "" ? `Stools/day: ${f.data.stools_per_day}` : "",
                f.data.bristol_scale ? `Bristol: ${f.data.bristol_scale}` : "",
                f.data.creon_units ? `Creon: ${f.data.creon_units}` : "",
                f.data.triggers ? `Triggers: ${f.data.triggers}` : ""
              ].filter(Boolean).join(" | ");
              return `- **${f.data.date || "-"}** | ${f.data.title || "Symptom Check"} \u2014 ${extras}`;
            })
          : ["- None in selected period"]),
        ""
      );
    }

    if (opts.includeQuestions !== false) {
      lines.push(
        "## Questions for the Doctor",
        "- ",
        ""
      );
    }

    const existing = this.app.vault.getAbstractFileByPath(outPath);
    if (existing instanceof TFile) {
      await this.app.vault.modify(existing, lines.join("\n"));
      this.app.workspace.getLeaf("tab").openFile(existing);
    } else {
      const created = await this.app.vault.create(outPath, lines.join("\n"));
      this.app.workspace.getLeaf("tab").openFile(created);
    }
    new Notice(`Generated ${iso} - Doctor Summary.md`);
  }
};
