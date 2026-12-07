// =========================================================
// MEZO MAN — FIREBASE FIRESTORE CLOUD SYNC (USERNAME + PIN)
// =========================================================
(function initMezoCloudSync() {
  const ACCOUNT_KEY = 'mezoman_account_v1';
  const CLIENT_ID = 'dev_' + Math.random().toString(36).slice(2, 10);

  let db = null;
  let currentAccount = null;
  let unsubscribeSnapshot = null;
  let cloudPushTimer = null;
  let lastCloudTimestamp = 0;

  // Dynamically load Firebase Compat SDK when config is present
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

  function injectCloudUi() {
    // 1. Add Sign In / @username button to top header Actions
    const soundBtn = document.getElementById('sound-toggle-btn');
    if (soundBtn && !document.getElementById('account-sync-btn')) {
      const btn = document.createElement('button');
      btn.id = 'account-sync-btn';
      btn.title = 'Cloud Account Sync';
      btn.className = 'themed-elevated px-2.5 py-2 rounded-xl hover:opacity-90 transition text-xs font-extrabold flex items-center gap-1.5';
      btn.innerHTML = '<span id="account-sync-dot">☁️</span><span id="account-sync-label">Sign In</span>';
      soundBtn.parentNode.insertBefore(btn, soundBtn);
    }

    // 2. Inject Account Sync Modal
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
          <p class="text-xs text-muted mb-4">Enter a username &amp; PIN to sync your skills, levels, themes, and timers live between your computer and iPhone.</p>
          <form id="account-login-form" class="space-y-3">
            <div>
              <label class="block text-xs font-bold uppercase text-muted mb-1">Username</label>
              <input id="account-username-input" type="text" required minlength="2" maxlength="24" autocomplete="username" placeholder="e.g. zaiat" class="w-full themed-elevated rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label class="block text-xs font-bold uppercase text-muted mb-1">PIN / Passcode (4+ characters)</label>
              <input id="account-pin-input" type="password" required minlength="4" maxlength="32" autocomplete="current-password" placeholder="••••" class="w-full themed-elevated rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500" />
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
            <button id="account-force-sync-btn" type="button" class="btn-3d w-full py-2.5 rounded-xl bg-blue-600 text-white font-black text-sm">Sync Now ↻</button>
            <button id="account-signout-btn" type="button" class="w-full py-2.5 rounded-xl themed-elevated text-rose-500 font-bold text-xs hover:opacity-80">Sign Out / Switch Username</button>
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

  function openAccountModal() {
    const err = document.getElementById('account-error-box');
    if (err) err.classList.add('hidden');
    updateAccountHud();
    const m = document.getElementById('account-modal');
    if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
  }

  function closeAccountModal() {
    const m = document.getElementById('account-modal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
  }

  function pushStateToCloudNow() {
    if (!db || !currentAccount || typeof state === 'undefined') return;
    const now = Date.now();
    lastCloudTimestamp = now;
    updateAccountHud('↻ Syncing...');
    db.collection('profiles').doc(currentAccount.username).set({
      username: currentAccount.username,
      pinHash: currentAccount.pinHash,
      state: JSON.parse(JSON.stringify(state)),
      updatedAt: now,
      clientId: CLIENT_ID
    }, { merge: true }).then(() => {
      updateAccountHud('● Live Sync');
    }).catch((err) => {
      console.warn('Cloud push error:', err);
      updateAccountHud('⚠ Offline (Queued)');
    });
  }

  window.scheduleCloudPush = function () {
    if (!db || !currentAccount) return;
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(pushStateToCloudNow, 350);
  };

  function subscribeToProfile(username) {
    if (!db) return;
    if (unsubscribeSnapshot) unsubscribeSnapshot();
    unsubscribeSnapshot = db.collection('profiles').doc(username).onSnapshot((doc) => {
      if (!doc.exists) return;
      const data = doc.data();
      if (!data || !data.state) return;
      if (data.clientId === CLIENT_ID) return;
      if ((data.updatedAt || 0) <= lastCloudTimestamp) return;
      lastCloudTimestamp = data.updatedAt || Date.now();
      if (typeof state !== 'undefined' && typeof defaultState === 'function') {
        state = {
          ...defaultState(),
          ...data.state,
          settings: { ...defaultState().settings, ...(data.state.settings || {}) }
        };
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
        if (typeof renderAll === 'function') renderAll();
      }
      updateAccountHud('● Live Sync');
    }, (err) => console.warn('Snapshot listener error:', err));
  }

  async function linkAccount(rawUser, pin) {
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
        if (data.state && Array.isArray(data.state.skills) && data.state.skills.length > 0 && typeof defaultState === 'function') {
          state = {
            ...defaultState(),
            ...data.state,
            settings: { ...defaultState().settings, ...(data.state.settings || {}) }
          };
          lastCloudTimestamp = data.updatedAt || Date.now();
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
        }
      } else {
        const now = Date.now();
        lastCloudTimestamp = now;
        await ref.set({
          username,
          pinHash,
          state: JSON.parse(JSON.stringify(state)),
          updatedAt: now,
          clientId: CLIENT_ID
        });
      }

      currentAccount = { username, pinHash };
      try { localStorage.setItem(ACCOUNT_KEY, JSON.stringify(currentAccount)); } catch (e) {}
      subscribeToProfile(username);
      updateAccountHud('● Live Sync');
      closeAccountModal();
      if (typeof renderAll === 'function') renderAll();
    } catch (e) {
      console.error(e);
      errBox.textContent = 'Could not reach Firestore. Make sure Firestore Database is created in Firebase Console (Test mode).';
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Link & Sync Account';
    }
  }

  async function bootCloudSync() {
    injectCloudUi();

    // Hook into Mezo Man's saveState automatically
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
        document.getElementById('account-pin-input').value
      );
    });
    document.getElementById('account-force-sync-btn').addEventListener('click', () => {
      pushStateToCloudNow();
      closeAccountModal();
    });
    document.getElementById('account-signout-btn').addEventListener('click', () => {
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      unsubscribeSnapshot = null;
      currentAccount = null;
      try {
        localStorage.removeItem(ACCOUNT_KEY);
        localStorage.removeItem(ACCOUNT_KEY + '_skipped');
      } catch (e) {}
      updateAccountHud();
    });

    // Load Firebase SDK if user filled in firebase-config.js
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
        db.collection('profiles').doc(savedAcc.username).get().then((snap) => {
          if (snap.exists) {
            const data = snap.data();
            if (data.pinHash === savedAcc.pinHash && data.state && Array.isArray(data.state.skills) && typeof defaultState === 'function') {
              state = {
                ...defaultState(),
                ...data.state,
                settings: { ...defaultState().settings, ...(data.state.settings || {}) }
              };
              lastCloudTimestamp = data.updatedAt || Date.now();
              try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
              if (typeof renderAll === 'function') renderAll();
            }
          }
          subscribeToProfile(savedAcc.username);
          updateAccountHud('● Live Sync');
        }).catch(() => updateAccountHud('⚠ Offline'));
      }
    } else if (!localStorage.getItem(ACCOUNT_KEY + '_skipped')) {
      openAccountModal();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootCloudSync);
  } else {
    bootCloudSync();
  }
})();
