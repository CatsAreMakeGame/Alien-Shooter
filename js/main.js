(async () => {
  'use strict';

  const AG = window.AG;
  const testGame = AG.testGame;
  let adminUnlocked = false;
  try { adminUnlocked = sessionStorage.getItem('alien-shooter.admin') === 'yes'; } catch {}
  // The test tab has no Firebase session of its own.
  const sourceTab = testGame ? window.opener : null;
  if (testGame) window.opener = null;
  function signedInOwner() {
    try {
      if (!sourceTab || sourceTab.closed || sourceTab.AG?.testGame) return false;
      const state = sourceTab.AG?.cloudAuth?.getState();
      return state?.mode === 'account' && state.owner === true && state.syncStatus !== 'replaced';
    } catch {
      return false;
    }
  }
  async function readReleaseSchedule() {
    if (!/^https?:$/.test(location.protocol)) return null;
    try {
      const response = await fetch(new URL('release.json', document.baseURI), { cache: 'no-store', signal: AbortSignal.timeout(2500) });
      if (!response.ok) return null;
      const manifest = await response.json();
      if (typeof manifest.revision !== 'string' || typeof manifest.refreshOpenTabs !== 'boolean' ||
          !Object.keys(AG.releaseSchedule).filter(key => key !== 'revision' && key !== 'refreshOpenTabs').every(key =>
            ((key === 'computer' || key === 'christmas') && manifest[key] === null) ||
            typeof manifest[key] === 'string' && Number.isFinite(Date.parse(manifest[key])))) return null;
      return Object.fromEntries(Object.keys(AG.releaseSchedule).map(key => [key, manifest[key]]));
    } catch {
      return null;
    }
  }

  const builtRevision = AG.releaseSchedule.revision;
  const initialSchedule = await readReleaseSchedule();
  Object.assign(AG.releaseSchedule, initialSchedule);
  const initialUrl = new URL(location.href);
  let pendingRelease = !testGame && initialSchedule?.refreshOpenTabs && initialSchedule.revision !== builtRevision &&
    initialUrl.searchParams.get('build') !== initialSchedule.revision ? initialSchedule : null;
  let reloading = false;
  const isFlight = state => ['playing', 'intermission', 'paused'].includes(state);

  function atMainMenu() {
    return game.state === 'home' && !panelKind &&
      (!game.liveSession || game.liveSession.state === 'home');
  }

  async function applyPendingRelease() {
    if (!pendingRelease || reloading || !atMainMenu()) return;
    reloading = true;
    await game.storage.flush();
    if (!pendingRelease || !atMainMenu()) { reloading = false; return; }
    const url = new URL(location.href);
    url.searchParams.set('build', pendingRelease.revision);
    url.searchParams.set('checked', Date.now());
    location.replace(url.href);
  }
  let loadedSchedule = JSON.stringify(AG.releaseSchedule);
  let releaseCheckPending = false;
  async function checkForRelease() {
    if (releaseCheckPending) return;
    releaseCheckPending = true;
    if (testGame) {
      try {
        const response = await fetch(new URL('test-artwork.json', document.baseURI), {
          cache: 'no-store', signal: AbortSignal.timeout(2500)
        });
        if (!response.ok) return;
        const { revision } = await response.json();
        if (typeof revision === 'string' && revision !== AG.testArtworkRevision) {
          showTestArtworkUpdate();
        }
      } catch {
        // A temporary network failure can be retried on the next check.
      } finally {
        releaseCheckPending = false;
      }
      return;
    }
    const next = await readReleaseSchedule();
    releaseCheckPending = false;
    if (!next || JSON.stringify(next) === loadedSchedule) return;
    loadedSchedule = JSON.stringify(next);
    if (!next.refreshOpenTabs) {
      pendingRelease = null;
      Object.assign(AG.releaseSchedule, next);
      return;
    }
    pendingRelease = next;
    applyPendingRelease();
  }
  const changelogTime = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const $ = id => document.getElementById(id);
  const loading = $('game-loading');
  const loadingStatus = $('game-loading-status');
  if (testGame && !adminUnlocked && !AG.cosmeticsPreview) {
    loadingStatus.textContent = 'Open Test game from the unlocked Admin testing panel.';
    $('game-loading-progress').hidden = true;
    return;
  }
  async function waitForSiteUnlock() {
    if (AG.updateUnlocked()) return;
    const lock = $('site-lock');
    const form = $('site-lock-form');
    const input = $('site-lock-input');
    const err = $('site-lock-error');
    if (!lock || !form || !input) return;
    const timerEl = $('site-lock-timer');
    const reopenMs = Date.parse(AG.UPDATE_REOPEN_AT);
    const updateLockTimer = () => {
      if (!timerEl || !Number.isFinite(reopenMs)) return;
      const opensAt = new Date(reopenMs);
      timerEl.dateTime = opensAt.toISOString();
      const left = Math.max(0, Math.ceil((reopenMs - Date.now()) / 1000));
      const text = left <= 0
        ? 'Opening soon'
        : 'Opens in ' + [Math.floor(left / 3600) + 'h', Math.floor(left / 60) % 60 + 'm', left % 60 + 's'].slice(left >= 3600 ? 0 : 1).join(' ');
      if (timerEl.textContent !== text) timerEl.textContent = text;
    };
    updateLockTimer();
    document.body.classList.add('is-site-locked');
    loading.hidden = true;
    lock.hidden = false;
    input.focus();
    await new Promise(resolve => {
      const finish = () => {
        clearInterval(timerId);
        form.removeEventListener('submit', onSubmit);
        if (err) err.textContent = '';
        lock.hidden = true;
        loading.hidden = false;
        document.body.classList.remove('is-site-locked');
        resolve();
      };
      const onSubmit = event => {
        event.preventDefault();
        if (!AG.unlockUpdateGate(input.value)) {
          if (err) err.textContent = 'Incorrect access code.';
          input.select();
          input.focus();
          return;
        }
        finish();
      };
      const timerId = setInterval(() => {
        if (AG.updateUnlocked()) finish();
        else updateLockTimer();
      }, 1000);
      form.addEventListener('submit', onSubmit);
    });
  }
  if (!AG.cosmeticsPreview) await waitForSiteUnlock();
  loadingStatus.textContent = 'Preparing the flight deck…';
  const canvas = $('sky');
  const view = new AG.FlightView(canvas);
  const audio = new AG.FlightAudio(syncAudio);
  const storage = testGame ? {
    getItem: () => null,
    setItem() {},
    flush: async () => true
  } : await AG.openSaveStorage();
  const cloudAuth = AG.createCloudAuth(storage, { disabled: testGame, canReceiveGrants: () => AG.game?.canVisitBase() && !AG.game.testing });
  loadingStatus.textContent = testGame ? 'Starting a fresh test game…' : 'Loading saved progress…';
  await cloudAuth.init();
  const game = new AG.Game(storage, notify);
  game.canAdminRestock = () => AG.orbitLive() && (game.testing || adminUnlocked || canUseOwnerPanel());
  if (testGame) {
    game.isTestOwner = signedInOwner;
    game.enterTesting();
    $('skip').firstElementChild.textContent = '»';
    document.body.classList.add('test-game');
    document.title = 'Alien Shooter · Test game';
    const brand = $('brand-ship').closest('a');
    brand.href = AG.cosmeticsPreview ? '?preview=cosmetics' : '?test=1';
    brand.setAttribute('aria-label', 'Alien Shooter test game home');
    brand.querySelector('.brand-end').textContent = '/TEST GAME';
  }
  let appliedUiScale;
  function syncUiScale() {
    const flying = isFlight(game.state);
    const scaled = flying && game.profile.flightUiLayout !== 'classic';
    document.body.classList.toggle('flight-ui', flying);
    document.body.classList.toggle('scaled-flight-ui', scaled);
    const percent = game.profile.uiScale ?? 100;
    if (percent === appliedUiScale) return;
    appliedUiScale = percent;
    document.documentElement.style.setProperty('--ui-scale', percent / 100);
  }
  syncUiScale();
  setInterval(checkForRelease, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      applyPendingRelease();
      checkForRelease();
    }
  });
  const controls = $('controls');
  const hud = $('hud');
  const overlay = $('overlay');
  const panel = $('panel');
  const body = $('panel-body');
  const note = $('panel-note');
  const indexSidecar = $('index-sidecar');
  const alert = $('alert');
  const banner = $('wave-message');
  let panelKind = '';
  let returnFocus = $('launch');
  let tutorialIndex = 0;
  let accountTab = 'signin';
  let accountNotice = '';
  let accountError = '';
  let accountBusy = false;
  let pendingRemoteSync = false;
  const armory = { inventoryTab: 'ships', result: '', part: '', ship: '', grid: Array(9).fill(null) };
  const armoryPanels = ['hangar', 'shop', 'inventory', 'outfit', 'craft', 'recipes', 'merchant', 'shipPicker', 'autoBoost'];
  const panelHistory = [];

  let hideTopMenu = false;
  let abandonedRewards = [];
  let alienEventTab = 'pass';
  let indexShip = '';
  let shipIndexSort = 'catalogue';
  const eventArmory = { inventoryTab: 'items', alienEventView: true, grid: Array(9).fill(null) };
  let rewardTab = 'milestone';
  let modeForRewards = '';
  let snowmanAnimatedFrom = null;
  let snowmanRewardScroll = 0;
  let hitFlashUntil = 0;
  let healFlashUntil = 0;
  const adminRepeats = new Map();
  let panelRender = 0;
  let hoveredDrop = null;
  const sideNotices = [];
  let shopSeen = false;
  let merchantHintSent = false;
  let flightSeconds = 0;
  let nextMerchantCheck = 0;
  let nextQuestCheck = 0;
  const loot = new Map();
  let adminReturn = null;
  let normalReturn = null;
  let announcementUntil = 0;
  let rewardUntil = 0;
  let waveUntil = 0;
  let creditBatch = 0;
  let creditUntil = 0;
  let pointerId = null;

  const tutorial = [
    ['Steer your ship', 'Move left and right with A/D, the arrow keys, or a held drag. Find and equip the rare Vector Engine to move up and down.'],
    ['Fire automatically', 'Your ship fires whenever a wave is active. Line up with enemies and dodge incoming fire.'],
    ['Fight the Mothership', 'Choose Easy, Medium, Hard or Endless. Every tenth wave adds a new boss and brings back the earlier bosses. Collect the Star Gems they drop.'],
    ['Skip reinforcements', 'Wave Skip brings in the next wave. Boss waves must be cleared. Check the Auto Skip control for its current trigger.'],
    ['Level up and resupply', 'Earn pilot XP from combat. At level 5, spend Credits on repairs and rapid fire between cleared waves.'],
    ['Use your inventory', 'Fly into drops to store them. Between runs, open Inventory for boosts or Ship Loadout for upgrades.'],
    ['Fly the Falcon', 'Open Shop to buy and equip the Falcon with Credits. Visit its Premium Shop tab to spend Star Gems on the hourly crate.']
  ];

  function setText(element, text) {
    const value = AG.combatLive(game.now()) ? AG.hullText(text, game.profile) : String(text);
    if (element.textContent !== value) element.textContent = value;
  }

  function sideNotice(title, value, graphic) {
    const node = element('div', '', 'side-notice');
    const label = element('div');
    const message = element('small');
    message.append(value);
    if (title) label.append(element('strong', title));
    label.append(message);
    if (graphic) node.append(graphic);
    node.append(label);
    $('side-notices').append(node);
    sideNotices.push({ node, until: performance.now() + 5500 });
    if (sideNotices.length > 4) sideNotices.shift().node.remove();
  }

  const pickupSoundAt = new Map();
  function celebrate() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fromBottom = AG.rewardsLive(game.now());
    const layer = element('div', '', fromBottom ? 'reward-confetti bottom-confetti' : 'reward-confetti');
    layer.setAttribute('aria-hidden', 'true');
    const colours = ['#a9fa92', '#fdd66f', '#7be5ff', '#b797ff', '#ff93a8'];
    for (let i = 0; i < (fromBottom ? 38 : 20); i++) {
      const bit = element('i');
      const angle = Math.PI * 2 * i / 20;
      const distance = 42 + Math.random() * 100;
      bit.style.setProperty('--dx', fromBottom ? (7 + Math.random() * 86) + 'vw' : Math.round(Math.cos(angle) * distance) + 'px');
      bit.style.setProperty('--dy', fromBottom ? -(26 + Math.random() * 56) + 'vh' : Math.round(Math.sin(angle) * distance) + 'px');
      bit.style.setProperty('--spin', (i * 23 + 90) + 'deg');
      bit.style.backgroundColor = colours[i % colours.length];
      layer.append(bit);
    }
    (document.querySelector('dialog[open]') ?? document.body).append(layer);
    setTimeout(() => layer.remove(), fromBottom ? 1500 : 950);
  }

  function revealAlienToken(amount) {
    const reveal = element('aside', '', 'alien-token-reveal');
    reveal.setAttribute('role', 'status');
    reveal.append(AG.itemGraphic('alienToken', false), element('strong', 'Alien Token' + (amount > 1 ? ' ×' + amount : '')));
    (document.querySelector('dialog[open]') ?? document.body).append(reveal);
    setTimeout(() => reveal.remove(), 3000);
  }

  function notify(type, value) {
    const now = performance.now();
    if (type.startsWith('pickup-')) {
      if (now - (pickupSoundAt.get(type) ?? -Infinity) < 75) return;
      pickupSoundAt.set(type, now);
    }
    if (game.profile.sound) audio.play(type);
    if (type === 'celebration') celebrate();
    if (type === 'token-reveal') revealAlienToken(value);
    if (type === 'hit') hitFlashUntil = now + 210;
    if (type === 'heal') healFlashUntil = now + 430;
    if (type === 'destroy') view.burst(value);
    if (type === 'blast') view.blast(value);
    if (type === 'enemy-damage') view.addDamageNumber({ ...value, red: AG.qolActive(game.now()) });
    if (type === 'discovery') {
      const category = AG.SHIPS[value] ? 'ship' : AG.UPGRADES[value] ? 'upgrade' :
        AG.CRATES[value] ? 'crate' : AG.BOOSTS[value] ? 'boost' : 'item';
      sideNotice('New ' + category, AG.itemName(value), AG.itemGraphic(value, false));
    }
    if (type === 'ship-equipped') {
      const label = element('span');
      const name = element('b', AG.itemName(value));
      name.style.color = AG.RARITIES[AG.SHIPS[value].rarity];
      label.append(name, ' equipped');
      sideNotice('', label);
    }
    if (type === 'milestone') sideNotice('Wave milestone', value);
    if (type === 'loot') {
      const { type: id, amount } = value;
      const strip = $('loot-strip');
      let entry = loot.get(id);
      if (!entry) {
        const item = AG.ITEMS[id];
        const tile = element('div', '', 'loot-tile');
        tile.style.setProperty('--rarity', AG.RARITIES[item.rarity ?? 'common']);
        const count = element('strong');
        tile.append(AG.itemGraphic(id), element('span', AG.itemName(id)), count);
        strip.append(tile);
        entry = { tile, count, amount: 0 };
        loot.set(id, entry);
      }
      entry.amount += amount;
      entry.until = now + 2800;
      setText(entry.count, '×' + (id === 'credit' || id === 'gem' ? AG.formatCurrency(entry.amount) : entry.amount));
    }
    if (type === 'wave') {
      setText(banner, value);
      waveUntil = now + 1600;
    }
    if (type === 'skip') {
      setText(banner, 'Wave ' + value.wave + ' skipped · ' + value.spawned + '/' + value.total + ' spawned · ' + value.resolved + ' cleared');
      waveUntil = now + 2600;
    }
    if (type === 'upgrade') {
      setText(alert, value);
      announcementUntil = now + 1700;
      rewardUntil = announcementUntil;
    }
    if (type === 'reward') {
      const credits = /^\+(\d+) credits$/.exec(value);
      if (credits) {
        creditBatch = (creditUntil > now ? creditBatch : 0) + Number(credits[1]);
        creditUntil = now + 950;
      }
      if (now >= announcementUntil && !credits) {
        setText(alert, value);
        rewardUntil = now + 1350;
      }
    }
  }

  function renderActiveBoosts(run) {
    const display = $('boosts');
    const ids = run ? Object.keys(run.boosts) : [];
    if (run && game.hasEnergyOverdriveBoost()) ids.push('energyOverdrive');
    display.hidden = !ids.length;
    const signature = ids.join('|');
    if (display.dataset.effects !== signature) {
      display.dataset.effects = signature;
      display.replaceChildren(...ids.map(id => {
      const icon = AG.itemGraphic(id);
      icon.tabIndex = 0;
      icon.removeAttribute('aria-hidden');
      icon.setAttribute('aria-label', AG.itemName(id));
        const row = element('div', '', 'active-boost-row');
        row.append(icon, element('small'));
        return row;
      }));
    }
    for (const [index, id] of ids.entries()) {
      const timers = run.boosts[id] ?? [];
      const seconds = id === 'energyOverdrive' ? (run.energy - run.energyCap / 4) / 5 :
        timers.reduce((sum, time) => sum + time, 0);
      setText(display.children[index].lastElementChild, Math.ceil(Math.max(0, seconds)) + 's');
    }
  }

  let questPanelSignature = '';
  const alienPassCrateIcons = AG.ALIEN_PASS_CRATES.outcomes.map(outcome => outcome.items[0]);
  function rotateQuestCrateIcon(drawer, icons = AG.QUEST_CRATES) {
    const index = Math.floor(performance.now() / 1000) % icons.length;
    const id = icons[index];
    for (const slot of drawer.querySelectorAll('[data-quest-crate]')) {
      if (slot.dataset.questCrate === id) continue;
      slot.dataset.questCrate = id;
      slot.replaceChildren(AG.itemGraphic(id, false));
    }
  }

  function questDescription(quest) {
    const count = quest.target;
    const plural = count === 1 ? '' : 's';
    if (quest.key === 'kills') return 'Defeat ' + count + (count === 1 ? ' enemy' : ' enemies');
    if (quest.key === 'pickups') return 'Collect ' + count + ' loot drop' + plural;
    if (quest.key === 'waves') return 'Clear ' + count + ' wave' + plural;
    if (quest.key === 'depth') return 'Clear wave ' + count;
    return 'Defeat ' + count + (count === 1 ? ' boss' : ' bosses');
  }

  function renderQuestPanel() {
    const anchor = $('quest-anchor');
    const drawer = $('quest-panel');
    anchor.hidden = !AG.questsActive(game.now()) || Boolean(panelKind) || game.state !== 'home';
    if (anchor.hidden || drawer.hidden) return;
    const daily = game.questDay();
    const completed = daily.completed;
    const unlocked = game.questLimit();
    const retirement = game.now() >= AG.SNOW_START;
    const available = game.canClaimQuestSupernova();
    const key = [AG.orbitLive(), daily.resetUsed, game.credits >= 2000, daily.day, unlocked, completed, daily.claimed.join(','), JSON.stringify(daily.progress), retirement, available, game.itemCount('energyCore'), game.profile.questSupernovaTime].join('|');
    const now = game.now();
    const resetText = 'Resets in ' + AG.timeRemaining(AG.nextDailyReset(now) - now);
    if (key === questPanelSignature) {
      const reset = drawer.querySelector('[data-quest-reset]');
      if (reset && reset.textContent !== resetText) reset.textContent = resetText;
      rotateQuestCrateIcon(drawer);
      return;
    }
    questPanelSignature = key;
    const scroll = drawer.scrollTop;
    const close = button('Close', () => drawer.close());
    const reset = element('p', resetText, 'panel-note');
    reset.dataset.questReset = '';
    drawer.replaceChildren(element('h2', 'Quests'), close,
      element('p', completed + '/30 completed · ' + unlocked + ' unlocked', 'panel-note'), reset);
    const claimAll = button('Claim All', () => { if (game.claimAllQuests()) renderQuestPanel(); }, { primary: true, disabled: completed <= daily.claimed.filter(id => id <= completed).length });
    const actions = element('div', '', 'quest-actions');
    const viewReward = button('View reward', () => {
      prize.focus({ preventScroll: true });
      drawer.scrollTo({ top: drawer.scrollHeight,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
    const arrow = element('span', '↓');
    arrow.setAttribute('aria-hidden', 'true');
    viewReward.append(' ', arrow);
    viewReward.setAttribute('aria-controls', 'quest-supernova-reward');
    actions.append(claimAll, viewReward);
    if (AG.orbitLive()) {
      actions.append(button(daily.resetUsed ? 'Reset used today' : 'Reset quests · 2,000 Credits', async () => {
        if (!await AG.confirmAction({
          title: 'Reset today’s quests?',
          message: 'This costs 2,000 Credits. You’ll lose any unclaimed rewards. Supernova eligibility stays the same.',
          action: 'Reset quests',
          danger: true
        })) return;
        game.resetDailyQuests();
        renderQuestPanel();
      }, { disabled: daily.resetUsed || game.credits < 2000 || (!completed && !daily.progress) }));
    }
    drawer.append(actions);
    for (const quest of AG.QUESTS) {
      const locked = quest.id > unlocked;
      const done = daily.claimed.includes(quest.id);
      const finished = quest.id <= completed;
      const progress = finished ? quest.target : quest.id === completed + 1 ? Math.min(quest.target, daily.progress) : 0;
      const row = element('article', '', 'quest-row');
      row.append(element('strong', quest.id + '. ' + questDescription(quest)),
        element('small', locked ? 'Locked' : done ? 'Claimed' : finished ? 'Ready to claim' : quest.id > completed + 1 ? 'Complete previous quest' : progress + '/' + quest.target));
      const reward = element('div', '', 'quest-reward');
      for (const [item, quantity] of Object.entries(quest.reward)) {
        const entry = element('span', '', 'quest-reward-entry');
        if (item === 'randomCrate') {
          const rotatingIcon = element('span');
          rotatingIcon.dataset.questCrate = '';
          rotatingIcon.setAttribute('aria-hidden', 'true');
          entry.append(rotatingIcon, element('span', quantity + ' × Random crate'));
        }
        else entry.append(AG.itemGraphic(item), element('span', quantity + ' × ' + AG.itemName(item)));
        reward.append(entry);
      }
      row.append(reward);
      if (!locked && !done && finished) row.append(button('Claim', () => {
        if (game.claimQuest(quest.id)) renderQuestPanel();
      }));
      drawer.append(row);
    }
    const prize = element('section', '', 'quest-prize');
    prize.id = 'quest-supernova-reward';
    prize.tabIndex = -1;
    prize.setAttribute('aria-label', 'Supernova reward');
    const cooldown = game.now() - game.profile.questSupernovaTime < 86400000;
    const copy = !retirement ? 'Available when Premium Shop stock ends on 1 December.' :
      cooldown ? 'You can claim another Supernova 24 hours after your last claim.' :
        'Complete all 30 quests today and trade 3 Energy Cores.';
    prize.append(AG.itemGraphic('supernova'), element('h3', 'Supernova'), element('p', copy),
      element('small', 'Energy Cores owned: ' + game.itemCount('energyCore')),
      button('Claim for 3 Energy Cores', () => {
        if (game.claimQuestSupernova()) renderQuestPanel();
      }, { primary: true, disabled: !available }));
    drawer.append(prize);
    rotateQuestCrateIcon(drawer);
    drawer.scrollTop = scroll;
  }

  const questDrawer = $('quest-panel');
  questDrawer.addEventListener('close', () => {
    questDrawer.hidden = true;
    $('quest-toggle').setAttribute('aria-expanded', 'false');
  });
  $('quest-toggle').addEventListener('click', () => {
    questDrawer.hidden = false;
    $('quest-toggle').setAttribute('aria-expanded', 'true');
    renderQuestPanel();
    questDrawer.showModal();
  });

  let blinkerPreviewStart;
  let cosmeticsReleased = AG.cosmeticsLive();
  let blinkerReleased = AG.blinkerLive();
  const releaseBanners = document.querySelectorAll('[data-release-banner]');
  const bannerSlides = new WeakMap();

  function renderReleaseBanner(banner, clock, launch, now) {
    if (launch === null) {
      banner.hidden = false;
      clock?.removeAttribute('datetime');
      setText(clock, 'Release on hold');
      return;
    }
    const elapsed = now - launch;
    if (elapsed < 120000) {
      banner.hidden = false;
      if (clock?.tagName === 'TIME') clock.dateTime = new Date(launch).toISOString();
      setText(clock, elapsed < 0 ? 'In ' + AG.timeRemaining(-elapsed) : 'Now!');
      return;
    }
    if (bannerSlides.get(banner) === launch) return;
    if (elapsed >= 120650 || banner.hidden || !banner.getClientRects().length ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) {
      banner.hidden = true;
      return;
    }
    bannerSlides.set(banner, launch);
    const offset = banner.getBoundingClientRect().bottom + 8;
    const slide = banner.animate(
      [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-' + offset + 'px)', opacity: 0 }],
      { duration: 650, easing: 'ease-in', fill: 'forwards' }
    );
    slide.onfinish = () => { banner.hidden = true; slide.cancel(); };
  }

  const previewItems = ["JollyGiftBag","AlienCell","AlienChest","AlienCrafter","AlienEgg","AlienEnergyCore","AlienMind","AlienMindSerum","AlienToken","BoostBundle","ChristmasStocking","EnemyCrate","EnergyCore","Slime","Snowball","Snowflake","SpaceshipCrate","UpgradeBundle","UpgradeCrate","UraniumOre","VIPPassVoucher"];
  const previewIcons = previewItems.map(name => 'icons/revamp-20261215/items/' + name + '.svg');
  const nextPreview = new Image();
  let previewStart;
  let previewIndex = -1;
  function cycleItemIcons(banner, now) {
    if (banner.hidden || document.hidden) return;
    previewStart ??= now;
    const index = Math.floor(Math.max(0, now - previewStart) / 1500) % previewIcons.length;
    if (index === previewIndex) return;
    previewIndex = index;
    banner.querySelector('img').src = previewIcons[index];
    nextPreview.src = previewIcons[(index + 1) % previewIcons.length];
  }

  function renderReleaseBanners(now) {
    if (testGame && !AG.cosmeticsPreview) return;
    const fixedLaunches = { fleet: AG.fleetLaunch, enemyRevamp: AG.enemyRevampLaunch, orbit: AG.orbitLaunch };
    for (const banner of releaseBanners) {
      const key = banner.dataset.releaseBanner;
      if (AG.cosmeticsPreview && key !== 'cosmetics') continue;
      const launch = fixedLaunches[key] ?? AG.releaseAt(key);
      renderReleaseBanner(banner, banner.querySelector('time, #ufo-update-clock'), launch,
        AG.cosmeticsPreview ? Math.min(now, launch - 1000) : now);
      if (key === 'itemIcons') cycleItemIcons(banner, now);
      if (key === 'blinker' && !banner.hidden) {
        blinkerPreviewStart ??= now;
        const phase = AG.blinkerPhase(Math.max(0, now - blinkerPreviewStart) / 1000, 1000);
        if (banner.dataset.phase !== phase) banner.dataset.phase = phase;
      }
    }
    if (now >= AG.fleetLaunch) {
      for (const icon of document.querySelectorAll('img[data-fleet-sprite]')) {
        icon.src = icon.dataset.fleetSprite;
        delete icon.dataset.fleetSprite;
      }
    }
  }

  $('claim-paper-crown').addEventListener('click', () => game.claimPaperCrown());

  function renderHUD(now) {
    $('crown-claim').hidden = !atMainMenu() || !AG.cosmeticsLive(game.now()) ||
      game.profile.bestPilotLevel < 5 || game.itemCount('paperCrown') > 0;
    if (!cosmeticsReleased && AG.cosmeticsLive()) {
      cosmeticsReleased = true;
      pendingRelease ??= AG.releaseSchedule;
      applyPendingRelease();
    }
    if (!blinkerReleased && AG.blinkerLive()) {
      blinkerReleased = true;
      pendingRelease ??= AG.releaseSchedule;
      applyPendingRelease();
    }
    if ((!AG.itemIconsActive && AG.applyItemIcons()) ||
        (!AG.trailIconsActive && AG.applyTrailIcons())) {
      pendingRelease ??= AG.releaseSchedule;
      applyPendingRelease();
    }
    const hatStatus = $('santa-hat-status');
    hatStatus.hidden = !isFlight(game.state) || !(game.run?.hatSnow > 0);
    if (!hatStatus.hidden) setText(hatStatus, 'Santa Hat · 1.5× ship stats · ' + Math.ceil(game.run.hatSnow) + 's');
    const slimeStatus = $('slime-item-status');
    slimeStatus.hidden = !isFlight(game.state) || !game.profile.boostSlots.includes('slime');
    if (!slimeStatus.hidden) setText(slimeStatus, game.run.slimeItemCooldown > 0
      ? 'Slime cooldown · ' + Math.ceil(game.run.slimeItemCooldown) + 's'
      : 'Slime ready · ' + game.itemCount('slime') + ' left');
    syncUiScale();
    const snowmanClock = $('snowman-end-clock');
    if (snowmanClock) setText(snowmanClock, 'Ends in ' + snowmanTimeLeft(game.now()));
    while (sideNotices.length && sideNotices[0].until <= now) sideNotices.shift().node.remove();
    syncAccountButton();
    setText($('credits'), AG.formatCurrency(game.credits));
    $('credits').title = game.credits.toLocaleString() + ' Credits';
    setText($('gems'), AG.formatCurrency(game.profile.gems));
    $('gems').title = game.profile.gems.toLocaleString() + ' Star Gems';
    if (!$('home').hidden) {
      renderReleaseBanners(Date.now());
      $('pilot-profile').hidden = !AG.economyLive(game.now());
      setText($('home-pilot-level'), game.profile.bestPilotLevel.toLocaleString());
      const release = $('update-time');
      const wallTime = game.now();
      setText($('craft-open').lastElementChild, AG.alienRevampActive(wallTime) ? 'Crafter' : 'Crafting');
      const alienLive = AG.eventActive(wallTime);
      const christmasLive = AG.snowSeason(wallTime);
      $('alien-event-callout').hidden = !alienLive;
      $('christmas-event-callout').hidden = !christmasLive;
      const seasonBanner = $('season-event-banner');
      seasonBanner.hidden = christmasLive || wallTime >= AG.EVENT_END + 12 * 3600000;
      const eventLocked = !alienLive || !AG.alienPassActive(wallTime);
      $('alien-event-open').disabled = eventLocked;
      const passCountdown = $('alien-event-opens');
      passCountdown.hidden = !eventLocked;
      if (eventLocked) {
        const opensAt = new Date(AG.ALIEN_PASS_START);
        passCountdown.dateTime = opensAt.toISOString();
        const left = Math.max(0, Math.ceil((AG.ALIEN_PASS_START - wallTime) / 1000));
        const units = [Math.floor(left / 3600) + 'h', Math.floor(left / 60) % 60 + 'm', left % 60 + 's'];
        setText(passCountdown, 'Opens in ' + units.slice(left >= 3600 ? 0 : 1).join(' '));
      }
      const updateNow = Date.now();
      const scheduled = [
        ['qualityOfLife', 'Quality of Life Update', 'ui/settings.png'],
        ['alienEventRevamp', 'Alien Event Revamp', 'events/alien.png'],
        ['combatBalance', 'Combat and Flight Update', 'events/combat.png'],
        ['rewardsRefresh', 'Rewards and Admin Update', 'events/rewards.png'],
        ['pilotEconomy', 'Pilot Profile and Shop Update', 'events/pilot.png'],
        ['hangarRefresh', 'Hangar and Icon Update', 'ui/spaceships.png'],
        ['alienSiege', 'Alien Siege Defense', 'events/alien.png']
      ].map(([key, name, icon]) => ({ key, name, icon, at: AG.releaseAt(key) }))
        .filter(update => update.at !== null && updateNow < update.at + 120000 + 650)
        .sort((a, b) => a.at - b.at)[0];
      const updateBanner = $('scheduled-update-banner');
      if (!scheduled) updateBanner.hidden = true;
      if (scheduled) {
        updateBanner.dataset.update = scheduled.key;
        setText($('scheduled-update-name'), scheduled.name);
        const icon = 'icons/game-icons/vector-icons/' + scheduled.icon;
        if ($('scheduled-update-icon').getAttribute('src') !== icon) $('scheduled-update-icon').src = icon;
        renderReleaseBanner(updateBanner, $('scheduled-update-clock'), scheduled.at, updateNow);
      }
      const seasonalLaunch = $('christmas-update-banner');
      if (scheduled) seasonalLaunch.hidden = true;
      else renderReleaseBanner(seasonalLaunch, release, AG.SNOW_START, updateNow);
      if (!seasonBanner.hidden) {
        setText($('event-time'), wallTime < AG.EVENT_END ? AG.timeRemaining(AG.EVENT_END - wallTime) + ' left' : 'Event ended');
      }
    }
    for (const [id, entry] of loot) {
      if (entry.until > now) continue;
      entry.tile.remove();
      loot.delete(id);
    }
    const run = game.run;
    const active = isFlight(game.state);
    hud.hidden = controls.hidden = $('wave-actions').hidden = $('boost-dock').hidden = !active;
    const topToggle = $('hud-toggle');
    topToggle.hidden = !active;
    topToggle.setAttribute('aria-pressed', String(hideTopMenu));
    topToggle.setAttribute('aria-label', hideTopMenu ? 'Show top menu' : 'Hide top menu');
    setText(topToggle, hideTopMenu ? '▴' : '▾');
    $('flight-layout').classList.toggle('top-menu-hidden', active && hideTopMenu);
    $('flight-layout').classList.toggle('compact-energy', active && hideTopMenu && AG.balanceActive());
    $('flight-layout').classList.toggle('boost-left', game.profile.boostSide === 'left');
    $('combat-rim').hidden = !active;
    $('flight-layout').classList.toggle('snow-active', active && run.snowfall > 0);
    const qol = AG.qolActive(game.now());
    $('ship-index').hidden = !qol || active;
    const settings = $('settings');
    setText(settings.lastElementChild, game.testing ? 'Admin · Testing' : 'Settings');
    alert.hidden = !active || Boolean(panelKind) || now >= Math.max(rewardUntil, creditUntil);
    banner.hidden = !active || Boolean(panelKind) || now >= waveUntil;
    const boss = active && run.enemies.find(enemy => (run.practice ? AG.BOSSES[enemy.type] : enemy.type === AG.mainBoss(run.wave, run.mode) && !enemy.escort) && enemy.y > 65 && !enemy.allied);
    $('boss').hidden = !boss;
    renderActiveBoosts(active ? run : null);
    canvas.classList.toggle('ufo-targeting', active && Boolean(run.ufo?.targetMode));
    const ability = $('ship-ability');
    const compactUfo = active && run.ufo && hideTopMenu && AG.orbitLive();
    if (compactUfo && ability.parentNode !== $('hud')) $('hud').append(ability);
    else if (!compactUfo && ability.parentNode === $('hud')) $('boosts').after(ability);
    $('ship-ability').hidden = !active || !(run.ship.frame === 'enemyBlinker' || run.ufo || run.ship.ability || run.ship.sleigh || run.ship.alien || ((game.testing || AG.contentActive()) && run.ship.barrage));
    if (!active) return;
    if (run.ufo) {
      const { ufo } = run;
      const factor = Number(game.ufoStatMultiplier().toFixed(1));
      const beam = ufo.waveBeam;
      const status = beam?.ultra ? (beam.shock ? 'Shockwave' : beam.left > 7 ? 'Primed' : beam.left > 4 ? 'Charging' :
        'Ultra laser ' + Math.max(0, 4 - beam.left).toFixed(1) + 's') : ufo.shield ? 'Shield active' : ufo.shieldRearm > 0 ? 'Shield rearm ' + Math.ceil(ufo.shieldRearm) + 's' :
        ufo.shieldStored === 0 && ufo.shieldSinceFill < game.ufoShieldRefillSeconds() ?
          'Shield recharge ' + Math.ceil(game.ufoShieldRefillSeconds() - ufo.shieldSinceFill) + 's' :
          ufo.waveBeam ? 'Wave beam ' + Math.ceil(ufo.waveBeam.left) + 's' :
          ufo.plasmaCooldown > 0 && !AG.orbitLive() ? 'Plasma rearm ' + Math.ceil(ufo.plasmaCooldown) + 's' :
          ufo.targetMode ? 'Select an enemy' : ufo.laserEnabled ? (ufo.beamVisible && ufo.beamCount > 1 ? ufo.beamCount + ' lasers' : 'Laser') : 'Projectiles';
      const cooldown = AG.orbitLive() && !game.skipShipCooldowns ?
        (ufo.waveBeam ? ufo.waveBeam.left + (ufo.waveBeam.shock ? 1 : 1.5) : ufo.plasmaCooldown) : 0;
      const timer = cooldown > 0 ? ' · Cannon ' + (Math.ceil(cooldown * 10) / 10).toFixed(1) + 's' : '';
      setText($('ship-ability'), (factor === 1.6 ? 'Ultra Mode' : 'UFO') + ' · ' + status + ' · ' + factor + '× stats' + timer);
      $('ship-ability').title = AG.showHints(game.profile) ? 'E: Laser · 1: Tractor Beam · 2: Plasma Cannon · ' +
        (AG.orbitLive() ? 'Release right-click: Shield · Right-click + 2 within 0.5s at 300%+' : 'Right-click: Shield · Hold E + 2 at 300% to clear wave') : '';
    }
    if (run.ship.ability && !run.ship.alien) {
      const state = !game.nativeUltimateEnabled() ? 'Disabled by fitted ultimate' : run.aegisShield > 0 ? Number(run.aegisShield.toFixed(1)) + ' shield' : run.aegisCooldown > 0 ? Math.ceil(run.aegisCooldown) + 's' : 'Ready';
      setText($('ship-ability'), run.ship.ability.name + ' · ' + state);
    }
    if ((game.testing || AG.contentActive()) && !run.ship.alien && run.ship.barrage) {
      const spec = run.ship.barrage;
      const state = !game.hasSingularityBarrage() ? 'Disabled by fitted ultimate' :
        run.barrage ? Math.max(0, spec.duration - run.barrage.elapsed).toFixed(1) + 's firing' :
        run.energy >= spec.energy ? 'Charged · waiting for enemies' : 'Charges at ' + spec.energy + '%';
      setText($('ship-ability'), spec.name + ' · ' + state);
    }
    if (run.ship.sleigh && !run.ship.alien) {
      const spec = run.ship.sleigh;
      const phase = run.sleighDraining ? 'Draining to 0%' : 'Charging to ' + (spec.thresholds[run.sleighChargeCount] ?? run.energyCap) +
        '%' + (run.sleighChargeSlow > 0 ? ' at half speed' : '');
      const activeSleighs = run.sleighs.length;
      const state = !game.nativeUltimateEnabled() ? 'Ultimate slot occupied' : phase +
        (activeSleighs ? ' · ' + activeSleighs + (activeSleighs === 1 ? ' sleigh active' : ' sleighs active') : '');
      setText($('ship-ability'), spec.name + ' · ' + state);
    }
    if (run.ship.alien) setText($('ship-ability'), run.tendrils.length + ' tendrils' + (run.ship.mindControl ? ' · Mind control ' + (run.mindCooldown > 0 ? Math.ceil(run.mindCooldown) + 's' : 'ready') : ''));
    if (run.ship.frame === 'enemyBlinker') {
      const status = run.blinkLeft > 0 ? 'Active ' + run.blinkLeft.toFixed(1) + 's' :
        run.blinkCooldown > 0 ? Math.ceil(run.blinkCooldown) + 's cooldown' :
        run.energy + 1e-8 < run.energyCap * .6 ? 'Needs ' + Number((run.energyCap * .6).toFixed(2)) + '% energy' : 'Right-click';
      setText(ability, (run.ship.alien ? ability.textContent + ' · ' : '') + 'Stealth · ' + status);
      ability.title = 'Right-click for 3s of stealth. Requires 60% of max energy. Cooldown 15s.';
    }
    if (now >= rewardUntil && now < creditUntil) setText(alert, '+' + AG.formatCurrency(creditBatch) + ' credits');
    if (boss) {
      setText($('boss-name'), AG.BOSSES[boss.type].name);
      setText($('boss-hp'), boss.hp.toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' / ' + boss.maxHp.toLocaleString() + ' HP' +
        (boss.coreShield > 0 ? ' · Shield ' + Math.ceil(boss.coreShield) + '/' + (boss.coreShieldMax ?? 350) : ''));
      const health = $('boss-health');
      health.max = boss.maxHp;
      health.value = boss.hp;
    }
    setText($('wave'), run.practice ? 'Practice' : game.waveLabel);
    const effects = game.upgradeEffects();
    $('energy').max = run.energyCap;
    $('energy').value = run.energy;
    setText($('energy-value'), Number(run.energy.toFixed(1)) + '% / ' + run.energyCap + '%');
    $('energy-hud').classList.toggle('energy-full', run.energy >= run.energyCap);
    $('target-control').hidden = !effects.missile;
    $('target-mode').disabled = Boolean(panelKind);
    if ($('target-mode').value !== run.targetMode) $('target-mode').value = run.targetMode;
    const relay = $('relay-toggle');
    relay.hidden = !effects.boostRelay || !!run.practice;
    relay.disabled = Boolean(panelKind) || !['playing', 'intermission'].includes(game.state);
    relay.setAttribute('aria-pressed', String(run.boostCycleOn));
    relay.title = 'Toggle with ' + game.profile.bindings.relay.toUpperCase();
    setText(relay, 'Auto · ' + (run.boostCycleOn ? 'On' : 'Off'));
    $('alien-actions').hidden = !run.serumAim && (!run.ship.alien || !run.ship.mindControl);
    setText($('mind-countdown'), run.serumAim ? 'Alien Mind Serum · Select an enemy' : !run.ship.mindControl ? '' :
      run.mindCooldown > 0 ? 'Mind control · ' + Math.ceil(run.mindCooldown) + 's' : 'Mind control · Ready');
    for (let i = 0; i < 3; i++) {
      const id = game.flightSlotItem(i);
      const slot = $('flight-boost-' + i);
      slot.hidden = Boolean(run.ufo && !id);
      const waveLocked = run.ufo && id === 'goldenTrident' && run.wave < 50;
      slot.classList.toggle('trident-wave-locked', Boolean(waveLocked));
      const ready = game.boostSlotOpen(i);
      slot.disabled = Boolean(panelKind) || !ready || !id || !game.canUseBoost(id);
      const cooldown = game.itemCooldownsSkipped() ? 0 : id === 'snowCrystal' ? run.snowCooldown : id === 'goldenTrident' ? (run.wave === 50 ? 0 : run.tridentCooldown) : id === 'alienSerum' ? run.serumCooldown : (run.shieldCooldowns[id] ?? 0);
      const caption = waveLocked ? 'Wave 50' : !ready ? 'Lv ' + [1, 5, 10][i] : cooldown > 0 ? Math.ceil(cooldown) + 's' : id ? '×' + game.itemCount(id) : 'Empty';
      if (slot.dataset.item !== (ready ? id : 'locked')) {
        slot.dataset.item = ready ? id : 'locked';
        const lock = element('img', '', 'boost-lock');
        lock.src = AG.BOOST_LOCK;
        lock.alt = 'Locked';
        slot.replaceChildren(...(!ready ? [lock] : id ? [AG.itemGraphic(id)] : []), element('small'));
      }
      setText(slot.lastElementChild, caption);
      const name = waveLocked ? 'Golden Trident unlocks at Wave 50' : ready ? (AG.ITEMS[id]?.name ?? 'Empty item slot') : 'Unlocks at pilot level ' + [1, 5, 10][i];
      slot.title = name;
      slot.setAttribute('aria-label', name);
    }
    const maxHull = game.maxHull();
    const health = run.player.hp / maxHull;
    if (AG.combatLive(game.now())) {
      setText($('hull-label'), 'HULL');
      $('hull').setAttribute('aria-label', AG.hullText('Hull', game.profile));
      $('boss-health').setAttribute('aria-label', AG.hullText('Boss hull', game.profile));
    }
    const rim = $('combat-rim');
    rim.style.setProperty('--hurt', Math.max(health <= .3 ? Math.max(.32, 1 - health * 2) : 0,
      .85 * Math.max(0, (hitFlashUntil - now) / 210)));
    rim.style.setProperty('--heal', .9 * Math.max(0, (healFlashUntil - now) / 430));
    rim.style.setProperty('--shield', run.aegisShield > 0 ? Math.max(.17, run.aegisShield / AG.aegisCapacity(run.ship)) :
      run.boosts.shield || run.boosts.fortress ? .65 : 0);
    rim.classList.toggle('nova-rim', run.aegisShield > 0);
    rim.classList.toggle('fortress-rim', Boolean(run.boosts.fortress));
    rim.classList.toggle('critical-health', health < .1);
    setText($('hull-value'), Number(run.player.hp.toFixed(1)) + '/' + Number(maxHull.toFixed(1)));
    const boostShieldHp = ['shield', 'fortress'].reduce((total, id) =>
      total + (run.boosts[id] ? (run.shieldHp[id] ?? AG.BOOSTS[id].shieldHp) : 0), 0);
    const aegisHp = (game.nativeUltimateEnabled() ? run.aegisShield : 0) + (run.ufo?.shield ?? 0);
    setText($('shield-hp'), 'Shield ' + Number((boostShieldHp + aegisHp).toFixed(1)));
    setText($('level'), 'LV ' + run.level);
    setText($('score'), run.score.toLocaleString());
    $('hull').max = maxHull;
    $('hull').value = run.player.hp;
    $('xp').value = run.level >= 50 ? 100 : 100 * run.xp / AG.xpForLevel(run.level, game.now());
    const percent = run.total ? Math.round(100 * run.resolved / run.total) : 100;
    $('completion').value = percent;
    setText($('completion-value'), run.spawned + '/' + run.total + ' spawned · ' + (AG.combatLive(game.now())
      ? run.killed + ' killed' : run.resolved + ' cleared'));
    $('skip').title = AG.combatLive(game.now()) ? 'Kill at least 60% of this wave to skip. Remaining enemies still spawn.' : '';
    $('skip').disabled = !game.canSkip() || Boolean(panelKind);
    syncAutoSkip();
    const levelLocked = run.level < AG.SUPPLY_LEVEL;
    const icon = levelLocked ? AG.ICONS.locked : AG.ICONS.supplies;
    if ($('supply-icon').getAttribute('src') !== icon) $('supply-icon').src = icon;
    setText($('supply-label'), levelLocked ? 'Supplies · Lv 5' : 'Supplies');
    $('supplies').disabled = !!run.practice || levelLocked || game.state !== 'intermission' || Boolean(panelKind);
    $('supplies').title = levelLocked ? 'Unlocks at pilot level 5' : 'Available between cleared waves';
    $('pause').disabled = Boolean(panelKind);
  }

  function button(label, action, options = {}) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = AG.combatLive(game.now()) ? AG.hullText(label, game.profile) : label;
    element.addEventListener('click', action);
    if (options.primary) element.className = 'primary';
    element.disabled = Boolean(options.disabled);
    return element;
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = AG.combatLive(game.now()) ? AG.hullText(text, game.profile) : text;
    if (className) node.className = className;
    return node;
  }

  function card(name, description, action) {
    const row = element('div', '', 'card');
    const copy = element('div');
    copy.append(element('strong', name), element('small', description));
    row.append(copy, action);
    return row;
  }

  function refreshRecord() {
    const wave = game.profile.modeRecords[game.profile.mode] ?? (game.profile.mode === 'hard' ? game.profile.bestWave : 0);
    $('record').hidden = !wave;
    $('continue').hidden = !game.canContinue();
    if (!$('continue').hidden) {
      const saved = game.profile.checkpoint;
      setText($('continue'), 'Continue saved run');
      const step = saved.wave === AG.MODES[saved.mode] ? 'Final wave cleared' : 'Next wave ' + (saved.wave + 1).toLocaleString();
      const modeName = flightModes.find(mode => mode.id === saved.mode)?.name ?? saved.mode;
      $('continue').title = modeName + ' · ' + step;
    }
    setText($('record'), 'BEST WAVE ' + wave.toLocaleString() + '  ·  HIGH SCORE ' + game.profile.bestScore.toLocaleString());
  }

  function showHome() {
    indexSidecar.hidden = true;
    panelHistory.length = 0;
    game.state = 'home';
    game.run = null;
    game.releaseInput();
    panelKind = '';
    panel.hidden = true;
    overlay.hidden = false;
    $('home').hidden = false;
    if (pendingRemoteSync && !game.testing) {
      pendingRemoteSync = false;
      applyProfileSwitch();
    } else {
      refreshRecord();
    }
    $('launch').focus();
    if (pendingRelease) applyPendingRelease();
    else checkForRelease();
  }

  function start() {
    if (reloading || accountBusy || game.state === 'switching') return;
    if ((game.profile.mode === 'alienSiege' && !AG.siegeModeAvailable(game.now())) ||
        (game.profile.mode === 'christmas' && !AG.christmasModeLive())) {
      open('launchMode');
      return;
    }
    panelHistory.length = 0;
    if (Object.keys(game.profile.pendingMilestones).length || (AG.balanceActive() && game.canContinue())) {
      abandonedRewards = game.abandonSavedRun();
      open('queuedRewards');
      return;
    }
    game.newRun();
    resumeFlight();
  }

  function resumeFlight() {
    indexSidecar.hidden = true;
    panelHistory.length = 0;
    adminReturn = null;
    if (game.profile.sound) audio.unlock();
    panelKind = '';
    panel.hidden = overlay.hidden = true;
    syncUiScale();
    view.effects.length = 0;
    view.damageNumbers.length = 0;
    rewardUntil = creditUntil = announcementUntil = healFlashUntil = 0;
    canvas.tabIndex = -1;
    canvas.focus({ preventScroll: true });
  }

  function resetPanelDraft() {
    armory.result = '';
    armory.part = '';
  }

  function open(kind, rememberFocus = true, values = null) {
    if (kind === 'merchant' || kind === 'shop') shopSeen = true;
    if (panelKind !== kind) resetPanelDraft();
    if (values) Object.assign(armory, values);
    if (rememberFocus) returnFocus = document.activeElement;
    game.releaseInput();
    pointerId = null;
    panelKind = kind;
    drawPanel();
    (kind === 'result' ? body.querySelector('button') : $('close')).focus({ preventScroll: true });
  }

  function navigate(kind, values = {}) {
    if (kind !== panelKind) panelHistory.push({
      kind: panelKind, inventoryTab: armory.inventoryTab,
      part: armory.part, ship: armory.ship, copy: armory.copy, relayItem: armory.relayItem, focus: document.activeElement?.textContent
    });
    open(kind, false, values);
  }

  function dismiss() {
    AG.closeInventoryContext();
    const kind = panelKind;
    if (kind === 'alienEvent' && alienEventTab !== 'pass') {
      alienEventTab = alienEventTab === 'recipes' ? 'craft' : 'pass';
      drawPanel();
      return;
    }
    if (kind === 'craft') {
      armory.grid.fill(null);
      armory.missing = [];
      armory.heldStack = null;
      armory.craftQuantity = 1;
      armory.ingredientScroll = 0;
    }
    if ((armoryPanels.includes(kind) || kind === 'account' || kind === 'owner' || kind === 'ownerReset' || kind === 'settings' || kind === 'changelog' || kind === 'keybinds' || kind === 'uiSettings' || kind === 'launchMode' || kind === 'modeRewards' || kind === 'tutorial' || kind === 'rewards' || kind === 'shipIndex') && panelHistory.length) {
      const parent = panelHistory.pop();
      resetPanelDraft();
      Object.assign(armory, { inventoryTab: parent.inventoryTab, part: parent.part, ship: parent.ship, copy: parent.copy, relayItem: parent.relayItem });
      if (!parent.kind) closePanel();
      else {
        panelKind = parent.kind;
        drawPanel();
        const focus = kind === 'modeRewards' ? body.querySelector('[data-mode-rewards="' + modeForRewards + '"]') :
          [...body.querySelectorAll('button')].find(control => !control.disabled && control.textContent === parent.focus);
        (focus ?? $('close')).focus({ preventScroll: kind === 'modeRewards' });
      }
      return;
    }
    resetPanelDraft();
    if (kind === 'account') {
      accountError = accountNotice = '';
      if (!testGame && cloudAuth.getState().mode === 'guest') {
        try { localStorage.setItem('alien-shooter.auth-choice', 'guest'); } catch {}
      }
      if (!game.profile.tutorialSeen) {
        open('tutorial', false);
        return;
      }
    }
    if (kind === 'tutorial') {
      game.profile.tutorialSeen = true;
      game.save();
    }
    if (kind === 'pause') game.state = game.resumeState;
    if (kind === 'result' || kind === 'queuedRewards') {
      showHome();
      return;
    }
    if (kind === 'admin') {
      const previous = adminReturn;
      adminReturn = null;
      restorePanel(previous);
      return;
    }
    if (armoryPanels.includes(kind) && ['gameover', 'victory'].includes(game.state)) {
      open('result', false);
      return;
    }
    closePanel();
  }

  function stopCraftPointers(activeState) {
    for (const state of [armory, eventArmory]) {
      state.stopCraftPointer?.();
      state.stopCraftPointer = undefined;
      if (state !== activeState) state.craftPointer = undefined;
    }
  }

  function closePanel() {
    stopCraftPointers();
    indexSidecar.hidden = true;
    AG.closeInventoryContext();
    AG.hideItemTooltip();
    panelKind = '';
    panel.hidden = true;
    overlay.hidden = game.state !== 'home';
    $('home').hidden = game.state !== 'home';
    syncUiScale();
    if (game.state === 'home') refreshRecord();
    const target = returnFocus?.isConnected && !returnFocus.disabled && returnFocus !== document.body ? returnFocus : canvas;
    target.focus({ preventScroll: true });
  }

  function restorePanel(previous) {
    if (previous) returnFocus = previous.focus;
    if (previous?.kind && previous.state === game.state) {
      open(previous.kind, false);
    } else if (['gameover', 'victory'].includes(game.state)) {
      open('result', false);
    } else {
      closePanel();
    }
  }

  function openAdmin({ fromOwnerPanel = false } = {}) {
    if (panelKind === 'admin') {
      dismiss();
      return;
    }
    adminReturn = { kind: panelKind, state: game.state, focus: panelKind ? returnFocus : document.activeElement };
    if (!game.testing && !fromOwnerPanel && (adminUnlocked || canUseOwnerPanel())) {
      enterTesting({ rememberCode: adminUnlocked });
    }
    else open('admin', false);
    body.querySelector('input')?.focus({ preventScroll: true });
  }

  function enterTesting({ rememberCode = true } = {}) {
    normalReturn = adminReturn;
    if (normalReturn) normalReturn.history = panelHistory.splice(0);
    adminReturn = null;
    game.enterTesting();
    if (rememberCode) {
      adminUnlocked = true;
      try { sessionStorage.setItem('alien-shooter.admin', 'yes'); } catch {}
    }
    syncAudio();
    open('admin', false);
  }

  function testGameUrl() {
    const url = new URL(location.href);
    url.searchParams.set('test', '1');
    url.searchParams.set('testLaunch', Date.now());
    return url.href;
  }

  function showTestArtworkUpdate() {
    if ($('test-artwork-update')) return;
    const actions = document.querySelector('.console-actions');
    const update = document.createElement('button');
    update.id = 'test-artwork-update';
    update.className = 'quiet';
    update.type = 'button';
    update.textContent = 'Test update available';
    update.addEventListener('click', async () => {
      if (!await AG.confirmAction({
        title: 'Reload Test game?',
        message: 'Loading the latest update will reset your test progress. Reopen Test game from Admin testing if you need owner access.',
        action: 'Reload Test game',
        danger: true
      })) return;
      location.replace(testGameUrl());
    });
    actions.append(update);
  }

  function openTestGame() {
    const url = testGameUrl();
    if (adminUnlocked) {
      window.open(url, '_blank');
      return;
    }
    if (!cloudAuth.getState().owner) return;
    const tab = window.open('', '_blank');
    if (!tab) return;
    try {
      // Authorize only the new tab. The Owner Panel still asks for its code.
      tab.sessionStorage.setItem('alien-shooter.admin', 'yes');
      tab.location.replace(url);
    } catch {
      tab.close();
    }
  }

  function exitTesting() {
    if (testGame) {
      window.close();
      return;
    }
    game.leaveTesting();
    $('loot-strip').replaceChildren();
    for (const { node } of sideNotices.splice(0)) node.remove();
    loot.clear();
    syncAudio();
    adminReturn = null;
    view.effects.length = 0;
    view.damageNumbers.length = 0;
    rewardUntil = creditUntil = announcementUntil = waveUntil = 0;
    panelHistory.splice(0, panelHistory.length, ...(normalReturn?.history ?? []));
    restorePanel(normalReturn);
    normalReturn = null;
  }

  const flightModes = [
    { id: 'alienSiege', name: 'Alien Siege Defense', difficulty: 'Very Hard', waves: '30 waves · Alienated fleet', recommendation: 'Legendary or higher' },
    { id: 'christmas', name: 'Christmas Mode', difficulty: 'Festive challenge', waves: '60 waves · Krampus boss', recommendation: 'Legendary or higher' },
    { id: 'easy', name: 'Easy', waves: '20 waves', recommendation: 'Common or higher' },
    { id: 'medium', name: 'Medium', waves: '30 waves', recommendation: 'Rare or higher' },
    { id: 'hard', name: 'Hard', waves: '50 waves', recommendation: 'Epic or higher' },
    { id: 'endless', get name() { return AG.christmasModeLive() ? 'Endless ∞' : 'Endless'; }, waves: 'Unlimited waves', recommendation: 'Legendary or higher' }
  ];

  function rewardChance(chance) {
    if (chance === 1) return '100%';
    if (chance < .001) return '??';
    return Math.min(99.99, Number((chance * 100).toFixed(2))) + '%';
  }

  function rewardGrid(heading, totals, festive = false, doubled = false) {
    const section = element('section', '', 'mode-reward-section');
    const title = element('h3', heading);
    if (festive) {
      section.classList.add('festive-loot');
      const tree = element('img');
      tree.src = 'icons/game-icons/vector-icons/events/christmas-tree.png';
      tree.alt = '';
      title.prepend(tree);
      if (doubled) title.append(element('small', '2x rewards'));
    }
    const grid = element('ul', '', 'mode-loot');
    const byChance = Object.entries(totals).sort(([, first], [, second]) => second.chance - first.chance);
    for (const [id, { min, max, chance }] of byChance) {
      const tile = element('li');
      const art = element('div', '', 'loot-art');
      const amount = min === max ? String(max) : min + '-' + max;
      const odds = rewardChance(chance);
      tile.setAttribute('aria-label', AG.itemName(id) + ', ' + amount + ', ' + odds);
      art.append(AG.itemGraphic(id), element('strong', amount));
      tile.append(art, element('span', odds));
      grid.append(tile);
    }
    section.append(title, grid);
    return section;
  }

  function renderClassicRewards(mode) {
    const wave = mode.id === 'endless' ? 100 : AG.MODES[mode.id];
    const totals = game.modeRewardPreview(mode.id, wave);
    const lower = game.modeRewardPreview(mode.id, wave, .6);
    const section = element('section', '', 'mode-reward-section');
    const rows = element('ul', '', 'mode-reward-rows');
    for (const [id, count] of Object.entries(totals)) {
      const row = element('li');
      const min = lower[id] ?? 0;
      row.append(AG.itemGraphic(id), element('span', AG.itemName(id)),
        element('strong', min === count ? String(count) : min + '-' + count));
      rows.append(row);
    }
    section.append(element('h3', 'Run and milestones through wave ' + wave), rows);
    body.append(section, element('p', 'Examples for 60%–100% of enemies stopped and full playtime bonuses. Earlier exits and shorter runs pay less. Random drops are extra.', 'panel-note'));
    if (mode.id === 'alienSiege') body.append(element('p', 'Alien Chests drop at triple odds. Every clear has a 50% chance to award 1 Alien Energy Core.', 'panel-note'));
    body.append(button('Back to modes', dismiss));
  }

  function renderModeRewards(title, mode) {
    setText(title, mode.name + ' rewards');
    const christmas = mode.id === 'christmas';
    if (!AG.christmasModeLive()) {
      if (!christmas) return renderClassicRewards(mode);
      body.replaceChildren(button('Back to modes', dismiss));
      return;
    }
    const wave = mode.id === 'endless' ? 100 : AG.MODES[mode.id];
    const siege = mode.id === 'alienSiege';
    let totals;
    if (!siege) {
      totals = game.milestoneTotals(mode.id, wave, false);
    } else {
      const upper = game.modeRewardPreview(mode.id, wave);
      const lower = game.modeRewardPreview(mode.id, wave, .6);
      totals = Object.fromEntries(Object.entries(upper).map(([id, max]) =>
        [id, { min: lower[id] ?? 0, max, chance: 1 }]));
      totals.alienCore = { min: 1, max: 1, chance: .5 };
    }
    body.append(rewardGrid('Total through Wave ' + wave, totals));
    const seasonal = game.milestoneTotals(mode.id, wave, true);
    if (Object.keys(seasonal).length) body.append(rewardGrid('Christmas rewards', seasonal, true, christmas));
    let note;
    if (christmas) {
      note = 'Odds show the chance of at least one drop by Wave 60. Clear all enemies in a 10-wave block to earn every maximum for that block.';
    } else if (!siege) {
      note = 'Totals include full playtime bonuses. Odds show the chance of at least one drop.' +
        (mode.id === 'endless' ? ' Hard rewards repeat every 50 waves. Lightning Beacon rolls every 100.' : '');
    } else {
      note = 'Amounts assume full playtime bonuses and 60–100% of enemies stopped. Bonus rolls assume no escapes. Seasonal odds show the chance of at least one drop through Wave ' + wave + '.';
    }
    body.append(element('p', note, 'panel-note'), button('Back to modes', dismiss));
  }

  function appendRewards(milestones, drops) {
    const tabs = element('div', '', 'inventory-tabs');
    for (const [id, label] of [['milestone', 'Milestone loot'], ['battlefield', 'Battlefield loot']]) {
      const tab = button(label, () => { rewardTab = id; drawPanel(true); });
      tab.setAttribute('aria-pressed', String(rewardTab === id));
      tabs.append(tab);
    }
    body.append(tabs);
    const rewards = rewardTab === 'milestone' ? milestones : Object.entries(drops ?? {}).filter(([id]) => {
      const boost = AG.BOOSTS[id];
      return !AG.qolActive(game.now()) || !boost || (boost.storePickup || boost.snowfall || boost.coreWeapon);
    });
    if (!rewards?.length) { body.append(element('p', 'No rewards in this tab.', 'panel-note')); return; }
    const list = element('div', '', 'inventory-tiles');
    const ranks = Object.keys(AG.RARITIES);
    const rank = id => ranks.indexOf(AG.ITEMS[id]?.rarity ?? 'common');
    const group = id => id === 'credit' ? 0 : id === 'gem' ? 1 : AG.CRATES[id] ? 2 : AG.UPGRADES[id] ? 3 : 4;
    const ordered = [...rewards].sort(([a], [b]) => (AG.rewardsLive(game.now()) ? group(a) - group(b) : 0) ||
      rank(b) - rank(a));
    for (const [id, amount] of ordered) {
      if (!AG.ITEMS[id]) continue;
      const tile = element('div', '', 'inventory-tile');
      tile.tabIndex = 0;
      tile.style.setProperty('--rarity', AG.RARITIES[AG.ITEMS[id].rarity ?? 'common']);
      tile.setAttribute('aria-label', AG.itemName(id) + ', ' + amount.toLocaleString());
      tile.append(AG.itemGraphic(id), element('b', '×' + amount.toLocaleString(), 'inventory-count'));
      list.append(tile);
    }
    body.append(list);
  }

  function renderAlienEvent(title) {
    setText(title, 'Alien Event');
    const revamp = AG.alienRevampActive(game.now());
    function choose(tab) {
      alienEventTab = tab;
      eventArmory.result = '';
      drawPanel(true);
    }
    const tabs = element('div', '', 'inventory-tabs');
    tabs.setAttribute('aria-label', 'Alien Event sections');
    for (const [id, label] of [['pass', 'Battle Pass'], ['inventory', 'Inventory'], ['craft', revamp ? 'Alien Crafter' : 'Crafting']]) {
      const tab = button(label, () => choose(id));
      tab.setAttribute('aria-pressed', String(alienEventTab === id || (id === 'craft' && alienEventTab === 'recipes')));
      tabs.append(tab);
    }
    body.append(tabs);
    if (alienEventTab !== 'pass') {
      AG.renderArmory({ kind: alienEventTab, state: eventArmory, alienInventory: true, game, body, button, element,
        open: kind => revamp && kind === 'recipes' ? choose(kind) : navigate(kind),
        dismiss: () => choose(alienEventTab === 'recipes' ? 'craft' : 'pass'), refresh: () => drawPanel(true) });
      return;
    }
    const pass = game.alienPassProgress();
    const total = AG.ALIEN_QUESTS.length;
    const summary = element('header', '', 'alien-pass-summary');
    const completion = element('progress');
    completion.max = total;
    completion.value = pass.completed;
    completion.setAttribute('aria-label', 'Battle Pass completion');
    summary.append(element('h3', 'Alien Battle Pass'), element('strong', pass.completed + ' / ' + total + ' complete'), completion);
    const current = AG.ALIEN_QUESTS[pass.completed];
    if (current) {
      const objectives = element('ul', '', 'alien-pass-objectives');
      for (const objective of game.alienQuestObjectives(current)) {
        const progress = game.alienObjectiveProgress(pass, current, objective);
        objectives.append(element('li', objective.label + ' · ' + progress.toLocaleString() + ' / ' + objective.target.toLocaleString()));
      }
      summary.append(objectives);
    }
    if (revamp && pass.replays) summary.append(element('p', 'Replay ' + pass.replays));
    body.append(summary);

    const list = element('ol', '', 'alien-pass-list');
    list.tabIndex = 0;
    list.setAttribute('aria-label', 'Battle Pass reward track');
    for (const quest of AG.ALIEN_QUESTS) {
      const row = element('li', '', 'alien-pass-row');
      const done = quest.id <= pass.completed;
      const active = quest.id === pass.completed + 1;
      const claimed = pass.claimed.includes(quest.id);
      if (active) row.setAttribute('aria-current', 'step');
      if (done) row.classList.add('pass-complete');
      if ([5, 10, 15].includes(quest.id)) row.classList.add('pass-milestone');
      const header = element('div', '', 'alien-pass-tier');
      header.append(element('b', String(quest.id).padStart(2, '0')),
        element('small', claimed ? 'Claimed' : done ? 'Ready to claim' : active ? 'In progress' : 'Locked'));
      const prizes = element('div', '', 'alien-pass-prizes');
      const rewards = game.alienQuestRewards(quest.id);
      for (const [id, amount] of Object.entries(rewards)) {
        const prize = element('div', '', 'alien-pass-reward');
        const icon = element('span', '', 'alien-pass-icon');
        const randomCrate = AG.isAlienPassCrate(id);
        if (randomCrate) {
          icon.dataset.questCrate = '';
          icon.title = '30% each: Spaceship, Upgrade or Enemy Crate · 10% Alien Egg';
        } else icon.append(AG.itemGraphic(id));
        const label = randomCrate ? (quest.id === 5 || revamp ? 'Same random crate' : 'Random crates') : AG.itemName(id);
        prize.append(icon, element('span', amount.toLocaleString() + ' × ' + label));
        prizes.append(prize);
      }
      row.append(header, prizes);
      if (rewards.energyCore && !AG.canAwardItem(game.profile, 'energyCore')) {
        row.append(element('small', 'Bonus Energy Cores unlock when you collect the Nexus Overlord’s Energy Core.'));
      }
      const objectives = element('ul', '', 'alien-pass-objectives');
      for (const objective of game.alienQuestObjectives(quest)) objectives.append(element('li', objective.label));
      row.append(objectives);
      if (done && !claimed) row.append(button('Claim reward', () => {
        if (game.claimAlienQuest(quest.id)) drawPanel(true);
      }, { primary: true }));
      list.append(row);
    }
    const arrows = element('div', '', 'home-actions alien-pass-nav');
    function advance(direction) {
      list.scrollBy({ left: direction * Math.max(190, list.clientWidth * .72),
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    arrows.append(button('← Previous tiers', () => advance(-1)), button('Next tiers →', () => advance(1)), button('Back', dismiss));
    if (AG.rewardsLive(game.now())) arrows.append(button('Claim all', () => {
      if (game.claimAllAlienQuests()) drawPanel(true);
    }, { disabled: !AG.ALIEN_QUESTS.some(quest => quest.id <= pass.completed && !pass.claimed.includes(quest.id)) }));
    if (revamp && pass.completed === total) {
      arrows.append(button('Replay · ' + AG.ALIEN_PASS_REPLAY_PRICE.toLocaleString() + ' Credits', () => {
        if (game.replayAlienPass()) {
          eventArmory.passScroll = 0;
          drawPanel(true);
        } else if (AG.rewardsLive(game.now())) {
          sideNotice('Battle Pass', 'Some rewards could not fit in your inventory.');
          drawPanel(true);
        }
      }, { disabled: !game.canReplayAlienPass() }));
      const replayPrice = AG.ALIEN_PASS_REPLAY_PRICE.toLocaleString();
      if (!game.canReplayAlienPass()) summary.append(element('p', AG.rewardsLive(game.now()) ?
        'You need ' + replayPrice + ' Credits to replay.' : 'Claim every tier and have ' + replayPrice + ' Credits to replay.'));
    }
    body.append(list, arrows);
    rotateQuestCrateIcon(list, alienPassCrateIcons);
    const remembered = eventArmory.passScroll;
    if (remembered === undefined && current) {
      const activeTier = list.querySelector('[aria-current="step"]');
      if (activeTier) list.scrollLeft = activeTier.getBoundingClientRect().left - list.getBoundingClientRect().left;
    } else list.scrollLeft = remembered ?? 0;
    list.addEventListener('scroll', () => { eventArmory.passScroll = list.scrollLeft; }, { passive: true });
  }

  function snowmanTimeLeft(now) {
    const ms = Math.max(0, AG.SNOW_END - now);
    const days = Math.floor(ms / 86400000);
    return days ? days + 'd ' + Math.floor(ms / 3600000) % 24 + 'h' : AG.timeRemaining(ms);
  }

  function renderChristmasEvent(title) {
    setText(title, 'Build the Snowman');
    const built = game.profile.snowmanSnowballs;
    const total = AG.SNOWMAN_TOTAL;
    const percent = AG.snowmanPercent(built);
    const snowballs = game.itemCount('snowball');
    const spendable = Math.min(snowballs, total - built);
    const milestones = Object.entries(AG.SNOWMAN_MILESTONES);
    const claimable = game.unclaimedSnowmanMilestones();
    const summary = element('div', '', 'snowman-summary');
    const percentText = percent.toLocaleString(undefined, { maximumFractionDigits: 1 });
    const countdown = element('time', 'Ends in ' + snowmanTimeLeft(game.now()), 'snowman-end-clock');
    countdown.id = 'snowman-end-clock';
    countdown.dateTime = new Date(AG.SNOW_END).toISOString();
    summary.append(element('strong', percentText + '% built'), element('span', built + ' / ' + total + ' Snowballs used'), countdown);

    const scene = element('div', '', 'snowman-scene');
    const view = element('div', '', 'snowman-view');
    const previous = snowmanAnimatedFrom ?? built;
    snowmanAnimatedFrom = null;
    {
      const ns = 'http://www.w3.org/2000/svg';
      const snowman = document.createElementNS(ns, 'svg');
      snowman.setAttribute('class', 'snowman-art');
      snowman.setAttribute('viewBox', '0 0 320 720');
      snowman.setAttribute('preserveAspectRatio', 'xMidYMax meet');
      snowman.setAttribute('role', 'img');
      snowman.setAttribute('aria-label', !built ? 'Finished snowman preview' : built === total ? 'Completed snowman' : 'Snowman growing');
      if (!built) snowman.style.opacity = '.28';
      let delay = 0;
      for (const [index, part, anchor] of [[0, 'base', '99.45%'], [1, 'middle', '68.75%'], [2, 'head', '41%']]) {
        const size = !built ? 1 : AG.clamp((built - index * 50) / 50, 0, 1);
        if (!size) continue;
        const before = !built ? 1 : AG.clamp((previous - index * 50) / 50, 0, 1);
        const piece = document.createElementNS(ns, 'use');
        piece.setAttribute('href', 'icons/game-icons/items/giant_snowman.svg?v=pieces#snowman-' + part);
        piece.setAttribute('class', 'snowman-piece' + (before < size ? ' snowman-piece-growing' : ''));
        piece.style.setProperty('--snow-anchor', anchor);
        piece.style.setProperty('--snow-size', size);
        if (before < size) {
          piece.style.setProperty('--snow-before', before);
          piece.style.animationDelay = delay + 'ms';
          delay += 500;
        }
        snowman.append(piece);
      }
      view.append(snowman);
    }
    const reward = element('section', '', 'snowman-reward-preview');
    const levels = element('div', '', 'snowman-milestones');
    levels.tabIndex = 0;
    levels.setAttribute('aria-label', 'Snowman milestones');
    for (const [level, rewards] of milestones) {
      const goal = Number(level);
      const claimed = game.profile.snowmanClaims.includes(goal);
      const ready = claimable.includes(goal);
      const tier = element('article', '', 'snowman-milestone');
      const heading = element('div', '', 'snowman-milestone-heading');
      const label = ready ? (claimed ? 'Claim Hot Chocolate' : 'Claim') : claimed ? 'Claimed' : 'Locked';
      const claim = button(label, () => {
        if (game.claimSnowmanMilestone(goal)) drawPanel(true);
      }, { primary: ready, disabled: !ready });
      claim.setAttribute('aria-label', goal + '% milestone · ' + claim.textContent);
      heading.append(element('h3', goal + '%'), claim);
      const items = element('ul', '', 'snowman-reward-list');
      for (const [id, count] of Object.entries(rewards)) {
        const item = element('li');
        item.append(AG.itemGraphic(id), element('span', count.toLocaleString() + ' × ' + AG.itemName(id)));
        items.append(item);
      }
      tier.append(heading, items);
      levels.append(tier);
    }
    levels.addEventListener('scroll', () => { snowmanRewardScroll = levels.scrollTop; }, { passive: true });
    const rewardHeader = element('div', '', 'snowman-milestone-heading');
    rewardHeader.append(element('h3', 'Milestone rewards'), AG.menuIcon(button('Claim All Rewards', () => {
      if (game.claimAllSnowmanMilestones()) drawPanel(true);
      else sideNotice('Milestone rewards', 'The rewards could not be added to your inventory.');
    }, { primary: true, disabled: claimable.length === 0 }), 'rewards'));
    reward.append(rewardHeader, levels);
    scene.append(view, reward);
    body.append(summary, scene);
    levels.scrollTop = snowmanRewardScroll;
    function build(count) {
      if (!game.buildSnowman(count)) return;
      snowmanAnimatedFrom = built;
      drawPanel(true);
    }
    if (built < total) {
      const actions = element('div', '', 'home-actions snowman-actions');
      actions.append(AG.menuIcon(button('Use 1 Snowball', () => build(1),
        { primary: true, disabled: spendable < 1 }), 'snowball'));
      if (built >= total / 2) actions.append(AG.menuIcon(button('Use all Snowballs', () => build(spendable),
        { disabled: spendable < 1 }), 'snowballs'));
      actions.append(button('Open Crafter', () => { armory.alienEventView = false; navigate('craft'); }));
      body.append(actions);
    } else body.append(element('p', 'Snowman complete', 'panel-note'));
    body.append(button('Back', dismiss));
  }

  function renderPilotProfile(title) {
    setText(title, 'Pilot Profile');
    const { bestPilotLevel: level, pilotXp, credits, gems, lifetime, unlocked } = game.profile;
    const ranks = Object.keys(AG.RARITIES);
    const ship = [...unlocked].sort((a, b) => ranks.indexOf(AG.SHIPS[b].rarity) - ranks.indexOf(AG.SHIPS[a].rarity) ||
      AG.SHIPS[b].damage - AG.SHIPS[a].damage || AG.SHIPS[b].hull - AG.SHIPS[a].hull)[0];
    const identity = element('div', '', 'pilot-identity');
    identity.append(AG.shipGraphic(ship), element('strong', AG.itemName(ship)),
      element('small', AG.formatFireRate(AG.SHIPS[ship].delay)), element('p', 'Pilot level ' + level));
    if (level < 50) {
      const xp = element('progress');
      xp.max = AG.xpForLevel(level, game.now());
      xp.value = Math.min(pilotXp, xp.max);
      xp.setAttribute('aria-label', 'Pilot experience');
      identity.append(xp, element('p', pilotXp.toLocaleString() + ' / ' + xp.max.toLocaleString() + ' XP'));
    }
    const stats = element('dl', '', 'index-stats');
    for (const [label, count] of [['Credits', credits], ['Star Gems', gems], ['Enemies defeated', lifetime.kills],
      ['Waves beaten', lifetime.waves], ['Rounds won', lifetime.wins]]) stats.append(element('dt', label), element('dd', count.toLocaleString()));
    body.append(identity, stats, element('h3', 'Shop access'));
    for (const key of Object.keys(AG.SHOP_ACCESS)) body.append(AG.shopAccessCard(game, key, element, button, () => drawPanel(true)));
    if (AG.VIP_VOUCHER_CLAIM_ENABLED) {
      const voucher = element('section', '', 'shop-access-card');
      voucher.append(element('h3', 'VIP Pass Voucher'));
      if (game.profile.vipVoucherClaimed) voucher.append(element('p', 'Level reward claimed.', 'panel-note'));
      else voucher.append(element('p', 'Earn this one-time reward at Pilot Level ' + AG.VIP_VOUCHER_LEVEL + '. Redeem it in Inventory → Items.', 'panel-note'),
        AG.menuIcon(button('Claim VIP Pass Voucher', () => { if (game.claimVipVoucher()) drawPanel(true); },
          { primary: true, disabled: !game.canClaimVipVoucher() }), 'rewards'));
      body.append(voucher);
    }
    if (!AG.eventActive(game.now())) {
      const pass = game.alienPassProgress();
      if (pass.claimed.length < pass.completed) body.append(button('Claim earned Alien Event rewards', () => {
        if (game.claimAllAlienQuests()) drawPanel(true);
      }));
    }
    const profileActions = element('div', '', 'home-actions');
    if (!testGame && AG.updateUnlocked()) {
      profileActions.append(button('Account / Cloud Save', () => { accountError = accountNotice = ''; navigate('account'); }));
    }
    profileActions.append(button('Back', dismiss));
    body.append(profileActions);
  }

  function syncAccountButton(state = cloudAuth.getState()) {
    const btn = $('account-btn');
    if (!btn) return;
    const unlocked = !testGame && AG.updateUnlocked();
    btn.hidden = !unlocked;
    if (!unlocked) return;
    const inFlight = typeof game !== 'undefined' && isFlight(game.state);
    btn.disabled = inFlight;
    btn.dataset.status = state.mode === 'account' ? state.syncStatus : 'guest';
    setText($('account-label'), state.mode === 'account' ? state.username : 'Guest · Sign in');
    btn.title = inFlight
      ? 'Finish or exit flight to switch accounts'
      : state.mode === 'account'
        ? 'Signed in as ' + state.username + ' · Auto-sync: ' + state.syncStatus
        : 'Playing as Guest (local save) · Sign in or create an account';
  }

  function applyProfileSwitch() {
    if (game.testing) game.leaveTesting();
    game.testProfile = null;
    game.reloadProfile();
    game.syncAlienCrafterPermits();
    questPanelSignature = '';
    Object.assign(armory, { inventoryTab: 'ships', result: '', part: '', ship: '', copy: 1 });
    syncAudio();
    refreshRecord();
  }

  function canUseOwnerPanel() {
    const { mode, owner } = cloudAuth.getState();
    return mode === 'account' && owner && !game.testing && !game.run?.practice;
  }

  AG.confirmAction = ({ title, message, action, danger = false }) => new Promise(resolve => {
    if (document.querySelector('.game-confirm[open]')) {
      resolve(false);
      return;
    }
    const dialog = element('dialog', '', 'crate-reveal game-confirm');
    dialog.setAttribute('aria-labelledby', 'game-confirm-title');
    dialog.setAttribute('aria-describedby', 'game-confirm-message');
    const heading = element('h2', title);
    heading.id = 'game-confirm-title';
    const description = element('p', message, 'panel-note');
    description.id = 'game-confirm-message';
    const actions = element('div', '', 'home-actions');
    const cancel = button('Cancel', () => dialog.close());
    const approve = button(action, () => dialog.close('confirmed'), { primary: true });
    if (danger) approve.classList.add('danger-action');
    actions.append(cancel, approve);
    dialog.append(heading, description, actions);
    dialog.addEventListener('close', () => {
      const confirmed = dialog.returnValue === 'confirmed';
      dialog.remove();
      resolve(confirmed);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });

  function showChangePassword() {
    if (accountBusy) return;
    const dialog = element('dialog', '', 'crate-reveal bundle-reveal');
    dialog.setAttribute('aria-labelledby', 'change-password-title');
    const heading = element('h2', 'Change password');
    heading.id = 'change-password-title';
    const form = element('form', '', 'account-form');
    function field(label, autocomplete) {
      const wrapper = element('label', label);
      const input = element('input');
      input.type = 'password';
      input.autocomplete = autocomplete;
      input.required = true;
      wrapper.append(input);
      form.append(wrapper);
      return input;
    }
    const current = field('Current password', 'current-password');
    const password = field('New password', 'new-password');
    const confirmation = field('Confirm new password', 'new-password');
    const status = element('p', '', 'account-status is-error');
    status.setAttribute('role', 'status');
    const actions = element('div', '', 'home-actions');
    const submit = button('Save new password', () => {}, { primary: true });
    submit.type = 'submit';
    const cancel = button('Cancel', () => dialog.close());
    actions.append(submit, cancel);
    form.append(status, actions);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (accountBusy) return;
      if (password.value !== confirmation.value) {
        status.textContent = 'New passwords do not match.';
        confirmation.focus();
        return;
      }
      accountBusy = true;
      current.disabled = password.disabled = confirmation.disabled = submit.disabled = cancel.disabled = true;
      status.textContent = '';
      const res = await cloudAuth.changePassword(current.value, password.value);
      accountBusy = false;
      if (res.ok) {
        dialog.close();
        accountError = '';
        accountNotice = 'Password changed.';
        if (panelKind === 'account') drawPanel(true);
      } else {
        status.textContent = res.error;
        current.disabled = password.disabled = confirmation.disabled = submit.disabled = cancel.disabled = false;
        current.focus();
      }
    });
    dialog.addEventListener('cancel', event => { if (accountBusy) event.preventDefault(); });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.append(heading, form);
    document.body.append(dialog);
    dialog.showModal();
    current.focus();
  }

  function renderAccountPanel(title) {
    setText(title, 'Account & Cloud Save');
    const state = cloudAuth.getState();
    const card = element('section', '', 'account-card');
    if (state.mode === 'account') {
      const meta = element('div', '', 'account-meta');
      meta.append(
        element('strong', 'Signed in as ' + state.username),
        element('span', 'Auto-sync: ' + state.syncStatus, 'account-badge')
      );
      card.append(meta);
      if (state.lastSyncedAt) {
        card.append(element('p', 'Last synced: ' + new Date(state.lastSyncedAt).toLocaleString(), 'panel-note'));
      }
      card.append(element('p', state.providerKind === 'browser-test'
        ? 'Changes auto-sync continuously to the built-in browser store across reloads and tabs. Add Firebase keys in js/cloud-config.js for cross-device sync.'
        : 'Ships, inventory, quests, and checkpoints auto-sync. Use Sync now from the main menu to collect pending owner grants.', 'panel-note'));
      if (state.syncStatus === 'conflict') card.append(element('p', 'A newer cloud save exists. Your progress is still saved in this browser.', 'panel-note'));
      if (accountNotice) card.append(element('p', accountNotice, 'account-status'));
      if (accountError) card.append(element('p', accountError, 'account-status is-error'));
      const actions = element('div', '', 'home-actions');
      actions.append(
        button(accountBusy ? 'Syncing…' : 'Sync now', async () => {
          if (accountBusy) return;
          accountBusy = true; accountError = ''; accountNotice = '';
          drawPanel(true);
          const res = await cloudAuth.syncNow();
          accountBusy = false;
          if (res.ok) {
            if (res.pulled) {
              applyProfileSwitch();
              accountNotice = 'Loaded newer progress from cloud.';
            } else {
              accountNotice = 'Cloud save is up to date.';
            }
          } else {
            accountError = cloudAuth.getState().syncStatus === 'conflict' ? 'Cloud save is newer. Local progress was kept.' : 'Unable to reach the save server right now.';
          }
          drawPanel(true);
        }, { primary: true, disabled: accountBusy }),
        button('Sign out (Play as Guest)', async () => {
          if (accountBusy || !await AG.confirmAction({ title: 'Sign out?', message: 'Are you sure you want to sign out and return to Guest mode?', action: 'Sign out', danger: true })) return;
          if (accountBusy || cloudAuth.getState().uid !== state.uid) return;
          accountBusy = true; accountError = ''; accountNotice = '';
          drawPanel(true);
          await cloudAuth.signOut();
          accountBusy = false;
          applyProfileSwitch();
          accountNotice = 'Signed out. Playing as Guest.';
          drawPanel(true);
        }, { disabled: accountBusy })
      );
      if (state.canChangePassword) actions.append(button('Change password', showChangePassword, { disabled: accountBusy }));
      card.append(actions);
      body.append(card, button('Back', dismiss));
      return;
    }

    if (state.syncStatus === 'replaced') card.append(element('p', 'A newer instance signed in to this account. This instance was signed out.', 'account-status'));
    const tabs = element('div', '', 'inventory-tabs');
    for (const [id, label] of [['signin', 'Sign in'], ['signup', 'Create account']]) {
      const tab = button(label, () => { accountTab = id; accountError = ''; accountNotice = ''; drawPanel(true); });
      tab.setAttribute('aria-pressed', String(accountTab === id));
      tabs.append(tab);
    }
    card.append(tabs);
    if (!state.configured) {
      card.append(element('p', 'Firebase is not configured yet in js/cloud-config.js, so saves stay local in Guest mode until connected.', 'panel-note'));
    } else if (state.providerKind === 'browser-test') {
      card.append(element('p', 'Local testing saves progress in this browser across tabs and reloads. Add Firebase keys in js/cloud-config.js for cross-device sync.', 'panel-note'));
    } else {
      card.append(element('p', 'Sign in from any browser to load and continuously auto-sync your saved fleet, or play locally as a Guest.', 'panel-note'));
    }

    const form = element('form', '', 'account-form');
    const userLabel = element('label', 'Username');
    const userInput = element('input');
    userInput.type = 'text';
    userInput.autocomplete = 'username';
    userInput.placeholder = '3–20 letters, numbers, _ or -';
    userInput.maxLength = 20;
    userLabel.append(userInput);

    const passLabel = element('label', 'Password');
    const passInput = element('input');
    passInput.type = 'password';
    passInput.autocomplete = accountTab === 'signup' ? 'new-password' : 'current-password';
    passInput.placeholder = 'At least 6 characters';
    passLabel.append(passInput);
    form.append(userLabel, passLabel);

    let confirmInput = null;
    let migrateCheck = null;
    if (accountTab === 'signup') {
      const confirmLabel = element('label', 'Confirm password');
      confirmInput = element('input');
      confirmInput.type = 'password';
      confirmInput.autocomplete = 'new-password';
      confirmInput.placeholder = 'Re-enter password';
      confirmLabel.append(confirmInput);
      form.append(confirmLabel);

      const hasGuestProgress = game.profile.credits > 0 || game.profile.gems > 0 ||
        game.profile.bestScore > 0 || game.profile.unlocked.length > 1 || game.profile.bestPilotLevel > 1;
      if (hasGuestProgress || state.providerKind === 'firebase') {
        const checkLabel = element('label', '', 'account-checkbox');
        migrateCheck = element('input');
        migrateCheck.type = 'checkbox';
        migrateCheck.checked = true;
        checkLabel.append(migrateCheck, element('span', state.providerKind === 'firebase' ? 'Keep matching local account progress or my Guest progress' : 'Keep & upload my current Guest progress to this account'));
        form.append(checkLabel);
      }
    }

    if (accountNotice) card.append(element('p', accountNotice, 'account-status'));
    if (accountError) card.append(element('p', accountError, 'account-status is-error'));

    const submit = button(
      accountBusy ? 'Working…' : (accountTab === 'signup' ? 'Create account & sync' : 'Sign in & load save'),
      () => {},
      { primary: true, disabled: accountBusy }
    );
    submit.type = 'submit';
    form.append(submit);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (accountBusy) return;
      accountError = ''; accountNotice = '';
      if (accountTab === 'signup' && confirmInput && passInput.value !== confirmInput.value) {
        accountError = 'Passwords do not match.';
        drawPanel(true);
        return;
      }
      accountBusy = true;
      submit.disabled = true;
      submit.textContent = accountTab === 'signup' ? 'Creating account…' : 'Signing in…';
      const res = accountTab === 'signup'
        ? await cloudAuth.signUp(userInput.value, passInput.value, migrateCheck ? migrateCheck.checked : true)
        : await cloudAuth.signIn(userInput.value, passInput.value);
      accountBusy = false;
      if (!res.ok) {
        accountError = res.error;
        drawPanel(true);
        return;
      }
      try { localStorage.setItem('alien-shooter.auth-choice', 'account'); } catch {}
      applyProfileSwitch();
      const synced = res.state.syncStatus === 'synced';
      accountNotice = synced ? 'Signed in. Save synced.' : 'Signed in. Progress is saved locally while syncing retries.';
      drawPanel(true);
    });

    const guestBtn = button('Continue as Guest', dismiss);
    card.append(form, guestBtn);
    body.append(card);
  }

  function renderShipIndex(title) {
    setText(title, 'Spaceship Index');
    const now = game.now();
    const available = Object.entries(AG.BASE_SHIPS).filter(([id]) =>
      AG.itemAvailable(id, now) && (id !== 'snowman' || now >= AG.SNOW_START) && !['computer', 'quantum', 'supercomputer'].includes(id));
    const alienated = available.filter(([, ship]) => AG.canAlienateShip(ship)).map(([id, ship]) => {
      const owned = Object.values(game.profile.alienShips).find(variant => variant.frame === ship.frame);
      return [id + '-alien', owned ?? AG.createAlien(ship)];
    });
    if (testGame) {
      const ufo = Object.values(game.profile.alienShips).find(ship => ship.frame === 'ufo');
      if (ufo) alienated.push(['ufo-alien', ufo]);
    }
    const entries = [...available, ...alienated];
    const sortable = AG.ufoUpdateActive(now);
    const primary = ship => sortable && ship.ufo ? ship.ufo.shooter : { damage: ship.damage, interval: ship.delay };
    const dps = ship => { const gun = primary(ship); return gun.damage / gun.interval; };
    const scores = { dps, hull: ship => ship.hull, speed: ship => ship.speed };
    if (sortable && shipIndexSort !== 'catalogue') {
      const scales = Object.values(scores).map(score => [score, Math.max(...entries.map(([, ship]) => score(ship)))]);
      const overall = ship => scales.reduce((total, [score, top]) => total + score(ship) / top, 0);
      const sortScore = shipIndexSort === 'overall' ? overall : scores[shipIndexSort];
      entries.sort(([, a], [, b]) => sortScore(b) - sortScore(a) || a.name.localeCompare(b.name));
    }
    const separated = AG.hangarLive(now) && (!sortable || shipIndexSort === 'catalogue');
    const layout = element('div', '', 'index-layout');
    const catalogue = element('div', '', 'index-catalogue');
    if (sortable) {
      const label = element('label', 'Sort ships', 'index-sort');
      const sort = element('select');
      sort.id = 'ship-index-sort';
      for (const [value, name] of [['catalogue', 'Catalogue order'], ['dps', 'DPS · highest first'],
        ['hull', 'Hull · highest first'], ['overall', 'Overall · best first']]) {
        const option = element('option', name);
        option.value = value;
        sort.append(option);
      }
      sort.value = shipIndexSort;
      sort.addEventListener('change', () => {
        shipIndexSort = sort.value;
        drawPanel(true);
        $('ship-index-sort').focus({ preventScroll: true });
      });
      label.append(sort);
      catalogue.append(label);
    }
    const list = element('div', '', 'index-list');
    const selected = entries.find(([id]) => id === indexShip);
    const closeDetails = () => { const last = indexShip; indexShip = ''; drawPanel();
      body.querySelector('[data-ship-index-id="' + last + '"]')?.focus({ preventScroll: true }); };
    const alienList = separated ? element('div', '', 'index-list') : list;
    for (const [id, ship] of entries) {
      const control = button('', () => { indexShip = id; drawPanel();
        document.querySelector('.index-details button')?.focus({ preventScroll: true }); });
      control.dataset.shipIndexId = id;
      control.setAttribute('aria-pressed', String(indexShip === id));
      control.style.setProperty('--rarity', AG.RARITIES[ship.rarity]);
      control.append(AG.shipGraphic(id, ship), element('span', ship.name));
      (separated && ship.alien ? alienList : list).append(control);
    }
    if (separated) {
      catalogue.append(element('h3', 'Normal'), list, element('h3', 'Alienated'), alienList);
    } else catalogue.append(list);
    layout.append(catalogue);
    if (selected) {
      const [id, ship] = selected;
      const detail = element('aside', '', 'index-details');
      detail.setAttribute('aria-label', ship.name + ' details');
      const close = button('Close details', closeDetails);
      const art = AG.shipGraphic(id, ship);
      const rarity = element('p', ship.rarity + (ship.alien ? ' · Alienated' : ''), 'index-rarity');
      rarity.style.color = AG.RARITIES[ship.rarity];
      const stats = element('dl', '', 'index-stats');
      const slots = Object.keys(AG.SLOTS).filter(slot => AG.slotAvailable(ship, slot));
      const gun = primary(ship);
      for (const [name, value] of [['Hull', ship.hull], ['Speed', Math.round(ship.speed)], ['Damage', gun.damage],
        ['Fire rate', AG.formatFireRate(gun.interval)], ['Fire interval', Number(gun.interval.toFixed(3)) + ' s'],
        ...(sortable ? [['DPS', Number(dps(ship).toFixed(2))]] : []), ['Energy', AG.energyCapacity(ship) + '%'], ['Upgrade slots', slots.length]]) {
        stats.append(element('dt', name), element('dd', String(value)));
      }
      detail.append(close, art, element('h3', ship.name), rarity, stats);
      if (ship.specialAbilityCount && (sortable || !ship.ufo)) detail.append(AG.specialAbilityLabel(ship.specialAbilityCount));
      detail.append(element('p', ship.engines + (ship.engines === 1 ? ' engine' : ' engines') + ' · 2 wing · 1 weapon · 2 ability' + (ship.ufo ? '' : ' · 1 Ultimate'), 'panel-note'));
      const abilities = [];
      const limits = [];
      if (ship.alien) {
        abilities.push('Tendrils', ship.mindControl ? 'Mind Control' : 'Mind Control can be crafted');
        limits.push('Alienation removes native Ultimate abilities.');
      }
      if (ship.ability) {
        abilities.push(ship.ability.name + ' absorbs ' + AG.aegisCapacity(ship) + ' damage.');
        limits.push('Nova Aegis requires an empty Ultimate slot and is lost on alienation.');
      }
      if (ship.sleigh) {
        const spec = ship.sleigh;
        abilities.push(AG.sleighEnergyDescription(spec) + ' Each sleigh steers toward enemies for ' + spec.targetDuration +
          's during an ' + spec.duration + 's flight, dealing ' + spec.damageScale + '× base shot damage (minimum ' +
          spec.damage + ') on contact, up to once per second per enemy.');
        limits.push('Sleigh Ride requires an empty Ultimate slot and is lost on alienation.');
      }
      if (ship.barrage) {
        abilities.push(ship.barrage.name + ' costs ' + ship.barrage.energy + '% energy.');
        limits.push('Requires an empty Ultimate slot and at least half of the wave remaining. Lost on alienation.');
      }
      if (ship.frame === 'snowman') abilities.push('Every 20th homing shot is a Snow Crystal with 2× damage. Each enemy can be frozen once, for 5s on the current main boss and 8s otherwise. Snowfall boosts combat stats by 1.4×.');
      if (ship.frame === 'enemyBlinker') abilities.push('Right-click for 3 seconds of stealth. Enemy fire and collisions pass through you. Requires 60% of maximum energy without spending it. Cooldown 15 seconds.');
      if (ship.enemyFrame) abilities.push('Enemy-style rounds (460 speed) and reduced enemy detection range.' + (ship.frame === 'enemySmokeNinja' ? ' Leaves passive smoke.' : ''));
      if (id === 'ufo') {
        abilities.push('Regenerates 2.5% energy per second up to 300%.');
        if (sortable) {
          abilities.push('Projectiles · 4.5 damage every 0.25s before energy bonuses. Each bolt hits up to two enemies at 200% energy and up to three in Ultra Mode.',
            'Laser (E) · Requires 100% energy. One beam per projectile, including cannon and cache bonuses. Each beam deals half the current projectile damage every 0.1s before fire-rate boosts. Reduces passive energy gain by 0.5 percentage points per second.',
            'Energy shield · ' + (AG.orbitLive() ? 'Release right-click to toggle. ' : 'Right-click to toggle. ') + 'Absorbs 3× current hull and locks energy and weapons. Starts hull regeneration immediately and rearms after 1s, keeping its remaining shield hull between uses. A full refill takes 30s, or 20s in Ultra Mode.',
            'Tractor beam (1) · Pick an enemy to pull in and stun for 3s. Costs 40% energy.',
            AG.orbitLive() ? 'Plasma Cannon (2) · 100% energy for 600 base damage. At 300% or more, hold right-click and press 2, or tap right-click then press 2 within 0.5s, to spend 300% energy. After 0.5s, time slows by half. Charge for 3s, then fire for 4s and clear the wave with a shockwave. Movement locks until the blast. Cooldown: 1s.' :
            'Plasma Cannon (2) · 100% energy for a 600 base damage blast. At exactly 300%, hold E and press 2 to spend all energy on a three-second beam that clears the wave. Each ability has a one-second cooldown.',
            'At 100%, 200% and 300% energy, stats scale to 1.2×, 1.4× and 1.6×. The 1.6× bonus holds down to 285% after reaching 300%.');
          limits.push(AG.christmasModeLive() ? 'The UFO can equip the Golden Trident in its only flight item slot. Use it from Wave 50 with 3 or the slot button.' : 'The UFO uses its own abilities in place of boost slots.');
        }
        limits.push('The UFO has no Ultimate slot and cannot be alienated.');
      }
      for (const [heading, lines] of [['Abilities', abilities], ['Weaknesses and limits', limits]]) {
        detail.append(element('h4', heading));
        if (!lines.length) detail.append(element('p', heading === 'Abilities' && ship.specialAbilityCount ?
          'Ability details pending.' : 'None listed.', 'panel-note'));
        else {
          const items = element('ul');
          for (const line of lines) items.append(element('li', line));
          detail.append(items);
        }
      }
      if (separated) {
        indexSidecar.append(detail);
        indexSidecar.hidden = false;
      } else layout.append(detail);
    }
    body.append(layout, button('Back', dismiss));
  }

  function drawPanel(restoreFocus = false) {
    const craftState = panelKind === 'craft' ? armory :
      panelKind === 'alienEvent' && alienEventTab === 'craft' ? eventArmory : undefined;
    stopCraftPointers(craftState);
    indexSidecar.hidden = true;
    indexSidecar.replaceChildren();
    const revision = ++panelRender;
    AG.hideItemTooltip();
    const buttonIndex = [...body.querySelectorAll('button')].indexOf(document.activeElement);
    const priorScroll = overlay.scrollTop;
    const panelScroll = body.scrollTop;
    const partsScroll = body.querySelector('.outfit-parts')?.scrollTop;
    overlay.hidden = panel.hidden = false;
    overlay.classList.toggle('pause-overlay', panelKind === 'pause');
    $('home').hidden = true;
    note.hidden = true;
    AG.closeInventoryContext();
    panel.style.removeProperty('--craft-aura');
    body.replaceChildren();
    const title = $('panel-title');
    if (panelKind === 'account') {
      renderAccountPanel(title);
    } else if (panelKind === 'pilotProfile') {
      renderPilotProfile(title);
    } else if (panelKind === 'shipIndex') {
      renderShipIndex(title);
    } else if (panelKind === 'alienEvent') {
      renderAlienEvent(title);
    } else if (panelKind === 'christmasEvent') {
      renderChristmasEvent(title);
    } else if (panelKind === 'rewards') {
      setText(title, 'Rewards');
      const ended = ['gameover', 'victory', 'quit'].includes(game.state);
      const earned = ended ? (game.run?.milestoneRewards ?? []) : Object.entries(game.profile.lastRewards);
      const drops = ended ? game.run?.stats.drops : game.profile.lastDropRewards;
      appendRewards(earned, drops);
      body.append(button('Back', dismiss));
    } else if (panelKind === 'queuedRewards') {
      setText(title, 'Previous run ended');
      appendRewards(abandonedRewards, game.profile.lastDropRewards);
      body.append(button('Launch', start, { primary: true }), button('Main menu', showHome));
    } else if (panelKind === 'tutorial') {
      setText(title, 'Flight training');
      const [name, copy] = tutorial[tutorialIndex];
      const slide = element('article', '', 'tutorial-slide');
      slide.append(element('h3', name), element('p', copy));
      const nav = element('div', '', 'tutorial-nav');
      const dots = element('div', '', 'dots');
      tutorial.forEach((_, index) => {
        const dot = button(index === tutorialIndex ? '●' : '·', () => showSlide(index));
        dot.setAttribute('aria-label', 'Slide ' + (index + 1) + ' of ' + tutorial.length);
        dot.setAttribute('aria-pressed', String(index === tutorialIndex));
        dots.append(dot);
      });
      nav.append(button('Previous', () => showSlide(tutorialIndex - 1), { disabled: tutorialIndex === 0 }),
        dots, button(tutorialIndex === tutorial.length - 1 ? 'Done' : 'Next',
          () => tutorialIndex === tutorial.length - 1 ? dismiss() : showSlide(tutorialIndex + 1), { primary: true }));
      body.append(slide, nav);
    } else if (armoryPanels.includes(panelKind)) {
      const titles = { hangar: 'Shop', shop: 'Shop', inventory: 'Inventory', outfit: 'Ship Loadout', craft: AG.alienRevampActive(game.now()) ? 'Crafter' : 'Crafting', recipes: 'Recipe Book', shipPicker: 'Select a ship', merchant: 'Merchant', autoBoost: AG.itemName(armory.relayItem ?? 'boostRelay') };
      setText(title, panelKind === 'craft' && armory.alienEventView ? 'Alien Crafter' : titles[panelKind]);
      if (panelKind === 'hangar' || panelKind === 'shop') {
        const tabs = element('div', '', 'inventory-tabs shop-tabs');
        for (const [kind, name, icon] of [['hangar', 'Spaceship Shop', 'ships'], ['shop', 'Premium Shop', 'shop']]) {
          const tab = AG.menuIcon(button(name, () => {
            if (kind !== panelKind) open(kind, false);
          }), icon);
          tab.setAttribute('aria-pressed', String(kind === panelKind));
          tabs.append(tab);
        }
        body.append(tabs);
      }
      if (panelKind === 'craft' && !AG.eventActive(game.now()) && game.profile.alienPermitUsed) {
        const sections = element('div', '', 'inventory-tabs');
        for (const [alien, label] of [[false, 'Standard Recipes'], [true, 'Alien Recipes']]) {
          const tab = button(label, () => { armory.alienEventView = alien; drawPanel(true); });
          tab.setAttribute('aria-pressed', String(Boolean(armory.alienEventView) === alien));
          sections.append(tab);
        }
        body.append(sections);
      }
      AG.renderArmory({ kind: panelKind, state: armory, game, body, button, element, dismiss,
        open: navigate, refresh: () => drawPanel(true) });
    } else if (panelKind === 'launchMode') {
      setText(title, 'Choose a mode');
      const modes = element('div', '', 'mode-grid');
      let christmasCard;
      for (const mode of flightModes) {
        const christmas = mode.id === 'christmas';
        const siege = mode.id === 'alienSiege';
        if (siege && !AG.siegeModeAvailable(game.now())) continue;
        const card = element('article', '', christmas ? 'mode-card christmas-mode-card' : siege ? 'mode-card mode-card-alien' : 'mode-card');
        const heading = element('h3', mode.name);
        if (siege) AG.menuIcon(heading, 'alienSiege');
        if (christmas) {
          const icon = element('img', '', 'christmas-mode-icon');
          icon.src = 'icons/game-icons/spaceships/enemies/revamp/Krampus.svg';
          icon.alt = '';
          heading.prepend(icon);
        }
        card.append(heading);
        if (mode.difficulty) card.append(element('p', mode.difficulty, 'mode-difficulty'));
        card.append(element('p', mode.waves), element('p', 'Recommended ship · ' + mode.recommendation));
        const actions = element('div', '', 'mode-card-actions');
        actions.append(button('Launch', () => {
          game.profile.mode = mode.id;
          start();
        }, { primary: true }), button('Rewards', () => {
          modeForRewards = mode.id;
          navigate('modeRewards');
        }));
        if (christmas && !AG.christmasModeLive()) {
          actions.lastElementChild.hidden = true;
          actions.firstElementChild.dataset.christmasLaunch = '';
          actions.firstElementChild.disabled = true;
          setText(actions.firstElementChild, AG.releaseSchedule.christmas === null ? 'Release on hold' : 'Opens at ' + new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(AG.releaseAt('christmas')));
        }
        actions.lastElementChild.dataset.modeRewards = mode.id;
        actions.lastElementChild.setAttribute('aria-label', mode.name + ' rewards');
        card.append(actions);
        if (christmas) christmasCard = card;
        else modes.append(card);
      }
      if (christmasCard) body.append(christmasCard);
      body.append(modes, button('Back', dismiss));
    } else if (panelKind === 'modeRewards') {
      renderModeRewards(title, flightModes.find(mode => mode.id === modeForRewards));
    } else if (panelKind === 'settings') {
      setText(title, 'Settings');
      const actions = element('div', '', 'home-actions');
      actions.append(AG.menuIcon(button('Keybinds', () => navigate('keybinds')), 'keybinds'),
        button('UI Settings', () => navigate('uiSettings')));
      if (!testGame && AG.updateUnlocked()) {
        actions.append(button('Account / Cloud Save', () => { accountError = accountNotice = ''; navigate('account'); }));
      }
      actions.append(
        button('Admin Panel', openAdmin),
        button('Changelog', () => navigate('changelog')),
        button('How to play', () => { tutorialIndex = 0; navigate('tutorial'); }),
        button('Back', dismiss));
      if (canUseOwnerPanel()) actions.append(button('Owner Panel', () => navigate('owner')));
      body.append(actions, element('p', 'Build 128 · ' + builtRevision, 'panel-note'));
    } else if (panelKind === 'changelog') {
      setText(title, 'Changelog');
      for (const [date, message, url] of AG.CHANGELOG) {
        if (date.startsWith('preview:') && !AG.updateUnlocked()) continue;
        const published = date.startsWith('release:')
          ? AG.releaseAt(date.slice('release:'.length))
          : date.startsWith('preview:')
            ? Date.parse(date.slice('preview:'.length))
            : Date.parse(date);
        if (published === null || published > game.now()) continue;
        const entry = element('article', '', 'card');
        const copy = element('div');
        const [heading, ...details] = message.split('\n');
        const releasedAt = new Date(published);
        const timestamp = element('time', changelogTime.format(releasedAt));
        timestamp.dateTime = releasedAt.toISOString();
        const metadata = element('small');
        metadata.append(timestamp);
        copy.append(element('strong', heading), metadata);
        for (const line of details.filter(Boolean)) copy.append(element('p', line));
        if (url) {
          const link = element('a', 'View change');
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener';
          copy.append(link);
        }
        entry.append(copy);
        body.append(entry);
      }
      body.append(button('Back', dismiss));
    } else if (panelKind === 'uiSettings') {
      setText(title, 'UI Settings');
      const scaleRow = element('div', '', 'ui-scale-setting');
      const scaleLabel = element('label', 'UI scale');
      scaleLabel.htmlFor = 'ui-scale-input';
      const scale = element('input');
      scale.id = 'ui-scale-input';
      scale.type = 'range';
      scale.min = '75';
      scale.max = '125';
      scale.step = '5';
      scale.value = String(game.profile.uiScale);
      const scaleValue = element('output', '');
      scaleValue.setAttribute('for', scale.id);
      function previewScale() {
        game.profile.uiScale = scale.valueAsNumber;
        scaleValue.value = scale.value + '%';
        syncUiScale();
      }
      scale.addEventListener('input', previewScale);
      scale.addEventListener('change', () => game.save());
      const resetScale = button('Reset scale', () => { scale.value = '100'; previewScale(); game.save(); });
      previewScale();
      scaleRow.append(scaleLabel, scale, scaleValue, resetScale);
      const layoutLabel = element('label', 'Flight UI ');
      const layout = element('select');
      for (const [value, name] of [['scaled', 'New UI (default)'], ['classic', 'Old UI']]) {
        const option = element('option', name);
        option.value = value;
        layout.append(option);
      }
      layout.value = game.profile.flightUiLayout;
      layout.addEventListener('change', () => {
        game.profile.flightUiLayout = layout.value;
        game.save();
        syncLayout();
      });
      function syncLayout() {
        scale.disabled = resetScale.disabled = layout.value === 'classic';
        syncUiScale();
      }
      layoutLabel.append(layout);
      syncLayout();
      const hintLabel = element('label', 'Show gameplay tips ');
      const hints = element('input');
      hints.type = 'checkbox';
      hints.checked = AG.showHints(game.profile);
      hints.addEventListener('change', () => {
        game.profile.showHints = hints.checked;
        game.save();
      });
      hintLabel.append(hints);
      body.append(layoutLabel, scaleRow, hintLabel);
      const side = element('label', 'In-game boost buttons ');
      const select = element('select');
      for (const [id, name] of [['right', 'Right'], ['left', 'Left']]) {
        const option = element('option', name);
        option.value = id;
        select.append(option);
      }
      select.value = game.profile.boostSide;
      select.addEventListener('change', () => { game.profile.boostSide = select.value; game.save(); });
      side.append(select);
      if (AG.combatLive(game.now())) {
        const label = element('label', 'Ship durability label ');
        const words = element('select');
        for (const [value, name] of [['hull', 'Hull'], ['health', 'Health']]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = name;
          words.append(option);
        }
        words.value = game.profile.hullLabel;
        words.addEventListener('change', () => { game.profile.hullLabel = words.value; game.save(); drawPanel(true); });
        label.append(words);
        body.append(label);
      }
      const styles = { original: 'Original names', roman: 'Roman numerals', numeric: 'Numbers' };
      const names = button('Upgrade names · ' + styles[game.profile.nameStyle], () => {
        const ids = Object.keys(styles);
        game.profile.nameStyle = ids[(ids.indexOf(game.profile.nameStyle) + 1) % ids.length];
        game.save();
        drawPanel(true);
      });
      const actions = element('div', '', 'home-actions');
      actions.append(names, button('Back', dismiss));
      body.append(side, actions);
    } else if (panelKind === 'keybinds') {
      setText(title, 'Keybinds');
      const status = element('p', '', 'panel-note');
      status.setAttribute('role', 'status');
      function binding(id, name) {
        const label = element('label', name);
        const input = element('input');
        input.maxLength = 1;
        input.value = game.profile.bindings[id].toUpperCase();
        input.addEventListener('change', () => {
          const saved = game.setBinding(id, input.value.toLowerCase());
          input.value = game.profile.bindings[id].toUpperCase();
          status.textContent = saved ? name + ' key saved.' : 'Choose an unused letter. WASD, P and I are reserved.';
        });
        label.append(input);
        return label;
      }
      for (const [name, bindings] of [
        ['Alien Spaceship', [['extend', 'Extend tendril'], ['retract', 'Release controlled ship or retract tendril']]],
        ['Equipment', [['laser', 'Lightning Beacon'], ['relay', 'Toggle Auto Boost']]]
      ]) {
        const section = element('section', '', 'keybind-section');
        const grid = element('div', '', 'settings-grid');
        for (const [id, label] of bindings) grid.append(binding(id, label));
        section.append(element('h3', name), grid);
        body.append(section);
      }
      body.append(status, button('Back', dismiss));
    } else if (panelKind === 'owner' && canUseOwnerPanel()) {
      setText(title, 'Owner Panel');
      AG.renderOwner({ body, game, button, element, dismiss, cloudAuth, canUse: canUseOwnerPanel, openTesting: () => openAdmin({ fromOwnerPanel: true }) });
    } else if (panelKind === 'ownerReset' && cloudAuth.getState().owner) {
      setText(title, 'Clear player data');
      AG.renderOwner({ body, game, button, element, dismiss, cloudAuth, resetOnly: true,
        canUse: () => cloudAuth.getState().owner });
    } else if (panelKind === 'admin') {
      setText(title, 'Admin testing');
      AG.renderAdmin({ body, game, button, element, dismiss, resumeFlight, enterTesting, exitTesting,
        testGame, openTestGame,
        clearPlayerData: cloudAuth.getState().owner ? () => navigate('ownerReset') : null,
        refresh: () => drawPanel(true), shop: () => navigate('shop'),
        inventory: () => { if (game.canVisitBase()) navigate('inventory'); } });
    } else if (panelKind === 'supplies') {
      setText(title, 'Flight supplies');
      setText(note, 'Credits available  ·  ' + AG.formatCurrency(game.credits));
      note.hidden = false;
      const cards = element('div', '', 'cards');
      for (const [type, supply] of Object.entries(AG.SUPPLIES)) {
        const full = type === 'heal' && game.run.player.hp >= game.maxHull();
        cards.append(card(supply.name, supply.description, button(full ? 'Hull full' : supply.price + ' Credits', () => {
          game.buy(type);
          drawPanel(true);
        }, { disabled: !game.canBuy(type) })));
      }
      body.append(cards, button('Back to flight', dismiss, { primary: true }));
    } else {
      const paused = panelKind === 'pause';
      setText(title, paused ? 'Flight paused' : game.state === 'victory' ? 'Sector secured' : game.state === 'quit' ? 'Run ended' : 'Ship lost');
      setText(note, 'Wave ' + game.waveLabel + '  ·  Score ' + game.run.score.toLocaleString());
      note.hidden = false;
      const actions = element('div', '', 'home-actions');
      if (paused) {
        actions.append(button('Resume', dismiss, { primary: true }), button('Settings', () => navigate('settings')));
          } else {
        const stats = game.run.stats;
        const bosses = Object.entries(stats.bossKills).map(([id, count]) => AG.BOSSES[id].name + ' ×' + count).join(' · ');
        const summary = element('ul', '', 'run-summary');
        for (const entry of [game.state === 'gameover' ? 'Final hit · ' + (stats.lastHit || 'Unknown') : '',
          stats.krampusStolen ? 'Krampus stole · ' + stats.krampusStolen + ' Credits' : '',
          stats.snowmanRefund ? 'Snowman refund · ' + stats.snowmanRefund + ' Credits' : '',
          'Bosses defeated · ' + (bosses || 'None'), 'Star Gems collected · ' + AG.formatCurrency(stats.gems),
          'Rarest pickup · ' + (stats.rarest ? AG.itemName(stats.rarest) : 'None')]) if (entry) summary.append(element('li', entry));
        body.append(summary);
        appendRewards(game.run.milestoneRewards, stats.drops);
        const quickRelaunch = AG.qolActive(game.now()) && !game.run.practice;
        actions.append(button(quickRelaunch ? 'Relaunch' : 'Launch again', () => {
          if (!quickRelaunch || (game.run.mode === 'alienSiege' && !AG.siegeModeAvailable(game.now()))) {
            navigate('launchMode');
            return;
          }
          game.profile.mode = game.run.mode;
          start();
        }, { primary: true }),
          button('Rewards', () => navigate('rewards')));
      }
      actions.append(game.run.practice ? button('Exit practice', () => {
        showHome();
        open('hangar');
      }) : paused ? button('Quit run', () => { game.finish('quit'); open('result'); }) : button('Main menu', showHome));
      body.append(actions);
    }
    if (restoreFocus) {
      const candidate = body.querySelectorAll('button')[buttonIndex];
      (candidate && !candidate.disabled ? candidate : $('close')).focus({ preventScroll: true });
      const restoreScroll = () => {
        overlay.scrollTop = priorScroll;
        body.scrollTop = panelScroll;
        const parts = body.querySelector('.outfit-parts');
        if (parts && partsScroll !== undefined) parts.scrollTop = partsScroll;
      };
      restoreScroll();
      if (panelKind === 'craft' || partsScroll !== undefined) requestAnimationFrame(() => {
        if (revision === panelRender) restoreScroll();
      });
    } else {
      overlay.scrollTop = 0;
      body.scrollTop = 0;
    }
  }

  function showSlide(index) {
    tutorialIndex = AG.clamp(index, 0, tutorial.length - 1);
    drawPanel(true);
  }

  function pause() {
    if (!['playing', 'intermission'].includes(game.state) || panelKind) return;
    game.resumeState = game.state;
    game.state = 'paused';
    open('pause');
  }

  $('account-btn').addEventListener('click', () => {
    if (testGame || !AG.updateUnlocked() || isFlight(game.state)) return;
    accountError = accountNotice = '';
    if (panelKind === 'account') dismiss();
    else if (panelKind) navigate('account');
    else open('account');
  });
  $('pilot-profile').addEventListener('click', () => { if (AG.economyLive(game.now())) open('pilotProfile'); });
  $('launch').addEventListener('click', () => open('launchMode'));
  $('continue').addEventListener('click', () => { if (!reloading && game.continueRun()) resumeFlight(); });
  $('settings').addEventListener('click', () => {
    if (game.testing) { openAdmin(); return; }
    openSettings();
  });
  function openSettings() {
    if (panelKind === 'settings') dismiss();
    else if (panelKind) navigate('settings');
    else open('settings');
  }
  $('settings').addEventListener('contextmenu', event => {
    if (!AG.qolActive(game.now())) return;
    event.preventDefault();
    if (game.testing) openSettings();
    else openAdmin();
  });
  $('merchant-open').addEventListener('click', () => { if (game.canVisitBase()) open('merchant'); });
  $('hud-toggle').addEventListener('click', () => { hideTopMenu = !hideTopMenu; });
  $('outfit-open').addEventListener('click', () => open('shipPicker'));
  $('craft-open').addEventListener('click', () => { armory.alienEventView = false; open('craft'); });
  $('alien-event-open').addEventListener('click', () => {
    if (AG.eventActive(game.now()) && AG.alienPassActive(game.now()) && game.canVisitBase()) { alienEventTab = 'pass'; open('alienEvent'); }
  });
  $('christmas-event-open').addEventListener('click', () => {
    if (AG.snowSeason(game.now()) && game.canVisitBase()) {
      snowmanRewardScroll = 0;
      open('christmasEvent');
    }
  });
  $('shop-open').addEventListener('click', () => open('hangar'));
  $('ship-index').addEventListener('click', () => {
    if (isFlight(game.state)) return;
    if (panelKind === 'shipIndex') { dismiss(); return; }
    indexShip = '';
    if (panelKind) navigate('shipIndex');
    else open('shipIndex');
  });
  function openInventory() {
    if (panelKind === 'inventory') dismiss();
    else if (!panelKind && game.canVisitBase()) open('inventory');
  }
  $('inventory-home').addEventListener('click', openInventory);
  $('close').addEventListener('click', dismiss);
  $('skip').addEventListener('click', () => game.skip());
  function syncAutoSkip() {
    const toggle = $('auto');
    const enabled = game.profile.auto;
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.setAttribute('aria-label', enabled ? 'Auto Skip on' : 'Auto Skip off');
    toggle.title = game.run?.diff.boss
      ? 'Boss waves cannot be skipped. This setting applies to later waves.'
      : (AG.combatLive(game.now())
        ? 'Automatically advance after you kill 60% of the wave. Remaining enemies still spawn.'
        : 'Automatically advance after 60% of the wave has spawned.');
  }
  $('auto').addEventListener('click', () => {
    game.profile.auto = !game.profile.auto;
    game.save();
    syncAutoSkip();
  });
  $('supplies').addEventListener('click', () => {
    if (game.state === 'intermission' && game.run.level >= AG.SUPPLY_LEVEL) open('supplies');
  });
  $('pause').addEventListener('click', pause);
  function stopAdminRepeat(key) {
    clearInterval(adminRepeats.get(key));
    adminRepeats.delete(key);
  }

  function startAdminRepeat(key, action) {
    if (!game.testing || adminRepeats.has(key)) return;
    const run = game.run;
    adminRepeats.set(key, setInterval(() => {
      if (panelKind || !game.testing || game.run !== run || !['playing', 'intermission'].includes(game.state)) {
        stopAdminRepeat(key);
        return;
      }
      action();
    }, 100));
  }

  for (let i = 0; i < 3; i++) {
    const slot = $('flight-boost-' + i);
    let repeated = false;
    const use = () => {
      const id = game.flightSlotItem(i);
      if (!panelKind && id && game.boostSlotOpen(i)) game.useBoost(id);
    };
    slot.addEventListener('click', event => {
      if (!repeated || event.detail === 0) use();
      repeated = false;
    });
    slot.addEventListener('pointerdown', event => {
      repeated = false;
      if (!game.testing || event.button !== 0 || event.pointerType !== 'mouse') return;
      slot.setPointerCapture(event.pointerId);
      startAdminRepeat(slot, () => { repeated = true; use(); });
    });
    slot.addEventListener('lostpointercapture', () => stopAdminRepeat(slot));
  }
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => {
    for (const key of adminRepeats.keys()) if (typeof key !== 'string') stopAdminRepeat(key);
  });
  $('target-mode').addEventListener('change', () => {
    const choice = $('target-mode').value;
    if (game.run && Object.hasOwn(AG.TARGET_MODES, choice)) game.run.targetMode = choice;
    canvas.focus({ preventScroll: true });
  });

  function syncAudio() {
    const active = game.profile.sound && audio.running;
    $('sound').setAttribute('aria-pressed', String(active));
    setText($('sound'), active ? 'Sound on' : game.profile.sound ? 'Enable sound' : 'Sound off');
  }

  function unlockAudioFromInput(event) {
    if (event.isTrusted && game.profile.sound && !audio.running && !event.target.closest?.('#sound')) audio.unlock();
  }
  for (const event of ['pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(event, unlockAudioFromInput, true);
  $('sound').addEventListener('click', async () => {
    if (game.profile.sound && audio.running) {
      game.profile.sound = false;
      game.save();
      syncAudio();
      return;
    }
    game.profile.sound = true;
    game.save();
    if (await audio.unlock() && game.profile.sound) audio.play('upgrade');
    syncAudio();
  });

  function trackAim(event) {
    if (!game.run || panelKind) return;
    const box = canvas.getBoundingClientRect();
    const point = { x: (event.clientX - box.left) / box.width * AG.WIDTH,
      y: (event.clientY - box.top) / box.height * AG.HEIGHT };
    game.run.laser.aim = point;
    return point;
  }
  canvas.addEventListener('contextmenu', event => {
    if (!panelKind && ['playing', 'intermission'].includes(game.state) && (game.run.ufo || game.run.ship.frame === 'enemyBlinker' || game.upgradeEffects().laser)) {
      event.preventDefault();
      if (game.run.ship.frame === 'enemyBlinker' && event.button === 2) game.activateBlinker();
    }
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointerId !== null || panelKind || !['playing', 'intermission'].includes(game.state)) return;
    const point = trackAim(event);
    if (game.run.ufo?.targetMode) { game.selectUfoTractor(point); return; }
    if (game.mindControl(point)) return;
    if (game.run.serumAim) return;
    pointerId = event.pointerId;
    canvas.setPointerCapture(pointerId);
    game.pointer = point;
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 2 || panelKind) return;
    trackAim(event);
    if (game.run?.ship.frame === 'enemyBlinker') return;
    if (!game.run?.ufo) game.laserInput('toggle');
    else if (!AG.orbitLive()) game.toggleUfoShield();
  });
  // Mouse events also report a second button while the player holds left to steer.
  let shieldPress = null;
  let plasmaTap = null;
  // Two-finger taps can send a context menu alone, or release before 2 arrives.
  const rememberPlasmaTap = raised => {
    plasmaTap = { run: game.run, until: performance.now() + 500, raised };
  };
  canvas.addEventListener('contextmenu', event => {
    if (event.button === 2 && !shieldPress && !panelKind && AG.orbitLive() && game.canUseUfo() &&
        (plasmaTap?.run !== game.run || performance.now() > plasmaTap.until)) rememberPlasmaTap(false);
  });
  canvas.addEventListener('mousedown', event => {
    if (event.button === 2 && !panelKind && game.run?.ship.frame === 'enemyBlinker') {
      game.activateBlinker();
      return;
    }
    if (event.button === 2 && AG.orbitLive() && !panelKind && game.canUseUfo()) {
      plasmaTap = null;
      shieldPress = { run: game.run, used: false };
    }
  });
  window.addEventListener('mouseup', event => {
    if (event.button !== 2) return;
    const press = shieldPress;
    shieldPress = null;
    if (press && !press.used && press.run === game.run && !panelKind && game.canUseUfo()) {
      const toggled = game.toggleUfoShield();
      rememberPlasmaTap(toggled && game.run.ufo.shield > 0);
    }
  });
  window.addEventListener('pointercancel', () => { shieldPress = plasmaTap = null; });
  canvas.addEventListener('pointerleave', () => {
    if (hoveredDrop) AG.hideItemTooltip();
    hoveredDrop = null;
  });
  function hoverFlightDrop(event, aim) {
    const drop = aim && event.pointerType !== 'touch' && !panelKind && game.run?.drops.find(item => {
      const rare = item.type === 'alienChest' || item.type === 'fieldChest' || AG.CRATES[item.type] || ['legendary', 'mythical', 'godly'].includes(AG.ITEMS[item.type]?.rarity);
      return (!(event.buttons & 1) || rare || !game.isDiscovered(item.type)) &&
        Math.hypot(aim.x - item.x, aim.y - item.y) <= item.size;
    });
    if (drop) AG.showItemTooltip(canvas, drop.type, event.clientX, event.clientY);
    else if (hoveredDrop) AG.hideItemTooltip();
    hoveredDrop = drop || null;
  }
  canvas.addEventListener('pointerdown', event => hoverFlightDrop(event, trackAim(event)));
  canvas.addEventListener('pointerup', event => hoverFlightDrop(event, trackAim(event)));
  canvas.addEventListener('pointermove', event => {
    const aim = trackAim(event);
    hoverFlightDrop(event, aim);
    if (aim && event.pointerId === pointerId) game.pointer = aim;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      game.pointer = null;
    });
  }

  const moveKeys = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd']);
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || questDrawer.open || document.querySelector('.crate-reveal[open]')) return;
    const key = event.key.toLowerCase();
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName) && key !== 'escape') return;
    const bindings = game.profile.bindings;
    if (!panelKind && game.canUseUfo() && ['e', '1', '2', '3'].includes(key)) {
      event.preventDefault();
      if (!event.repeat) {
        if (key === 'e') { game.keys.add('e'); game.toggleUfoMode(); }
        else if (key === '1') game.toggleUfoTractor();
        else if (key === '3' && game.flightSlotItem(0) === 'goldenTrident') game.useBoost('goldenTrident');
        else if (key === '2') {
          const tap = plasmaTap;
          plasmaTap = null;
          if (shieldPress?.run === game.run) {
            shieldPress.used = true;
            game.fireUfoPlasma(false, true);
          } else if (tap?.run === game.run && performance.now() <= tap.until &&
                     game.run.energy >= game.run.ship.ufo.plasma.beamCost && game.state === 'playing') {
            game.fireUfoPlasma(false, true, tap.raised);
          } else {
            game.fireUfoPlasma();
            startAdminRepeat(key, () => game.fireUfoPlasma(true));
          }
        }
      }
    } else if (AG.combatLive(game.now()) && !panelKind && /^[1-3]$/.test(key) && ['playing', 'intermission'].includes(game.state)) {
      event.preventDefault();
      const index = Number(key) - 1;
      const id = game.profile.boostSlots[index];
      if (!event.repeat && id && game.boostSlotOpen(index)) game.useBoost(id);
    } else if (key === bindings.relay && !panelKind && !event.repeat && game.toggleBoostRelay()) {
      event.preventDefault();
    } else if (key === bindings.laser && !panelKind && ['playing', 'intermission'].includes(game.state) && game.upgradeEffects().laser) {
      event.preventDefault();
      if (!event.repeat) game.laserInput('hold');
    } else if (!panelKind && !event.repeat && key === bindings.retract && ['playing', 'intermission'].includes(game.state)) {
      if (game.run.serumAim) { game.run.serumAim = false; game.notify('upgrade', 'Alien Mind Serum cancelled'); }
      else if (!game.releaseMindControl() && game.run.ship.alien) game.retractTendril();
      if (game.run.ship.alien) startAdminRepeat(key, () => game.retractTendril());
    } else if (!panelKind && !event.repeat && key === bindings.extend && game.run?.ship.alien) {
      game.extendTendril();
      startAdminRepeat(key, () => game.extendTendril());
    } else if (key === 'i' && !event.repeat && (!panelKind || panelKind === 'inventory')) {
      openInventory();
    } else if (key === 'escape' || key === 'p') {
      event.preventDefault();
      if (event.repeat) return;
      if (panelKind) dismiss();
      else pause();
    } else if (panelKind === 'tutorial' && ['arrowleft', 'arrowright'].includes(key)) {
      event.preventDefault();
      showSlide(tutorialIndex + (key === 'arrowleft' ? -1 : 1));
    } else if (key === 'enter' && !event.repeat && event.target.tagName !== 'BUTTON' && event.target.tagName !== 'A'
      && (!panelKind && game.state === 'home' || panelKind === 'result')) {
      event.preventDefault();
      navigate('launchMode');
    } else if (!panelKind && ['playing', 'intermission'].includes(game.state) && moveKeys.has(key)) {
      event.preventDefault();
      game.keys.add(key);
    }
  });
  window.addEventListener('keyup', event => {
    const key = event.key.toLowerCase();
    game.keys.delete(key);
    stopAdminRepeat(key);
    if (key === game.profile.bindings.laser) game.laserInput('release');
  });
  window.addEventListener('pagehide', () => { game.save(); game.storage.flush(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { game.save(); game.storage.flush(); }
  });
  window.addEventListener('blur', () => {
    shieldPress = plasmaTap = null;
    for (const key of adminRepeats.keys()) stopAdminRepeat(key);
    game.releaseInput();
    pointerId = null;
    pause();
  });

  $('relay-toggle').addEventListener('click', () => { if (!panelKind) game.toggleBoostRelay(); });

  let previous = performance.now();
  let accumulated = 0;
  const tick = 1 / 120;
  let contentLive = AG.contentActive();
  let eveningReleaseState = '';

  const crateSaleState = now => [AG.launchDealsActive(now), AG.enemyCrateDealActive(now), AG.boxingDaySaleActive(now)].join(':');
  let crateSales = crateSaleState(game.now());
  let balanceLive = AG.balanceActive();
  const cosmeticShopState = time => [
    AG.trailsActive(time), AG.alienTokenActive(time), AG.snowSeason(time), time < game.profile.alienTokenUntil,
    game.profile.alienTokenUntil > time ? AG.updateGiftDay(time) : ''
  ].join('|');
  let cosmeticState = cosmeticShopState(game.now());
  let nextCosmeticCheck = 0;
  let hadOwnerAccess = testGame && signedInOwner();
  function frame(now) {
    if (testGame && hadOwnerAccess !== signedInOwner()) {
      hadOwnerAccess = !hadOwnerAccess;
      if (panelKind && !game.isShipLocked(game.profile.ship)) drawPanel(true);
    }
    if (testGame && (game.isShipLocked(game.profile.ship) || game.isShipLocked(game.run?.shipId))) {
      game.profile.ship = game.profile.unlocked.find(id => !game.isShipLocked(id)) ?? 'scout';
      game.profile.shipCopy = 1;
      showHome();
    }
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    if (panelKind === 'modeRewards' && AG.christmasModeLive() && body.querySelector('.mode-reward-rows')) drawPanel(true);
    if (panelKind === 'launchMode' && AG.christmasModeLive() && body.querySelector('[data-christmas-launch]')) drawPanel(true);
    const wallTime = Date.now();
    if ((panelKind === 'alienEvent' && !AG.eventActive(game.now())) ||
        (panelKind === 'christmasEvent' && !AG.snowSeason(game.now()))) showHome();
    const scheduleState = [AG.qolActive, AG.alienRevampActive, AG.combatLive, AG.rewardsLive, AG.economyLive, AG.hangarLive,
      AG.siegeModeAvailable, AG.snowSeason, AG.ufoUpdateActive]
      .map(released => released(game.now())).join(':');
    if (eveningReleaseState && scheduleState !== eveningReleaseState && panelKind) drawPanel(true);
    eveningReleaseState = scheduleState;
    const unlocked = AG.contentActive(wallTime);
    const contentChanged = unlocked !== contentLive;
    if (contentChanged) {
      contentLive = unlocked;
      if (armoryPanels.includes(panelKind)) drawPanel(true);
    }
    const balance = AG.balanceActive(wallTime);
    if (balance !== balanceLive) {
      balanceLive = balance;
      if (armoryPanels.includes(panelKind) && !contentChanged) drawPanel(true);
    }
    const sale = crateSaleState(game.now());
    if (sale !== crateSales) {
      crateSales = sale;
      if (panelKind === 'shop' && !contentChanged) drawPanel(true);
    }
    if (wallTime >= nextCosmeticCheck) {
      const current = cosmeticShopState(game.now());
      if (current !== cosmeticState) {
        cosmeticState = current;
        if (armoryPanels.includes(panelKind)) drawPanel(true);
      }
      nextCosmeticCheck = wallTime + 500;
    }
    if (wallTime >= nextQuestCheck) {
      renderQuestPanel();
      if (panelKind === 'alienEvent' && alienEventTab === 'pass') rotateQuestCrateIcon(body, alienPassCrateIcons);
      nextQuestCheck = wallTime + 250;
    }
    if (wallTime >= nextMerchantCheck) {
      const time = game.now();
      game.merchantStock(time);
      if (AG.contentActive(time)) game.updateGiftProgress(time);
      nextMerchantCheck = wallTime + 1000;
    }
    if (!panelKind && ['playing', 'intermission'].includes(game.state)) flightSeconds += dt;
    if (AG.showHints(game.profile) && !shopSeen && !merchantHintSent && flightSeconds >= 120 && game.run?.level >= 10) {
      sideNotice('Merchant available', 'Visit the Merchant from the main menu for useful upgrades.');
      merchantHintSent = true;
    }
    const gameDt = dt * game.simulationSpeed;
    if (!panelKind && ['playing', 'intermission'].includes(game.state)) accumulated += gameDt;
    else accumulated = 0;
    const started = performance.now();
    let steps = 0;
    while (accumulated >= tick) {
      if (!panelKind) game.update(tick);
      accumulated -= tick;
      steps++;
      if (game.simulationSpeed > 10 && steps % 16 === 0 && performance.now() - started > 10) {
        accumulated %= tick;
        break;
      }
    }
    if (pendingRelease) applyPendingRelease();
    if (!panelKind && ['gameover', 'victory'].includes(game.state)) open('result');
    const drawDt = game.run ? (game.simulationSpeed > 10 ? steps * tick : gameDt) : dt;
    view.draw(game, panelKind && game.run ? 0 : drawDt * (game.ultraSlowMotion() ? .5 : 1));
    if (hoveredDrop && !game.run?.drops.includes(hoveredDrop)) {
      AG.hideItemTooltip();
      hoveredDrop = null;
    }
    renderHUD(now);
    requestAnimationFrame(frame);
  }

  for (const [id, symbol] of [['credits', '●'], ['gems', '◆']]) {
    const icon = $(id).previousElementSibling;
    const fallback = () => {
      const text = element('span', symbol);
      text.setAttribute('aria-label', icon.alt);
      icon.replaceWith(text);
    };
    icon.addEventListener('error', fallback, { once: true });
    if (icon.complete && !icon.naturalWidth) fallback();
  }

  AG.game = game;
  AG.cloudAuth = cloudAuth;
  cloudAuth.onChange(state => {
    if (!state.owner) game.adminUnlocked = false;
    syncAccountButton(state);
    if (state.syncStatus === 'replaced' && game.state !== 'switching') {
      if (game.testing) game.leaveTesting();
      game.releaseInput();
      game.run = null;
      game.state = 'switching';
    }
    if (panelKind === 'account' && !accountBusy && state.mode === 'account') drawPanel(true);
  });
  cloudAuth.onRemoteProfile(({ replaced } = {}) => {
    if (replaced) {
      pendingRemoteSync = false;
      accountBusy = false;
      accountError = accountNotice = '';
      accountTab = 'signin';
      applyProfileSwitch();
      showHome();
      open('account', false);
      return;
    }
    if (game.testing || isFlight(game.state)) {
      pendingRemoteSync = true;
      return;
    }
    applyProfileSwitch();
    if (panelKind && panelKind !== 'account') drawPanel(true);
  });
  syncAccountButton();
  if (!testGame) game.persistHatReset();
  game.syncAlienCrafterPermits();
  if (AG.contentActive(game.now())) game.updateGiftProgress();
  $('brand-ship').append(AG.shipGraphic('scout'));
  refreshRecord();
  syncAudio();
  if (!testGame) {
    // Use the bundled schedule while offline. A live change also updates open menus.
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 2000);
      const ready = () => { clearTimeout(timer); resolve(); };
      try {
        cloudAuth.watchChristmasTime(schedule => {
          const previous = AG.releaseAt('christmas');
          AG.applyChristmasTime(schedule);
          ready();
          if (previous === AG.releaseAt('christmas')) return;
          renderReleaseBanners(Date.now());
          if (panelKind === 'launchMode' || panelKind === 'modeRewards') drawPanel(true);
        }, ready);
      } catch { ready(); }
    });
  }
  if (AG.cosmeticsPreview) {
    const controls = element('div');
    controls.id = 'cosmetics-preview-controls';
    const result = element('output');
    const describe = element('p', 'Preview progress is temporary. Choose a scenario or launch a normal run to test the natural drop rates.');
    const scenario = (mode, hat, roll, wave, enemy) => {
      if (hat) game.profile.hats[hat] = 1;
      game.profile.hat = hat;
      game.profile.materials.slime = 20;
      game.profile.boostSlots[0] = 'slime';
      game.start(mode, 'scout', false);
      game.run.previewDrop = roll;
      game.beginWave(wave);
      if (enemy) {
        game.run.pending = [enemy];
        game.run.total = 1;
      }
      resumeFlight();
    };
    controls.append(
      button('Open Cosmetics', () => {
        armory.inventoryTab = 'trails';
        armory.cosmeticCategory = 'Hats';
        navigate('inventory');
      }),
      button('Test Pilot Level 5 claim', () => {
        delete game.profile.hats.paperCrown;
        if (game.profile.hat === 'paperCrown') game.profile.hat = '';
        game.profile.bestPilotLevel = 5;
      }),
      button('Santa Hat snowfall and buff', () => scenario('easy', 'santaHat', 'santaSnow', 1)),
      button('Snowfall tokens', () => {
        scenario('christmas', '', 'snowfall', 1);
        game.startSnowfall();
      }),
      button('Blizzard tokens', () => {
        scenario('christmas', '', 'blizzard', 1);
        game.startSnowfall();
      }),
      button('Santa Hat drop', () => scenario('christmas', '', 'santaHat', 1, 'grunt')),
      button('Slime and boss drop', () => scenario('hard', '', 'slimeBuddy', 10, 'boss')),
      button('Slime Buddy refresh', () => {
        game.profile.upgrades.slimeCannon = 1;
        scenario('hard', 'slimeBuddy', '', 10, 'boss');
        game.run.loadout.leftWing = 'slimeCannon';
      }),
      button('Rubber Duck drop', () => {
        game.profile.lifetime.bossKills = 9;
        scenario('hard', '', 'rubberDuck', 10, 'boss');
      }),
      button('Rubber Duck double coins', () => scenario('easy', 'rubberDuck', 'duckCoins', 1)),
      button('Check milestone multipliers', () => {
        const now = game.now;
        try {
          game.now = () => Date.parse('2027-01-02T00:00:00+11:00');
          const winter = game.milestoneItemAvailable('hotChocolate');
          const alien = game.milestoneItemAvailable('alienCell');
          game.now = () => Date.parse('2026-12-18T15:00:00+11:00');
          const active = game.milestoneItemAvailable('hotChocolate');
          const original = game.profile.pendingMilestones;
          try {
            game.profile.pendingMilestones = {};
            game.rollMilestonePool({ credit: [1, 100, 100], hotChocolate: [1, 1, 1] }, 1, true);
            const { credit, hotChocolate } = game.profile.pendingMilestones;
            result.textContent = !winter && !alien && active && credit === 500 && hotChocolate === 3
              ? 'Passed. 100 Credits became 500 and 1 Hot Chocolate became 3. Inactive event items are blocked.'
              : 'Milestone check failed.';
          } finally { game.profile.pendingMilestones = original; }
        } finally { game.now = now; }
      })
    );
    game.profile.materials.slime = 20;
    game.profile.boostSlots[0] = 'slime';
    $('home').append(describe, controls, result);
  }
  loading.hidden = true;
  document.querySelector('main.console').inert = false;
  document.body.classList.remove('is-game-loading');
  const guestBrandNew = cloudAuth.getState().mode === 'guest' &&
    game.profile.bestScore === 0 && game.profile.credits === 0 && game.profile.unlocked.length === 1;
  let authChoice = '';
  if (!testGame) {
    try { authChoice = localStorage.getItem('alien-shooter.auth-choice') ?? ''; } catch {}
  }
  if (!testGame && AG.updateUnlocked() && guestBrandNew && !authChoice) {
    returnFocus = $('launch');
    open('account', false);
  } else if (!game.profile.tutorialSeen) {
    returnFocus = $('launch');
    open('tutorial', false);
  }
  requestAnimationFrame(frame);
})().catch(error => {
  console.error('Alien Shooter startup failed.', error);
  const loading = document.getElementById('game-loading');
  if (!loading) return;
  document.body.classList.add('is-game-loading');
  loading.hidden = false;
  document.querySelector('main.console').inert = true;
  document.getElementById('game-loading-status').textContent = 'The game could not load.';
  document.getElementById('game-loading-progress').hidden = true;
  const retry = document.getElementById('game-loading-retry');
  retry.hidden = false;
  retry.addEventListener('click', () => location.reload());
});
