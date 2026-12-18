(() => {
  'use strict';

  const AG = window.AG;
  const GUEST_NAMESPACE = 'alien-shooter.profile.v1';
  const accountNamespace = uid => 'alien-shooter.account.' + uid + '.v1';
  const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,20}$/;
  const usernameToEmail = username => username.trim().toLowerCase() + '@players.alienshooter.app';

  function validateUsername(raw) {
    const clean = String(raw ?? '').trim();
    if (!clean) return { ok: false, error: 'Enter a username.' };
    if (!USERNAME_PATTERN.test(clean)) {
      return { ok: false, error: 'Username must be 3–20 characters (letters, numbers, _ or -).' };
    }
    return { ok: true, value: clean };
  }

  function validatePassword(raw) {
    const pw = String(raw ?? '');
    if (pw.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
    return { ok: true, value: pw };
  }

  function friendlyAuthError(err) {
    const code = err?.code ?? '';
    if (code === 'auth/email-already-in-use') return 'That username is already taken.';
    if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
      return 'Invalid username or password.';
    }
    if (code === 'game/session-replaced') return 'A newer instance took over. Sign in again to play here.';
    if (code === 'auth/password-does-not-meet-requirements') return 'The password does not meet the game’s password policy.';
    if (code === 'auth/weak-password') return 'Password must be at least 6 characters.';
    if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.';
    if (code === 'auth/network-request-failed' || code === 'unavailable') {
      return 'Network error. Check your internet connection.';
    }
    if (code === 'permission-denied') return 'Firebase denied access to this save. Check the Firestore rules.';
    return 'Unable to complete the account request.';
  }

  // Use the existing owner's set-grant format so deployed rules authorize removals.
  // Older game builds treat the prefixed ID as unknown instead of awarding the item.
  const removalPrefix = 'remove-';

  const ownerCommands = { clear: 'owner-clear-profile', everything: 'owner-grant-everything' };
  const ownerLevelItems = { 'owner-level-up': 1, 'owner-level-down': -1 };
  const ownerLevelMax = 49;
  const ownerConfirmationCode = 'OWNER99';

  function applyOwnerGrant(profile, { kind, item, amount }) {
    if (kind === 'set' && amount === 1 && item === ownerCommands.clear) {
      const fresh = AG.readProfile(null);
      for (const key of Object.keys(profile)) delete profile[key];
      Object.assign(profile, fresh);
      return true;
    }
    if (kind === 'set' && amount === 1 && item === ownerCommands.everything) {
      const availableShips = Object.entries(AG.BASE_SHIPS).filter(([id]) => AG.itemAvailable(id, Date.now()));
      const alienShips = profile.alienShips ??= {};
      const donors = new Set(Object.values(alienShips).map(ship => ship.donor));
      let nextId = 1;
      for (const [, ship] of availableShips) {
        if (!AG.canAlienateShip(ship) || donors.has(ship.name)) continue;
        while (Object.hasOwn(alienShips, 'alien-' + nextId)) nextId++;
        alienShips['alien-' + nextId++] = AG.createAlien(ship);
      }
      for (const id of [...availableShips.map(([id]) => id), ...Object.keys(alienShips),
        ...Object.keys(AG.UPGRADES), ...Object.keys(AG.BOOSTS), ...Object.keys(AG.MATERIALS),
        ...Object.keys(AG.TRAILS), ...Object.keys(AG.CRATES)]) {
        if (AG.itemAvailable(id, Date.now())) applyOwnerGrant(profile, { kind: 'item', item: id, amount: 999 });
      }
      for (const field of ['credits', 'gems']) {
        profile[field] = Math.min(Number.MAX_SAFE_INTEGER, (profile[field] ?? 0) + 1000000000000);
      }
      profile.discoveries = [...new Set([...(profile.discoveries ?? []), 'credit', 'gem'])];
      return true;
    }
    if (typeof item === 'string') item = item.trim();
    if (kind === 'set' && Object.hasOwn(ownerLevelItems, item)) {
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > ownerLevelMax) return false;
      kind = 'level';
      amount *= ownerLevelItems[item];
    }
    if (kind === 'set' && typeof item === 'string' && item.startsWith(removalPrefix)) {
      kind = 'remove';
      item = item.slice(removalPrefix.length);
    } else if ((kind === 'item' || kind === 'set') && Number.isSafeInteger(amount) && amount < 0) {
      kind = 'remove';
      amount = -amount;
    }
    if (kind === 'level') {
      if (!Number.isSafeInteger(amount) || !amount || Math.abs(amount) > ownerLevelMax) return false;
      profile.bestPilotLevel = AG.clamp((profile.bestPilotLevel ?? 1) + amount, 1, 50);
      profile.pilotXp = 0;
      if (profile.checkpoint) {
        profile.checkpoint.level = profile.bestPilotLevel;
        profile.checkpoint.xp = 0;
      }
      return true;
    }

    if (!['item', 'set', 'remove'].includes(kind) || !Number.isSafeInteger(amount) ||
        amount < (kind === 'set' ? 0 : 1) || amount > 1000000) return false;
    const quantity = owned => kind === 'set' ? amount :
      kind === 'remove' ? Math.max(0, owned - amount) : owned + amount;

    if (Object.hasOwn(AG.BASE_SHIPS, item) || Object.hasOwn(profile.alienShips ?? {}, item)) {
      const unlocked = profile.unlocked ??= [];
      const copies = profile.copies ??= {};
      const owned = unlocked.includes(item) ? (copies[item] ?? 1) : 0;
      const next = quantity(owned);
      if (!Number.isSafeInteger(next) || (owned > 0 && next === 0 && unlocked.length <= 1)) return false;
      if (!owned && next > 0) unlocked.push(item);
      if (next < owned) {
        const loadouts = profile.copyLoadouts?.[item] ?? {};
        for (const copy of Object.keys(loadouts)) {
          if (Number(copy) > next) delete loadouts[copy];
        }
        if (Array.isArray(profile.favoriteShipCopies)) {
          profile.favoriteShipCopies = profile.favoriteShipCopies.filter(key =>
            !key.startsWith(item + ':') || Number(key.slice(item.length + 1)) <= next);
        }
        if (!next) {
          unlocked.splice(unlocked.indexOf(item), 1);
          if (profile.loadouts) delete profile.loadouts[item];
          if (profile.copyLoadouts) delete profile.copyLoadouts[item];
          if (Array.isArray(profile.favoriteShips)) profile.favoriteShips = profile.favoriteShips.filter(id => id !== item);
        }
        if (profile.checkpoint?.shipId === item) profile.checkpoint = null;
        if (profile.ship === item && (!next || (profile.shipCopy ?? 1) > next)) {
          if (!next) profile.ship = unlocked[0];
          profile.shipCopy = 1;
        }
      }
      if (next) copies[item] = next;
      else delete copies[item];
    } else if (item === 'credit' || item === 'gem') {
      const field = item === 'credit' ? 'credits' : 'gems';
      const next = quantity(profile[field] ?? 0);
      if (!Number.isSafeInteger(next)) return false;
      profile[field] = next;
    } else {
      const bucket = [['upgrades', AG.UPGRADES], ['boosts', AG.BOOSTS], ['materials', AG.MATERIALS],
        ['trails', AG.TRAILS], ['crates', AG.CRATES]].find(([, catalog]) => Object.hasOwn(catalog, item))?.[0];
      if (!bucket) return false;
      const stock = profile[bucket] ??= {};
      const owned = stock[item] ?? 0;
      const next = quantity(owned);
      if (!Number.isSafeInteger(next) || (next > owned && !AG.canAwardItem(profile, item))) return false;
      if (next) stock[item] = next;
      else delete stock[item];
      if (next < owned) {
        if (bucket === 'upgrades') {
          const shipSpec = id => AG.BASE_SHIPS[id] ?? profile.alienShips?.[id];
          for (const [ship, loadout] of Object.entries(profile.loadouts ?? {})) {
            if (shipSpec(ship)) profile.loadouts[ship] = AG.fitLoadout(shipSpec(ship), loadout, stock);
          }
          for (const [ship, copies] of Object.entries(profile.copyLoadouts ?? {})) {
            for (const [copy, loadout] of Object.entries(copies)) {
              if (shipSpec(ship)) copies[copy] = AG.fitLoadout(shipSpec(ship), loadout, stock);
            }
          }
        }
        if (!next && profile.trail === item) profile.trail = '';
        if (!next && Array.isArray(profile.boostSlots)) {
          profile.boostSlots = profile.boostSlots.map(id => id === item ? '' : id);
        }
      }
    }
    if (kind !== 'remove' && amount > 0) {
      const discoveries = profile.discoveries ??= [];
      if (!discoveries.includes(item)) discoveries.push(item);
    }
    return true;
  }

  function createFirebaseProvider() {
    let app, auth, db, authApi, fsApi;
    const CDN = 'https://www.gstatic.com/firebasejs/11.6.1';
    const sessionKey = 'alien-shooter.active-session.v1';
    const sessionRef = uid => fsApi.doc(db, 'playerSessions', uid);
    const replaced = () => Object.assign(new Error('Another instance took over.'), { code: 'game/session-replaced' });
    let active = null;

    async function ensureLoaded() {
      if (auth && db) return;
      const [appMod, authMod, fsMod] = await Promise.all([
        import(CDN + '/firebase-app.js'),
        import(CDN + '/firebase-auth.js'),
        import(CDN + '/firebase-firestore.js')
      ]);
      app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(AG.FIREBASE_CONFIG);
      auth = authMod.initializeAuth(app, { persistence: authMod.browserSessionPersistence });
      db = fsMod.getFirestore(app);
      authApi = authMod;
      fsApi = fsMod;
    }

    return {
      async connect(user, explicit) {
        await ensureLoaded();
        let previous;
        try { previous = JSON.parse(sessionStorage.getItem(sessionKey)); } catch {}
        if (!explicit && previous?.uid === user.uid && previous.revoked) throw replaced();
        const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, '0')).join('');
        const ref = sessionRef(user.uid);
        const resumedToken = await fsApi.runTransaction(db, async tx => {
          const current = (await tx.get(ref)).data()?.token;
          if (!explicit && previous?.uid === user.uid && previous.token && previous.token !== current) throw replaced();
          tx.set(ref, { token, changedAt: fsApi.serverTimestamp() });
          return !explicit && previous?.uid === user.uid && previous.token === current ? current : null;
        });
        active = { uid: user.uid, token };
        try { sessionStorage.setItem(sessionKey, JSON.stringify(active)); } catch {}
        const username = auth.currentUser?.email?.split('@')[0];
        if (USERNAME_PATTERN.test(username ?? '')) {
          await fsApi.setDoc(fsApi.doc(db, 'playerNames', username), { uid: user.uid }).catch(() => {});
        }
        const owner = Boolean((await fsApi.getDocFromServer(fsApi.doc(db, 'gameOwners', user.uid)).catch(() => null))?.exists());
        return { owner, namespace: accountNamespace(user.uid) + '.' + token,
          prior: resumedToken ? accountNamespace(user.uid) + '.' + resumedToken : null };
      },
      watchChristmasTime(callback, onError) {
        const ref = fsApi.doc(db, 'gameSettings', 'christmasRelease');
        return fsApi.onSnapshot(ref, { includeMetadataChanges: true }, snap => {
          if (!snap.metadata.hasPendingWrites) callback(snap.data());
        }, onError);
      },
      async setChristmasTime(base, launch) {
        const ref = fsApi.doc(db, 'gameSettings', 'christmasRelease');
        await fsApi.setDoc(ref, { base, launch });
      },
      async findRecipient(username) {
        const snap = await fsApi.getDocFromServer(fsApi.doc(db, 'playerNames', username.toLowerCase()));
        return snap.exists() ? { uid: snap.data().uid, username } : null;
      },
      async queueGrant(recipient, grantId, { kind, item, amount }) {
        const ref = fsApi.doc(db, 'ownerGrants', recipient.uid, 'pending', grantId);
        return fsApi.runTransaction(db, async tx => {
          const existing = await tx.get(ref);
          if (existing.exists()) return;
          tx.set(ref, { kind, item, amount, state: 'pending', createdAt: fsApi.serverTimestamp() });
        });
      },
      async applyGrants(uid) {
        const token = active?.uid === uid ? active.token : null;
        if (!token) throw replaced();
        const inbox = fsApi.collection(db, 'ownerGrants', uid, 'pending');
        const grants = await fsApi.getDocsFromServer(fsApi.query(inbox, fsApi.where('state', '==', 'pending'), fsApi.limit(25)));
        if (grants.empty) return null;
        const ref = fsApi.doc(db, 'players', uid);
        return fsApi.runTransaction(db, async tx => {
          const session = await tx.get(sessionRef(uid));
          if (session.data()?.token !== token) throw replaced();
          const existing = (await tx.get(ref)).data();
          if (!existing?.profileJson) return null;
          const pending = await Promise.all(grants.docs.map(grant => tx.get(grant.ref)));
          const profile = JSON.parse(existing.profileJson);
          const applied = [];
          pending.sort((a, b) => (a.data()?.createdAt?.toMillis?.() ?? 0) - (b.data()?.createdAt?.toMillis?.() ?? 0));
          for (const grant of pending) {
            if (grant.data()?.state !== 'pending') continue;
            applied.push({ ref: grant.ref, state: applyOwnerGrant(profile, grant.data()) ? 'applied' : 'skipped' });
          }
          if (!applied.length) return null;
          const saveTimestamp = Math.max(Date.now(), existing.saveTimestamp + 1);
          const next = { ...existing, saveTimestamp, profileJson: JSON.stringify({ ...profile, saveTimestamp }),
            sessionToken: token, updatedAt: fsApi.serverTimestamp() };
          tx.set(ref, next);
          for (const grant of applied) tx.update(grant.ref, { state: grant.state });
          return next;
        });
      },
      watchSession(uid, onReplaced) {
        const token = active?.token;
        return fsApi.onSnapshot(sessionRef(uid), { includeMetadataChanges: true }, snap => {
          if (snap.metadata.fromCache || snap.metadata.hasPendingWrites || active?.token !== token || snap.data()?.token === token) return;
          active = null;
          try { sessionStorage.setItem(sessionKey, JSON.stringify({ uid, revoked: true })); } catch {}
          onReplaced();
        });
      },
      async init() {
        await ensureLoaded();
        const user = await new Promise(resolve => {
          let settled = false;
          const timer = setTimeout(() => {
            if (!settled) { settled = true; unsub?.(); resolve(auth.currentUser ?? null); }
          }, 3500);
          const unsub = authApi.onAuthStateChanged(auth, u => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            unsub?.();
            resolve(u ?? null);
          }, () => {
            if (!settled) { settled = true; clearTimeout(timer); resolve(null); }
          });
        });
        return user ? { uid: user.uid, displayName: user.displayName || user.email?.split('@')[0] || 'Pilot' } : null;
      },
      async signUp(email, password, displayName) {
        await ensureLoaded();
        const cred = await authApi.createUserWithEmailAndPassword(auth, email, password);
        if (displayName) {
          try { await authApi.updateProfile(cred.user, { displayName }); } catch {}
        }
        return { uid: cred.user.uid, displayName: displayName || cred.user.email?.split('@')[0] || 'Pilot' };
      },
      async signIn(email, password) {
        await ensureLoaded();
        const cred = await authApi.signInWithEmailAndPassword(auth, email, password);
        return { uid: cred.user.uid, displayName: cred.user.displayName || cred.user.email?.split('@')[0] || 'Pilot' };
      },
      async changePassword(uid, currentPassword, newPassword) {
        await ensureLoaded();
        const user = auth.currentUser;
        const session = active;
        if (!user?.email || user.uid !== uid || session?.uid !== uid ||
            (await fsApi.getDocFromServer(sessionRef(uid))).data()?.token !== session.token) throw replaced();
        const credential = authApi.EmailAuthProvider.credential(user.email, currentPassword);
        await authApi.reauthenticateWithCredential(user, credential);
        if (auth.currentUser !== user || active !== session) throw replaced();
        await authApi.updatePassword(user, newPassword);
      },
      async signOut() {
        await ensureLoaded();
        active = null;
        try { sessionStorage.removeItem(sessionKey); } catch {}
        await authApi.signOut(auth);
      },
      async readDoc(uid) {
        await ensureLoaded();
        const snap = await fsApi.getDocFromServer(fsApi.doc(db, 'players', uid));
        return snap.exists() ? snap.data() : null;
      },
      async writeDoc(uid, payload) {
        await ensureLoaded();
        const ref = fsApi.doc(db, 'players', uid);
        const token = active?.uid === uid ? active.token : null;
        if (!token) throw replaced();
        return fsApi.runTransaction(db, async tx => {
          if ((await tx.get(sessionRef(uid))).data()?.token !== token) throw replaced();
          const existing = (await tx.get(ref)).data();
          const previous = existing?.saveTimestamp ?? -1;
          if (previous >= payload.saveTimestamp) return existing?.profileJson === payload.profileJson;
          tx.set(ref, { ...payload, sessionToken: token, updatedAt: fsApi.serverTimestamp() });
          return true;
        });
      },
      subscribeDoc(uid, onDoc) {
        let closed = false;
        let unsub = null;
        ensureLoaded().then(() => {
          if (closed) return;
          unsub = fsApi.onSnapshot(fsApi.doc(db, 'players', uid), snap => {
            if (!closed && snap.exists() && !snap.metadata.hasPendingWrites && snap.data().sessionToken === active?.token) onDoc(snap.data());
          }, () => {});
        }).catch(() => {});
        return () => {
          closed = true;
          unsub?.();
        };
      }
    };
  }

  function createHttpApiProvider(baseUrl) {
    const TOKEN_KEY = 'alien-shooter.cloud-token';
    let memToken = '';
    const readToken = () => {
      try { return localStorage.getItem(TOKEN_KEY) || memToken; } catch { return memToken; }
    };
    const writeToken = token => {
      memToken = token || '';
      try {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
      } catch {}
    };

    async function apiFetch(path, opts = {}) {
      const headers = new Headers(opts.headers || {});
      const token = readToken();
      if (token) headers.set('Authorization', 'Bearer ' + token);
      if (opts.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      let res;
      try {
        res = await fetch(baseUrl + path, {
          ...opts,
          headers,
          credentials: 'same-origin'
        });
      } catch {
        const err = new Error('Network error');
        err.code = 'unavailable';
        throw err;
      }
      let data = null;
      try {
        const text = await res.text();
        data = text ? JSON.parse(text) : null;
      } catch {}
      if (!res.ok) {
        const err = new Error(data?.error || 'Request failed');
        err.code = data?.code || (res.status >= 500 ? 'unavailable' : 'unknown');
        err.status = res.status;
        throw err;
      }
      return data;
    }

    return {
      async init() {
        const data = await apiFetch('/session');
        if (data?.user) {
          return { uid: data.user.uid, displayName: data.user.displayName };
        }
        writeToken('');
        return null;
      },
      async signUp(email, password, displayName) {
        const username = displayName || String(email).split('@')[0];
        const data = await apiFetch('/signup', {
          method: 'POST',
          body: JSON.stringify({ username, password })
        });
        if (data?.token) writeToken(data.token);
        return { uid: data.uid, displayName: data.displayName };
      },
      async signIn(email, password) {
        const username = String(email).split('@')[0];
        const data = await apiFetch('/signin', {
          method: 'POST',
          body: JSON.stringify({ username, password })
        });
        if (data?.token) writeToken(data.token);
        return { uid: data.uid, displayName: data.displayName };
      },
      async signOut() {
        try {
          await apiFetch('/signout', { method: 'POST' });
        } catch {}
        writeToken('');
      },
      async readDoc(uid) {
        try {
          return await apiFetch('/players/' + encodeURIComponent(uid));
        } catch (err) {
          if (err?.status === 404) return null;
          throw err;
        }
      },
      async writeDoc(uid, payload) {
        const body = JSON.stringify({ ...payload, updatedAt: Date.now() });
        await apiFetch('/players/' + encodeURIComponent(uid), {
          method: 'PUT',
          body,
          keepalive: body.length < 60000
        });
      }
    };
  }

  function createBrowserStoreProvider(migrationOnly = false) {
    const STORE_LS_KEY = 'alien-shooter.preview-cloud-store.v1';
    const STORE_DB_NAME = 'alien-shooter.preview-cloud-db';
    const STORE_OBJ_STORE = 'kv';
    const CHANNEL_NAME = 'alien-shooter.cloud-sync';
    const USERNAME_RE = /^[a-zA-Z0-9_-]{3,20}$/;

    const emptyStore = () => ({ users: {}, usernames: {}, sessions: {}, players: {}, activeToken: '' });
    const normalizeStore = raw => {
      const parsed = raw && typeof raw === 'object' ? raw : {};
      return {
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        usernames: parsed.usernames && typeof parsed.usernames === 'object' ? parsed.usernames : {},
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
        activeToken: typeof parsed.activeToken === 'string' ? parsed.activeToken : ''
      };
    };

    let memStore = (() => {
      try {
        const s = localStorage.getItem(STORE_LS_KEY);
        if (s) return normalizeStore(JSON.parse(s));
      } catch {}
      return emptyStore();
    })();

    let idbPromise = null;
    function getDb() {
      if (idbPromise) return idbPromise;
      idbPromise = new Promise(resolve => {
        try {
          if (!window.indexedDB) { resolve(null); return; }
          const req = window.indexedDB.open(STORE_DB_NAME, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE_OBJ_STORE)) {
              req.result.createObjectStore(STORE_OBJ_STORE);
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = req.onblocked = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      return idbPromise;
    }

    let hydrated = false;
    async function ensureHydrated() {
      if (hydrated) return memStore;
      hydrated = true;
      try {
        const s = localStorage.getItem(STORE_LS_KEY);
        if (s) memStore = normalizeStore(JSON.parse(s));
      } catch {}
      const db = await Promise.race([getDb(), new Promise(r => setTimeout(() => r(null), 400))]);
      if (!db) return memStore;
      const fromIdb = await new Promise(resolve => {
        try {
          const tx = db.transaction(STORE_OBJ_STORE, 'readonly');
          const req = tx.objectStore(STORE_OBJ_STORE).get('store');
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (fromIdb && typeof fromIdb === 'object') {
        const idbNorm = normalizeStore(fromIdb);
        if (Object.keys(idbNorm.users).length >= Object.keys(memStore.users).length) {
          memStore = idbNorm;
        }
      }
      return memStore;
    }

    async function saveStore(store) {
      memStore = store;
      try {
        localStorage.setItem(STORE_LS_KEY, JSON.stringify(store));
      } catch {}
      const db = await getDb();
      if (!db) return;
      await new Promise(resolve => {
        try {
          const tx = db.transaction(STORE_OBJ_STORE, 'readwrite');
          tx.objectStore(STORE_OBJ_STORE).put(store, 'store');
          tx.oncomplete = () => resolve();
          tx.onerror = tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    function randomHex(bytes) {
      const arr = new Uint8Array(bytes);
      if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(arr);
      } else {
        for (let i = 0; i < bytes; i++) arr[i] = (Math.random() * 256) | 0;
      }
      return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    }

    function fallbackHashHex(text) {
      let h1 = 0x811c9dc5;
      let h2 = 0x9e3779b9;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = Math.imul(h2 ^ ((c + i) & 0xff), 0x85ebca6b);
      }
      return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    }

    async function hashPassword(password, salt) {
      const input = salt + ':' + password;
      try {
        if (globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined') {
          const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
          return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        }
      } catch {}
      return 'fb_' + fallbackHashHex(input);
    }

    let channel = null;
    try {
      if (!migrationOnly && typeof BroadcastChannel === 'function') channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {}

    return {
      async readPreviewSave(username, password) {
        const store = await ensureHydrated();
        const uid = store.usernames[username.toLowerCase()];
        const user = uid ? store.users[uid] : null;
        if (!user || await hashPassword(password, user.salt) !== user.hash) return null;
        return { uid, doc: store.players[uid] ?? null };
      },
      async init() {
        const store = await ensureHydrated();
        const token = store.activeToken;
        const sess = token ? store.sessions[token] : null;
        const user = sess ? store.users[sess.uid] : null;
        return user ? { uid: user.uid, displayName: user.username } : null;
      },
      async signUp(email, password, displayName) {
        const store = await ensureHydrated();
        const username = String(displayName || String(email).split('@')[0]).trim();
        if (!USERNAME_RE.test(username)) {
          const err = new Error('Username must be 3–20 characters (letters, numbers, _ or -).');
          err.code = 'auth/invalid-username';
          throw err;
        }
        if (String(password ?? '').length < 6) {
          const err = new Error('Password must be at least 6 characters.');
          err.code = 'auth/weak-password';
          throw err;
        }
        const lower = username.toLowerCase();
        if (store.usernames[lower]) {
          const err = new Error('That username is already taken.');
          err.code = 'auth/email-already-in-use';
          throw err;
        }
        const uid = 'u_' + randomHex(12);
        const salt = randomHex(16);
        const hash = await hashPassword(String(password), salt);
        store.users[uid] = { uid, username, usernameLower: lower, salt, hash, createdAt: Date.now() };
        store.usernames[lower] = uid;
        const token = randomHex(24);
        store.sessions[token] = { uid, createdAt: Date.now() };
        store.activeToken = token;
        await saveStore(store);
        return { uid, displayName: username };
      },
      async signIn(email, password) {
        const store = await ensureHydrated();
        const lower = String(email).split('@')[0].trim().toLowerCase();
        const uid = store.usernames[lower];
        const user = uid ? store.users[uid] : null;
        const checkHash = user ? await hashPassword(String(password), user.salt) : '';
        if (!user || checkHash !== user.hash) {
          const err = new Error('Invalid username or password.');
          err.code = 'auth/invalid-credential';
          throw err;
        }
        const token = randomHex(24);
        store.sessions[token] = { uid: user.uid, createdAt: Date.now() };
        store.activeToken = token;
        await saveStore(store);
        return { uid: user.uid, displayName: user.username };
      },
      async signOut() {
        const store = await ensureHydrated();
        const token = store.activeToken;
        if (token && store.sessions[token]) delete store.sessions[token];
        store.activeToken = '';
        await saveStore(store);
      },
      async readDoc(uid) {
        const store = await ensureHydrated();
        return store.players[uid] ? { ...store.players[uid] } : null;
      },
      async writeDoc(uid, payload) {
        const store = await ensureHydrated();
        const prev = store.players[uid] || {};
        const doc = { ...prev, ...payload, updatedAt: Date.now() };
        store.players[uid] = doc;
        await saveStore(store);
        try { channel?.postMessage({ type: 'doc', uid, doc }); } catch {}
      },
      subscribeDoc(uid, onDoc) {
        const cleanups = [];
        try {
          if (typeof BroadcastChannel === 'function') {
            const sub = new BroadcastChannel(CHANNEL_NAME);
            sub.onmessage = ev => {
              if (ev?.data?.type === 'doc' && ev.data.uid === uid && ev.data.doc) onDoc(ev.data.doc);
            };
            cleanups.push(() => sub.close());
          }
        } catch {}
        if (typeof window?.addEventListener === 'function') {
          const onStorage = ev => {
            if (ev.key !== STORE_LS_KEY || !ev.newValue) return;
            try {
              const parsed = normalizeStore(JSON.parse(ev.newValue));
              memStore = parsed;
              if (parsed.players[uid]) onDoc(parsed.players[uid]);
            } catch {}
          };
          window.addEventListener('storage', onStorage);
          cleanups.push(() => window.removeEventListener('storage', onStorage));
        }
        return () => {
          for (const fn of cleanups) {
            try { fn(); } catch {}
          }
        };
      }
    };
  }

  function createCloudAuth(storage, options = {}) {
    const providerFactory = options.provider
      ? () => options.provider
      : () => (AG.firebaseConfigured?.()
        ? createFirebaseProvider()
        : AG.CLOUD_API_BASE
          ? createHttpApiProvider(AG.CLOUD_API_BASE)
          : createBrowserStoreProvider());
    const isConfigured = () => !options.disabled && Boolean(options.provider || AG.cloudConfigured?.());
    let provider = null;
    const listeners = new Set();
    const remoteListeners = new Set();
    let syncInFlight = null;
    let stopAutoSyncFn = null;
    let connection = null;
    let evicting = false;
    const namespaceFor = uid => connection?.namespace ?? accountNamespace(uid);

    const state = {
      mode: 'guest',
      owner: false,
      uid: null,
      username: '',
      syncStatus: 'local',
      lastSyncedAt: 0,
      autoSync: true,
      providerKind: options.provider ? 'custom' : (AG.cloudProviderKind?.() ?? 'none'),
      configured: isConfigured(),
      ready: false
    };

    function emit() {
      const snapshot = {
        ...state,
        providerKind: options.provider ? 'custom' : (AG.cloudProviderKind?.() ?? 'none'),
        configured: isConfigured()
      };
      for (const fn of listeners) {
        try { fn(snapshot); } catch {}
      }
    }

    function emitRemote(payload) {
      for (const fn of remoteListeners) {
        try { fn(payload); } catch {}
      }
    }

    function setState(patch) {
      Object.assign(state, patch);
      emit();
    }

    function stopAutoSync() {
      if (stopAutoSyncFn) {
        try { stopAutoSyncFn(); } catch {}
        stopAutoSyncFn = null;
      }
    }

    function evictSession() {
      if (evicting || state.mode !== 'account') return;
      evicting = true;
      stopAutoSync();
      storage.setCloudSync(null);
      connection = null;
      setState({ mode: 'guest', uid: null, owner: false, username: '', syncStatus: 'replaced', lastSyncedAt: 0 });
      storage.switchNamespace(GUEST_NAMESPACE).then(() => emitRemote({ replaced: true })).finally(() => { evicting = false; });
    }

    function attachCloudWriter(uid, username) {
      storage.setCloudSync(async (profileJson, saveTimestamp) => {
        if (!provider || state.mode !== 'account' || state.uid !== uid) return false;
        setState({ syncStatus: 'syncing' });
        try {
          const written = await provider.writeDoc(uid, {
            username,
            usernameLower: username.toLowerCase(),
            profileJson,
            saveTimestamp
          });
          if (state.uid !== uid) return false;
          if (written === false) {
            setState({ syncStatus: 'conflict' });
            return false;
          }
          setState({ syncStatus: 'synced', lastSyncedAt: Date.now() });
          return true;
        } catch (error) {
          if (error.code === 'game/session-replaced') evictSession();
          else if (state.uid === uid) setState({ syncStatus: 'offline' });
          return false;
        }
      });
    }

    async function applyRemoteDoc(cloudDoc) {
      if (state.mode !== 'account' || !state.uid || !cloudDoc?.profileJson) return false;
      const cloudTs = cloudDoc.saveTimestamp ?? 0;
      const localTs = storage.getTimestamp();
      if (cloudTs <= localTs || storage.hasPendingCloudSync?.()) return false;
      await storage.switchNamespace(namespaceFor(state.uid), {
        data: cloudDoc.profileJson,
        timestamp: cloudTs
      });
      setState({ syncStatus: 'synced', lastSyncedAt: Date.now() });
      emitRemote({ uid: state.uid, timestamp: cloudTs });
      return true;
    }

    async function runSync(silent = false) {
      if (state.mode !== 'account' || !state.uid || !provider) return { ok: false, pulled: false };
      if (!silent) setState({ syncStatus: 'syncing' });
      try {
        const flushed = await storage.flush();
        if (!flushed) {
          if (state.mode === 'account' && state.syncStatus !== 'conflict') setState({ syncStatus: 'offline' });
          return { ok: false, pulled: false };
        }
        if (state.mode !== 'account') return { ok: false, pulled: false };
        const uid = state.uid;
        const delivered = !silent && (options.canReceiveGrants?.() ?? true) && await provider.applyGrants?.(uid);
        const cloudDoc = delivered || await provider.readDoc(uid);
        if (state.uid !== uid) return { ok: false, pulled: false };
        const cloudTs = cloudDoc?.profileJson ? (cloudDoc.saveTimestamp ?? 0) : -1;
        const localTs = storage.getTimestamp();
        if (cloudDoc?.profileJson && cloudTs > localTs && !storage.hasPendingCloudSync?.()) {
          await storage.switchNamespace(namespaceFor(state.uid), {
            data: cloudDoc.profileJson,
            timestamp: cloudTs
          });
          setState({ syncStatus: 'synced', lastSyncedAt: Date.now() });
          emitRemote({ uid: state.uid, timestamp: cloudTs });
          return { ok: true, pulled: true };
        }
        if (storage.getRawSave() && localTs > cloudTs) {
          const written = await provider.writeDoc(state.uid, {
            username: state.username,
            usernameLower: state.username.toLowerCase(),
            profileJson: storage.getRawSave(),
            saveTimestamp: localTs
          });
          if (written === false) {
            setState({ syncStatus: 'conflict' });
            return { ok: false, pulled: false };
          }
        }
        setState({ syncStatus: 'synced', lastSyncedAt: Date.now() });
        return { ok: true, pulled: false };
      } catch (error) {
        if (error.code === 'game/session-replaced') evictSession();
        else if (state.mode === 'account') setState({ syncStatus: 'offline' });
        return { ok: false, pulled: false };
      }
    }

    function syncNow(opts = {}) {
      if (syncInFlight) return syncInFlight;
      syncInFlight = runSync(Boolean(opts?.silent)).finally(() => {
        syncInFlight = null;
      });
      return syncInFlight;
    }

    function startAutoSync(uid) {
      stopAutoSync();
      const cleanups = [];
      if (provider.watchSession) cleanups.push(provider.watchSession(uid, evictSession));
      if (typeof provider?.subscribeDoc === 'function') {
        try {
          const unsub = provider.subscribeDoc(uid, doc => {
            applyRemoteDoc(doc).catch(() => {});
          });
          if (typeof unsub === 'function') cleanups.push(unsub);
        } catch {}
      }
      const intervalMs = options.syncIntervalMs ?? (AG.firebaseConfigured?.() ? 0 : 15000);
      if (intervalMs > 0 && typeof setInterval === 'function') {
        const timer = setInterval(() => {
          syncNow({ silent: true });
        }, intervalMs);
        cleanups.push(() => clearInterval(timer));
      }
      if (typeof window?.addEventListener === 'function') {
        const onWake = () => { syncNow({ silent: true }); };
        window.addEventListener('online', onWake);
        window.addEventListener('focus', onWake);
        cleanups.push(() => {
          window.removeEventListener('online', onWake);
          window.removeEventListener('focus', onWake);
        });
      }
      if (typeof document?.addEventListener === 'function') {
        const onVis = () => {
          if (document.visibilityState === 'hidden') storage.flush();
          else syncNow({ silent: true });
        };
        document.addEventListener('visibilitychange', onVis);
        cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
      }
      stopAutoSyncFn = () => {
        for (const fn of cleanups) {
          try { fn(); } catch {}
        }
      };
    }

    async function reconcileAndAttach(user, fallbackUsername, explicit = false) {
      connection = await provider.connect?.(user, explicit) ?? null;
      const username = user.displayName || fallbackUsername || 'Pilot';
      const nsKey = namespaceFor(user.uid);
      let cloudDoc = null;
      let offline = false;
      try {
        cloudDoc = await provider.readDoc(user.uid);
      } catch {
        offline = true;
      }
      if (offline && provider.connect) throw Object.assign(new Error('Could not load cloud save.'), { code: 'unavailable' });
      const resolvedName = cloudDoc?.username || username;
      let cloudSeed = cloudDoc?.profileJson
        ? { data: cloudDoc.profileJson, timestamp: cloudDoc.saveTimestamp ?? 0 }
        : null;
      const resume = connection?.prior ? await storage.readNamespace(connection.prior) : null;
      const pending = resume && resume.timestamp > (cloudSeed?.timestamp ?? -1) ? resume : null;
      if (pending) cloudSeed = pending;
      const prevTs = storage.getTimestamp();
      const prevNs = storage.getNamespace();
      const res = await storage.switchNamespace(nsKey, cloudSeed);
      attachCloudWriter(user.uid, resolvedName);
      if ((res.localNewer || pending) && res.data && !offline) {
        setState({ mode: 'account', uid: user.uid, owner: Boolean(connection?.owner), username: resolvedName, syncStatus: 'syncing' });
        try {
          const written = await provider.writeDoc(user.uid, {
            username: resolvedName,
            usernameLower: resolvedName.toLowerCase(),
            profileJson: res.data,
            saveTimestamp: res.timestamp
          });
          if (written === false) setState({ syncStatus: 'conflict' });
          else setState({ syncStatus: 'synced', lastSyncedAt: Date.now() });
        } catch {
          setState({ syncStatus: 'offline' });
        }
      } else {
        setState({
          mode: 'account',
          uid: user.uid,
          owner: Boolean(connection?.owner),
          username: resolvedName,
          syncStatus: offline ? 'offline' : 'synced',
          lastSyncedAt: cloudDoc?.profileJson && !offline ? Date.now() : 0
        });
      }
      if (provider.applyGrants && state.mode === 'account') {
        try {
          const delivered = await provider.applyGrants(user.uid);
          if (delivered) await applyRemoteDoc(delivered);
        } catch (error) {
          if (error.code === 'game/session-replaced') evictSession();
        }
      }
      if (state.mode === 'account') startAutoSync(user.uid);
      const loadedCloudProfile = Boolean(cloudSeed && (!res.localNewer || prevNs !== nsKey || res.timestamp !== prevTs));
      return { loadedCloudProfile, username: resolvedName };
    }

    return {
      isConfigured,
      validateUsername,
      validatePassword,
      getState() {
        return {
          ...state,
          canChangePassword: Boolean(provider?.changePassword),
          providerKind: options.provider ? 'custom' : (AG.cloudProviderKind?.() ?? 'none'),
          configured: isConfigured()
        };
      },
      onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      onRemoteProfile(fn) {
        remoteListeners.add(fn);
        return () => remoteListeners.delete(fn);
      },

      async init() {
        state.configured = isConfigured();
        if (!state.configured) {
          stopAutoSync();
          setState({ mode: 'guest', syncStatus: 'local', ready: true });
          return { loadedCloudProfile: false, state: this.getState() };
        }
        try {
          provider ??= providerFactory();
          const user = await provider.init();
          if (user) {
            const { loadedCloudProfile } = await reconcileAndAttach(user);
            setState({ ready: true });
            return { loadedCloudProfile, state: this.getState() };
          }
          stopAutoSync();
          await storage.switchNamespace(GUEST_NAMESPACE);
          setState({ mode: 'guest', uid: null, username: '', syncStatus: 'local', ready: true });
          return { loadedCloudProfile: false, state: this.getState() };
        } catch (error) {
          stopAutoSync();
          setState({ mode: 'guest', uid: null, owner: false, syncStatus: error.code === 'game/session-replaced' ? 'replaced' : 'offline', ready: true });
          return { loadedCloudProfile: false, state: this.getState() };
        }
      },

      async signUp(usernameInput, passwordInput, migrateGuest = true) {
        if (!isConfigured()) {
          return { ok: false, error: 'Cloud accounts are not configured yet. Add your Firebase config in js/cloud-config.js.' };
        }
        const uCheck = validateUsername(usernameInput);
        if (!uCheck.ok) return uCheck;
        const pCheck = validatePassword(passwordInput);
        if (!pCheck.ok) return pCheck;
        const cleanUsername = uCheck.value;
        try {
          provider ??= providerFactory();
          await storage.flush();
          let localSeed = migrateGuest ? await storage.readNamespace(GUEST_NAMESPACE) : null;
          if (migrateGuest && !options.provider && AG.firebaseConfigured?.()) {
            const preview = await createBrowserStoreProvider(true).readPreviewSave(cleanUsername, pCheck.value);
            if (preview) {
              const saved = await storage.readNamespace(accountNamespace(preview.uid));
              const doc = preview.doc;
              localSeed = doc?.profileJson && (!saved || (doc.saveTimestamp ?? 0) > saved.timestamp)
                ? { data: doc.profileJson, timestamp: doc.saveTimestamp ?? 0 }
                : saved ?? localSeed;
            }
          }
          const user = await provider.signUp(usernameToEmail(cleanUsername), pCheck.value, cleanUsername);
          connection = await provider.connect?.(user, true) ?? null;
          const seedPayload = localSeed?.data
            ? { data: localSeed.data, timestamp: Math.max(localSeed.timestamp || 0, Date.now()) }
            : { data: JSON.stringify(AG.readProfile(null)), timestamp: Date.now() };
          const nsKey = namespaceFor(user.uid);
          await storage.switchNamespace(nsKey, seedPayload);
          attachCloudWriter(user.uid, cleanUsername);
          setState({ mode: 'account', uid: user.uid, owner: Boolean(connection?.owner), username: cleanUsername, syncStatus: 'syncing' });
          const seedData = storage.getRawSave() || seedPayload.data;
          storage.setItem(GUEST_NAMESPACE, seedData);
          const saved = await storage.flush();
          if (!saved && state.syncStatus !== 'conflict') setState({ syncStatus: 'offline' });
          startAutoSync(user.uid);
          return { ok: true, state: this.getState() };
        } catch (err) {
          setState({ syncStatus: state.mode === 'account' ? 'error' : 'local' });
          return { ok: false, error: friendlyAuthError(err) };
        }
      },

      async signIn(usernameInput, passwordInput) {
        if (!isConfigured()) {
          return { ok: false, error: 'Cloud accounts are not configured yet. Add your Firebase config in js/cloud-config.js.' };
        }
        const uCheck = validateUsername(usernameInput);
        if (!uCheck.ok) return uCheck;
        if (!String(passwordInput ?? '')) return { ok: false, error: 'Enter your password.' };
        const cleanUsername = uCheck.value;
        try {
          provider ??= providerFactory();
          await storage.flush();
          const user = await provider.signIn(usernameToEmail(cleanUsername), String(passwordInput));
          await reconcileAndAttach(user, cleanUsername, true);
          return { ok: true, state: this.getState() };
        } catch (err) {
          return { ok: false, error: friendlyAuthError(err) };
        }
      },

      syncNow,

      async findGrantRecipient(raw) {
        const username = validateUsername(raw);
        if (!username.ok) throw new Error(username.error);
        if (!state.owner || !provider?.findRecipient) throw new Error('Sign in with the owner account.');
        if (username.value.toLowerCase() === state.username.toLowerCase()) {
          return { uid: state.uid, username: state.username };
        }
        return provider.findRecipient(username.value);
      },

      async changePassword(currentPassword, newPassword) {
        if (state.mode !== 'account' || !provider?.changePassword) {
          return { ok: false, error: 'Sign in to change your password.' };
        }
        if (!currentPassword) return { ok: false, error: 'Enter your current password.' };
        const check = validatePassword(newPassword);
        if (!check.ok) return check;
        if (currentPassword === check.value) return { ok: false, error: 'Choose a password different from your current password.' };
        try {
          await provider.changePassword(state.uid, currentPassword, check.value);
          return { ok: true };
        } catch (error) {
          const wrongPassword = ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password'].includes(error.code);
          return { ok: false, error: wrongPassword ? 'Current password is incorrect.' : friendlyAuthError(error) };
        }
      },

      watchChristmasTime(callback, onError) {
        if (!provider?.watchChristmasTime) return onError();
        return provider.watchChristmasTime(callback, onError);
      },
      async setChristmasTime(launch) {
        if (!state.owner || state.mode !== 'account' || !provider?.setChristmasTime) throw new Error('Sign in with the owner account.');
        if (!Number.isSafeInteger(launch) || launch <= Date.now()) throw new Error('Choose a future time.');
        await provider.setChristmasTime(Date.parse(AG.releaseSchedule.christmas), launch);
      },
      async sendOwnerGrant(recipient, grantId, grant) {
        if (!state.owner || !provider?.queueGrant) throw new Error('Sign in with the owner account.');
        if (Object.hasOwn(ownerCommands, grant.kind)) {
          if (grant.ownerCode !== ownerConfirmationCode) throw new Error('Enter the owner code to confirm.');
          await provider.queueGrant(recipient, grantId, { kind: 'set', item: ownerCommands[grant.kind], amount: 1 });
          return;
        }
        if (grant.kind === 'level') {
          if (!Number.isSafeInteger(grant.amount) || !grant.amount || Math.abs(grant.amount) > ownerLevelMax) {
            throw new Error('Enter a whole number from 1 to ' + ownerLevelMax + '.');
          }
          if (Math.abs(grant.amount) > 1) {
            // The owner-only set-grant format already supports batching with the deployed rules.
            const item = grant.amount > 0 ? 'owner-level-up' : 'owner-level-down';
            await provider.queueGrant(recipient, grantId, { kind: 'set', item, amount: Math.abs(grant.amount) });
            return;
          }
        }
        const command = grant.kind === 'remove'
          ? { kind: 'set', item: removalPrefix + grant.item, amount: grant.amount }
          : grant;
        await provider.queueGrant(recipient, grantId, command);
      },

      async signOut() {
        stopAutoSync();
        try {
          await storage.flush();
        } catch {}
        storage.setCloudSync(null);
        try {
          if (provider) await provider.signOut();
        } catch {}
        await storage.switchNamespace(GUEST_NAMESPACE);
        connection = null;
        setState({ mode: 'guest', uid: null, owner: false, username: '', syncStatus: 'local', lastSyncedAt: 0 });
        return { ok: true, state: this.getState() };
      },

      destroy() {
        stopAutoSync();
        storage.setCloudSync(null);
        listeners.clear();
        remoteListeners.clear();
      }
    };
  }

  Object.assign(AG, {
    createCloudAuth,
    createBrowserStoreProvider,
    validateUsername,
    validatePassword,
    applyOwnerGrant,
    ownerLevelMax,
    GUEST_NAMESPACE,
    accountNamespace
  });
})();
