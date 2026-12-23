// =========================================================
// 1. RUNESCAPE EXPONENTIAL XP TABLE (Levels 1 -> 99)
// =========================================================
const RS_XP_TABLE = [0];
(function buildRsTable() {
  let points = 0;
  for (let lvl = 1; lvl <= 99; lvl++) {
    RS_XP_TABLE[lvl] = Math.floor(points / 4);
    points += Math.floor(lvl + 300 * Math.pow(2, lvl / 7));
  }
})();
const MAX_RS_XP = RS_XP_TABLE[99];

function getLevelFromXp(xp) {
  for (let lvl = 99; lvl >= 1; lvl--) {
    if (xp >= RS_XP_TABLE[lvl]) return lvl;
  }
  return 1;
}

function getLevelProgress(xp) {
  const lvl = getLevelFromXp(xp);
  if (lvl >= 99) {
    return { level: 99, pct: 100, xpNeeded: 0 };
  }
  const curFloor = RS_XP_TABLE[lvl];
  const nextFloor = RS_XP_TABLE[lvl + 1];
  const pct = Math.min(100, Math.max(0, ((xp - curFloor) / (nextFloor - curFloor)) * 100));
  return { level: lvl, pct, xpNeeded: nextFloor - xp };
}

// =========================================================
// 2. WEB AUDIO SYNTHESIZER (Respects Volume & Settings)
// =========================================================
let audioCtx = null;
function getAudioCtx() {
  if (!state.settings.sfx) return null;
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTone(freq, duration, type = 'triangle', delay = 0, baseVol = 0.14) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const vol = Math.max(0.001, baseVol * (state.settings.volume / 100));
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
  gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + delay + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + delay);
  osc.stop(ctx.currentTime + delay + duration + 0.02);
}

function sfxXpGain() {
  playTone(587.33, 0.09, 'sine', 0, 0.12);
  playTone(880, 0.14, 'triangle', 0.05, 0.14);
}

function sfxLevelUp(is99 = false) {
  if (!state.settings.fanfare) return;
  if (is99) {
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((n, idx) => playTone(n, 0.35, 'triangle', idx * 0.09, 0.18));
  } else {
    playTone(523.25, 0.14, 'triangle', 0, 0.15);
    playTone(659.25, 0.14, 'triangle', 0.1, 0.15);
    playTone(783.99, 0.25, 'triangle', 0.2, 0.18);
    playTone(1046.5, 0.4, 'sine', 0.32, 0.2);
  }
}

// =========================================================
// 3. LEVEL-GATED REWARDS, THEMES, ICONS & MEZO MAN QUOTES
// =========================================================
const THEMES = [
  { id: 'mezo_day', name: 'Mezo Day', desc: 'Bright, clean light mode for daytime grinds.', reqText: 'Starter Theme', preview: 'linear-gradient(135deg,#eef5ff,#2563eb)', unlocked: () => true },
  { id: 'mezo_night', name: 'Mezo Night', desc: 'Classic dark obsidian slate & gilded gold.', reqText: 'Starter Theme', preview: 'linear-gradient(135deg,#0b101b,#fbbf24)', unlocked: () => true },
  { id: 'cyberpunk', name: 'Cyberpunk Overdrive', desc: 'Neon magenta & electric synthwave.', reqText: 'Reach Level 5 in any skill', preview: 'linear-gradient(135deg,#090314,#ec4899)', unlocked: (s) => getMaxSkillLevel(s) >= 5 },
  { id: 'infernal99', name: 'The Mezo is Lava', desc: 'Molten volcanic crimson prestige.', reqText: 'Reach Level 5 in any skill', preview: 'linear-gradient(135deg,#240909,#f97316)', unlocked: (s) => getMaxSkillLevel(s) >= 5 },
  { id: 'duolingo', name: 'Duolingo Juice', desc: 'Hyper-bright dopamine lime & sky pop!', reqText: 'Reach Total Level 150', preview: 'linear-gradient(135deg,#f0fdf4,#58cc02)', unlocked: (s) => getTotalLevel(s) >= 150 },
  { id: 'royal99', name: 'Royal Gilded 99', desc: 'Velvet purple & pure 24k mastery gold.', reqText: 'Reach Level 99 in any skill', preview: 'linear-gradient(135deg,#140c1c,#fbbf24)', unlocked: (s) => get99Count(s) >= 1 }
];

const APP_ICONS = [
  { id: 'shield', icon: '🛡️', name: 'Starter Shield', reqLv: 1 },
  { id: 'zap', icon: '⚡', name: 'Spark Badge', reqLv: 15 },
  { id: 'crystal', icon: '💎', name: 'Arcane Gem', reqLv: 40 },
  { id: 'crown', icon: '👑', name: 'Halfway Crown', reqLv: 92 },
  { id: 'fire', icon: '🔥', name: '99 Master Flame', reqLv: 99 }
];

const SKILL_EMOJIS = ['📐', '💻', '🏋️', '📚', '🎸', '🎨', '🧬', '🧠', '🚀', '⚔️', '🧪', '🗣️'];

const MEZO_QUOTES = {
  idle: [
    "Hey! I'm Mezo Man! Hit Start on a skill and let's turn those hours into pure Level 99 glory!",
    "My cape doesn't flutter for free — start that timer and earn some XP!",
    "Remember: Level 92 is mathematically halfway to 99. Let's get moving!",
    "Every level unlocks new themes and badges. Levels rule everything around here!"
  ],
  grinding: [
    "YESSS! Look at that XP dripping in! Mezo Man is proud of you!",
    "Keep going! My bald head is shining brighter with every second of focus!",
    "Combo building! Don't stop now, you're a leveling machine!"
  ],
  levelup: [
    "LEVEL UP!! Mezo Man is doing backflips in his cape right now!!",
    "BOOM! Another level crushed! Check Rewards & Armory to see what you unlocked!"
  ],
  lv92: [
    "LEVEL 92!! Mathematically halfway to 99! You just unlocked Royal Gilded 92!",
    "HALFWAY THERE! 6.5 million XP down, 6.5 million to go!"
  ],
  lv99: [
    "LEVEL 99!! BOW TO THE MASTER! Grab your Skill Cape and Infernal 99 Theme!",
    "99/99 MAXED! Mezo Man salutes you, Legend!"
  ]
};

const ONBOARDING_STEPS = [
  {
    title: "Welcome to Mezo Man!",
    desc: "Meet Mezo Man — your tiny, caped XP coach! Together, we'll turn your real-life studying, coding, and workouts into an addictive Level 99 RPG.",
    img: "./mezo-hero.jpg"
  },
  {
    title: "Create Skills & Set Mastery Hours",
    desc: "Add any skill like Calculus or Python and choose how many hours it takes to master. Our exponential XP curve makes early levels super fast!",
    img: "./mezo-hero.jpg"
  },
  {
    title: "Start & Stop to Earn Real XP",
    desc: "No spam-clicking buttons! Hit Start Grinding when you begin studying, watch XP drip live, and hit Stop & Bank XP when you finish.",
    img: "./mezo-cheer.jpg"
  },
  {
    title: "Levels Rule Everything!",
    desc: "Themes, App Icons, and Mastery Capes are all locked behind real skill levels (Lv 15, 35, 60, 92 & 99). Open the ☰ menu anytime for Settings & FAQ!",
    img: "./mezo-cheer.jpg"
  }
];

// =========================================================
// 4. STATE & PERSISTENCE
// =========================================================
const STORAGE_KEY = 'mezoman_state_v2';

function defaultState() {
  return {
    theme: 'mezo_day',
    appIcon: '🛡️',
    onboarded: false,
    streakDays: 0,
    dailyActivity: {},
    monthlyHistory: {},
    lifetimeHours: 0,
    monthStartHours: 0,
    monthlyKey: '',
    combo: 1.0,
    activeTab: 'skills',
    selectedChartSkillId: '',
    settings: {
      sfx: true,
      volume: 75,
      fanfare: true,
      confetti: true,
      shake: true,
      floatXp: true,
      animations: true,
      pctMode: false
    },
    timer: { running: false, skillId: '', elapsedSeconds: 0, sessionXp: 0 },
    skills: [],
    logs: [],
    quests: [
      { id: 'q1', label: 'Complete 1 Focus Session', done: false },
      { id: 'q2', label: 'Gain 1 Level Up', done: false },
      { id: 'q3', label: 'Reach Level 15', done: false }
    ]
  };
}

// Local timezone YYYY-MM-DD & YYYY-MM helpers (never UTC, so midnight & DD=01 resets match your clock)
function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// Bulletproof monotonic lifetimeHours + monthStartHours baseline (auto-resets when DD=01 changes YYYY-MM & archives history)
function syncMonthlyBaseline(targetState = state) {
  if (!targetState || typeof targetState !== 'object') {
    return { lifetimeHours: 0, monthStartHours: 0, monthlyHours: 0, monthlyKey: getLocalMonthKey() };
  }
  if (!targetState.monthlyHistory || typeof targetState.monthlyHistory !== 'object') {
    targetState.monthlyHistory = {};
  }
  const curMonthKey = getLocalMonthKey();
  const skills = Array.isArray(targetState.skills) ? targetState.skills : [];
  const skillsSum = skills.reduce((s, sk) => s + Math.max(0, Number(sk.hoursLogged) || 0), 0);
  const activity = (targetState.dailyActivity && typeof targetState.dailyActivity === 'object') ? targetState.dailyActivity : {};
  let activitySum = 0;
  let curMonthActivitySum = 0;
  const pastMonthTotals = {};
  const prefix = curMonthKey + '-';
  for (const [k, v] of Object.entries(activity)) {
    const hrs = Math.max(0, Number(v) || 0);
    activitySum += hrs;
    if (k.startsWith(prefix)) {
      curMonthActivitySum += hrs;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(k) && hrs > 0) {
      const mKey = k.slice(0, 7);
      if (mKey < curMonthKey) {
        pastMonthTotals[mKey] = (pastMonthTotals[mKey] || 0) + hrs;
      }
    }
  }

  // Backfill any closed months from dailyActivity into monthlyHistory without overwriting higher archived totals
  for (const [mKey, mHrs] of Object.entries(pastMonthTotals)) {
    const prevArchived = Math.max(0, Number(targetState.monthlyHistory[mKey]) || 0);
    targetState.monthlyHistory[mKey] = +Math.max(prevArchived, mHrs).toFixed(4);
  }

  const storedLifetime = Math.max(0, Number(targetState.lifetimeHours) || 0);
  targetState.lifetimeHours = +Math.max(storedLifetime, skillsSum, activitySum).toFixed(4);

  if (!targetState.monthlyKey) {
    // First-time init or migration from older save: preserve any hours already logged this month
    targetState.monthStartHours = +Math.max(0, targetState.lifetimeHours - curMonthActivitySum).toFixed(4);
    targetState.monthlyKey = curMonthKey;
  } else if (targetState.monthlyKey !== curMonthKey) {
    // New month arrived (DD = 01): archive the closing month's total before snapping baseline to lifetime
    const prevKey = targetState.monthlyKey;
    const prevStart = (typeof targetState.monthStartHours === 'number' && isFinite(targetState.monthStartHours))
      ? Math.max(0, Math.min(targetState.lifetimeHours, targetState.monthStartHours))
      : targetState.lifetimeHours;
    const closedHours = +Math.max(0, targetState.lifetimeHours - prevStart).toFixed(4);
    if (/^\d{4}-\d{2}$/.test(prevKey) && prevKey < curMonthKey) {
      const prevArchived = Math.max(0, Number(targetState.monthlyHistory[prevKey]) || 0);
      targetState.monthlyHistory[prevKey] = +Math.max(prevArchived, closedHours).toFixed(4);
    }
    targetState.monthStartHours = targetState.lifetimeHours;
    targetState.monthlyKey = curMonthKey;
  }

  if (typeof targetState.monthStartHours !== 'number' || !isFinite(targetState.monthStartHours) || targetState.monthStartHours < 0) {
    targetState.monthStartHours = targetState.lifetimeHours;
  }
  if (targetState.monthStartHours > targetState.lifetimeHours) {
    targetState.monthStartHours = targetState.lifetimeHours;
  }

  return {
    lifetimeHours: targetState.lifetimeHours,
    monthStartHours: targetState.monthStartHours,
    monthlyHours: +Math.max(0, targetState.lifetimeHours - targetState.monthStartHours).toFixed(4),
    monthlyKey: targetState.monthlyKey
  };
}
window.syncMonthlyBaseline = syncMonthlyBaseline;

let state = defaultState();
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const parsed = JSON.parse(saved);
    if (parsed && Array.isArray(parsed.skills)) {
      state = {
        ...defaultState(),
        ...parsed,
        dailyActivity: parsed.dailyActivity && typeof parsed.dailyActivity === 'object' ? parsed.dailyActivity : {},
        monthlyHistory: parsed.monthlyHistory && typeof parsed.monthlyHistory === 'object' ? parsed.monthlyHistory : {},
        settings: { ...defaultState().settings, ...(parsed.settings || {}) }
      };
      state.timer.running = false;
      // Strip legacy untouched 3 starter skills (calc, py, gym at 0 hrs) so returning visitors also start clean
      const legacyIds = new Set(['calc', 'py', 'gym']);
      if (
        state.skills.length === 3 &&
        state.skills.every(sk => legacyIds.has(sk.id) && (Number(sk.hoursLogged) || 0) === 0) &&
        (!Array.isArray(state.logs) || state.logs.length === 0)
      ) {
        state.skills = [];
        state.timer.skillId = '';
        state.selectedChartSkillId = '';
      }
    }
  }
} catch (e) {}
syncMonthlyBaseline(state);

function saveState() {
  syncMonthlyBaseline(state);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function parseLocalDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDaysToKey(key, deltaDays) {
  const dt = parseLocalDateKey(key);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

function formatLogTimestamp(date = new Date()) {
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function computeStreakStats() {
  const activity = (state.dailyActivity && typeof state.dailyActivity === 'object') ? state.dailyActivity : {};
  const todayKey = getLocalDateKey();
  const yesterdayKey = addDaysToKey(todayKey, -1);
  const isActive = (k) => (Number(activity[k]) || 0) > 0;

  let current = 0;
  let atRiskToday = false;
  let cursor = null;
  if (isActive(todayKey)) {
    cursor = todayKey;
  } else if (isActive(yesterdayKey)) {
    cursor = yesterdayKey;
    atRiskToday = true;
  }
  while (cursor && isActive(cursor)) {
    current++;
    cursor = addDaysToKey(cursor, -1);
  }

  const activeKeys = Object.keys(activity).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && isActive(k)).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of activeKeys) {
    run = (prev && addDaysToKey(prev, 1) === k) ? run + 1 : 1;
    if (run > best) best = run;
    prev = k;
  }

  let weekHours = 0;
  for (let i = 0; i < 7; i++) {
    weekHours += Number(activity[addDaysToKey(todayKey, -i)]) || 0;
  }

  return {
    current,
    best,
    activeDays: activeKeys.length,
    weekHours,
    todayHours: Number(activity[todayKey]) || 0,
    atRiskToday,
    todayKey
  };
}

function getHeatmapLevel(hours) {
  if (!hours || hours <= 0) return 0;
  if (hours < 0.5) return 1;
  if (hours < 1.5) return 2;
  if (hours < 3) return 3;
  return 4;
}

const XP_CURVE_POWER = 1.55; // Progressive OSRS-style rate: ~3m for Lv 1->2 on 100h, accelerating XP/hr at higher levels

function formatHoursMinutes(hours) {
  if (!hours || hours <= 0) return '0h 0m';
  const totalMins = Math.round(hours * 60);
  if (totalMins === 0) return '< 1m';
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function getHoursForLevel(lv, targetHours) {
  const frac = Math.min(1, Math.max(0, RS_XP_TABLE[lv] / MAX_RS_XP));
  return Math.max(1, targetHours) * Math.pow(frac, 1 / XP_CURVE_POWER);
}

function getSkillXp(skill) {
  const ratio = Math.min(1, Math.max(0, skill.hoursLogged / Math.max(1, skill.targetHours)));
  return Math.round(MAX_RS_XP * Math.pow(ratio, XP_CURVE_POWER));
}

function getSkillXpRateInfo(skill) {
  const target = Math.max(1, skill.targetHours);
  const baseU = 0.0005; // Lv 1 baseline (~3 min on a 100h skill)
  const u = Math.min(1, Math.max(baseU, (skill.hoursLogged || 0) / target));
  const curRate = XP_CURVE_POWER * (MAX_RS_XP / target) * Math.pow(u, XP_CURVE_POWER - 1);
  const baseRate = XP_CURVE_POWER * (MAX_RS_XP / target) * Math.pow(baseU, XP_CURVE_POWER - 1);
  return {
    xpPerHr: Math.max(1, Math.round(curRate)),
    mult: Math.max(1.0, curRate / baseRate)
  };
}
function getTotalLevel() {
  return state.skills.reduce((sum, sk) => sum + getLevelFromXp(getSkillXp(sk)), 0);
}
function getMaxSkillLevel() {
  return state.skills.reduce((mx, sk) => Math.max(mx, getLevelFromXp(getSkillXp(sk))), 1);
}
function get99Count() {
  return state.skills.filter(sk => getLevelFromXp(getSkillXp(sk)) >= 99).length;
}

// =========================================================
// 5. DOPAMINE EFFECTS & CELEBRATIONS
// =========================================================
function spawnFloatingXp(text, anchorEl) {
  if (!state.settings.floatXp) return;
  const el = document.createElement('div');
  el.className = 'xp-float text-sm sm:text-base text-amber-400';
  el.textContent = text;
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  if (anchorEl && anchorEl.getBoundingClientRect) {
    const r = anchorEl.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top;
  }
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

function setMascotQuote(category, celebratePose = false) {
  const arr = MEZO_QUOTES[category] || MEZO_QUOTES.idle;
  const quote = arr[Math.floor(Math.random() * arr.length)];
  document.getElementById('mascot-quote').textContent = `"${quote}"`;
  const img = document.getElementById('mascot-avatar-img');
  if (img) {
    img.src = celebratePose
      ? './mezo-cheer.jpg'
      : './mezo-hero.jpg';
  }
}

function triggerScreenShake() {
  if (!state.settings.shake) return;
  const shell = document.getElementById('app-shell');
  shell.classList.remove('shake-screen');
  void shell.offsetWidth;
  shell.classList.add('shake-screen');
}

function fireConfetti(big = false) {
  if (!state.settings.confetti || typeof confetti !== 'function') return;
  confetti({
    particleCount: big ? 160 : 75,
    spread: big ? 110 : 70,
    origin: { y: 0.6 },
    colors: ['#2563eb', '#fbbf24', '#16a34a', '#ec4899', '#22d3ee']
  });
}

function showLevelUpModal(skill, oldLvl, newLvl) {
  const is99 = newLvl >= 99;
  const is92 = oldLvl < 92 && newLvl >= 92 && !is99;
  triggerScreenShake();
  fireConfetti(is99);
  sfxLevelUp(is99);

  document.getElementById('levelup-kicker').textContent = is99 ? 'MAX LEVEL 99 MASTERED!' : (is92 ? 'HALFWAY MILESTONE!' : 'LEVEL UP!');
  document.getElementById('levelup-title').textContent = `${skill.name} Level ${newLvl}!`;
  document.getElementById('levelup-subtitle').textContent = is99
    ? `Unbelievable! You mastered ${skill.targetHours} hours of ${skill.name} and earned your trimmed Skill Cape!`
    : is92
      ? `Level 92 is mathematically 50% of the XP to Level 99!`
      : `Awesome focus! Your ${skill.name} level jumped from ${oldLvl} to ${newLvl}!`;

  // Check newly unlocked themes
  const hitLv5 = oldLvl < 5 && newLvl >= 5 && !is99;
  const unlockBox = document.getElementById('levelup-unlock-box');
  if (is99) {
    unlockBox.classList.remove('hidden');
    unlockBox.textContent = `🎁 UNLOCKED: ${skill.name} 99 Skill Cape + Royal Gilded 99 Theme!`;
  } else if (hitLv5) {
    unlockBox.classList.remove('hidden');
    unlockBox.textContent = `🎁 NEW UNLOCK: Cyberpunk Overdrive & The Mezo is Lava! Check Rewards & Armory!`;
  } else {
    unlockBox.classList.add('hidden');
  }

  setMascotQuote(is99 ? 'lv99' : is92 ? 'lv92' : 'levelup', true);
  const modal = document.getElementById('levelup-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

// =========================================================
// 6. SESSION LOGGING (START / STOP)
// =========================================================
function bankHoursToSkill(skillId, hoursToAdd, anchorEl = null) {
  const skill = state.skills.find(s => s.id === skillId);
  if (!skill || hoursToAdd <= 0) return;

  // Roll over monthStartHours BEFORE banking if midnight crossed into DD = 01
  syncMonthlyBaseline(state);

  const oldXp = getSkillXp(skill);
  const oldLvl = getLevelFromXp(oldXp);
  skill.hoursLogged = Math.min(skill.targetHours, +(skill.hoursLogged + hoursToAdd).toFixed(4));
  const newXp = getSkillXp(skill);
  const newLvl = getLevelFromXp(newXp);
  const gainedXp = Math.max(1, newXp - oldXp);

  // Monotonic lifetimeHours grows alongside This Month (even on Lv 99 skills or if a skill is later deleted)
  state.lifetimeHours = +((Number(state.lifetimeHours) || 0) + hoursToAdd).toFixed(4);

  if (!state.dailyActivity || typeof state.dailyActivity !== 'object') state.dailyActivity = {};
  const todayKey = getLocalDateKey();
  state.dailyActivity[todayKey] = +((Number(state.dailyActivity[todayKey]) || 0) + hoursToAdd).toFixed(4);
  state.streakDays = computeStreakStats().current;

  state.combo = Math.min(2.0, +(state.combo + 0.1).toFixed(1));
  state.quests[0].done = true;
  if (newLvl > oldLvl) state.quests[1].done = true;
  if (getMaxSkillLevel() >= 15) state.quests[2].done = true;

  state.logs.unshift({
    id: Date.now(),
    skillName: skill.name,
    emoji: skill.emoji,
    minutes: Math.max(1, Math.round(hoursToAdd * 60)),
    xp: gainedXp,
    ts: formatLogTimestamp()
  });
  if (state.logs.length > 25) state.logs.pop();

  sfxXpGain();
  spawnFloatingXp(`+${gainedXp.toLocaleString()} XP ${skill.emoji}`, anchorEl);

  if (newLvl > oldLvl) {
    showLevelUpModal(skill, oldLvl, newLvl);
  } else {
    setMascotQuote('grinding', true);
  }
  saveState();
  renderAll();
}

function deleteSkill(skillId) {
  state.skills = state.skills.filter(s => s.id !== skillId);
  const nextId = state.skills[0] ? state.skills[0].id : '';
  if (state.timer.skillId === skillId) {
    state.timer.running = false;
    state.timer.elapsedSeconds = 0;
    state.timer.sessionXp = 0;
    state.timer.skillId = nextId;
  }
  if (state.selectedChartSkillId === skillId) state.selectedChartSkillId = nextId;
  saveState();
  renderAll();
}

// =========================================================
// 7. RENDERING
// =========================================================
const IOS_THEME_COLORS = {
  mezo_day: '#eef5ff',
  mezo_night: '#0b101b',
  cyberpunk: '#090314',
  infernal99: '#240909',
  duolingo: '#f0fdf4',
  royal99: '#140c1c'
};

function applyTheme() {
  document.body.setAttribute('data-theme', state.theme);
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', IOS_THEME_COLORS[state.theme] || '#eef5ff');
  const avatar = document.getElementById('mascot-avatar-img');
  if (avatar) {
    avatar.classList.toggle('mezo-bounce', state.settings.animations && !state.timer.running);
    avatar.classList.toggle('mezo-hyper', state.settings.animations && state.timer.running);
  }
}

function renderHud() {
  document.getElementById('header-app-icon').textContent = state.appIcon;
  const totalLv = getTotalLevel();
  const maxLv = getMaxSkillLevel();
  const streak = computeStreakStats();
  state.streakDays = streak.current;
  document.getElementById('hud-total-level').textContent = totalLv;
  const hudStreakEl = document.getElementById('hud-streak');
  hudStreakEl.textContent = `${streak.current}d`;
  const hudStreakPill = document.getElementById('hud-streak-pill');
  if (hudStreakPill) {
    hudStreakPill.title = streak.atRiskToday
      ? `Study today to keep your ${streak.current}-day streak alive! (Best: ${streak.best}d)`
      : `Current streak: ${streak.current}d • Best: ${streak.best}d`;
  }
  document.getElementById('hud-combo').textContent = `${state.combo.toFixed(1)}x`;

  const n99 = get99Count();
  document.getElementById('player-title-pill').textContent =
    n99 >= 1 ? 'Level 99 Legend' : maxLv >= 92 ? 'Halfway Hero' : maxLv >= 35 ? 'Skill Adept' : 'Novice Grinder';

  const unlockedThemes = THEMES.filter(t => t.unlocked(state)).length;
  const unlockedIcons = APP_ICONS.filter(i => maxLv >= i.reqLv).length;
  const totalUnlocks = unlockedThemes + unlockedIcons + n99;
  document.getElementById('unlock-badge-count').textContent = totalUnlocks;
  const mobBadge = document.getElementById('mobile-unlock-badge-count');
  if (mobBadge) mobBadge.textContent = totalUnlocks;

  const nextTheme = THEMES.find(t => !t.unlocked(state));
  document.getElementById('next-unlock-text').textContent = nextTheme
    ? `Next Unlock (${nextTheme.reqText}): ${nextTheme.name} Theme!`
    : 'All Themes Unlocked! You rule Mezo Man!';

  const soundBtn = document.getElementById('sound-toggle-btn');
  soundBtn.innerHTML = state.settings.sfx
    ? '<i data-lucide="volume-2" class="w-4 h-4 text-blue-600"></i>'
    : '<i data-lucide="volume-x" class="w-4 h-4 text-rose-500"></i>';
}

function renderTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const active = btn.dataset.tab === state.activeTab;
    btn.className = `tab-btn px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition whitespace-nowrap ${
      active ? 'bg-blue-600 text-white shadow-md' : 'themed-card hover:opacity-90'
    }`;
  });
  document.querySelectorAll('.mobile-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
  });
  document.getElementById('tab-skills').classList.toggle('hidden', state.activeTab !== 'skills');
  document.getElementById('tab-analytics').classList.toggle('hidden', state.activeTab !== 'analytics');
  document.getElementById('tab-leaderboard').classList.toggle('hidden', state.activeTab !== 'leaderboard');
  document.getElementById('tab-armory').classList.toggle('hidden', state.activeTab !== 'armory');
}

function renderQuests() {
  document.getElementById('quests-container').innerHTML = state.quests.map(q => `
    <div class="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
      q.done ? 'bg-emerald-500/20 text-emerald-700 border border-emerald-500/40' : 'themed-elevated text-muted'
    }">
      <span>${q.done ? '✅' : '⬜'}</span>
      <span>${q.label}</span>
    </div>
  `).join('');
}

function renderSkillsGrid() {
  const grid = document.getElementById('skills-grid');
  if (!state.skills.length) {
    grid.innerHTML = `
      <div class="md:col-span-2 xl:col-span-3 themed-card rounded-2xl p-8 text-center space-y-3">
        <div class="text-4xl">⚔️</div>
        <h3 class="text-lg font-black">No Skills Yet</h3>
        <p class="text-xs sm:text-sm text-muted max-w-md mx-auto">Create your first skill (like Calculus, Programming, or Anatomy) and set your mastery hours to start leveling up to 99!</p>
        <button type="button" data-open-new-skill="1" class="btn-3d inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm">
          <span>+ Create Your First Skill</span>
        </button>
      </div>
    `;
    return;
  }
  grid.innerHTML = state.skills.map(sk => {
    const xp = getSkillXp(sk);
    const prog = getLevelProgress(xp);
    const is99 = prog.level >= 99;
    const hrsLeft = Math.max(0, sk.targetHours - sk.hoursLogged);
    const isRunningThis = state.timer.running && state.timer.skillId === sk.id;

    return `
      <div class="themed-card rounded-2xl p-5 flex flex-col justify-between gap-4 relative overflow-hidden ${isRunningThis ? 'ring-2 ring-emerald-500 active-grind-ring' : ''}">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-12 h-12 rounded-2xl themed-elevated flex items-center justify-center text-2xl shrink-0">${sk.emoji}</div>
            <div class="min-w-0">
              <h3 class="font-black text-base sm:text-lg truncate">${sk.name}</h3>
              <p class="text-xs text-muted">${sk.hoursLogged.toFixed(2)} / ${sk.targetHours} hrs ${is99 ? '• MASTERED!' : `• ${hrsLeft.toFixed(1)}h left`}</p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <div class="${is99 ? 'rs-badge-99' : 'rs-badge'} rounded-xl px-2.5 py-1 text-center">
              <div class="text-[9px] font-bold uppercase leading-none opacity-80">LVL</div>
              <div class="text-lg font-black leading-tight">${prog.level}</div>
            </div>
            <button data-delete-skill="${sk.id}" title="Delete Skill" class="p-1.5 rounded-lg themed-elevated text-muted hover:text-rose-500 text-xs">✕</button>
          </div>
        </div>

        <div>
          <div class="flex justify-between text-xs font-bold mb-1.5">
            <span class="text-blue-600">${state.settings.pctMode ? `${((xp / MAX_RS_XP) * 100).toFixed(2)}% Mastered` : `${xp.toLocaleString()} XP`}</span>
            <span class="text-muted">${is99 ? 'MAXED!' : `${prog.xpNeeded.toLocaleString()} XP to Lv ${prog.level + 1}`}</span>
          </div>
          <div class="w-full h-3.5 rounded-full themed-elevated overflow-hidden p-0.5">
            <div class="xp-bar-fill h-full rounded-full" style="width: ${prog.pct.toFixed(1)}%"></div>
          </div>
          <div class="flex justify-between text-[11px] text-muted mt-1">
            <span>${prog.level === 92 ? '⚖️ 92 is half of 99!' : `Next level: ${prog.pct.toFixed(0)}%`}</span>
            <span>${((xp / MAX_RS_XP) * 100).toFixed(1)}% Total</span>
          </div>
        </div>

        <!-- Start / Stop Skill Button (No spam buttons!) -->
        <button data-toggle-skill-timer="${sk.id}" class="btn-3d w-full py-2.5 rounded-xl font-black text-sm flex items-center justify-center gap-2 ${
          isRunningThis ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-white'
        }">
          <span>${isRunningThis ? '⏹ Stop & Bank XP' : '▶ Start Grinding'}</span>
        </button>
      </div>
    `;
  }).join('');
}

function renderTimerPanel() {
  const sel = document.getElementById('timer-skill-select');
  const statusPill = document.getElementById('timer-status-pill');
  const floater = document.getElementById('floating-mezo');

  const secs = Math.floor(state.timer.elapsedSeconds);
  const h = String(Math.floor(secs / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  document.getElementById('timer-display').textContent = `${h}:${m}:${s}`;
  document.getElementById('timer-session-xp').textContent = `+${Math.round(state.timer.sessionXp).toLocaleString()} XP`;

  if (!state.skills.length) {
    state.timer.running = false;
    sel.innerHTML = '<option value="">No skills yet</option>';
    document.getElementById('timer-xp-rate').textContent = '(Create a skill to start grinding)';
    statusPill.textContent = 'Add a Skill';
    statusPill.className = 'text-xs font-black px-2.5 py-1 rounded-full themed-elevated text-muted';
    document.getElementById('timer-start-btn').classList.remove('hidden');
    document.getElementById('timer-stop-btn').classList.add('hidden');
    document.getElementById('timer-stop-btn').classList.remove('flex');
    floater.classList.add('hidden');
    floater.classList.remove('flex');
    return;
  }

  sel.innerHTML = state.skills.map(sk => `<option value="${sk.id}" ${sk.id === state.timer.skillId ? 'selected' : ''}>${sk.emoji} ${sk.name}</option>`).join('');
  const activeSkill = state.skills.find(sk => sk.id === state.timer.skillId) || state.skills[0];
  state.timer.skillId = activeSkill.id;
  const rateInfo = getSkillXpRateInfo(activeSkill);
  document.getElementById('timer-xp-rate').textContent = `(${rateInfo.xpPerHr.toLocaleString()} XP/hr • Lv Boost ${rateInfo.mult.toFixed(1)}x)`;

  statusPill.textContent = state.timer.running ? `⚡ Grinding ${activeSkill.name}` : 'Ready to Start';
  statusPill.className = `text-xs font-black px-2.5 py-1 rounded-full ${
    state.timer.running ? 'bg-emerald-500/20 text-emerald-600' : 'themed-elevated text-muted'
  }`;

  document.getElementById('timer-start-btn').classList.toggle('hidden', state.timer.running);
  document.getElementById('timer-stop-btn').classList.toggle('hidden', !state.timer.running);
  document.getElementById('timer-stop-btn').classList.toggle('flex', state.timer.running);

  floater.classList.toggle('hidden', !state.timer.running);
  floater.classList.toggle('flex', state.timer.running);
  document.getElementById('floating-mezo-text').textContent = `${activeSkill.name}: +${Math.round(state.timer.sessionXp).toLocaleString()} XP`;
}

let selectedHeatmapKey = null;
function updateHeatmapReadout(dateKey) {
  selectedHeatmapKey = dateKey;
  const readout = document.getElementById('heatmap-day-readout');
  if (!readout) return;
  const activity = (state.dailyActivity && typeof state.dailyActivity === 'object') ? state.dailyActivity : {};
  const hrs = Number(activity[dateKey]) || 0;
  const dt = parseLocalDateKey(dateKey);
  const isToday = dateKey === getLocalDateKey();
  const label = dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const prefix = isToday ? `Today (${label})` : label;
  readout.innerHTML = hrs > 0
    ? `${prefix} — <span class="text-emerald-600 font-black">${formatHoursMinutes(hrs)} logged</span>`
    : `${prefix} — <span class="text-muted font-normal">No sessions logged</span>`;
  document.querySelectorAll('[data-heatmap-day]').forEach(el => {
    el.classList.toggle('heatmap-cell-selected', el.dataset.heatmapDay === dateKey);
  });
}

function renderStudyHeatmap() {
  const gridEl = document.getElementById('study-heatmap-grid');
  if (!gridEl) return;
  const streak = computeStreakStats();
  const activity = (state.dailyActivity && typeof state.dailyActivity === 'object') ? state.dailyActivity : {};

  document.getElementById('hm-stat-current').textContent = `${streak.current}d`;
  document.getElementById('hm-stat-best').textContent = `${streak.best}d`;
  document.getElementById('hm-stat-week').textContent = formatHoursMinutes(streak.weekHours);

  const statusEl = document.getElementById('heatmap-streak-status');
  if (streak.todayHours > 0) {
    statusEl.textContent = `🔥 ${streak.current}-day streak active! You've logged ${formatHoursMinutes(streak.todayHours)} today.`;
  } else if (streak.atRiskToday) {
    statusEl.textContent = `⚠️ ${streak.current}-day streak at risk — log a session today to keep it alive!`;
  } else {
    statusEl.textContent = 'Start a focus session today to ignite your daily streak!';
  }

  const weeksCount = 16;
  const today = parseLocalDateKey(streak.todayKey);
  const endSat = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (6 - today.getDay()));
  const startSun = new Date(endSat.getFullYear(), endSat.getMonth(), endSat.getDate() - (weeksCount * 7 - 1));

  const monthLabels = [];
  const weekCols = [];
  let lastMonth = -1;
  for (let w = 0; w < weeksCount; w++) {
    const colStart = new Date(startSun.getFullYear(), startSun.getMonth(), startSun.getDate() + w * 7);
    const m = colStart.getMonth();
    if (m !== lastMonth) {
      monthLabels.push(colStart.toLocaleDateString(undefined, { month: 'short' }));
      lastMonth = m;
    } else {
      monthLabels.push('');
    }
    const cells = [];
    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(colStart.getFullYear(), colStart.getMonth(), colStart.getDate() + d);
      const key = getLocalDateKey(cellDate);
      const isFuture = key > streak.todayKey;
      if (isFuture) {
        cells.push('<div style="width:14px;height:14px"></div>');
      } else {
        const hrs = Number(activity[key]) || 0;
        const lv = getHeatmapLevel(hrs);
        const isToday = key === streak.todayKey;
        const tip = `${cellDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${hrs > 0 ? formatHoursMinutes(hrs) : '0m'}`;
        cells.push(`<button type="button" data-heatmap-day="${key}" title="${tip}" aria-label="${tip}" class="heatmap-cell heatmap-cell-${lv} ${isToday ? 'heatmap-cell-today' : ''}"></button>`);
      }
    }
    weekCols.push(`<div class="flex flex-col gap-1">${cells.join('')}</div>`);
  }

  const monthRowHtml = monthLabels.map(lbl => `<div class="text-[10px] font-bold text-muted leading-none" style="width:14px;overflow:visible;white-space:nowrap">${lbl}</div>`).join('');
  const dayLabelsHtml = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((lbl, idx) =>
    `<div class="text-[10px] font-bold text-muted leading-[14px] text-right pr-1.5" style="height:14px">${idx === 1 || idx === 3 || idx === 5 ? lbl : ''}</div>`
  ).join('');

  gridEl.innerHTML = `
    <div class="flex items-end mb-1.5">
      <div class="w-8 shrink-0"></div>
      <div class="flex gap-1">${monthRowHtml}</div>
    </div>
    <div class="flex">
      <div class="w-8 shrink-0 flex flex-col gap-1">${dayLabelsHtml}</div>
      <div class="flex gap-1">${weekCols.join('')}</div>
    </div>
  `;

  const wrap = document.getElementById('heatmap-scroll-wrap');
  if (wrap) wrap.scrollLeft = wrap.scrollWidth;
  updateHeatmapReadout(selectedHeatmapKey && selectedHeatmapKey <= streak.todayKey ? selectedHeatmapKey : streak.todayKey);
}

function formatMonthKeyLabel(monthKey) {
  const [y, m] = String(monthKey).split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, 1);
  return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function renderMonthlyHistory() {
  const listEl = document.getElementById('monthly-history-list');
  if (!listEl) return;
  const baseline = syncMonthlyBaseline(state);
  const history = (state.monthlyHistory && typeof state.monthlyHistory === 'object') ? state.monthlyHistory : {};

  const rows = [{ key: baseline.monthlyKey, hours: baseline.monthlyHours, current: true }];
  Object.entries(history)
    .filter(([k]) => /^\d{4}-\d{2}$/.test(k) && k !== baseline.monthlyKey)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 11)
    .forEach(([key, hrs]) => rows.push({ key, hours: Math.max(0, Number(hrs) || 0), current: false }));

  const maxHrs = Math.max(0.01, ...rows.map(r => r.hours));
  const bestHrs = Math.max(...rows.map(r => r.hours));
  const activeMonths = rows.filter(r => r.hours > 0);
  const avgHrs = activeMonths.length ? activeMonths.reduce((s, r) => s + r.hours, 0) / activeMonths.length : 0;

  const lifeEl = document.getElementById('mh-stat-lifetime');
  const avgEl = document.getElementById('mh-stat-avg');
  const subEl = document.getElementById('monthly-history-subtitle');
  if (lifeEl) lifeEl.textContent = formatHoursMinutes(baseline.lifetimeHours);
  if (avgEl) avgEl.textContent = formatHoursMinutes(avgHrs);

  if (subEl) {
    const prevRow = rows[1];
    if (prevRow && prevRow.hours > 0) {
      const diff = baseline.monthlyHours - prevRow.hours;
      const prevShort = formatMonthKeyLabel(prevRow.key).split(' ')[0];
      subEl.textContent = diff >= 0
        ? `🔥 Up ${formatHoursMinutes(diff)} compared to ${prevShort}!`
        : `${formatHoursMinutes(Math.abs(diff))} behind ${prevShort} so far — keep grinding!`;
    } else {
      subEl.textContent = 'Each month is archived automatically when the 1st arrives.';
    }
  }

  listEl.innerHTML = rows.map(r => {
    const pct = r.hours > 0 ? Math.max(4, Math.round((r.hours / maxHrs) * 100)) : 0;
    const isBest = r.hours > 0 && r.hours === bestHrs && rows.length > 1;
    return `
      <div class="p-3 rounded-xl themed-elevated ${r.current ? 'ring-1 ring-blue-500/60' : ''}">
        <div class="flex items-center justify-between gap-2 mb-1.5 text-xs sm:text-sm">
          <div class="flex items-center gap-2 font-black min-w-0">
            <span class="truncate">${formatMonthKeyLabel(r.key)}</span>
            ${r.current ? '<span class="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white shrink-0">THIS MONTH</span>' : ''}
            ${isBest ? '<span class="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 shrink-0">🏆 BEST</span>' : ''}
          </div>
          <span class="font-mono font-black text-blue-600 shrink-0">${formatHoursMinutes(r.hours)}</span>
        </div>
        <div class="w-full h-2 rounded-full bg-black/10 overflow-hidden">
          <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%; background:${r.current ? 'var(--accent-primary)' : 'var(--accent-success)'};"></div>
        </div>
      </div>
    `;
  }).join('');
}

let xpChart = null;
function renderAnalytics() {
  renderStudyHeatmap();
  renderMonthlyHistory();
  const sel = document.getElementById('chart-skill-select');
  const skill = state.skills.length ? (state.skills.find(s => s.id === state.selectedChartSkillId) || state.skills[0]) : null;
  sel.innerHTML = skill
    ? state.skills.map(s => `<option value="${s.id}" ${s.id === skill.id ? 'selected' : ''}>${s.emoji} ${s.name}</option>`).join('')
    : '<option value="">No skills yet</option>';
  const curLvl = skill ? getLevelFromXp(getSkillXp(skill)) : 0;

  document.getElementById('milestone-table').innerHTML = skill
    ? [5, 15, 35, 60, 75, 92, 99].map(lv => {
        const hrs = getHoursForLevel(lv, skill.targetHours);
        const done = curLvl >= lv;
        return `
          <div class="flex items-center justify-between p-2.5 rounded-xl themed-elevated ${done ? 'border border-emerald-500/50' : ''}">
            <span class="font-bold">${done ? '✅' : '🔒'} Level ${lv} ${lv === 92 ? '(50% XP)' : lv === 99 ? '(MASTER)' : ''}</span>
            <span class="font-mono font-black text-blue-600">${formatHoursMinutes(hrs)}</span>
          </div>
        `;
      }).join('')
    : '<div class="text-xs text-muted p-3 rounded-xl themed-elevated">Create a skill to view its Level 1 → 99 milestone hours.</div>';

  document.getElementById('activity-log').innerHTML = state.logs.length
    ? state.logs.map(l => `
        <div class="flex items-center justify-between p-2.5 rounded-xl themed-elevated text-xs sm:text-sm">
          <div class="flex items-center gap-2 font-bold">
            <span>${l.emoji}</span>
            <span>${l.skillName}</span>
            <span class="text-muted font-normal">(${l.minutes}m)</span>
          </div>
          <div class="flex items-center gap-3">
            <span class="font-black text-emerald-600">+${l.xp.toLocaleString()} XP</span>
            <span class="text-xs text-muted">${l.ts}</span>
          </div>
        </div>
      `).join('')
    : '<div class="text-xs text-muted p-3">No sessions logged yet. Hit Start Grinding to record your first session!</div>';

  const ctx = document.getElementById('xp-curve-chart').getContext('2d');
  const labels = [], dataPts = [], pointColors = [];
  for (let lv = 1; lv <= 99; lv += 2) {
    labels.push(`Lv ${lv}`);
    dataPts.push(RS_XP_TABLE[lv]);
    pointColors.push(lv <= curLvl ? '#16a34a' : 'rgba(37,99,235,0.35)');
  }
  if (xpChart) xpChart.destroy();
  xpChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: skill ? `${skill.name} XP` : 'XP Curve',
        data: dataPts,
        borderColor: '#2563eb',
        backgroundColor: 'rgba(37, 99, 235, 0.12)',
        pointBackgroundColor: pointColors,
        pointRadius: 4,
        fill: true,
        tension: 0.35
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#64748b', maxTicksLimit: 10 }, grid: { color: 'rgba(148,163,184,0.15)' } },
        y: { ticks: { color: '#64748b', callback: v => (v / 1e6).toFixed(1) + 'M' }, grid: { color: 'rgba(148,163,184,0.15)' } }
      }
    }
  });
}

function renderArmory() {
  const maxLv = getMaxSkillLevel();
  document.getElementById('themes-grid').innerHTML = THEMES.map(t => {
    const unlocked = t.unlocked(state);
    const active = state.theme === t.id;
    return `
      <div class="themed-elevated rounded-2xl p-4 flex flex-col justify-between gap-3 ${active ? 'ring-2 ring-blue-600' : ''}">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl shrink-0 border border-black/10" style="background: ${t.preview}"></div>
          <div>
            <div class="font-black text-sm">${t.name}</div>
            <div class="text-xs text-muted">${t.desc}</div>
          </div>
        </div>
        <button data-select-theme="${t.id}" ${!unlocked ? 'disabled' : ''} class="btn-3d w-full py-2 rounded-xl text-xs font-black ${
          active ? 'bg-emerald-500 text-white' : unlocked ? 'bg-amber-400 text-slate-950' : 'bg-slate-300 text-slate-600 cursor-not-allowed'
        }">
          ${active ? '✓ Equipped' : unlocked ? 'Equip Theme' : `🔒 ${t.reqText}`}
        </button>
      </div>
    `;
  }).join('');

  document.getElementById('icons-grid').innerHTML = APP_ICONS.map(ic => {
    const unlocked = maxLv >= ic.reqLv;
    const active = state.appIcon === ic.icon;
    return `
      <button data-select-icon="${ic.icon}" ${!unlocked ? 'disabled' : ''} class="themed-elevated rounded-2xl p-3 text-center transition ${
        active ? 'ring-2 ring-blue-600' : unlocked ? 'hover:scale-105' : 'opacity-50 cursor-not-allowed'
      }">
        <div class="text-3xl mb-1">${ic.icon}</div>
        <div class="text-xs font-black">${ic.name}</div>
        <div class="text-[10px] text-muted">${unlocked ? (active ? 'Equipped' : 'Click to Equip') : `🔒 Lv ${ic.reqLv}`}</div>
      </button>
    `;
  }).join('');

  document.getElementById('capes-grid').innerHTML = state.skills.length
    ? state.skills.map(sk => {
        const lvl = getLevelFromXp(getSkillXp(sk));
        const is99 = lvl >= 99;
        return `
          <div class="themed-elevated rounded-2xl p-4 flex items-center gap-3 ${is99 ? 'border-2 border-amber-400 bg-amber-400/10' : 'opacity-65'}">
            <div class="text-3xl">${is99 ? '🧥' : '🔒'}</div>
            <div>
              <div class="font-black text-sm">${sk.name} Mastery Cape</div>
              <div class="text-xs text-muted">${is99 ? `Unlocked! ${sk.emoji} Trim` : `Level ${lvl} / 99`}</div>
            </div>
          </div>
        `;
      }).join('')
    : '<div class="sm:col-span-2 lg:col-span-3 themed-elevated rounded-2xl p-4 text-xs text-muted">Create a skill and reach Level 99 to unlock its trimmed Mastery Cape!</div>';
}

function syncSettingsUI() {
  document.getElementById('set-sound-sfx').checked = state.settings.sfx;
  document.getElementById('set-volume').value = state.settings.volume;
  document.getElementById('set-volume-label').textContent = state.settings.volume + '%';
  document.getElementById('set-fanfare').checked = state.settings.fanfare;
  document.getElementById('set-confetti').checked = state.settings.confetti;
  document.getElementById('set-shake').checked = state.settings.shake;
  document.getElementById('set-floatxp').checked = state.settings.floatXp;
  document.getElementById('set-animations').checked = state.settings.animations;
  document.getElementById('set-pct-mode').checked = state.settings.pctMode;
}

function renderAll() {
  applyTheme();
  renderHud();
  renderTabs();
  renderQuests();
  renderSkillsGrid();
  renderTimerPanel();
  syncSettingsUI();
  if (state.activeTab === 'analytics') renderAnalytics();
  if (state.activeTab === 'armory') renderArmory();
  if (state.activeTab === 'leaderboard' && typeof window.renderLeaderboardTab === 'function') window.renderLeaderboardTab();
  if (window.lucide) lucide.createIcons();
}

// =========================================================
// 8. TIMER LOOP & CONTROLS
// =========================================================
let timerInterval = null;
let lastTimerTickAt = null;
function syncWallClockTimer() {
  if (!state.timer.running) { lastTimerTickAt = null; return; }
  const now = Date.now();
  if (!lastTimerTickAt) { lastTimerTickAt = now; return; }
  const deltaRealSec = Math.max(0, (now - lastTimerTickAt) / 1000);
  lastTimerTickAt = now;
  const skill = state.skills.find(s => s.id === state.timer.skillId) || state.skills[0];
  if (!skill) { state.timer.running = false; lastTimerTickAt = null; return; }
  state.timer.elapsedSeconds += deltaRealSec;
  const curXp = getSkillXp(skill);
  const projectedXp = getSkillXp({ targetHours: skill.targetHours, hoursLogged: skill.hoursLogged + (state.timer.elapsedSeconds / 3600) });
  state.timer.sessionXp = Math.max(0, projectedXp - curXp);
  renderTimerPanel();
}
function startTimerLoop() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(syncWallClockTimer, 1000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.timer.running) syncWallClockTimer();
});

function stopAndBankTimer(anchorEl) {
  syncWallClockTimer();
  const hrs = state.timer.elapsedSeconds / 3600;
  const skillId = state.timer.skillId;
  state.timer.running = false;
  lastTimerTickAt = null;
  state.timer.elapsedSeconds = 0;
  state.timer.sessionXp = 0;
  if (hrs > 0) bankHoursToSkill(skillId, hrs, anchorEl);
  else renderAll();
}

// Left Drawer Controls
function openDrawer() {
  const bd = document.getElementById('left-drawer-backdrop');
  const pn = document.getElementById('left-drawer-panel');
  bd.classList.remove('hidden');
  requestAnimationFrame(() => pn.classList.remove('-translate-x-full'));
}
function closeDrawer() {
  const bd = document.getElementById('left-drawer-backdrop');
  const pn = document.getElementById('left-drawer-panel');
  pn.classList.add('-translate-x-full');
  setTimeout(() => bd.classList.add('hidden'), 260);
}

document.getElementById('open-drawer-btn').addEventListener('click', openDrawer);
document.getElementById('close-drawer-btn').addEventListener('click', closeDrawer);
document.getElementById('left-drawer-backdrop').addEventListener('click', (e) => {
  if (e.target.id === 'left-drawer-backdrop') closeDrawer();
});

// Settings Listeners
document.getElementById('set-sound-sfx').addEventListener('change', (e) => { state.settings.sfx = e.target.checked; saveState(); renderHud(); if (window.lucide) lucide.createIcons(); });
document.getElementById('set-volume').addEventListener('input', (e) => { state.settings.volume = Number(e.target.value); document.getElementById('set-volume-label').textContent = state.settings.volume + '%'; saveState(); });
document.getElementById('set-fanfare').addEventListener('change', (e) => { state.settings.fanfare = e.target.checked; saveState(); });
document.getElementById('set-confetti').addEventListener('change', (e) => { state.settings.confetti = e.target.checked; saveState(); });
document.getElementById('set-shake').addEventListener('change', (e) => { state.settings.shake = e.target.checked; saveState(); });
document.getElementById('set-floatxp').addEventListener('change', (e) => { state.settings.floatXp = e.target.checked; saveState(); });
document.getElementById('set-animations').addEventListener('change', (e) => { state.settings.animations = e.target.checked; saveState(); applyTheme(); });
document.getElementById('set-pct-mode').addEventListener('change', (e) => { state.settings.pctMode = e.target.checked; saveState(); renderSkillsGrid(); });

// Guided Onboarding
let onboardIdx = 0;
function showOnboarding(idx = 0) {
  onboardIdx = idx;
  const step = ONBOARDING_STEPS[onboardIdx];
  document.getElementById('onboard-img').src = step.img;
  document.getElementById('onboard-step-badge').textContent = `Step ${onboardIdx + 1} of ${ONBOARDING_STEPS.length}`;
  document.getElementById('onboard-title').textContent = step.title;
  document.getElementById('onboard-desc').textContent = step.desc;
  document.getElementById('onboard-prev-btn').classList.toggle('invisible', onboardIdx === 0);
  document.getElementById('onboard-next-btn').textContent = onboardIdx === ONBOARDING_STEPS.length - 1 ? "Let's Grind! 🚀" : 'Next →';
  document.getElementById('onboard-dots').innerHTML = ONBOARDING_STEPS.map((_, i) =>
    `<span class="w-2.5 h-2.5 rounded-full ${i === onboardIdx ? 'bg-blue-600 scale-125' : 'bg-slate-300'}"></span>`
  ).join('');
  const modal = document.getElementById('onboarding-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

document.getElementById('onboard-prev-btn').addEventListener('click', () => {
  if (onboardIdx > 0) showOnboarding(onboardIdx - 1);
});
document.getElementById('onboard-next-btn').addEventListener('click', () => {
  if (onboardIdx < ONBOARDING_STEPS.length - 1) {
    showOnboarding(onboardIdx + 1);
  } else {
    state.onboarded = true;
    saveState();
    const modal = document.getElementById('onboarding-modal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    fireConfetti(false);
    sfxXpGain();
  }
});
document.getElementById('replay-onboarding-btn').addEventListener('click', () => {
  closeDrawer();
  showOnboarding(0);
});

// Global Click Delegation
document.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('.tab-btn, .mobile-tab-btn');
  if (tabBtn) { state.activeTab = tabBtn.dataset.tab; renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }

  const toggleSkillBtn = e.target.closest('[data-toggle-skill-timer]');
  if (toggleSkillBtn) {
    const skId = toggleSkillBtn.dataset.toggleSkillTimer;
    if (state.timer.running && state.timer.skillId === skId) {
      stopAndBankTimer(toggleSkillBtn);
    } else {
      if (state.timer.running) stopAndBankTimer(toggleSkillBtn);
      state.timer.skillId = skId;
      state.timer.running = true;
      sfxXpGain();
      setMascotQuote('grinding', true);
      renderAll();
    }
    return;
  }

  const delBtn = e.target.closest('[data-delete-skill]');
  if (delBtn) { deleteSkill(delBtn.dataset.deleteSkill); return; }

  const themeBtn = e.target.closest('[data-select-theme]');
  if (themeBtn && !themeBtn.disabled) { state.theme = themeBtn.dataset.selectTheme; saveState(); renderAll(); return; }

  const iconBtn = e.target.closest('[data-select-icon]');
  if (iconBtn && !iconBtn.disabled) { state.appIcon = iconBtn.dataset.selectIcon; saveState(); renderAll(); return; }

  const hmCell = e.target.closest('[data-heatmap-day]');
  if (hmCell) { updateHeatmapReadout(hmCell.dataset.heatmapDay); return; }

  const openNewSkill = e.target.closest('[data-open-new-skill]');
  if (openNewSkill) { document.getElementById('new-skill-btn').click(); return; }

  const presetBtn = e.target.closest('.preset-hr-btn');
  if (presetBtn) { document.getElementById('input-skill-hours').value = presetBtn.dataset.presetHours; updateNewSkillPreview(); }
});

document.addEventListener('mouseover', (e) => {
  const hmCell = e.target.closest('[data-heatmap-day]');
  if (hmCell) updateHeatmapReadout(hmCell.dataset.heatmapDay);
});

document.getElementById('timer-skill-select').addEventListener('change', (e) => { state.timer.skillId = e.target.value; renderTimerPanel(); });
document.getElementById('chart-skill-select').addEventListener('change', (e) => { state.selectedChartSkillId = e.target.value; renderAnalytics(); });
document.getElementById('timer-start-btn').addEventListener('click', () => {
  if (!state.skills.length) { document.getElementById('new-skill-btn').click(); return; }
  state.timer.running = true;
  sfxXpGain();
  setMascotQuote('grinding', true);
  renderAll();
});
document.getElementById('timer-stop-btn').addEventListener('click', (e) => stopAndBankTimer(e.currentTarget));
document.getElementById('sound-toggle-btn').addEventListener('click', () => { state.settings.sfx = !state.settings.sfx; saveState(); renderAll(); });
document.getElementById('poke-mascot-btn').addEventListener('click', () => { sfxXpGain(); setMascotQuote('idle', false); });
document.getElementById('mascot-avatar-img').addEventListener('click', () => { sfxXpGain(); setMascotQuote('idle', true); });
document.getElementById('app-icon-btn').addEventListener('click', () => { state.activeTab = 'armory'; renderAll(); });

// New Skill Modal
let selectedNewEmoji = SKILL_EMOJIS[0];
function renderEmojiPicker() {
  document.getElementById('emoji-picker').innerHTML = SKILL_EMOJIS.map(em => `
    <button type="button" data-pick-emoji="${em}" class="w-9 h-9 rounded-xl text-lg flex items-center justify-center ${
      em === selectedNewEmoji ? 'bg-amber-400 text-slate-950 scale-110' : 'themed-elevated'
    }">${em}</button>
  `).join('');
}
function updateNewSkillPreview() {
  const hrs = Math.max(1, Number(document.getElementById('input-skill-hours').value) || 100);
  const lv2Hrs = getHoursForLevel(2, hrs);
  const lv5Hrs = getHoursForLevel(5, hrs);
  const lv92Hrs = getHoursForLevel(92, hrs);
  document.getElementById('new-skill-preview').innerHTML = `
    <div>⚡ <strong>Level 2</strong> in ~${formatHoursMinutes(lv2Hrs)} • <strong>Level 5</strong> in ~${formatHoursMinutes(lv5Hrs)}</div>
    <div>⚖️ <strong>Level 92 (50% XP)</strong> in ${formatHoursMinutes(lv92Hrs)} • <strong>Level 99</strong> in ${formatHoursMinutes(hrs)}</div>
  `;
}
document.getElementById('emoji-picker').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pick-emoji]');
  if (btn) { selectedNewEmoji = btn.dataset.pickEmoji; renderEmojiPicker(); }
});
document.getElementById('input-skill-hours').addEventListener('input', updateNewSkillPreview);
document.getElementById('new-skill-btn').addEventListener('click', () => {
  renderEmojiPicker(); updateNewSkillPreview();
  const m = document.getElementById('new-skill-modal'); m.classList.remove('hidden'); m.classList.add('flex');
});
document.getElementById('close-new-skill-modal').addEventListener('click', () => {
  const m = document.getElementById('new-skill-modal'); m.classList.add('hidden'); m.classList.remove('flex');
});
document.getElementById('new-skill-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = document.getElementById('input-skill-name').value.trim();
  const targetHours = Math.max(1, Number(document.getElementById('input-skill-hours').value) || 100);
  if (!name) return;
  const newSkill = { id: 'sk_' + Date.now(), name, emoji: selectedNewEmoji, targetHours, hoursLogged: 0 };
  state.skills.unshift(newSkill);
  state.timer.skillId = newSkill.id;
  state.selectedChartSkillId = newSkill.id;
  saveState();
  document.getElementById('input-skill-name').value = '';
  document.getElementById('new-skill-modal').classList.add('hidden');
  sfxXpGain(); fireConfetti(false); renderAll();
});

document.getElementById('close-levelup-modal').addEventListener('click', () => {
  const m = document.getElementById('levelup-modal'); m.classList.add('hidden'); m.classList.remove('flex');
  setMascotQuote('idle', false);
});

// Reset All Progress inside Left Drawer
document.getElementById('reset-progress-btn').addEventListener('click', () => {
  if (!confirm('Reset all local skill progress back to Level 1?')) return;
  closeDrawer();
  const keptFaculty = state.faculty || '';
  state = defaultState();
  state.faculty = keptFaculty;
  saveState(); renderAll();
  showOnboarding(0);
});

// Register iOS PWA Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// =========================================================
// 9. IPHONE ADD TO HOME SCREEN PROMPT
// =========================================================
const IOS_A2HS_DISMISSED_KEY = 'mezoman_ios_a2hs_dismissed';

function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandaloneMode() {
  return window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

function isNonSafariIosBrowser() {
  return /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram/i.test(navigator.userAgent || '');
}

function closeIosInstallModal(permanent = false) {
  const modal = document.getElementById('ios-install-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  if (permanent) {
    try { localStorage.setItem(IOS_A2HS_DISMISSED_KEY, '1'); } catch (e) {}
  }
}

function maybeShowIosInstallPrompt() {
  if (!isIosDevice() || isStandaloneMode()) return;
  try {
    if (localStorage.getItem(IOS_A2HS_DISMISSED_KEY) === '1') return;
  } catch (e) {}

  const modal = document.getElementById('ios-install-modal');
  if (!modal) return;

  const safariNote = document.getElementById('ios-install-safari-note');
  if (safariNote) safariNote.classList.toggle('hidden', !isNonSafariIosBrowser());

  let attempts = 0;
  const maxAttempts = 600; // Stop waiting after ~5 minutes
  const tryOpen = () => {
    const blockingIds = ['onboarding-modal', 'account-modal', 'levelup-modal', 'new-skill-modal'];
    const anyOpen = blockingIds.some(id => {
      const el = document.getElementById(id);
      return el && !el.classList.contains('hidden');
    });
    if (anyOpen) {
      if (++attempts < maxAttempts) setTimeout(tryOpen, 500);
      return;
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide) lucide.createIcons();
  };

  setTimeout(tryOpen, 650);
}

const iosInstallModalEl = document.getElementById('ios-install-modal');
if (iosInstallModalEl) {
  document.getElementById('ios-install-close')?.addEventListener('click', () => closeIosInstallModal(false));
  document.getElementById('ios-install-later')?.addEventListener('click', () => closeIosInstallModal(false));
  document.getElementById('ios-install-dismiss')?.addEventListener('click', () => closeIosInstallModal(true));
  iosInstallModalEl.addEventListener('click', (e) => {
    if (e.target.id === 'ios-install-modal') closeIosInstallModal(false);
  });
}

// Boot
renderAll();
startTimerLoop();
if (!state.onboarded) {
  showOnboarding(0);
}
maybeShowIosInstallPrompt();
