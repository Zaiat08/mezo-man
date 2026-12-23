// =========================================================
// MEZO MAN — FIREBASE CLOUD SYNC + FACULTY XP LEADERBOARDS
// =========================================================
(function initMezoCloudSync() {
  const ACCOUNT_KEY = 'mezoman_account_v1';
  const CLIENT_ID = 'dev_' + Math.random().toString(36).slice(2, 10);

  const FACULTIES = [
    { name: 'Dentistry', emoji: '🦷', color: '#38bdf8' },
    { name: 'Pharmacy', emoji: '💊', color: '#34d399' },
    { name: 'Physical Therapy', emoji: '🦴', color: '#22d3ee' },
    { name: 'Biotechnology', emoji: '🧬', color: '#a855f7' },
    { name: 'Nutrition & Food Technology', emoji: '🥗', color: '#84cc16' },
    { name: 'Engineering', emoji: '⚙️', color: '#f97316' },
    { name: 'Computer Science', emoji: '💻', color: '#3b82f6' },
    { name: 'Management Sciences', emoji: '📊', color: '#eab308' },
    { name: 'Mass Communication', emoji: '🎙️', color: '#ec4899' },
    { name: 'Arts & Design', emoji: '🎨', color: '#f43f5e' },
    { name: 'Languages', emoji: '🌍', color: '#14b8a6' }
  ];
  window.MEZO_FACULTIES = FACULTIES;

  let db = null;
  let currentAccount = null;
  let unsubscribeSnapshot = null;
  let cloudPushTimer = null;
  let hasPendingCloudPush = false;
  let lastCloudTimestamp = 0;
  let lastPushedStateJson = '';
  const CLOUD_PUSH_DEBOUNCE_MS = 2500;
  const LB_PUSH_SIG_KEY = 'mezoman_lb_sig_v1';
  let lastPushedLbSig = '';
  try { lastPushedLbSig = localStorage.getItem(LB_PUSH_SIG_KEY) || ''; } catch (e) {}
  const MONTHLY_HISTORY_SYNC_KEY = 'mezoman_mh_sync_v1';
  const MONTHLY_HISTORY_TTL_MS = 7 * 24 * 60 * 60 * 1000; // Sync monthlyHistory to cloud at most once per week per user
  let monthlyHistorySyncMeta = { username: '', pushedAt: 0, sig: '' };
  try {
    const rawMhMeta = localStorage.getItem(MONTHLY_HISTORY_SYNC_KEY);
    if (rawMhMeta) {
      const parsedMhMeta = JSON.parse(rawMhMeta);
      if (parsedMhMeta && typeof parsedMhMeta === 'object') {
        monthlyHistorySyncMeta = {
          username: String(parsedMhMeta.username || ''),
          pushedAt: Number(parsedMhMeta.pushedAt) || 0,
          sig: String(parsedMhMeta.sig || '')
        };
      }
    }
  } catch (e) {}
  const LEADERBOARD_CACHE_KEY = 'mezoman_lb_cache_v1';
  const LEADERBOARD_TTL_MS = 10 * 60 * 1000; // Strict 10-minute cooldown (persisted across reloads)
  let leaderboardEntries = [];
  let lastLeaderboardFetchAt = 0;
  let isFetchingLeaderboard = false;
  let lastLeaderboardError = null;
  try {
    const rawCache = localStorage.getItem(LEADERBOARD_CACHE_KEY);
    if (rawCache) {
      const parsedCache = JSON.parse(rawCache);
      if (parsedCache && Array.isArray(parsedCache.entries) && parsedCache.entries.length > 0) {
        leaderboardEntries = parsedCache.entries;
        lastLeaderboardFetchAt = Number(parsedCache.fetchedAt) || 0;
      }
    }
  } catch (e) {}
  let studentFilterFaculty = 'ALL';
  let leaderboardMode = 'monthly'; // 'monthly' | 'lifetime'

  function getCurrentMonthKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  function getMonthPeriodMeta(date = new Date()) {
    const monthKey = getCurrentMonthKey(date);
    const monthLabel = date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const nextFirst = new Date(date.getFullYear(), date.getMonth() + 1, 1);
    const nextResetLabel = nextFirst.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return { monthKey, monthLabel, nextResetLabel };
  }

  function getEffectiveMonthlyHours(entry, currentMonthKey) {
    if (!entry || entry.monthlyKey !== currentMonthKey) return 0;
    const lifetime = Math.max(0, Number(entry.totalHours) || 0);
    if (typeof entry.monthStartHours === 'number' && isFinite(entry.monthStartHours)) {
      const baseline = Math.max(0, Math.min(lifetime, entry.monthStartHours));
      return +(Math.max(0, lifetime - baseline)).toFixed(2);
    }
    return +(Math.min(lifetime, Math.max(0, Number(entry.monthlyHours) || 0))).toFixed(2);
  }

  function getFacultyObj(name) {
    return FACULTIES.find(f => f.name === name) || null;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function hashPin(username, pin) {
    const str = `mezoman_v1:${username}:${pin}`;
    let h1 = 0xdeadbeef ^ str.length, h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  function normalizeUsername(raw) {
    return raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  }

  function computeLocalStats() {
    const monthlyKey = getCurrentMonthKey();
    if (typeof state === 'undefined' || !Array.isArray(state.skills)) {
      return { totalXp: 0, totalLevel: 0, totalHours: 0, monthStartHours: 0, monthlyHours: 0, monthlyKey };
    }
    const baseline = (typeof window.syncMonthlyBaseline === 'function')
      ? window.syncMonthlyBaseline(state)
      : { lifetimeHours: 0, monthStartHours: 0, monthlyHours: 0, monthlyKey };
    let totalXp = 0;
    for (const sk of state.skills) {
      if (typeof getSkillXp === 'function') totalXp += getSkillXp(sk);
    }
    const totalLevel = typeof getTotalLevel === 'function' ? getTotalLevel() : state.skills.length;
    return {
      totalXp: Math.round(totalXp),
      totalLevel,
      totalHours: +baseline.lifetimeHours.toFixed(2),
      monthStartHours: +baseline.monthStartHours.toFixed(2),
      monthlyHours: +baseline.monthlyHours.toFixed(2),
      monthlyKey: baseline.monthlyKey
    };
  }

  function formatHoursCompact(hrs) {
    const totalMins = Math.round(Math.max(0, Number(hrs) || 0) * 60);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h === 0) return `${m}m`;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }

  function buildFacultyOptionsHtml(selected, includePlaceholder = true) {
    const opts = [];
    if (includePlaceholder) {
      opts.push(`<option value="" ${!selected ? 'selected' : ''}>Select your faculty...</option>`);
    }
    for (const f of FACULTIES) {
      opts.push(`<option value="${f.name}" ${selected === f.name ? 'selected' : ''}>${f.emoji} ${f.name}</option>`);
    }
    return opts.join('');
  }

  function injectCloudUi() {
    const soundBtn = document.getElementById('sound-toggle-btn');
    if (soundBtn && !document.getElementById('account-sync-btn')) {
      const btn = document.createElement('button');
      btn.id = 'account-sync-btn';
      btn.title = 'Cloud Account Sync';
      btn.className = 'themed-elevated px-2.5 py-2 rounded-xl hover:opacity-90 transition text-xs font-extrabold flex items-center gap-1.5';
      btn.innerHTML = '<span id="account-sync-dot">☁️</span><span id="account-sync-label">Sign In</span>';
      soundBtn.parentNode.insertBefore(btn, soundBtn);
    }

    if (!document.getElementById('account-modal')) {
      const modal = document.createElement('div');
      modal.id = 'account-modal';
      modal.className = 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm hidden items-center justify-center p-4';
      modal.innerHTML = `
        <div class="themed-card rounded-3xl max-w-md w-full p-6 pop-in shadow-2xl">
          <div class="flex items-center justify-between mb-3">
            <h3 class="text-xl font-black">☁️ Mezo Cloud Sync</h3>
            <button id="close-account-modal" class="p-1.5 rounded-lg themed-elevated hover:opacity-80 text-sm font-bold">✕</button>
          </div>
          <p class="text-xs text-muted mb-4">Enter a username, PIN, and your faculty to sync across devices and compete on the Faculty XP Leaderboard.</p>
          <form id="account-login-form" class="space-y-3">
            <div>
              <label class="block text-xs font-bold uppercase text-muted mb-1">Username</label>
              <input id="account-username-input" type="text" required minlength="2" maxlength="24" autocomplete="username" placeholder="e.g. JohnDoe" class="w-full themed-elevated rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label class="block text-xs font-bold uppercase text-muted mb-1">PIN / Passcode (4+ characters)</label>
              <input id="account-pin-input" type="password" required minlength="4" maxlength="32" autocomplete="current-password" placeholder="••••" class="w-full themed-elevated rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label class="block text-xs font-bold uppercase text-muted mb-1">Faculty</label>
              <select id="account-faculty-input" class="w-full themed-elevated rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500">
                ${buildFacultyOptionsHtml('', true)}
              </select>
            </div>
            <div id="account-error-box" class="hidden p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-500 text-xs font-bold"></div>
            <button id="account-submit-btn" type="submit" class="btn-3d w-full py-3 rounded-xl bg-blue-600 text-white font-black text-sm">Link &amp; Sync Account</button>
            <button id="account-skip-btn" type="button" class="w-full py-2 rounded-xl themed-elevated text-xs font-bold text-muted hover:opacity-80">Continue Local Only (No Cloud Sync)</button>
          </form>
          <div id="account-connected-view" class="hidden space-y-3">
            <div class="p-3.5 rounded-2xl themed-elevated flex items-center justify-between">
              <div>
                <div class="text-xs text-muted font-bold">Linked Account</div>
                <div id="account-connected-name" class="text-base font-black text-emerald-500">@user</div>
              </div>
              <span id="account-status-pill" class="text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-500">● Live Sync</span>
            </div>
            <div>
              <label class="block text-xs font-bold uppercase text-muted mb-1">Your Faculty</label>
              <select id="account-connected-faculty" class="w-full themed-elevated rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500">
                ${buildFacultyOptionsHtml('', true)}
              </select>
            </div>
            <button id="account-force-sync-btn" type="button" class="btn-3d w-full py-2.5 rounded-xl bg-blue-600 text-white font-black text-sm">Sync Now ↻</button>
            <button id="account-signout-btn" type="button" class="w-full py-2.5 rounded-xl themed-elevated text-rose-500 font-bold text-xs hover:opacity-80">Sign Out / Switch Username</button>
            <button id="account-delete-open-btn" type="button" class="w-full py-2 rounded-xl border border-rose-500/40 text-rose-500 font-bold text-xs hover:bg-rose-500/10 transition">🗑️ Delete Account</button>
            <div id="account-delete-panel" class="hidden p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/40 space-y-2.5">
              <div class="text-xs font-black text-rose-500">⚠️ Permanently Delete Account</div>
              <p class="text-[11px] text-muted leading-snug">This removes your cloud profile, leaderboard entry, and local progress.</p>
              <div id="account-delete-step1" class="space-y-2">
                <label class="block text-[11px] font-bold uppercase text-muted">Enter your PIN / Passcode to confirm</label>
                <input id="account-delete-pin-input" type="password" autocomplete="current-password" placeholder="••••" class="w-full themed-elevated rounded-xl px-3 py-2 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-rose-500" />
                <div class="flex gap-2">
                  <button id="account-delete-verify-btn" type="button" class="flex-1 py-2 rounded-xl bg-rose-600 text-white font-black text-xs hover:opacity-90">Confirm PIN</button>
                  <button id="account-delete-cancel-btn" type="button" class="px-3 py-2 rounded-xl themed-elevated text-xs font-bold text-muted hover:opacity-80">Cancel</button>
                </div>
              </div>
              <div id="account-delete-step2" class="hidden space-y-2">
                <p class="text-[11px] font-bold text-rose-500">PIN verified. Hold the button below for 2 seconds to permanently delete your account.</p>
                <button id="account-delete-hold-btn" type="button" style="user-select:none;-webkit-user-select:none;touch-action:none;" class="relative overflow-hidden w-full py-3 rounded-xl bg-rose-600/80 text-white font-black text-xs border border-rose-500 active:scale-[0.99] transition">
                  <span id="account-delete-hold-fill" class="absolute inset-y-0 left-0 bg-rose-700 pointer-events-none" style="width:0%;"></span>
                  <span id="account-delete-hold-label" class="relative z-10 pointer-events-none">Hold to Delete Account</span>
                </button>
                <button id="account-delete-cancel-btn2" type="button" class="w-full py-1.5 rounded-xl themed-elevated text-xs font-bold text-muted hover:opacity-80">Cancel</button>
              </div>
              <div id="account-delete-error" class="hidden p-2 rounded-xl bg-rose-500/20 border border-rose-500/50 text-rose-500 text-xs font-bold"></div>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }
  }

  function updateAccountHud(statusText = null) {
    const dot = document.getElementById('account-sync-dot');
    const lbl = document.getElementById('account-sync-label');
    const pill = document.getElementById('account-status-pill');
    const connName = document.getElementById('account-connected-name');
    const loginForm = document.getElementById('account-login-form');
    const connView = document.getElementById('account-connected-view');
    const connFac = document.getElementById('account-connected-faculty');
    const loginFac = document.getElementById('account-faculty-input');
    const myFac = (typeof state !== 'undefined' && state.faculty) ? state.faculty : '';

    if (connFac) connFac.value = myFac;
    if (loginFac && !loginFac.value && myFac) loginFac.value = myFac;

    if (!dot || !lbl) return;
    if (currentAccount) {
      dot.textContent = '🟢';
      lbl.textContent = `@${currentAccount.username}`;
      if (connName) connName.textContent = `@${currentAccount.username}`;
      if (pill && statusText) pill.textContent = statusText;
      if (loginForm) loginForm.classList.add('hidden');
      if (connView) connView.classList.remove('hidden');
    } else {
      dot.textContent = '☁️';
      lbl.textContent = 'Sign In';
      if (loginForm) loginForm.classList.remove('hidden');
      if (connView) connView.classList.add('hidden');
    }
  }

  let verifiedDeletePinHash = null;
  let deleteHoldRaf = null;
  let isDeletingAccount = false;
  const DELETE_HOLD_MS = 2000;

  function cancelDeleteHold() {
    if (deleteHoldRaf) {
      cancelAnimationFrame(deleteHoldRaf);
      deleteHoldRaf = null;
    }
    const fill = document.getElementById('account-delete-hold-fill');
    const lbl = document.getElementById('account-delete-hold-label');
    if (fill) fill.style.width = '0%';
    if (lbl && !isDeletingAccount) lbl.textContent = 'Hold to Delete Account';
  }

  function resetDeleteAccountUi() {
    isDeletingAccount = false;
    verifiedDeletePinHash = null;
    cancelDeleteHold();
    const panel = document.getElementById('account-delete-panel');
    const openBtn = document.getElementById('account-delete-open-btn');
    const step1 = document.getElementById('account-delete-step1');
    const step2 = document.getElementById('account-delete-step2');
    const pinInput = document.getElementById('account-delete-pin-input');
    const errBox = document.getElementById('account-delete-error');
    const holdBtn = document.getElementById('account-delete-hold-btn');
    const verifyBtn = document.getElementById('account-delete-verify-btn');
    if (panel) panel.classList.add('hidden');
    if (openBtn) openBtn.classList.remove('hidden');
    if (step1) step1.classList.remove('hidden');
    if (step2) step2.classList.add('hidden');
    if (pinInput) pinInput.value = '';
    if (errBox) { errBox.textContent = ''; errBox.classList.add('hidden'); }
    if (holdBtn) holdBtn.disabled = false;
    if (verifyBtn) { verifyBtn.disabled = false; verifyBtn.textContent = 'Confirm PIN'; }
  }

  function openAccountModal() {
    const err = document.getElementById('account-error-box');
    if (err) err.classList.add('hidden');
    resetDeleteAccountUi();
    updateAccountHud();
    const m = document.getElementById('account-modal');
    if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
  }

  function closeAccountModal() {
    resetDeleteAccountUi();
    const m = document.getElementById('account-modal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
  }

  function pushLeaderboardSummary(force = false) {
    if (!db || !currentAccount || typeof state === 'undefined') return;
    const stats = computeLocalStats();
    const sig = JSON.stringify({
      u: currentAccount.username,
      f: state.faculty || '',
      h: stats.totalHours,
      ms: stats.monthStartHours,
      mh: stats.monthlyHours,
      mk: stats.monthlyKey,
      lv: stats.totalLevel,
      ic: state.appIcon || '🛡️'
    });
    if (!force && sig === lastPushedLbSig) return;
    const prevSig = lastPushedLbSig;
    lastPushedLbSig = sig;
    try { localStorage.setItem(LB_PUSH_SIG_KEY, sig); } catch (e) {}
    db.collection('leaderboard').doc('all').set({
      entries: {
        [currentAccount.username]: {
          username: currentAccount.username,
          faculty: state.faculty || '',
          totalXp: stats.totalXp,
          totalLevel: stats.totalLevel,
          totalHours: stats.totalHours,
          monthStartHours: stats.monthStartHours,
          monthlyHours: stats.monthlyHours,
          monthlyKey: stats.monthlyKey,
          appIcon: state.appIcon || '🛡️',
          updatedAt: Date.now()
        }
      }
    }, { merge: true }).then(() => {
      if (lastLeaderboardError === 'rules') lastLeaderboardError = null;
    }).catch((err) => {
      lastPushedLbSig = prevSig;
      try { localStorage.setItem(LB_PUSH_SIG_KEY, prevSig); } catch (e) {}
      if (err && err.code === 'permission-denied') lastLeaderboardError = 'rules';
      console.warn('Leaderboard push error:', err);
      if (typeof state !== 'undefined' && state.activeTab === 'leaderboard') {
        window.renderLeaderboardTab(true);
      }
    });
  }

  function mergeMonthlyHistoryMaps(localMap, cloudMap) {
    const merged = {};
    const addFrom = (src) => {
      if (!src || typeof src !== 'object') return;
      for (const [k, v] of Object.entries(src)) {
        if (!/^\d{4}-\d{2}$/.test(k)) continue;
        const hrs = Math.max(0, Number(v) || 0);
        merged[k] = +Math.max(merged[k] || 0, hrs).toFixed(4);
      }
    };
    addFrom(cloudMap);
    addFrom(localMap);
    return merged;
  }

  function pushStateToCloudNow(force = false) {
    clearTimeout(cloudPushTimer);
    cloudPushTimer = null;
    hasPendingCloudPush = false;
    if (!db || !currentAccount || typeof state === 'undefined') return;
    const serialized = JSON.stringify(state);
    if (!force && serialized === lastPushedStateJson) {
      pushLeaderboardSummary(false);
      return;
    }
    const now = Date.now();
    const payloadState = JSON.parse(serialized);
    const mhObj = (payloadState.monthlyHistory && typeof payloadState.monthlyHistory === 'object') ? payloadState.monthlyHistory : {};
    const mhSig = JSON.stringify(mhObj);
    const sameUserMeta = monthlyHistorySyncMeta.username === currentAccount.username;
    const weekElapsed = !sameUserMeta || (now - monthlyHistorySyncMeta.pushedAt) >= MONTHLY_HISTORY_TTL_MS;
    const mhChanged = !sameUserMeta || mhSig !== monthlyHistorySyncMeta.sig;
    const shouldIncludeMonthlyHistory = force || (weekElapsed && mhChanged);
    if (!shouldIncludeMonthlyHistory) {
      // Omit monthlyHistory so Firestore { merge: true } keeps the last weekly copy untouched
      delete payloadState.monthlyHistory;
    }
    lastCloudTimestamp = now;
    const prevJson = lastPushedStateJson;
    lastPushedStateJson = serialized;
    updateAccountHud('↻ Syncing...');
    db.collection('profiles').doc(currentAccount.username).set({
      username: currentAccount.username,
      pinHash: currentAccount.pinHash,
      state: payloadState,
      updatedAt: now,
      clientId: CLIENT_ID
    }, { merge: true }).then(() => {
      if (shouldIncludeMonthlyHistory) {
        monthlyHistorySyncMeta = { username: currentAccount.username, pushedAt: now, sig: mhSig };
        try { localStorage.setItem(MONTHLY_HISTORY_SYNC_KEY, JSON.stringify(monthlyHistorySyncMeta)); } catch (e) {}
      }
      updateAccountHud('● Live Sync');
      pushLeaderboardSummary(force);
    }).catch((err) => {
      lastPushedStateJson = prevJson;
      console.warn('Cloud push error:', err);
      updateAccountHud('⚠ Offline (Queued)');
    });
  }

  window.scheduleCloudPush = function () {
    if (!db || !currentAccount) return;
    hasPendingCloudPush = true;
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(() => pushStateToCloudNow(false), CLOUD_PUSH_DEBOUNCE_MS);
  };

  function subscribeToProfile(username) {
    if (!db) return;
    if (unsubscribeSnapshot) unsubscribeSnapshot();
    let isFirstSnapshot = true;
    unsubscribeSnapshot = db.collection('profiles').doc(username).onSnapshot((doc) => {
      const first = isFirstSnapshot;
      isFirstSnapshot = false;
      if (!doc.exists) {
        if (first) updateAccountHud('● Live Sync');
        return;
      }
      const data = doc.data();
      if (!data || !data.state) return;
      if (!first && data.clientId === CLIENT_ID) return;
      if (!first && (data.updatedAt || 0) <= lastCloudTimestamp) return;
      if (currentAccount && data.pinHash && data.pinHash !== currentAccount.pinHash) return;
      lastCloudTimestamp = data.updatedAt || Date.now();
      if (typeof state !== 'undefined' && typeof defaultState === 'function' && Array.isArray(data.state.skills)) {
        const localHistory = (state && state.monthlyHistory && typeof state.monthlyHistory === 'object') ? state.monthlyHistory : {};
        state = {
          ...defaultState(),
          ...data.state,
          dailyActivity: data.state.dailyActivity && typeof data.state.dailyActivity === 'object' ? data.state.dailyActivity : {},
          monthlyHistory: mergeMonthlyHistoryMaps(localHistory, data.state.monthlyHistory),
          settings: { ...defaultState().settings, ...(data.state.settings || {}) }
        };
        if (typeof window.syncMonthlyBaseline === 'function') window.syncMonthlyBaseline(state);
        lastPushedStateJson = JSON.stringify(state);
        try { localStorage.setItem(STORAGE_KEY, lastPushedStateJson); } catch (e) {}
        if (typeof renderAll === 'function') renderAll();
      }
      updateAccountHud('● Live Sync');
      if (first) pushLeaderboardSummary(false);
    }, (err) => {
      console.warn('Snapshot listener error:', err);
      updateAccountHud('⚠ Offline');
    });
  }

  async function fetchLeaderboard() {
    if (!db || isFetchingLeaderboard) return;
    if (typeof state === 'undefined' || state.activeTab !== 'leaderboard') return;
    const now = Date.now();
    if (leaderboardEntries.length > 0 && lastLeaderboardFetchAt && (now - lastLeaderboardFetchAt) < LEADERBOARD_TTL_MS) return;
    isFetchingLeaderboard = true;
    lastLeaderboardError = null;
    const liveBadge = document.getElementById('lb-live-badge');
    if (liveBadge) liveBadge.textContent = '↻ Updating...';
    try {
      // Single-document read: prefer live server on iOS Safari (avoids stale/empty IndexedDB cache), fallback to cache if offline
      const docRef = db.collection('leaderboard').doc('all');
      let snap;
      try {
        snap = await docRef.get({ source: 'server' });
      } catch (serverErr) {
        if (serverErr && serverErr.code === 'permission-denied') throw serverErr;
        snap = await docRef.get();
      }
      const entriesMap = (snap.exists && snap.data() && snap.data().entries && typeof snap.data().entries === 'object')
        ? snap.data().entries
        : {};
      leaderboardEntries = Object.values(entriesMap).filter(d => d && d.username);
      // Only lock the 10-min cache when we actually got entries back
      if (leaderboardEntries.length > 0) {
        lastLeaderboardFetchAt = Date.now();
        try {
          localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify({
            entries: leaderboardEntries,
            fetchedAt: lastLeaderboardFetchAt
          }));
        } catch (e) {}
      } else {
        lastLeaderboardFetchAt = 0;
      }
    } catch (err) {
      lastLeaderboardFetchAt = 0;
      lastLeaderboardError = (err && err.code === 'permission-denied') ? 'rules' : 'network';
      console.warn('Leaderboard fetch error:', err);
    } finally {
      isFetchingLeaderboard = false;
      if (typeof state !== 'undefined' && state.activeTab === 'leaderboard') {
        window.renderLeaderboardTab(true);
      }
    }
  }

  function updateLeaderboardCountdown() {
    const cdEl = document.getElementById('lb-next-update-countdown');
    const timeEl = document.getElementById('lb-next-update-time');
    if (!cdEl || !timeEl) return;
    if (!db) {
      cdEl.textContent = 'Offline';
      timeEl.textContent = 'Local preview';
      return;
    }
    if (isFetchingLeaderboard) {
      cdEl.textContent = 'Updating...';
      timeEl.textContent = 'Fetching live ranks';
      return;
    }
    if (!lastLeaderboardFetchAt) {
      cdEl.textContent = 'Ready';
      timeEl.textContent = 'Updates now';
      return;
    }
    const nextAt = lastLeaderboardFetchAt + LEADERBOARD_TTL_MS;
    const remainingMs = nextAt - Date.now();
    if (remainingMs <= 0) {
      cdEl.textContent = '00:00';
      timeEl.textContent = 'Updating now...';
      if (typeof state !== 'undefined' && state.activeTab === 'leaderboard') {
        fetchLeaderboard();
      }
      return;
    }
    const totalSec = Math.ceil(remainingMs / 1000);
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    const nextClock = new Date(nextAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    cdEl.textContent = `${mins}:${secs}`;
    timeEl.textContent = `at ${nextClock}`;
  }

  let leaderboardCountdownTimer = null;
  function ensureLeaderboardCountdownLoop() {
    if (leaderboardCountdownTimer) return;
    leaderboardCountdownTimer = setInterval(() => {
      if (typeof state !== 'undefined' && state.activeTab === 'leaderboard') {
        updateLeaderboardCountdown();
      }
    }, 1000);
  }

  // Render Faculty & Student Time Leaderboards (Monthly with DD=01 auto-reset & Lifetime)
  window.renderLeaderboardTab = function (skipFetch = false) {
    ensureLeaderboardCountdownLoop();
    if (!skipFetch && db && typeof state !== 'undefined' && state.activeTab === 'leaderboard') fetchLeaderboard();
    updateLeaderboardCountdown();
    const myFac = (typeof state !== 'undefined' && state.faculty) ? state.faculty : '';
    const facObj = getFacultyObj(myFac);
    const isMonthly = leaderboardMode === 'monthly';
    const period = getMonthPeriodMeta();

    const filterEl = document.getElementById('lb-student-filter');
    const syncCta = document.getElementById('lb-sync-cta');
    const liveBadge = document.getElementById('lb-live-badge');
    const modeMonthlyBtn = document.getElementById('lb-mode-monthly');
    const modeLifetimeBtn = document.getElementById('lb-mode-lifetime');
    const periodInfoEl = document.getElementById('lb-period-info');
    const facHeadingEl = document.getElementById('lb-faculty-heading');
    const facSubtitleEl = document.getElementById('lb-faculty-subtitle');
    const stuHeadingEl = document.getElementById('lb-student-heading');
    const stuSubtitleEl = document.getElementById('lb-student-subtitle');
    if (filterEl) {
      filterEl.innerHTML = `<option value="ALL" ${studentFilterFaculty === 'ALL' ? 'selected' : ''}>All Faculties</option>` +
        buildFacultyOptionsHtml(studentFilterFaculty === 'ALL' ? '' : studentFilterFaculty, false);
    }
    const quickFiltersEl = document.getElementById('lb-student-quick-filters');
    if (quickFiltersEl) {
      const allActive = studentFilterFaculty === 'ALL';
      const mineActive = !!myFac && studentFilterFaculty === myFac;
      quickFiltersEl.innerHTML = `
        <button type="button" data-quick-filter="ALL" class="px-2.5 py-1.5 rounded-xl text-xs font-black transition ${allActive ? 'bg-blue-600 text-white shadow' : 'themed-elevated text-muted hover:opacity-90'}">🌍 All</button>
        ${myFac ? `<button type="button" data-quick-filter="${myFac}" class="px-2.5 py-1.5 rounded-xl text-xs font-black transition ${mineActive ? 'bg-blue-600 text-white shadow' : 'themed-elevated text-muted hover:opacity-90'}">${facObj ? facObj.emoji : '🎓'} My Faculty</button>` : ''}
      `;
    }
    if (syncCta) syncCta.classList.toggle('hidden', !!currentAccount);

    if (modeMonthlyBtn && modeLifetimeBtn) {
      modeMonthlyBtn.setAttribute('aria-selected', String(isMonthly));
      modeLifetimeBtn.setAttribute('aria-selected', String(!isMonthly));
      modeMonthlyBtn.className = `px-4 py-1.5 rounded-lg text-xs sm:text-sm font-black transition ${isMonthly ? 'bg-blue-600 text-white shadow' : 'text-muted hover:opacity-90'}`;
      modeLifetimeBtn.className = `px-4 py-1.5 rounded-lg text-xs sm:text-sm font-black transition ${!isMonthly ? 'bg-blue-600 text-white shadow' : 'text-muted hover:opacity-90'}`;
    }
    if (periodInfoEl) {
      periodInfoEl.textContent = isMonthly
        ? `📅 ${period.monthLabel} • Resets ${period.nextResetLabel}`
        : '♾️ All-Time Standings';
    }
    if (facHeadingEl) facHeadingEl.textContent = isMonthly ? '🏆 Faculty Monthly Leaderboard' : '🏆 Faculty Lifetime Leaderboard';
    if (facSubtitleEl) {
      facSubtitleEl.textContent = isMonthly
        ? `Hours & minutes logged in ${period.monthLabel} — resets automatically on ${period.nextResetLabel}!`
        : 'Ranked by all-time total hours & minutes logged across each faculty.';
    }
    if (stuHeadingEl) stuHeadingEl.textContent = isMonthly ? `⚔️ Top Students — ${period.monthLabel}` : '⚔️ Top Students — Lifetime';
    if (stuSubtitleEl) {
      stuSubtitleEl.textContent = isMonthly
        ? 'Monthly student rankings (auto-resets on the 1st of every month).'
        : 'All-time student rankings by total hours & minutes logged.';
    }

    if (liveBadge) {
      if (lastLeaderboardError === 'rules') {
        liveBadge.textContent = '⚠ Firestore Rules Blocked';
        liveBadge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-500';
      } else if (db && leaderboardEntries.length > 0) {
        liveBadge.textContent = `● Live (${leaderboardEntries.length} ${leaderboardEntries.length === 1 ? 'student' : 'students'})`;
        liveBadge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-500';
      } else if (lastLeaderboardError === 'network') {
        liveBadge.textContent = '⚠ Offline / Retry';
        liveBadge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-600';
      } else if (db) {
        liveBadge.textContent = '● Connected';
        liveBadge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-500';
      } else {
        liveBadge.textContent = 'Local Preview';
        liveBadge.className = 'text-[11px] font-black px-2.5 py-1 rounded-full themed-elevated text-muted';
      }
    }

    // Merge live cloud entries with local user's current live stats so your own hours are always up-to-date
    const combined = leaderboardEntries.map(e => ({
      ...e,
      effectiveMonthlyHours: getEffectiveMonthlyHours(e, period.monthKey)
    }));
    const localStats = computeLocalStats();
    const myUsername = currentAccount ? currentAccount.username : 'you (local)';
    const existingIdx = combined.findIndex(e => e.username === myUsername);
    const localEntry = {
      username: myUsername,
      faculty: myFac,
      totalXp: localStats.totalXp,
      totalLevel: localStats.totalLevel,
      totalHours: localStats.totalHours,
      monthStartHours: localStats.monthStartHours,
      monthlyHours: localStats.monthlyHours,
      monthlyKey: localStats.monthlyKey,
      effectiveMonthlyHours: localStats.monthlyHours,
      appIcon: (typeof state !== 'undefined' && state.appIcon) ? state.appIcon : '🛡️'
    };
    if (existingIdx >= 0) combined[existingIdx] = localEntry;
    else combined.push(localEntry);

    // 1. Aggregate Faculty Standings strictly by Hours & Minutes logged (Monthly or Lifetime)
    const facTotals = FACULTIES.map(f => {
      const members = combined.filter(e => e.faculty === f.name);
      const lifetimeHours = members.reduce((s, m) => s + (Number(m.totalHours) || 0), 0);
      const monthlyHours = members.reduce((s, m) => s + (Number(m.effectiveMonthlyHours) || 0), 0);
      const displayHours = isMonthly ? monthlyHours : lifetimeHours;
      return {
        ...f,
        displayHours,
        monthlyHours,
        lifetimeHours,
        memberCount: members.length
      };
    }).sort((a, b) => b.displayHours - a.displayHours || b.lifetimeHours - a.lifetimeHours || b.memberCount - a.memberCount);

    const topFacHours = Math.max(0.01, facTotals[0] ? facTotals[0].displayHours : 0.01);
    const facListEl = document.getElementById('faculty-leaderboard-list');
    if (facListEl) {
      facListEl.innerHTML = facTotals.map((f, idx) => {
        const rank = idx + 1;
        const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
        const pct = f.displayHours > 0 ? Math.max(4, Math.round((f.displayHours / topFacHours) * 100)) : 0;
        const isMine = f.name === myFac;
        const subHours = isMonthly
          ? `Lifetime: ${formatHoursCompact(f.lifetimeHours)}`
          : `This month: ${formatHoursCompact(f.monthlyHours)}`;
        const isFiltered = studentFilterFaculty === f.name;
        return `
          <div role="button" tabindex="0" data-filter-faculty="${f.name}" title="Click to filter Top Students by ${f.name}" class="p-3 rounded-2xl themed-elevated cursor-pointer transition hover:opacity-95 ${isFiltered ? 'ring-2 ring-amber-400' : isMine ? 'ring-2 ring-blue-500' : ''}">
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-7 text-center font-black text-sm shrink-0">${medal}</span>
                <span class="text-xl shrink-0">${f.emoji}</span>
                <div class="min-w-0">
                  <div class="font-black text-sm truncate">
                    ${f.name} ${isMine ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white">YOURS</span>' : ''}${isFiltered ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950">FILTERED</span>' : ''}
                  </div>
                  <div class="text-[11px] text-muted">${f.memberCount} ${f.memberCount === 1 ? 'student' : 'students'} • Tap to view</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="font-black text-sm text-blue-600">${formatHoursCompact(f.displayHours)}</div>
                <div class="text-[10px] text-muted">${subHours}</div>
              </div>
            </div>
            <div class="w-full h-2 rounded-full bg-black/10 overflow-hidden">
              <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%; background:${f.color};"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // 2. Render Top Students Leaderboard strictly by Hours & Minutes logged (Monthly or Lifetime)
    const filteredStudents = combined
      .filter(s => studentFilterFaculty === 'ALL' || s.faculty === studentFilterFaculty)
      .sort((a, b) => {
        const aHrs = isMonthly ? (Number(a.effectiveMonthlyHours) || 0) : (Number(a.totalHours) || 0);
        const bHrs = isMonthly ? (Number(b.effectiveMonthlyHours) || 0) : (Number(b.totalHours) || 0);
        return bHrs - aHrs || (Number(b.totalHours) || 0) - (Number(a.totalHours) || 0) || (b.totalLevel || 0) - (a.totalLevel || 0);
      });

    const myRankBanner = document.getElementById('lb-my-rank-banner');
    if (myRankBanner) {
      const myIdx = filteredStudents.findIndex(s => s.username === myUsername);
      if (myIdx >= 0) {
        const me = filteredStudents[myIdx];
        const myHrs = isMonthly ? (Number(me.effectiveMonthlyHours) || 0) : (Number(me.totalHours) || 0);
        const scopeLabel = studentFilterFaculty === 'ALL' ? 'Campus-Wide' : studentFilterFaculty;
        myRankBanner.innerHTML = `
          <span>🏅 Your Rank: <span class="text-blue-600 font-black">#${myIdx + 1}</span> of ${filteredStudents.length} (${scopeLabel})</span>
          <span class="font-mono font-black text-emerald-600">${formatHoursCompact(myHrs)}</span>
        `;
        myRankBanner.classList.remove('hidden');
      } else {
        myRankBanner.classList.add('hidden');
      }
    }

    const stuListEl = document.getElementById('student-leaderboard-list');
    if (stuListEl) {
      if (filteredStudents.length === 0) {
        stuListEl.innerHTML = '<div class="p-4 rounded-xl themed-elevated text-xs text-muted text-center">No students in this faculty yet. Be the first!</div>';
      } else {
        stuListEl.innerHTML = filteredStudents.slice(0, 50).map((s, idx) => {
          const rank = idx + 1;
          const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
          const isMe = s.username === myUsername;
          const fObj = getFacultyObj(s.faculty);
          const primaryHrs = isMonthly ? (Number(s.effectiveMonthlyHours) || 0) : (Number(s.totalHours) || 0);
          const secondaryText = isMonthly
            ? `Lifetime: ${formatHoursCompact(s.totalHours || 0)}`
            : `This month: ${formatHoursCompact(s.effectiveMonthlyHours || 0)}`;
          return `
            <div class="p-3 rounded-xl themed-elevated flex items-center justify-between gap-3 ${isMe ? 'ring-2 ring-blue-500' : ''}">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-7 text-center font-black text-sm shrink-0">${medal}</span>
                <span class="text-xl shrink-0">${s.appIcon || '🛡️'}</span>
                <div class="min-w-0">
                  <div class="font-black text-sm truncate">
                    @${s.username} ${isMe ? '<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500 text-white">YOU</span>' : ''}
                  </div>
                  <div class="text-[11px] text-muted truncate">${fObj ? `${fObj.emoji} ${fObj.name}` : 'No faculty selected'} • Total Lv ${s.totalLevel || 1}</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="font-black text-sm text-blue-600">${formatHoursCompact(primaryHrs)}</div>
                <div class="text-[10px] text-muted">${secondaryText}</div>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  };

  function setFaculty(facultyName) {
    if (typeof state === 'undefined') return;
    state.faculty = facultyName || '';
    if (typeof window.saveState === 'function') window.saveState();
    else {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
      window.scheduleCloudPush();
    }
    updateAccountHud();
    if (state.activeTab === 'leaderboard') window.renderLeaderboardTab();
  }

  async function linkAccount(rawUser, pin, chosenFaculty) {
    const errBox = document.getElementById('account-error-box');
    const btn = document.getElementById('account-submit-btn');
    errBox.classList.add('hidden');

    const username = normalizeUsername(rawUser);
    if (username.length < 2) {
      errBox.textContent = 'Username must be at least 2 letters or numbers.';
      errBox.classList.remove('hidden');
      return;
    }
    if (!db) {
      errBox.textContent = 'Open firebase-config.js, paste your firebaseConfig keys, and reload the page.';
      errBox.classList.remove('hidden');
      return;
    }

    const pinHash = hashPin(username, pin);
    btn.disabled = true;
    btn.textContent = 'Connecting...';

    try {
      const ref = db.collection('profiles').doc(username);
      const snap = await ref.get();
      if (snap.exists) {
        const data = snap.data();
        if (data.pinHash && data.pinHash !== pinHash) {
          errBox.textContent = `Incorrect PIN for @${username}. Try again or choose another username.`;
          errBox.classList.remove('hidden');
          btn.disabled = false;
          btn.textContent = 'Link & Sync Account';
          return;
        }
        if (data.state && Array.isArray(data.state.skills) && typeof defaultState === 'function') {
          const localHistory = (state && state.monthlyHistory && typeof state.monthlyHistory === 'object') ? state.monthlyHistory : {};
          state = {
            ...defaultState(),
            ...data.state,
            dailyActivity: data.state.dailyActivity && typeof data.state.dailyActivity === 'object' ? data.state.dailyActivity : {},
            monthlyHistory: mergeMonthlyHistoryMaps(localHistory, data.state.monthlyHistory),
            settings: { ...defaultState().settings, ...(data.state.settings || {}) }
          };
          if (typeof window.syncMonthlyBaseline === 'function') window.syncMonthlyBaseline(state);
          if (chosenFaculty && !state.faculty) state.faculty = chosenFaculty;
          lastCloudTimestamp = data.updatedAt || Date.now();
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
        }
      } else {
        const wasOnboarded = !!(typeof state !== 'undefined' && state.onboarded);
        if (typeof defaultState === 'function') {
          state = defaultState();
          state.onboarded = wasOnboarded;
        }
        if (chosenFaculty) state.faculty = chosenFaculty;
        const now = Date.now();
        lastCloudTimestamp = now;
        lastPushedStateJson = JSON.stringify(state);
        try { localStorage.setItem(STORAGE_KEY, lastPushedStateJson); } catch (e) {}
        await ref.set({
          username,
          pinHash,
          state: JSON.parse(lastPushedStateJson),
          updatedAt: now,
          clientId: CLIENT_ID
        });
      }

      currentAccount = { username, pinHash };
      try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(currentAccount)); } catch (e) {}
      subscribeToProfile(username);
      pushLeaderboardSummary();
      updateAccountHud('● Live Sync');
      closeAccountModal();
      if (typeof renderAll === 'function') renderAll();
    } catch (e) {
      console.error(e);
      errBox.textContent = 'Could not reach Firestore. Make sure Firestore Database is created in Firebase Console.';
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Link & Sync Account';
    }
  }

  async function bootCloudSync() {
    injectCloudUi();

    if (typeof window.saveState === 'function') {
      const origSave = window.saveState;
      window.saveState = function () {
        origSave.apply(this, arguments);
        window.scheduleCloudPush();
      };
    }

    document.getElementById('account-sync-btn').addEventListener('click', openAccountModal);
    document.getElementById('close-account-modal').addEventListener('click', closeAccountModal);
    document.getElementById('account-skip-btn').addEventListener('click', () => {
      try { localStorage.setItem(ACCOUNT_KEY + '_skipped', '1'); } catch (e) {}
      closeAccountModal();
    });
    document.getElementById('account-login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      linkAccount(
        document.getElementById('account-username-input').value,
        document.getElementById('account-pin-input').value,
        document.getElementById('account-faculty-input').value
      );
    });
    document.getElementById('account-connected-faculty').addEventListener('change', (e) => {
      setFaculty(e.target.value);
    });
    document.getElementById('account-force-sync-btn').addEventListener('click', () => {
      pushStateToCloudNow(true);
      closeAccountModal();
    });
    document.getElementById('account-signout-btn').addEventListener('click', () => {
      clearTimeout(cloudPushTimer);
      hasPendingCloudPush = false;
      lastPushedStateJson = '';
      lastPushedLbSig = '';
      monthlyHistorySyncMeta = { username: '', pushedAt: 0, sig: '' };
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      unsubscribeSnapshot = null;
      currentAccount = null;
      const wasOnboarded = !!(typeof state !== 'undefined' && state.onboarded);
      if (typeof defaultState === 'function') {
        state = defaultState();
        state.onboarded = wasOnboarded;
      }
      try {
        localStorage.removeItem(ACCOUNT_KEY);
        localStorage.removeItem(ACCOUNT_KEY + '_skipped');
        localStorage.removeItem(LB_PUSH_SIG_KEY);
        localStorage.removeItem(MONTHLY_HISTORY_SYNC_KEY);
        if (typeof STORAGE_KEY !== 'undefined') localStorage.removeItem(STORAGE_KEY);
      } catch (e) {}
      resetDeleteAccountUi();
      updateAccountHud();
      if (typeof renderAll === 'function') renderAll();
    });

    // Flush any pending debounced profile write immediately if user leaves/backgrounds the app
    const flushPendingPush = () => {
      if (hasPendingCloudPush) pushStateToCloudNow(false);
    };
    window.addEventListener('pagehide', flushPendingPush);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flushPendingPush();
    });

    // Delete Account flow (PIN verification -> 2-second Hold-to-Delete)
    const delOpenBtn = document.getElementById('account-delete-open-btn');
    const delPanel = document.getElementById('account-delete-panel');
    const delStep1 = document.getElementById('account-delete-step1');
    const delStep2 = document.getElementById('account-delete-step2');
    const delPinInput = document.getElementById('account-delete-pin-input');
    const delVerifyBtn = document.getElementById('account-delete-verify-btn');
    const delCancelBtn = document.getElementById('account-delete-cancel-btn');
    const delCancelBtn2 = document.getElementById('account-delete-cancel-btn2');
    const delHoldBtn = document.getElementById('account-delete-hold-btn');
    const delErrBox = document.getElementById('account-delete-error');

    function showDeleteError(msg) {
      if (!delErrBox) return;
      delErrBox.textContent = msg;
      delErrBox.classList.remove('hidden');
    }

    async function verifyDeletePin() {
      if (!currentAccount || isDeletingAccount) return;
      if (delErrBox) delErrBox.classList.add('hidden');
      const pinVal = delPinInput ? delPinInput.value : '';
      if (!pinVal) {
        showDeleteError('Incorrect Pin, could not delete account');
        return;
      }

      const candidateHash = hashPin(currentAccount.username, pinVal);
      if (delVerifyBtn) {
        delVerifyBtn.disabled = true;
        delVerifyBtn.textContent = 'Checking...';
      }

      try {
        let expectedHash = currentAccount.pinHash;
        if (db) {
          try {
            const snap = await db.collection('profiles').doc(currentAccount.username).get();
            if (snap.exists && snap.data() && snap.data().pinHash) {
              expectedHash = snap.data().pinHash;
            }
          } catch (e) {
            // Fall back to local cached pinHash if offline
          }
        }

        if (candidateHash !== expectedHash) {
          showDeleteError('Incorrect Pin, could not delete account');
          if (delPinInput) delPinInput.select();
          return;
        }

        verifiedDeletePinHash = candidateHash;
        if (delStep1) delStep1.classList.add('hidden');
        if (delStep2) delStep2.classList.remove('hidden');
      } finally {
        if (delVerifyBtn) {
          delVerifyBtn.disabled = false;
          delVerifyBtn.textContent = 'Confirm PIN';
        }
      }
    }

    async function executeAccountDeletion() {
      if (!currentAccount || !verifiedDeletePinHash || isDeletingAccount) return;
      isDeletingAccount = true;
      const uname = currentAccount.username;
      const lbl = document.getElementById('account-delete-hold-label');
      const fill = document.getElementById('account-delete-hold-fill');
      if (lbl) lbl.textContent = 'Deleting account...';
      if (fill) fill.style.width = '100%';
      if (delHoldBtn) delHoldBtn.disabled = true;
      if (delErrBox) delErrBox.classList.add('hidden');

      clearTimeout(cloudPushTimer);
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      try {
        if (db) {
          const profRef = db.collection('profiles').doc(uname);
          await profRef.set({ deleteConfirmHash: verifiedDeletePinHash }, { merge: true });
          await profRef.delete();
          await db.collection('leaderboard').doc('all').set({
            entries: { [uname]: firebase.firestore.FieldValue.delete() }
          }, { merge: true }).catch(() => {});
        }

        leaderboardEntries = leaderboardEntries.filter(e => e.username !== uname);
        try {
          localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify({
            entries: leaderboardEntries,
            fetchedAt: lastLeaderboardFetchAt
          }));
        } catch (e) {}
        hasPendingCloudPush = false;
        lastPushedStateJson = '';
        lastPushedLbSig = '';
        monthlyHistorySyncMeta = { username: '', pushedAt: 0, sig: '' };
        currentAccount = null;
        try {
          localStorage.removeItem(ACCOUNT_KEY);
          localStorage.removeItem(ACCOUNT_KEY + '_skipped');
          localStorage.removeItem(LB_PUSH_SIG_KEY);
          localStorage.removeItem(MONTHLY_HISTORY_SYNC_KEY);
          if (typeof STORAGE_KEY !== 'undefined') localStorage.removeItem(STORAGE_KEY);
        } catch (e) {}

        if (typeof defaultState === 'function') {
          state = defaultState();
        }
        resetDeleteAccountUi();
        updateAccountHud();
        closeAccountModal();
        if (typeof renderAll === 'function') renderAll();
      } catch (err) {
        console.error('Delete account error:', err);
        isDeletingAccount = false;
        if (delHoldBtn) delHoldBtn.disabled = false;
        cancelDeleteHold();
        showDeleteError('Could not delete from Firestore. Check your connection or Firestore delete rules.');
        if (currentAccount) subscribeToProfile(currentAccount.username);
      }
    }

    if (delOpenBtn) {
      delOpenBtn.addEventListener('click', () => {
        resetDeleteAccountUi();
        delOpenBtn.classList.add('hidden');
        if (delPanel) delPanel.classList.remove('hidden');
        if (delPinInput) delPinInput.focus();
      });
    }
    if (delCancelBtn) delCancelBtn.addEventListener('click', resetDeleteAccountUi);
    if (delCancelBtn2) delCancelBtn2.addEventListener('click', resetDeleteAccountUi);
    if (delVerifyBtn) delVerifyBtn.addEventListener('click', verifyDeletePin);
    if (delPinInput) {
      delPinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          verifyDeletePin();
        }
      });
    }
    if (delHoldBtn) {
      const startHold = (e) => {
        if (isDeletingAccount || !verifiedDeletePinHash) return;
        e.preventDefault();
        cancelDeleteHold();
        const startedAt = performance.now();
        const fill = document.getElementById('account-delete-hold-fill');
        const lbl = document.getElementById('account-delete-hold-label');

        const tick = (now) => {
          const elapsed = now - startedAt;
          const pct = Math.min(100, (elapsed / DELETE_HOLD_MS) * 100);
          if (fill) fill.style.width = `${pct}%`;
          const remaining = Math.max(0, (DELETE_HOLD_MS - elapsed) / 1000);
          if (lbl) lbl.textContent = `Keep holding... (${remaining.toFixed(1)}s)`;
          if (elapsed >= DELETE_HOLD_MS) {
            deleteHoldRaf = null;
            executeAccountDeletion();
          } else {
            deleteHoldRaf = requestAnimationFrame(tick);
          }
        };
        deleteHoldRaf = requestAnimationFrame(tick);
      };

      const stopHold = () => {
        if (!isDeletingAccount) cancelDeleteHold();
      };

      delHoldBtn.addEventListener('pointerdown', startHold);
      delHoldBtn.addEventListener('pointerup', stopHold);
      delHoldBtn.addEventListener('pointerleave', stopHold);
      delHoldBtn.addEventListener('pointercancel', stopHold);
      delHoldBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // Leaderboard tab listeners
    const lbFilter = document.getElementById('lb-student-filter');
    if (lbFilter) lbFilter.addEventListener('change', (e) => {
      studentFilterFaculty = e.target.value;
      window.renderLeaderboardTab(true);
    });
    const lbQuickFilters = document.getElementById('lb-student-quick-filters');
    if (lbQuickFilters) lbQuickFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-quick-filter]');
      if (!btn) return;
      studentFilterFaculty = btn.dataset.quickFilter;
      window.renderLeaderboardTab(true);
    });
    const facListEl = document.getElementById('faculty-leaderboard-list');
    if (facListEl) facListEl.addEventListener('click', (e) => {
      const row = e.target.closest('[data-filter-faculty]');
      if (!row) return;
      const targetFac = row.dataset.filterFaculty;
      studentFilterFaculty = (studentFilterFaculty === targetFac) ? 'ALL' : targetFac;
      window.renderLeaderboardTab(true);
      const stuCard = document.getElementById('student-leaderboard-card');
      if (stuCard && studentFilterFaculty !== 'ALL') {
        stuCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
    const lbSyncCta = document.getElementById('lb-sync-cta');
    if (lbSyncCta) lbSyncCta.addEventListener('click', openAccountModal);
    const lbModeMonthly = document.getElementById('lb-mode-monthly');
    const lbModeLifetime = document.getElementById('lb-mode-lifetime');
    if (lbModeMonthly) lbModeMonthly.addEventListener('click', () => {
      leaderboardMode = 'monthly';
      window.renderLeaderboardTab(true);
    });
    if (lbModeLifetime) lbModeLifetime.addEventListener('click', () => {
      leaderboardMode = 'lifetime';
      window.renderLeaderboardTab(true);
    });

    // Load Firebase SDK
    const cfg = window.MEZO_FIREBASE_CONFIG;
    if (cfg && cfg.apiKey && !String(cfg.apiKey).includes('PASTE_YOUR')) {
      try {
        await loadScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
        await loadScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js');
        if (!firebase.apps.length) firebase.initializeApp(cfg);
        db = firebase.firestore();
        db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
      } catch (e) {
        console.warn('Firebase load error:', e);
      }
    }

    // Auto-reconnect saved cloud account
    let savedAcc = null;
    try {
      const rawAcc = localStorage.getItem(ACCOUNT_KEY);
      if (rawAcc) savedAcc = JSON.parse(rawAcc);
    } catch (e) {}

    if (savedAcc && savedAcc.username && savedAcc.pinHash) {
      currentAccount = savedAcc;
      updateAccountHud('↻ Connecting...');
      if (db) {
        // Single startup read via onSnapshot (0 startup writes unless leaderboard stats changed)
        subscribeToProfile(savedAcc.username);
      }
    } else if (!localStorage.getItem(ACCOUNT_KEY + '_skipped')) {
      openAccountModal();
    }

    if (typeof state !== 'undefined' && state.activeTab === 'leaderboard') {
      window.renderLeaderboardTab();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootCloudSync);
  } else {
    bootCloudSync();
  }
})();
