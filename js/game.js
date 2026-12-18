(() => {
  'use strict';

  const AG = window.AG;
  const { WIDTH, HEIGHT, LAST_WAVE, MAX_WAVE, BOSSES, CRATES, SLOTS, SUPPLY_LEVEL, AUTO_SKIP_AT, SHIPS, BOOSTS, UPGRADES,
    ENEMIES, SUPPLIES, clamp, difficultyFor, xpForLevel } = AG;
  const MOVE = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  const MODE_PAYOUT_SCALE = { hard: 1, alienSiege: 1.4 };
  // Finish pay scales with progress and playtime. Item rolls require cleared waves.
  const MODE_PAYOUTS = {
    easy:      { finish: { credit: 800, gem: 3 }, gift: .05 },
    medium:    { finish: { credit: 1500, gem: 5 }, gift: .10 },
    hard:      { finish: { credit: 2800, gem: 8 }, gift: .15 },
    endless:   { finish: { credit: 2800, gem: 8 }, gift: .15 },
    christmas: { finish: {}, gift: .30 }
  };
  const livePayouts = mode => AG.christmasModeLive() ? MODE_PAYOUTS[mode] : undefined;
  const FLIGHT_LANE = HEIGHT - 58;
  const DROP_FALL_AGE = 16;
  const DROP_FLASH_DURATION = 3;
  const dropIsFlashing = (drop, pulling) => drop.expired || drop.fallDelay <= 0 ||
    (!pulling && drop.fallDelay === undefined && drop.age >= DROP_FALL_AGE - DROP_FLASH_DURATION);
  const touches = (a, b, extraReach = 0) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < (a.size + b.size + extraReach) ** 2;

  function krampusDamage(enemy, incoming) {
    // Spend a hit across HP bands so large hits cannot skip resistance.
    let hp = enemy.hp;
    for (let step = 0; step < 10; step++) {
      const floor = enemy.maxHp * (9 - step) / 10;
      if (hp <= floor) continue;
      const multiplier = (10 - step) / 10;
      const cost = (hp - floor) / multiplier;
      if (incoming < cost) return (enemy.hp - hp) + incoming * multiplier;
      incoming -= cost;
      hp = floor;
    }
    return enemy.hp;
  }

  class Game {
    constructor(storage, notify = () => {}, random = Math.random) {
      this.storage = storage;
      this.notify = notify;
      this.random = random;
      this.profile = AG.readProfile(storage);
      AG.syncShips(this.profile);
      this.keys = new Set();
      this.pointer = null;
      this.state = 'home';
      this.run = null;
      this.testing = false;
      this.liveSession = null;
      this.testProfile = null;
      this.testSpeed = 1;
      this.testTimeOffset = 0;
      this.testingInvulnerable = false;
      this.adminInputs = {};
      this.skipItemCooldowns = false;
      this.skipShipCooldowns = false;
    }

    now() { return Date.now() + (this.testing ? this.testTimeOffset : 0); }

    advanceTestClock(milliseconds) {
      if (!this.testing || !Number.isSafeInteger(milliseconds) || Math.abs(milliseconds) > 365 * 86400000) return false;
      this.testTimeOffset += milliseconds;
      return true;
    }

    setTestEnergy(value) {
      if (!this.testing || !this.run || !Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return false;
      this.run.energy = value;
      this.run.energyOverdrive = false;
      this.run.overdriveTick = 0;
      this.run.overdriveSuppressed = value >= this.run.energyCap;
      return true;
    }

    get simulationSpeed() { return this.testing ? this.testSpeed : 1; }

    setTestSpeed(speed) {
      if (!this.testing || !Number.isFinite(speed) || speed < .25 || speed > 1000) return false;
      this.testSpeed = speed;
      return true;
    }

    get credits() { return this.profile.credits; }
    get waveLimit() { return this.testing && this.run?.unlimitedTest ? MAX_WAVE : AG.MODES[this.run?.mode ?? this.profile.mode] ?? LAST_WAVE; }
    get waveBreakTime() { return this.run.wave >= this.waveLimit ? 7 : 2; }
    get waveLabel() {
      const wave = this.run.wave;
      const limit = this.run.mode === 'endless' ? '∞' : this.waveLimit;
      return wave.toLocaleString() + ' / ' + limit.toLocaleString();
    }

    save() {
      if (this.testing || this.run?.practice || this.state === 'switching') return;
      if (this.state === 'intermission' || (this.state === 'paused' && this.resumeState === 'intermission')) this.checkpoint();
      try {
        const key = 'alien-shooter.profile.v1';
        const data = JSON.stringify(this.profile);
        this.storage.setItem(key, data);
        this.storage.setItem(key + '.backup', data);
      } catch {}
    }

    persistHatReset() {
      if (!this.profile.hatInventoryVersion || this.testing) return;
      try {
        const key = 'alien-shooter.profile.v1';
        const saved = JSON.parse(this.storage.getItem(key) ?? this.storage.getItem(key + '.backup'));
        if (saved && saved.hatInventoryVersion !== this.profile.hatInventoryVersion) this.save();
      } catch {}
    }

    reloadProfile() {
      if (this.testing) this.leaveTesting();
      this.profile = AG.readProfile(this.storage);
      AG.syncShips(this.profile);
      this.run = null;
      this.state = 'home';
      this.releaseInput();
      this.persistHatReset();
    }

    enterTesting() {
      if (this.testing) return;
      this.liveSession = {
        profile: this.profile, run: this.run, state: this.state, resumeState: this.resumeState
      };
      this.profile = this.testProfile ?? JSON.parse(JSON.stringify(this.profile));
      AG.syncShips(this.profile);
      this.testing = true;
      this.run = null;
      this.state = 'home';
    }

    leaveTesting() {
      if (!this.testing) return;
      const { profile, run, state, resumeState } = this.liveSession;
      this.testProfile = this.profile;
      this.profile = profile;
      AG.syncShips(profile);
      this.run = run;
      this.state = state;
      this.resumeState = resumeState;
      this.liveSession = null;
      this.testing = false;
      this.releaseInput();
    }

    clearTestingData() {
      if (!this.testing) return false;
      this.profile = AG.readProfile(null);
      AG.syncShips(this.profile);
      this.testProfile = this.profile;
      this.testSpeed = 1;
      this.testTimeOffset = 0;
      this.skipItemCooldowns = false;
      this.skipShipCooldowns = false;
      this.run = null;
      this.state = 'home';
      this.releaseInput();
      return true;
    }

    releaseInput() {
      this.keys.clear();
      this.pointer = null;
      this.laserInput('off');
    }

    isShipLocked(id) {
      const ship = SHIPS[id];
      if (ship?.frame === 'enemyBlinker' && !AG.blinkerLive(this.now())) return true;
      return Boolean(AG.testGame && ship?.alien && ship.frame === 'ufo' && !this.isTestOwner?.());
    }

    start(mode = this.profile.mode, shipId = this.profile.ship, beginFirst = true) {
      if (this.isShipLocked(shipId) || (mode === 'christmas' && !AG.christmasModeLive())) return false;
      const ship = SHIPS[shipId];
      this.releaseInput();
      this.run = {
        wave: 0, level: this.profile.bestPilotLevel, xp: this.profile.pilotXp, score: 0, cleared: 0, activeSeconds: 0, loadout: { ...this.shipLoadout(shipId) }, boosts: {}, boostCycleOn: false, boostCycleDelay: 0, ship, shipId, mode, mindCooldown: 25, controlSequence: 0, tendrils: [], shieldHp: {}, shieldCooldowns: {}, escaped: 0, deployed: 0,
        stats: { bossKills: {}, gems: 0, rarest: null, lastHit: '', drops: {} }, allyShots: [], aegisCooldown: AG.contentActive(this.now()) ? (ship.ability?.startInterval ?? ship.ability?.interval ?? 0) : 0, aegisShield: 0, smoke: [], smokeIn: 0, enemySmoke: [], smokeDamageIn: .5, asteroids: [], asteroidField: null, asteroidDelay: null, snowfall: 0, snowCooldown: 0, snowShotCount: 0, slimeShots: [], slimeIn: 0,
        player: { x: WIDTH / 2, y: FLIGHT_LANE, size: 13, hp: ship.hull, invulnerable: 0, regenDelay: 5, fireIn: 0.15 },
        enemies: [], carryWaves: [], shots: [], hostile: [], drops: [],
        missiles: [], missileIn: 0, barrage: null, sleighs: [], sleighDraining: false, sleighChargeCount: 0, sleighChargeSlow: 0,
        blinkLeft: 0, blinkCooldown: 0, targetMode: 'nearest', energy: 0, energyCap: AG.energyCapacity(ship), energyOverdrive: false, overdriveTick: 0, overdriveSuppressed: false,
        ufo: ship.ufo && AG.ufoUpdateActive(this.now()) ? AG.createUfoState() : null,
        laser: { held: false, toggled: false, tick: 0, aim: null }
      };
      if (beginFirst) this.beginWave(1);
    }

    beginWave(number, carryShots = false) {
      const run = this.run;
      number = clamp(Math.trunc(number) || 1, 1, this.waveLimit);
      const diff = run.mode === 'alienSiege' ? AG.siegeDifficulty(number) : difficultyFor(number);
      run.wave = number;
      if (!run.practice && this.equippedHat() === 'santaHat' &&
          (run.previewDrop === 'santaSnow' || this.random() < .01)) this.startHatSnowfall();
      run.diff = diff;
      run.pending = AG.bossLineup(number, run.mode);
      const lead = AG.mainBoss(number, run.mode);
      if (lead) run.pending.unshift(...run.pending.splice(run.pending.indexOf(lead), 1));
      const pool = Object.keys(ENEMIES).filter(type => type !== 'smokeNinja' && type !== 'blinker' && !BOSSES[type] && ENEMIES[type].unlock <= number);
      const count = diff.boss ? Math.ceil(diff.count * 0.42) : diff.count;
      for (let index = 0; index < count; index++) {
        run.pending.push(pool[Math.floor(this.random() * pool.length)]);
      }
      if (number >= 30 && !run.practice && this.random() < (AG.balanceActive(this.now()) ? .08 : run.mode === 'endless' ? .03 : .1)) {
        run.pending.splice(lead ? 1 : 0, 0, 'smokeNinja');
      }
      if (number >= ENEMIES.blinker.unlock && !run.practice && AG.blinkerLive(this.now()) && this.random() < .06) {
        run.pending.splice(lead ? 1 : 0, 0, 'blinker');
      }
      run.total = run.pending.length;
      run.spawned = 0;
      run.resolved = 0;
      run.killed = 0;
      run.carryWaves ??= [];
      run.spawnIn = carryShots ? 0.25 : 0.55;
      if (!carryShots) {
        run.shots = [];
        run.missiles = [];
        run.hostile = [];
      }
      this.state = 'playing';
      if (run.mode === 'endless' && !run.unlimitedTest) this.recordAlienQuest('endlessWave', number);
      if (!run.practice && AG.contentActive(this.now()) && number >= (AG.orbitLive() ? 30 : 5) && !run.asteroidField && run.asteroidDelay == null && this.random() < (AG.orbitLive() ? .01 : .05)) {
        run.asteroidDelay = 3 + this.random() * 5;
      }
      this.notify('wave', diff.boss ? (BOSSES[lead].name + ' incoming') : 'Wave ' + number.toLocaleString());
      if (!run.practice && number % 10 === 0 && AG.snowSeason(this.now()) && this.random() < .20) this.startSnowfall();
    }

    canSkip() {
      const run = this.run;
      if (this.state !== 'playing' || !run || run.ufo?.waveBeam || run.practice || run.diff.boss || run.wave >= this.waveLimit) return false;
      if (!AG.combatLive(this.now())) return run.pending.length > 0;
      return run.killed >= Math.ceil(run.total * AUTO_SKIP_AT) && run.resolved < run.total;
    }

    skip() {
      if (!this.canSkip()) return false;
      const { wave, spawned, resolved, total, killed, pending, diff, spawnIn } = this.run;
      if (AG.combatLive(this.now()) && pending.length) this.run.carryWaves.push({ wave, diff, pending, spawned, spawnIn, total });
      this.beginWave(wave + 1, true);
      this.notify('skip', { wave, spawned, resolved, total, killed });
      return true;
    }

    setTestInstaSkip(enabled) {
      const state = this.state === 'paused' ? this.resumeState : this.state;
      if (!this.testing || !this.run || this.run.practice || !['playing', 'intermission'].includes(state)) return false;
      this.run.testInstaSkip = Boolean(enabled);
      this.run.testInstaSkipElapsed = 0;
      return true;
    }

    spawnPendingTogether(source = this.run) {
      for (const type of source.pending.splice(0)) this.spawn(type, false, source);
      if (source === this.run && source.wave === 50 && source.tridentWave50Queued) {
        source.tridentWave50Queued = false;
        this.releaseCoreWeapon(this.coreBoss());
      }
    }

    updateTestInstaSkip(dt) {
      const run = this.run;
      if (!this.testing || !run.testInstaSkip || run.practice || run.wave >= this.waveLimit) return false;
      run.testInstaSkipElapsed += dt;
      if (run.testInstaSkipElapsed + 1e-8 >= 1) {
        run.testInstaSkipElapsed = Math.max(0, run.testInstaSkipElapsed - 1);
        const { wave, spawned, resolved, total, killed } = run;
        for (const prior of run.carryWaves) this.spawnPendingTogether(prior);
        run.carryWaves = [];
        this.spawnPendingTogether();
        this.beginWave(wave + 1, true);
        this.spawnPendingTogether();
        this.notify('skip', { wave, spawned, resolved, total, killed });
      }
      return true;
    }

    finishWave() {
      const run = this.run;
      const credits = Math.min(Number.MAX_SAFE_INTEGER - this.profile.credits, 12 + Math.min(180, run.wave * 3));
      this.profile.credits += credits;
      const before = run.player.hp;
      this.gainXp(15 + Math.min(85, run.wave * 2));
      this.repair(Math.max(10, Math.round(this.maxHull() * .06)), false);
      const repaired = AG.combatLive(this.now()) ? Math.round((run.player.hp - before) * 10) / 10 : run.player.hp - before;
      this.notify('reward', '+' + credits + ' credits' + (repaired ? ' · +' + repaired + ' hull' : ''));
      run.breakTime = this.waveBreakTime;
      run.hostile = [];
      this.state = 'intermission';
      run.allyShots = [];
      for (const tendril of run.tendrils) for (const enemy of tendril.captures.keys()) this.releaseCapture(tendril, enemy);
      run.cleared++;
      this.recordLifetime('waves');
      this.recordQuest('waves');
      this.recordQuest('depth', run.wave);
      if (!run.unlimitedTest && run.mode === 'endless') this.recordAlienQuest('endlessCleared', run.wave);
      if (!run.unlimitedTest && run.mode === 'alienSiege') this.recordAlienQuest('siegeCleared', run.wave);
      if (AG.balanceActive()) {
        if (run.wave % 10 === 0) this.awardWaveMilestone(run.wave);
      } else {
        this.awardMilestone();
        this.awardEndlessWave();
        if (run.cleared % 5 === 0 || (run.mode === 'endless' && run.wave % 10 === 0) || run.wave === this.waveLimit) this.rollBonusRewards();
      }
      this.save();
      this.notify('wave', 'Wave ' + run.wave + ' clear');
    }

    waveRewards(wave, scale = 1) {
      const base = Math.min(1000, wave / 50);
      const pack = { credit: 3200, gem: 11, upgradeCrate: 4, shipCrate: 3, boostBundle: 4, upgradeBundle: 2.5 };
      if (AG.eventActive(this.now())) pack.alienCell = 6;
      return Object.fromEntries(Object.entries(pack)
        .map(([id, amount]) => [id, Math.floor(amount * base * scale)])
        .filter(([, amount]) => amount > 0));
    }

    seasonalMilestonePool(mode, wave) {
      if (mode !== 'christmas' && !AG.snowSeason(this.now())) return {};
      const christmas = mode === 'christmas';
      const finale = mode === 'endless' ? wave % 50 === 0 : wave === AG.MODES[mode];
      const amount = christmas ? 2 : 1;
      const pool = { snowflake: [1, amount, 2 * amount] };
      if (wave % 20 === 0) pool.snowball = [1, amount, amount];
      if (finale) {
        pool.snowCrystal = [.1, amount, amount];
        pool.stocking = [.1, amount, amount];
        // One roll per run, including repeat runs by players who already own the trail.
      }
      if (finale || (christmas && wave === 50)) {
        const chance = livePayouts(mode)?.gift ?? (mode === 'easy' ? .05 : AG.CHRISTMAS_DROPS.jollyGiftBag.milestone * amount);
        pool.jollyGiftBag = [chance, amount, amount];
      }
      return pool;
    }

    easyFinalePool() {
      return { upgradeCrate: [.75, 1, 1], boostBundle: [.75, 1, 1] };
    }

    milestoneQuantity(id, amount) {
      return Math.floor(AG.christmasModeLive() && (id === 'credit' || id === 'gem') ? amount / 4 : amount);
    }

    modeMilestonePool(mode, wave) {
      // Endless repeats Hard's five milestones. Its rare rolls use the actual wave.
      const mark = mode === 'endless' ? (wave - 1) % 50 + 1 : wave;
      const christmas = mode === 'christmas';
      const pool = {};
      if (christmas) {
        pool.credit = [1, 400, 800];
        pool.gem = [1, mark % 20 === 0 ? 2 : 1, 2];
      } else {
        const base = this.waveRewards(mark, .5);
        pool.credit = [1, 0, this.milestoneQuantity('credit', base.credit)];
        if (mark >= 40) pool.gem = [1, 1, 1];
      }

      if (mark === 20) {
        if (mode === 'easy') Object.assign(pool, this.easyFinalePool());
        else {
          pool.upgradeCrate = [1, 1, 1];
          pool.boostBundle = [1, 1, 1];
        }
      }
      if (mark === 30) {
        const chance = mode === 'medium' ? .5 : 1;
        pool.shipCrate = [chance, 1, 1];
        pool.upgradeBundle = [chance, 1, 1];
      }
      if (mark === 50) {
        pool.upgradeCrate = [1, 1, 2];
        pool.boostBundle = [1, 1, 2];
      }
      if (christmas && mark === 60) {
        pool.shipCrate = [1, 1, 1];
        pool.upgradeBundle = [1, 1, 1];
        pool.hotChocolate = [AG.CHRISTMAS_DROPS.hotChocolate.snowfall, 1, 1];
      }
      if (mode === 'endless') {
        pool.enemyCrate = [wave % 100 === 0 ? .5 : .1, 1, 1];
        if (wave % 100 === 0) pool.beacon = [.12, 1, 1];
      }
      const finalWave = mode === 'endless' ? 50 : AG.MODES[mode];
      const treats = christmas ? mark % 30 === 0 : mark === finalWave && AG.snowSeason(this.now());
      if (treats) {
        pool.gingerbread = [AG.CHRISTMAS_DROPS.gingerbread.milestone, 1, 1];
        pool.candyCane = [AG.CHRISTMAS_DROPS.candyCane.milestone, 1, 1];
      }
      return pool;
    }

    milestoneEvent(id) {
      if (Object.hasOwn(AG.CHRISTMAS_DROPS, id) ||
          ['snowflake', 'snowball', 'snowCrystal', 'santa', 'christmasTrail', 'santaHat'].includes(id)) {
        return 'winter';
      }
      if (['alienCell', 'alienMind', 'alienSerum', 'alienCore', 'alienEgg', 'alienChest', 'alienToken',
           'alienPermit', 'ufo', 'goldenTrident'].includes(id)) return 'alien';
      return '';
    }

    milestoneItemAvailable(id) {
      if (Object.hasOwn(AG.TRAILS, id) || Object.hasOwn(AG.HATS, id)) return false;
      if (!AG.cosmeticsLive(this.now())) return true;
      const event = this.milestoneEvent(id);
      if (event === 'winter') return AG.snowSeason(this.now());
      if (event === 'alien') return AG.eventActive(this.now());
      return true;
    }

    milestoneRewardMultiplier(id) {
      if (!AG.cosmeticsLive(this.now())) return 1;
      return this.milestoneEvent(id) ? 3 : 5;
    }

    rollMilestonePool(pool, rate, perfect) {
      const rewards = {};
      for (const [id, [chance, min, max]] of Object.entries(pool)) {
        if (!this.milestoneItemAvailable(id)) continue;
        if (!perfect && chance < 1 && this.random() >= chance) continue;
        const amount = perfect ? max : chance === 1 ? min + Math.floor((max - min) * rate) :
          min + Math.floor(this.random() * (max - min + 1));
        if (amount > 0) rewards[id] = amount;
      }
      this.queueRewards(rewards, false, false, true);
    }

    awardChristmasMilestone(wave) {
      const { stats, deployed } = this.run;
      const targets = deployed - (stats.previousMilestoneSpawns ?? 0);
      const kills = stats.christmasKills ?? 0;
      const rate = targets > 0 ? clamp(kills / targets, 0, 1) : 0;
      const rewards = this.modeMilestonePool('christmas', wave);
      this.rollMilestonePool(rewards, rate, rate === 1);
      this.rollMilestonePool(this.seasonalMilestonePool('christmas', wave), rate, rate === 1);
      stats.previousMilestoneSpawns = deployed;
      stats.christmasKills = 0;
      this.notify('milestone', 'Wave ' + wave + (rate === 1 ? ' · Perfect clear · Maximum rewards' : ' · Milestone rewards earned'));
    }

    milestoneTotals(mode, lastWave, seasonal) {
      const totals = {};
      if (!seasonal && livePayouts(mode)) {
        for (const [id, amount] of Object.entries(this.runFinishRewards(lastWave, mode, lastWave * 3))) {
          totals[id] = { chance: 1, min: amount, max: amount };
        }
      }
      for (let wave = 10; wave <= lastWave; wave += 10) {
        const pool = seasonal ? this.seasonalMilestonePool(mode, wave) :
          this.modeMilestonePool(mode, wave);
        for (const [id, [chance, min, max]] of Object.entries(pool)) {
          if (!this.milestoneItemAvailable(id)) continue;
          const total = totals[id] ??= { chance: 0, min: 0, max: 0 };
          // Independent rolls. Optional items can drop at just one of the milestones.
          total.chance += (1 - total.chance) * chance;
          const multiplier = this.milestoneRewardMultiplier(id);
          total.min = chance === 1 ? total.min + min * multiplier : min * multiplier;
          total.max += max * multiplier;
        }
      }
      return totals;
    }

    runFinishRewards(wave, mode, activeSeconds) {
      if (mode === 'christmas') return {};
      if (!Number.isFinite(activeSeconds) || activeSeconds < 10) return {};
      const packs = {
        easy: AG.christmasModeLive() ? { credit: 800, gem: 3 } :
          { credit: 800, gem: 3, upgradeCrate: 1, boostBundle: 1 },
        medium: { credit: 1600, gem: 5, upgradeCrate: 2, shipCrate: 1, boostBundle: 2, upgradeBundle: 1 },
        hard: { credit: 3000, gem: 10, upgradeCrate: 2, shipCrate: 2, boostBundle: 3, upgradeBundle: 2 },
        alienSiege: { credit: 3000, gem: 10, upgradeCrate: 3, shipCrate: 3, boostBundle: 4, upgradeBundle: 2 },
        endless: { credit: 3000, gem: 10, upgradeCrate: 2, shipCrate: 2, boostBundle: 3, upgradeBundle: 2 }
      };
      const progress = Math.min(mode === 'endless' ? 1000 : 1, wave / (mode === 'endless' ? 50 : AG.MODES[mode]));
      const timeFactor = Math.min(1, activeSeconds / Math.max(30, wave * 3));
      const scale = MODE_PAYOUT_SCALE[mode] ?? 1;
      return Object.fromEntries(Object.entries(livePayouts(mode)?.finish ?? packs[mode] ?? packs.hard)
        .map(([id, count]) => [id, Math.floor(count * progress * timeFactor * scale)])
        .filter(([, count]) => count > 0));
    }

    waveMilestoneRewards(wave, mode) {
      if (mode === 'alienSiege' && wave <= 30) {
        const through = Math.floor(wave * 5 / 30);
        const previous = Math.floor((wave - 10) * 5 / 30);
        const totals = {};
        const earlier = {};
        for (let mark = 1; mark <= through; mark++) {
          for (const [id, count] of Object.entries(this.waveRewards(mark * 10, .5))) {
            totals[id] = (totals[id] ?? 0) + count;
            if (mark <= previous) earlier[id] = (earlier[id] ?? 0) + count;
          }
        }
        const scale = MODE_PAYOUT_SCALE.alienSiege;
        return Object.fromEntries(Object.entries(totals).map(([id, count]) =>
          [id, Math.floor(count * scale) - Math.floor((earlier[id] ?? 0) * scale)]).filter(([, count]) => count > 0));
      }
      if (wave % 100 !== 0) {
        const scale = mode === 'endless' ? Math.min(3, .5 + wave / 300) : .5;
        const rewards = this.waveRewards(wave, scale);
        if (mode !== 'hard') return rewards;
        return Object.fromEntries(Object.entries(rewards).map(([id, count]) =>
          [id, Math.floor(count * MODE_PAYOUT_SCALE.hard)]).filter(([, count]) => count > 0));
      }
      // The wave-100 milestone scales off a full 50-wave Hard run plus its five milestones.
      const hardTotal = this.waveRewards(50);
      for (let mark = 10; mark <= 50; mark += 10) {
        for (const [id, amount] of Object.entries(this.waveRewards(mark, .5))) hardTotal[id] = (hardTotal[id] ?? 0) + amount;
      }
      const scale = .75 * Math.min(50, wave / 100);
      return Object.fromEntries(Object.entries(hardTotal).map(([id, amount]) => [id, Math.round(amount * scale)]));
    }

    awardWaveMilestone(wave) {
      if (this.run.mode === 'christmas') return this.awardChristmasMilestone(wave);
      const { mode, escaped, deployed } = this.run;
      const rate = deployed ? clamp(1 - escaped / deployed, 0, 1) : 1;
      const queue = (rewards, milestone = false) => this.queueRewards(Object.fromEntries(Object.entries(rewards)
        .map(([id, quantity]) => [id, milestone ? this.milestoneQuantity(id, quantity * rate) : Math.floor(quantity * rate)])
        .filter(([, quantity]) => quantity > 0)), false, false, true);
      if (livePayouts(mode)) {
        this.rollMilestonePool(this.modeMilestonePool(mode, wave), rate, false);
        this.rollMilestonePool(this.seasonalMilestonePool(mode, wave), rate, false);
      } else {
        queue(this.waveMilestoneRewards(wave, this.run.mode), true);
        if (AG.christmasModeLive() && this.run.mode === 'easy' && wave === AG.MODES.easy) {
          this.rollMilestonePool(this.easyFinalePool(), rate, false);
        }
        if (wave % 100 === 0) {
          const scale = .75 * Math.min(50, wave / 100);
          if (this.random() < .5) queue({ enemyCrate: Math.max(1, Math.round(scale)) });
          if (this.random() < .12) queue({ beacon: 1 });
        } else if (this.run.mode === 'endless' && this.random() < .1) queue({ enemyCrate: 1 });
        if (AG.snowSeason(this.now()) && !AG.christmasModeLive()) {
          queue({ snowflake: 27 });
          for (const [id, odds] of Object.entries(AG.CHRISTMAS_DROPS)) {
            if (odds.milestone && this.random() < odds.milestone) queue({ [id]: 1 });
          }
        } else if (AG.snowSeason(this.now())) {
          this.rollMilestonePool(this.seasonalMilestonePool(this.run.mode, wave), rate, false);
          for (const id of ['gingerbread', 'candyCane']) {
            if (this.random() < AG.CHRISTMAS_DROPS[id].milestone) queue({ [id]: 1 });
          }
        }
      }
      if (AG.qolActive(this.now()) && (wave === 10 || wave === 20)) {
        queue({ [this.rewardPick(['wings', 'cannon', 'rocket'])]: wave === 10 ? 1 : 2 });
      }
      this.notify('milestone', 'Wave ' + wave + ' milestone · Rewards earned');
    }

    awardMilestone() {
      const count = this.run.cleared;
      if (count % 5) return;
      const boosts = ['heal', 'rapidFire', 'shield', 'doubleDamage', 'nanites', 'overdrive'];
      const rewards = { [AG.pickBoost(boosts, this.random)]: 3 };
      if (AG.contentActive()) rewards.boostBundle = 1;
      if (count % 10 === 0) {
        const tier = Math.min(5, count / 10);
        Object.assign(rewards, { credit: 500 * tier, gem: 3 * tier, upgradeCrate: tier,
          [this.rewardPick(['wings', 'carbon', 'fusion', 'rail', 'nova', 'booster', 'cannon', 'rocket'])]: Math.min(3, tier) });
        if (AG.contentActive()) rewards.upgradeBundle = 1;
        if (AG.eventActive(this.now())) rewards.alienCell = tier;
      }
      this.queueRewards(rewards, true, true);
      this.notify('milestone', count + ' waves cleared · Rewards earned');
    }

    rewardPick(pool) {
      return pool[Math.floor(this.random() * pool.length)] ?? pool[0];
    }

    pendingRewardQuantity(id, amount) {
      return amount * (id === 'alienCell' ? 3 : 1);
    }

    rewardDivisor() {
      return 1;
    }

    modeRewardPreview(mode, wave, rate = 1) {
      const totals = this.runFinishRewards(wave, mode, wave * 3);
      for (let mark = 10; mark <= wave; mark += 10) {
        for (const [id, count] of Object.entries(this.waveMilestoneRewards(mark, mode))) {
          if (!this.milestoneItemAvailable(id)) continue;
          totals[id] = (totals[id] ?? 0) + this.milestoneQuantity(id, count * rate) * this.milestoneRewardMultiplier(id);
        }
      }
      return Object.fromEntries(Object.entries(totals).map(([id, count]) =>
        [id, Math.floor(this.pendingRewardQuantity(id, count) / this.rewardDivisor(id))])
        .filter(([, count]) => count > 0));
    }

    queueRewards(rewards, reduce = true, milestone = false, filterEvent = milestone) {
      const pending = this.profile.pendingMilestones;
      for (const [id, amount] of Object.entries(rewards)) {
        if (filterEvent && !this.milestoneItemAvailable(id)) continue;
        const adjusted = reduce ? Math.max(1, Math.round(amount * 2 / 3)) : amount;
        const baseQuantity = milestone ? this.milestoneQuantity(id, adjusted) : adjusted;
        const quantity = filterEvent ? baseQuantity * this.milestoneRewardMultiplier(id) : baseQuantity;
        if (quantity <= 0 && milestone) continue;
        pending[id] = Math.min(Number.MAX_SAFE_INTEGER, (pending[id] ?? 0) + this.pendingRewardQuantity(id, quantity));
      }
    }

    rollBonusRewards() {
      const active = AG.eventActive(this.now());
      const rewardRoll = this.random();
      if (rewardRoll < (active ? .05 : .10)) this.queueRewards({ fortress: 1 }, false);
      else if (active && rewardRoll < .075) this.queueRewards({ alienMind: 1 }, false);
      if (this.random() < .03) this.queueRewards({ [this.rewardPick(active ? ['alienSerum', 'singularity'] : ['singularity'])]: 1 }, false);
    }

    awardModeClear() {
      const { mode } = this.run;
      if (mode === 'endless' || this.run.unlimitedTest) return;
      const tier = { easy: 1, medium: 2, hard: 3 }[mode];
      const upgrade = this.rewardPick(tier === 1 ? ['cannon', 'wings', 'rocket'] :
        ['rail', 'fusion', 'nova', 'carbon']);
      const boost = AG.pickBoost(['nanites', 'overdrive', 'doubleDamage'], this.random);
      const rewards = { credit: 4000 * tier, gem: 12 * tier, upgradeCrate: 5 * tier,
        [boost]: 4 * tier, [upgrade]: 2 * tier, shipCrate: [2, 5, 10][tier - 1] };
      if (AG.contentActive()) { rewards.boostBundle = 3 * tier; rewards.upgradeBundle = 2 * tier; }
      if (AG.eventActive(this.now())) rewards.alienCell = tier * 2;
      this.queueRewards(rewards);
    }

    awardEndlessWave() {
      const wave = this.run.wave;
      if (this.run.mode !== 'endless' || wave % 10 !== 0) return;
      const scale = Math.min(1000, 3 ** ((wave - 50) / 50));
      const scaled = amount => Math.max(1, Math.round(amount * scale));
      const upgrade = this.rewardPick(wave >= 100 ? ['nova', 'carbon', 'fusion', 'rail'] : ['rail', 'fusion', 'carbon', 'rocket']);
      const boost = AG.pickBoost(['nanites', 'overdrive', 'shield', 'doubleDamage'], this.random);
      if (!AG.contentActive()) {
        const previous = Math.floor(Math.sqrt(wave / 10));
        const rewards = { credit: wave * 100, gem: previous * 8, upgradeCrate: previous * 4, [boost]: previous * 3, [upgrade]: previous * 2 };
        if (wave % 50 === 0) rewards.shipCrate = previous * 3;
        if (AG.eventActive(this.now())) rewards.alienCell = previous;
        this.queueRewards(rewards, true, true);
        return;
      }
      const rewards = { credit: scaled(5000), gem: scaled(12), upgradeCrate: scaled(4),
        [boost]: scaled(3), [upgrade]: scaled(2), boostBundle: scaled(2), upgradeBundle: scaled(1) };
      if (wave % 50 === 0) rewards.shipCrate = scaled(3);
      if (AG.eventActive(this.now())) rewards.alienCell = scaled(1);
      this.queueRewards(rewards, false, true);
    }

    settleMilestones() {
      const earned = Object.entries(this.profile.pendingMilestones);
      const settled = [];
      this.profile.pendingMilestones = {};
      for (const [id, amount] of earned) {
        if (!AG.canAwardItem(this.profile, id)) {
          this.profile.pendingMilestones[id] = amount;
          continue;
        }
        const room = Number.MAX_SAFE_INTEGER - this.itemCount(id);
        const divisor = this.rewardDivisor(id);
        const payout = Math.floor(amount / divisor);
        const payable = Math.min(payout, room);
        if (payable < payout) this.profile.pendingMilestones[id] = (payout - payable) * divisor;
        if (payable < 1) continue;
        this.addItem(id, payable);
        this.discoverItem(id);
        settled.push([id, payable]);
        if (id === 'alienCore') this.recordAlienQuest('alienCore');
      }
      return settled;
    }

    abandonSavedRun() {
      if (AG.balanceActive() && this.canContinue()) this.queueRewards(this.runFinishRewards(this.profile.checkpoint.wave, this.profile.checkpoint.mode, this.profile.checkpoint.activeSeconds), false);
      this.profile.lastDropRewards = this.profile.checkpoint?.stats?.drops ?? {};
      this.profile.checkpoint = null;
      const rewards = this.settleMilestones();
      if (rewards.length) this.profile.lastRewards = Object.fromEntries(rewards);
      this.save();
      return rewards;
    }

    isDiscovered(type) {
      return this.profile.discoveries.includes(type);
    }

    discoverItem(type, announce = !AG.contentActive() || (AG.balanceActive() && !['playing', 'intermission'].includes(this.state))) {
      if (this.isDiscovered(type)) return false;
      this.profile.discoveries.push(type);
      if (announce) this.notify('discovery', type);
      return true;
    }

    finish(state) {
      const run = this.run;
      if (state === 'quit' && (this.state === 'intermission' || this.resumeState === 'intermission') &&
          run.wave >= this.waveLimit && !run.pending.length && !run.enemies.some(enemy => !enemy.allied)) state = 'victory';
      run.shots = [];
      run.missiles = [];
      run.hostile = [];
      run.allyShots = [];
      if (run.krampus) this.settleKrampus(false, state === 'gameover');
      this.profile.bestScore = Math.max(this.profile.bestScore, run.score);
      this.profile.bestWave = Math.max(this.profile.bestWave, Math.min(LAST_WAVE, run.wave));
      this.profile.modeRecords[run.mode] = Math.max(this.profile.modeRecords[run.mode] ?? 0, run.wave);
      this.profile.checkpoint = null;
      this.releaseInput();
      this.state = state;
      if (state === 'victory' && !run.unlimitedTest && !run.practice && !run.lifetimeWinRecorded && run.mode !== 'endless') {
        this.recordQuest(run.mode + 'Win');
        if (run.mode === 'alienSiege' && run.wave === AG.MODES.alienSiege && this.random() < .5) this.queueRewards({ alienCore: 1 }, false);
        this.recordLifetime('wins');
        run.lifetimeWinRecorded = true;
      }
      if (AG.balanceActive() && !run.practice) this.queueRewards(this.runFinishRewards(run.wave, run.mode, run.activeSeconds), false);
      else if (state === 'victory') this.awardModeClear();
      run.milestoneRewards = this.settleMilestones();
      this.profile.lastRewards = Object.fromEntries(run.milestoneRewards);
      this.profile.lastDropRewards = { ...run.stats.drops };
      this.save();
    }

    gainXp(amount, run = this.run) {
      const pilot = run ?? { level: this.profile.bestPilotLevel, xp: this.profile.pilotXp };
      if (pilot.level >= 50) return 0;
      const previousLevel = pilot.level;
      pilot.xp += amount;
      while (pilot.level < 50 && pilot.xp >= xpForLevel(pilot.level, this.now())) {
        pilot.xp -= xpForLevel(pilot.level, this.now());
        pilot.level++;
        if (run) this.repair(Math.max(15, Math.round(this.maxHull() * .15)), false);
        this.notify('upgrade', pilot.level === SUPPLY_LEVEL ? 'Level 5 · Supplies unlocked' : 'Pilot level ' + pilot.level);
      }
      const gained = pilot.level === 50 ? Math.max(0, amount - pilot.xp) : amount;
      if (pilot.level === 50) pilot.xp = 0;
      if (!run?.practice) {
        this.profile.bestPilotLevel = pilot.level;
        this.profile.pilotXp = pilot.xp;
        if (!run || pilot.level > previousLevel) this.save();
      }
      return gained;
    }

    repair(amount, announce = true, source = 'direct') {
      const { player } = this.run;
      if (player.hp <= 0) return;
      const repaired = Math.min(amount, this.maxHull() - player.hp);
      player.hp += repaired;
      if (repaired > 0 && AG.qolActive(this.now()) && (source === 'direct' || !player.healFlashes?.[source])) {
        if (source !== 'direct') (player.healFlashes ??= {})[source] = true;
        this.notify('heal');
      }
      if (announce) this.notify('reward', repaired ? '+' + repaired + ' hull' : 'Hull already full');
    }

    applyBoost(type, duration = BOOSTS[type].duration) {
      const boost = BOOSTS[type];
      if (boost.shieldHp) {
        this.run.shieldHp[type] = boost.shieldHp;
        this.run.shieldCooldowns[type] = boost.cooldown;
        this.run.boosts[type] = [duration];
        this.notify('upgrade', boost.name + ' activated');
        return;
      }
      if (BOOSTS[type].snowfall) {
        this.startSnowfall();
        this.run.snowCooldown = 60;
      } else if (BOOSTS[type].repair) this.repair(BOOSTS[type].repair);
      else {
        const remaining = (this.run.boosts[type] ?? []).reduce((sum, time) => sum + time, 0);
        this.run.boosts[type] = [remaining + duration];
        this.notify('upgrade', BOOSTS[type].name + ' activated');
      }
    }

    setTestBoost(type, seconds) {
      const state = this.state === 'paused' ? this.resumeState : this.state;
      if (!this.testing || !this.run || this.run.practice || !['playing', 'intermission'].includes(state) ||
          !Object.hasOwn(BOOSTS, type) || !(BOOSTS[type].duration > 0) || !Number.isFinite(seconds) ||
          seconds <= 0 || seconds > Number.MAX_SAFE_INTEGER) return false;
      delete this.run.boosts[type];
      this.applyBoost(type, seconds);
      return true;
    }

    setTestDamage(amount) {
      if (!this.testing || !this.run || (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER))) return false;
      this.run.testDamage = amount;
      return true;
    }

    tickBoosts(dt) {
      const run = this.run;
      const regen = run.boosts.coreRegen?.[0] ?? 0;
      if (regen > 0) this.repair(6 * Math.min(dt, regen), false, 'core');
      const wasBoosted = this.boostCount('snowflake');
      for (const type of ['shield', 'fortress']) {
        run.shieldCooldowns[type] = Math.max(0, (run.shieldCooldowns[type] ?? 0) - dt);
      }
      for (const [type, timers] of Object.entries(this.run.boosts)) {
        const remaining = timers.reduce((sum, time) => sum + time, 0) - dt;
        if (remaining > 1e-8) this.run.boosts[type] = [remaining];
        else {
          delete run.boosts[type];
          if (BOOSTS[type]?.shieldHp) delete run.shieldHp[type];
        }
      }
      if (wasBoosted && !this.boostCount('snowflake')) run.player.hp = Math.min(run.player.hp, this.maxHull());
    }

    boostCount(type) {
      return Number(Boolean(this.run.boosts[type]?.length));
    }

    lootLuck() {
      return 1 + .25 * this.boostCount('gingerbread');
    }

    rollLoot(chance) {
      return this.random() < chance * this.lootLuck();
    }

    snowflakeMultiplier() {
      return (1 + .1 * this.boostCount('snowflake')) * (this.run.hatSnow > 0 ? 1.5 : 1);
    }

    projectileSpeed() {
      return (1 + .3 * this.boostCount('candyCane')) * this.snowflakeMultiplier();
    }

    shotDamage(includeNose = true, includeTestDamage = true) {
      const run = this.run;
      if (includeTestDamage && this.testing && run.testDamage != null) return run.testDamage;
      return Math.min(Number.MAX_SAFE_INTEGER,
        ((run.ufo ? run.ship.ufo.shooter.damage : run.ship.damage) * this.snowmanMultiplier() +
          (includeNose ? this.upgradeEffects().damage : 0)) * this.ufoStatMultiplier() * 2 ** this.boostCount('doubleDamage') * this.snowflakeMultiplier());
    }

    shipLoadout(ship, copy = ship === this.profile.ship ? this.profile.shipCopy : 1) {
      if (!AG.siegeLive(this.now()) || copy === 1) return this.profile.loadouts[ship] ?? {};
      return this.profile.copyLoadouts[ship]?.[copy] ?? {};
    }

    saveShipLoadout(ship, copy, mounts) {
      if (this.isShipLocked(ship)) return false;
      if (!AG.siegeLive(this.now()) || copy === 1) this.profile.loadouts[ship] = mounts;
      else if (Object.keys(mounts).length) (this.profile.copyLoadouts[ship] ??= {})[copy] = mounts;
      else if (this.profile.copyLoadouts[ship]) delete this.profile.copyLoadouts[ship][copy];
    }

    shipInventoryGroups(id) {
      const count = this.shipCount(id);
      const rarity = Object.keys(AG.RARITIES);
      const stackAt = rarity.indexOf(SHIPS[id]?.rarity) >= rarity.indexOf('legendary') ? 16 : 6;
      if (count < stackAt) return Array.from({ length: count }, (_, i) => ({ copy: i + 1, count: 1 }));
      const fitted = Object.keys(this.profile.copyLoadouts[id] ?? {}).map(Number)
        .filter(copy => copy <= count && Object.keys(this.shipLoadout(id, copy)).length);
      if (Object.keys(this.shipLoadout(id, 1)).length) fitted.unshift(1);
      const customized = new Set(fitted);
      const groups = fitted.map(copy => ({ copy, count: 1 }));
      if (fitted.length < count) {
        const equipped = this.profile.ship === id ? this.profile.shipCopy : undefined;
        const favorite = this.profile.favoriteShipCopies.map(key => key.split(':'))
          .find(([ship, copy]) => ship === id && Number(copy) <= count && !customized.has(Number(copy)));
        let copy = equipped && !customized.has(equipped) ? equipped : Number(favorite?.[1]) || 1;
        while (customized.has(copy)) copy++;
        groups.push({ copy, count: count - fitted.length });
      }
      return groups;
    }

    upgradeEffects(ship, mounts = ship ? this.shipLoadout(ship) : this.run?.loadout ?? this.shipLoadout(this.profile.ship)) {
      const effects = { speed: 1, damage: 0, vertical: false, vectors: 0, missile: null, laser: false, lootPull: null, boostRelay: null, smoke: 0, radioactive: false, normalSmoke: false, barrels: 1, barrelDelay: 1, slimeMounts: [] };
      for (const [slot, id] of Object.entries(mounts)) {
        const upgrade = UPGRADES[id];
        effects.speed += upgrade.speed ?? 0;
        effects.damage += upgrade.damage ?? 0;
        effects.vertical ||= Boolean(upgrade.vertical);
        effects.vectors += Number(Boolean(upgrade.vertical));
        effects.missile ||= upgrade.missile ?? null;
        effects.laser ||= Boolean(upgrade.laser);
        if (upgrade.lootPull && upgrade.lootPull.range > (effects.lootPull?.range ?? 0)) effects.lootPull = upgrade.lootPull;
        if (upgrade.boostRelay && (!effects.boostRelay || upgrade.boostRelay.interval < UPGRADES[effects.boostRelay].boostRelay.interval)) {
          effects.boostRelay = id;
        }
        if (upgrade.smoke) {
          effects.smoke++;
          effects.radioactive ||= Boolean(upgrade.radioactive);
          effects.normalSmoke ||= !upgrade.radioactive;
        }
        effects.barrels = Math.max(effects.barrels, upgrade.barrels ?? 1);
        effects.barrelDelay = Math.max(effects.barrelDelay, upgrade.barrelDelay ?? 1);
        if (upgrade.slime) effects.slimeMounts.push(slot);
      }
      return effects;
    }

    mountUpgrade(ship, slot, type, copy = ship === this.profile.ship ? this.profile.shipCopy : 1) {
      if (this.isShipLocked(ship) || !this.profile.unlocked.includes(ship) || !Object.hasOwn(SLOTS, slot) || (type && !AG.itemAvailable(type, this.now()))) return false;
      if (!AG.slotAvailable(SHIPS[ship], slot) || !this.canVisitBase()) return false;
      if (!Number.isSafeInteger(copy) || copy < 1 || copy > this.shipCount(ship)) return false;
      const mounts = { ...this.shipLoadout(ship, copy) };
      if (type) {
        if (UPGRADES[type]?.slot !== SLOTS[slot][0] || !this.profile.upgrades[type]) return false;
        const used = Object.entries(mounts).filter(([key, id]) => key !== slot && id === type).length;
        if (used >= this.profile.upgrades[type]) return false;
        mounts[slot] = type;
      } else {
        delete mounts[slot];
      }
      this.saveShipLoadout(ship, copy, mounts);
      this.save();
      return true;
    }

    itemStock(type) {
      const profile = this.profile;
      if (UPGRADES[type]) return profile.upgrades;
      if (BOOSTS[type]) return profile.boosts;
      if (AG.MATERIALS[type]) return profile.materials;
      if (AG.HATS[type]) return profile.hats;
      if (AG.TRAILS[type]) return profile.trails;
      return profile.crates;
    }

    itemCount(type) {
      if (type === 'credit') return this.profile.credits;
      if (type === 'gem') return this.profile.gems;
      if (SHIPS[type]) return this.shipCount(type);
      return this.itemStock(type)[type] ?? 0;
    }

    addItem(type, amount) {
      if (this.isShipLocked(type)) return false;
      if (!AG.canAwardItem(this.profile, type)) return false;
      const total = this.itemCount(type) + amount;
      const profile = this.profile;
      if (type === 'credit') profile.credits = total;
      else if (type === 'gem') profile.gems = total;
      else if (SHIPS[type]) {
        if (!profile.unlocked.includes(type)) profile.unlocked.push(type);
        profile.copies[type] = total;
      } else this.itemStock(type)[type] = total;
      return true;
    }

    grantItem(type, amount = 1, announceDiscovery, { showLoot = true } = {}) {
      if (type === 'fieldChest' || (type === 'alienChest' && !(this.testing && AG.rewardsLive(this.now()))) || !Object.hasOwn(AG.ITEMS, type) || !AG.itemAvailable(type, this.now()) || !Number.isSafeInteger(amount) || amount < 1 ||
          !Number.isSafeInteger(this.itemCount(type) + amount) || this.run?.practice) return false;
      if (!this.addItem(type, amount)) return false;
      if (type === 'alienEgg' && AG.alienRevampActive(this.now())) this.recordAlienQuest('alienEggs', amount);
      if (type === 'alienCore') this.recordAlienQuest('alienCore');
      this.discoverItem(type, announceDiscovery);
      this.save();
      if (showLoot) this.notify('loot', { type, amount });
      return true;
    }

    merchantLevel(slot) {
      return AG.orbitLive() ? [0, 3, 6, 0][slot] : 0;
    }

    merchantPrice(id) {
      if (id === 'rocketTrail') return AG.TRAILS[id].creditPrice;
      if (AG.orbitLive() && UPGRADES[id]?.rarity === 'godly') return 10000;
      return AG.merchantCatalog(this.now())[id];
    }

    restockUntilGodly() {
      if (!this.canAdminRestock?.() || !this.canVisitBase() || this.run?.practice) return false;
      this.profile.merchant = null;
      this.merchantStock(this.now(), true);
      return true;
    }

    merchantStock(now = this.now(), forceGodly = false) {
      const saved = this.profile.merchant;
      const ids = Object.keys(AG.merchantCatalog(now));
      if (AG.orbitLive()) {
        if (AG.trailsActive(now)) ids.push('rocketTrail');
        const godly = Object.keys(UPGRADES).filter(id => UPGRADES[id].rarity === 'godly');
        if (saved?.until > now && Array.isArray(saved.ids) && Array.isArray(saved.sold) &&
            [3, 4].includes(saved.ids.length) && new Set(saved.ids).size === saved.ids.length &&
            saved.ids.every((id, i) => (i === 3 ? godly : ids).includes(id))) return saved;
        if (ids.includes('rocketTrail') && this.trailWait('rocketTrail')) ids.splice(ids.indexOf('rocketTrail'), 1);
        const offers = [];
        while (offers.length < 3 && ids.length) {
          offers.push(ids.splice(Math.floor(this.random() * ids.length), 1)[0]);
        }
        const tiers = Object.keys(AG.RARITIES);
        offers.sort((a, b) => tiers.indexOf(AG.ITEMS[a].rarity) - tiers.indexOf(AG.ITEMS[b].rarity));
        if (godly.length && ((forceGodly && this.canAdminRestock?.()) || this.random() < .0025)) offers.push(godly[Math.floor(this.random() * godly.length)]);
        this.profile.merchant = { ids: offers, until: now + 300000, sold: [] };
        this.save();
        return this.profile.merchant;
      }
      if (saved?.until > now && Array.isArray(saved.ids) && saved.ids.length === 2 && new Set(saved.ids).size === 2 &&
          saved.ids.every(id => ids.includes(id))) {
        if (!Array.isArray(saved.sold)) saved.sold = [];
        return saved;
      }
      const first = ids.splice(Math.floor(this.random() * ids.length), 1)[0];
      const second = ids[Math.floor(this.random() * ids.length)];
      const stock = { ids: [first, second].sort((a, b) => Object.keys(AG.merchantCatalog(now)).indexOf(a) - Object.keys(AG.merchantCatalog(now)).indexOf(b)),
        until: now + 300000, sold: [] };
      this.profile.merchant = stock;
      this.save();
      return stock;
    }

    merchantRestockPrice(now = this.now()) {
      const saved = this.profile.merchantRestocks;
      const used = saved?.hour === Math.floor(now / 3600000) ? saved.used : 0;
      return used >= 3 ? null : 200 * 2 ** used;
    }

    buyMerchantRestock(quotedPrice) {
      const now = this.now();
      const price = this.merchantRestockPrice(now);
      if (!this.canVisitBase() || this.run?.practice || price === null || price !== quotedPrice || this.credits < price) return false;
      this.profile.credits -= price;
      this.profile.merchantRestocks = { hour: Math.floor(now / 3600000), used: Math.log2(price / 200) + 1 };
      this.profile.merchant = null;
      this.merchantStock(now);
      return true;
    }

    resetMerchant() {
      if (!this.testing) return false;
      this.profile.merchant = null;
      return this.merchantStock();
    }

    itemCooldownsSkipped() {
      return this.testing && this.skipItemCooldowns;
    }

    premiumWait(last, purchases) {
      if (this.itemCooldownsSkipped()) return 0;
      return last ? Math.max(0, last + AG.PREMIUM_PURCHASE_COOLDOWN * 2 ** Math.max(0, purchases - 1) - this.now()) : 0;
    }

    hasAlienToken(now = this.now()) {
      return AG.alienTokenActive(now) && this.profile.alienTokenUntil > now;
    }

    alienTokenFree(key, now = this.now()) {
      return this.hasAlienToken(now) &&
        this.profile.alienTokenClaims[key] !== AG.updateGiftDay(now);
    }

    useAlienToken() {
      const now = this.now();
      if (!AG.alienTokenActive(now) || !this.canVisitBase() || this.run?.practice || !this.itemCount('alienToken')) return false;
      this.profile.materials.alienToken--;
      this.profile.alienTokenUntil = Math.min(8640000000000000, Math.max(now, this.profile.alienTokenUntil) + AG.ALIEN_TOKEN_DURATION);
      this.save();
      return true;
    }

    recordLifetime(key) {
      if (!this.run?.practice) this.profile.lifetime[key] = Math.min(Number.MAX_SAFE_INTEGER, this.profile.lifetime[key] + 1);
    }

    canAccessPremium(now = this.now()) {
      return !AG.economyLive(now) || this.profile.premiumShopAccess;
    }

    shopAccessPrice(key, now = this.now()) {
      return AG.SHOP_ACCESS[key]?.cost * (AG.boxingDaySaleActive(now) ? .75 : 1);
    }

    canBuyShopAccess(key) {
      const info = AG.SHOP_ACCESS[key];
      return Boolean(info && AG.economyLive(this.now()) && this.canVisitBase() && !this.run?.practice &&
        !this.profile[key] && this.profile.bestPilotLevel >= info.level && this.credits >= this.shopAccessPrice(key));
    }

    buyShopAccess(key) {
      if (!this.canBuyShopAccess(key)) return false;
      this.profile.credits -= this.shopAccessPrice(key);
      this.profile[key] = true;
      this.save();
      return true;
    }

    canClaimVipVoucher() {
      return AG.VIP_VOUCHER_CLAIM_ENABLED && this.canVisitBase() && !this.run?.practice && !this.profile.vipVoucherClaimed &&
        this.profile.bestPilotLevel >= AG.VIP_VOUCHER_LEVEL && Number.isSafeInteger(this.itemCount('vipPassVoucher') + 1);
    }

    claimVipVoucher() {
      if (!this.canClaimVipVoucher()) return false;
      this.profile.vipVoucherClaimed = true;
      this.addItem('vipPassVoucher', 1);
      this.discoverItem('vipPassVoucher', false);
      this.save();
      this.notify('loot', { type: 'vipPassVoucher', amount: 1 });
      this.notify('celebration');
      return true;
    }

    vipVoucherAccess() {
      return !this.profile.premiumShopAccess ? 'premiumShopAccess' : !this.profile.vipShopAccess ? 'vipShopAccess' : '';
    }

    useVipVoucher() {
      const key = this.vipVoucherAccess();
      if (!key || !this.canVisitBase() || this.run?.practice || !this.itemCount('vipPassVoucher')) return '';
      this.profile.materials.vipPassVoucher--;
      this.profile[key] = true;
      this.save();
      this.notify('celebration');
      return key;
    }

    discountedGemPrice(price, now = this.now()) {
      const vip = AG.economyLive(now) && this.profile.vipShopAccess;
      const sale = AG.boxingDaySaleActive(now);
      return vip || sale ? Math.ceil(price * (vip ? 1 - AG.VIP_GEM_DISCOUNT : 1) * (sale ? .75 : 1)) : price;
    }

    gemPurchasePrice(key, price) {
      return this.alienTokenFree(key) ? 0 : this.discountedGemPrice(price);
    }

    payGems(key, price) {
      if (price === 0) this.profile.alienTokenClaims[key] = AG.updateGiftDay(this.now());
      this.profile.gems -= price;
      if (price === 0 && AG.qolActive(this.now())) this.notify('celebration');
    }

    selectTrail(id) {
      if (!this.canVisitBase() || (id && (!AG.TRAILS[id] || !AG.trailsActive(this.now()) || !this.itemCount(id)))) return false;
      this.profile.trail = id;
      this.save();
      return true;
    }

    trailWait(id) {
      if (this.alienTokenFree('trail:' + id)) return 0;
      return Math.max(0, (this.profile.trailRestocks[id] ?? 0) - this.now());
    }

    recordTrailPurchase(id) {
      this.profile.trailRestocks[id] = this.now() + 900000;
      return this.grantItem(id);
    }

    premiumTrailPrice(id) {
      return this.gemPurchasePrice('trail:' + id, AG.gemBasePrice(id, AG.TRAILS[id]?.gemPrice, this.now()));
    }

    canBuyPremiumTrail(id) {
      return Boolean(this.canAccessPremium() && AG.TRAILS[id]?.gemPrice && AG.trailsActive(this.now()) && this.canVisitBase() &&
        !this.run?.practice && !this.trailWait(id) && this.profile.gems >= this.premiumTrailPrice(id) && Number.isSafeInteger(this.itemCount(id) + 1));
    }

    buyPremiumTrail(id, quotedPrice = this.premiumTrailPrice(id)) {
      if (!this.canBuyPremiumTrail(id) || quotedPrice !== this.premiumTrailPrice(id)) return false;
      this.payGems('trail:' + id, quotedPrice);
      return this.recordTrailPurchase(id);
    }

    premiumUpgradePrice(id) {
      return this.gemPurchasePrice(id, AG.gemBasePrice(id, UPGRADES[id]?.premium, this.now()) * 2 ** this.profile.boostOverdrivePurchases);
    }

    premiumUpgradeWait() {
      return this.alienTokenFree('boostOverdrive') ? 0 : this.premiumWait(this.profile.boostOverdriveTime, this.profile.boostOverdrivePurchases);
    }

    canBuyPremiumUpgrade(id) {
      const price = this.premiumUpgradePrice(id);
      return Boolean(this.canAccessPremium() && id === 'boostOverdrive' && AG.contentActive() && Number.isSafeInteger(price) && this.canVisitBase() && !this.run?.practice && this.profile.gems >= price &&
        this.premiumUpgradeWait() === 0 && Number.isSafeInteger(this.itemCount(id) + 1));
    }

    buyPremiumUpgrade(id, quotedPrice = this.premiumUpgradePrice(id)) {
      if (!this.canBuyPremiumUpgrade(id) || quotedPrice !== this.premiumUpgradePrice(id)) return false;
      this.payGems(id, quotedPrice);
      this.profile.boostOverdrivePurchases++;
      this.profile.boostOverdriveTime = this.now();
      return this.grantItem(id);
    }

    buyMerchant(id) {
      const isRocketTrail = id === 'rocketTrail';
      const price = this.merchantPrice(id);
      if (!this.canVisitBase() || this.run?.practice || !Number.isInteger(price) || this.credits < price ||
          !Number.isSafeInteger(this.itemCount(id) + 1)) return false;
      if (isRocketTrail && (!AG.trailsActive(this.now()) || this.trailWait(id))) return false;
      if (!isRocketTrail || AG.orbitLive()) {
        const stock = this.merchantStock();
        const slot = stock.ids.indexOf(id);
        if (slot < 0 || this.profile.bestPilotLevel < this.merchantLevel(slot) || stock.sold.includes(id)) return false;
        stock.sold.push(id);
      }
      if (isRocketTrail) {
        this.profile.credits -= price;
        if (this.alienTokenFree('trail:' + id)) this.profile.alienTokenClaims['trail:' + id] = AG.updateGiftDay(this.now());
        return this.recordTrailPurchase(id);
      }
      this.profile.credits -= price;
      return this.grantItem(id);
    }

    setPreset(index, ship, save, copy = ship === this.profile.ship ? this.profile.shipCopy : 1) {
      if (this.isShipLocked(ship) || !this.canVisitBase() || !this.shipCount(ship) || ![0, 1].includes(index)) return false;
      if (!Number.isSafeInteger(copy) || copy < 1 || copy > this.shipCount(ship)) return false;
      if (save) this.profile.presets[index] = { ...this.shipLoadout(ship, copy) };
      else {
        const preset = this.profile.presets[index];
        if (!preset) return false;
        this.saveShipLoadout(ship, copy, AG.fitLoadout(SHIPS[ship], preset, this.profile.upgrades));
      }
      this.save();
      return true;
    }

    boostSlotOpen(index) {
      const level = this.canVisitBase() ? this.profile.bestPilotLevel : (this.run?.level ?? 1);
      return [1, 5, 10][index] <= level;
    }

    updateSmoke(dt, lastX, lastY) {
      const run = this.run;
      const effects = this.upgradeEffects();
      const ninjaSmoke = AG.balanceActive(this.now()) && run.ship.frame === 'enemySmokeNinja';
      const { radioactive } = effects;
      const normalSmoke = effects.normalSmoke || ninjaSmoke;
      const smoke = effects.smoke + Number(ninjaSmoke);
      for (const puff of run.smoke) puff.life -= dt;
      run.smoke = run.smoke.filter(puff => puff.life > 1e-8);
      run.smokeIn -= dt;
      if (smoke && run.smokeIn <= 0) {
        const { x, y } = run.player;
        const movement = Math.hypot(x - lastX, y - lastY);
        const back = movement > 0 ? 16 / movement : 0;
        const scale = [1, 1, 1.25, 1.375][Math.min(smoke, 3)];
        const emit = (radius, poison, damage, duration) => run.smoke.push({
          x: x + (lastX - x) * back, y: movement > 0 ? y + (lastY - y) * back : y + 14,
          life: duration, duration, size: radius, poison, damage
        });
        if (!AG.contentActive()) emit(66, 0, smoke, 5);
        else {
          if (normalSmoke) emit(80 * scale, 0, 6, 5 * scale);
          if (radioactive) emit(70 * scale, 5 * scale, 12, 5 * scale);
        }
        run.smokeIn = AG.contentActive() ? .15 : .1;
      }
      if (!smoke && !run.smoke.length) return;
      for (let i = run.enemies.length - 1; i >= 0; i--) {
        const enemy = run.enemies[i];
        if (enemy.allied) continue;
        let smokeDamage = 0;
        let poisonedNow = false;
        enemy.poisonTime = Math.max(0, (enemy.poisonTime ?? 0) - dt);
        for (const puff of run.smoke) {
          if (!touches(enemy, puff)) continue;
          if (puff.poison) {
            enemy.poisonTime = Math.max(enemy.poisonTime, puff.poison);
            enemy.poisonDamage = Math.max(enemy.poisonDamage ?? 0, puff.damage);
            poisonedNow = true;
          } else smokeDamage = puff.damage;
          if ((!normalSmoke || smokeDamage) && (!radioactive || poisonedNow)) break;
        }
        if (enemy.poisonTime > 1e-8) {
          enemy.poisonExposure = (enemy.poisonExposure ?? 0) + dt;
          if (enemy.poisonExposure + 1e-8 >= .5) {
            enemy.poisonExposure -= .5;
            this.hitEnemy(i, enemy.poisonDamage || 12, 'poison');
            if (enemy.hp <= 0) continue;
          }
        } else {
          enemy.poisonExposure = 0;
          enemy.poisonDamage = 0;
        }
        if (!smokeDamage) continue;
        enemy.smokeExposure = (enemy.smokeExposure ?? 0) + dt;
        if (enemy.smokeExposure + 1e-8 >= .5) {
          enemy.smokeExposure -= .5;
          this.hitEnemy(i, smokeDamage, 'smoke');
        }
      }
    }

    spreadEnemySmoke(enemy) {
      const { enemySmoke } = this.run;
      enemySmoke.push({ owner: enemy, x: enemy.x, y: enemy.y, size: 98, life: 4 });
      for (let i = 0; i < 9; i++) {
        enemySmoke.push({ owner: enemy, x: (i % 3 + .5) * WIDTH / 3 + (this.random() - .5) * 80,
          y: (Math.floor(i / 3) + .5) * HEIGHT / 3 + (this.random() - .5) * 65,
          size: 92 + this.random() * 30, life: 4 });
      }
      if (enemySmoke.length > 60) enemySmoke.splice(0, enemySmoke.length - 60);
      this.notify('wave', 'Smoke Ninja · Hazardous smoke');
    }

    updateEnemySmoke(dt) {
      const run = this.run;
      const exposed = run.enemySmoke.some(puff => !puff.owner?.frozen && !puff.owner?.allied);
      for (const puff of run.enemySmoke) puff.life -= dt;
      run.enemySmoke = run.enemySmoke.filter(puff => puff.life > 1e-8);
      run.smokeDamageIn = Math.max(0, run.smokeDamageIn - dt);
      if (!exposed) {
        run.smokeDamageIn = .5;
        return;
      }
      if (run.smokeDamageIn > 1e-8) return;
      run.smokeDamageIn = .5;
      this.hurt(2, 'Smoke Ninja smoke', { damageOverTime: true });
    }

    grantTestLevel() {
      if (!this.testing || this.run?.practice) return false;
      const level = this.run?.level ?? this.profile.bestPilotLevel;
      if (level >= 50) return false;
      if (this.run) this.gainXp(xpForLevel(level, this.now()) - this.run.xp);
      else {
        this.profile.bestPilotLevel++;
        this.profile.pilotXp = 0;
      }
      return true;
    }

    adjustBoostReserve(type, amount, id = 'boostRelay') {
      if (!Object.hasOwn(BOOSTS, type) || !Number.isSafeInteger(amount) || amount === 0 || this.run?.practice || (amount > 0 && !AG.isRelayBoost(type))) return false;
      const limits = UPGRADES[id]?.boostRelay;
      if (!limits || !this.canVisitBase() || !this.itemCount(id)) return false;
      const { boosts, boostReserves } = this.profile;
      const boostReserve = boostReserves[id];
      const stored = boostReserve[type] ?? 0;
      const available = boosts[type] ?? 0;
      if (amount > 0 && (!available || stored >= limits.capacity || (!stored && Object.keys(boostReserve).length >= limits.types))) return false;
      const transfer = amount > 0 ? Math.min(amount, available, limits.capacity - stored) :
        -Math.min(-amount, stored, Number.MAX_SAFE_INTEGER - available);
      if (!transfer) return false;
      if (stored + transfer === 0) delete boostReserve[type];
      else boostReserve[type] = stored + transfer;
      boosts[type] = available - transfer;
      this.save();
      return true;
    }

    loadAllBoosts(id) {
      const limits = UPGRADES[id]?.boostRelay;
      if (!limits || !this.canVisitBase() || !this.itemCount(id)) return false;
      const { boosts, boostReserves } = this.profile;
      const reserve = boostReserves[id];
      const types = new Set(Object.keys(reserve));
      let added = 0;
      for (const type of [...new Set([...types, ...Object.keys(BOOSTS)])]) {
        if (!boosts[type] || !AG.isRelayBoost(type) || (!types.has(type) && types.size >= limits.types)) continue;
        const transfer = Math.min(boosts[type], limits.capacity - (reserve[type] ?? 0));
        if (transfer <= 0) continue;
        types.add(type);
        reserve[type] = (reserve[type] ?? 0) + transfer;
        boosts[type] -= transfer;
        added += transfer;
      }
      if (added) this.save();
      return added;
    }

    toggleBoostRelay() {
      if (!this.run || this.run.practice || !['playing', 'intermission'].includes(this.state) ||
          !this.upgradeEffects().boostRelay) return false;
      this.run.boostCycleOn = !this.run.boostCycleOn;
      return true;
    }

    updateBoostRelay(dt) {
      const run = this.run;
      run.boostCycleDelay = Math.max(0, run.boostCycleDelay - dt);
      if (!run.boostCycleOn || run.boostCycleDelay > 1e-8 || run.practice) return;
      const id = this.upgradeEffects().boostRelay;
      if (!id) return;
      const { interval } = UPGRADES[id].boostRelay;
      if (interval && !run.enemies.some(enemy => !enemy.allied && enemy.y > 0)) return;
      const reserve = this.profile.boostReserves[id];
      const maxHull = this.maxHull();
      let used = false;
      for (const [type, count] of Object.entries(reserve)) {
        const boost = BOOSTS[type];
        const shield = type === 'shield' || type === 'fortress';
        if (!AG.isRelayBoost(type) || (interval && shield && run.shieldCooldowns[type] > 1e-8)) continue;
        if (boost.repair ? maxHull - run.player.hp < Math.min(boost.repair, maxHull / 2) :
            this.boostCount(type) || (interval && shield && (this.boostCount('shield') || this.boostCount('fortress')))) continue;
        if (count === 1) delete reserve[type];
        else reserve[type]--;
        this.applyBoost(type);
        used = true;
        run.boostCycleDelay = interval;
        if (interval) break;
      }
      if (used) this.save();
    }

    flightSlotItem(index) {
      if (!this.run?.ufo) return this.profile.boostSlots[index];
      return AG.christmasModeLive() && index === 0 && this.profile.boostSlots.includes('goldenTrident') ? 'goldenTrident' : '';
    }

    equippedHat() {
      if (AG.cosmeticsPreview && this.testing && this.run?.previewHat) return this.run.previewHat;
      return AG.cosmeticsLive(this.now()) && this.profile.hats[this.profile.hat] ? this.profile.hat : '';
    }

    selectHat(id) {
      if (!this.canVisitBase() || !AG.cosmeticsLive(this.now()) ||
          (id && (!Object.hasOwn(AG.HATS, id) || !this.itemCount(id)))) return false;
      this.profile.hat = id;
      this.save();
      return true;
    }

    claimPaperCrown() {
      if (!this.canVisitBase() || !AG.cosmeticsLive(this.now()) || this.profile.bestPilotLevel < 5 ||
          this.itemCount('paperCrown')) return false;
      return this.grantItem('paperCrown', 1, true);
    }

    canUseBoost(type) {
      if (type === 'slime') return AG.cosmeticsLive(this.now()) && this.state === 'playing' &&
        this.run.player.hp > 0 && !this.run.practice && this.itemCount(type) > 0 && !(this.run.slimeItemCooldown > 0);
      if (this.run?.ufo && !this.canVisitBase() && (type !== 'goldenTrident' || !this.flightSlotItem(0))) return false;
      if (type === 'alienSerum' || type === 'energyCore' || type === 'snowflake') {
        const run = this.run;
        if (!run || run.practice || run.player.hp <= 0 || !this.itemCount(type)) return false;
        return type === 'alienSerum' ? this.state === 'playing' && (this.itemCooldownsSkipped() || !(run.serumCooldown > 0)) :
          ['playing', 'intermission'].includes(this.state);
      }
      return Boolean(BOOSTS[type] && this.run && !this.run.practice && ['playing', 'intermission'].includes(this.state) && this.run.player.hp > 0 && this.profile.boosts[type] &&
        (this.itemCooldownsSkipped() || !(this.run.shieldCooldowns[type] > 1e-8)) &&
        (!BOOSTS[type].repair || this.run.player.hp < this.maxHull()) &&
        (!BOOSTS[type].snowfall || (AG.snowSeason(this.now()) && (this.itemCooldownsSkipped() || this.run.snowCooldown <= 0) && this.run.snowfall <= 0)) &&
        (!BOOSTS[type].coreWeapon || this.canFireCoreWeapon()));
    }

    useBoost(type) {
      if (!this.canUseBoost(type)) return false;
      if (type === 'slime') {
        const run = this.run;
        run.slimeShots.push({ x: run.player.x, y: run.player.y - 13, size: 8, activeSlime: true });
        run.slimeItemCooldown = 8;
        this.profile.materials.slime--;
        this.save();
        return true;
      }
      if (type === 'alienSerum') {
        this.run.serumAim = !this.run.serumAim;
        this.notify('upgrade', this.run.serumAim ? 'Select an enemy to use Alien Mind Serum' : 'Alien Mind Serum cancelled');
        return true;
      }
      if (type === 'energyCore' || type === 'snowflake') {
        this.profile.materials[type]--;
        const effect = type === 'energyCore' ? 'coreRegen' : 'snowflake';
        const hull = this.maxHull();
        this.run.boosts[effect] = [(this.run.boosts[effect]?.[0] ?? 0) + (type === 'energyCore' ? 15 : 8)];
        if (type === 'energyCore') {
          if (this.run.player.healFlashes) this.run.player.healFlashes.core = false;
          if (!this.run.sleighDraining) {
            this.run.energy = this.run.energyCap;
            this.tryEnergyOverdrive();
          }
        } else this.repair(this.maxHull() - hull, false);
        this.recordQuest('boosts');
        this.save();
        return true;
      }
      this.profile.boosts[type]--;
      if (BOOSTS[type].coreWeapon) this.fireCoreWeapon();
      else this.applyBoost(type);
      this.recordQuest('boosts');
      this.save();
      return true;
    }

    cratePurchasePrice(type, count, now = this.now()) {
      if (CRATES[type]?.price && AG.CRATE_BUY_AMOUNTS.includes(count) && this.alienTokenFree('crate:' + type + ':' + count, now)) return 0;
      const price = AG.crateUnitPrice(type, now);
      const discount = type === 'enemyCrate' && AG.CRATE_BUY_AMOUNTS.includes(count) && AG.enemyCrateDealActive(now);
      return this.discountedGemPrice(count * price * (discount ? .75 : 1), now);
    }

    canBuyCrates(type, count, now = this.now()) {
      if (type !== AG.featuredCrate(now) || !this.canAccessPremium(now) || !CRATES[type]?.price || !AG.itemAvailable(type, now) || !this.canVisitBase() || this.run?.practice ||
          !Number.isSafeInteger(count) || count < 1 ||
          (!this.canBuyCustomCrateAmount && !AG.CRATE_BUY_AMOUNTS.includes(count))) return false;
      return Number.isSafeInteger(this.itemCount(type) + count) && this.cratePurchasePrice(type, count, now) <= this.profile.gems;
    }

    cratePurchaseLimit(type) {
      if (type !== AG.featuredCrate(this.now()) || !this.canAccessPremium() || !CRATES[type]?.price || !AG.itemAvailable(type, this.now()) || !this.canVisitBase()) return 0;
      const regularLimit = Math.min(Math.floor(this.profile.gems / this.discountedGemPrice(AG.crateUnitPrice(type, this.now()))),
        Number.MAX_SAFE_INTEGER - this.itemCount(type));
      return Math.max(regularLimit, ...AG.CRATE_BUY_AMOUNTS.filter(count => this.canBuyCrates(type, count)));
    }

    get canBuyCustomCrateAmount() {
      return !AG.contentActive() || this.testing || this.adminUnlocked;
    }

    buyCrates(type, count, quotedPrice = this.cratePurchasePrice(type, count)) {
      const now = this.now();
      if (!this.canBuyCrates(type, count, now) || this.cratePurchasePrice(type, count, now) !== quotedPrice) return false;
      this.payGems('crate:' + type + ':' + count, quotedPrice);
      return this.grantItem(type, count);
    }

    canBuyIntroShipCrate(now = this.now()) {
      return AG.featuredCrate(now) === 'shipCrate' && this.canAccessPremium(now) && AG.launchDealsActive(now) && !this.alienTokenFree('crate:shipCrate:1', now) && !this.profile.shipCrateOfferUsed && this.canVisitBase() &&
        !this.run?.practice && this.profile.gems >= AG.SHIP_CRATE_OFFER_PRICE &&
        Number.isSafeInteger(this.itemCount('shipCrate') + 1);
    }

    buyIntroShipCrate() {
      if (!this.canBuyIntroShipCrate()) return false;
      this.profile.shipCrateOfferUsed = true;
      this.profile.gems -= AG.SHIP_CRATE_OFFER_PRICE;
      return this.grantItem('shipCrate');
    }

    updateGiftProgress(now = this.now()) {
      const day = AG.updateGiftDay(now);
      if (this.profile.updateGifts.day !== day || (!this.profile.updateGifts.claimed && !this.profile.updateGifts.nextAt)) {
        this.profile.updateGifts = { version: 3, day, claimed: 0, nextAt: now + AG.UPDATE_GIFTS[0].wait };
        this.save();
      }
      return this.profile.updateGifts;
    }

    giftWaitSeconds(claimed, nextAt, now = this.now()) {
      if (this.hasAlienToken(now) && (AG.rewardsLive(now) || claimed > 0)) return 0;
      if (!claimed && AG.economyLive(now) && this.profile.vipShopAccess) return 0;
      return Math.max(0, Math.ceil((nextAt - now) / 1000));
    }

    claimUpdateGift() {
      const now = this.now();
      if (!this.canAccessPremium(now) || !AG.contentActive(now) || !this.canVisitBase()) return false;
      const progress = this.updateGiftProgress(now);
      const gift = AG.UPDATE_GIFTS[progress.claimed];
      if (!gift || this.giftWaitSeconds(progress.claimed, progress.nextAt, now)) return false;
      const rewards = Object.entries(gift.rewards);
      if (rewards.some(([id, count]) => !Number.isSafeInteger(this.itemCount(id) + count))) return false;
      progress.claimed++;
      progress.nextAt = now + (AG.UPDATE_GIFTS[progress.claimed]?.wait ?? 0);
      for (const [id, count] of rewards) this.addItem(id, count);
      for (const [id] of rewards) this.discoverItem(id);
      this.save();
      for (const [type, amount] of rewards) this.notify('loot', { type, amount });
      if (AG.qolActive(now)) this.notify('celebration');
      return true;
    }

    crateBatchLimit() {
      return this.testing || this.adminUnlocked ? 1000000000000 : 10;
    }

    openBundle(type, count = 1) {
      const spec = CRATES[type];
      if (!AG.itemAvailable(type, this.now()) || !(spec?.bundle || spec?.gift || spec?.stocking || spec?.egg || spec?.sealedChest && AG.alienRevampActive(this.now())) || !this.canVisitBase() || this.run?.practice ||
          !Number.isSafeInteger(count) || count < 1 || count > this.crateBatchLimit() || count > this.itemCount(type)) return false;
      const egg = spec.egg && AG.alienEggTotals(spec.egg, count, this.random);
      const rewards = egg ? egg.rewards : spec.sealedChest ? AG.sealedAlienChestTotals(count, this.random, this.now()) :
        spec.gift ? AG.jollyGiftTotals(count, this.random, this.profile, this.now()) :
          spec.stocking ? AG.stockingTotals(count, this.random) : AG.bundleTotals(spec, count, this.random);
      if (Object.entries(rewards).some(([id, amount]) => !Number.isSafeInteger(this.itemCount(id) + amount))) return false;
      this.profile.crates[type] -= count;
      for (const [id, amount] of Object.entries(rewards)) {
        if (id.startsWith('giftAlien:')) {
          const ship = this.addAlien(SHIPS[id.slice('giftAlien:'.length)]);
          delete rewards[id];
          rewards[ship] = amount;
        }
      }
      for (const [id, amount] of Object.entries(rewards)) {
        this.addItem(id, amount);
        if (id === 'alienEgg' && AG.alienRevampActive(this.now())) this.recordAlienQuest('alienEggs', amount);
        if (id === 'alienCore') this.recordAlienQuest('alienCore');
        this.discoverItem(id);
        this.notify('loot', { type: id, amount });
      }
      if (egg?.pilotXp) {
        const gained = this.gainXp(egg.pilotXp, null);
        if (gained) rewards.pilotXp = gained;
      }
      this.save();
      return rewards;
    }

    openCrates(type, count) {
      const crate = CRATES[type];
      const profile = this.profile;
      const now = this.now();
      if (!crate?.outcomes || !AG.itemAvailable(type, now) || !this.canVisitBase() || !Number.isSafeInteger(count) || count < 1 || this.run?.practice ||
          count > this.crateBatchLimit() || count > (profile.crates[type] ?? 0)) return false;

      const totals = AG.crateTotals(AG.liveCrate(type, now), count, this.random);
      const rarityOrder = Object.keys(AG.RARITIES);
      const rank = id => rarityOrder.indexOf(AG.ITEMS[id].rarity ?? 'common');
      const rewards = [...totals].sort(([a], [b]) => rank(b) - rank(a))
        .map(([type, amount]) => ({ type, amount }));
      if (rewards.some(({ type, amount }) => !Number.isSafeInteger(this.itemCount(type) + amount))) return false;

      profile.crates[type] -= count;
      for (const reward of rewards) {
        this.addItem(reward.type, reward.amount);
        reward.discovered = this.discoverItem(reward.type, false);
      }
      this.save();
      return { count, featured: rewards[0], rewards };
    }

    canBuy(type) {
      const run = this.run;
      return Boolean(SUPPLIES[type] && this.state === 'intermission' && !run.practice && run.level >= SUPPLY_LEVEL &&
        this.credits >= SUPPLIES[type].price && (type !== 'heal' || run.player.hp < this.maxHull()));
    }

    buy(type) {
      if (!this.canBuy(type)) return false;
      this.profile.credits -= SUPPLIES[type].price;
      this.applyBoost(type);
      this.save();
      this.notify('loot', { type, amount: 1 });
      return true;
    }

    canVisitBase() {
      return ['home', 'gameover', 'victory', 'quit'].includes(this.state);
    }

    canUnlockShip(id) {
      const price = AG.creditShipPrice(id);
      return this.canVisitBase() && AG.itemAvailable(id, this.now()) && Object.hasOwn(SHIPS, id) &&
        Number.isFinite(price) && !this.shipCount(id) && this.credits >= price;
    }

    unlockShip(id) {
      if (!this.canUnlockShip(id)) return false;
      this.profile.credits -= AG.creditShipPrice(id);
      return this.grantItem(id);
    }

    canUnlockFlagship(id) {
      const price = this.flagshipPrice(id);
      return this.canAccessPremium() && (id === 'supernova' && AG.SUPERNOVA_SHOP_LISTED) && this.canVisitBase() && !this.run?.practice && Number.isSafeInteger(price) &&
        this.profile.gems >= price && this.flagshipWait() === 0 && Number.isSafeInteger(this.shipCount(id) + 1);
    }

    unlockFlagship(id, quotedPrice = this.flagshipPrice(id)) {
      if (!this.canUnlockFlagship(id) || quotedPrice !== this.flagshipPrice(id)) return false;
      this.payGems(id, quotedPrice);
      const copies = this.shipCount(id);
      if (!copies) this.profile.unlocked.push(id);
      this.profile.copies[id] = copies + 1;
      this.profile.flagshipPurchases++;
      this.profile.flagshipTime = this.now();
      this.discoverItem(id);
      this.save();
      this.notify('loot', { type: id, amount: 1 });
      return true;
    }

    equip(id, copy = 1) {
      if (this.isShipLocked(id)) return false;
      if (!this.canVisitBase() || !this.profile.unlocked.includes(id) || !Number.isSafeInteger(copy) ||
          copy < 1 || copy > this.shipCount(id)) return false;
      this.profile.ship = id;
      this.profile.shipCopy = copy;
      this.save();
      return true;
    }

    spawn(type, extra = false, source = this.run) {
      const run = this.run;
      const spec = ENEMIES[type];
      const boss = BOSSES[type];
      const margin = spec.size + 24;
      const lane = source.spawned % 10;
      let x = boss ? WIDTH / 2 : clamp(90 + lane * 80 + (this.random() - 0.5) * 100, margin, WIDTH - margin);
      const formation = boss || type === 'blinker' || extra || run.practice || source.wave < 12 ? '' :
        source.wave >= 32 && source.spawned % 12 < 4 ? 'diagonal' :
        source.wave >= 22 && source.spawned % 10 < 4 ? 'cluster' :
        source.spawned % 8 < 2 ? 'pair' : '';
      if (formation === 'diagonal') x = 240 + source.spawned % 12 * 110;
      if (formation === 'cluster') x = WIDTH / 2 + (source.spawned % 10 - 1.5) * 34;
      if (formation === 'pair') x = WIDTH / 2 + (source.spawned % 8 ? 45 : -45);
      const alienated = run.mode === 'alienSiege';
      const scale = alienated ? 1.1 : 1;
      let hp = type === 'alienKing' ? spec.hp : boss ? Math.round(spec.hp * source.diff.bossHealth * scale) : Math.ceil(spec.hp * source.diff.health * scale);
      // Apply the multiplier after rounding the wave-scaled health.
      if (type === 'krampus') hp *= 4;
      run.enemies.push({
        type, alienated, x, origin: x, y: -spec.size, size: spec.size, hp, maxHp: hp,
        speed: source.diff.speed * scale * (formation ? .91 : spec.speed ?? 0), lane: (source.spawned + 2) % 5, fireIn: type === 'blinker' ? 0 : 1 + this.random() * source.diff.fire,
        fireDelay: source.diff.fire / scale, damageScale: source.diff.damage * scale, smokeIn: 0, age: 0, bornWave: source.wave, waveEnemyCount: source.total, flash: 0, volley: 0, formation,
        escort: Boolean(boss && (source.spawned !== 0 || extra))
      });
      if (type === 'krampus' && !run.practice) {
        run.krampus = run.enemies.at(-1);
        run.krampus.stolen = 0;
      }
      run.deployed = (run.deployed ?? 0) + 1;
      if (extra) source.total++;
      source.spawned++;
    }

    activateBlinker() {
      const run = this.run;
      if (this.state !== 'playing' || run?.ship.frame !== 'enemyBlinker' || !AG.blinkerLive(this.now()) ||
          run.player.hp <= 0 || run.blinkCooldown > 0 || run.blinkLeft > 0 ||
          !(run.energyCap > 0 && run.energy + 1e-8 >= run.energyCap * .6)) return false;
      run.blinkLeft = 3;
      run.blinkCooldown = 15;
      this.notify('upgrade', 'Stealth activated');
      return true;
    }

    tickBlinker(dt) {
      const run = this.run;
      if (run.blinkLeft > 0) run.blinkLeft = run.blinkLeft <= dt + 1e-8 ? 0 : run.blinkLeft - dt;
      if (run.blinkCooldown > 0) run.blinkCooldown = run.blinkCooldown <= dt + 1e-8 ? 0 : run.blinkCooldown - dt;
    }

    movePlayer(dt) {
      const player = this.run.player;
      player.invulnerable -= dt;
      const effects = this.upgradeEffects();
      const speed = this.run.ship.speed * this.ufoStatMultiplier() * this.snowmanMultiplier() * effects.speed * (1 + .4 * this.overdriveStacks()) * this.snowflakeMultiplier() * (this.laserActive() ? .45 : 1);
      const vertical = effects.vertical;
      const verticalBoost = 1 + Math.max(0, effects.vectors - 1) * .2;
      let x = 0;
      let y = 0;
      for (const key of this.keys) {
        if (!MOVE[key]) continue;
        x += MOVE[key][0];
        if (vertical) y += MOVE[key][1];
      }
      if (this.pointer && !x && !y) {
        x = this.pointer.x - player.x;
        y = vertical ? this.pointer.y - player.y : 0;
        const distance = Math.hypot(x, y);
        const step = distance > 0 ? Math.min(1, speed * dt / distance) : 0;
        player.x += x * step;
        player.y += Math.sign(y) * Math.min(Math.abs(y), Math.abs(y * step * verticalBoost));
      } else {
        const length = Math.max(1, Math.hypot(x, y));
        player.x += x / length * speed * dt;
        player.y += y / length * speed * dt * verticalBoost;
      }
      player.x = clamp(player.x, 25, WIDTH - 25);
      player.y = clamp(player.y, 108, HEIGHT - 24);
    }

    update(dt) {
      if (!['playing', 'intermission'].includes(this.state)) return;
      const run = this.run;
      const beamDt = dt;
      if (this.ultraSlowMotion()) dt *= .5;
      this.tickBlinker(dt);
      this.updateSnowfall(dt);
      this.updateHatSnowfall(dt);
      if (run.slimeItemCooldown > 0) run.slimeItemCooldown = Math.max(0, run.slimeItemCooldown - dt);
      run.tridentCooldown = Math.max(0, (run.tridentCooldown ?? 0) - dt);
      if (run.coreBeam) run.coreBeam.life = Math.max(0, run.coreBeam.life - dt);
      run.aegisCooldown = Math.max(0, run.aegisCooldown - dt);
      const { x, y } = run.player;
      if (this.testing && this.skipShipCooldowns && AG.orbitLive()) {
        run.aegisCooldown = run.mindCooldown = 0;
        if (run.ufo) Object.assign(run.ufo, {
          plasmaCooldown: 0, laserCooldown: 0, shieldCooldown: 0,
          tractorCooldown: 0, shieldRearm: 0, shieldSinceFill: 30
        });
      }
      if (!run.ufo?.waveBeam || !AG.orbitLive()) this.movePlayer(dt);
      if (!(run.ufo?.shield > 0)) this.updateSmoke(dt, x, y);
      if (!run.ufo?.waveBeam?.ultra) this.updateEnergy(dt);
      const barrageWasFiring = Boolean(run.barrage);
      this.updateBarrage(dt);
      this.updateSleigh(dt);
      this.updateSlime(dt);
      this.updateAsteroids(dt);
      const firingBeam = Boolean(run.ufo?.waveBeam);
      this.updateUfo(dt, beamDt);
      this.tickBoosts(dt);
      const playerHealth = run.player;
      const regenDelay = run.ufo?.shield > 0 ? 0 : (playerHealth.regenDelay ?? 5);
      playerHealth.regenDelay = Math.max(0, regenDelay - dt);
      if (regenDelay < dt) this.repair(this.maxHull() * .01 * (dt - regenDelay), false, 'passive');
      this.updateBoostRelay(dt);
      if (run.ufo?.waveBeam && (!run.ufo.waveBeam.ultra || run.ufo.waveBeam.shock)) {
        // Hold the wave in place so no enemy escapes or skips the explosion.
        this.collectDrops(dt);
        if (run.player.hp <= 0) this.finish('gameover');
        return;
      }
      const instaSkip = !firingBeam && this.updateTestInstaSkip(dt);
      if (this.state === 'intermission') {
        const waitingForCore = run.wave === 50 && run.drops.some(drop => drop.type === 'energyCore');
        if (run.wave < this.waveLimit && !waitingForCore) {
          this.updateEnemySmoke(dt);
          if (run.player.hp <= 0) { this.finish('gameover'); return; }
        }
        for (let i = run.enemies.length - 1; i >= 0; i--) {
          if (run.enemies[i].allied && !this.actAsAlly(run.enemies[i], dt, true)) run.enemies.splice(i, 1);
        }
        if (run.asteroidField || run.asteroids.length) this.firePrimary(dt, barrageWasFiring);
        this.updatePlayerShots(dt);
        this.updateMissiles(dt);
        this.updateLaser(dt);
        this.collectDrops(dt);
        run.breakTime -= dt;
        const waitingForLoot = run.drops.some(drop => (run.wave === 50 && drop.type === 'energyCore') ||
          (run.wave >= this.waveLimit && (drop.waveBeamLoot || drop.chestReward || drop.type === 'fieldChest' || drop.type === 'alienChest')));
        const waitingForEvents = run.wave >= this.waveLimit &&
          (run.asteroidDelay != null || run.asteroidField || run.asteroids.length > 0 || run.snowfall > 0);
        if (run.breakTime <= 0 && !waitingForLoot && !waitingForEvents && !instaSkip) {
          if (run.wave >= this.waveLimit) this.finish('victory');
          else this.beginWave(run.wave + 1);
        }
        return;
      }

      run.activeSeconds += dt;
      if (!instaSkip) this.updateWaveSpawns(dt);

      const { player } = run;
      this.firePrimary(dt, barrageWasFiring);

      if (!this.laserActive() && !(run.ufo?.shield > 0)) {
        this.launchMissile(dt);
        this.launchSlime(dt);
      }
      this.updateAlien(dt);
      this.moveEnemies(dt);
      this.updateEnemySmoke(dt);
      this.updateLaser(dt);
      this.updateProjectiles(dt);
      this.updateMissiles(dt);
      this.collectDrops(dt);
      if (player.hp <= 0) {
        if (run.practice) this.fillPractice(run.practice);
        else this.finish('gameover');
      } else if (!run.ufo?.waveBeam && !(instaSkip && run.wave < this.waveLimit) &&
          !run.pending.length && !run.carryWaves.length && !run.enemies.some(enemy => !enemy.allied)) {
        if (run.practice) this.fillPractice(run.practice);
        else this.finishWave();
      }
    }

    updateWaveSpawns(dt) {
      const run = this.run;
      run.spawnIn = Math.max(0, run.spawnIn - dt);
      if (run.wave === 50 && run.pending.length && run.spawnIn === 0) {
        this.spawnPendingTogether();
      } else if (run.pending.length && run.spawnIn === 0) {
        const bossBatch = !!BOSSES[run.pending[0]];
        const limit = bossBatch ? run.diff.bossPack : run.diff.pack;
        let activeBosses = bossBatch ? run.enemies.filter(enemy => !enemy.allied && BOSSES[enemy.type]).length : 0;
        for (let i = 0; i < limit && run.pending.length; i++) {
          const type = run.pending[0];
          if (Boolean(BOSSES[type]) !== bossBatch || (bossBatch && activeBosses >= run.diff.bossCap)) break;
          run.pending.shift();
          this.spawn(type);
          if (bossBatch) activeBosses++;
        }
        run.spawnIn = bossBatch ? run.diff.bossSpawn : run.diff.spawn;
      }
      for (const prior of run.carryWaves) {
        prior.spawnIn = Math.max(0, prior.spawnIn - dt);
        if (prior.spawnIn > 0) continue;
        for (let i = 0; i < prior.diff.pack && prior.pending.length; i++) this.spawn(prior.pending.shift(), false, prior);
        prior.spawnIn = prior.diff.spawn;
      }
      run.carryWaves = run.carryWaves.filter(prior => prior.pending.length);
      if (this.profile.auto && this.canSkip() && (AG.combatLive(this.now()) || run.spawned / run.total >= AUTO_SKIP_AT)) this.skip();
    }

    primaryProjectileCount(fittedBarrels) {
      const cacheBarrels = ['quickload', 'salvoAmmo'].reduce((total, id) =>
        total + (this.boostCount(id) ? BOOSTS[id].barrels : 0), 0);
      return cacheBarrels + (cacheBarrels > 0 && fittedBarrels === 1 ? 0 : fittedBarrels);
    }

    fireIntervalMultiplier() {
      return .55 ** this.boostCount('rapidFire') * .68 ** this.overdriveStacks();
    }

    firePrimary(dt, barrageWasFiring) {
      const run = this.run;
      if (run.ufo) { this.fireUfoPrimary(dt); return; }
      const { player, ship } = run;
      player.fireIn -= dt;
      if (player.fireIn <= 0 && !barrageWasFiring && !run.barrage && !this.laserActive()) {
        const damage = this.shotDamage();
        const { barrels: fittedBarrels, barrelDelay: upgradeBarrelDelay } = this.upgradeEffects();
        const barrels = this.primaryProjectileCount(fittedBarrels);
        const enemyRounds = AG.balanceActive(this.now()) && Boolean(AG.SHIPS[run.shipId]?.enemyFrame);
        const barrelDelay = AG.balanceActive(this.now()) ? upgradeBarrelDelay : 1;
        const snowball = ship.frame === 'snowman';
        for (let i = 0; i < barrels; i++) {
          const snowCrystal = snowball && ++run.snowShotCount % 20 === 0;
          const x = player.x + (i - (barrels - 1) / 2) * 19;
          const y = player.y - 20;
          const angle = -Math.PI / 2;
          const speed = snowball ? 580 : enemyRounds ? 460 : 720;
          run.shots.push({ snowball, snowCrystal, alienSnow: snowball && Boolean(ship.alien), x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
            size: enemyRounds ? 7 : 5, damage, color: ship.color, enemyRound: enemyRounds });
        }
        player.fireIn = Math.max(.055,
          ship.delay * barrelDelay / (this.snowmanMultiplier() * this.snowflakeMultiplier()) * this.fireIntervalMultiplier());
        this.notify('fire');
      }
    }

    moveEnemies(dt) {
      const run = this.run;
      const { player } = run;
      const enemySpeed = this.boostCount('hotChocolate') ? .5 : 1;
      for (let index = run.enemies.length - 1; index >= 0; index--) {
        const enemy = run.enemies[index];
        if (enemy.coreCharged && (enemy.coreShieldIn -= dt) <= 0) {
          enemy.coreShield = enemy.coreShieldMax ?? 350;
          enemy.coreShieldIn += 35;
        }
        if (enemy.tridentBar) enemy.tridentBar.time = Math.max(0, enemy.tridentBar.time - dt);
        const slowFraction = Math.min(dt, Math.max(0, enemy.hatSlimeTime ?? 0));
        const fireDt = dt - slowFraction * .15;
        enemy.hatSlimeTime = Math.max(0, (enemy.hatSlimeTime ?? 0) - dt);
        enemy.slimeItemVisualTime = Math.max(0, (enemy.slimeItemVisualTime ?? 0) - dt);
        enemy.slimeTime = Math.max(0, (enemy.slimeTime ?? 0) - dt);
        const travel = fireDt * enemySpeed * (enemy.slimeTime > 0 ? .5 : 1);
        enemy.age += enemy.allied ? dt : travel;
        if (enemy.type === 'blinker' && !enemy.allied) enemy.blinkAge = (enemy.blinkAge ?? 0) + dt; // Independent of movement slows.
        enemy.flash -= dt;
        enemy.coreTime = Math.max(0, (enemy.coreTime ?? 0) - dt);
        enemy.ghostTime = Math.max(0, (enemy.ghostTime ?? 0) - dt);
        if (enemy.allied) { this.actAsAlly(enemy, dt); continue; }
        if (this.updateUfoStun(enemy, dt)) continue;
        if (enemy.frozen > 0) {
          enemy.frozen = Math.max(0, enemy.frozen - dt);
          if (enemy.kingLaser) this.updateAlienKingLaser(enemy, dt);
          continue;
        }
        if (enemy.grips > 0) continue;
        if (run.practice) {
          if (run.practice === 'moving') enemy.x = WIDTH / 2 + 245 * Math.sin(enemy.age * 1.6);
          continue;
        }
        const boss = BOSSES[enemy.type];
        if (boss) {
          enemy.y = Math.min(enemy.y + (68 + boss.tier * 8) * travel * (enemy.coreCharged ? 1.5 : enemy.alienated ? 1.1 : 1), 128 + enemy.lane * 33);
          const center = enemy.bornWave === 10 ? WIDTH / 2 : 120 + enemy.lane * 164;
          enemy.x = clamp(center + (enemy.teleportOffset ?? 0) + Math.sin(enemy.age * (.78 + boss.tier * .18) * (enemy.coreCharged ? 1.5 : 1)) * (enemy.bornWave === 10 ? 275 : 90), boss.size + 12, WIDTH - boss.size - 12);
          if (enemy.teleportIn > 0 && (enemy.teleportIn -= dt) <= 0) {
            enemy.ghostX = enemy.x;
            enemy.ghostTime = .6;
            enemy.teleportOffset = enemy.x < WIDTH / 2 ? 165 : -165;
          }
        } else {
          enemy.y += enemy.speed * travel;
          if (enemy.kingGuard) enemy.y = Math.min(enemy.y, HEIGHT * .48 + enemy.lane * 24);
          const diver = enemy.type === 'diver';
          enemy.x = clamp(enemy.origin + Math.sin(enemy.age * (diver ? 4.2 : 1.5)) * (diver ? 73 : 17), enemy.size, WIDTH - enemy.size);
        }

        const recognized = !(run.blinkLeft > 0) && (!AG.balanceActive(this.now()) || Math.hypot(enemy.x - player.x, enemy.y - player.y) <=
          Math.hypot(WIDTH, HEIGHT) * (run.ship.enemyFrame ? .5 : 1));
        if (enemy.type === 'smokeNinja' && enemy.y > 45 && recognized) {
          enemy.smokeIn -= fireDt;
          if (enemy.smokeIn <= 0) { this.spreadEnemySmoke(enemy); enemy.smokeIn = 12; }
        }
        if (enemy.y > HEIGHT + enemy.size) {
          this.removeEnemy(index, false, true);
          continue;
        }
        const blinking = enemy.type === 'blinker' && AG.blinkerPhase(enemy.blinkAge) !== 'visible';
        if (!(run.blinkLeft > 0) && !blinking && touches(enemy, player)) {
          this.hurt(Math.round((boss ? 24 : 16) * (enemy.damageScale ?? run.diff.damage)), (boss?.name ?? enemy.type) + ' collision');
          if (!boss) this.removeEnemy(index, false);
          continue;
        }
        if (enemy.type === 'blinker') {
          if (!blinking && recognized && enemy.y >= 45 && (enemy.fireIn -= fireDt) <= 0) {
            this.fireAtPlayer(enemy, 3);
            enemy.fireIn = 2;
          }
          continue;
        }
        if (enemy.type === 'alienKing' && enemy.y >= 75 && this.updateAlienKing(enemy, fireDt)) continue;
        if (enemy.coreCharged && enemy.y >= 75 && this.updateNexusBarrage(enemy, fireDt)) continue;
        if (!recognized || enemy.y < 75 || !boss && !['shooter', 'tank'].includes(enemy.type)) continue;
        if (boss && enemy.type !== 'alienKing' && this.updateBossEnergyBlast(enemy, boss, fireDt)) continue;
        enemy.fireIn -= fireDt;
        if (enemy.fireIn <= 0) {
          const phase = enemy.hp / enemy.maxHp < 0.45;
          this.fireAtPlayer(enemy, boss ? Math.round((boss.shots + (phase ? 2 : 0)) * (enemy.coreCharged ? 1.5 : 1)) : 1);
          enemy.fireIn = boss ? boss.cadence * (phase ? .72 : 1) / (enemy.coreCharged ? 1.5 : enemy.alienated ? 1.1 : 1) : enemy.fireDelay;
        }
      }
    }

    updateBossEnergyBlast(enemy, boss, dt) {
      const run = this.run;
      const charge = enemy.energyBlastCharge;
      if (charge) {
        charge.remaining -= dt;
        if (charge.remaining > 0) return true;
        const y = enemy.y + enemy.size * .36;
        const angle = Math.atan2(charge.y - y, charge.x - enemy.x);
        const chargedNexus = enemy.type === 'nexus' && enemy.coreCharged;
        run.hostile.push({
          owner: enemy, x: enemy.x, y,
          vx: Math.cos(angle) * 110, vy: Math.sin(angle) * 110, size: chargedNexus ? 24 : 17,
          damage: chargedNexus ? 110 : Math.round((32 + 10 * boss.tier) * (enemy.alienated ? 1.1 : 1)),
          source: boss.name + ' energy blast', color: boss.color, energyBlast: true
        });
        enemy.energyBlastCharge = null;
        enemy.energyBlastIn = 20 + this.random() * 7;
        return true;
      }
      enemy.energyBlastIn = (enemy.energyBlastIn ?? (5 + this.random() * 7)) - dt;
      if (enemy.energyBlastIn > 0 || this.random() >= dt * .45 ||
          run.enemies.some(other => other.energyBlastCharge) || run.hostile.some(shot => shot.energyBlast)) return false;
      enemy.energyBlastCharge = { remaining: 1.35, x: run.player.x, y: run.player.y };
      this.notify('wave', boss.name + ' · Energy blast incoming');
      return true;
    }

    updateAlienKing(enemy, dt) {
      if (enemy.kingLaser) return this.updateAlienKingLaser(enemy, dt);
      const run = this.run;
      const enraged = enemy.hp <= enemy.maxHp / 2;
      enemy.summonIn = (enemy.summonIn ?? 9) - dt;
      if (enemy.summonIn <= 0 && (enemy.summons ?? 0) < 3 &&
          run.enemies.filter(other => other.kingGuard && !other.allied).length < 2) {
        enemy.summons = (enemy.summons ?? 0) + 1;
        enemy.summonIn = enraged ? 10 : 14;
        for (const type of ['shooter', 'diver', 'tank']) {
          this.spawn(type, true);
          run.enemies.at(-1).kingGuard = true;
        }
        this.notify('wave', 'The Alien King · Royal guard incoming');
      }
      if (enemy.tendrilCharge) {
        const target = enemy.tendrilCharge;
        target.remaining -= dt;
        if (target.remaining > 0) return;
        const aim = Math.atan2(target.y - enemy.y, target.x - enemy.x);
        for (const offset of [-.18, 0, .18]) {
          const angle = aim + offset;
          run.hostile.push({ owner: enemy, tendril: true, x: enemy.x, y: enemy.y, size: 10,
            vx: Math.cos(angle) * 310, vy: Math.sin(angle) * 310, damage: 5, source: 'Alien King tendril' });
        }
        enemy.tendrilCharge = null;
        enemy.tendrilIn = enraged ? 4 : 5.5;
        return;
      }
      enemy.tendrilIn = (enemy.tendrilIn ?? 2.7) - dt;
      if (enemy.tendrilIn <= 0) enemy.tendrilCharge = { x: run.player.x, y: run.player.y, remaining: .8 };
    }

    updateAlienKingLaser(enemy, dt) {
      const beam = enemy.kingLaser;
      if (beam.charge > 0) {
        beam.charge = Math.max(0, beam.charge - dt);
        return true;
      }
      beam.elapsed = Math.min(10, beam.elapsed + dt);
      beam.angle = beam.elapsed / 10 * Math.PI * 4;
      const { player } = this.run;
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const along = dx * Math.cos(beam.angle) + dy * Math.sin(beam.angle);
      const offset = dx * Math.sin(beam.angle) - dy * Math.cos(beam.angle);
      const contact = along > 0 && Math.abs(offset) <= player.size + 18;
        if (contact && !beam.contact) this.hurt(35, 'Alien King laser', { damageOverTime: true, bypassShields: true });
      beam.contact = contact;
      if (beam.elapsed >= 10) enemy.kingLaser = null;
      return true;
    }

    fireAtPlayer(enemy, count) {
      if (enemy.type === 'blinker' && AG.blinkerPhase(enemy.blinkAge ?? 0) !== 'visible') return;
      const { player, hostile, enemies } = this.run;
      const boss = BOSSES[enemy.type];
      const volley = enemy.volley++;
      const direct = Math.atan2(player.y - enemy.y, player.x - enemy.x);
      const aim = enemy.type === 'dread' && volley % 2 ? Math.PI / 2 : direct;
      const sweep = enemy.type === 'phantom' ? Math.sin(volley * 1.45) * .33 : 0;
      const spread = (boss?.spread ?? .17) * (volley % 2 ? 1.35 : 1);
      const speed = boss ? (220 + boss.tier * 12) * (enemy.coreCharged ? 1.5 : 1) : 205;
      if (enemy.type === 'dread' && volley % 2) enemy.coreTime = 1.4;
      if (enemy.type === 'phantom' && volley % 2) {
        enemy.ghostX = enemy.x;
        enemy.ghostTime = .9;
        enemy.teleportIn = .34;
      }
      if (enemy.type === 'nexus' && volley % 2) {
        enemies.filter(other => other !== enemy && BOSSES[other.type] && !other.allied)
          .forEach((other, i) => { other.fireIn = .5 + i * .45; });
        this.notify('upgrade', 'Nexus Overlord · Fleet salvo');
      }
      for (let index = 0; index < count; index++) {
        const offset = index - (count - 1) / 2;
        const angle = aim + sweep + offset * spread;
        const shotSpeed = enemy.type === 'prism' && index % 2 ? speed * 1.32 :
          enemy.type === 'nexus' && index % 2 ? speed * .72 : speed;
        if (enemy.type === 'krampus') enemy.shotsFired = (enemy.shotsFired ?? 0) + 1;
        const creditStealer = enemy.type === 'krampus' && enemy.shotsFired % 8 === 0;
        for (const deviation of creditStealer ? [-.115, 0, .115] : [0]) {
          hostile.push({ owner: enemy, x: enemy.x, y: enemy.y + 4, size: 6,
            vx: Math.cos(angle + deviation) * shotSpeed, vy: Math.sin(angle + deviation) * shotSpeed,
            damage: Math.round((boss ? 12 + boss.tier : 9) * (enemy.damageScale ?? this.run.diff.damage)),
            blinkerLaser: enemy.type === 'blinker',
            color: ENEMIES[enemy.type].color, source: (boss?.name ?? enemy.type) + ' fire', creditStealer,
            splitIn: enemy.type === 'prism' && index % 2 === 0 ? .53 : null });
        }
      }
    }

    pickMissileTarget(targetMode = this.run.targetMode) {
      const { enemies, player } = this.run;
      const score = {
        nearest: enemy => -Math.hypot(enemy.x - player.x, enemy.y - player.y),
        bottom: enemy => enemy.y,
        strongest: enemy => enemy.hp,
        weakest: enemy => -enemy.hp
      }[targetMode];
      let best = null;
      let priority = -Infinity;
      for (const enemy of enemies) {
        if (enemy.allied || enemy.y < 0 || enemy.y > HEIGHT) continue;
        const rating = score(enemy);
        if (rating <= priority) continue;
        priority = rating;
        best = enemy;
      }
      return best;
    }

    launchSlime(dt) {
      const run = this.run;
      run.slimeIn = Math.max(0, run.slimeIn - dt);
      const mounts = this.upgradeEffects().slimeMounts;
      if (run.slimeIn > 0 || !mounts.length || !run.enemies.some(enemy => !enemy.allied && enemy.y >= 0)) return;
      const baseDamage = run.ship.donorDamage ?? run.ship.damage;
      for (const mount of mounts) {
        const x = run.player.x + (mount === 'leftWing' ? -22 : 22);
        run.slimeShots.push({ x, y: run.player.y - 13, vx: 0, vy: -1, size: 6, damage: Math.max(2, baseDamage) * this.snowflakeMultiplier() });
      }
      run.slimeIn = 1.6 / this.snowflakeMultiplier();
    }

    updateSlime(dt) {
      const { enemies, slimeShots } = this.run;
      if (!slimeShots.length) return;
      const radius = 38;
      this.run.slimeShots = slimeShots.filter(shot => {
        shot.y -= dt * 540 * this.projectileSpeed();
        if (shot.y < -shot.size) return false;
        if (!enemies.some(enemy => !enemy.allied && touches(enemy, shot))) return true;
        for (let i = enemies.length - 1; i >= 0; i--) {
          const enemy = enemies[i];
          if (enemy.allied || (enemy.x - shot.x) ** 2 + (enemy.y - shot.y) ** 2 > (radius + enemy.size) ** 2) continue;
          const buddy = this.equippedHat() === 'slimeBuddy';
          if (shot.activeSlime) {
            enemy.hatSlimeTime = Math.max(4, enemy.hatSlimeTime ?? 0);
            enemy.slimeItemVisualTime = Math.max(4, enemy.slimeItemVisualTime ?? 0);
          } else {
            enemy.slimeTime = 6;
            if (buddy) {
              enemy.hatSlimeTime = 5;
              enemy.slimeItemVisualTime = 5;
            }
          }
          if (shot.damage) this.hitEnemy(i, shot.damage, 'slime');
        }
        this.notify('blast', { x: shot.x, y: shot.y, radius, color: '#7bfa65' });
        return false;
      });
    }

    summonAsteroidField() {
      const run = this.run;
      if (!AG.contentActive() || !run || run.practice || run.asteroidField || !['playing', 'intermission'].includes(this.state === 'paused' ? this.resumeState : this.state)) return false;
      run.asteroidDelay = null;
      run.asteroidField = { left: 20, next: 0 };
      this.notify('wave', 'Asteroid field incoming');
      return true;
    }

    hitAsteroid(rock, damage) {
      if (rock.hp <= 0) return;
      rock.hp -= damage;
      if (rock.hp > 0) return;
      const multiplier = rock.green ? 3 : 1;
      this.dropItem('credit', rock.x - 15, rock.y, 30 * multiplier);
      this.dropItem('gem', rock.x + 12, rock.y, multiplier);
      if (rock.green) {
        const field = this.run.asteroidField;
        if (!AG.orbitLive()) this.dropItem('uranium', rock.x + 40, rock.y, 2 + Math.floor(this.random() * 3));
        else if (field && !field.oreRolled) {
          field.oreRolled = true;
          const ore = Math.floor(this.random() * 3);
          if (ore) this.dropItem('uranium', rock.x + 40, rock.y, ore);
        }
      }
      this.notify('blast', { x: rock.x, y: rock.y, radius: rock.size + 9, color: rock.green ? '#b5ff62' : '#ffc185' });
    }

    updateAsteroids(dt) {
      const run = this.run;
      if (run.asteroidDelay != null && (run.asteroidDelay -= dt) <= 0) this.summonAsteroidField();
      const field = run.asteroidField;
      if (field?.left && (field.next -= dt) <= 0) {
        const green = this.random() < .12;
        const size = 18 + this.random() * 14;
        run.asteroids.push({ x: 35 + this.random() * (WIDTH - 70), y: -size,
          vx: (this.random() - .5) * 60, vy: 160 + this.random() * 80,
          hp: green ? 3 : 2, size, green, spin: this.random() * 6 });
        field.left--;
        field.next += .23;
      }
      run.asteroids = run.asteroids.filter(rock => {
        if (rock.hp <= 0) return false;
        rock.x += rock.vx * dt;
        if (rock.x < rock.size) { rock.x = rock.size; rock.vx = Math.abs(rock.vx); }
        else if (rock.x > WIDTH - rock.size) { rock.x = WIDTH - rock.size; rock.vx = -Math.abs(rock.vx); }
        rock.y += rock.vy * dt;
        rock.spin += dt * 1.5;
        for (let i = run.enemies.length - 1; i >= 0; i--) {
          const enemy = run.enemies[i];
          if (enemy.allied || enemy.y < 0 || !touches(rock, enemy)) continue;
          this.hitEnemy(i, BOSSES[enemy.type] ? 35 * run.diff.health : enemy.hp, 'asteroid');
          this.notify('blast', { x: rock.x, y: rock.y, radius: rock.size });
          return false;
        }
        return rock.y < HEIGHT + rock.size;
      });
      if (field?.left === 0 && !run.asteroids.length) run.asteroidField = null;
    }

    launchMissile(dt) {
      const run = this.run;
      const kind = this.upgradeEffects().missile;
      if (!kind) return;
      run.missileIn = Math.max(0, run.missileIn - dt);
      if (run.missileIn > 0) return;
      const target = this.pickMissileTarget();
      if (!target) return;
      const { x, y } = run.player;
      run.missiles.push({ x, y: y - 14, angle: Math.atan2(target.y - y + 14, target.x - x),
        range: Math.hypot(target.x - x, target.y - y + 14), kind, target,
        size: 6, life: 3.5, damage: this.shotDamage() * (kind === 'homing' ? 4 : 2.5) });
      run.missileIn = (kind === 'homing' ? 1.05 : 1.5) / this.snowflakeMultiplier();
      this.notify('missile');
    }

    updateMissiles(dt) {
      const run = this.run;
      run.missiles = run.missiles.filter(missile => {
        const guided = missile.kind === 'homing';
        if (guided) {
          if (missile.target?.allied || !run.enemies.includes(missile.target)) missile.target = this.pickMissileTarget();
          if (missile.target) {
            const desired = Math.atan2(missile.target.y - missile.y, missile.target.x - missile.x);
            const delta = Math.atan2(Math.sin(desired - missile.angle), Math.cos(desired - missile.angle));
            missile.angle += clamp(delta, -5.5 * dt, 5.5 * dt);
          }
        }
        const travel = dt * this.projectileSpeed();
        const step = guided ? 460 * travel : Math.min(510 * travel, missile.range);
        missile.x += Math.cos(missile.angle) * step;
        missile.y += Math.sin(missile.angle) * step;
        missile.range -= step;
        missile.life -= dt;
        const hit = run.enemies.findIndex(enemy => !enemy.allied && touches(missile, enemy));
        const rock = run.asteroids.find(rock => rock.hp > 0 && touches(missile, rock));
        if (guided && rock && hit < 0) { this.hitAsteroid(rock, missile.damage); return false; }
        if (guided && hit >= 0) {
          const direct = run.enemies[hit];
          this.hitEnemy(hit, missile.damage, 'missile');
          const splash = 32;
          for (let index = run.enemies.length - 1; index >= 0; index--) {
            const enemy = run.enemies[index];
            if (enemy !== direct && !enemy.allied && Math.hypot(enemy.x - missile.x, enemy.y - missile.y) <= splash + enemy.size) {
              this.hitEnemy(index, missile.damage * .5, 'missile');
            }
          }
          this.notify('blast', { x: missile.x, y: missile.y, radius: splash });
          return false;
        }
        if (!guided && (hit >= 0 || rock || missile.range <= 0)) {
          const radius = 84;
          for (let index = run.enemies.length - 1; index >= 0; index--) {
            const enemy = run.enemies[index];
            if (!enemy.allied && Math.hypot(enemy.x - missile.x, enemy.y - missile.y) <= radius + enemy.size) {
              this.hitEnemy(index, missile.damage, 'missile');
            }
          }
          for (const asteroid of run.asteroids) {
            if (Math.hypot(asteroid.x - missile.x, asteroid.y - missile.y) <= radius + asteroid.size) this.hitAsteroid(asteroid, missile.damage);
          }
          this.notify('blast', { x: missile.x, y: missile.y, radius });
          return false;
        }
        return missile.life > 0 && missile.x >= -35 && missile.x <= WIDTH + 35 && missile.y >= -35 && missile.y <= HEIGHT + 35;
      });
    }

    laserInput(mode) {
      const laser = this.run?.laser;
      if (!laser) return;
      if (mode === 'off') {
        laser.held = laser.toggled = false;
        laser.tick = 0;
        return;
      }
      if (mode === 'release') laser.held = false;
      else if (['playing', 'intermission'].includes(this.state) && this.run.energy + 1e-8 >= 1 && this.upgradeEffects().laser) {
        if (mode === 'hold') {
          laser.held = true;
          laser.toggled = false;
          laser.tick = Math.max(laser.tick, .1);
        } else {
          laser.toggled = !laser.toggled;
          laser.held = false;
          if (laser.toggled) laser.tick = Math.max(laser.tick, .1);
        }
      }
      if (!this.laserActive()) laser.tick = 0;
    }

    laserActive() {
      const run = this.run;
      return ['playing', 'intermission'].includes(this.state) && !run.ufo && run.energy + 1e-8 >= 1 && this.upgradeEffects().laser &&
        (run.laser.held || run.laser.toggled);
    }

    laserRay() {
      const { player, laser } = this.run;
      const x = player.x;
      const y = player.y - 13;
      const dx = (laser.aim?.x ?? x) - x;
      const dy = (laser.aim?.y ?? 0) - y;
      const distance = Math.hypot(dx, dy);
      const ux = distance >= 1 ? dx / distance : 0;
      const uy = distance >= 1 ? dy / distance : -1;
      const reach = Math.hypot(WIDTH, HEIGHT);
      return { x, y, ux, uy, reach };
    }

    updateLaser(dt) {
      if (!this.laserActive()) return;
      const run = this.run;
      run.laser.tick += dt;
      if (run.laser.tick + 1e-9 < .1) return;
      run.laser.tick -= .1;
      run.energy = Math.max(0, run.energy - 1);
      const { x, y, ux, uy, reach } = this.laserRay();
      const damage = this.shotDamage() / 1.25;
      for (let index = run.enemies.length - 1; index >= 0; index--) {
        const enemy = run.enemies[index];
        const progress = (enemy.x - x) * ux + (enemy.y - y) * uy;
        const offset = Math.abs((enemy.x - x) * uy - (enemy.y - y) * ux);
        if (!enemy.allied && progress >= 0 && progress <= reach && offset <= enemy.size + 19) this.hitEnemy(index, damage, 'laser');
      }
      for (const rock of run.asteroids) {
        const progress = (rock.x - x) * ux + (rock.y - y) * uy;
        const offset = Math.abs((rock.x - x) * uy - (rock.y - y) * ux);
        if (progress >= 0 && progress <= reach && offset <= rock.size + 19) this.hitAsteroid(rock, damage);
      }
      run.hostile = run.hostile.filter(shot => {
        const progress = (shot.x - x) * ux + (shot.y - y) * uy;
        const offset = Math.abs((shot.x - x) * uy - (shot.y - y) * ux);
        if (progress < 0 || progress > reach || offset > shot.size + 19) return true;
        shot.beamHp ??= Math.max(1, shot.damage * .25 * (shot.owner?.coreCharged ? 2 : 1));
        shot.beamHp -= damage;
        if (shot.beamHp > 1e-8) return true;
        this.notify('blast', { x: shot.x, y: shot.y, radius: shot.size + 4, color: shot.color });
        return false;
      });
      if (run.energy + 1e-8 < 1) this.laserInput('off');
      if (run.energy === 0) while (this.retractTendril()) {}
    }

    hitEnemy(index, damage, source = 'shot', impactX = null) {
      const enemy = this.run.enemies[index];
      if (!enemy) return;
      if (source !== 'asteroid' && source !== 'trident' && this.boostCount('hotChocolate')) damage *= 1.5;
      if (this.run.ship.alien && ['shot', 'slime', 'missile', 'laser'].includes(source)) enemy.hitByAlienShip = true;
      if (enemy.formation === 'pair' && source === 'shot' && !enemy.shieldBroken && impactX != null && Math.abs(impactX - enemy.x) < enemy.size * .65) {
        enemy.shieldBroken = true;
        enemy.flash = .16;
        return;
      }
      if (enemy.coreTime > 0 && ['shot', 'missile', 'laser'].includes(source)) damage *= 1.5;
      if (enemy.coreShield > 0 && damage > 0) {
        const absorbed = Math.min(enemy.coreShield, damage);
        enemy.coreShield -= absorbed;
        damage -= absorbed;
        enemy.flash = .09;
        this.notify('enemy-damage', { x: enemy.x, y: enemy.y, size: enemy.size, amount: absorbed, source: 'shield' });
        if (damage <= 0) return;
      }
      if (enemy.type === 'alienKing') {
        if (source === 'trident') return;
        if (!enemy.kingLaserUsed && enemy.hp - damage <= 1000) {
          enemy.kingLaserUsed = true;
          enemy.kingLaser = { charge: 1.6, elapsed: 0, angle: 0, contact: false };
          enemy.tendrilCharge = null;
          damage = Math.max(0, enemy.hp - 1000);
          this.notify('wave', 'The Alien King · Laser charging');
        } else if (enemy.kingLaser) {
          damage = Math.min(damage, Math.max(0, enemy.hp - 1));
        }
      }
      if (enemy.type === 'krampus' && damage > 0) damage = krampusDamage(enemy, damage);
      if (damage > 0 && !enemy.allied && ['shot', 'slime', 'missile', 'laser', 'plasma', 'ufoBeam'].includes(source) &&
          this.equippedHat() === 'slimeBuddy') enemy.hatSlimeTime = 5;
      enemy.hp -= damage;
      enemy.flash = .09;
      if (source !== 'asteroid') this.alienHit(enemy, source, damage);
      this.notify('enemy-damage', { x: enemy.x, y: enemy.y, size: enemy.size, amount: damage, source });
      if (enemy.hp <= 0) this.removeEnemy(index, true);
      else if (enemy.coreCharged) this.queueNexusThresholds(enemy);
    }

    queueNexusThresholds(enemy) {
      while (enemy.nextFleetThreshold > 0 && enemy.hp <= enemy.maxHp * ([0.85, 0.70, 0.55, 0.40, 0.25, 0.10][6 - enemy.nextFleetThreshold] ?? enemy.nextFleetThreshold / 10)) {
        const threshold = enemy.nextFleetThreshold--;
        for (const type of ['shooter', 'tank']) this.spawn(type, true);
        if (threshold === 4 || threshold === 1) enemy.barrageQueue.push(threshold === 4 ? 2.5 : 4);
        this.notify('wave', 'Nexus Overlord · Reinforcements incoming');
      }
    }

    updateNexusBarrage(enemy, dt) {
      if (!enemy.nexusBarrage && enemy.barrageQueue.length) {
        enemy.nexusBarrage = { duration: enemy.barrageQueue.shift(), elapsed: 0, fired: 0 };
        this.notify('wave', 'Nexus Overlord · Barrage');
      }
      const barrage = enemy.nexusBarrage;
      if (!barrage) return false;
      barrage.elapsed = Math.min(barrage.duration, barrage.elapsed + dt);
      const due = Math.floor(barrage.elapsed * 22 + 1e-8);
      const speed = 330;
      while (barrage.fired < due) {
        const angle = Math.PI / 2 + Math.cos(barrage.fired++ / 22 * 2 * Math.PI) * Math.PI / 3;
        this.run.hostile.push({ owner: enemy, x: enemy.x, y: enemy.y + enemy.size / 2, size: 5,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color: '#ff9168',
          damage: Math.round(14 * enemy.damageScale), source: 'Nexus Overlord barrage' });
      }
      if (barrage.elapsed >= barrage.duration) enemy.nexusBarrage = null;
      return true;
    }

    nativeUltimateEnabled(ship = this.run?.ship, loadout = this.run?.loadout) {
      return Boolean(ship && (ship.ability || ship.barrage || ship.sleigh) && !ship.alien && !loadout?.special);
    }

    updateSleigh(dt) {
      const run = this.run;
      const spec = run.ship.sleigh;
      if (!spec || !this.nativeUltimateEnabled() || run.practice) {
        run.sleighDraining = false;
        run.sleighChargeCount = 0;
        run.sleighChargeSlow = 0;
        if (run.sleighs.length) run.sleighs = [];
        return;
      }

      run.sleighs = run.sleighs.filter(sleigh => this.flySleigh(sleigh, dt));
      if (run.sleighDraining) {
        const before = run.energy;
        run.energy = Math.max(0, before - spec.drainRate * dt);
        for (let i = spec.thresholds.length - 1; i >= 0; i--) {
          const threshold = spec.thresholds[i];
          if (before > threshold + 1e-8 && run.energy <= threshold + 1e-8) this.summonSleigh();
        }
        if (run.energy <= 1e-8) {
          run.energy = 0;
          run.sleighDraining = false;
          run.sleighChargeCount = 0;
        }
        return;
      }
      while (run.sleighChargeCount < spec.thresholds.length &&
          run.energy + 1e-8 >= spec.thresholds[run.sleighChargeCount]) {
        run.sleighChargeCount++;
        this.summonSleigh();
      }
      if (run.energy + 1e-8 >= run.energyCap) {
        run.energy = run.energyCap;
        run.sleighDraining = true;
      }
    }

    summonSleigh() {
      const run = this.run;
      const spec = run.ship.sleigh;
      const target = run.enemies.find(enemy => !enemy.allied && enemy.y >= 0 && enemy.y < HEIGHT && enemy.hp > 0);
      const lane = clamp(target?.y ?? HEIGHT / 3, 55, HEIGHT - 65);
      run.sleighs.push({ elapsed: 0, lane, x: -104, y: lane, vx: spec.speed, vy: 0, facing: 1 });
      run.sleighChargeSlow = spec.slowDuration;
      this.notify('upgrade', spec.name + ' activated');
    }

    flySleigh(sleigh, dt) {
      const run = this.run;
      const spec = run.ship.sleigh;
      const enhanced = AG.updateUnlocked ? AG.updateUnlocked() : true;
      const speed = enhanced ? spec.speed : 220;
      const exitSpeed = enhanced ? spec.exitSpeed : speed;
      const activeDuration = enhanced ? spec.duration : 10;
      const targetDuration = enhanced ? spec.targetDuration : 0;
      const bySleigh = run.sleighHits ??= new WeakMap();
      if (!bySleigh.has(sleigh)) bySleigh.set(sleigh, new WeakMap());
      const hits = bySleigh.get(sleigh);
      sleigh.elapsed = Math.min(activeDuration, sleigh.elapsed + dt);
      if (!enhanced) {
        const progress = sleigh.elapsed / activeDuration;
        sleigh.x = -104 + (WIDTH + 208) * progress;
        sleigh.y = clamp(sleigh.lane + 95 * Math.sin(progress * Math.PI * 2), 35, HEIGHT - 42);
        sleigh.facing = 1;
        sleigh.vx = speed;
        sleigh.vy = 0;
      } else {
        sleigh.vx ??= speed;
        sleigh.vy ??= 0;
        sleigh.facing ??= 1;

        if (sleigh.elapsed < targetDuration) {
          const visible = run.enemies.filter(enemy => !enemy.allied && enemy.y >= -enemy.size && enemy.y < HEIGHT && enemy.hp > 0);
          const ready = visible.filter(enemy => sleigh.elapsed + 1e-8 >= (hits.get(enemy) ?? 0));
          const pool = ready.length ? ready : visible;
          let target = null;
          let bestDist = Infinity;
          for (const enemy of pool) {
            const dist = Math.hypot(enemy.x - sleigh.x, enemy.y - sleigh.y);
            if (dist < bestDist) { bestDist = dist; target = enemy; }
          }
          if (target) {
            const tx = target.x - sleigh.x;
            const ty = clamp(target.y, 40, HEIGHT - 45) - sleigh.y;
            const dist = Math.hypot(tx, ty) || 1;
            const desiredVx = tx / dist * speed;
            const desiredVy = ty / dist * speed;
            const turn = Math.min(1, dt * 6.5);
            sleigh.vx += (desiredVx - sleigh.vx) * turn;
            sleigh.vy += (desiredVy - sleigh.vy) * turn;
            const mag = Math.hypot(sleigh.vx, sleigh.vy) || 1;
            sleigh.vx = sleigh.vx / mag * speed;
            sleigh.vy = sleigh.vy / mag * speed;
            if (Math.abs(sleigh.vx) > 25) sleigh.facing = sleigh.vx < 0 ? -1 : 1;
          } else {
            if (sleigh.x < 70 && sleigh.vx < 0) sleigh.facing = 1;
            else if (sleigh.x > WIDTH - 70 && sleigh.vx > 0) sleigh.facing = -1;
            const desiredVx = (sleigh.facing < 0 ? -1 : 1) * speed;
            const desiredVy = clamp(sleigh.lane - sleigh.y, -120, 120);
            const turn = Math.min(1, dt * 4);
            sleigh.vx += (desiredVx - sleigh.vx) * turn;
            sleigh.vy += (desiredVy - sleigh.vy) * turn;
          }
          sleigh.x += sleigh.vx * dt;
          if (sleigh.elapsed > .5) sleigh.x = clamp(sleigh.x, 28, WIDTH - 28);
          sleigh.y = clamp(sleigh.y + sleigh.vy * dt, 35, HEIGHT - 42);
        } else {
          const dir = sleigh.facing < 0 ? -1 : 1;
          const turn = Math.min(1, dt * 5);
          sleigh.vx += (dir * exitSpeed - sleigh.vx) * turn;
          sleigh.vy += (-30 - sleigh.vy) * turn;
          sleigh.x += sleigh.vx * dt;
          sleigh.y = clamp(sleigh.y + sleigh.vy * dt, 35, HEIGHT - 42);
        }
      }

      const halfY = enhanced ? 28 : 24;
      for (let i = run.enemies.length - 1; i >= 0; i--) {
        const enemy = run.enemies[i];
        if (enemy.allied || enemy.y < 0 || Math.abs(enemy.x - sleigh.x) > 96 + enemy.size ||
            Math.abs(enemy.y - sleigh.y) > halfY + enemy.size || sleigh.elapsed + 1e-8 < (hits.get(enemy) ?? 0)) continue;
        hits.set(enemy, sleigh.elapsed + 1);
        this.hitEnemy(i, Math.max(spec.damage, (spec.damageScale ?? 12) * this.shotDamage(false)), 'sleigh');
      }
      return sleigh.elapsed < activeDuration - 1e-8 &&
        (!enhanced || sleigh.elapsed < targetDuration || (sleigh.x >= -120 && sleigh.x <= WIDTH + 120));
    }

    hasSingularityBarrage() {
      return Boolean((this.testing || AG.contentActive()) && this.run?.ship.barrage && this.nativeUltimateEnabled());
    }

    updateBarrage(dt) {
      if (this.state !== 'playing' || !this.hasSingularityBarrage()) return;
      const run = this.run;
      const spec = run.ship.barrage;
      const now = this.now();
      if (!run.barrage) {
        const remaining = run.total - run.resolved;
        if (run.total < 1 || remaining * 2 < run.total ||
            run.energy + 1e-8 < spec.energy) return;
        run.energy = Math.max(0, run.energy - spec.energy);
        const rateBoost = AG.balanceActive(now) ? Math.min(4, .55 ** -this.boostCount('rapidFire')) : 1;
        run.barrage = { elapsed: 0, emitted: 0, shots: Math.round(spec.shots * rateBoost * this.snowflakeMultiplier()), arcDegrees: AG.balanceActive(now) ? 80 : spec.arcDegrees };
        this.notify('upgrade', spec.name + ' active');
      }
      const barrage = run.barrage;
      barrage.elapsed = Math.min(spec.duration, barrage.elapsed + dt);
      const totalShots = barrage.shots ?? spec.shots;
      const due = Math.min(totalShots, Math.floor(barrage.elapsed * totalShots / spec.duration + 1e-8));
      const damage = (AG.balanceActive(now) ? this.shotDamage(false, false) : run.ship.damage) * spec.damageScale;
      const { x, y } = run.player;
      while (barrage.emitted < due) {
        const i = barrage.emitted++;
        const progress = i / (totalShots - 1);
        const sweep = Math.cos(progress * spec.sweepPasses * Math.PI);
        const halfArc = (barrage.arcDegrees ?? spec.arcDegrees) * Math.PI / 360;
        const angle = -Math.PI / 2 + sweep * halfArc;
        const vx = Math.cos(angle);
        const vy = Math.sin(angle);
        run.shots.push({ x: x + vx * 16, y: y + vy * 16, vx: vx * 780, vy: vy * 780,
          size: 5, damage, color: '#ffabeb', barrage: true });
      }
      if (barrage.emitted === totalShots) run.barrage = null;
    }

    snowShotHitsAsteroid(shot, dx, dy) {
      const distance = dx * dx + dy * dy;
      for (const rock of this.run.asteroids) {
        if (rock.hp <= 0) continue;
        const x = rock.x - shot.x;
        const y = rock.y - shot.y;
        const fraction = distance ? clamp((x * dx + y * dy) / distance, 0, 1) : 0;
        if ((x - fraction * dx) ** 2 + (y - fraction * dy) ** 2 > (rock.size + shot.size) ** 2) continue;
        this.hitAsteroid(rock, shot.damage);
        return true;
      }
      return false;
    }

    updateSnowShot(shot, dt, reserved) {
      const run = this.run;
      const speed = 580;
      const visible = enemy => enemy && !enemy.allied && enemy.y >= -enemy.size && enemy.hp > 0;
      const effectiveHp = enemy => enemy.hp + (enemy.coreShield ?? 0) + (enemy.formation === 'pair' && !enemy.shieldBroken ? shot.damage : 0);
      const canTarget = enemy => visible(enemy) &&
        (shot.snowCrystal ? enemy.type !== 'krampus' && !enemy.snowCrystalFrozen && !(enemy.frozen > 0) :
          effectiveHp(enemy) > (reserved.get(enemy) ?? 0));
      let target = shot.target;
      const priority = shot.snowCrystal ? 'hp' : 'y';
      if (!run.enemies.includes(target) || !canTarget(target)) {
        target = null;
        for (const enemy of run.enemies) {
          if (canTarget(enemy) && (!target || enemy[priority] > target[priority])) target = enemy;
        }
        if (!target) {
          for (const enemy of run.enemies) {
            if (visible(enemy) && (!target || enemy[priority] > target[priority])) target = enemy;
          }
        }
      }
      shot.target = target;
      if (!target) {
        if (this.snowShotHitsAsteroid(shot, 0, -speed * dt)) return false;
        shot.y -= speed * dt;
        return shot.y > -24;
      }

      const dx = target.x - shot.x;
      const dy = target.y - shot.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 0) {
        shot.vx = dx / distance * speed;
        shot.vy = dy / distance * speed;
      }
      const travel = Math.min(dt, distance / speed);
      if (this.snowShotHitsAsteroid(shot, shot.vx * travel, shot.vy * travel)) return false;
      if (distance <= speed * dt + shot.size + target.size) {
        if (shot.snowCrystal) {
          if (target.type !== 'krampus' && !target.snowCrystalFrozen && !(target.frozen > 0)) {
            const leadBoss = !target.escort && target.bornWave === run.wave &&
              target.type === AG.mainBoss(run.wave, run.mode);
            target.snowCrystalFrozen = true;
            target.frozen = leadBoss ? 5 : 8;
            target.energyBlastCharge = null;
            target.tendrilCharge = null;
            run.hostile = run.hostile.filter(bullet => bullet.owner !== target);
          }
          this.hitEnemy(run.enemies.indexOf(target), shot.damage * 2, 'shot', target.x);
        } else {
          this.hitEnemy(run.enemies.indexOf(target), shot.damage, 'shot', target.x);
        }
        return false;
      }

      if (!shot.snowCrystal) reserved.set(target, (reserved.get(target) ?? 0) + shot.damage);
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      return true;
    }

    updatePlayerShots(dt) {
      const run = this.run;
      const reserved = new Map();
      dt *= this.projectileSpeed();
      run.shots = run.shots.filter(shot => {
        if (shot.snowball) return this.updateSnowShot(shot, dt, reserved);
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        if (shot.ufoShot === 'pulse') {
          if (shot.y <= shot.size || run.enemies.some(enemy => !enemy.allied && touches(shot, enemy)) ||
              run.asteroids.some(rock => rock.hp > 0 && touches(shot, rock))) {
            this.detonatePlasma(shot);
            return false;
          }
          return true;
        }
        if (shot.barrage || shot.pierceLimit > 1) {
          if (shot.barrage && (shot.x < shot.size || shot.x > WIDTH - shot.size)) {
            const wall = shot.x < shot.size ? shot.size : WIDTH - shot.size;
            shot.x = 2 * wall - shot.x;
            shot.vx = -shot.vx;
          }
          const hitEnemies = shot.hitEnemies ??= [];
          for (let index = 0; index < run.enemies.length;) {
            const enemy = run.enemies[index];
            if (!enemy.allied && !hitEnemies.includes(enemy) && touches(shot, enemy)) {
              hitEnemies.push(enemy);
              this.hitEnemy(index, shot.damage, 'shot', shot.x);
              if (hitEnemies.length >= (shot.pierceLimit ?? 3)) return false;
            }
            if (run.enemies[index] === enemy) index++;
          }
        } else {
          const hit = run.enemies.findIndex(enemy => !enemy.allied && touches(shot, enemy));
          if (hit >= 0) {
            this.hitEnemy(hit, shot.damage, 'shot', shot.x);
            return false;
          }
        }
        const rock = run.asteroids.find(rock => rock.hp > 0 && touches(shot, rock));
        if (rock) this.hitAsteroid(rock, shot.damage);
        return !rock && shot.y > -24 && shot.y < HEIGHT + 24 && shot.x > -24 && shot.x < WIDTH + 24;
      });
    }

    updateProjectiles(dt) {
      this.updatePlayerShots(dt);
      const run = this.run;
      const fragments = [];
      const hostileTravel = dt * (run.mode === 'christmas' ? 1.2 : 1) * (this.boostCount('hotChocolate') ? .5 : 1);
      // Resolve the whole volley before hull protection applies to the next simulation step.
      const projectileImpact = { protectHull: run.player.invulnerable > 0 };
      run.hostile = run.hostile.filter(shot => {
        shot.x += shot.vx * hostileTravel;
        shot.y += shot.vy * hostileTravel;
        if (shot.splitIn != null && (shot.splitIn -= dt) <= 0) {
          const angle = Math.atan2(shot.vy, shot.vx);
          const speed = Math.hypot(shot.vx, shot.vy);
          for (const offset of [-.35, .35]) fragments.push({ ...shot, splitIn: null,
            vx: Math.cos(angle + offset) * speed, vy: Math.sin(angle + offset) * speed });
          return false;
        }
        const ally = run.enemies.findIndex(enemy => enemy.allied && touches(shot, enemy));
        if (ally >= 0) {
          run.enemies[ally].regenDelay = 5;
          if ((run.enemies[ally].hp -= shot.damage) <= 0) this.removeEnemy(ally, false);
          return false;
        }
        if (!(run.blinkLeft > 0) && touches(shot, run.player)) {
          if (shot.creditStealer && run.krampus && shot.owner === run.krampus) {
            const boss = run.krampus;
            const multiplier = boss.hp <= boss.maxHp / 2 ? 10 : 1;
            const stolen = Math.min(this.credits, (10 + Math.floor(this.random() * 21)) * multiplier);
            if (stolen > 0) {
              this.profile.credits -= stolen;
              boss.stolen += stolen;
              run.stats.krampusStolen = boss.stolen;
              this.notify('upgrade', 'Krampus stole ' + stolen + ' Credits');
              this.save();
            }
          }
          if (shot.tendril) {
            const hull = run.player.hp;
            this.hurt(shot.damage, shot.source, { damageOverTime: true });
            if (run.player.hp < hull && run.enemies.includes(shot.owner)) {
              shot.owner.hp = Math.min(shot.owner.maxHp, shot.owner.hp + 35);
            }
          } else this.hurt(shot.damage, shot.source, projectileImpact);
          return false;
        }
        return shot.x > -Math.max(20, shot.size) && shot.x < WIDTH + Math.max(20, shot.size) &&
          shot.y > -Math.max(20, shot.size) && shot.y < HEIGHT + Math.max(20, shot.size);
      });
      run.hostile.push(...fragments);
      run.allyShots = run.allyShots.filter(shot => {
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        const index = run.enemies.findIndex(enemy => !enemy.allied && touches(shot, enemy));
        if (index >= 0) this.hitEnemy(index, shot.damage, 'ally');
        return index < 0 && shot.x > 0 && shot.x < WIDTH && shot.y > 0 && shot.y < HEIGHT;
      });
    }

    hurt(damage, source = 'Enemy fire', { damageOverTime = false, bypassShields = false,
      protectHull = !damageOverTime && this.run.player.invulnerable > 0 } = {}) {
      const run = this.run;
      const { player, boosts } = run;
      if ((run.blinkLeft > 0 && source !== 'An escaped enemy') || damage <= 0 || player.hp <= 0 ||
          (this.testing && (AG.qolActive(this.now()) ? this.testingInvulnerable : run.godMode))) return;
      player.regenDelay = 5;
      if (this.boostCount('hotChocolate')) damage *= .5;
      if (!bypassShields) {
        if (run.ufo?.shield > 0) {
          const absorbed = Math.min(damage, run.ufo.shield);
          run.ufo.shield -= absorbed;
          damage -= absorbed;
          if (run.ufo.shield <= 0) this.lowerUfoShield();
        }
        for (const type of ['fortress', 'shield']) {
          if (!boosts[type] || damage <= 0) continue;
          const available = run.shieldHp[type] ?? BOOSTS[type].shieldHp;
          const absorbed = Math.min(available, damage);
          damage -= absorbed;
          run.shieldHp[type] = available - absorbed;
          if (run.shieldHp[type] <= 0) {
            delete boosts[type];
            delete run.shieldHp[type];
          }
        }
        if (damage <= 0) return;
        const ability = this.nativeUltimateEnabled() ? run.ship.ability : null;
        if (ability && damage > 0 && !run.aegisShield && run.aegisCooldown === 0) {
          run.aegisShield = AG.aegisCapacity(run.ship) * this.snowflakeMultiplier();
          this.notify('upgrade', ability.name + ' active');
        }
        if (ability && run.aegisShield > 0) {
          const absorbed = Math.min(damage, run.aegisShield);
          run.aegisShield -= absorbed;
          damage -= absorbed;
          if (run.aegisShield === 0) run.aegisCooldown = ability.interval;
        }
      }
      if (damage <= 0 || protectHull) return;
      const playHitFeedback = damageOverTime || player.invulnerable <= 0;
      player.hp = Math.max(0, player.hp - damage);
      if (player.healFlashes) player.healFlashes.passive = false;
      this.run.stats.lastHit = source;
      if (!damageOverTime) player.invulnerable = 0.78;
      if (playHitFeedback) this.notify('hit');
    }

    settleKrampus(killed, playerDied = false) {
      const run = this.run;
      const boss = run.krampus;
      if (!boss) return;
      run.krampus = null;
      if (!boss.stolen) return;
      if (!killed) {
        if (playerDied && this.profile.snowmanSnowballs >= AG.SNOWMAN_TOTAL) {
          const refund = Math.floor(boss.stolen / 2);
          this.profile.credits = Math.min(Number.MAX_SAFE_INTEGER, this.credits + refund);
          run.stats.snowmanRefund = refund;
          this.notify('upgrade', 'Snowman refunded ' + refund + ' Credits');
        }
        return;
      }

      const payout = Math.round(boss.stolen * 1.5);
      const count = Math.min(36, payout);
      for (let i = 0; i < count; i++) {
        const angle = 2 * Math.PI * i / count;
        const speed = 160 + (i % 3) * 115;
        const amount = Math.floor(payout / count) + (i < payout % count ? 1 : 0);
        this.dropItem('credit', boss.x, boss.y, amount);
        const coin = run.drops.at(-1);
        coin.krampusCoin = true;
        coin.spill = { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 65 };
      }
      this.notify('upgrade', 'Krampus dropped ' + payout + ' Credits');
      this.save();
    }

    removeEnemy(index, killed, escaped = false) {
      const run = this.run;
      const [enemy] = run.enemies.splice(index, 1);
      if (enemy === run.krampus) this.settleKrampus(killed);
      if (enemy.type === 'smokeNinja') run.enemySmoke = run.enemySmoke.filter(puff => puff.owner !== enemy);
      if (!enemy.allied && enemy.bornWave === run.wave) {
        run.resolved++;
        if (killed) run.killed = (run.killed ?? 0) + 1;
      }
      if (!killed) {
        if (escaped) {
          run.escaped = (run.escaped ?? 0) + 1;
          this.hurt(Math.round(5 * (enemy.damageScale ?? run.diff.damage)), 'An escaped enemy');
        }
        return;
      }
      const boss = BOSSES[enemy.type];
      if (run.practice) {
        this.notify('destroy', enemy);
        run.energy = run.energyCap;
        return;
      }
      if (!enemy.allied && run.mode === 'christmas') {
        run.stats.christmasKills = (run.stats.christmasKills ?? 0) + 1;
      }
      if (!enemy.allied) this.recordLifetime('kills');
      this.recordQuest('kills');
      if (boss) this.recordQuest('bosses');
      if (!enemy.allied) {
        if (boss) this.recordLifetime('bossKills');
        if (AG.cosmeticsLive(this.now())) {
          if (run.mode === 'christmas' && (run.previewDrop === 'santaHat' || this.random() < AG.SANTA_HAT_DROP_ODDS)) {
            this.dropItem('santaHat', enemy.x, enemy.y);
          }
          if (boss && (enemy.slimeTime > 0 || enemy.hatSlimeTime > 0) &&
              (run.previewDrop === 'slimeBuddy' || this.random() < .01)) {
            this.dropItem('slimeBuddy', enemy.x + 20, enemy.y);
          }
          if (boss && this.profile.lifetime.bossKills % 10 === 0 &&
              (run.previewDrop === 'rubberDuck' || this.random() < .1)) {
            this.dropItem('rubberDuck', enemy.x - 20, enemy.y);
          }
        }
      }
      if (enemy.coreCharged) {
        this.dropEnergyCore(enemy);
        const center = clamp(enemy.x, 100, WIDTH - 100);
        for (const offset of [-65, -22, 22]) this.dropItem('fieldChest', center + offset, enemy.y - 30);
        this.dropItem(this.rewardPick(AG.QUEST_CRATES), center + 65, enemy.y - 30);
        run.drops.at(-1).chestReward = true;
      }
      this.rewardAlien(enemy);
      if (enemy.hitByAlienShip && AG.alienRevampActive(this.now()) && this.rollLoot(AG.ALIEN_EGG_DROP_ODDS)) {
        this.dropItem('alienEgg', enemy.x + 29, enemy.y + 14);
      }
      const score = ENEMIES[enemy.type].score;
      run.score += score;
      this.gainEnergy(1);
      this.notify('destroy', enemy);
      this.dropItem('credit', enemy.x, enemy.y, boss ? 95 + boss.tier * 25 : Math.max(4, Math.ceil(score / 3)));
      if (boss) this.dropItem('gem', enemy.x + 12, enemy.y, 1);
      const xpWave = enemy.bornWave ?? run.wave;
      this.gainXp(Math.round(boss ? 30 + boss.tier * 15 + xpWave * .5 : 2 + xpWave * .15));
      if (this.rollLoot(boss ? .14 : .018)) {
        const types = Object.keys(BOOSTS).filter(id => !BOOSTS[id].pickupChance && !BOOSTS[id].storePickup && !BOOSTS[id].coreWeapon && !BOOSTS[id].snowfall);
        this.dropItem(boss ? 'shield' : AG.pickBoost(types, this.random, 1.65), enemy.x - 20, enemy.y, 1, true);
      }
      for (const id of ['quickload', 'salvoAmmo']) {
        if (this.rollLoot(BOOSTS[id].pickupChance)) this.dropItem(id, enemy.x - 35, enemy.y + 18, 1, true);
      }
      const cosmeticTime = this.now();
      if (AG.trailsActive(cosmeticTime) && this.rollLoot(AG.WISP_TRAIL_ODDS)) {
        this.dropItem('wispTrail', enemy.x + 42, enemy.y + 15);
      }
      const siegeChest = run.mode === 'alienSiege';
      const chestOdds = (siegeChest ? 3 : 1) / (5 * Math.max(1, enemy.waveEnemyCount ?? run.total));
      if ((siegeChest || AG.alienChestEvent(cosmeticTime)) && this.rollLoot(chestOdds)) {
        this.dropItem(siegeChest ? 'alienChest' : 'fieldChest', enemy.x - 42, enemy.y + 15);
      }
      if (AG.snowSeason(cosmeticTime) || run.mode === 'christmas') {
        for (const [id, odds] of Object.entries(AG.CHRISTMAS_DROPS)) {
          const multiplier = id === 'jollyGiftBag' && run.mode === 'christmas' && run.wave >= 50 && run.wave <= 60 ? 2 : 1;
          if (odds.enemy && this.rollLoot(odds.enemy * multiplier)) this.dropItem(id, enemy.x, enemy.y - 18, 1, true);
        }
      }
      const updateLive = AG.contentActive();
      let roll = this.random() / this.lootLuck();
      for (const [type, upgrade] of Object.entries(UPGRADES)) {
        if (updateLive && upgrade.killDropChance) continue;
        roll -= (upgrade.chance ?? 0) / 10;
        if (roll >= 0) continue;
        this.dropItem(type, enemy.x + 21, enemy.y);
        break;
      }
      if (updateLive && this.rollLoot(UPGRADES.cannon.killDropChance)) {
        this.dropItem('cannon', enemy.x + 21, enemy.y - 19);
      }
      const lead = boss && !enemy.escort && enemy.bornWave === run.wave && AG.mainBoss(run.wave, run.mode) === enemy.type;
      if (AG.contentActive(this.now()) && enemy.type === 'grunt' && this.rollLoot(AG.balanceActive(this.now()) ? .06 : .12)) this.dropItem('slime', enemy.x - 20, enemy.y);
      if (AG.contentActive() && this.rollLoot(boss ? .04 : .002)) {
        this.dropItem(this.random() < .7 ? 'boostBundle' : 'upgradeBundle', enemy.x + 33, enemy.y);
      }
      if (enemy.type === 'tank' && this.rollLoot(UPGRADES.salvageScanner.tankDropChance)) {
        this.dropItem('salvageScanner', enemy.x - 27, enemy.y);
      }
      const ninja = enemy.type === 'smokeNinja';
      if (ninja && this.rollLoot(.6)) this.dropItem('smokeBomb', enemy.x + 27, enemy.y);
      const lootWave = enemy.bornWave ?? run.wave;
      const crateRate = ninja ? .50 : lead ? Math.min(.65, (lootWave / 10 + 1) / 10) : boss ? 0 : .0012;
      const crateChance = crateRate * (AG.combatLive(this.now()) ? Math.min(1, .35 + .65 * (lootWave - 1) / 29) : 1);
      if (crateChance && this.rollLoot(crateChance)) {
        this.dropItem(this.random() < .25 ? 'shipCrate' : 'upgradeCrate', enemy.x - 31, enemy.y);
      }
    }

    spawnTestPickups(type, count) {
      const run = this.run;
      const state = this.state === 'paused' ? this.resumeState : this.state;
      if (!this.testing || !run || run.practice || !['playing', 'intermission'].includes(state) ||
          !Object.hasOwn(AG.ITEMS, type) || !AG.itemAvailable(type, this.now()) || !AG.canAwardItem(this.profile, type) ||
          !Number.isSafeInteger(count) || count < 1 || count > AG.MAX_TEST_PICKUP_COUNT ||
          !Number.isSafeInteger(this.itemCount(type) + count)) return false;
      if (count >= AG.STACKED_TEST_PICKUP_MIN) {
        this.dropItem(type, run.player.x, run.player.y - 100, count);
      } else {
        const columns = Math.min(21, Math.ceil(Math.sqrt(count * 2)), count);
        const rows = Math.ceil(count / columns);
        const bottom = Math.max(70, run.player.y - 100);
        const horizontalGap = 34;
        const verticalGap = Math.min(28, (bottom - 22) / Math.max(1, rows - 1));
        const width = (columns - 1) * horizontalGap;
        const left = clamp(run.player.x - width / 2, 22, WIDTH - 22 - width);
        for (let i = 0; i < count; i++) {
          this.dropItem(type, left + (i % columns) * horizontalGap, bottom - Math.floor(i / columns) * verticalGap);
        }
      }
      return true;
    }

    dropItem(type, x, y, amount = 1, enemyDrop = false) {
      if (type === 'fieldChest' && this.random() < .4) type = 'alienChest';
      this.run.drops.push({ type, amount, x: clamp(x, 22, WIDTH - 22),
        y: clamp(y, 22, HEIGHT - 22), age: 0, size: 16, enemyDrop });
    }

    snowmanMultiplier() {
      return this.run.ship.frame === 'snowman' && this.run.snowfall > 0 ? 1.4 : 1;
    }

    maxHull() {
      return this.run.ship.hull * (this.run.ufo?.hullMultiplier ?? 1) * this.snowmanMultiplier() * this.snowflakeMultiplier();
    }

    startHatSnowfall() {
      const run = this.run;
      const previousHull = this.maxHull();
      run.hatSnow = AG.SNOWFALL_SECONDS;
      run.hatFlakeIn = 0;
      run.hatFlake = null;
      this.repair(this.maxHull() - previousHull, false);
      this.notify('upgrade', 'Santa Hat snowfall · 1.5× ship stats');
    }

    updateHatSnowfall(dt) {
      const run = this.run;
      if (run.hatFlake) run.hatFlake.age += dt;
      if (!(run.hatSnow > 0)) return;
      run.hatSnow = Math.max(0, run.hatSnow - dt);
      if (run.hatSnow === 0) {
        run.player.hp = Math.min(run.player.hp, this.maxHull());
        return;
      }
      run.hatFlakeIn = (run.hatFlakeIn ?? 0) - dt;
      if (run.hatFlakeIn <= 0) {
        run.hatFlake = { x: run.player.x, y: run.player.y - 22, age: 0 };
        run.hatFlakeIn += 4;
      }
    }

    startSnowfall() {
      const run = this.run;
      if (!AG.snowSeason(this.now()) || run.snowfall > 0 || run.practice) return false;
      const previousHull = this.maxHull();
      const isBlizzard = run.previewDrop === 'blizzard' || (run.previewDrop !== 'snowfall' && this.random() < .10);
      run.snowfall = AG.SNOWFALL_SECONDS;
      this.repair(this.maxHull() - previousHull, false);
      const add = (type, delay, size, amount = 1) => run.drops.push({
        type, x: 25 + this.random() * (WIDTH - 50), y: -size, size, fallDelay: delay, age: 0, amount
      });
      const flakes = 20 + Math.floor(this.random() * 17);
      const snowballs = 2 + Math.floor(this.random() * 3);
      for (let i = 0; i < flakes; i++) add('snowflake', i * .16, 12);
      for (let i = 0; i < snowballs; i++) add('snowball', 1 + 4 * i / snowballs, 16);
      for (const [id, odds] of Object.entries(AG.CHRISTMAS_DROPS)) {
        const multiplier = id === 'jollyGiftBag' && run.mode === 'christmas' && run.wave >= 50 && run.wave <= 60 ? 2 : 1;
        if (odds.snowfall && this.random() < odds.snowfall * multiplier) add(id, 3.8, SHIPS[id] ? 20 : 18);
      }
      this.notify('upgrade', isBlizzard ? 'Blizzard! Catch Snowflakes and Snowballs' : 'Snowfall · Catch the winter drops');
      return true;
    }

    updateSnowfall(dt) {
      const run = this.run;
      const oldHull = this.maxHull();
      run.snowfall = AG.snowSeason(this.now()) ? Math.max(0, run.snowfall - dt) : 0;
      run.snowCooldown = Math.max(0, run.snowCooldown - dt);
      if (this.maxHull() < oldHull) run.player.hp = Math.min(run.player.hp, this.maxHull());
    }

    lootPullApplies(drop, pull) {
      if (!pull || drop.expired || drop.fallDelay !== undefined) return false;
      const { player } = this.run;
      return Math.hypot(drop.x - player.x, drop.y - player.y) <= player.size * 2 * pull.range;
    }

    collectDrops(dt) {
      const run = this.run;
      const collected = [];
      const checkpoint = this.profile.checkpoint;
      const trackedDrops = checkpoint?.drops?.length ? run.drops.filter(drop => drop.checkpointId != null) : [];
      const { lootPull } = this.upgradeEffects();
      run.drops = run.drops.filter(drop => {
        if (drop.expired) {
          drop.y += 120 * dt;
          if (touches(drop, run.player)) { collected.push(drop); return false; }
          return drop.y < HEIGHT + drop.size;
        }
        if (drop.fallDelay !== undefined) {
          if (drop.type !== 'energyCore' && !AG.snowSeason(this.now())) return false;
          drop.fallDelay -= dt;
          if (drop.fallDelay > 0) return true;
          drop.y += dt * (drop.type === 'snowman' ? 80 : 64);
          if (touches(drop, run.player)) { collected.push(drop); return false; }
          return drop.y < HEIGHT + drop.size;
        }
        const oldAge = drop.age;
        drop.age += dt;
        if (drop.spill && oldAge < .36) {
          const elapsed = Math.min(dt, .36 - oldAge);
          drop.x = clamp(drop.x + drop.spill.vx * elapsed, 22, WIDTH - 22);
          drop.y = clamp(drop.y + drop.spill.vy * elapsed, 22, HEIGHT - 22);
        }
        const pulling = drop.krampusCoin || this.lootPullApplies(drop, lootPull);
        const pause = drop.krampusCoin ? .55 : pulling ? lootPull.delay : 1;
        if (drop.age + 1e-8 < pause) return true;
        const movingFor = Math.max(0, drop.age - pause);
        const elapsed = Math.min(dt, Math.max(0, drop.age - Math.max(pause, oldAge)));
        const speed = Math.min(pulling ? 800 : 140, movingFor * (pulling ? 750 : 180));
        if (pulling) {
          const dx = run.player.x - drop.x;
          const dy = run.player.y - drop.y;
          const distance = Math.hypot(dx, dy);
          const step = Math.min(1, speed * elapsed / Math.max(1, distance));
          drop.x += dx * step;
          drop.y += dy * step;
        } else {
          if (drop.y < FLIGHT_LANE) drop.y = Math.min(FLIGHT_LANE, drop.y + speed * elapsed);
          else if (drop.y > FLIGHT_LANE) drop.y = Math.max(FLIGHT_LANE, drop.y - speed * elapsed);
        }
        if (touches(drop, run.player)) {
          collected.push(drop);
          return false;
        }
        if (!pulling && drop.age >= DROP_FALL_AGE) drop.expired = true;
        return true;
      });
      const savedDropCount = checkpoint?.drops?.length ?? 0;
      if (trackedDrops.length) {
        const activeIds = new Set(run.drops.map(drop => drop.checkpointId));
        const removed = new Set(trackedDrops.map(drop => drop.checkpointId).filter(id => !activeIds.has(id)));
        if (removed.size) checkpoint.drops = checkpoint.drops.filter(drop => !removed.has(drop.checkpointId));
      }
      const removedSavedDrop = savedDropCount !== (checkpoint?.drops?.length ?? 0);
      // Batch shower coins collected in one frame into a single save and notification.
      let shower;
      for (const drop of collected) {
        if (!drop.krampusCoin) continue;
        if (shower) shower.amount += drop.amount;
        else shower = drop;
      }
      for (const drop of collected) {
        if (drop.krampusCoin && drop !== shower) continue;
        if (drop.type === 'energyCore') {
          // Only the Nexus emitted falling Energy Cores in older checkpoints.
          const fromNexus = drop.nexusCore === true || (drop.nexusCore === undefined && Number.isFinite(drop.fallDelay));
          const previouslyCollected = this.profile.nexusCoreCollected;
          if (fromNexus) this.profile.nexusCoreCollected = true;
          if (!this.grantItem(drop.type, drop.amount, true)) {
            this.profile.nexusCoreCollected = previouslyCollected;
            continue;
          }
          if (fromNexus) {
            this.claimPendingAlienEnergyCores();
            if (!previouslyCollected) this.notify('upgrade', 'Energy Cores unlocked from other rewards');
          }
        }
        if (drop.type === 'credit' && this.equippedHat() === 'rubberDuck' &&
            (run.previewDrop === 'duckCoins' || this.random() < .05) && Number.isSafeInteger(drop.amount * 2 + this.credits)) {
          drop.amount *= 2;
          this.notify('upgrade', 'Rubber Duck doubled the Credits');
        }
        const qol = AG.qolActive(this.now());
        if (qol) this.notify('pickup-' + (drop.type === 'credit' ? 'credit' : drop.type === 'gem' ? 'gem' : 'item'));
        this.recordQuest('pickups');
        if (drop.type === 'gem') run.stats.gems += drop.amount;
        const boost = BOOSTS[drop.type];
        const usesOnPickup = boost && drop.enemyDrop;
        const chest = drop.type === 'fieldChest' || drop.type === 'alienChest';
        if (!chest && !usesOnPickup) {
          const totals = run.stats.drops ??= {};
          totals[drop.type] = Math.min(Number.MAX_SAFE_INTEGER, (totals[drop.type] ?? 0) + drop.amount);
        }
        const ranks = Object.keys(AG.RARITIES);
        const rank = id => ranks.indexOf(AG.ITEMS[id]?.rarity ?? 'common');
        if (!run.stats.rarest || rank(drop.type) > rank(run.stats.rarest)) run.stats.rarest = drop.type;
        if (chest) {
          const rewards = drop.type === 'alienChest'
            ? AG.sealedAlienChestTotals(drop.amount, this.random, this.now())
            : AG.fieldChestRewards(this.random, drop.amount);
          const tokens = Object.entries(rewards);
          const center = clamp(drop.x, 94, WIDTH - 94);
          tokens.forEach(([type, amount], i) => {
            this.dropItem(type, drop.x, drop.y, amount);
            const token = run.drops.at(-1);
            token.chestReward = true;
            const targetX = center + (i - (tokens.length - 1) / 2) * 52;
            token.spill = { vx: (targetX - drop.x) / .36, vy: -125 - i % 2 * 35 };
          });
          this.notify('upgrade', AG.ITEMS[drop.type].name + ' opened');
        } else if (usesOnPickup) {
          this.discoverItem(drop.type, true);
          for (let i = 0; i < drop.amount; i++) {
            if (!boost.coreWeapon) this.applyBoost(drop.type);
            else if (this.canFireCoreWeapon()) this.fireCoreWeapon();
          }
          this.notify('loot', { type: drop.type, amount: drop.amount });
          this.save();
        } else if (drop.type !== 'energyCore' && this.grantItem(drop.type, drop.amount, true) && drop.type === 'alienToken' && AG.alienRevampActive(this.now())) {
          this.notify('token-reveal', drop.amount);
        }
      }
      if (removedSavedDrop) this.save();
    }
  }

  Object.assign(AG, { Game, dropIsFlashing });
})();
