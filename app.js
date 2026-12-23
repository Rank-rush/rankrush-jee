/* =========================================================
   RankRush ⚡ — JEE 11th & 12th Prep Tracker Logic
   ========================================================= */

(function () {
  const STORAGE_KEY = "rankrush_jee_v1";
  const SUPABASE_URL = "https://ihcsuzzkryfjtftctrrb.supabase.co";
  const SUPABASE_KEY = "sb_publishable_LgUqqGQcw9kzZfU70-tA9A_Z2TqoSaN";
  const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

  let currentUser = null;
  let currentProfile = null;
  let authMode = "signin"; // signin | signup
  let syncTimeout = null;
  const PENDING_PROFILE_KEY = "rankrush_pending_profile";

  // ---------- HELPERS ----------
  const todayISO = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const uid = () => Math.random().toString(36).slice(2, 10);

  const escapeHTML = (str) =>
    String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const formatDuration = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
  };

  const formatShortTime = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  };

  const toast = (msg) => {
    const box = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  };

  // ---------- STATE INIT ----------
  function buildDefaultSyllabus() {
    const out = { "11": {}, "12": {} };
    ["11", "12"].forEach((cls) => {
      ["physics", "chemistry", "maths"].forEach((subj) => {
        out[cls][subj] = (window.JEE_SYLLABUS[cls][subj] || []).map((item, idx) => {
          const name = typeof item === "string" ? item : item.name;
          const weightage = typeof item === "object" && item.weightage != null ? item.weightage : 3.0;
          const priority = typeof item === "object" && item.priority ? item.priority : "medium";
          return {
            id: `${cls}-${subj}-${idx}-${uid()}`,
            name,
            weightage,
            priority,
            notes: false,
            dpp: false,
            module: false,
            mock: false,
            totalLectures: 10,
            watchedLectures: 0,
            custom: false
          };
        });
      });
    });
    return out;
  }

  function backfillWeightages(syllabus) {
    ["11", "12"].forEach((cls) => {
      ["physics", "chemistry", "maths"].forEach((subj) => {
        const refList = window.JEE_SYLLABUS[cls]?.[subj] || [];
        const savedList = syllabus?.[cls]?.[subj] || [];
        savedList.forEach((chap, idx) => {
          if (chap.weightage == null || !chap.priority) {
            const match = refList.find((r) => r.name === chap.name) || refList[idx];
            if (match && typeof match === "object") {
              chap.weightage = match.weightage;
              chap.priority = match.priority;
            } else {
              chap.weightage = chap.weightage ?? 0;
              chap.priority = chap.priority || "medium";
            }
          }
        });
      });
    });
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return {
          theme: "midnight",
          syllabus: buildDefaultSyllabus(),
          tests: [],
          studyLogs: {}
        };
      }
      const parsed = JSON.parse(raw);
      if (!parsed.syllabus) parsed.syllabus = buildDefaultSyllabus();
      else backfillWeightages(parsed.syllabus);
      if (!parsed.tests) parsed.tests = [];
      if (!parsed.studyLogs) parsed.studyLogs = {};
      if (!parsed.theme) parsed.theme = "midnight";
      return parsed;
    } catch {
      return {
        theme: "midnight",
        syllabus: buildDefaultSyllabus(),
        tests: [],
        studyLogs: {}
      };
    }
  }

  let state = loadState();

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    updateTopbarStats();
    scheduleCloudSync();
  }

  function scheduleCloudSync() {
    if (!sb || !currentUser) return;
    clearTimeout(syncTimeout);
    syncTimeout = setTimeout(() => syncToCloud(false), 800);
  }

  async function syncToCloud(showToast) {
    if (!sb || !currentUser) return;
    const statusEl = document.getElementById("auth-sync-status");
    if (statusEl) statusEl.textContent = "⏳ Syncing...";
    const { error } = await sb
      .from("user_progress")
      .upsert(
        { user_id: currentUser.id, data: state, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
    if (error) {
      if (statusEl) statusEl.textContent = `❌ Sync error: ${error.message}`;
      if (showToast) toast("❌ Cloud sync failed");
    } else {
      if (statusEl) statusEl.textContent = `☁️ Synced at ${new Date().toLocaleTimeString()}`;
      if (showToast) toast("☁️ Progress synced to Supabase!");
    }
  }

  async function saveProfileToCloud(user, profile) {
    if (!sb || !user || !profile) return;
    const row = {
      user_id: user.id,
      email: user.email,
      full_name: profile.full_name,
      student_class: profile.student_class,
      schooling_type: profile.student_class === "dropper" ? null : profile.schooling_type,
      coaching_mode: profile.coaching_mode,
      updated_at: new Date().toISOString()
    };
    const { data, error } = await sb
      .from("user_profiles")
      .upsert(row, { onConflict: "user_id" })
      .select()
      .single();
    if (!error && data) {
      currentProfile = data;
      localStorage.removeItem(PENDING_PROFILE_KEY);
      updateAuthUI();
    }
  }

  async function loadFromCloud(user) {
    if (!sb || !user) return;

    // 1. Load or create user_profiles
    const pendingRaw = localStorage.getItem(PENDING_PROFILE_KEY);
    const { data: profData } = await sb
      .from("user_profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profData) {
      currentProfile = profData;
      localStorage.removeItem(PENDING_PROFILE_KEY);
      updateAuthUI();
    } else if (pendingRaw) {
      try {
        await saveProfileToCloud(user, JSON.parse(pendingRaw));
      } catch {}
    } else if (user.user_metadata && user.user_metadata.student_class) {
      await saveProfileToCloud(user, user.user_metadata);
    } else {
      // First-time Google or OTP user: prompt to complete profile
      const profNameInp = document.getElementById("prof-name");
      if (profNameInp && user.user_metadata?.full_name) {
        profNameInp.value = user.user_metadata.full_name;
      }
      document.getElementById("profile-modal").classList.remove("hidden");
    }

    // 2. Load or push user_progress
    const { data, error } = await sb
      .from("user_progress")
      .select("data")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      toast("❌ Could not load cloud data");
      return;
    }

    if (data && data.data && data.data.syllabus) {
      state = data.data;
      backfillWeightages(state.syllabus);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      applyTheme(state.theme || "light");
      render();
      toast("☁️ Loaded your cloud progress!");
    } else {
      // First time user: push current local progress to cloud
      await syncToCloud(false);
    }
  }

  function updateAuthUI() {
    const labelEl = document.getElementById("auth-btn-label");
    const outView = document.getElementById("auth-signed-out-view");
    const inView = document.getElementById("auth-signed-in-view");
    const emailEl = document.getElementById("auth-user-email");
    const profBox = document.getElementById("auth-profile-summary");

    if (currentUser) {
      const firstName = currentProfile?.full_name ? currentProfile.full_name.split(" ")[0] : "Synced";
      if (labelEl) labelEl.textContent = firstName;
      if (outView) outView.classList.add("hidden");
      if (inView) inView.classList.remove("hidden");
      if (emailEl) emailEl.textContent = currentUser.email || "User";

      if (profBox && currentProfile) {
        const clsLabel = currentProfile.student_class === "dropper"
          ? "Dropper"
          : `Class ${currentProfile.student_class}th`;
        const schLabel = currentProfile.schooling_type === "dummy"
          ? "Dummy School"
          : currentProfile.schooling_type === "school_going"
            ? "School Going"
            : null;
        const coachLabel = currentProfile.coaching_mode === "online"
          ? "Online Coaching"
          : "Offline Coaching";

        profBox.innerHTML = `
          <div>👤 <strong>${escapeHTML(currentProfile.full_name)}</strong></div>
          <div>🎓 ${clsLabel}${schLabel ? ` • ${schLabel}` : ""}</div>
          <div>💻 ${coachLabel}</div>
        `;
        profBox.classList.remove("hidden");
      } else if (profBox) {
        profBox.classList.add("hidden");
      }
    } else {
      if (labelEl) labelEl.textContent = "Login";
      if (outView) outView.classList.remove("hidden");
      if (inView) inView.classList.add("hidden");
      if (profBox) profBox.classList.add("hidden");
    }
  }

  // ---------- UI / ROUTER STATE ----------
  let currentView = "dashboard"; // dashboard | class11 | class12 | calendar | timer
  let currentSubject = { "11": "physics", "12": "physics" };
  let chapterSearch = "";
  let chapterFilter = "all"; // all | high_yield | completed | progress | not_started
  let chapterSort = "default"; // default | weightage_desc
  let calDate = new Date();
  let statsRange = "day"; // day | week | month | year

  // ---------- TIMER ENGINE ----------
  let timerState = {
    mode: "stopwatch", // stopwatch | pomo25 | pomo50
    running: false,
    elapsedSec: 0,     // elapsed in current session
    targetSec: 0,      // for pomodoro countdown
    unsavedSec: 0,     // seconds not yet flushed to studyLogs
    subject: "physics",
    intervalId: null
  };

  function flushTimerToLogs() {
    if (timerState.unsavedSec <= 0) return;
    const key = todayISO();
    if (!state.studyLogs[key]) {
      state.studyLogs[key] = { totalSeconds: 0, bySubject: { physics: 0, chemistry: 0, maths: 0, general: 0 } };
    }
    const log = state.studyLogs[key];
    log.totalSeconds += timerState.unsavedSec;
    log.bySubject[timerState.subject] = (log.bySubject[timerState.subject] || 0) + timerState.unsavedSec;
    timerState.unsavedSec = 0;
    saveState();
  }

  function startTimer() {
    if (timerState.running) return;
    timerState.running = true;
    timerState.intervalId = setInterval(() => {
      timerState.elapsedSec += 1;
      timerState.unsavedSec += 1;

      if (timerState.unsavedSec >= 30) {
        flushTimerToLogs();
      }

      if (timerState.mode !== "stopwatch" && timerState.elapsedSec >= timerState.targetSec) {
        flushTimerToLogs();
        pauseTimer();
        toast("🎉 Focus session complete! Great job, Prem!");
      }
      updateTimerDisplayOnly();
    }, 1000);
    render();
  }

  function pauseTimer() {
    timerState.running = false;
    if (timerState.intervalId) {
      clearInterval(timerState.intervalId);
      timerState.intervalId = null;
    }
    flushTimerToLogs();
    render();
  }

  function resetTimer() {
    pauseTimer();
    timerState.elapsedSec = 0;
    timerState.unsavedSec = 0;
    render();
  }

  function setTimerMode(mode) {
    pauseTimer();
    timerState.mode = mode;
    timerState.elapsedSec = 0;
    timerState.targetSec = mode === "pomo25" ? 25 * 60 : mode === "pomo50" ? 50 * 60 : 0;
    render();
  }

  function getTimerDisplayString() {
    if (timerState.mode === "stopwatch") {
      return formatDuration(timerState.elapsedSec);
    }
    const rem = Math.max(0, timerState.targetSec - timerState.elapsedSec);
    return formatDuration(rem);
  }

  function updateTimerDisplayOnly() {
    const el = document.getElementById("live-timer-display");
    if (el) el.textContent = getTimerDisplayString();
    const todayEl = document.getElementById("hdr-today");
    if (todayEl) {
      const base = state.studyLogs[todayISO()]?.totalSeconds || 0;
      todayEl.textContent = formatShortTime(base + timerState.unsavedSec);
    }
  }

  // ---------- QUOTES ----------
  function showRandomQuote() {
    const list = window.JEE_QUOTES || [];
    if (!list.length) return;
    const lastIdx = Number(sessionStorage.getItem("rankrush_last_quote") ?? -1);
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && idx === lastIdx) {
      idx = (idx + 1) % list.length;
    }
    sessionStorage.setItem("rankrush_last_quote", String(idx));
    const q = list[idx];
    document.getElementById("quote-text").textContent = `"${q.text}"`;
    document.getElementById("quote-author").textContent = `— ${q.author}`;
  }

  // ---------- STATS CALCULATIONS ----------
  function getSubjectStats(cls, subj) {
    const list = state.syllabus[cls][subj] || [];
    let totalChaps = list.length;
    let totalLec = 0;
    let watchedLec = 0;
    let fullyDoneChaps = 0;
    let notesDone = 0, dppDone = 0, moduleDone = 0, mockDone = 0;

    list.forEach((c) => {
      totalLec += Number(c.totalLectures) || 0;
      watchedLec += Math.min(Number(c.watchedLectures) || 0, Number(c.totalLectures) || 0);
      if (c.notes) notesDone++;
      if (c.dpp) dppDone++;
      if (c.module) moduleDone++;
      if (c.mock) mockDone++;
      const lecComplete = c.totalLectures > 0 && c.watchedLectures >= c.totalLectures;
      if (c.notes && c.dpp && c.module && c.mock && lecComplete) {
        fullyDoneChaps++;
      }
    });

    const lecPct = totalLec > 0 ? Math.round((watchedLec / totalLec) * 100) : 0;
    const tasksTotal = totalChaps * 4;
    const tasksDone = notesDone + dppDone + moduleDone + mockDone;
    const taskPct = tasksTotal > 0 ? Math.round((tasksDone / tasksTotal) * 100) : 0;
    const overallPct = Math.round((lecPct + taskPct) / 2);

    return {
      totalChaps,
      fullyDoneChaps,
      totalLec,
      watchedLec,
      lecPct,
      notesDone,
      dppDone,
      moduleDone,
      mockDone,
      overallPct
    };
  }

  function getClassStats(cls) {
    const p = getSubjectStats(cls, "physics");
    const c = getSubjectStats(cls, "chemistry");
    const m = getSubjectStats(cls, "maths");
    const overall = Math.round((p.overallPct + c.overallPct + m.overallPct) / 3);
    return { physics: p, chemistry: c, maths: m, overall };
  }

  function computeStreak() {
    let streak = 0;
    const d = new Date();
    // Check today first; if 0 today, check starting yesterday
    const todayKey = todayISO();
    const todaySec = state.studyLogs[todayKey]?.totalSeconds || 0;
    if (todaySec === 0) {
      d.setDate(d.getDate() - 1);
    }
    for (let i = 0; i < 3650; i++) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      const key = `${y}-${m}-${day}`;
      if ((state.studyLogs[key]?.totalSeconds || 0) > 0) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function updateTopbarStats() {
    document.getElementById("hdr-streak").textContent = `${computeStreak()}d`;
    const todaySec = (state.studyLogs[todayISO()]?.totalSeconds || 0) + timerState.unsavedSec;
    document.getElementById("hdr-today").textContent = formatShortTime(todaySec);

    const today = todayISO();
    const upcoming = state.tests
      .filter((t) => !t.done && t.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));

    const nextEl = document.getElementById("hdr-next-test");
    if (upcoming.length === 0) {
      nextEl.textContent = "None";
    } else {
      const diffDays = Math.round(
        (new Date(upcoming[0].date + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000
      );
      nextEl.textContent = diffDays === 0 ? "Today!" : `In ${diffDays}d`;
    }
  }

  // ---------- RENDERERS ----------
  function render() {
    const main = document.getElementById("main-content");
    if (currentView === "dashboard") {
      main.innerHTML = renderDashboard();
    } else if (currentView === "class11") {
      main.innerHTML = renderSubjectPage("11");
    } else if (currentView === "class12") {
      main.innerHTML = renderSubjectPage("12");
    } else if (currentView === "calendar") {
      main.innerHTML = renderCalendar();
    } else if (currentView === "timer") {
      main.innerHTML = renderTimerAndStats();
    }
    bindDynamicEvents();
    updateTopbarStats();
  }

  function renderDashboard() {
    const s11 = getClassStats("11");
    const s12 = getClassStats("12");
    const totalOverall = Math.round((s11.overall + s12.overall) / 2);

    const today = todayISO();
    const upcomingTests = state.tests
      .filter((t) => !t.done && t.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);

    const renderSubjRow = (cls, subj, label, colorVar, stats) => `
      <div class="subj-row-bar" style="border-left-color:var(${colorVar});cursor:pointer;" data-jump-cls="${cls}" data-jump-subj="${subj}">
        <div style="display:flex;justify-content:space-between;font-weight:600;font-size:0.86rem;margin-bottom:6px;">
          <span>${label}</span>
          <span style="font-variant-numeric:tabular-nums;color:var(--ink-muted);">${stats.overallPct}% • ${stats.watchedLec}/${stats.totalLec} lec</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${stats.overallPct}%;background:var(${colorVar});"></div>
        </div>
      </div>
    `;

    const r = 38;
    const circ = 2 * Math.PI * r;
    const dashOffset = circ - (totalOverall / 100) * circ;

    return `
      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card donut-wrap">
          <svg class="donut-svg" viewBox="0 0 96 96">
            <circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="9" />
            <circle cx="48" cy="48" r="${r}" fill="none" stroke="var(--green)" stroke-width="9"
              stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}"
              transform="rotate(-90 48 48)" />
            <text x="48" y="53" text-anchor="middle" class="donut-pct">${totalOverall}%</text>
          </svg>
          <div>
            <div style="font-size:0.72rem;font-weight:600;letter-spacing:0.05em;color:var(--ink-muted);text-transform:uppercase;">Overall JEE Readiness</div>
            <div style="font-size:1.35rem;font-weight:800;margin:2px 0 4px;">${totalOverall}% Complete</div>
            <div style="font-size:0.8rem;color:var(--ink-muted);">11th: <strong>${s11.overall}%</strong> &nbsp;•&nbsp; 12th: <strong>${s12.overall}%</strong></div>
          </div>
        </div>

        <div class="subj-summary" style="grid-template-columns:1fr 1fr;margin-bottom:0;">
          <div class="stat-box">
            <div class="label">Class 11th</div>
            <div class="val">${s11.overall}%</div>
          </div>
          <div class="stat-box">
            <div class="label">Class 12th</div>
            <div class="val">${s12.overall}%</div>
          </div>
          <div class="stat-box">
            <div class="label">Upcoming Tests</div>
            <div class="val">${state.tests.filter(t => !t.done && t.date >= today).length}</div>
          </div>
          <div class="stat-box">
            <div class="label">Study Streak</div>
            <div class="val" style="color:var(--orange);">🔥 ${computeStreak()}d</div>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title">
            <span>📘 Class 11th Syllabus</span>
            <button class="btn-sm" data-nav-jump="class11">Open 11th →</button>
          </div>
          ${renderSubjRow("11", "physics", "⚡ Physics", "--phys", s11.physics)}
          ${renderSubjRow("11", "chemistry", "🧪 Chemistry", "--chem", s11.chemistry)}
          ${renderSubjRow("11", "maths", "📐 Maths", "--math", s11.maths)}
        </div>

        <div class="card">
          <div class="card-title">
            <span>⚡ Class 12th Syllabus</span>
            <button class="btn-sm" data-nav-jump="class12">Open 12th →</button>
          </div>
          ${renderSubjRow("12", "physics", "⚡ Physics", "--phys", s12.physics)}
          ${renderSubjRow("12", "chemistry", "🧪 Chemistry", "--chem", s12.chemistry)}
          ${renderSubjRow("12", "maths", "📐 Maths", "--math", s12.maths)}
        </div>
      </div>

      <div class="grid-2" style="margin-top:18px;">
        <div class="card">
          <div class="card-title">
            <span>📅 Upcoming Tests</span>
            <button class="btn-sm" data-nav-jump="calendar">Open Calendar →</button>
          </div>
          ${upcomingTests.length === 0
            ? `<p style="color:var(--ink-muted);font-weight:600;">No upcoming tests marked yet. Click "Open Calendar" to schedule your mocks!</p>`
            : `<div class="test-list">
                ${upcomingTests.map(t => `
                  <div class="test-item">
                    <div>
                      <strong>${escapeHTML(t.name)}</strong>
                      <div class="test-meta">${t.date} • ${escapeHTML(t.type)}</div>
                    </div>
                    <span class="pill-tag" style="background:var(--cyan);color:#18181B;">${t.date === today ? "TODAY" : t.date}</span>
                  </div>
                `).join("")}
              </div>`
          }
        </div>

        <div class="card">
          <div class="card-title">
            <span>⏱️ Quick Focus Timer</span>
            <button class="btn-sm" data-nav-jump="timer">Full Timer & Stats →</button>
          </div>
          <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:10px 0;">
            <div id="live-timer-display" class="timer-display" style="font-size:2.3rem;padding:10px 20px;">${getTimerDisplayString()}</div>
            <div class="timer-controls">
              ${timerState.running
                ? `<button class="btn-danger" id="btn-timer-pause">⏸ Pause</button>`
                : `<button class="btn-primary" id="btn-timer-start">▶ Start Study</button>`
              }
              <button class="btn-secondary" id="btn-timer-reset">↺ Save & Reset</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderSubjectPage(cls) {
    const subj = currentSubject[cls];
    const stats = getSubjectStats(cls, subj);
    const list = state.syllabus[cls][subj] || [];

    let filtered = list.filter((c) => {
      const matchesSearch = c.name.toLowerCase().includes(chapterSearch.toLowerCase());
      if (!matchesSearch) return false;
      if (chapterFilter === "high_yield") return c.priority === "high";
      const lecDone = c.totalLectures > 0 && c.watchedLectures >= c.totalLectures;
      const allDone = c.notes && c.dpp && c.module && c.mock && lecDone;
      const anyDone = c.notes || c.dpp || c.module || c.mock || c.watchedLectures > 0;
      if (chapterFilter === "completed") return allDone;
      if (chapterFilter === "progress") return anyDone && !allDone;
      if (chapterFilter === "not_started") return !anyDone;
      return true;
    });

    if (chapterSort === "weightage_desc") {
      filtered = [...filtered].sort((a, b) => (Number(b.weightage) || 0) - (Number(a.weightage) || 0));
    }

    const highYieldTotal = list.filter((c) => c.priority === "high").length;
    const highYieldDone = list.filter((c) => c.priority === "high" && c.notes && c.dpp && c.module && c.mock && c.totalLectures > 0 && c.watchedLectures >= c.totalLectures).length;

    return `
      <div class="subject-bar">
        <div class="subject-pills">
          <button class="subj-pill ${subj === "physics" ? "active" : ""}" data-cls="${cls}" data-subj="physics">⚡ Physics</button>
          <button class="subj-pill ${subj === "chemistry" ? "active" : ""}" data-cls="${cls}" data-subj="chemistry">🧪 Chemistry</button>
          <button class="subj-pill ${subj === "maths" ? "active" : ""}" data-cls="${cls}" data-subj="maths">📐 Maths</button>
        </div>
        <div class="subject-controls">
          <input type="search" id="chap-search" class="search-input" placeholder="🔍 Search chapters..." value="${escapeHTML(chapterSearch)}" />
          <select id="chap-filter" class="filter-select" title="Filter chapters">
            <option value="all" ${chapterFilter === "all" ? "selected" : ""}>All Chapters</option>
            <option value="high_yield" ${chapterFilter === "high_yield" ? "selected" : ""}>🔥 High-Yield Only</option>
            <option value="progress" ${chapterFilter === "progress" ? "selected" : ""}>In Progress</option>
            <option value="completed" ${chapterFilter === "completed" ? "selected" : ""}>Completed</option>
            <option value="not_started" ${chapterFilter === "not_started" ? "selected" : ""}>Not Started</option>
          </select>
          <select id="chap-sort" class="filter-select" title="Sort chapters">
            <option value="default" ${chapterSort === "default" ? "selected" : ""}>Syllabus Order</option>
            <option value="weightage_desc" ${chapterSort === "weightage_desc" ? "selected" : ""}>🔥 Highest Weightage</option>
          </select>
          <button id="btn-add-chapter" class="btn-primary" data-cls="${cls}" data-subj="${subj}">➕ Add Chapter</button>
        </div>
      </div>

      <div class="subj-summary">
        <div class="stat-box">
          <div class="label">Class ${cls}th ${subj}</div>
          <div class="val">${stats.overallPct}%</div>
        </div>
        <div class="stat-box">
          <div class="label">Lectures Watched</div>
          <div class="val">${stats.watchedLec}/${stats.totalLec} <span style="font-size:0.9rem;">(${stats.lecPct}%)</span></div>
        </div>
        <div class="stat-box">
          <div class="label">🔥 High-Yield Done</div>
          <div class="val">${highYieldDone}/${highYieldTotal}</div>
        </div>
        <div class="stat-box">
          <div class="label">Notes / DPP / Mod / Mock</div>
          <div class="val" style="font-size:1.1rem;">${stats.notesDone} / ${stats.dppDone} / ${stats.moduleDone} / ${stats.mockDone}</div>
        </div>
      </div>

      <div class="chapter-list">
        ${filtered.length === 0
          ? `<div class="card"><p style="font-weight:700;color:var(--ink-muted);">No chapters match your search/filter.</p></div>`
          : filtered.map((c, idx) => {
              const total = Math.max(0, Number(c.totalLectures) || 0);
              const watched = Math.min(Math.max(0, Number(c.watchedLectures) || 0), total || 999);
              const pct = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0;
              const fillClass = pct >= 100 ? "high" : pct >= 40 ? "mid" : "";
              const isComplete = c.notes && c.dpp && c.module && c.mock && total > 0 && watched >= total;

              return `
                <div class="chapter-card ${isComplete ? "is-complete" : ""}" data-chap-id="${c.id}">
                  <div class="chap-info">
                    <span class="chap-num">${idx + 1}</span>
                    <div>
                      <div class="chap-title">${escapeHTML(c.name)}</div>
                      <div class="chap-badges">
                        ${c.weightage > 0
                          ? `<span class="weight-badge ${c.priority || "medium"}" title="Estimated JEE Main weightage (2024-2025)">${c.priority === "high" ? "🔥" : c.priority === "medium" ? "⚡" : "•"} ${c.weightage}% Weightage</span>`
                          : `<span class="weight-badge low">Custom</span>`
                        }
                        ${c.custom ? `<button class="chap-del-btn" data-del-chap="${c.id}">🗑️ Remove</button>` : ""}
                      </div>
                    </div>
                  </div>

                  <div class="chap-checks">
                    ${["notes", "dpp", "module", "mock"].map((task) => `
                      <label class="check-pill ${c[task] ? "checked" : ""}" data-task="${task}">
                        <input type="checkbox" data-toggle-task="${task}" data-chap-id="${c.id}" ${c[task] ? "checked" : ""} />
                        <span>${task.toUpperCase()}</span>
                      </label>
                    `).join("")}
                  </div>

                  <div class="chap-lectures">
                    <div class="lec-controls">
                      <span>Lectures:</span>
                      <div class="lec-inputs">
                        <button class="lec-step-btn" data-lec-step="-1" data-chap-id="${c.id}" title="Decrease watched">−</button>
                        <input type="number" class="lec-num-input" min="0" max="${total}" value="${watched}" data-lec-watched="${c.id}" title="Lectures watched" />
                        <span>/</span>
                        <input type="number" class="lec-num-input" min="0" max="300" value="${total}" data-lec-total="${c.id}" title="Total lectures in chapter" />
                        <button class="lec-step-btn" data-lec-step="1" data-chap-id="${c.id}" title="Increase watched">+</button>
                      </div>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill ${fillClass}" style="width:${pct}%;"></div>
                    </div>
                    <div class="progress-pct">${pct}% (${watched}/${total} lectures)</div>
                  </div>
                </div>
              `;
            }).join("")
        }
      </div>
    `;
  }

  function renderCalendar() {
    const year = calDate.getFullYear();
    const month = calDate.getMonth();
    const monthName = calDate.toLocaleString("default", { month: "long", year: "numeric" });
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = todayISO();

    let cells = "";
    for (let i = 0; i < firstDay; i++) {
      cells += `<div class="cal-day is-empty"></div>`;
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dayTests = state.tests.filter((t) => t.date === iso);
      const clsList = ["cal-day"];
      if (iso === today) clsList.push("is-today");
      if (dayTests.length > 0) clsList.push("has-test");

      cells += `
        <div class="${clsList.join(" ")}" data-cal-date="${iso}" title="Click to add test on ${iso}">
          <span class="cal-day-num">${d}</span>
          ${dayTests.map((t) => `<span class="cal-event-dot">${escapeHTML(t.name)}</span>`).join("")}
        </div>
      `;
    }

    const sortedTests = [...state.tests].sort((a, b) => a.date.localeCompare(b.date));

    return `
      <div class="cal-layout">
        <div class="card">
          <div class="cal-header">
            <h2 style="font-family:var(--font-display);font-size:1.3rem;">📅 ${monthName}</h2>
            <div style="display:flex;gap:8px;">
              <button class="btn-sm" id="cal-prev">◀ Prev</button>
              <button class="btn-sm" id="cal-today">Today</button>
              <button class="btn-sm" id="cal-next">Next ▶</button>
              <button class="btn-primary" id="btn-open-test-modal">+ Add Test</button>
            </div>
          </div>
          <div class="cal-weekdays">
            <span>SUN</span><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span>
          </div>
          <div class="cal-grid">${cells}</div>
          <p style="margin-top:10px;font-size:0.8rem;color:var(--ink-muted);font-weight:600;">💡 Tip: Click any date on the calendar to schedule a test on that day!</p>
        </div>

        <div class="card">
          <div class="card-title">
            <span>📝 Scheduled Tests (${sortedTests.length})</span>
          </div>
          <div class="test-list">
            ${sortedTests.length === 0
              ? `<p style="color:var(--ink-muted);font-weight:600;">No tests scheduled yet. Add your coaching tests or mock tests!</p>`
              : sortedTests.map((t) => `
                  <div class="test-item ${t.done ? "done" : ""}">
                    <div style="display:flex;gap:10px;align-items:flex-start;">
                      <input type="checkbox" data-toggle-test="${t.id}" ${t.done ? "checked" : ""} style="margin-top:4px;width:17px;height:17px;accent-color:#18181B;" />
                      <div>
                        <strong>${escapeHTML(t.name)}</strong>
                        <div class="test-meta">${t.date} • ${escapeHTML(t.type)}</div>
                        ${t.notes ? `<div style="font-size:0.8rem;margin-top:3px;">${escapeHTML(t.notes)}</div>` : ""}
                      </div>
                    </div>
                    <button class="chap-del-btn" data-del-test="${t.id}" title="Delete test">🗑️</button>
                  </div>
                `).join("")
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderTimerAndStats() {
    const todayKey = todayISO();
    const todayLog = state.studyLogs[todayKey] || { totalSeconds: 0, bySubject: { physics: 0, chemistry: 0, maths: 0, general: 0 } };
    const todayTotal = todayLog.totalSeconds + timerState.unsavedSec;

    // Build chart data based on statsRange
    let chartBars = [];
    let rangeTotalSec = 0;
    let rangeSubtitle = "";

    if (statsRange === "day") {
      rangeTotalSec = todayTotal;
      rangeSubtitle = `Today (${todayKey})`;
      const subjs = [
        { key: "physics", label: "Physics", color: "var(--phys)" },
        { key: "chemistry", label: "Chem", color: "var(--chem)" },
        { key: "maths", label: "Maths", color: "var(--math)" },
        { key: "general", label: "General", color: "var(--violet)" }
      ];
      chartBars = subjs.map((s) => {
        const extra = timerState.subject === s.key ? timerState.unsavedSec : 0;
        return {
          label: s.label,
          sec: (todayLog.bySubject?.[s.key] || 0) + extra,
          color: s.color
        };
      });
    } else if (statsRange === "week") {
      rangeSubtitle = "Last 7 Days";
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const sec = (state.studyLogs[iso]?.totalSeconds || 0) + (iso === todayKey ? timerState.unsavedSec : 0);
        rangeTotalSec += sec;
        chartBars.push({
          label: d.toLocaleDateString("default", { weekday: "short" }),
          sec,
          color: "var(--cyan)"
        });
      }
    } else if (statsRange === "month") {
      const now = new Date();
      const y = now.getFullYear();
      const m = now.getMonth();
      const days = new Date(y, m + 1, 0).getDate();
      rangeSubtitle = now.toLocaleString("default", { month: "long", year: "numeric" });
      for (let day = 1; day <= days; day++) {
        const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const sec = (state.studyLogs[iso]?.totalSeconds || 0) + (iso === todayKey ? timerState.unsavedSec : 0);
        rangeTotalSec += sec;
        chartBars.push({ label: String(day), sec, color: "var(--pink)" });
      }
    } else if (statsRange === "year") {
      const y = new Date().getFullYear();
      rangeSubtitle = `Year ${y}`;
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const totals = new Array(12).fill(0);
      Object.entries(state.studyLogs).forEach(([iso, log]) => {
        if (iso.startsWith(`${y}-`)) {
          const mIdx = Number(iso.slice(5, 7)) - 1;
          if (mIdx >= 0 && mIdx < 12) totals[mIdx] += log.totalSeconds || 0;
        }
      });
      const curM = new Date().getMonth();
      totals[curM] += timerState.unsavedSec;
      rangeTotalSec = totals.reduce((a, b) => a + b, 0);
      chartBars = months.map((lbl, idx) => ({ label: lbl, sec: totals[idx], color: "var(--yellow)" }));
    }

    const maxSec = Math.max(60, ...chartBars.map((b) => b.sec));

    return `
      <div class="grid-2">
        <div class="card timer-hero">
          <div style="width:100%;display:flex;justify-content:space-between;align-items:center;">
            <h2 style="font-family:var(--font-display);font-size:1.25rem;">⏱️ Focus Timer</h2>
            <select id="timer-subject-select" class="filter-select">
              <option value="physics" ${timerState.subject === "physics" ? "selected" : ""}>⚡ Physics</option>
              <option value="chemistry" ${timerState.subject === "chemistry" ? "selected" : ""}>🧪 Chemistry</option>
              <option value="maths" ${timerState.subject === "maths" ? "selected" : ""}>📐 Maths</option>
              <option value="general" ${timerState.subject === "general" ? "selected" : ""}>🎯 Mock / General</option>
            </select>
          </div>

          <div class="timer-mode-switch">
            <button class="mode-btn ${timerState.mode === "stopwatch" ? "active" : ""}" data-timer-mode="stopwatch">Stopwatch</button>
            <button class="mode-btn ${timerState.mode === "pomo25" ? "active" : ""}" data-timer-mode="pomo25">Pomodoro 25m</button>
            <button class="mode-btn ${timerState.mode === "pomo50" ? "active" : ""}" data-timer-mode="pomo50">Deep Focus 50m</button>
          </div>

          <div id="live-timer-display" class="timer-display">${getTimerDisplayString()}</div>

          <div class="timer-controls">
            ${timerState.running
              ? `<button class="btn-danger" id="btn-timer-pause">⏸ Pause</button>`
              : `<button class="btn-primary" id="btn-timer-start">▶ Start</button>`
            }
            <button class="btn-secondary" id="btn-timer-reset">↺ Save & Reset</button>
          </div>

          <form id="manual-log-form" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;margin-top:6px;">
            <span style="font-size:0.82rem;font-weight:700;">Studied offline?</span>
            <input type="number" id="manual-mins-input" min="1" max="600" placeholder="mins" style="width:78px;padding:6px 8px;border:2px solid var(--border);border-radius:8px;background:var(--surface-alt);color:var(--ink);font-family:var(--font-mono);font-weight:700;" required />
            <button type="submit" class="btn-sm">+ Log Time</button>
          </form>
        </div>

        <div class="card">
          <div class="card-title">
            <span>📊 Study Statistics</span>
            <div class="stats-tabs">
              ${["day", "week", "month", "year"].map((r) => `
                <button class="btn-sm ${statsRange === r ? "btn-yellow" : ""}" data-stats-range="${r}">${r.toUpperCase()}</button>
              `).join("")}
            </div>
          </div>

          <div class="subj-summary" style="margin-bottom:14px;">
            <div class="stat-box">
              <div class="label">${rangeSubtitle}</div>
              <div class="val">${formatShortTime(rangeTotalSec)}</div>
            </div>
            <div class="stat-box">
              <div class="label">Current Streak</div>
              <div class="val">🔥 ${computeStreak()} ${computeStreak() === 1 ? "day" : "days"}</div>
            </div>
          </div>

          <div class="bar-chart">
            ${chartBars.map((b) => {
              const hPct = Math.round((b.sec / maxSec) * 100);
              return `
                <div class="bar-col" title="${b.label}: ${formatShortTime(b.sec)}">
                  <span class="bar-val">${b.sec > 0 ? formatShortTime(b.sec) : ""}</span>
                  <div class="bar-rect" style="height:${Math.max(4, hPct)}%;background:${b.color};"></div>
                  <span class="bar-label">${b.label}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  // ---------- DYNAMIC EVENT BINDINGS ----------
  function findChapter(id) {
    for (const cls of ["11", "12"]) {
      for (const subj of ["physics", "chemistry", "maths"]) {
        const idx = state.syllabus[cls][subj].findIndex((c) => c.id === id);
        if (idx !== -1) return { cls, subj, idx, chap: state.syllabus[cls][subj][idx] };
      }
    }
    return null;
  }

  function bindDynamicEvents() {
    // Dashboard jump buttons
    document.querySelectorAll("[data-nav-jump]").forEach((btn) => {
      btn.addEventListener("click", () => switchNav(btn.dataset.navJump));
    });
    document.querySelectorAll("[data-jump-cls]").forEach((el) => {
      el.addEventListener("click", () => {
        const cls = el.dataset.jumpCls;
        currentSubject[cls] = el.dataset.jumpSubj;
        switchNav(cls === "11" ? "class11" : "class12");
      });
    });

    // Subject pills
    document.querySelectorAll(".subj-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentSubject[btn.dataset.cls] = btn.dataset.subj;
        render();
      });
    });

    // Search & filter
    const searchEl = document.getElementById("chap-search");
    if (searchEl) {
      searchEl.addEventListener("input", (e) => {
        chapterSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const restored = document.getElementById("chap-search");
        if (restored) {
          restored.focus();
          restored.setSelectionRange(pos, pos);
        }
      });
    }
    const filterEl = document.getElementById("chap-filter");
    if (filterEl) {
      filterEl.addEventListener("change", (e) => {
        chapterFilter = e.target.value;
        render();
      });
    }
    const sortEl = document.getElementById("chap-sort");
    if (sortEl) {
      sortEl.addEventListener("change", (e) => {
        chapterSort = e.target.value;
        render();
      });
    }

    // Add custom chapter
    const addChapBtn = document.getElementById("btn-add-chapter");
    if (addChapBtn) {
      addChapBtn.addEventListener("click", () => {
        document.getElementById("chapter-modal").classList.remove("hidden");
        document.getElementById("custom-chap-name").focus();
      });
    }

    // Delete custom chapter
    document.querySelectorAll("[data-del-chap]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = findChapter(btn.dataset.delChap);
        if (found) {
          state.syllabus[found.cls][found.subj].splice(found.idx, 1);
          saveState();
          render();
          toast("Chapter removed");
        }
      });
    });

    // Chapter checkboxes (Notes, DPP, Module, Mock)
    document.querySelectorAll("[data-toggle-task]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const found = findChapter(chk.dataset.chapId);
        if (found) {
          found.chap[chk.dataset.toggleTask] = chk.checked;
          saveState();
          render();
        }
      });
    });

    // Lecture watched/total inputs & stepper buttons
    document.querySelectorAll("[data-lec-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = findChapter(btn.dataset.chapId);
        if (!found) return;
        const delta = Number(btn.dataset.lecStep);
        const total = Math.max(0, Number(found.chap.totalLectures) || 0);
        const next = Math.min(total, Math.max(0, (Number(found.chap.watchedLectures) || 0) + delta));
        found.chap.watchedLectures = next;
        saveState();
        render();
      });
    });

    document.querySelectorAll("[data-lec-watched]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const found = findChapter(inp.dataset.lecWatched);
        if (!found) return;
        const total = Math.max(0, Number(found.chap.totalLectures) || 0);
        found.chap.watchedLectures = Math.min(total, Math.max(0, Number(inp.value) || 0));
        saveState();
        render();
      });
    });

    document.querySelectorAll("[data-lec-total]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const found = findChapter(inp.dataset.lecTotal);
        if (!found) return;
        const newTotal = Math.max(0, Number(inp.value) || 0);
        found.chap.totalLectures = newTotal;
        if (found.chap.watchedLectures > newTotal) {
          found.chap.watchedLectures = newTotal;
        }
        saveState();
        render();
      });
    });

    // Calendar controls
    const calPrev = document.getElementById("cal-prev");
    const calNext = document.getElementById("cal-next");
    const calToday = document.getElementById("cal-today");
    const openTestModal = document.getElementById("btn-open-test-modal");
    if (calPrev) calPrev.addEventListener("click", () => { calDate.setMonth(calDate.getMonth() - 1); render(); });
    if (calNext) calNext.addEventListener("click", () => { calDate.setMonth(calDate.getMonth() + 1); render(); });
    if (calToday) calToday.addEventListener("click", () => { calDate = new Date(); render(); });
    if (openTestModal) {
      openTestModal.addEventListener("click", () => {
        document.getElementById("test-date-input").value = todayISO();
        document.getElementById("test-modal").classList.remove("hidden");
      });
    }

    document.querySelectorAll("[data-cal-date]").forEach((cell) => {
      cell.addEventListener("click", () => {
        document.getElementById("test-date-input").value = cell.dataset.calDate;
        document.getElementById("test-modal").classList.remove("hidden");
      });
    });

    document.querySelectorAll("[data-toggle-test]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const t = state.tests.find((x) => x.id === chk.dataset.toggleTest);
        if (t) {
          t.done = chk.checked;
          saveState();
          render();
        }
      });
    });

    document.querySelectorAll("[data-del-test]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tests = state.tests.filter((x) => x.id !== btn.dataset.delTest);
        saveState();
        render();
        toast("Test deleted");
      });
    });

    // Timer & Stats controls
    const startBtn = document.getElementById("btn-timer-start");
    const pauseBtn = document.getElementById("btn-timer-pause");
    const resetBtn = document.getElementById("btn-timer-reset");
    if (startBtn) startBtn.addEventListener("click", startTimer);
    if (pauseBtn) pauseBtn.addEventListener("click", pauseTimer);
    if (resetBtn) resetBtn.addEventListener("click", () => { resetTimer(); toast("⏱️ Session saved to stats!"); });

    document.querySelectorAll("[data-timer-mode]").forEach((btn) => {
      btn.addEventListener("click", () => setTimerMode(btn.dataset.timerMode));
    });

    const subjSelect = document.getElementById("timer-subject-select");
    if (subjSelect) {
      subjSelect.addEventListener("change", (e) => {
        flushTimerToLogs();
        timerState.subject = e.target.value;
      });
    }

    const manualForm = document.getElementById("manual-log-form");
    if (manualForm) {
      manualForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const mins = Number(document.getElementById("manual-mins-input").value);
        if (mins > 0) {
          const key = todayISO();
          if (!state.studyLogs[key]) {
            state.studyLogs[key] = { totalSeconds: 0, bySubject: { physics: 0, chemistry: 0, maths: 0, general: 0 } };
          }
          state.studyLogs[key].totalSeconds += mins * 60;
          state.studyLogs[key].bySubject[timerState.subject] =
            (state.studyLogs[key].bySubject[timerState.subject] || 0) + mins * 60;
          saveState();
          render();
          const subjLabel = timerState.subject.charAt(0).toUpperCase() + timerState.subject.slice(1);
          toast(`✅ Logged ${mins} mins to ${subjLabel}!`);
        }
      });
    }

    document.querySelectorAll("[data-stats-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        statsRange = btn.dataset.statsRange;
        render();
      });
    });
  }

  // ---------- GLOBAL NAVIGATION & MODALS ----------
  function switchNav(view) {
    currentView = view;
    document.querySelectorAll(".nav-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.view === view);
    });
    render();
  }

  const THEMES = [
    { id: "midnight", name: "🌌 Midnight Study", colors: ["#070B14", "#60A5FA", "#22C57E", "#8B7CF6"] },
    { id: "light", name: "☀️ Crisp Light", colors: ["#F8FAFC", "#2563EB", "#22C57E", "#8B7CF6"] },
    { id: "dark", name: "🌙 Obsidian", colors: ["#09090B", "#60A5FA", "#22C57E", "#F46CA3"] },
    { id: "cyberpunk", name: "⚡ Cyber Arcade", colors: ["#080412", "#00F5D4", "#FF2A85", "#B8FF00"] },
    { id: "matcha", name: "🍵 Matcha Dark", colors: ["#09130D", "#34D399", "#38BDF8", "#A3E635"] },
    { id: "sunset", name: "🌅 Dusk Amber", colors: ["#160B0B", "#FB923C", "#FB7185", "#FBBF24"] },
    { id: "ocean", name: "🌊 Deep Ocean", colors: ["#05131E", "#38BDF8", "#22C57E", "#F46CA3"] },
    { id: "lavender", name: "🔮 Cosmic Violet", colors: ["#100B1C", "#A78BFA", "#5B9BF8", "#F46CA3"] },
    { id: "coffee", name: "☕ Espresso", colors: ["#14100D", "#F59E0B", "#22C57E", "#F46CA3"] }
  ];

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    const found = THEMES.find((t) => t.id === theme);
    if (metaTheme && found) metaTheme.setAttribute("content", found.colors[1]);
  }

  function renderThemePicker() {
    const grid = document.getElementById("theme-grid");
    if (!grid) return;
    grid.innerHTML = THEMES.map((t) => `
      <button class="theme-option ${state.theme === t.id ? "active" : ""}" data-pick-theme="${t.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${t.name}</strong>
          ${state.theme === t.id ? "<span>✓</span>" : ""}
        </div>
        <div class="theme-swatches">
          ${t.colors.map((c) => `<span class="swatch-dot" style="background:${c};"></span>`).join("")}
        </div>
      </button>
    `).join("");

    grid.querySelectorAll("[data-pick-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.theme = btn.dataset.pickTheme;
        applyTheme(state.theme);
        saveState();
        renderThemePicker();
        toast(`🎨 Theme: ${THEMES.find(x => x.id === state.theme)?.name}`);
      });
    });
  }

  function initGlobalEvents() {
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchNav(tab.dataset.view));
    });

    document.getElementById("btn-new-quote").addEventListener("click", showRandomQuote);

    document.getElementById("btn-auth").addEventListener("click", () => {
      updateAuthUI();
      document.getElementById("auth-modal").classList.remove("hidden");
    });

    const tabSignIn = document.getElementById("tab-signin");
    const tabSignUp = document.getElementById("tab-signup");
    const tabOtp = document.getElementById("tab-otp");
    const authFormEl = document.getElementById("auth-form");
    const otpPanelEl = document.getElementById("auth-otp-panel");
    const authSubmitBtn = document.getElementById("auth-submit-btn");
    const authMsg = document.getElementById("auth-msg");
    const signupFields = document.getElementById("signup-profile-fields");
    const authNameInput = document.getElementById("auth-name");
    const authClassSelect = document.getElementById("auth-class");
    const authSchoolingWrap = document.getElementById("auth-schooling-wrap");
    const authSchoolingSelect = document.getElementById("auth-schooling");
    const authCoachingSelect = document.getElementById("auth-coaching");

    const toggleSchoolingVisibility = () => {
      const isDropper = authClassSelect.value === "dropper";
      authSchoolingWrap.classList.toggle("hidden", isDropper);
    };
    authClassSelect.addEventListener("change", toggleSchoolingVisibility);

    const setAuthMode = (mode) => {
      authMode = mode;
      tabSignIn.classList.toggle("active", mode === "signin");
      tabSignUp.classList.toggle("active", mode === "signup");
      tabOtp.classList.toggle("active", mode === "otp");

      if (mode === "otp") {
        authFormEl.classList.add("hidden");
        otpPanelEl.classList.remove("hidden");
      } else {
        otpPanelEl.classList.add("hidden");
        authFormEl.classList.remove("hidden");
        signupFields.classList.toggle("hidden", mode !== "signup");
        authNameInput.required = mode === "signup";
        authSubmitBtn.textContent = mode === "signin" ? "🚀 Sign In & Sync" : "✨ Create Account";
        authMsg.classList.add("hidden");
        toggleSchoolingVisibility();
      }
    };

    tabSignIn.addEventListener("click", () => setAuthMode("signin"));
    tabSignUp.addEventListener("click", () => setAuthMode("signup"));
    tabOtp.addEventListener("click", () => setAuthMode("otp"));

    // Google OAuth Login
    document.getElementById("btn-google-login").addEventListener("click", async () => {
      if (!sb) return;
      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin }
      });
      if (error) toast(`❌ Google Login: ${error.message}`);
    });

    // Email 6-Digit OTP Login
    const otpMsg = document.getElementById("otp-msg");
    document.getElementById("btn-send-otp").addEventListener("click", async () => {
      if (!sb) return;
      const email = document.getElementById("otp-email").value.trim();
      if (!email) {
        otpMsg.classList.remove("hidden", "success");
        otpMsg.classList.add("error");
        otpMsg.textContent = "Please enter your Gmail / email first.";
        return;
      }
      otpMsg.classList.remove("hidden", "error", "success");
      otpMsg.textContent = "⏳ Sending 6-digit code...";
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true }
      });
      if (error) {
        otpMsg.classList.add("error");
        otpMsg.textContent = error.message;
        return;
      }
      otpMsg.classList.add("success");
      otpMsg.textContent = "✅ Code sent! Check your Gmail and enter the 6-digit code below.";
      document.getElementById("otp-verify-box").classList.remove("hidden");
    });

    document.getElementById("btn-verify-otp").addEventListener("click", async () => {
      if (!sb) return;
      const email = document.getElementById("otp-email").value.trim();
      const token = document.getElementById("otp-code").value.trim();
      if (!token) return;
      otpMsg.classList.remove("hidden", "error", "success");
      otpMsg.textContent = "⏳ Verifying code...";
      const { data, error } = await sb.auth.verifyOtp({
        email,
        token,
        type: "email"
      });
      if (error) {
        otpMsg.classList.add("error");
        otpMsg.textContent = error.message;
        return;
      }
      currentUser = data.user;
      updateAuthUI();
      document.getElementById("auth-modal").classList.add("hidden");
      await loadFromCloud(currentUser);
      toast(`👋 Signed in as ${currentUser.email}!`);
    });

    // Complete Profile / Edit Profile Modal (for Google / OTP & all signed-in users)
    const profClassSel = document.getElementById("prof-class");
    const profSchoolWrap = document.getElementById("prof-schooling-wrap");
    const syncProfSchoolVis = () => {
      profSchoolWrap.classList.toggle("hidden", profClassSel.value === "dropper");
    };
    profClassSel.addEventListener("change", syncProfSchoolVis);

    const openProfileModal = () => {
      const nameInp = document.getElementById("prof-name");
      const schoolSel = document.getElementById("prof-schooling");
      const coachSel = document.getElementById("prof-coaching");
      const titleEl = document.getElementById("profile-modal-title");

      if (currentProfile) {
        if (titleEl) titleEl.textContent = "✏️ Edit Your Profile";
        nameInp.value = currentProfile.full_name || "";
        profClassSel.value = currentProfile.student_class || "11";
        if (currentProfile.schooling_type) schoolSel.value = currentProfile.schooling_type;
        coachSel.value = currentProfile.coaching_mode || "online";
      } else {
        if (titleEl) titleEl.textContent = "🎓 Complete Your Profile";
        nameInp.value = currentUser?.user_metadata?.full_name || "";
        profClassSel.value = "11";
        schoolSel.value = "school_going";
        coachSel.value = "online";
      }
      syncProfSchoolVis();
      document.getElementById("profile-modal").classList.remove("hidden");
    };

    document.getElementById("btn-edit-profile").addEventListener("click", () => {
      document.getElementById("auth-modal").classList.add("hidden");
      openProfileModal();
    });

    document.getElementById("profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser) return;
      const fullName = document.getElementById("prof-name").value.trim();
      if (!fullName) return;
      await saveProfileToCloud(currentUser, {
        full_name: fullName,
        student_class: profClassSel.value,
        schooling_type: profClassSel.value === "dropper" ? null : document.getElementById("prof-schooling").value,
        coaching_mode: document.getElementById("prof-coaching").value
      });
      document.getElementById("profile-modal").classList.add("hidden");
      toast(`🎉 Profile saved, ${fullName}!`);
    });
    document.getElementById("btn-continue-offline").addEventListener("click", () => {
      document.getElementById("auth-modal").classList.add("hidden");
    });

    document.getElementById("auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!sb) return;
      const email = document.getElementById("auth-email").value.trim();
      const password = document.getElementById("auth-password").value;
      authMsg.classList.remove("hidden", "error", "success");

      if (authMode === "signup") {
        const fullName = authNameInput.value.trim();
        if (!fullName) {
          authMsg.classList.add("error");
          authMsg.textContent = "Please enter your full name.";
          return;
        }
        const profilePayload = {
          full_name: fullName,
          student_class: authClassSelect.value,
          schooling_type: authClassSelect.value === "dropper" ? null : authSchoolingSelect.value,
          coaching_mode: authCoachingSelect.value
        };
        localStorage.setItem(PENDING_PROFILE_KEY, JSON.stringify(profilePayload));

        authMsg.textContent = "⏳ Creating account...";
        const res = await sb.auth.signUp({
          email,
          password,
          options: {
            data: profilePayload,
            emailRedirectTo: window.location.origin
          }
        });

        if (res.error) {
          authMsg.classList.add("error");
          authMsg.textContent = res.error.message;
          return;
        }

        if (!res.data.session) {
          authMsg.classList.add("success");
          authMsg.textContent = "✅ Account created! Check your email to confirm, then sign in.";
          return;
        }

        currentUser = res.data.user;
        await saveProfileToCloud(currentUser, profilePayload);
        await loadFromCloud(currentUser);
        updateAuthUI();
        document.getElementById("auth-modal").classList.add("hidden");
        toast(`👋 Welcome, ${fullName}!`);
        return;
      }

      authMsg.textContent = "⏳ Signing in...";
      const res = await sb.auth.signInWithPassword({ email, password });

      if (res.error) {
        authMsg.classList.add("error");
        authMsg.textContent = res.error.message;
        return;
      }

      currentUser = res.data.user;
      updateAuthUI();
      await loadFromCloud(currentUser);
      document.getElementById("auth-modal").classList.add("hidden");
      toast(`👋 Welcome back, ${currentProfile?.full_name || currentUser.email}!`);
    });

    document.getElementById("btn-sync-now").addEventListener("click", () => syncToCloud(true));
    document.getElementById("btn-signout").addEventListener("click", async () => {
      if (!sb) return;
      await sb.auth.signOut();
      currentUser = null;
      currentProfile = null;
      updateAuthUI();
      document.getElementById("auth-modal").classList.add("hidden");
      toast("👋 Signed out (local mode active)");
    });

    document.getElementById("btn-theme-picker").addEventListener("click", () => {
      renderThemePicker();
      document.getElementById("theme-modal").classList.remove("hidden");
    });

    document.getElementById("btn-backup").addEventListener("click", () => {
      document.getElementById("backup-modal").classList.remove("hidden");
    });

    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.close).classList.add("hidden");
      });
    });

    // Test form submit
    document.getElementById("test-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("test-name-input").value.trim();
      const date = document.getElementById("test-date-input").value;
      const type = document.getElementById("test-type-input").value;
      const notes = document.getElementById("test-notes-input").value.trim();
      if (!name || !date) return;

      state.tests.push({ id: uid(), name, date, type, notes, done: false });
      saveState();
      document.getElementById("test-form").reset();
      document.getElementById("test-modal").classList.add("hidden");
      render();
      toast("📅 Test scheduled!");
    });

    // Custom chapter form submit
    document.getElementById("chapter-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("custom-chap-name").value.trim();
      const totalLectures = Math.max(0, Number(document.getElementById("custom-chap-lectures").value) || 0);
      if (!name) return;

      const cls = currentView === "class12" ? "12" : "11";
      const subj = currentSubject[cls];
      state.syllabus[cls][subj].push({
        id: `${cls}-${subj}-custom-${uid()}`,
        name,
        weightage: 0,
        priority: "medium",
        notes: false,
        dpp: false,
        module: false,
        mock: false,
        totalLectures,
        watchedLectures: 0,
        custom: true
      });
      saveState();
      document.getElementById("chapter-form").reset();
      document.getElementById("chapter-modal").classList.add("hidden");
      render();
      toast("🚀 Chapter added!");
    });

    // Export / Import / Reset
    document.getElementById("btn-export-json").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rankrush-jee-backup-${todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast("💾 Backup exported!");
    });

    document.getElementById("input-import-json").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(reader.result);
          if (!imported.syllabus) throw new Error("Invalid file");
          state = imported;
          saveState();
          applyTheme(state.theme || "light");
          document.getElementById("backup-modal").classList.add("hidden");
          render();
          toast("✅ Progress restored!");
        } catch {
          toast("❌ Invalid backup JSON file");
        }
      };
      reader.readAsText(file);
    });

    document.getElementById("btn-reset-all").addEventListener("click", () => {
      if (confirm("Are you sure you want to reset ALL RankRush progress, tests, and study logs?")) {
        localStorage.removeItem(STORAGE_KEY);
        state = loadState();
        saveState();
        document.getElementById("backup-modal").classList.add("hidden");
        render();
        toast("🗑️ All data reset");
      }
    });

    window.addEventListener("beforeunload", flushTimerToLogs);
  }

  // ---------- BOOT ----------
  applyTheme(state.theme);
  showRandomQuote();
  initGlobalEvents();
  render();

  if (sb) {
    sb.auth.getSession().then(({ data }) => {
      currentUser = data?.session?.user || null;
      updateAuthUI();
      if (currentUser) {
        loadFromCloud(currentUser);
      } else if (!sessionStorage.getItem("rankrush_auth_prompted")) {
        sessionStorage.setItem("rankrush_auth_prompted", "1");
        document.getElementById("auth-modal").classList.remove("hidden");
      }
    });
  }
})();
