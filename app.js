/* =========================================================
   RankRush ⚡ — JEE 11th & 12th Prep Tracker Logic
   ========================================================= */

(function () {
  const STORAGE_KEY = "rankrush_jee_v1";
  const STREAK_MIN_SEC = 40 * 60; // 40 minutes daily minimum for streak
  const STREAK_RESTORE_SEC = 90 * 60; // 45m today + 45m restore to recover 1 missed day
  const SUPABASE_URL = "https://ihcsuzzkryfjtftctrrb.supabase.co";
  const SUPABASE_KEY = "sb_publishable_LgUqqGQcw9kzZfU70-tA9A_Z2TqoSaN";
  const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

  const AVATARS = [
    { id: "bolt", icon: "⚡" },
    { id: "rocket", icon: "🚀" },
    { id: "owl", icon: "🦉" },
    { id: "atom", icon: "⚛️" },
    { id: "fox", icon: "🦊" },
    { id: "robot", icon: "🤖" },
    { id: "crown", icon: "👑" },
    { id: "target", icon: "🎯" }
  ];

  const PROFILE_TAGS = [
    "JEE Aspirant", "Night Owl", "Early Bird", "Physics Lover",
    "Organic Pro", "Mathlete", "Mock Grinder", "IIT Dreamer"
  ];

  let currentUser = null;
  let currentProfile = null;
  let authMode = "signin"; // signin | signup
  let selectedAvatar = "bolt";
  let selectedTags = ["JEE Aspirant"];
  let syncTimeout = null;
  let incomingRequests = [];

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

  // ---------- SOFT WEB AUDIO SOUND EFFECTS & MOBILE HAPTICS ----------
  let audioCtx = null;
  function triggerHaptic(kind = "tap") {
    if (state && state.sfxEnabled === false) return;
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    try {
      if (kind === "complete") navigator.vibrate([18, 45, 25, 45, 35]);
      else if (kind === "notif") navigator.vibrate([12, 40, 12]);
      else if (kind === "check") navigator.vibrate(15);
      else navigator.vibrate(10);
    } catch {}
  }

  let lastSFXTime = 0;
  function playSFX(kind = "tap") {
    const nowMs = Date.now();
    if (kind === "tap" && nowMs - lastSFXTime < 55) return;
    lastSFXTime = nowMs;
    triggerHaptic(kind);
    if (state && state.sfxEnabled === false) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const tone = (freqStart, freqEnd, dur, gainPeak, delay = 0, type = "sine") => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, now + delay);
        if (freqEnd !== freqStart) {
          osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + dur);
        }
        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (kind === "check") {
        tone(560, 880, 0.07, 0.06, 0, "sine");
      } else if (kind === "uncheck") {
        tone(420, 290, 0.06, 0.045, 0, "sine");
      } else if (kind === "complete") {
        tone(523.25, 523.25, 0.14, 0.06, 0, "triangle");
        tone(659.25, 659.25, 0.14, 0.06, 0.09, "triangle");
        tone(783.99, 783.99, 0.24, 0.07, 0.18, "triangle");
      } else if (kind === "timer") {
        tone(740, 784, 0.1, 0.055, 0, "sine");
      } else if (kind === "notif") {
        tone(587.33, 587.33, 0.08, 0.045, 0, "sine");
        tone(880, 880, 0.12, 0.05, 0.07, "sine");
      } else {
        tone(500, 380, 0.04, 0.035, 0, "sine");
      }
    } catch {}
  }

  function launchConfetti() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let canvas = document.getElementById("confetti-canvas");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.id = "confetti-canvas";
      document.body.appendChild(canvas);
    }
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    const colors = ["#60A5FA", "#22C57E", "#F5B82E", "#F46CA3", "#8B7CF6"];
    const pieces = Array.from({ length: 55 }, () => ({
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.35,
      vx: (Math.random() - 0.5) * 11,
      vy: -Math.random() * 10 - 3,
      size: 5 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1
    }));
    const step = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.36;
        p.life -= 0.018;
        if (p.life > 0) {
          alive = true;
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size * 0.7);
        }
      });
      if (alive) requestAnimationFrame(step);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    requestAnimationFrame(step);
  }

  const toast = (msg, durationMs = 2600) => {
    const box = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), durationMs);
  };

  // ---------- STATE INIT ----------
  const SUBJECT_META = {
    physics: { label: "⚡ Physics", short: "Physics", colorVar: "--phys" },
    chemistry: { label: "🧪 Chemistry", short: "Chem", colorVar: "--chem" },
    maths: { label: "📐 Maths", short: "Maths", colorVar: "--math" },
    botany: { label: "🌿 Botany", short: "Botany", colorVar: "--botany" },
    zoology: { label: "🧬 Zoology", short: "Zoology", colorVar: "--zoology" }
  };

  function getActiveStream() {
    if (!currentUser) return "all";
    return currentProfile?.stream || state.stream || "jee";
  }

  function getActiveSubjects() {
    const s = getActiveStream();
    if (s === "all") return ["physics", "chemistry", "maths", "botany", "zoology"];
    return s === "neet"
      ? ["physics", "chemistry", "botany", "zoology"]
      : ["physics", "chemistry", "maths"];
  }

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
      ["botany", "zoology"].forEach((subj) => {
        out[cls][subj] = ((window.NEET_BOTANY_ZOOLOGY?.[cls]?.[subj]) || []).map((item, idx) => ({
          id: `${cls}-${subj}-${idx}-${uid()}`,
          name: item.name,
          weightage: item.weightage ?? 3.0,
          priority: item.priority || "medium",
          notes: false,
          dpp: false,
          module: false,
          mock: false,
          totalLectures: 10,
          watchedLectures: 0,
          custom: false
        }));
      });
    });
    return out;
  }

  function backfillWeightages(syllabus) {
    ["11", "12"].forEach((cls) => {
      ["physics", "chemistry", "maths", "botany", "zoology"].forEach((subj) => {
        const refList = subj === "botany" || subj === "zoology"
          ? (window.NEET_BOTANY_ZOOLOGY?.[cls]?.[subj] || [])
          : (window.JEE_SYLLABUS[cls]?.[subj] || []);
        if (!syllabus[cls][subj]) {
          syllabus[cls][subj] = refList.map((item, idx) => ({
            id: `${cls}-${subj}-${idx}-${uid()}`,
            name: typeof item === "string" ? item : item.name,
            weightage: typeof item === "object" && item.weightage != null ? item.weightage : 3.0,
            priority: typeof item === "object" && item.priority ? item.priority : "medium",
            notes: false,
            dpp: false,
            module: false,
            mock: false,
            totalLectures: 10,
            watchedLectures: 0,
            custom: false
          }));
          return;
        }
        const savedList = syllabus[cls][subj] || [];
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
          sfxEnabled: true,
          syllabus: buildDefaultSyllabus(),
          tests: [],
          studyLogs: {},
          todos: [],
          planSettings: { examDate: "", dailyHours: 4, weeklyPlan: [] }
        };
      }
      const parsed = JSON.parse(raw);
      if (!parsed.syllabus) parsed.syllabus = buildDefaultSyllabus();
      else backfillWeightages(parsed.syllabus);
      if (!parsed.tests) parsed.tests = [];
      if (!parsed.studyLogs) parsed.studyLogs = {};
      if (!parsed.todos) parsed.todos = [];
      if (!parsed.planSettings) parsed.planSettings = { examDate: "", dailyHours: 4, weeklyPlan: [] };
      if (parsed.sfxEnabled === undefined) parsed.sfxEnabled = true;
      if (!parsed.theme) parsed.theme = "midnight";
      return parsed;
    } catch {
      return {
        theme: "midnight",
        sfxEnabled: true,
        syllabus: buildDefaultSyllabus(),
        tests: [],
        studyLogs: {},
        planSettings: { examDate: "", dailyHours: 4, weeklyPlan: [] }
      };
    }
  }

  let state = loadState();

  function setSyncPill(mode) {
    const ico = document.getElementById("hdr-sync-ico");
    const txt = document.getElementById("hdr-sync-status");
    if (!ico || !txt) return;
    if (mode === "syncing") {
      ico.textContent = "⏳";
      txt.textContent = "Syncing";
    } else if (mode === "cloud") {
      ico.textContent = "☁️";
      txt.textContent = "Cloud";
    } else {
      ico.textContent = "💾";
      txt.textContent = "Local";
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    updateTopbarStats();
    scheduleCloudSync();
  }

  function scheduleCloudSync() {
    if (!sb || !currentUser) {
      setSyncPill("local");
      return;
    }
    setSyncPill("syncing");
    clearTimeout(syncTimeout);
    syncTimeout = setTimeout(() => syncToCloud(false), 800);
  }

  function getStatsSummary() {
    const todaySec = (state.studyLogs[todayISO()]?.totalSeconds || 0) + timerState.unsavedSec;
    const totalSec = Object.values(state.studyLogs || {}).reduce((acc, l) => acc + (l.totalSeconds || 0), 0) + timerState.unsavedSec;
    return {
      streak: computeStreak(),
      todayMinutes: Math.floor(todaySec / 60),
      totalMinutes: Math.floor(totalSec / 60),
      totalHours: Math.round((totalSec / 3600) * 10) / 10
    };
  }

  async function syncToCloud(showToast) {
    if (!sb || !currentUser) return;
    const { error } = await sb
      .from("user_progress")
      .upsert(
        { user_id: currentUser.id, data: state, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
    if (currentProfile) {
      await sb
        .from("user_profiles")
        .update({ stats_summary: getStatsSummary(), updated_at: new Date().toISOString() })
        .eq("user_id", currentUser.id);
    }
    if (error) {
      setSyncPill("local");
      if (showToast) toast("❌ Cloud sync failed");
    } else {
      setSyncPill("cloud");
      if (showToast) toast("☁️ Progress synced to cloud!");
    }
  }

  async function saveProfileToCloud(user, profile) {
    if (!sb || !user || !profile) return { error: { message: "Not signed in" } };
    const row = {
      user_id: user.id,
      email: user.email,
      full_name: profile.full_name,
      username: profile.username,
      avatar_id: profile.avatar_id || "bolt",
      stream: profile.stream || "jee",
      student_class: profile.student_class,
      schooling_type: profile.student_class === "dropper" ? null : profile.schooling_type,
      coaching_mode: profile.coaching_mode,
      tags: profile.tags || [],
      is_public: profile.is_public !== undefined ? profile.is_public : true,
      stats_summary: getStatsSummary(),
      updated_at: new Date().toISOString()
    };
    const { data, error } = await sb
      .from("user_profiles")
      .upsert(row, { onConflict: "user_id" })
      .select()
      .single();
    if (!error && data) {
      currentProfile = data;
      updateAuthUI();
    }
    return { data, error };
  }

  async function loadFromCloud(user) {
    if (!sb || !user) return;

    const { data: profData } = await sb
      .from("user_profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profData && profData.username) {
      currentProfile = profData;
      updateAuthUI();
    } else {
      openProfileModal(true);
    }

    const { data, error } = await sb
      .from("user_progress")
      .select("data")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!error && data && data.data && data.data.syllabus) {
      state = data.data;
      backfillWeightages(state.syllabus);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      applyTheme(state.theme || "midnight");
      render();
    } else if (!error) {
      await syncToCloud(false);
    }

    await refreshNotifications();
  }

  function getAvatarIcon(avatarId) {
    return (AVATARS.find((a) => a.id === avatarId) || AVATARS[0]).icon;
  }

  function updateAuthUI() {
    const sbAvatar = document.getElementById("sb-avatar");
    const sbName = document.getElementById("sb-name");
    const sbUsername = document.getElementById("sb-username");
    const sbTags = document.getElementById("sb-tags");
    const sbAuthAction = document.getElementById("sb-auth-action");
    const pubToggle = document.getElementById("toggle-public-profile");

    if (currentUser && currentProfile) {
      if (sbAvatar) sbAvatar.textContent = getAvatarIcon(currentProfile.avatar_id);
      if (sbName) sbName.textContent = currentProfile.full_name || "Aspirant";
      if (sbUsername) sbUsername.textContent = `@${currentProfile.username || "user"}`;
      if (sbTags) {
        const tags = Array.isArray(currentProfile.tags) ? currentProfile.tags : [];
        sbTags.innerHTML = tags.map((t) => `<span class="sb-tag-chip">${escapeHTML(t)}</span>`).join("");
      }
      if (sbAuthAction) sbAuthAction.textContent = "🚪 Sign Out";
      if (pubToggle) pubToggle.checked = currentProfile.is_public !== false;
    } else if (currentUser) {
      if (sbAvatar) sbAvatar.textContent = "⚡";
      if (sbName) sbName.textContent = currentUser.email;
      if (sbUsername) sbUsername.textContent = "Complete your profile";
      if (sbTags) sbTags.innerHTML = "";
      if (sbAuthAction) sbAuthAction.textContent = "🚪 Sign Out";
    } else {
      if (sbAvatar) sbAvatar.textContent = "👤";
      if (sbName) sbName.textContent = "Guest Aspirant";
      if (sbUsername) sbUsername.textContent = "Progress not saved to cloud";
      if (sbTags) sbTags.innerHTML = "";
      if (sbAuthAction) sbAuthAction.textContent = "🔐 Log In / Sign Up";
    }
    syncClassVisibility();
  }

  function isClass11Only() {
    return currentProfile && currentProfile.student_class === "11";
  }

  function syncClassVisibility() {
    const hide12 = isClass11Only();
    const tab12 = document.getElementById("nav-tab-12");
    const navEl = document.querySelector(".main-nav");
    const badge = document.getElementById("hdr-stream-badge");
    if (badge) {
      const s = getActiveStream();
      badge.textContent = s === "all" ? "PCMBZ 11+12" : s === "neet" ? "NEET 11+12" : "JEE 11+12";
    }
    if (tab12) tab12.classList.toggle("hidden", hide12);
    if (navEl) navEl.classList.toggle("no-12th", hide12);
    if (hide12 && currentView === "class12") {
      switchNav("dashboard");
    }
    const subjs = getActiveSubjects();
    if (!subjs.includes(currentSubject["11"])) currentSubject["11"] = "physics";
    if (!subjs.includes(currentSubject["12"])) currentSubject["12"] = "physics";
  }

  function showLandingPage(show) {
    const land = document.getElementById("landing-page");
    const shell = document.getElementById("app-shell");
    if (land) land.classList.toggle("hidden", !show);
    if (shell) shell.classList.toggle("hidden", show);
  }

  // ---------- SPACED REPETITION & WEEKLY PLAN HELPERS ----------
  const REV_INTERVALS = [1, 3, 7, 14, 30];

  function addDaysISO(baseISO, days) {
    const d = new Date(baseISO + "T00:00:00");
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function markChapterRevised(chapId) {
    const found = findChapter(chapId);
    if (!found) return;
    const c = found.chap;
    const today = todayISO();
    const count = Number(c.revCount) || 0;
    const interval = c.strength === "weak" ? 1 : REV_INTERVALS[Math.min(count, REV_INTERVALS.length - 1)];
    c.revCount = count + 1;
    c.lastRevised = today;
    c.nextReview = addDaysISO(today, interval);
    playSFX("complete");
    saveState();
    render();
    toast(`🔄 Revised! Next review in ${interval}d (${c.nextReview})`);
  }

  function getDueRevisions() {
    const today = todayISO();
    const classes = isClass11Only() ? ["11"] : ["11", "12"];
    const subjs = getActiveSubjects();
    const due = [];

    classes.forEach((cls) => {
      subjs.forEach((subj) => {
        (state.syllabus[cls]?.[subj] || []).forEach((c) => {
          const started = c.notes || c.dpp || c.module || c.mock || (c.watchedLectures > 0) || (c.revCount > 0);
          if (!started) return;
          if (!c.nextReview || c.nextReview <= today) {
            due.push({ cls, subj, chap: c });
          }
        });
      });
    });

    return due.sort((a, b) => {
      const wA = a.chap.strength === "weak" ? 0 : 1;
      const wB = b.chap.strength === "weak" ? 0 : 1;
      if (wA !== wB) return wA - wB;
      return (Number(b.chap.weightage) || 0) - (Number(a.chap.weightage) || 0);
    });
  }

  let planBuildMode = "test"; // test | custom

  function buildNext7Days() {
    const today = todayISO();
    const weekDates = [];
    for (let i = 0; i < 7; i++) {
      const iso = addDaysISO(today, i);
      const dObj = new Date(iso + "T00:00:00");
      const dayLbl = `${dObj.toLocaleDateString("default", { weekday: "short" })} (${dObj.toLocaleDateString("default", { month: "short", day: "numeric" })})`;
      weekDates.push({ iso, day: dayLbl, tasks: [] });
    }
    return weekDates;
  }

  function createPlanFromTest(testId, dailyHours) {
    const hrs = Math.max(1, Math.min(16, Number(dailyHours) || 4));
    const today = todayISO();
    const test = (state.tests || []).find((t) => t.id === testId);
    if (!test) {
      toast("Please select a scheduled test first");
      return;
    }

    const weekDates = buildNext7Days();
    const daysUntil = Math.max(0, Math.round((new Date(test.date + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000));
    const testDayIdx = weekDates.findIndex((wd) => wd.iso === test.date);

    if (testDayIdx !== -1) {
      weekDates[testDayIdx].tasks.push({
        id: uid(),
        chapId: null,
        title: `📝 TEST DAY: ${test.name}`,
        tag: test.type || "Test",
        done: false
      });
    }

    const chaps = Array.isArray(test.chapters) ? test.chapters : [];
    // If more than 3 days remain, reserve final day(s) before test for revision
    const hasRevisionWindow = daysUntil > 3;
    const prepSpan = testDayIdx !== -1
      ? Math.max(1, hasRevisionWindow ? testDayIdx - 1 : testDayIdx)
      : (hasRevisionWindow ? 5 : 7);

    chaps.forEach((tc, idx) => {
      const dayIdx = idx % prepSpan;
      weekDates[dayIdx].tasks.push({
        id: uid(),
        chapId: tc.id,
        title: tc.name,
        tag: `For ${test.name}`,
        done: false
      });
    });

    if (hasRevisionWindow) {
      const revIdx = testDayIdx !== -1 ? Math.max(0, testDayIdx - 1) : 5;
      weekDates[revIdx].tasks.push({
        id: uid(),
        chapId: null,
        title: `🔄 Revision: ${test.name} (${chaps.length ? chaps.length + " chapters" : "Full Syllabus"})`,
        tag: "Revision",
        done: false
      });
      if (testDayIdx === -1) {
        weekDates[6].tasks.push({
          id: uid(),
          chapId: null,
          title: `🔄 Final Revision & Formula Recall (${test.name})`,
          tag: "Revision",
          done: false
        });
      }
    }

    if (!state.planSettings) state.planSettings = {};
    state.planSettings.mode = "test";
    state.planSettings.selectedTestId = testId;
    state.planSettings.dailyHours = hrs;
    state.planSettings.weeklyPlan = weekDates;
    saveState();
    playSFX("complete");
    render();
    toast(`🗓️ Study plan created for ${test.name}!`);
  }

  function initCustomWeeklyPlan(dailyHours) {
    const hrs = Math.max(1, Math.min(16, Number(dailyHours) || 4));
    if (!state.planSettings) state.planSettings = {};
    state.planSettings.mode = "custom";
    state.planSettings.dailyHours = hrs;
    state.planSettings.weeklyPlan = buildNext7Days();
    saveState();
    playSFX("check");
    render();
    toast("✏️ Custom 7-day plan created! Add chapters to any day below.");
  }

  function addCustomTaskToPlanDay(dayIdx, chapId) {
    const plan = state.planSettings?.weeklyPlan;
    if (!plan || !plan[dayIdx]) return;
    const found = findChapter(chapId);
    if (!found) return;
    plan[dayIdx].tasks.push({
      id: uid(),
      chapId: found.chap.id,
      title: `${found.chap.name} (${found.cls}th ${SUBJECT_META[found.subj].short})`,
      tag: "Custom",
      done: false
    });
    saveState();
    playSFX("check");
    render();
  }

  function deleteWeeklyPlan() {
    if (!state.planSettings) state.planSettings = {};
    state.planSettings.weeklyPlan = [];
    saveState();
    playSFX("uncheck");
    render();
    toast("🗑️ Weekly study plan deleted");
  }

  // ---------- UI / ROUTER STATE ----------
  let currentView = "dashboard"; // dashboard | class11 | class12 | calendar | timer | leaderboard | todos
  let currentSubject = { "11": "physics", "12": "physics" };
  let todoFilter = "all"; // all | pending | done | high
  let leaderboardTab = "friends"; // friends | global
  let lbRows = [];
  let lbLoading = false;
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
        playSFX("complete");
        launchConfetti();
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
    const subjs = getActiveSubjects();
    const out = {};
    let sum = 0;
    subjs.forEach((s) => {
      out[s] = getSubjectStats(cls, s);
      sum += out[s].overallPct;
    });
    out.overall = Math.round(sum / subjs.length);
    return out;
  }

  function isoOffset(daysAgo) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function getDayStudySec(iso) {
    const base = state.studyLogs[iso]?.totalSeconds || 0;
    return iso === todayISO() ? base + timerState.unsavedSec : base;
  }

  function computeStreak() {
    const todaySec = getDayStudySec(todayISO());
    const yestSec = getDayStudySec(isoOffset(1));

    // Gentler streak restore: missed yesterday, but studied 90m+ (45m today + 45m restore) today
    if (yestSec < STREAK_MIN_SEC && todaySec >= STREAK_RESTORE_SEC) {
      let restored = 2; // counts today + restored missed day
      for (let i = 2; i < 3650; i++) {
        if (getDayStudySec(isoOffset(i)) >= STREAK_MIN_SEC) restored++;
        else break;
      }
      return restored;
    }

    let streak = 0;
    let startOffset = todaySec >= STREAK_MIN_SEC ? 0 : 1;
    for (let i = startOffset; i < 3650; i++) {
      if (getDayStudySec(isoOffset(i)) >= STREAK_MIN_SEC) streak++;
      else break;
    }
    return streak;
  }

  function getStreakRestoreInfo() {
    const todaySec = getDayStudySec(todayISO());
    const yestSec = getDayStudySec(isoOffset(1));
    if (yestSec >= STREAK_MIN_SEC || todaySec >= STREAK_RESTORE_SEC) return { canRestore: false };
    let prior = 0;
    for (let i = 2; i < 3650; i++) {
      if (getDayStudySec(isoOffset(i)) >= STREAK_MIN_SEC) prior++;
      else break;
    }
    if (prior === 0) return { canRestore: false };
    const remMin = Math.ceil((STREAK_RESTORE_SEC - todaySec) / 60);
    return { canRestore: true, priorStreak: prior, remainingMin: remMin };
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
    } else if (currentView === "leaderboard") {
      main.innerHTML = renderLeaderboard();
    } else if (currentView === "todos") {
      main.innerHTML = renderTodos();
    }
    main.classList.remove("view-enter");
    void main.offsetWidth;
    main.classList.add("view-enter");
    bindDynamicEvents();
    updateTopbarStats();
  }

  function renderDashboard() {
    const s11 = getClassStats("11");
    const s12 = getClassStats("12");
    const only11 = isClass11Only();
    const totalOverall = only11 ? s11.overall : Math.round((s11.overall + s12.overall) / 2);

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

    const subjs = getActiveSubjects();
    const renderClassSubjRows = (cls, classStats) =>
      subjs.map((s) => {
        const meta = SUBJECT_META[s];
        return renderSubjRow(cls, s, meta.label, meta.colorVar, classStats[s]);
      }).join("");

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
            <div style="font-size:0.72rem;font-weight:600;letter-spacing:0.05em;color:var(--ink-muted);text-transform:uppercase;">Overall ${getActiveStream() === "all" ? "PCMBZ" : getActiveStream().toUpperCase()} Readiness</div>
            <div style="font-size:1.35rem;font-weight:800;margin:2px 0 4px;">${totalOverall}% Complete</div>
            <div style="font-size:0.8rem;color:var(--ink-muted);">${only11 ? `Class 11th: <strong>${s11.overall}%</strong>` : `11th: <strong>${s11.overall}%</strong> &nbsp;•&nbsp; 12th: <strong>${s12.overall}%</strong>`}</div>
          </div>
        </div>

        <div class="subj-summary" style="grid-template-columns:1fr 1fr;margin-bottom:0;">
          <div class="stat-box">
            <div class="label">Class 11th</div>
            <div class="val">${s11.overall}%</div>
          </div>
          ${only11 ? "" : `
          <div class="stat-box">
            <div class="label">Class 12th</div>
            <div class="val">${s12.overall}%</div>
          </div>`}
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
          ${renderClassSubjRows("11", s11)}
        </div>

        ${only11 ? "" : `
        <div class="card">
          <div class="card-title">
            <span>⚡ Class 12th Syllabus</span>
            <button class="btn-sm" data-nav-jump="class12">Open 12th →</button>
          </div>
          ${renderClassSubjRows("12", s12)}
        </div>`}
      </div>

      ${(() => {
        const dueRevs = getDueRevisions();
        const ps = state.planSettings || { dailyHours: 4, weeklyPlan: [] };
        const minHours = Number(ps.dailyHours) || 4;
        const upcomingTests = (state.tests || [])
          .filter((t) => !t.done && t.date >= today)
          .sort((a, b) => a.date.localeCompare(b.date));

        const allChapOpts = [];
        (isClass11Only() ? ["11"] : ["11", "12"]).forEach((cls) => {
          getActiveSubjects().forEach((subj) => {
            (state.syllabus[cls]?.[subj] || []).forEach((c) => {
              allChapOpts.push(`<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)} (${cls}th ${SUBJECT_META[subj].short})</option>`);
            });
          });
        });

        return `
          <div class="grid-2" style="margin-top:16px;">
            <div class="card">
              <div class="card-title">
                <span>🔄 Revision Queue (${dueRevs.length} due)</span>
                <span class="test-meta">Spaced: 1d → 3d → 7d → 14d</span>
              </div>
              ${dueRevs.length === 0
                ? `<p style="color:var(--ink-muted);font-size:0.86rem;">No chapters due for revision right now! Start a chapter or mark chapters Weak/Medium to schedule spaced reviews.</p>`
                : `<div class="test-list" style="max-height:280px;">
                    ${dueRevs.slice(0, 8).map((item) => `
                      <div class="test-item">
                        <div>
                          <strong>${escapeHTML(item.chap.name)}</strong>
                          <div class="test-meta">${item.cls}th ${SUBJECT_META[item.subj].short} • ${item.chap.strength === "weak" ? "🔴 Weak" : "⚡ Due"} • Rev ${item.chap.revCount || 0}×</div>
                        </div>
                        <button class="btn-primary" style="padding:5px 11px;font-size:0.76rem;white-space:nowrap;" data-revise-chap="${item.chap.id}">✓ Revised</button>
                      </div>
                    `).join("")}
                  </div>`
              }
            </div>

            <div class="card">
              <div class="card-title">
                <span>🗓️ Personal Weekly Study Plan</span>
                <div style="display:flex;gap:6px;align-items:center;">
                  <div class="stats-tabs">
                    <button type="button" class="btn-sm ${planBuildMode === "test" ? "btn-yellow" : ""}" data-plan-mode="test">From Test</button>
                    <button type="button" class="btn-sm ${planBuildMode === "custom" ? "btn-yellow" : ""}" data-plan-mode="custom">Custom</button>
                  </div>
                  ${(ps.weeklyPlan && ps.weeklyPlan.length > 0)
                    ? `<button type="button" class="btn-sm" id="btn-delete-plan" title="Delete current study plan" style="color:var(--danger);">🗑️</button>`
                    : ""
                  }
                </div>
              </div>

              ${planBuildMode === "test"
                ? `<form id="weekly-plan-test-form" style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;">
                    <label style="flex:1;min-width:160px;font-size:0.74rem;color:var(--ink-muted);font-weight:600;">
                      Select Scheduled Test
                      <select id="plan-test-select" class="filter-select" style="width:100%;margin-top:3px;">
                        ${upcomingTests.length === 0
                          ? `<option value="">No upcoming tests — add one in 📅 Tests</option>`
                          : upcomingTests.map((t) => `<option value="${escapeHTML(t.id)}" ${ps.selectedTestId === t.id ? "selected" : ""}>${escapeHTML(t.name)} (${t.date})</option>`).join("")
                        }
                      </select>
                    </label>
                    <label style="width:110px;font-size:0.74rem;color:var(--ink-muted);font-weight:600;">
                      Min Hours/Day
                      <input type="number" id="plan-daily-hours" min="1" max="16" value="${minHours}" style="width:100%;margin-top:3px;padding:7px 9px;border:1px solid var(--border-strong);border-radius:8px;background:var(--surface-alt);color:var(--ink);" />
                    </label>
                    <button type="submit" class="btn-primary" style="padding:8px 14px;" ${upcomingTests.length === 0 ? "disabled" : ""}>✨ Build Plan</button>
                  </form>`
                : `<form id="weekly-plan-custom-form" style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;">
                    <label style="width:130px;font-size:0.74rem;color:var(--ink-muted);font-weight:600;">
                      Min Hours / Day
                      <input type="number" id="plan-custom-hours" min="1" max="16" value="${minHours}" style="width:100%;margin-top:3px;padding:7px 9px;border:1px solid var(--border-strong);border-radius:8px;background:var(--surface-alt);color:var(--ink);" />
                    </label>
                    <button type="submit" class="btn-primary" style="padding:8px 14px;">✏️ Start / Reset Custom Plan</button>
                  </form>`
              }

              ${(planBuildMode === "custom" && ps.weeklyPlan && ps.weeklyPlan.length > 0)
                ? `<form id="plan-add-chap-form" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
                    <select id="plan-add-day" class="filter-select" style="min-width:130px;">
                      ${ps.weeklyPlan.map((d, i) => `<option value="${i}">${d.day}</option>`).join("")}
                    </select>
                    <select id="plan-add-chap" class="filter-select" style="flex:1;min-width:160px;">
                      ${allChapOpts.join("")}
                    </select>
                    <button type="submit" class="btn-secondary" style="padding:7px 12px;">+ Add Chapter</button>
                  </form>`
                : ""
              }

              ${(!ps.weeklyPlan || ps.weeklyPlan.length === 0)
                ? `<p style="color:var(--ink-muted);font-size:0.84rem;margin-top:12px;">Choose a scheduled test (auto-adds revision if &gt;3 days away) or switch to <strong>Custom</strong> to assign your own chapters per day.</p>`
                : `<div class="plan-grid">
                    ${ps.weeklyPlan.map((d, dIdx) => {
                      const loggedSec = d.iso ? getDayStudySec(d.iso) : 0;
                      const loggedHrs = Math.round((loggedSec / 3600) * 10) / 10;
                      const isFuture = d.iso && d.iso > today;
                      const met = !isFuture && loggedSec >= minHours * 3600;
                      const missed = !isFuture && !met;
                      const cardCls = met ? "goal-met" : missed ? "goal-missed" : "";
                      const pill = met
                        ? `<span class="plan-status-pill met">✅ ${loggedHrs}/${minHours}h</span>`
                        : missed
                          ? `<span class="plan-status-pill missed">🔴 ${loggedHrs}/${minHours}h</span>`
                          : `<span class="test-meta">Goal ${minHours}h</span>`;

                      return `
                        <div class="plan-day-card ${cardCls}">
                          <div class="plan-day-head"><span>${d.day}</span>${pill}</div>
                          ${d.tasks.length === 0
                            ? `<span style="font-size:0.74rem;color:var(--ink-muted);">No chapters added yet.</span>`
                            : d.tasks.map((t, tIdx) => `
                                <label class="plan-task-row ${t.done ? "done" : ""}">
                                  <input type="checkbox" data-plan-day="${dIdx}" data-plan-task="${tIdx}" ${t.done ? "checked" : ""} style="margin-top:3px;accent-color:var(--accent);" />
                                  <span>${escapeHTML(t.title)} <strong>(${escapeHTML(t.tag)})</strong></span>
                                </label>
                              `).join("")
                          }
                        </div>
                      `;
                    }).join("")}
                  </div>`
              }
            </div>
          </div>
        `;
      })()}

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
    const activeSubjs = getActiveSubjects();
    if (!activeSubjs.includes(currentSubject[cls])) currentSubject[cls] = "physics";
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
        <div class="subject-pills ${activeSubjs.length === 5 ? "pcmbz-5" : activeSubjs.length === 4 ? "neet-4" : ""}">
          ${activeSubjs.map((s) => `
            <button class="subj-pill ${subj === s ? "active" : ""}" data-cls="${cls}" data-subj="${s}">${SUBJECT_META[s].label}</button>
          `).join("")}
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
                          ? `<span class="weight-badge ${c.priority || "medium"}" title="Estimated weightage">${c.priority === "high" ? "🔥" : c.priority === "medium" ? "⚡" : "•"} ${c.weightage}%</span>`
                          : `<span class="weight-badge low">Custom</span>`
                        }
                        <button type="button" class="strength-btn ${c.strength || "medium"}" data-cycle-strength="${c.id}" title="Click to toggle Weak / Medium / Strong">${c.strength === "weak" ? "🔴 Weak" : c.strength === "strong" ? "🟢 Strong" : "🟡 Medium"}</button>
                        <button type="button" class="btn-sm" style="padding:2px 8px;font-size:0.68rem;" data-revise-chap="${c.id}" title="Log spaced revision">🔄 Rev ${c.revCount || 0}×</button>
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
        ...getActiveSubjects().map((k) => ({ key: k, label: SUBJECT_META[k].short, color: `var(${SUBJECT_META[k].colorVar})` })),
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
              ${getActiveSubjects().map((k) => `
                <option value="${k}" ${timerState.subject === k ? "selected" : ""}>${SUBJECT_META[k].label}</option>
              `).join("")}
              <option value="general" ${timerState.subject === "general" ? "selected" : ""}>🎯 Mock / General</option>
            </select>
          </div>

          <div class="timer-mode-switch">
            <button class="mode-btn ${timerState.mode === "stopwatch" ? "active" : ""}" data-timer-mode="stopwatch">Stopwatch</button>
            <button class="mode-btn ${timerState.mode === "pomo25" ? "active" : ""}" data-timer-mode="pomo25">Pomodoro 25m</button>
            <button class="mode-btn ${timerState.mode === "pomo50" ? "active" : ""}" data-timer-mode="pomo50">Deep Focus 50m</button>
          </div>

          <div id="live-timer-display" class="timer-display ${timerState.running ? "is-running" : ""}">${getTimerDisplayString()}</div>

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
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <div class="stats-tabs">
                ${["day", "week", "month", "year"].map((r) => `
                  <button class="btn-sm ${statsRange === r ? "btn-yellow" : ""}" data-stats-range="${r}">${r.toUpperCase()}</button>
                `).join("")}
              </div>
              <button class="btn-sm" id="btn-weekly-summary" title="Export or share weekly progress">📤 Weekly Report</button>
            </div>
          </div>

          <div class="subj-summary" style="margin-bottom:14px;grid-template-columns:1fr 1fr;">
            <div class="stat-box">
              <div class="label">${rangeSubtitle}</div>
              <div class="val">${formatShortTime(rangeTotalSec)}</div>
            </div>
            <div class="stat-box">
              <div class="label">Streak (40m/day)</div>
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
      for (const subj of ["physics", "chemistry", "maths", "botany", "zoology"]) {
        const idx = (state.syllabus[cls][subj] || []).findIndex((c) => c.id === id);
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
          const allDone = found.chap.notes && found.chap.dpp && found.chap.module && found.chap.mock && found.chap.totalLectures > 0 && found.chap.watchedLectures >= found.chap.totalLectures;
          playSFX(allDone ? "complete" : (chk.checked ? "check" : "uncheck"));
          if (allDone) launchConfetti();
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
        const hit100 = total > 0 && next >= total;
        playSFX(hit100 ? "complete" : (delta > 0 ? "check" : "uncheck"));
        if (hit100 && delta > 0) launchConfetti();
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
        renderTestChapterPicker("");
        document.getElementById("test-modal").classList.remove("hidden");
      });
    }

    document.querySelectorAll("[data-cal-date]").forEach((cell) => {
      cell.addEventListener("click", () => {
        document.getElementById("test-date-input").value = cell.dataset.calDate;
        renderTestChapterPicker("");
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
    if (startBtn) startBtn.addEventListener("click", () => { playSFX("timer"); startTimer(); });
    if (pauseBtn) pauseBtn.addEventListener("click", () => { playSFX("timer"); pauseTimer(); });
    if (resetBtn) resetBtn.addEventListener("click", () => { playSFX("check"); resetTimer(); toast("⏱️ Session saved to stats!"); });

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

    document.querySelectorAll("[data-lb-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        leaderboardTab = btn.dataset.lbTab;
        loadLeaderboardData();
      });
    });

    // To-Do List events
    const todoForm = document.getElementById("todo-add-form");
    if (todoForm) {
      todoForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = document.getElementById("todo-title-input").value.trim();
        if (!title) return;
        if (!state.todos) state.todos = [];
        state.todos.push({
          id: uid(),
          title,
          subj: document.getElementById("todo-subj-input").value,
          priority: document.getElementById("todo-prio-input").value,
          due: document.getElementById("todo-due-input").value,
          done: false
        });
        playSFX("check");
        saveState();
        render();
      });
    }
    const todoPresets = [
      { title: "Solve 30 PYQs", subj: "physics", prio: "high" },
      { title: "Revise Formula Sheet", subj: "chemistry", prio: "medium" },
      { title: "Analyze Last Mock Test", subj: "general", prio: "high" },
      { title: "NCERT Line-by-Line Reading", subj: "chemistry", prio: "medium" }
    ];
    document.querySelectorAll("[data-todo-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = todoPresets[Number(btn.dataset.todoPreset)];
        if (!p) return;
        if (!state.todos) state.todos = [];
        state.todos.push({
          id: uid(),
          title: p.title,
          subj: p.subj,
          priority: p.prio,
          due: todayISO(),
          done: false
        });
        playSFX("check");
        saveState();
        render();
      });
    });
    document.querySelectorAll("[data-todo-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        todoFilter = btn.dataset.todoFilter;
        playSFX("tap");
        render();
      });
    });
    document.querySelectorAll("[data-toggle-todo]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const item = (state.todos || []).find((x) => x.id === chk.dataset.toggleTodo);
        if (item) {
          item.done = chk.checked;
          const allDone = state.todos.length > 0 && state.todos.every((x) => x.done);
          playSFX(allDone ? "complete" : (chk.checked ? "check" : "uncheck"));
          if (allDone) launchConfetti();
          saveState();
          render();
        }
      });
    });
    document.querySelectorAll("[data-del-todo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.todos = (state.todos || []).filter((x) => x.id !== btn.dataset.delTodo);
        playSFX("uncheck");
        saveState();
        render();
      });
    });
    const clearTodosBtn = document.getElementById("btn-clear-done-todos");
    if (clearTodosBtn) {
      clearTodosBtn.addEventListener("click", () => {
        state.todos = (state.todos || []).filter((x) => !x.done);
        playSFX("uncheck");
        saveState();
        render();
        toast("🧹 Cleared completed tasks");
      });
    }

    const weeklyBtn = document.getElementById("btn-weekly-summary");
    if (weeklyBtn) weeklyBtn.addEventListener("click", openWeeklyReportModal);

    // Spaced Revision & Chapter Strength events
    document.querySelectorAll("[data-revise-chap]").forEach((btn) => {
      btn.addEventListener("click", () => markChapterRevised(btn.dataset.reviseChap));
    });
    document.querySelectorAll("[data-cycle-strength]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = findChapter(btn.dataset.cycleStrength);
        if (!found) return;
        const order = ["medium", "weak", "strong"];
        const cur = found.chap.strength || "medium";
        found.chap.strength = order[(order.indexOf(cur) + 1) % order.length];
        playSFX("tap");
        saveState();
        render();
      });
    });

    // Weekly Plan events (From Test, Custom, Delete Warning)
    document.querySelectorAll("[data-plan-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        planBuildMode = btn.dataset.planMode;
        playSFX("tap");
        render();
      });
    });
    const planTestForm = document.getElementById("weekly-plan-test-form");
    if (planTestForm) {
      planTestForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const testId = document.getElementById("plan-test-select").value;
        const hrs = document.getElementById("plan-daily-hours").value;
        createPlanFromTest(testId, hrs);
      });
    }
    const planCustomForm = document.getElementById("weekly-plan-custom-form");
    if (planCustomForm) {
      planCustomForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const hrs = document.getElementById("plan-custom-hours").value;
        initCustomWeeklyPlan(hrs);
      });
    }
    const planAddChapForm = document.getElementById("plan-add-chap-form");
    if (planAddChapForm) {
      planAddChapForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const dayIdx = Number(document.getElementById("plan-add-day").value);
        const chapId = document.getElementById("plan-add-chap").value;
        addCustomTaskToPlanDay(dayIdx, chapId);
      });
    }
    const delPlanBtn = document.getElementById("btn-delete-plan");
    if (delPlanBtn) {
      delPlanBtn.addEventListener("click", () => {
        playSFX("tap");
        document.getElementById("delete-plan-modal").classList.remove("hidden");
      });
    }
    document.querySelectorAll("[data-plan-day]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const dIdx = Number(chk.dataset.planDay);
        const tIdx = Number(chk.dataset.planTask);
        const t = state.planSettings?.weeklyPlan?.[dIdx]?.tasks?.[tIdx];
        if (t) {
          t.done = chk.checked;
          playSFX(chk.checked ? "check" : "uncheck");
          saveState();
          render();
        }
      });
    });
  }

  async function loadLeaderboardData() {
    lbLoading = true;
    render();
    if (!sb) {
      lbRows = [];
      lbLoading = false;
      render();
      return;
    }

    let profiles = [];
    if (leaderboardTab === "friends") {
      if (!currentUser) {
        lbRows = [];
        lbLoading = false;
        render();
        return;
      }
      const { data: fRows } = await sb
        .from("friendships")
        .select("requester_id, receiver_id")
        .eq("status", "accepted")
        .or(`requester_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`);

      const ids = new Set([currentUser.id]);
      (fRows || []).forEach((r) => {
        ids.add(r.requester_id);
        ids.add(r.receiver_id);
      });

      const { data: profs } = await sb
        .from("user_profiles")
        .select("user_id, full_name, username, avatar_id, is_public, stats_summary")
        .in("user_id", Array.from(ids));
      profiles = profs || [];
    } else {
      const { data: profs } = await sb
        .from("user_profiles")
        .select("user_id, full_name, username, avatar_id, is_public, stats_summary")
        .eq("is_public", true)
        .limit(200);
      profiles = profs || [];
    }

    lbRows = profiles
      .map((p) => {
        const isMe = currentUser && p.user_id === currentUser.id;
        const st = isMe ? getStatsSummary() : (p.stats_summary || { streak: 0, todayMinutes: 0, totalMinutes: 0, totalHours: 0 });
        return { ...p, isMe, st };
      })
      .filter((r) => {
        if (leaderboardTab === "friends") return true;
        const mins = r.st.totalMinutes ?? Math.round((r.st.totalHours || 0) * 60);
        return mins >= 40 || (r.st.todayMinutes || 0) >= 40 || (r.st.streak || 0) >= 1;
      })
      .sort((a, b) => {
        if ((b.st.streak || 0) !== (a.st.streak || 0)) return (b.st.streak || 0) - (a.st.streak || 0);
        const bMin = b.st.totalMinutes ?? Math.round((b.st.totalHours || 0) * 60);
        const aMin = a.st.totalMinutes ?? Math.round((a.st.totalHours || 0) * 60);
        if (bMin !== aMin) return bMin - aMin;
        return (b.st.todayMinutes || 0) - (a.st.todayMinutes || 0);
      })
      .slice(0, 50);

    lbLoading = false;
    render();
  }

  function renderTodos() {
    const todos = state.todos || [];
    const doneCount = todos.filter((t) => t.done).length;
    const pct = todos.length ? Math.round((doneCount / todos.length) * 100) : 0;
    const today = todayISO();

    const filtered = todos
      .filter((t) => {
        if (todoFilter === "pending") return !t.done;
        if (todoFilter === "done") return t.done;
        if (todoFilter === "high") return t.priority === "high" && !t.done;
        return true;
      })
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        const pOrder = { high: 0, medium: 1, low: 2 };
        return (pOrder[a.priority] ?? 1) - (pOrder[b.priority] ?? 1);
      });

    const presets = [
      { title: "Solve 30 PYQs", subj: "physics", prio: "high" },
      { title: "Revise Formula Sheet", subj: "chemistry", prio: "medium" },
      { title: "Analyze Last Mock Test", subj: "general", prio: "high" },
      { title: "NCERT Line-by-Line Reading", subj: "chemistry", prio: "medium" }
    ];

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-title">
          <span>✅ Daily To-Do & Targets</span>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="test-meta">${doneCount} / ${todos.length} done (${pct}%)</span>
            ${doneCount > 0 ? `<button type="button" class="btn-sm" id="btn-clear-done-todos">🧹 Clear Done</button>` : ""}
          </div>
        </div>
        <div class="progress-track" style="margin-bottom:14px;">
          <div class="progress-fill ${pct === 100 ? "high" : ""}" style="width:${pct}%;"></div>
        </div>

        <form id="todo-add-form" class="todo-add-grid">
          <input type="text" id="todo-title-input" class="search-input" placeholder="What needs to get done today?" required />
          <select id="todo-subj-input" class="filter-select">
            ${getActiveSubjects().map((s) => `<option value="${s}">${SUBJECT_META[s].short}</option>`).join("")}
            <option value="general">General</option>
          </select>
          <select id="todo-prio-input" class="filter-select">
            <option value="high">🔥 High</option>
            <option value="medium" selected>⚡ Medium</option>
            <option value="low">• Low</option>
          </select>
          <input type="date" id="todo-due-input" class="filter-select" value="${today}" />
          <button type="submit" class="btn-primary">+ Add Task</button>
        </form>

        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center;">
          <span class="test-meta">Quick Add:</span>
          ${presets.map((p, i) => `
            <button type="button" class="btn-sm" data-todo-preset="${i}">+ ${p.title}</button>
          `).join("")}
        </div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>📋 Tasks (${filtered.length})</span>
          <div class="stats-tabs">
            ${[
              { id: "all", lbl: "All" },
              { id: "pending", lbl: "Pending" },
              { id: "high", lbl: "🔥 High" },
              { id: "done", lbl: "Done" }
            ].map((f) => `
              <button type="button" class="btn-sm ${todoFilter === f.id ? "btn-yellow" : ""}" data-todo-filter="${f.id}">${f.lbl}</button>
            `).join("")}
          </div>
        </div>

        ${filtered.length === 0
          ? `<p style="color:var(--ink-muted);font-size:0.86rem;">No tasks here yet. Add a study target above or use Quick Add!</p>`
          : `<div class="chapter-list">
              ${filtered.map((t) => {
                const subjMeta = SUBJECT_META[t.subj] || { short: "General", colorVar: "--accent" };
                const dueTag = !t.due ? "" : t.due === today ? "Today" : t.due < today && !t.done ? `Overdue (${t.due})` : t.due;
                return `
                  <div class="todo-item ${t.done ? "is-done" : ""}">
                    <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;flex:1;">
                      <input type="checkbox" data-toggle-todo="${t.id}" ${t.done ? "checked" : ""} style="margin-top:4px;width:16px;height:16px;accent-color:var(--accent);" />
                      <div>
                        <div class="todo-title">${escapeHTML(t.title)}</div>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;align-items:center;">
                          <span class="prio-badge ${t.priority}">${t.priority === "high" ? "🔥 High" : t.priority === "low" ? "• Low" : "⚡ Med"}</span>
                          <span class="test-meta" style="color:var(${subjMeta.colorVar});">● ${subjMeta.short}</span>
                          ${dueTag ? `<span class="test-meta">📅 ${dueTag}</span>` : ""}
                        </div>
                      </div>
                    </label>
                    <button type="button" class="chap-del-btn" data-del-todo="${t.id}" title="Delete task">🗑️</button>
                  </div>
                `;
              }).join("")}
            </div>`
        }
      </div>
    `;
  }

  function renderLeaderboard() {
    return `
      <div class="card">
        <div class="card-title">
          <span>🏆 Leaderboard</span>
          <div class="stats-tabs">
            <button class="btn-sm ${leaderboardTab === "friends" ? "btn-yellow" : ""}" data-lb-tab="friends">👥 Friends</button>
            <button class="btn-sm ${leaderboardTab === "global" ? "btn-yellow" : ""}" data-lb-tab="global">🌍 Global</button>
          </div>
        </div>
        <p class="modal-desc">Top 50 ranked by study time & 40-min daily streak 🔥 (40 min minimum study time to join Global).</p>

        ${lbLoading
          ? `<p class="modal-desc">Loading rankings...</p>`
          : (leaderboardTab === "friends" && !currentUser)
            ? `<p class="modal-desc">Log in to compare your streak and study time with friends!</p>`
            : lbRows.length === 0
              ? `<p class="modal-desc">No ranked users yet. Keep studying 40+ min/day to climb!</p>`
              : `<div class="chapter-list">
                  ${lbRows.map((r, i) => {
                    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
                    return `
                      <div class="lb-row ${r.isMe ? "is-me" : ""}">
                        <div style="display:flex;align-items:center;gap:12px;">
                          <span class="lb-rank">${medal}</span>
                          <div class="avatar-circle" style="width:36px;height:36px;font-size:1.1rem;">${getAvatarIcon(r.avatar_id)}</div>
                          <div>
                            <strong>${escapeHTML(r.full_name || "Aspirant")} ${r.isMe ? "(You)" : ""}</strong>
                            <div class="test-meta">@${escapeHTML(r.username || "user")}</div>
                          </div>
                        </div>
                        <div style="text-align:right;font-variant-numeric:tabular-nums;">
                          <div style="font-weight:700;color:var(--orange);">🔥 ${r.st.streak || 0}d</div>
                          <div class="test-meta">${r.st.todayMinutes || 0}m today • ${r.st.totalHours || 0}h total</div>
                        </div>
                      </div>
                    `;
                  }).join("")}
                </div>`
        }
      </div>
    `;
  }

  // ---------- GLOBAL NAVIGATION & MODALS ----------
  function switchNav(view) {
    playSFX("tap");
    currentView = view;
    document.querySelectorAll(".nav-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.view === view);
    });
    if (view === "leaderboard") {
      loadLeaderboardData();
      return;
    }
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

  function openProfileModal(isMandatory = false) {
    const titleEl = document.getElementById("profile-modal-title");
    const closeBtn = document.getElementById("btn-close-profile");
    const nameInp = document.getElementById("prof-name");
    const userInp = document.getElementById("prof-username");
    const classSel = document.getElementById("prof-class");
    const schoolWrap = document.getElementById("prof-schooling-wrap");
    const schoolSel = document.getElementById("prof-schooling");
    const streamSel = document.getElementById("prof-stream");
    const coachSel = document.getElementById("prof-coaching");

    if (closeBtn) closeBtn.classList.toggle("hidden", isMandatory);

    if (currentProfile) {
      if (titleEl) titleEl.textContent = "👤 Profile & Academics";
      nameInp.value = currentProfile.full_name || "";
      userInp.value = currentProfile.username || "";
      selectedAvatar = currentProfile.avatar_id || "bolt";
      selectedTags = Array.isArray(currentProfile.tags) && currentProfile.tags.length ? [...currentProfile.tags] : ["JEE Aspirant"];
      classSel.value = currentProfile.student_class || "11";
      if (currentProfile.schooling_type) schoolSel.value = currentProfile.schooling_type;
      if (streamSel) streamSel.value = currentProfile.stream || "jee";
      coachSel.value = currentProfile.coaching_mode || "online";
    } else {
      if (titleEl) titleEl.textContent = "🎓 Set Up Your Profile";
      nameInp.value = currentUser?.user_metadata?.full_name || "";
      userInp.value = "";
      selectedAvatar = "bolt";
      selectedTags = ["JEE Aspirant"];
      classSel.value = "11";
      schoolSel.value = "school_going";
      if (streamSel) streamSel.value = "jee";
      coachSel.value = "online";
    }

    schoolWrap.classList.toggle("hidden", classSel.value === "dropper");
    renderAvatarAndTagPickers();
    document.getElementById("prof-msg").classList.add("hidden");
    document.getElementById("profile-modal").classList.remove("hidden");
  }

  function renderAvatarAndTagPickers() {
    const avBox = document.getElementById("avatar-picker");
    if (avBox) {
      avBox.innerHTML = AVATARS.map((a) => `
        <button type="button" class="avatar-opt ${selectedAvatar === a.id ? "active" : ""}" data-pick-avatar="${a.id}">${a.icon}</button>
      `).join("");
      avBox.querySelectorAll("[data-pick-avatar]").forEach((b) => {
        b.addEventListener("click", () => {
          selectedAvatar = b.dataset.pickAvatar;
          renderAvatarAndTagPickers();
        });
      });
    }

    const tagBox = document.getElementById("tag-picker");
    if (tagBox) {
      tagBox.innerHTML = PROFILE_TAGS.map((t) => `
        <button type="button" class="tag-opt ${selectedTags.includes(t) ? "active" : ""}" data-pick-tag="${t}">${t}</button>
      `).join("");
      tagBox.querySelectorAll("[data-pick-tag]").forEach((b) => {
        b.addEventListener("click", () => {
          const tag = b.dataset.pickTag;
          if (selectedTags.includes(tag)) {
            if (selectedTags.length > 1) selectedTags = selectedTags.filter((x) => x !== tag);
          } else if (selectedTags.length < 3) {
            selectedTags.push(tag);
          } else {
            toast("You can pick up to 3 tags");
          }
          renderAvatarAndTagPickers();
        });
      });
    }
  }

  async function refreshNotifications() {
    incomingRequests = [];
    if (sb && currentUser) {
      const { data: reqs } = await sb
        .from("friendships")
        .select("id, requester_id")
        .eq("receiver_id", currentUser.id)
        .eq("status", "pending");

      if (reqs && reqs.length) {
        const ids = reqs.map((r) => r.requester_id);
        const { data: profs } = await sb
          .from("user_profiles")
          .select("user_id, full_name, username, avatar_id")
          .in("user_id", ids);
        incomingRequests = reqs.map((r) => ({
          ...r,
          profile: (profs || []).find((p) => p.user_id === r.requester_id) || { full_name: "Aspirant", username: "user", avatar_id: "bolt" }
        }));
      }
    }

    const items = [];
    incomingRequests.forEach((req) => {
      items.push(`
        <div class="notif-item">
          <strong>${getAvatarIcon(req.profile.avatar_id)} Friend Request from @${escapeHTML(req.profile.username)}</strong>
          <div>${escapeHTML(req.profile.full_name)} wants to join your Study Circle.</div>
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button class="btn-primary" style="padding:4px 12px;font-size:0.76rem;" data-accept-req="${req.id}">Accept</button>
            <button class="btn-sm" data-decline-req="${req.id}">Decline</button>
          </div>
        </div>
      `);
    });

    const todaySec = getDayStudySec(todayISO());
    const restoreInfo = getStreakRestoreInfo();
    if (restoreInfo.canRestore) {
      items.push(`
        <div class="notif-item">
          <strong>⚡ Restore Your ${restoreInfo.priorStreak}d Streak!</strong>
          <div>Missed yesterday? Study <strong>${restoreInfo.remainingMin} more min</strong> today (90m total: 45m today + 45m restore) to recover your streak!</div>
        </div>
      `);
    } else if (todaySec < STREAK_MIN_SEC) {
      const remMin = Math.ceil((STREAK_MIN_SEC - todaySec) / 60);
      items.push(`
        <div class="notif-item">
          <strong>🔥 Streak Alert</strong>
          <div>Study <strong>${remMin} more min</strong> today to hit your 40-min daily streak goal!</div>
        </div>
      `);
    }

    const today = todayISO();
    const tmrwDate = new Date();
    tmrwDate.setDate(tmrwDate.getDate() + 1);
    const tmrw = `${tmrwDate.getFullYear()}-${String(tmrwDate.getMonth() + 1).padStart(2, "0")}-${String(tmrwDate.getDate()).padStart(2, "0")}`;
    state.tests.filter((t) => !t.done && (t.date === today || t.date === tmrw)).forEach((t) => {
      items.push(`
        <div class="notif-item">
          <strong>📅 Test Reminder (${t.date === today ? "Today!" : "Tomorrow"})</strong>
          <div>${escapeHTML(t.name)} • ${escapeHTML(t.type)}</div>
        </div>
      `);
    });

    const q = (window.JEE_QUOTES || [])[0];
    if (q) {
      items.push(`
        <div class="notif-item">
          <strong>✨ Daily Motivation</strong>
          <div>"${escapeHTML(q.text)}" — ${escapeHTML(q.author)}</div>
        </div>
      `);
    }

    items.push(`
      <div class="notif-item">
        <strong>📢 What's New in RankRush v2.0</strong>
        <div>• New Landing Page & official RankRush logo<br/>• Friends & Global Leaderboard (🏆 Ranks)<br/>• 40-min daily streak & Study Circle<br/>• Tailored Class 11th / 12th / Dropper view</div>
      </div>
    `);

    const badge = document.getElementById("notif-badge");
    const count = incomingRequests.length + (todaySec < STREAK_MIN_SEC ? 1 : 0) + 1;
    const notifSig = `v2.0|${incomingRequests.map((r) => r.id).join(",")}|${todayISO()}|${todaySec < STREAK_MIN_SEC ? "risk" : "ok"}`;
    window.__currentNotifSig = notifSig;
    const isSeen = localStorage.getItem("rankrush_notif_seen_sig") === notifSig;

    if (badge) {
      badge.textContent = String(count);
      badge.classList.toggle("hidden", count === 0 || isSeen);
    }

    const listEl = document.getElementById("notif-list");
    if (listEl) {
      listEl.innerHTML = items.join("");
      listEl.querySelectorAll("[data-accept-req]").forEach((b) => {
        b.addEventListener("click", async () => {
          await sb.from("friendships").update({ status: "accepted" }).eq("id", b.dataset.acceptReq);
          toast("🤝 Friend request accepted!");
          await refreshNotifications();
        });
      });
      listEl.querySelectorAll("[data-decline-req]").forEach((b) => {
        b.addEventListener("click", async () => {
          await sb.from("friendships").update({ status: "declined" }).eq("id", b.dataset.declineReq);
          toast("Declined request");
          await refreshNotifications();
        });
      });
    }
  }

  async function loadFriendsList() {
    const listEl = document.getElementById("friends-list");
    if (!listEl) return;
    if (!sb || !currentUser) {
      listEl.innerHTML = `<p class="modal-desc">Sign in to add friends and view their study streaks.</p>`;
      return;
    }
    listEl.innerHTML = `<p class="modal-desc">Loading Study Circle...</p>`;
    const { data: rows } = await sb
      .from("friendships")
      .select("*")
      .eq("status", "accepted")
      .or(`requester_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`);

    if (!rows || !rows.length) {
      listEl.innerHTML = `<p class="modal-desc">No friends yet. Enter a friend's @username above to connect!</p>`;
      return;
    }

    const friendIds = rows.map((r) => (r.requester_id === currentUser.id ? r.receiver_id : r.requester_id));
    const { data: profs } = await sb
      .from("user_profiles")
      .select("*")
      .in("user_id", friendIds);

    listEl.innerHTML = (profs || []).map((p) => {
      const st = p.stats_summary || { streak: 0, todayMinutes: 0, totalHours: 0 };
      return `
        <div class="test-item">
          <div style="display:flex;gap:10px;align-items:center;">
            <div class="avatar-circle" style="width:38px;height:38px;font-size:1.1rem;">${getAvatarIcon(p.avatar_id)}</div>
            <div>
              <strong>${escapeHTML(p.full_name)}</strong> <span style="color:var(--ink-muted);font-size:0.78rem;">@${escapeHTML(p.username)}</span>
              ${p.is_public
                ? `<div class="test-meta">🔥 ${st.streak || 0}d streak • ⏱️ ${st.todayMinutes || 0}m today • 📊 ${st.totalHours || 0}h total</div>`
                : `<div class="test-meta">🔒 Private profile</div>`
              }
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderTestChapterPicker(query = "") {
    const box = document.getElementById("test-chapters-picker");
    if (!box) return;
    const q = query.trim().toLowerCase();
    const classes = isClass11Only() ? ["11"] : ["11", "12"];
    const subjs = getActiveSubjects();
    const rows = [];
    classes.forEach((cls) => {
      subjs.forEach((subj) => {
        (state.syllabus[cls]?.[subj] || []).forEach((c) => {
          if (q && !c.name.toLowerCase().includes(q) && !subj.includes(q)) return;
          rows.push(`
            <label class="test-chap-opt">
              <input type="checkbox" class="test-chap-chk" value="${escapeHTML(c.id)}" data-chap-name="${escapeHTML(c.name)}" />
              <span>${escapeHTML(c.name)} <em style="color:var(--ink-muted);font-style:normal;">(${cls}th ${SUBJECT_META[subj].short})</em></span>
            </label>
          `);
        });
      });
    });
    box.innerHTML = rows.length ? rows.join("") : `<div style="padding:8px;font-size:0.8rem;color:var(--ink-muted);">No chapters match.</div>`;
  }

  function buildWeeklyReportText() {
    let weekSec = 0;
    let activeDays = 0;
    for (let i = 0; i < 7; i++) {
      const s = getDayStudySec(isoOffset(i));
      weekSec += s;
      if (s >= STREAK_MIN_SEC) activeDays++;
    }
    let chapsDone = 0;
    let revsDone = 0;
    ["11", "12"].forEach((cls) => {
      getActiveSubjects().forEach((subj) => {
        (state.syllabus[cls]?.[subj] || []).forEach((c) => {
          if (c.notes && c.dpp && c.module && c.mock) chapsDone++;
          revsDone += Number(c.revCount) || 0;
        });
      });
    });
    const who = currentProfile?.full_name || "RankRush Aspirant";
    return [
      `⚡ RankRush Weekly Progress Report`,
      `Student: ${who}`,
      `Week Ending: ${todayISO()}`,
      `────────────────────────`,
      `⏱️ Total Study Time (7d): ${formatShortTime(weekSec)}`,
      `📅 Active Goal Days (40m+): ${activeDays} / 7`,
      `🔥 Current Streak: ${computeStreak()} days`,
      `✅ Full Chapters Mastered: ${chapsDone}`,
      `🔄 Total Spaced Revisions: ${revsDone}`,
      `────────────────────────`,
      `Stop procrastinating. Start climbing. 🚀`,
      `rankrush-xi.vercel.app`
    ].join("\n");
  }

  function openWeeklyReportModal() {
    const pre = document.getElementById("weekly-report-preview");
    if (pre) pre.textContent = buildWeeklyReportText();
    document.getElementById("weekly-report-modal").classList.remove("hidden");
  }

  function openSidebar() {
    updateAuthUI();
    document.getElementById("sidebar-backdrop").classList.remove("hidden");
    requestAnimationFrame(() => {
      document.getElementById("right-sidebar").classList.add("is-open");
    });
  }

  function closeSidebar() {
    document.getElementById("right-sidebar").classList.remove("is-open");
    document.getElementById("sidebar-backdrop").classList.add("hidden");
  }

  function initGlobalEvents() {
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchNav(tab.dataset.view));
    });

    document.getElementById("btn-new-quote").addEventListener("click", showRandomQuote);

    // Topbar Bell & 3-line Menu
    document.getElementById("btn-notif").addEventListener("click", async () => {
      const panel = document.getElementById("notif-panel");
      panel.classList.toggle("hidden");
      if (!panel.classList.contains("hidden")) {
        playSFX("notif");
        await refreshNotifications();
        if (window.__currentNotifSig) {
          localStorage.setItem("rankrush_notif_seen_sig", window.__currentNotifSig);
        }
        const badge = document.getElementById("notif-badge");
        if (badge) badge.classList.add("hidden");
      } else {
        playSFX("tap");
      }
    });
    document.getElementById("btn-menu").addEventListener("click", () => { playSFX("tap"); openSidebar(); });
    document.getElementById("btn-close-sidebar").addEventListener("click", closeSidebar);
    document.getElementById("sidebar-backdrop").addEventListener("click", closeSidebar);

    // Landing Page & Welcome Gate buttons
    const openAuthInMode = (mode) => {
      document.getElementById("welcome-modal").classList.add("hidden");
      setAuthMode(mode);
      document.getElementById("auth-modal").classList.remove("hidden");
    };
    const enterGuestMode = () => {
      sessionStorage.setItem("rankrush_guest_ack", "1");
      showLandingPage(false);
      document.getElementById("welcome-modal").classList.add("hidden");
      toast("⚠️ Guest mode — your progress won't be saved to the cloud.", 6000);
    };
    document.getElementById("btn-land-signup").addEventListener("click", () => openAuthInMode("signup"));
    document.getElementById("btn-hero-signup").addEventListener("click", () => openAuthInMode("signup"));
    document.getElementById("btn-land-login").addEventListener("click", () => openAuthInMode("signin"));
    document.getElementById("btn-hero-login").addEventListener("click", () => openAuthInMode("signin"));
    document.getElementById("btn-hero-guest").addEventListener("click", enterGuestMode);
    document.getElementById("btn-gate-signup").addEventListener("click", () => openAuthInMode("signup"));
    document.getElementById("btn-gate-login").addEventListener("click", () => openAuthInMode("signin"));
    document.getElementById("btn-gate-guest").addEventListener("click", enterGuestMode);

    // Sidebar Menu Actions
    document.getElementById("sb-study-circle").addEventListener("click", () => {
      closeSidebar();
      document.getElementById("friends-modal").classList.remove("hidden");
      loadFriendsList();
    });
    document.getElementById("sb-edit-profile").addEventListener("click", () => {
      closeSidebar();
      if (!currentUser) { openAuthInMode("signin"); return; }
      openProfileModal(false);
    });
    document.getElementById("sb-settings").addEventListener("click", () => {
      closeSidebar();
      renderThemePicker();
      document.getElementById("settings-modal").classList.remove("hidden");
    });
    document.getElementById("sb-guide").addEventListener("click", () => {
      closeSidebar();
      document.getElementById("guide-modal").classList.remove("hidden");
    });
    document.getElementById("sb-review").addEventListener("click", () => {
      closeSidebar();
      document.getElementById("review-modal").classList.remove("hidden");
    });
    document.getElementById("sb-auth-action").addEventListener("click", async () => {
      closeSidebar();
      if (currentUser && sb) {
        await sb.auth.signOut();
        currentUser = null;
        currentProfile = null;
        sessionStorage.removeItem("rankrush_guest_ack");
        updateAuthUI();
        showLandingPage(true);
        toast("👋 Signed out");
      } else {
        openAuthInMode("signin");
      }
    });

    // Auth Modal (Login / Create Account + OTP below password)
    const authTitle = document.getElementById("auth-modal-title");
    const authPassLabel = document.getElementById("auth-pass-label");
    const authSubmitBtn = document.getElementById("auth-submit-btn");
    const authMsg = document.getElementById("auth-msg");
    const signupOtpBox = document.getElementById("signup-otp-box");
    const authSwitchText = document.getElementById("auth-switch-text");
    const btnSwitchAuth = document.getElementById("btn-switch-auth-mode");

    function setAuthMode(mode) {
      authMode = mode;
      authMsg.classList.add("hidden");
      signupOtpBox.classList.add("hidden");
      if (mode === "signup") {
        authTitle.textContent = "✨ Create Account";
        authPassLabel.textContent = "Create Password *";
        authSubmitBtn.textContent = "📩 Create Account";
        authSubmitBtn.classList.remove("hidden");
        authSwitchText.textContent = "Already have an account?";
        btnSwitchAuth.textContent = "Log In";
      } else {
        authTitle.textContent = "🔐 Log In";
        authPassLabel.textContent = "Password *";
        authSubmitBtn.textContent = "🚀 Log In";
        authSubmitBtn.classList.remove("hidden");
        authSwitchText.textContent = "Don't have an account?";
        btnSwitchAuth.textContent = "Create Account";
      }
    }

    btnSwitchAuth.addEventListener("click", () => setAuthMode(authMode === "signin" ? "signup" : "signin"));

    document.getElementById("btn-google-login").addEventListener("click", async () => {
      if (!sb) return;
      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin }
      });
      if (error) toast(`❌ Google Login: ${error.message}`);
    });

    document.getElementById("auth-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!sb) return;
      const email = document.getElementById("auth-email").value.trim();
      const password = document.getElementById("auth-password").value;
      authMsg.classList.remove("hidden", "error", "success");

      if (authMode === "signup") {
        authMsg.textContent = "⏳ Sending verification code to Gmail...";
        const res = await sb.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin }
        });
        if (res.error) {
          authMsg.classList.add("error");
          authMsg.textContent = res.error.message;
          return;
        }
        if (res.data.session) {
          currentUser = res.data.user;
          document.getElementById("auth-modal").classList.add("hidden");
          showLandingPage(false);
          await loadFromCloud(currentUser);
          return;
        }
        authMsg.classList.add("success");
        authMsg.textContent = "✅ Code sent to your Gmail! Enter it below to continue.";
        signupOtpBox.classList.remove("hidden");
        authSubmitBtn.classList.add("hidden");
        return;
      }

      authMsg.textContent = "⏳ Logging in...";
      const res = await sb.auth.signInWithPassword({ email, password });
      if (res.error) {
        authMsg.classList.add("error");
        authMsg.textContent = res.error.message;
        return;
      }
      currentUser = res.data.user;
      document.getElementById("auth-modal").classList.add("hidden");
      showLandingPage(false);
      await loadFromCloud(currentUser);
      toast("👋 Welcome back!");
    });

    document.getElementById("btn-verify-signup-otp").addEventListener("click", async () => {
      if (!sb) return;
      const email = document.getElementById("auth-email").value.trim();
      const token = document.getElementById("signup-otp-input").value.trim();
      if (!token) return;
      authMsg.classList.remove("hidden", "error", "success");
      authMsg.textContent = "⏳ Verifying code...";
      let res = await sb.auth.verifyOtp({ email, token, type: "signup" });
      if (res.error) {
        res = await sb.auth.verifyOtp({ email, token, type: "email" });
      }
      if (res.error) {
        authMsg.classList.add("error");
        authMsg.textContent = res.error.message;
        return;
      }
      currentUser = res.data.user;
      document.getElementById("auth-modal").classList.add("hidden");
      showLandingPage(false);
      openProfileModal(true);
    });

    // Profile Onboarding / Edit Form
    const profClassSel = document.getElementById("prof-class");
    const profSchoolWrap = document.getElementById("prof-schooling-wrap");
    profClassSel.addEventListener("change", () => {
      profSchoolWrap.classList.toggle("hidden", profClassSel.value === "dropper");
    });

    document.getElementById("profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!currentUser || !sb) return;
      const profMsg = document.getElementById("prof-msg");
      const fullName = document.getElementById("prof-name").value.trim();
      const username = document.getElementById("prof-username").value.trim().toLowerCase();
      profMsg.classList.add("hidden");

      const { data: existing } = await sb.rpc("find_user_by_username", { uname: username });
      if (existing && existing.length > 0 && existing[0].user_id !== currentUser.id) {
        profMsg.classList.remove("hidden");
        profMsg.classList.add("error");
        profMsg.textContent = "❌ That username is already taken. Please choose another.";
        return;
      }

      const { error } = await saveProfileToCloud(currentUser, {
        full_name: fullName,
        username,
        avatar_id: selectedAvatar,
        stream: document.getElementById("prof-stream")?.value || "jee",
        student_class: profClassSel.value,
        schooling_type: profClassSel.value === "dropper" ? null : document.getElementById("prof-schooling").value,
        coaching_mode: document.getElementById("prof-coaching").value,
        tags: selectedTags,
        is_public: currentProfile ? currentProfile.is_public : true
      });

      if (error) {
        profMsg.classList.remove("hidden");
        profMsg.classList.add("error");
        profMsg.textContent = error.message;
        return;
      }

      document.getElementById("profile-modal").classList.add("hidden");
      render();
      toast(`🎉 Profile saved, ${fullName}!`);
    });

    // Add Friend Form
    document.getElementById("add-friend-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msgEl = document.getElementById("friend-msg");
      msgEl.classList.remove("hidden", "error", "success");
      if (!sb || !currentUser) {
        msgEl.classList.add("error");
        msgEl.textContent = "Please log in first to add friends.";
        return;
      }
      const uname = document.getElementById("friend-username-input").value.trim().replace(/^@/, "");
      const { data: found } = await sb.rpc("find_user_by_username", { uname });
      if (!found || !found.length) {
        msgEl.classList.add("error");
        msgEl.textContent = `No user found with @${uname}`;
        return;
      }
      const target = found[0];
      if (target.user_id === currentUser.id) {
        msgEl.classList.add("error");
        msgEl.textContent = "You cannot add yourself!";
        return;
      }
      const { error } = await sb.from("friendships").insert({
        requester_id: currentUser.id,
        receiver_id: target.user_id,
        status: "pending"
      });
      if (error) {
        msgEl.classList.add("error");
        msgEl.textContent = "Friend request already sent or you are already friends.";
        return;
      }
      msgEl.classList.add("success");
      msgEl.textContent = `✅ Friend request sent to @${target.username}!`;
      document.getElementById("friend-username-input").value = "";
    });

    // Public/Private Profile Toggle in Settings
    document.getElementById("toggle-public-profile").addEventListener("change", async (e) => {
      const isPub = e.target.checked;
      if (currentUser && currentProfile && sb) {
        await sb.from("user_profiles").update({ is_public: isPub }).eq("user_id", currentUser.id);
        currentProfile.is_public = isPub;
        toast(isPub ? "🌍 Profile is now Public" : "🔒 Profile is now Private");
      } else {
        toast("Sign in to save privacy settings");
      }
    });

    // Sound Effects Toggle in Settings
    const sfxToggle = document.getElementById("toggle-sfx");
    if (sfxToggle) {
      sfxToggle.checked = state.sfxEnabled !== false;
      sfxToggle.addEventListener("change", (e) => {
        state.sfxEnabled = e.target.checked;
        saveState();
        if (state.sfxEnabled) playSFX("check");
        toast(state.sfxEnabled ? "🔊 Sound effects ON" : "🔇 Sound effects muted");
      });
    }

    // Review Form
    document.getElementById("review-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const rating = Number(document.getElementById("review-rating").value);
      const comment = document.getElementById("review-comment").value.trim();
      if (sb && currentUser) {
        await sb.from("reviews").insert({ user_id: currentUser.id, rating, comment });
      }
      document.getElementById("review-form").reset();
      document.getElementById("review-modal").classList.add("hidden");
      toast("⭐ Thanks for your feedback!");
    });

    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.close).classList.add("hidden");
      });
    });

    const testSearchInp = document.getElementById("test-chap-search");
    if (testSearchInp) {
      testSearchInp.addEventListener("input", (e) => renderTestChapterPicker(e.target.value));
    }

    document.getElementById("btn-copy-weekly-report").addEventListener("click", async () => {
      const txt = buildWeeklyReportText();
      try {
        await navigator.clipboard.writeText(txt);
        playSFX("check");
        toast("📋 Weekly report copied to clipboard!");
      } catch {
        toast("Copy manually from the preview box");
      }
    });

    document.getElementById("btn-download-weekly-report").addEventListener("click", () => {
      const blob = new Blob([buildWeeklyReportText()], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rankrush-weekly-report-${todayISO()}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      playSFX("check");
      toast("⬇️ Weekly report downloaded!");
    });

    // Test form submit
    document.getElementById("test-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("test-name-input").value.trim();
      const date = document.getElementById("test-date-input").value;
      const type = document.getElementById("test-type-input").value;
      const selected = Array.from(document.querySelectorAll(".test-chap-chk:checked")).map((el) => ({
        id: el.value,
        name: el.dataset.chapName
      }));
      const notes = selected.map((x) => x.name).join(", ");
      if (!name || !date) return;

      state.tests.push({ id: uid(), name, date, type, notes, chapters: selected, done: false });
      saveState();
      document.getElementById("test-form").reset();
      document.getElementById("test-modal").classList.add("hidden");
      render();
      toast("📅 Test scheduled!");
    });

    document.getElementById("btn-confirm-delete-plan").addEventListener("click", () => {
      document.getElementById("delete-plan-modal").classList.add("hidden");
      deleteWeeklyPlan();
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
  // Global soft tap SFX + haptic feedback on interactive buttons
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, .sb-item, .nav-tab, .subj-pill");
    if (btn) playSFX("tap");
  });

  const introOverlay = document.getElementById("intro-video-overlay");
  const introVideo = document.getElementById("intro-video-el");
  const btnCloseIntro = document.getElementById("btn-close-intro");
  const btnMuteIntro = document.getElementById("btn-mute-intro");

  const closeIntroVideo = () => {
    if (introVideo) {
      introVideo.pause();
      introVideo.currentTime = 0;
    }
    if (introOverlay) introOverlay.classList.add("hidden");
  };

  const syncIntroMuteBtn = () => {
    if (!btnMuteIntro || !introVideo) return;
    btnMuteIntro.textContent = introVideo.muted ? "🔇 Unmute" : "🔊 Mute";
    btnMuteIntro.setAttribute("aria-label", introVideo.muted ? "Unmute video" : "Mute video");
  };

  if (btnCloseIntro) {
    btnCloseIntro.addEventListener("click", closeIntroVideo);
  }
  if (btnMuteIntro && introVideo) {
    btnMuteIntro.addEventListener("click", () => {
      introVideo.muted = !introVideo.muted;
      syncIntroMuteBtn();
    });
  }
  if (introVideo && introOverlay && !sessionStorage.getItem("rankrush_intro_played")) {
    sessionStorage.setItem("rankrush_intro_played", "1");
    introOverlay.classList.remove("hidden");
    introVideo.preload = "auto";
    introVideo.muted = false;
    syncIntroMuteBtn();
    introVideo.addEventListener("ended", closeIntroVideo);
    introVideo.play().catch(() => {
      // Browser blocked unmuted autoplay before user gesture: fall back to muted play
      // and unmute automatically on first tap/click anywhere on the video overlay.
      introVideo.muted = true;
      syncIntroMuteBtn();
      introVideo.play().catch(() => {});
      const unlockSound = (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest(".intro-controls-top")) return;
        if (introOverlay.classList.contains("hidden")) return;
        introVideo.muted = false;
        syncIntroMuteBtn();
      };
      introOverlay.addEventListener("click", unlockSound, { once: true });
    });
  }

  applyTheme(state.theme || "midnight");
  showRandomQuote();
  initGlobalEvents();
  render();
  refreshNotifications();

  if (sb) {
    sb.auth.getSession().then(({ data }) => {
      currentUser = data?.session?.user || null;
      setSyncPill(currentUser ? "cloud" : "local");
      updateAuthUI();
      if (currentUser) {
        showLandingPage(false);
        loadFromCloud(currentUser);
      } else if (sessionStorage.getItem("rankrush_guest_ack")) {
        showLandingPage(false);
      } else {
        showLandingPage(true);
      }
    });
  } else {
    showLandingPage(false);
  }
})();
