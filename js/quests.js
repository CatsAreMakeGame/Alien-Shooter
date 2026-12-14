(() => {
  'use strict';
  const AG = window.AG;
  const { Game, HEIGHT, WIDTH } = AG;
  const objectives = [
    { key: 'kills', label: 'Defeat enemies', targets: [10, 30, 60, 100, 160, 250] },
    { key: 'pickups', label: 'Collect loot', targets: [5, 15, 30, 55, 90, 140] },
    { key: 'waves', label: 'Clear waves', targets: [2, 5, 10, 16, 25, 40] },
    { key: 'depth', label: 'Clear wave', targets: [3, 7, 12, 20, 30, 50] },
    { key: 'bosses', label: 'Defeat bosses', targets: [1, 2, 3, 5, 8, 12] }
  ];
  const QUEST_CRATES = ['shipCrate', 'upgradeCrate', 'enemyCrate'];
  const QUESTS = Array.from({ length: 30 }, (_, i) => {
    const objective = objectives[i % objectives.length];
    const tier = Math.floor(i / objectives.length);
    const id = i + 1;
    const reward = id === 10 ? { credit: 400, gem: 4, upgradeBundle: 2, boostBundle: 2, randomCrate: 1 } :
      id === 20 ? { credit: 900, gem: 8, upgradeBundle: 4, boostBundle: 4, shipCrate: 1, upgradeCrate: 1, enemyCrate: 1, goldenTrident: 1 } :
      id === 30 ? { credit: 2000, gem: 18, upgradeBundle: 10, boostBundle: 10, shipCrate: 3, upgradeCrate: 3, enemyCrate: 3 } :
      id > 10 ? { credit: 50 + tier * 20, gem: 1 } : { credit: 50 + tier * 20 };
    const target = objective.targets[tier] - (tier && objective.key !== 'depth' ? objective.targets[tier - 1] : 0);
    return { id, key: objective.key, label: objective.label, target, reward };
  });

  const ALIEN_PASS_CRATES = { outcomes: [
    ...QUEST_CRATES.map(id => ({ items: [id], weight: 30 })),
    { items: ['alienEgg'], weight: 10 }
  ] };
  const isAlienPassCrate = id => id === 'randomCrate' || id === 'randomCrateExtra';
  const ALIEN_PASS_REPLAY_PRICE = 25000;

  const ALIEN_QUESTS = [
    ['kills', 100, 'Defeat 100 enemies', { heal: 4 }],
    ['pickups', 80, 'Collect 80 items', { alienCell: 4 }],
    ['waves', 18, 'Clear 18 waves', { rail: 1 }],
    ['bosses', 5, 'Defeat 5 bosses', { nanites: 3 }],
    ['depth', 30, 'Clear wave 30', { randomCrate: 5 }],
    ['kills', 225, 'Defeat 225 enemies', { fusion: 1, doubleDamage: 4 }],
    ['pickups', 170, 'Collect 170 items', { boostBundle: 8, credit: 500 }],
    ['waves', 25, 'Clear 25 waves', { slimeCannon: 1, fortress: 3 }],
    ['bosses', 12, 'Defeat 12 bosses', { carbon: 1, alienCell: 8 }],
    ['depth', 40, 'Clear wave 40', { energyCore: 3, credit: 1000, gem: 2 }],
    ['kills', 400, 'Defeat 400 enemies', { boostRelay: 1, upgradeBundle: 3, gem: 4 }],
    ['pickups', 250, 'Collect 250 items', { fortress: 4, credit: 2000, gem: 6 }],
    ['bosses', 20, 'Defeat 20 bosses', { boostCascade: 1, randomCrate: 3, gem: 8 }],
    ['hardWin', 1, 'Beat Hard Mode', { goldenTrident: 1, randomCrate: 2, randomCrateExtra: 2 }],
    ['endlessWave', 100, 'Reach wave 100 in Endless Mode', { ufo: 1 }]
  ].map(([key, target, label, reward], i) => ({ id: i + 1, key, target, label, reward }));

  const revampObjectives = {
    12: [{ key: 'pickups', target: 250, label: 'Collect 250 items' }, { key: 'easyWin', target: 1, label: 'Beat Easy Mode' }],
    13: [{ key: 'bosses', target: 30, label: 'Defeat 30 bosses' }, { key: 'mediumWin', target: 1, label: 'Beat Medium Mode' }],
    14: [{ key: 'alienEggs', target: 5, label: 'Obtain 5 Alien Eggs' }, { key: 'hardWin', target: 1, label: 'Beat Hard Mode' }]
  };

  const siegeObjectives = {
    10: [{ key: 'easyWin', target: 1, label: 'Beat Easy Mode' }],
    11: [{ key: 'mediumWin', target: 1, label: 'Beat Medium Mode' }],
    12: [{ key: 'hardWin', target: 1, label: 'Beat Hard Mode' }],
    13: [{ key: 'endlessCleared', target: 75, label: 'Clear wave 75 in Endless Mode' }],
    14: [{ key: 'siegeCleared', target: 15, label: 'Clear wave 15 in Alien Siege Defense' }],
    15: [{ key: 'alienSiegeWin', target: 1, label: 'Beat Alien Siege Defense' },
      { key: 'alienCore', target: 1, label: 'Turn in 1 Alien Energy Core' }]
  };

  Object.assign(Game.prototype, {
    alienQuestObjectives(quest) {
      const original = AG.alienRevampActive(this.now()) && revampObjectives[quest.id] || [quest];
      if (!AG.siegeLive(this.now()) || !siegeObjectives[quest.id]) return original;
      return [original[0], ...siegeObjectives[quest.id]];
    },

    alienObjectiveProgress(pass, quest, objective) {
      if (objective.key === 'alienCore') return Math.min(objective.target, this.itemCount('alienCore'));
      const count = objective.key === quest.key ? pass.progress : pass.requirements?.[objective.key];
      return Number.isFinite(count) && count > 0 ? Math.min(objective.target, count) : 0;
    },

    alienPassProgress() {
      const pass = this.profile.alienPass;
      if (!pass || !Number.isInteger(pass.completed) || pass.completed < 0 ||
          pass.completed > ALIEN_QUESTS.length || !Array.isArray(pass.claimed)) {
        this.profile.alienPass = { completed: 0, progress: 0, claimed: [] };
      }
      const current = this.profile.alienPass;
      if (current.version !== 2) {
        if (current.completed >= 14 && !current.claimed.includes(15)) {
          current.completed = current.completed === 15 ? 14 : 13;
          current.progress = 0;
        }
        current.version = 2;
      }
      if (!Number.isFinite(current.progress) || current.progress < 0) current.progress = 0;
      if (!Number.isSafeInteger(current.replays) || current.replays < 0) current.replays = 0;
      if (AG.rewardsLive(this.now())) current.claimed = [...new Set(current.claimed
        .map(id => typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id)
        .filter(id => Number.isInteger(id) && id >= 1 && id <= current.completed))];
      return current;
    },

    alienQuestRewards(id) {
      const reward = ALIEN_QUESTS[id - 1]?.reward;
      if (id === 10) return { ...reward, alienPermit: 1 };
      if (!AG.alienRevampActive(this.now())) return reward;
      if (id === 14) return { goldenTrident: 1, fortress: 8, alienChest: 30 };
      if (id === 15 && this.alienPassProgress().replays) return { ufo: 1, alienChest: 50, alienEgg: 5 };
      return reward;
    },

    syncAlienCrafterPermits(pass = this.alienPassProgress()) {
      const total = pass.replays + Number(pass.completed >= 10);
      const missing = total - this.profile.alienPermitAwarded;
      if (missing <= 0 || !Number.isSafeInteger(this.itemCount('alienPermit') + missing)) return;
      this.profile.alienPermitAwarded = total;
      this.addItem('alienPermit', missing);
      this.discoverItem('alienPermit', false);
      this.save();
    },

    canReplayAlienPass() {
      if (!AG.eventActive(this.now()) || !AG.alienRevampActive(this.now()) || !this.canVisitBase() || this.run?.practice) return false;
      const pass = this.alienPassProgress();
      return pass.completed === ALIEN_QUESTS.length &&
        (AG.rewardsLive(this.now()) || ALIEN_QUESTS.every(quest => pass.claimed.includes(quest.id))) &&
        this.credits >= ALIEN_PASS_REPLAY_PRICE && Number.isSafeInteger(pass.replays + 1);
    },

    replayAlienPass() {
      if (!this.canReplayAlienPass()) return false;
      if (AG.rewardsLive(this.now())) {
        this.claimAllAlienQuests();
        if (!ALIEN_QUESTS.every(quest => this.alienPassProgress().claimed.includes(quest.id))) return false;
      }
      const pass = this.alienPassProgress();
      this.syncAlienCrafterPermits(pass);
      const { replays, pendingEnergyCores = 0 } = pass;
      this.profile.credits -= ALIEN_PASS_REPLAY_PRICE;
      this.profile.alienPass = { version: 2, completed: 0, progress: 0, claimed: [], replays: replays + 1, pendingEnergyCores };
      this.save();
      return true;
    },

    finishTestAlienQuest(all = false) {
      if (!this.testing || !AG.qolActive(this.now()) || !AG.alienPassActive(this.now())) return false;
      const pass = this.alienPassProgress();
      if (pass.completed >= ALIEN_QUESTS.length) return false;
      pass.completed = all ? ALIEN_QUESTS.length : pass.completed + 1;
      this.syncAlienCrafterPermits(pass);
      pass.progress = 0;
      delete pass.requirements;
      return true;
    },

    recordAlienQuest(key, amount = 1) {
      if (!AG.eventActive(this.now()) || !AG.alienPassActive(this.now()) || (!this.run && key !== 'alienEggs' && key !== 'alienCore') || this.run?.practice) return;
      const pass = this.alienPassProgress();
      const quest = ALIEN_QUESTS[pass.completed];
      if (!quest) return;
      const objectives = this.alienQuestObjectives(quest);
      const objective = objectives.find(goal => goal.key === key);
      if (!objective) return;
      const prior = this.alienObjectiveProgress(pass, quest, objective);
      const count = ['depth', 'endlessWave', 'endlessCleared', 'siegeCleared'].includes(key) ? Math.max(prior, amount) : prior + amount;
      const capped = Math.min(objective.target, count);
      if (key === quest.key) pass.progress = capped;
      else if (key !== 'alienCore') {
        if (!pass.requirements || typeof pass.requirements !== 'object' || Array.isArray(pass.requirements)) pass.requirements = {};
        pass.requirements[key] = capped;
      }
      if (objectives.every(goal => this.alienObjectiveProgress(pass, quest, goal) >= goal.target)) {
        if (objectives.some(goal => goal.key === 'alienCore')) this.profile.materials.alienCore--;
        pass.completed++;
        if (pass.completed === 10) this.syncAlienCrafterPermits(pass);
        pass.progress = 0;
        delete pass.requirements;
        this.save();
        this.notify('upgrade', 'Alien Battle Pass · Quest ' + quest.id + ' complete');
      }
    },

    claimAllAlienQuests() {
      if (!AG.rewardsLive(this.now())) return false;
      const { completed } = this.alienPassProgress();
      let claimed = false;
      for (let id = 1; id <= completed; id++) if (this.claimAlienQuest(id, false)) claimed = true;
      if (claimed && AG.qolActive(this.now())) this.notify('celebration');
      return claimed;
    },

    claimAlienQuest(id, celebrate = true) {
      if (!AG.alienPassActive(this.now()) || !this.canVisitBase() || this.run?.practice || !Number.isInteger(id)) return false;
      const reward = this.alienQuestRewards(id);
      const pass = this.alienPassProgress();
      if (!reward || id > pass.completed || pass.claimed.includes(id)) return false;
      const rewards = {};
      const deferredCores = (pass.pendingEnergyCores ?? 0) + (AG.canAwardItem(this.profile, 'energyCore') ? 0 : reward.energyCore ?? 0);
      if (!Number.isSafeInteger(deferredCores)) return false;
      for (const [item, count] of Object.entries(reward)) {
        if (item === 'alienPermit' || !AG.canAwardItem(this.profile, item)) continue;
        if (!isAlienPassCrate(item)) {
          rewards[item] = count;
          continue;
        }
        const crates = id === 5 || AG.alienRevampActive(this.now()) ? [[AG.crateRoll(ALIEN_PASS_CRATES, this.random).id, count]] :
          AG.crateTotals(ALIEN_PASS_CRATES, count, this.random);
        for (const [crate, amount] of crates) rewards[crate] = (rewards[crate] ?? 0) + amount;
      }
      const entries = Object.entries(rewards);
      if (entries.some(([item, count]) => !Number.isSafeInteger(this.itemCount(item) + count))) return false;
      pass.claimed.push(id);
      if (deferredCores) pass.pendingEnergyCores = deferredCores;
      for (const [item, count] of entries) this.addItem(item, count);
      for (const [item] of entries) this.discoverItem(item);
      if (rewards.alienEgg && AG.alienRevampActive(this.now())) this.recordAlienQuest('alienEggs', rewards.alienEgg);
      this.save();
      for (const [type, amount] of entries) this.notify('loot', { type, amount });
      if (celebrate && AG.qolActive(this.now())) this.notify('celebration');
      return true;
    },

    claimPendingAlienEnergyCores() {
      const pass = this.profile.alienPass;
      const amount = Math.min(pass?.pendingEnergyCores ?? 0, Number.MAX_SAFE_INTEGER - this.itemCount('energyCore'));
      if (!Number.isSafeInteger(amount) || amount < 1 || !AG.canAwardItem(this.profile, 'energyCore')) return;
      pass.pendingEnergyCores -= amount;
      if (!this.grantItem('energyCore', amount)) pass.pendingEnergyCores += amount;
    },

    questDay() {
      const day = AG.updateGiftDay(this.now());
      if (this.profile.quests?.day !== day || !Array.isArray(this.profile.quests.claimed) || this.profile.quests.progress == null) {
        this.profile.quests = { day, progress: 0, completed: 0, claimed: [] };
      }
      const daily = this.profile.quests;
      if (!Number.isInteger(daily.completed) || daily.completed < 0 || daily.completed > QUESTS.length) {
        daily.completed = 0;
        while (daily.completed < 30 && daily.claimed.includes(daily.completed + 1)) daily.completed++;
        daily.progress = 0;
      }
      if (!Number.isFinite(daily.progress) || daily.progress < 0) daily.progress = 0;
      return daily;
    },

    questLimit() {
      const level = Math.max(this.profile.bestPilotLevel, this.run?.level ?? 1);
      const unlocked = level >= 20 ? QUESTS.length : 10 + Math.max(0, level - 1);
      return this.testing ? Math.max(unlocked, this.questDay().completed) : unlocked;
    },

    questCount() {
      return new Set(this.questDay().claimed.filter(id => Number.isInteger(id) && id >= 1 && id <= 30)).size;
    },

    recordQuest(key, amount = 1) {
      this.recordAlienQuest(key, amount);
      if (!AG.questsActive(this.now()) || !this.run || this.run.practice) return;
      const daily = this.questDay();
      const quest = QUESTS[daily.completed];
      if (!quest || quest.id > this.questLimit() || quest.key !== key) return;
      daily.progress = key === 'depth' ? Math.max(daily.progress, amount) : daily.progress + amount;
      if (daily.progress >= quest.target) this.completeCurrentQuest(daily);
    },

    completeCurrentQuest(daily) {
      daily.completed++;
      daily.progress = 0;
      this.save();
    },

    claimQuest(id) {
      if (!AG.questsActive(this.now()) || !Number.isInteger(id)) return false;
      const quest = QUESTS[id - 1];
      const daily = this.questDay();
      if (!quest || id > daily.completed || daily.claimed.includes(id) || this.run?.practice) return false;
      const reward = { ...quest.reward };
      if (reward.randomCrate) {
        reward[this.rewardPick(QUEST_CRATES)] = reward.randomCrate;
        delete reward.randomCrate;
      }
      const entries = Object.entries(reward);
      if (entries.some(([item, count]) => !Number.isSafeInteger(this.itemCount(item) + count))) return false;
      daily.claimed.push(id);
      for (const [item, count] of entries) {
        this.addItem(item, count);
        this.discoverItem(item, false);
        this.notify('loot', { type: item, amount: count });
      }
      this.save();
      return true;
    },

    claimAllQuests() {
      const { completed, claimed } = this.questDay();
      let count = 0;
      for (let id = 1; id <= completed; id++) {
        if (!claimed.includes(id) && this.claimQuest(id)) count++;
      }
      return count;
    },

    finishTestQuest(all = false) {
      if (!this.testing || !AG.questsActive(this.now())) return false;
      const daily = this.questDay();
      const target = all ? QUESTS.length : this.questLimit();
      if (daily.completed >= target) return false;
      daily.completed = all ? target : daily.completed + 1;
      daily.progress = 0;
      this.save();
      return true;
    },

    resetDailyQuests() {
      const daily = this.questDay();
      if (!AG.orbitLive() || this.state !== 'home' || this.run?.practice || daily.resetUsed || this.credits < 2000) return false;
      this.profile.credits -= 2000;
      Object.assign(daily, { completed: 0, progress: 0, claimed: [], resetUsed: true });
      this.save();
      return true;
    },

    canClaimQuestSupernova() {
      return this.now() >= AG.SNOW_START && this.questDay().completed === 30 && this.itemCount('energyCore') >= 3 &&
        !this.run?.practice && this.now() - this.profile.questSupernovaTime >= 86400000 &&
        Number.isSafeInteger(this.itemCount('supernova') + 1);
    },

    claimQuestSupernova() {
      if (!this.canClaimQuestSupernova()) return false;
      this.profile.materials.energyCore -= 3;
      this.profile.questSupernovaTime = this.now();
      return this.grantItem('supernova');
    },

    coreBoss() {
      const run = this.run;
      return run?.wave === 50 && run.enemies.find(enemy =>
        enemy.type === 'nexus' && enemy.bornWave === 50 && !enemy.escort && !enemy.allied);
    },

    canFireCoreWeapon() {
      const run = this.run;
      if (!run || !AG.questsActive(this.now()) || (run.ufo && (!AG.christmasModeLive() || run.wave < 50))) return false;
      if (run.wave === 50) {
        return ['playing', 'intermission'].includes(this.state) && !run.tridentWave50Used && !this.coreBoss()?.coreCharged;
      }
      return this.state === 'playing' && (this.itemCooldownsSkipped() || !(run.tridentCooldown > 0)) &&
        run.enemies.some(enemy => !enemy.allied && enemy.type !== 'alienKing');
    },

    fireCoreWeapon() {
      if (!this.canFireCoreWeapon()) return false;
      const run = this.run;
      run.tridentCooldown = AG.orbitLive() ? 60 : 90;
      const boss = this.coreBoss();
      if (run.wave === 50) {
        run.tridentWave50Used = true;
        if (!boss && run.pending.includes('nexus')) {
          run.tridentWave50Queued = true;
          this.notify('upgrade', 'Golden Trident armed for the Nexus Overlord');
          return true;
        }
      }
      this.releaseCoreWeapon(boss);
      return true;
    },

    releaseCoreWeapon(boss) {
      const run = this.run;
      const targets = run.enemies.filter(enemy => !enemy.allied && enemy.type !== 'alienKing');
      run.coreBeam = { x: run.player.x, y: run.player.y, targets, life: .85 };
      if (boss) {
        boss.damageScale = (boss.damageScale ?? run.diff.damage) * 1.4;
        boss.maxHp *= 5;
        boss.hp = boss.maxHp;
        boss.coreCharged = true;
        boss.coreShield = 350;
        boss.coreShieldMax = 350;
        boss.coreShieldIn = 35;
        boss.nextFleetThreshold = 6;
        boss.barrageQueue = [];
        boss.fireIn /= 1.5;
      }
      for (let index = run.enemies.length - 1; index >= 0; index--) {
        const enemy = run.enemies[index];
        if (enemy.allied || enemy === boss || enemy.type === 'alienKing') continue;
        const damage = boss ? enemy.hp : enemy.hp / 2;
        if (!boss) enemy.tridentBar = { time: 1, before: enemy.hp / enemy.maxHp };
        this.hitEnemy(index, damage, 'trident');
      }
      this.notify('upgrade', boss?.coreCharged ? 'Golden Trident · Energy Core exposed' : 'Golden Trident · Enemy health halved');
    },

    dropEnergyCore(enemy) {
      const siege = AG.siegeLive(this.now());
      const amount = siege && this.profile.enhancedNexusDefeated ? 1 + Math.floor(this.random() * 3) : 1;
      if (siege) this.profile.enhancedNexusDefeated = true;
      this.run.drops.push({ type: 'energyCore', amount, size: 18, age: 0, nexusCore: true,
        x: Math.max(20, Math.min(WIDTH - 20, enemy.x)), y: Math.max(20, Math.min(HEIGHT - 20, enemy.y)), fallDelay: 0 });
      if (siege) this.save();
    }
  });
  Object.assign(AG, { QUESTS, QUEST_CRATES, ALIEN_QUESTS, ALIEN_PASS_CRATES, ALIEN_PASS_REPLAY_PRICE, isAlienPassCrate });
})();
