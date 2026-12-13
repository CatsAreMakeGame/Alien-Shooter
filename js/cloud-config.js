(() => {
  'use strict';

  const GATE_KEY = 'alien-shooter.update-gate';
  const GATE_CODE = 'Tester50';
  let gateUnlockedMem = false;
  const params = new URLSearchParams(location.search);
  const testGame = window.AG.testGame = params.get('test') === '1';

  try {
    if (!testGame && params.get('code') === GATE_CODE) {
      gateUnlockedMem = true;
      try { localStorage.setItem(GATE_KEY, GATE_CODE); } catch {}
      params.delete('code');
      const query = params.toString();
      history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
    }
  } catch {}

  // The access code allows preview access before the public reopening time.
  window.AG.UPDATE_GATE_ENABLED = true;
  window.AG.UPDATE_ACCESS_CODE = GATE_CODE;
  window.AG.UPDATE_REOPEN_AT = '2026-12-08T18:00:00+11:00';
  window.AG.updateUnlocked = () => {
    if (testGame || !window.AG.UPDATE_GATE_ENABLED || Date.now() >= Date.parse(window.AG.UPDATE_REOPEN_AT)) return true;
    if (gateUnlockedMem) return true;
    try { return localStorage.getItem(GATE_KEY) === GATE_CODE; } catch { return false; }
  };
  window.AG.unlockUpdateGate = code => {
    if (testGame) return false;
    if (String(code ?? '').trim() !== GATE_CODE) return false;
    gateUnlockedMem = true;
    try { localStorage.setItem(GATE_KEY, GATE_CODE); } catch {}
    return true;
  };
  window.AG.lockUpdateGate = () => {
    if (testGame) return;
    gateUnlockedMem = false;
    try { localStorage.removeItem(GATE_KEY); } catch {}
  };

  // Paste your Firebase Web App config from Firebase Console -> Project settings -> Your apps
  // to enable username/password accounts and cross-browser Firestore cloud saves.
  window.AG.FIREBASE_CONFIG = {
    apiKey: "AIzaSyADPed2GXB-2zhPUm5Okch6nYG2-xv9AXA",
    authDomain: "alien-shooter-game-saves.firebaseapp.com",
    projectId: "alien-shooter-game-saves",
    storageBucket: "alien-shooter-game-saves.firebasestorage.app",
    messagingSenderId: "754620797697",
    appId: "1:754620797697:web:e3629a2a52dd4ce3d18100"
  };

  window.AG.firebaseConfigured = () => {
    const c = window.AG.FIREBASE_CONFIG;
    return Boolean(c && c.apiKey && c.authDomain && c.projectId);
  };

  window.AG.browserStoreFallback = () =>
    !window.AG.firebaseConfigured() && !window.AG.CLOUD_API_BASE && Boolean(window.AG.UPDATE_GATE_ENABLED);

  window.AG.cloudConfigured = () =>
    !testGame && (window.AG.firebaseConfigured() || Boolean(window.AG.CLOUD_API_BASE) || window.AG.browserStoreFallback());

  window.AG.cloudProviderKind = () =>
    testGame ? 'none' : window.AG.firebaseConfigured() ? 'firebase' :
      window.AG.CLOUD_API_BASE ? 'http' :
        window.AG.browserStoreFallback() ? 'browser-test' : 'none';
})();
