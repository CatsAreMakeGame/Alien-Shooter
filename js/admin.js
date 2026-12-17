(() => {
  'use strict';

  const AG = window.AG;
  // This check only controls local testing. Account permissions are handled separately.
  async function matchesTestingCode(value) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(value), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({
      name: 'PBKDF2', hash: 'SHA-256', iterations: 600000,
      salt: encoder.encode('b13b54469397753a88e80446962cb12e')
    }, key, 256);
    return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('') ===
      'b301696097ac0ad2668e7c1f343ceb5d0d4fff1cc5864abc57a737f576d5ff4e';
  }
  let adminTab = 'main';

  function renderAdmin({ body, game, button, element, dismiss, resumeFlight, enterTesting, exitTesting, refresh, shop, inventory, clearPlayerData, testGame, openTestGame }) {
    if (!game.testing) {
      const form = element('form', '', 'admin-group');
      const label = element('label', 'Access code');
      const input = element('input');
      input.type = 'password';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.required = true;
      label.append(input);
      const submit = button('Unlock testing', () => {}, { primary: true });
      submit.type = 'submit';
      const status = element('p', '', 'admin-status');
      status.setAttribute('role', 'status');
      const actions = element('div', '', 'admin-actions');
      actions.append(submit);
      form.append(label, actions, status);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        const value = input.value.trim();
        input.value = '';
        let correct;
        try {
          correct = await matchesTestingCode(value);
        } catch {
          status.textContent = 'Open the game over HTTPS to use local testing.';
          return;
        } finally {
          submit.disabled = false;
        }
        if (!form.isConnected) return;
        if (!correct) {
          status.textContent = 'Incorrect access code.';
          input.focus();
          return;
        }
        adminTab = 'main';
        enterTesting();
      });
      body.append(form);
      if (clearPlayerData) body.append(button('Clear player data', clearPlayerData));
      return;
    }

    const intro = element('p', testGame ? 'Progress resets when you reload this tab.' :
      'Changes in testing mode stay out of your saved game.', 'panel-note');
    const status = element('p', '', 'admin-status');
    status.setAttribute('role', 'status');
    const phase = game.state === 'paused' ? game.resumeState : game.state;
    const flight = ['playing', 'intermission'].includes(phase);
    const run = flight ? game.run : null;

    function category(name) {
      const section = element('section', '', 'admin-category');
      section.append(element('h3', name));
      body.append(section);
      return section;
    }

    function group(parent, name) {
      const section = element('section', '', 'admin-group');
      section.append(element('h4', name));
      parent.append(section);
      return section;
    }

    function actions(section, ...buttons) {
      const row = element('div', '', 'admin-actions');
      row.append(...buttons);
      section.append(row);
    }

    function select(section, name, choices) {
      const label = element('label', name);
      const field = element('select');
      for (const [value, text] of choices) {
        const option = element('option', text);
        option.value = value;
        field.append(option);
      }
      label.append(field);
      section.append(label);
      return field;
    }

    function waveJump(number) {
      if (!flight) game.start();
      const current = game.run;
      current.enemies = [];
      current.drops = [];
      current.carryWaves = [];
      current.unlimitedTest = number > AG.MODES[current.mode];
      game.beginWave(number);
      resumeFlight();
    }

    function presetLoadouts(parent, alienated = false) {
      const loadouts = group(parent, 'Preset loadouts');
      loadouts.append(element('p', flight ? 'Apply a preset between runs.' :
        'Equip a test ship with its upgrades, boost reserves, and three item slots.', 'panel-note'));
      const feedback = element('p', '', 'admin-status');
      feedback.setAttribute('role', 'status');
      actions(loadouts, ...AG.ADMIN_PRESET_SHIPS.map(id => button((alienated ? 'Alien ' : '') + AG.itemName(id), () => {
        const equipped = game.applyAdminLoadout(id, alienated);
        feedback.textContent = equipped ? AG.itemName(equipped) + ' equipped with its test preset.' : 'Preset could not be applied.';
      }, { disabled: flight })));
      loadouts.append(feedback);
    }

    function jumpTo(time) {
      if (game.advanceTestClock(time - game.now())) refresh();
    }

    function footer() {
      const leave = element('div', '', 'admin-actions');
      leave.append(button(flight ? 'Back to flight' : 'Back', dismiss, { primary: true }),
        button(testGame ? 'Close test game' : 'Exit testing', exitTesting));
      body.append(status, leave);
    }

    const tabs = element('div', '', 'inventory-tabs admin-tabs');
    for (const [id, name] of [['main', 'Main'], ['events', 'Event Features']]) {
      const tab = button(name, () => {
        adminTab = id;
        refresh();
      });
      tab.setAttribute('aria-pressed', String(adminTab === id));
      tabs.append(tab);
    }
    if (!testGame) {
      const launch = element('div', '', 'admin-actions');
      launch.append(button('Test game', openTestGame, { primary: true }));
      body.append(launch);
    }
    body.append(intro, tabs);

    if (adminTab === 'events') {
      const alien = category('Alien Event');
      const pass = group(alien, 'Alien Battle Pass');
      const feedback = element('p', '', 'admin-status');
      feedback.setAttribute('role', 'status');
      function finishAlienPass(all) {
        feedback.textContent = game.finishTestAlienQuest(all) ?
          'Completed through tier ' + game.alienPassProgress().completed + '.' : 'All Battle Pass tiers are complete.';
      }
      const passLocked = !AG.alienPassActive(game.now()) || !AG.qolActive(game.now());
      actions(pass, button('Complete Alien Battle Pass level', () => finishAlienPass(false), { disabled: passLocked }),
        button('Complete all Alien Battle Pass levels', () => finishAlienPass(true), { disabled: passLocked }));
      pass.append(feedback);
      const alienClock = group(alien, 'Event clock');
      actions(alienClock, button('Preview Alien Event', () => jumpTo(AG.EVENT_END - 3600000)),
        button('Jump to Alien Event end', () => jumpTo(AG.EVENT_END + 1000)),
        button('Reset clock', () => { game.testTimeOffset = 0; refresh(); }));
      presetLoadouts(alien, true);
      footer();
      return;
    }

    const christmas = category('Christmas Event');
    const snowman = group(christmas, 'Build the Snowman');
    const snowmanStatus = element('p', '', 'admin-status');
    snowmanStatus.setAttribute('role', 'status');
    const snowSeason = AG.snowSeason(game.now());
    function showSnowmanProgress(message) {
      const percent = AG.snowmanPercent(game.profile.snowmanSnowballs);
      snowmanStatus.textContent = message || percent.toLocaleString(undefined, { maximumFractionDigits: 1 }) + '% built.';
    }
    function finishSnowman(all) {
      const goal = game.finishTestSnowmanMilestone(all);
      showSnowmanProgress(goal ? goal + '% milestone reached. Rewards are ready to claim in Build the Snowman.' : 'The snowman is complete.');
    }
    showSnowmanProgress();
    actions(snowman, button('Complete Battle Pass level', () => finishSnowman(false), { disabled: !snowSeason }),
      button('Complete all Battle Pass levels', () => finishSnowman(true), { disabled: !snowSeason }));
    snowman.append(snowmanStatus);
    if (!snowSeason) actions(snowman, button('Preview Christmas Event', () => jumpTo(AG.SNOW_START + 3600000)));

    const flightTools = category('Flight and combat');
    const progressTools = category('Inventory and progression');
    const shopTools = category('Shops and currency');
    const testTools = category('Testing settings');
    const qol = AG.qolActive(game.now());
    if (qol) {
      const testing = group(flightTools, 'Testing options');
      const god = button('Invulnerability', () => {
        game.testingInvulnerable = !game.testingInvulnerable;
        if (run) run.godMode = game.testingInvulnerable;
        god.setAttribute('aria-pressed', String(game.testingInvulnerable));
      });
      god.setAttribute('aria-pressed', String(game.testingInvulnerable));
      actions(testing, god);
    }
    if (AG.questsActive(game.now())) {
      const quests = group(progressTools, 'Quest testing');
      const questStatus = element('p', '', 'admin-status');
      quests.append(questStatus);
      questStatus.setAttribute('role', 'status');
      function finishQuests(all) {
        questStatus.textContent = game.finishTestQuest(all) ? 'Completed ' + game.questDay().completed + ' quests today.' : 'No unlocked quest remaining.';
      }
      actions(quests, button('Finish 1 quest', () => finishQuests(false)),
        button('Finish all quests', () => finishQuests(true)));
    }
    const timeGroup = group(testTools, 'Test clock');
    const hours = element('input');
    hours.type = 'number';
    hours.min = '.1';
    hours.max = '8760';
    hours.step = '.1';
    hours.value = '1';
    hours.setAttribute('aria-label', 'Hours to skip');
    const clock = element('p', new Date(game.now()).toLocaleString(), 'admin-status');
    clock.setAttribute('role', 'status');
    const showClock = () => { clock.textContent = new Date(game.now()).toLocaleString(); };
    const cooldowns = element('label');
    const skipCooldowns = element('input');
    skipCooldowns.type = 'checkbox';
    skipCooldowns.checked = game.itemCooldownsSkipped();
    skipCooldowns.addEventListener('change', () => { game.skipItemCooldowns = skipCooldowns.checked; });
    cooldowns.append(skipCooldowns, element('span', ' Skip item cooldowns'));
    timeGroup.append(hours, clock, cooldowns);
    if (AG.orbitLive()) {
      const label = element('label');
      const toggle = element('input');
      toggle.type = 'checkbox';
      toggle.checked = game.skipShipCooldowns;
      toggle.addEventListener('change', () => { game.skipShipCooldowns = toggle.checked; });
      label.append(toggle, element('span', ' Skip spaceship ability cooldowns'));
      timeGroup.append(label);
    }
    actions(timeGroup, button('Skip hours', () => {
      const milliseconds = Math.round(hours.valueAsNumber * 3600000);
      if (milliseconds > 0 && game.advanceTestClock(milliseconds)) showClock();
      else clock.textContent = 'Enter a number from 0.1 to 8,760 hours.';
    }), button('Reset clock', () => { game.testTimeOffset = 0; showClock(); }));

    const items = group(progressTools, 'Give yourself an item');
    const categories = [
      ['Ship', AG.SHIPS], ['Upgrade', AG.UPGRADES], ['Boost', AG.BOOSTS], ['Crate', AG.CRATES], ['Item', AG.MATERIALS], ['Trail', AG.TRAILS],
      ['Currency', { credit: AG.ITEMS.credit, gem: AG.ITEMS.gem }],
      ...(run ? [['Pickup', { fieldChest: AG.ITEMS.fieldChest }]] : [])
    ];
    const choices = categories.flatMap(([category, catalog]) => Object.entries(catalog)
      .filter(([id]) => (id !== 'alienChest' || category === 'Pickup' || AG.rewardsLive(game.now())) && AG.itemAvailable(id, game.now()))
      .sort(([, a], [, b]) => a.name.localeCompare(b.name))
      .map(([id, spec]) => [id, category + ' · ' + AG.itemName(id)]));
    const searchLabel = element('label', 'Search items');
    const search = element('input');
    search.type = 'search';
    search.placeholder = 'Name or category';
    searchLabel.append(search);
    items.append(searchLabel);
    const item = select(items, 'Item', choices);
    const amountLabel = element('label', 'Quantity');
    const amount = element('input');
    amount.type = 'number';
    amount.min = '1';
    amount.step = '1';
    amount.value = qol ? game.adminInputs.spawnQuantity ?? '1' : '1';
    if (qol) {
      if (choices.some(([id]) => id === game.adminInputs.spawnItem)) item.value = game.adminInputs.spawnItem;
      amount.addEventListener('input', () => { game.adminInputs.spawnQuantity = amount.value; });
      item.addEventListener('change', () => { game.adminInputs.spawnItem = item.value; });
    }
    amountLabel.append(amount);
    items.append(amountLabel);
    const feedback = element('p', '', 'admin-status');
    feedback.setAttribute('role', 'status');
    item.addEventListener('change', () => { feedback.textContent = ''; });

    function quantity() {
      const count = amount.valueAsNumber;
      const owned = game.itemCount(item.value);
      if (Number.isSafeInteger(count) && count >= 1 && Number.isSafeInteger(owned + count)) return count;
      feedback.textContent = 'Enter a positive whole quantity that keeps your total within the safe number range.';
      amount.focus();
      return null;
    }

    const grant = button('Grant item', () => {
      const count = quantity();
      if (count === null) return;
      const id = item.value;
      const name = AG.itemName(id);
      feedback.textContent = game.grantItem(id, count)
        ? name + ' ×' + count.toLocaleString() + ' added.'
        : 'Could not grant ' + name + '.';
    }, { primary: true });
    const itemActions = [grant, button('Open Inventory', inventory)];
    const spawnPickup = run && button('Spawn item pickup', () => {
      const count = quantity();
      if (count === null) return;
      if (count > AG.MAX_TEST_PICKUP_COUNT) {
        feedback.textContent = 'Enter a quantity up to 10 billion.';
        amount.focus();
        return;
      }
      if (!game.spawnTestPickups(item.value, count)) {
        feedback.textContent = 'Could not spawn that pickup in this match.';
        return;
      }
      const name = AG.itemName(item.value);
      feedback.textContent = count >= AG.STACKED_TEST_PICKUP_MIN
        ? 'Spawned one ' + name + ' pickup carrying ×' + count.toLocaleString() + '.'
        : 'Spawned ' + count.toLocaleString() + ' individual ' + name + ' pickups.';
    });
    if (spawnPickup) itemActions.push(spawnPickup);
    function syncItemActions() {
      grant.disabled = !item.value || item.value === 'fieldChest' || (item.value === 'alienChest' && !AG.rewardsLive(game.now()));
      if (spawnPickup) spawnPickup.disabled = !item.value;
    }
    search.addEventListener('input', () => {
      const previous = item.value;
      const query = search.value.trim().toLowerCase();
      const matches = choices.filter(([id, label]) => id.toLowerCase().includes(query) || label.toLowerCase().includes(query));
      item.replaceChildren(...matches.map(([id, label]) => {
        const option = element('option', label);
        option.value = id;
        return option;
      }));
      if (matches.some(([id]) => id === previous)) item.value = previous;
      if (qol && item.value) game.adminInputs.spawnItem = item.value;
      feedback.textContent = matches.length ? '' : 'No matching items.';
      syncItemActions();
    });
    item.addEventListener('change', syncItemActions);
    syncItemActions();
    if (run) items.append(element('p', 'Up to 511 individual pickups. Quantities from 512 to 10 billion spawn as one pickup.', 'panel-note'));
    actions(items, ...itemActions);
    actions(items, button('Grant everything', () => { game.grantEverything(); refresh(); }, { primary: true }));
    items.append(feedback);
    presetLoadouts(progressTools);
    const wave = group(flightTools, 'Wave controls');
    const speedLabel = element('label', 'Game speed multiplier');
    const speed = element('input');
    speed.type = 'number';
    speed.min = '.25';
    speed.max = '1000';
    speed.step = 'any';
    speed.value = String(game.simulationSpeed);
    speedLabel.append(speed);
    const speedStatus = element('p', 'Current speed · ' + game.simulationSpeed + '×', 'panel-note');
    speedStatus.setAttribute('role', 'status');
    wave.append(speedLabel, speedStatus, element('p', 'Very high speeds are limited by browser performance.', 'panel-note'));
    actions(wave, button('Apply speed', () => {
      speedStatus.textContent = game.setTestSpeed(speed.valueAsNumber)
        ? 'Current speed · ' + game.simulationSpeed + '×' : 'Enter a multiplier from 0.25× to 1,000×.';
    }), button('Reset to 1×', () => {
      game.setTestSpeed(1);
      speed.value = '1';
      speedStatus.textContent = 'Current speed · 1×';
    }));
    const label = element('label', 'Wave number');
    const number = element('input');
    number.type = 'number';
    number.min = '1';
    number.value = String(run?.wave ?? 1);
    number.step = '1';
    label.append(number);
    wave.append(label);
    actions(wave, button('Jump to wave', () => {
      if (Number.isInteger(number.valueAsNumber) && number.valueAsNumber >= 1) waveJump(Math.min(AG.MAX_WAVE, number.valueAsNumber));
      else {
        status.textContent = 'Enter a positive whole wave number.';
        number.focus();
      }
    }), button('Fresh test run', () => { game.start(); resumeFlight(); }));

    if (run) {
      if (flight) {
        const skipLabel = element('label', ' Insta Skip (one wave per second)');
        const autoSkip = element('input');
        autoSkip.type = 'checkbox';
        autoSkip.checked = Boolean(run.testInstaSkip);
        autoSkip.addEventListener('change', () => {
          if (!game.setTestInstaSkip(autoSkip.checked)) autoSkip.checked = Boolean(run.testInstaSkip);
        });
        skipLabel.prepend(autoSkip);
        wave.append(skipLabel);
      }
      actions(wave, button('Clear wave', () => {
        for (const type of run.pending) if (AG.BOSSES[type]) game.spawn(type);
        run.pending.length = 0;
        while (run.enemies.length) game.removeEnemy(0, true);
        run.resolved = run.total;
        game.finishWave();
        dismiss();
      }, { disabled: phase !== 'playing' }), button('Test game over', () => {
        game.finish('gameover');
        dismiss();
      }));

      const pilot = group(progressTools, 'Pilot and currency');
      const god = button('Invulnerability', () => {
        run.godMode = !run.godMode;
        game.testingInvulnerable = run.godMode;
        god.setAttribute('aria-pressed', String(run.godMode));
      });
      god.setAttribute('aria-pressed', String(Boolean(run.godMode)));
      actions(pilot, ...(qol ? [] : [god]), button('Restore hull', () => {
        game.repair(game.maxHull());
        status.textContent = 'Hull restored.';
      }), button('Set hull to 25%', () => {
        run.player.hp = Math.ceil(game.maxHull() / 4);
        status.textContent = 'Hull reduced to 25%.';
      }), button('Level up', () => {
        if (run.level < 50) game.gainXp(AG.xpForLevel(run.level, game.now()) - run.xp);
        status.textContent = 'Pilot level ' + run.level + '.';
      }), button('+1,000 Credits', () => {
        game.grantItem('credit', 1000);
        status.textContent = game.credits + ' Credits available.';
      }));

      const damage = group(flightTools, 'Shot damage');
      const damageLabel = element('label', 'Damage per shot');
      const damageInput = element('input');
      damageInput.type = 'number';
      damageInput.min = '0';
      damageInput.step = 'any';
      damageInput.value = String(game.shotDamage());
      damageLabel.append(damageInput);
      const damageStatus = element('p', run.testDamage == null ? 'Automatic damage' : 'Testing override active', 'admin-status');
      damageStatus.setAttribute('role', 'status');
      damage.append(damageLabel);
      actions(damage, button('Set damage', () => {
        if (!game.setTestDamage(damageInput.valueAsNumber)) {
          damageStatus.textContent = 'Enter a non-negative damage value.';
          damageInput.focus();
          return;
        }
        damageStatus.textContent = 'Each shot now deals ' + game.shotDamage().toLocaleString() + ' damage.';
      }), button('Reset damage', () => {
        game.setTestDamage(null);
        damageInput.value = String(game.shotDamage());
        damageStatus.textContent = 'Automatic damage restored.';
      }));
      damage.append(damageStatus);

      const energy = group(flightTools, 'Ship energy');
      const energyLabel = element('label', 'Custom energy percentage');
      const energyInput = element('input');
      energyInput.type = 'number';
      energyInput.min = '0';
      energyInput.step = 'any';
      energyInput.value = String(run.energy);
      energyLabel.append(energyInput);
      energy.append(energyLabel);
      if (game.hasSingularityBarrage()) energy.append(element('p', 'Barrage needs 100% energy and at least half of the wave remaining.', 'panel-note'));
      actions(energy, button('Set custom energy', () => {
        const value = energyInput.valueAsNumber;
        if (!game.setTestEnergy(value)) {
          status.textContent = 'Enter a valid non-negative percentage, such as 5000.';
          energyInput.focus();
          return;
        }
        status.textContent = 'Ship energy set to ' + value + '%.';
      }), button('Charge to full', () => {
        game.setTestEnergy(run.energyCap);
        energyInput.value = String(run.energyCap);
        status.textContent = 'Ship fully charged.';
      }));

      if (flight) {
        const boostTools = group(flightTools, 'Apply timed boost');
        const boost = select(boostTools, 'Boost', Object.entries(AG.BOOSTS)
          .filter(([, spec]) => spec.duration > 0)
          .map(([id, spec]) => [id, spec.name])
          .sort(([, first], [, second]) => first.localeCompare(second)));
        const durationLabel = element('label', 'Boost duration (seconds)');
        const duration = element('input');
        duration.type = 'number';
        duration.min = '0';
        duration.step = 'any';
        duration.value = String(AG.BOOSTS[boost.value].duration);
        durationLabel.append(duration);
        boostTools.append(durationLabel);
        boost.addEventListener('change', () => { duration.value = String(AG.BOOSTS[boost.value].duration); });
        actions(boostTools, button('Apply boost to ship', () => {
          const seconds = duration.valueAsNumber;
          if (!game.setTestBoost(boost.value, seconds)) {
            status.textContent = 'Enter a positive duration while a test match is active.';
            duration.focus();
            return;
          }
          status.textContent = AG.BOOSTS[boost.value].name + ' activated for ' + seconds.toLocaleString() + ' seconds.';
        }));
      }

      const combat = group(flightTools, 'Enemy testing');
      const enemy = select(combat, 'Enemy type', Object.keys(AG.ENEMIES).filter(id => id !== 'blinker' || AG.blinkerLive(game.now()))
        .map(id => [id, AG.BOSSES[id]?.name ?? (id[0].toUpperCase() + id.slice(1))]));
      if (AG.contentActive()) actions(combat, button('Summon asteroid field', () => {
        if (game.summonAsteroidField()) {
          game.state = phase;
          resumeFlight();
        }
        else status.textContent = 'An asteroid field is already active or flight is unavailable.';
      }));
      actions(combat, button('Spawn enemy', () => {
        game.spawn(enemy.value, true);
        status.textContent = 'Enemy spawned.';
      }, { disabled: phase !== 'playing' }));
    }

    if (!run) {
      const progression = group(progressTools, 'Pilot progression');
      const level = element('p', 'Level ' + game.profile.bestPilotLevel, 'panel-note');
      progression.append(level);
      actions(progression, button('+1 pilot level', () => {
        if (game.grantTestLevel()) level.textContent = 'Level ' + game.profile.bestPilotLevel;
      }));
    }

    const profile = group(shopTools, 'Shop testing');
    actions(profile, button('Reset Merchant', () => {
      const stock = game.resetMerchant();
      if (stock) status.textContent = 'New stock · ' + stock.ids.map(id => AG.ITEMS[id].name).join(' · ');
    }));
    actions(profile, button('+5 Star Gems', () => {
      game.grantItem('gem', 5);
      status.textContent = game.profile.gems + ' Star Gems available.';
    }), button('+5,000 Credits', () => {
      game.grantItem('credit', 5000);
      status.textContent = game.credits + ' Credits available.';
    }));
    if (!flight) actions(profile, button('Open Shop', shop));
    const reset = group(testTools, 'Testing data');
    if (clearPlayerData) actions(reset, button('Clear player data', clearPlayerData));
    actions(reset, button('Clear all testing data', () => {
      reset.replaceChildren(element('h3', 'Delete all testing progress?'),
        element('p', 'This clears the testing run, ships, inventory and currency. Normal progress stays saved.', 'panel-note'));
      actions(reset, button('Clear testing data', () => {
        game.clearTestingData();
        refresh();
      }), button('Cancel', refresh));
    }));
    footer();
    if (qol) for (const input of body.querySelectorAll('input[type="number"]')) {
      if (input === amount) continue;
      const key = input.getAttribute('aria-label') || input.closest('label')?.textContent.trim();
      if (!key) continue;
      if (game.adminInputs[key] !== undefined) input.value = game.adminInputs[key];
      input.addEventListener('input', () => { game.adminInputs[key] = input.value; });
    }
  }

  function renderOwner({ body, game, button, element, dismiss, cloudAuth, canUse, openTesting, resetOnly = false }) {
    const group = element('section', '', 'admin-group');
    const status = element('p', '', 'admin-status');
    status.setAttribute('role', 'status');
    const username = element('input');
    username.type = 'text';
    username.maxLength = 20;
    username.value = cloudAuth.getState().username;
    const recipientLabel = element('label', 'Username');
    recipientLabel.append(username);
    const ownAccount = { uid: cloudAuth.getState().uid, username: username.value };
    let recipient = ownAccount;
    let busy = false;
    let draft = null;
    const confirm = button('', async () => {
      if (!draft || busy || !canUse() || confirm.disabled) return;
      busy = true;
      const request = draft;
      const target = recipient;
      refresh();
      try {
        if (request.kind === 'set') {
          const proceed = await AG.confirmAction({
            title: 'Set inventory count?',
            message: 'Are you sure you want to set ' + target.username + '’s ' + AG.itemName(request.item) +
              ' count to ' + request.amount.toLocaleString() + '? This replaces their current count.',
            action: 'Set count',
            danger: true
          });
          if (!proceed || !canUse() || draft !== request || recipient !== target) return;
        }
        if (request.kind === 'clear' || request.kind === 'everything') {
          await cloudAuth.sendOwnerGrant(recipient, request.grantId, { ...request, ownerCode: code.value });
          code.value = '';
          confirmation.value = '';
          status.textContent = request.kind === 'clear' ? 'Account reset queued for ' + recipient.username + '.' :
            'Everything grant queued for ' + recipient.username + '.';
          status.textContent += ' It applies on sign-in or with Sync now from the main menu.';
        } else if (request.kind === 'spawn') {
          if (!game.run || !inFlight) throw new Error('Pause an active run to spawn a pickup.');
          const { x, y } = game.run.player;
          game.dropItem(request.item === 'alienChest' ? 'fieldChest' : request.item, x, y - 90, request.amount);
          status.textContent = 'Pickup spawned. Collect it to add it to your account.';
        } else if (recipient.uid === ownAccount.uid) {
          if (!game.canVisitBase() || !AG.applyOwnerGrant(game.profile, request)) throw new Error('This change could not be applied.');
          game.save();
          status.textContent = 'Updated ' + recipient.username + '.';
        } else {
          await cloudAuth.sendOwnerGrant(recipient, request.grantId, request);
          status.textContent = 'Sent to ' + recipient.username + '. They can collect it at sign-in or with Sync now.';
        }
        draft = null;
      } catch (error) {
        status.textContent = error.code ? 'Could not send the change. Try again.' : error.message;
      } finally {
        busy = false;
        refresh();
      }
    }, { primary: true });
    const select = button('Select', async () => {
      if (busy || !canUse()) return;
      busy = true;
      const lookup = username.value.trim();
      draft = null;
      confirmation.value = '';
      refresh();
      try {
        recipient = await cloudAuth.findGrantRecipient(lookup);
        status.textContent = recipient ? 'Valid user · ' + recipient.username : 'Invalid user · No matching registered username.';
      } catch (error) {
        recipient = null;
        status.textContent = error.code ? 'Could not look up that account. Try again.' : 'Invalid user · ' + error.message;
      } finally {
        busy = false;
        refresh();
      }
    });

    const code = element('input');
    code.type = 'password';
    code.autocomplete = 'off';
    const codeLabel = element('label', 'Owner code');
    codeLabel.append(code);
    const confirmation = element('input');
    const confirmationLabel = element('label', 'Type the selected username to confirm a reset');
    confirmationLabel.append(confirmation);
    const custom = element('input');
    custom.type = 'checkbox';
    custom.checked = Boolean(game.adminUnlocked);
    const testingPanel = button('Open Admin testing controls', () => { if (canUse() && custom.checked) openTesting?.(); });
    custom.addEventListener('change', () => {
      game.adminUnlocked = canUse() && custom.checked;
      testingPanel.hidden = !game.adminUnlocked;
    });
    testingPanel.hidden = !custom.checked;
    const customLabel = element('label');
    customLabel.append(custom, element('span', 'Enable admin controls, custom crate buying and opening'));

    const picker = element('select');
    const itemGroups = [
      ['Currencies', AG.CURRENCIES], ['Spaceships', AG.SHIPS], ['Upgrades', AG.UPGRADES],
      ['Boosts', AG.BOOSTS], ['Crates & bundles', AG.CRATES], ['Items', AG.MATERIALS], ['Trails', AG.TRAILS]
    ];
    const grouped = new Set();
    const now = game.now();
    function appendOptions(label, ids) {
      const eligible = ids.filter(id => !grouped.has(id) && id !== 'fieldChest' && AG.itemAvailable(id, now));
      if (!eligible.length) return;
      const options = element('optgroup');
      options.label = label;
      for (const id of eligible.sort((a, b) => AG.itemName(a).localeCompare(AG.itemName(b)))) {
        const option = element('option', AG.itemName(id));
        option.value = id;
        options.append(option);
        grouped.add(id);
      }
      picker.append(options);
    }
    for (const [label, catalog] of itemGroups) appendOptions(label, Object.keys(catalog));
    appendOptions('Other', Object.keys(AG.ITEMS));
    const type = element('label', 'Item');
    type.append(picker);
    const amount = element('input');
    amount.type = 'number';
    amount.min = '0';
    amount.max = '1000000';
    amount.step = '1';
    const quantity = element('label', 'Quantity');
    quantity.append(amount);
    const levels = element('input');
    levels.type = 'number';
    levels.value = '1';
    levels.min = '1';
    levels.max = String(AG.ownerLevelMax);
    levels.step = '1';
    const levelQuantity = element('label', 'Number of levels');
    levelQuantity.append(levels);
    const details = element('p', '', 'panel-note');
    const owned = element('p', '', 'panel-note');
    const review = element('div', '', 'owner-review');
    const resetWarning = element('p', '', 'panel-note');
    const actions = element('div', '', 'admin-actions');
    const inFlight = ['playing', 'intermission'].includes(game.state === 'paused' ? game.resumeState : game.state);

    function stage(kind, step) {
      if (!recipient || busy || !canUse()) return;
      const item = kind === 'level' ? '' : picker.value;
      const count = kind === 'level' ? Number(levels.value) : Number(amount.value);
      const min = kind === 'set' ? 0 : 1;
      const max = kind === 'level' ? AG.ownerLevelMax : kind === 'spawn' ? 512 : 1000000;
      if (!(kind === 'level' ? levels.value : amount.value) || !Number.isSafeInteger(count) || count < min || count > max) {
        draft = null;
        status.textContent = 'Enter a whole number from ' + min + ' to ' + max.toLocaleString() + '.';
        refresh();
        return;
      }
      const who = recipient.username;
      const itemText = count.toLocaleString() + ' × ' + (item ? AG.itemName(item) : '');
      const levelText = count + (count === 1 ? ' level' : ' levels');
      const label = kind === 'level' ? (step > 0 ? 'Grant ' + who + ' ' + levelText : 'Remove ' + levelText + ' from ' + who) :
        kind === 'set' ? 'Set ' + who + ' inventory to ' + itemText :
          kind === 'spawn' ? 'Spawn ' + itemText : kind === 'remove' ? 'Remove up to ' + itemText + ' from ' + who : 'Grant ' + who + ' ' + itemText;
      draft = { kind, item, amount: kind === 'level' ? step * count : count, grantId: crypto.randomUUID(), label };
      status.textContent = '';
      refresh();
    }

    const give = button('Give items', () => stage('item'));
    const set = button('Set owned quantity', () => stage('set'));
    const remove = button('Remove items', () => stage('remove'));
    const spawn = button('Spawn pickup', () => stage('spawn'));
    const down = button('Level down', () => stage('level', -1));
    const up = button('Level up', () => stage('level', 1));
    function stageOwnerCommand(kind) {
      if (!recipient || busy || !canUse()) return;
      draft = { kind, grantId: crypto.randomUUID(), label: kind === 'clear' ?
        'Permanently reset data for ' + recipient.username : 'Grant everything to ' + recipient.username };
      refresh();
    }
    const everything = button('Grant 999× everything + 1T Credits and Star Gems', () => stageOwnerCommand('everything'));
    const clear = button('Reset account', () => stageOwnerCommand('clear'));
    code.addEventListener('input', refresh);
    confirmation.addEventListener('input', refresh);
    username.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); select.click(); }
    });
    function refresh() {
      const self = recipient?.uid === ownAccount.uid;
      username.disabled = busy;
      select.disabled = busy;
      picker.disabled = amount.disabled = levels.disabled = busy;
      give.disabled = set.disabled = remove.disabled = down.disabled = up.disabled = busy || !recipient || (self && inFlight);
      spawn.disabled = busy || !self || !inFlight;
      everything.disabled = clear.disabled = busy || !recipient;
      code.disabled = confirmation.disabled = busy;
      const resetting = draft?.kind === 'clear';
      const privileged = resetting || draft?.kind === 'everything';
      codeLabel.hidden = !privileged;
      confirmationLabel.hidden = !resetting;
      resetWarning.hidden = !resetting;
      if (resetting) resetWarning.textContent = 'Reset all saved game data for ' + recipient.username + '? This cannot be undone.';
      confirm.hidden = !draft;
      confirm.disabled = busy || !draft || (privileged && !code.value) ||
        (resetting && confirmation.value.trim().toLowerCase() !== recipient?.username.toLowerCase());
      if (draft) confirm.textContent = draft.label;
      details.textContent = recipient ? 'Selected ' + recipient.username +
        (self ? ' · Pilot level ' + game.profile.bestPilotLevel : '') : 'Select a username first.';
      owned.hidden = !self || !picker.value;
      if (!owned.hidden) owned.textContent = 'Owned ' + game.itemCount(picker.value).toLocaleString();
      review.hidden = !draft;
    }
    username.addEventListener('input', () => {
      status.textContent = '';
      draft = null;
      recipient = null;
      refresh();
    });
    for (const [control, event] of [[picker, 'change'], [amount, 'input'], [levels, 'input']]) control.addEventListener(event, () => {
      draft = null;
      refresh();
    });
    const recipientRow = element('div', '', 'admin-actions');
    recipientRow.append(recipientLabel, select);
    actions.append(give, remove, set, spawn);
    const levelActions = element('div', '', 'admin-actions');
    levelActions.append(levelQuantity, down, up);
    function section(title, ...children) {
      const category = element('section', '', 'admin-category owner-category');
      category.append(element('h3', title));
      const content = element('div', '', 'admin-group');
      content.append(...children);
      category.append(content);
      return category;
    }
    const recipientSection = section('Player', recipientRow, details);
    review.append(resetWarning, codeLabel, confirmationLabel, confirm);
    if (resetOnly) {
      group.append(recipientSection, section('Reset save',
        element('p', 'Clears saved progress, inventory, and settings. The account stays registered.', 'panel-note'), clear));
    } else {
      const date = element('input');
      date.type = 'datetime-local';
      date.required = true;
      date.value = new Date(AG.releaseAt('christmas') + 11 * 3600000).toISOString().slice(0, 16);
      const label = element('label', 'Christmas update · AEDT (UTC+11)');
      label.append(date);
      const feedback = element('p', '', 'admin-status');
      feedback.setAttribute('role', 'status');
      const schedule = button('Set time for everyone', async () => {
        if (!canUse() || schedule.disabled || !date.reportValidity()) return;
        const launch = Date.parse(date.value + '+11:00');
        if (!(launch > Date.now())) {
          feedback.textContent = 'Choose a future date and time.';
          return;
        }
        const display = date.value.replace('T', ' ') + ' AEDT';
        if (!await AG.confirmAction({ title: 'Change global release time?',
          message: 'The Christmas update will unlock for everyone at ' + display + '. Until then, new Christmas runs will be locked.',
          action: 'Set global time' }) || !canUse()) return;
        schedule.disabled = date.disabled = true;
        feedback.textContent = 'Saving global release time…';
        try {
          await cloudAuth.setChristmasTime(launch);
          feedback.textContent = 'Scheduled for everyone · ' + display;
        } catch (error) {
          feedback.textContent = 'Could not schedule the update. ' + error.message;
        } finally {
          schedule.disabled = date.disabled = false;
        }
      });
      const itemFields = element('div', '', 'owner-item-fields');
      itemFields.append(type, quantity);
      group.append(section('Global release', label, schedule, feedback), recipientSection,
        section('Inventory', itemFields, owned, actions),
        section('Pilot levels', levelActions),
        section('Owner commands', everything),
        section('Reset account',
          element('p', 'Clears the selected player’s saved progress, inventory, and settings. The account stays registered.', 'panel-note'), clear),
        section('Testing options', customLabel, testingPanel));
    }
    const response = element('div', '', 'owner-response');
    response.append(review, status);
    body.append(group, response, button('Back', dismiss));
    refresh();
  }

  Object.assign(AG, { renderAdmin, renderOwner });
})();
