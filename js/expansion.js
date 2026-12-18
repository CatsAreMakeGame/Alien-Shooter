(() => {
  'use strict';
  const AG = window.AG;
  const { Game, SHIPS, BOSSES, BOOSTS, ITEMS, WIDTH, HEIGHT, MAX_WAVE, clamp } = AG;
  const MODES = { easy: 20, medium: 30, hard: 50, endless: MAX_WAVE, alienSiege: 30, christmas: 60 };
  const ADMIN_PRESET_SHIPS = ['supernova', 'singularity', 'snowman'];
  const EVENT_END = Date.parse('2026-12-01T00:00:00+11:00');
  const MATERIALS = {
    alienToken: { name: 'Alien Token', rarity: 'godly', glyph: '◈', description: 'Redeem one of each eligible Star Gem shop option free per daily reset for 72 hours. Skips daily gift timers and bypasses each eligible shop cooldown once per day. Supernova retirement still applies.' },
    energyCore: { name: 'Energy Core', rarity: 'mythical', glyph: '◉', description: 'Redeem it for Supernova in Quests, or use it to fill your energy and regenerate 6 hull per second for 15 seconds.' },
    alienCore: { name: 'Alien Energy Core', rarity: 'mythical', icon: 'icons/game-icons/items/alien_energy_core.svg', glyph: '◆', description: 'A 50% reward on every Alien Siege Defense victory. Quest 15 consumes one each time you complete the Alien Battle Pass.' },
    alienPermit: { name: 'Alien Crafter', rarity: 'exclusive', icon: 'icons/game-icons/items/xeno_crafter_permit.svg', glyph: '◆', description: 'Use once to permanently unlock Alien Recipes in the Crafter.' },
    vipPassVoucher: { name: 'VIP Pass Voucher', rarity: 'exclusive', icon: 'icons/game-icons/items/vip_pass_voucher.svg', glyph: '◆', description: 'Redeem to unlock Premium Shop access, or VIP Shopper if you already have Premium Shop access.' + (AG.VIP_VOUCHER_CLAIM_ENABLED ? ' Earn one from your Pilot Profile at level ' + AG.VIP_VOUCHER_LEVEL + '.' : '') },
    snowball: { name: 'Snowball', rarity: 'common', icon: 'icons/game-icons/vector-icons/source-pack/Holiday/Snowball/Snowball%2064.png', glyph: AG.testGame ? '✦' : '❄', description: 'Crafted from nine Snowflakes. Spend it to build the giant Christmas snowman.' },
    snowflake: { name: 'Snowflake', rarity: 'common', glyph: AG.testGame ? '✦' : '❄', description: 'Craft a Snow Crystal with four Snowflakes and a Snowball, or use a Snowflake in flight for a 10% combat stat boost for 8 seconds. Energy is unaffected.' },
    slime: { name: 'Slime', rarity: 'common', glyph: '●', description: 'Dropped by green Grunts. Crafts a Slime Cannon. In flight, fling Slime to slow movement and fire rate by 15% for 4 seconds. Cooldown 8 seconds.' },
    uranium: { name: 'Uranium Ore', rarity: 'epic', glyph: '◆', description: 'Found in green asteroids. Used to craft a Radioactive Smoke Bomb.' },
    alienCell: { name: 'Alien Cell', rarity: 'rare', description: 'Used in both Alien recipes.' },
    alienMind: { name: 'Alien Mind', rarity: 'legendary', description: 'Crafted from nine Alien Cells. Place below the ship used in the recipe to craft an Alien Ship.' },
    alienSerum: { name: 'Alien Mind Serum', rarity: 'mythical', description: 'Craft an Alien ship or unlock its Mind Control. From a flight item slot, consume it to control one enemy.' }
  };
  const RECIPES = {
    snowball: { name: 'Snowball', event: true, available: game => AG.snowSeason(game.now()), output: 'snowball', pattern: Array(9).fill('snowflake') },
    snowCrystal: { name: 'Snow Crystal', event: true, available: game => game.now() >= AG.SNOW_START, output: 'snowCrystal', pattern: ['', 'snowflake', '', 'snowflake', 'snowball', 'snowflake', '', 'snowflake', ''] },
    twinCannon: { name: 'Twin Cannon', output: 'twinCannon', gems: 10, pattern: ['nova', 'rocket', 'nova', '', 'quickload', '', '', '', ''], shift: true },
    tripleCannon: { name: 'Triple Cannon', output: 'tripleCannon', gems: 22, pattern: ['nova', 'nova', 'nova', '', 'salvoAmmo', '', '', '', ''], shift: true },
    slimeCannon: { name: 'Slime Cannon', output: 'slimeCannon', gems: 2, ingredients: ['cannon', 'rocket', 'slime'] },
    magnet: { name: 'Loot Magnet', output: 'magnet', pattern: ['', '', '', 'salvageScanner', 'vector', 'salvageScanner', '', '', ''] },
    radioactiveSmoke: { name: 'Radioactive Smoke Bomb', output: 'radioactiveSmoke', gems: 10, pattern: ['', 'nova', '', 'uranium', 'smokeBomb', 'uranium', '', '', ''] },
    ship: { name: 'Alien Ship', event: true, alien: true, gems: 25, pattern: ['alienCell', 'alienSerum', 'alienCell', 'alienCell', 'donor', 'alienCell', 'alienCell', 'alienMind', 'alienCell'] },
    mind: { name: 'Alien Mind', event: true, alien: true, gems: 4, pattern: Array(9).fill('alienCell') },
    serum: { name: 'Alien Mind Serum', event: true, alien: true, gems: 8, pattern: ['alienCell', 'alienCell', 'alienCell', 'alienCell', 'alienMind', 'alienCell', 'alienCell', 'alienCell', 'alienCell'] },
    control: { name: 'Mind Control', event: true, alien: true, gems: 8, ingredients: ['alienShip', 'alienSerum', 'alienMind'] }
  };
  function craftRecipeAvailable(spec, game, scope = 'normal') {
    if (!spec || (spec.available && !spec.available(game))) return false;
    if (!AG.alienRevampActive(game.now())) return Boolean(spec.event || AG.contentActive());
    if (scope === 'alien') return spec.alien === true && (eventActive(game.now()) || game.profile.alienPermitUsed);
    return !spec.alien && Boolean(spec.event || AG.contentActive());
  }

  const BASE_SHIPS = { ...SHIPS };
  Object.assign(ITEMS, MATERIALS);
  for (const [id, icon] of Object.entries({
  "alienChest": "crates/alien-chest.png",
  "gingerbread": "boosts/gingerbread.png",
  "candyCane": "boosts/candy-cane.png",
  "jollyGiftBag": "crates/jolly-gift-bag.png",
  "stocking": "crates/christmas-stocking.png",
  "shipCrate": "crates/spaceship-crate.png",
  "enemyCrate": "crates/enemy-crate.png",
  "upgradeCrate": "crates/upgrade-crate.png",
  "shield": "boosts/shield.png",
  "fortress": "boosts/fortress-shield.png",
  "heal": "boosts/hull-repair.png",
  "nanites": "boosts/nanite-repair.png",
  "overdrive": "boosts/overdrive.png",
  "energyCore": "items/energy-core.png",
  "snowflake": "items/snowflake.png",
  "wispTrail": "trails/wisp-trail.png",
  "rocketTrail": "trails/rocket-trail.png",
  "bubbleTrail": "trails/bubble-trail.png",
  "rainbowTrail": "trails/rainbow-trail.png",
  "christmasTrail": "trails/christmas-trail.png",
  "snowCrystal": "boosts/snow-crystal.png",
  "goldenTrident": "boosts/golden-trident.png",
  "energyOverdrive": "boosts/energy-overdrive.png",
  "rapidFire": "boosts/rapid-fire.png",
  "doubleDamage": "boosts/double-damage.png",
  "vector": "upgrades/vector.png",
  "wings": "upgrades/wings.png",
  "carbon": "upgrades/carbon.png",
  "booster": "upgrades/booster.png",
  "fusion": "upgrades/fusion.png",
  "cannon": "upgrades/pulse-cannon.png",
  "rail": "upgrades/rail-lance.png",
  "nova": "upgrades/nova-emitter.png",
  "rocket": "upgrades/blast-missile.png",
  "seeker": "upgrades/seeker.png",
  "beacon": "upgrades/beacon.png",
  "smokeBomb": "upgrades/smoke-bomb.png",
  "magnet": "upgrades/magnet.png",
  "salvageScanner": "upgrades/salvage-scanner.png",
  "boostBundle": "crates/boost-bundle.png",
  "upgradeBundle": "crates/upgrade-bundle.png",
  "boostCascade": "upgrades/boost-cascade.png",
  "boostOverdrive": "upgrades/boost-overdrive.png",
  "radioactiveSmoke": "upgrades/radioactive-smoke.png",
  "slime": "items/slime.png",
  "uranium": "items/uranium.png",
  "slimeCannon": "upgrades/slime-cannon.png",
  "twinCannon": "upgrades/twin-cannon.png",
  "tripleCannon": "upgrades/triple-cannon.png",
  "quickload": "boosts/quickload.png",
  "salvoAmmo": "boosts/salvo-ammo.png",
  "boostRelay": "upgrades/boost-relay.png",
  "alienCell": "items/alien-cell.png",
  "alienMind": "items/alien-mind.png",
  "alienSerum": "items/alien-serum.png"
})) {
    ITEMS[id].icon = 'icons/game-icons/vector-icons/' + icon;
    ITEMS[id].glyph ??= '◆';
  }
  ITEMS.alienEgg.icon = 'icons/game-icons/items/alien_egg.svg?v=classic-restored';
  ITEMS.alienToken.icon = 'icons/game-icons/items/alien_token.svg';
  if (AG.testGame) {
    AG.testArtworkRevision = '2026-12-14-test-mode-rewards-1';
    const artworkVersion = '?v=' + AG.testArtworkRevision;
    const testIcons = {
      alienMind: 'AlienBrain',
      alienCell: 'AlienCell',
      alienChest: 'AlienChest',
      alienPermit: 'AlienCrafter',
      alienEgg: 'AlienEgg',
      energyCore: 'AlienEnergyCore',
      alienCore: 'AlienEnergyCore',
      alienSerum: 'AlienMindSerum',
      alienToken: 'AlienToken',
      boostBundle: 'BoostBundle',
      stocking: 'ChristmasStocking',
      enemyCrate: 'EnemyCrate',
      jollyGiftBag: 'JollyGiftBag',
      slime: 'Slime',
      snowball: 'Snowball',
      snowflake: 'Snowflake',
      shipCrate: 'SpaceshipCrate',
      upgradeBundle: 'UpgradeBundle',
      upgradeCrate: 'UpgradeCrate',
      uranium: 'UraniumOre',
      vipPassVoucher: 'VIPPassVoucher'
    };
    for (const [id, filename] of Object.entries(testIcons)) {
      ITEMS[id].icon = 'icons/game-icons/items/test/' + filename + '.svg' + artworkVersion;
    }
  }
  AG.applyItemIcons = function () {
    if (AG.itemIconsActive || Date.now() < AG.releaseAt('itemIcons')) return false;
    const icons = {
      alienMind: 'AlienMind',
      alienCell: 'AlienCell',
      alienChest: 'AlienChest',
      alienPermit: 'AlienCrafter',
      alienEgg: 'AlienEgg',
      energyCore: 'EnergyCore',
      alienCore: 'AlienEnergyCore',
      alienSerum: 'AlienMindSerum',
      alienToken: 'AlienToken',
      boostBundle: 'BoostBundle',
      stocking: 'ChristmasStocking',
      enemyCrate: 'EnemyCrate',
      jollyGiftBag: 'JollyGiftBag',
      slime: 'Slime',
      snowball: 'Snowball',
      snowflake: 'Snowflake',
      shipCrate: 'SpaceshipCrate',
      upgradeBundle: 'UpgradeBundle',
      upgradeCrate: 'UpgradeCrate',
      uranium: 'UraniumOre',
      vipPassVoucher: 'VIPPassVoucher'
    };
    for (const [id, filename] of Object.entries(icons)) {
      ITEMS[id].icon = 'icons/revamp-20261215/items/' + filename + '.svg';
    }
    ITEMS.coreRegen.icon = ITEMS.energyCore.icon;
    AG.itemIconsActive = true;
    return true;
  };
  ITEMS.coreRegen.icon = ITEMS.energyCore.icon;
  AG.applyItemIcons();
  AG.applyTrailIcons = function () {
    if (AG.trailIconsActive || Date.now() < AG.releaseAt('trailIcons')) return false;
    for (const name of ['BubbleTrail', 'ChristmasTrail', 'RainbowTrail', 'RocketTrail', 'WispTrail']) {
      const id = name[0].toLowerCase() + name.slice(1);
      ITEMS[id].icon = 'icons/revamp-20261216/trails/' + name + '.svg';
    }
    AG.trailIconsActive = true;
    return true;
  };
  AG.applyTrailIcons();
  const clone = value => JSON.parse(JSON.stringify(value));
  const checkpointKeys = ['hatFlakeIn', 'hatSnow', 'slimeItemCooldown', 'blinkLeft', 'blinkCooldown', 'level', 'xp', 'score', 'energy', 'ufo', 'shieldHp', 'shieldCooldowns', 'escaped', 'deployed', 'serumCooldown', 'total', 'spawned', 'resolved', 'killed', 'targetMode', 'boosts', 'aegisCooldown', 'aegisShield', 'mindCooldown', 'stats', 'drops', 'boostCycleOn', 'boostCycleDelay', 'cleared', 'activeSeconds', 'loadout', 'energyOverdrive', 'overdriveTick', 'overdriveSuppressed', 'controlSequence', 'enemySmoke', 'smokeDamageIn', 'asteroidDelay', 'asteroidField', 'asteroids', 'barrage', 'sleighs', 'sleighDraining', 'sleighChargeCount', 'sleighChargeSlow', 'snowfall', 'snowCooldown', 'snowShotCount', 'tridentCooldown', 'tridentWave50Used', 'tridentWave50Queued'];
  const eventActive = (time = Date.now()) => time < EVENT_END;
  const siegeModeAvailable = (time = Date.now()) => eventActive(time) && AG.siegeLive(time);
  const mainBoss = (wave, mode) => wave >= 10 && wave % 10 === 0 ?
    mode === 'christmas' && wave === 60 ? 'krampus' : mode === 'alienSiege' && wave === 30 ? 'alienKing' : Object.keys(BOSSES)[Math.min(wave / 10 - 1, 4)] : null;

  function crateRoll(crate, random = Math.random) {
    let value = random() * 100;
    const tier = crate.outcomes.find(entry => (value -= entry.weight) < 0) ?? crate.outcomes.at(-1);
    return { id: tier.items[Math.floor(random() * tier.items.length)], rarity: tier.rarity };
  }

  function gamma(shape, random) {
    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (let attempt = 0; ; attempt++) {
      const rng = attempt < 32 ? random : Math.random;
      const normal = Math.sqrt(-2 * Math.log(Math.max(Number.MIN_VALUE, 1 - rng()))) * Math.cos(2 * Math.PI * rng());
      const base = 1 + c * normal;
      if (base <= 0) continue;
      const v = base ** 3;
      const u = rng();
      if (u < 1 - .0331 * normal ** 4 ||
          Math.log(u) < .5 * normal ** 2 + d * (1 - v + Math.log(v))) return d * v;
    }
  }

  function binomial(count, probability, random) {
    let successes = 0;
    // Split by a beta-distributed order statistic to avoid one roll per crate.
    while (count > 64 && probability > 0 && probability < 1) {
      const split = Math.floor(count / 2) + 1;
      const left = gamma(split, random);
      const right = gamma(count - split + 1, random);
      const pivot = left / (left + right);
      if (pivot <= probability) {
        successes += split;
        count -= split;
        probability = (probability - pivot) / (1 - pivot);
      } else {
        count = split - 1;
        probability /= pivot;
      }
    }
    if (probability >= 1) return successes + count;
    if (probability > 0) for (let i = 0; i < count; i++) if (random() < probability) successes++;
    return successes;
  }

  function crateTotals(crate, count, random) {
    const totals = new Map();
    if (count <= 1000) {
      for (let i = 0; i < count; i++) {
        const { id } = crateRoll(crate, random);
        totals.set(id, (totals.get(id) ?? 0) + 1);
      }
      return totals;
    }
    const outcomes = crate.outcomes.flatMap(tier => tier.items.map(id => [id, tier.weight / tier.items.length]));
    let remainingWeight = outcomes.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [index, [id, weight]] of outcomes.entries()) {
      const amount = index === outcomes.length - 1 ? count : binomial(count, weight / remainingWeight, random);
      if (amount) totals.set(id, (totals.get(id) ?? 0) + amount);
      count -= amount;
      remainingWeight -= weight;
    }
    return totals;
  }

  function repairAdjustedWeights(entries) {
    const repairWeight = entries.reduce((sum, [id, weight]) => sum + (BOOSTS[id]?.repair ? weight : 0), 0);
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    if (!repairWeight || repairWeight === total) return entries;
    const factor = Math.min(AG.REPAIR_DROP_MULTIPLIER, total / repairWeight);
    const otherFactor = (total - repairWeight * factor) / (total - repairWeight);
    return entries.map(([id, weight]) => [id, weight * (BOOSTS[id]?.repair ? factor : otherFactor)]);
  }

  function pickBoost(pool, random, curve = 1) {
    const chances = pool.map((id, i) => [id,
      ((i + 1) / pool.length) ** (1 / curve) - (i / pool.length) ** (1 / curve)]);
    let roll = random();
    return repairAdjustedWeights(chances).find(([, weight]) => (roll -= weight) < 0)?.[0] ?? pool.at(-1);
  }

  function bundleTotals(spec, count, random) {
    const [min, max] = spec.bundle;
    const sizes = Array.from({ length: max - min + 1 }, (_, index) => min + index);
    const roll = (items, amount) => crateTotals({ outcomes: [{ items, weight: 100 }] }, amount, random);
    const rewards = {};
    const ranks = Object.keys(AG.RARITIES);
    const limited = AG.liveCrate('upgradeCrate').outcomes.flatMap(tier =>
      tier.items.filter(id => spec.pool.includes(id) && ranks.indexOf(AG.UPGRADES[id]?.rarity) >= ranks.indexOf('legendary'))
        .map(id => ({ items: [id], weight: tier.weight / tier.items.length / 3 })));
    const pool = spec.pool.filter(id => !limited.some(tier => tier.items[0] === id));
    const totalWeight = limited.reduce((sum, tier) => sum + tier.weight, 0);
    const slots = limited.length ? crateTotals({ outcomes: [...limited, { items: [''], weight: 100 - totalWeight }] }, count, random) :
      new Map([['', count]]);
    for (const [rareItem, copies] of slots) {
      if (rareItem) rewards[rareItem] = copies;
      for (const [size, bundles] of roll(sizes, copies)) {
        const ordinary = size - Number(Boolean(rareItem));
        // Each bundle draws all full sets, then a uniform subset for the remaining items.
        const full = Math.floor(ordinary / pool.length);
        if (full) for (const id of pool) rewards[id] = (rewards[id] ?? 0) + full * bundles;
        const remainder = ordinary % pool.length;
        if (!remainder) continue;
        const subsetMasks = [];
        const repairIndexes = pool.map((id, i) => BOOSTS[id]?.repair ? 1 << i : 0).reduce((mask, bit) => mask | bit, 0);
        for (let mask = 1; mask < 2 ** pool.length; mask++) {
          let bits = 0;
          for (let value = mask; value; value &= value - 1) bits++;
          if (bits === remainder) subsetMasks.push(mask);
        }
        let picks;
        if (repairIndexes) {
          const repairs = pool.filter(id => BOOSTS[id]?.repair).length;
          const baseline = remainder * repairs / pool.length;
          const maximum = Math.min(repairs, remainder);
          const ideal = Math.min(maximum, baseline * AG.REPAIR_DROP_MULTIPLIER);
          const blend = maximum > baseline ? (ideal - baseline) / (maximum - baseline) : 0;
          const preferred = subsetMasks.filter(mask => {
            let selected = 0;
            for (let bits = mask & repairIndexes; bits; bits &= bits - 1) selected++;
            return selected === maximum;
          });
          picks = crateTotals({ outcomes: [
            { weight: 100 * (1 - blend), items: subsetMasks },
            { weight: 100 * blend, items: preferred }
          ].filter(tier => tier.weight > 0) }, bundles, random);
        } else picks = roll(subsetMasks, bundles);
        for (const [mask, copies] of picks) {
          pool.forEach((id, index) => {
            if (mask & (1 << index)) rewards[id] = (rewards[id] ?? 0) + copies;
          });
        }
      }
    }
    for (const [id, chance] of Object.entries(spec.bonus ?? {})) {
      const amount = binomial(count, chance, random);
      if (amount) rewards[id] = (rewards[id] ?? 0) + amount;
    }
    return rewards;
  }

  function alienEggTotals(spec, count, random) {
    const cells = crateTotals({ outcomes: [{ weight: 100, items: [3, 4, 5] }] }, count, random);
    const mind = binomial(count, spec.mindChance, random);
    const serum = binomial(count, spec.serumChance, random);
    const pilotXp = (count * 2 - mind - serum) * spec.fallbackXp;
    const rewards = { alienCell: [...cells].reduce((sum, [quantity, eggs]) => sum + quantity * eggs, 0) };
    if (mind) rewards.alienMind = mind;
    if (serum) rewards.alienSerum = serum;
    return { rewards, pilotXp };
  }

  function alienChestSeasonalPool(now) {
    return AG.snowSeason(now) ? ['snowflake', 'snowCrystal', 'jollyGiftBag'] :
      eventActive(now) ? ['alienCell', 'alienMind', 'alienSerum'] : [];
  }

  function fieldChestRewards(random, count = 1) {
    const credit = count === 1 ? 12 + Math.floor(random() * 17) : uniformLootTotal(12, 28, count, random);
    const gem = count === 1 ? Number(random() < .03) : binomial(count, .03, random);
    return gem ? { credit, gem } : { credit };
  }

  function uniformLootTotal(min, max, count, random, quantity = amount => amount) {
    return [...crateTotals({
      outcomes: [{ weight: 100, items: Array.from({ length: max - min + 1 }, (_, i) => min + i) }]
    }, count, random)].reduce((sum, [amount, copies]) => sum + quantity(amount) * copies, 0);
  }

  function stockingTotals(count, random) {
    const outcomes = [
      { weight: 20, items: ['jollyGiftBag'] }, { weight: 48, items: ['snowflake'] },
      { weight: 31.5, items: ['snowball'] }, { weight: .5, items: ['santa'] }
    ];
    const rewards = {};
    for (const [id, amount] of crateTotals({ outcomes }, count, random)) {
      rewards[id] = id === 'snowflake' ? uniformLootTotal(8, 18, amount, random, value => Math.round(value / 3)) : amount;
    }
    return rewards;
  }

  function sealedAlienChestTotals(count, random, now) {
    const rewards = { credit: uniformLootTotal(25, 75, count, random) };
    const gemRolls = binomial(count, .12, random);
    if (gemRolls) rewards.gem = uniformLootTotal(1, 3, gemRolls, random);
    const tokens = binomial(count, AG.ALIEN_TOKEN_ODDS, random);
    if (tokens) rewards.alienToken = tokens;
    const seasonal = alienChestSeasonalPool(now);
    if (seasonal.length) {
      const seasons = crateTotals({ outcomes: seasonal.map((id, index) => ({ weight: [60, 30, 10][index], items: [id] })) },
        binomial(count, .30, random), random);
      for (const [id, amount] of seasons) if (amount) rewards[id] = amount;
    }
    return rewards;
  }

  function jollyGiftTotals(count, random, profile, now = Date.now()) {
    const totals = {};
    const rates = { common: 1, rare: .65, epic: .35, legendary: .16, mythical: .07, godly: .025, exclusive: .02 };
    const newAliens = Object.entries(BASE_SHIPS).filter(([, ship]) =>
      ship.frame !== 'santa' && canAlienateShip(ship) && ['mythical', 'godly'].includes(ship.rarity) &&
      !Object.values(profile?.alienShips ?? {}).some(alien => alien.donor === ship.name));
    const tiers = Object.entries(rates).flatMap(([rarity, rate]) => {
      const items = Object.entries(ITEMS)
        .filter(([id, item]) => !Object.hasOwn(AG.HATS, id) && !['energyOverdrive', 'coreRegen', 'fieldChest', 'alienPermit', 'vipPassVoucher', 'stocking', 'jollyGiftBag', 'hotChocolate'].includes(id) &&
          AG.itemAvailable(id, now) && AG.canAwardItem(profile, id) && (item.rarity ?? 'common') === rarity)
        .map(([id]) => id);
      for (const [id, ship] of newAliens) if (ship.rarity === rarity) items.push('giftAlien:' + id);
      const rarer = AG.trailsActive(now) ? items.filter(id =>
        id === 'giftAlien:singularity' || id === 'giftAlien:snowman' || ['Singularity', 'Snowman'].includes(SHIPS[id]?.donor)) : [];
      return [{ rarity, items: items.filter(id => !rarer.includes(id)), weight: (items.length - rarer.length) * rate },
        { rarity, items: rarer, weight: rarer.length * rate * .8 }];
    }).filter(tier => tier.items.length);
    const weights = repairAdjustedWeights(tiers.flatMap(tier => tier.items.map(id => [id, tier.weight / tier.items.length])));
    const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
    const outcomes = weights.filter(([, weight]) => weight > 0).map(([id, weight]) => ({ items: [id], weight: 100 * weight / total }));
    for (const [id, quantity] of crateTotals({ outcomes }, count * 3, random)) {
      const amount = id === 'credit' ? uniformLootTotal(150, 350, quantity, random) :
        id === 'gem' ? uniformLootTotal(2, 4, quantity, random) : quantity;
      totals[id] = (totals[id] ?? 0) + amount;
    }
    return totals;
  }

  function recipeCost(id) {
    const gems = RECIPES[id]?.gems ?? 0;
    return { gems, credits: gems * 500 };
  }

  function syncShips(profile) {
    for (const id of Object.keys(SHIPS)) {
      if (Object.hasOwn(BASE_SHIPS, id)) continue;
      delete SHIPS[id];
      delete ITEMS[id];
    }
    Object.assign(SHIPS, profile.alienShips);
    Object.assign(ITEMS, profile.alienShips);
  }

  const canAlienateShip = ship => Boolean(ship && !ship.alien && ship.frame !== 'ufo');

  function createAlien(donor) {
    const name = 'Alien ' + donor.name;
    const hull = Number((donor.hull * 1.15).toFixed(2));
    const damage = Number((donor.damage * 1.15).toFixed(3));
    const delay = donor.delay / 1.15;
    return { name, hull, damage, speed: donor.speed * 1.15, delay,
      energyCapacity: AG.energyCapacity(donor), engines: donor.engines, frame: donor.frame, color: '#8ae86c', rarity: donor.rarity, alien: true, mindControl: false,
      donor: donor.name, donorRarity: donor.donorRarity ?? donor.rarity, donorDamage: donor.donorDamage ?? donor.damage,
      description: hull + ' hull · ' + Math.round(donor.speed * 1.15) + ' speed · ' + damage + ' damage · ' + AG.formatFireRate(delay) + ' · ' + donor.engines + (donor.engines === 1 ? ' engine' : ' engines') };
  }

  Object.assign(Game.prototype, {
    checkpoint() {
      const run = this.run;
      if (this.testing || !run || run.practice) return;
      run.drops.forEach((drop, id) => { drop.checkpointId = id; });
      this.profile.checkpoint = clone({
        wave: run.wave, mode: run.mode, shipId: run.shipId, breakTime: run.breakTime,
        player: { x: run.player.x, y: run.player.y, hp: run.player.hp, regenDelay: run.player.regenDelay },
        anchors: run.tendrils.map(({ anchorX, anchorY }) => ({ anchorX, anchorY })),
        allies: run.enemies.filter(enemy => enemy.allied).map(({ grips, freed, ...enemy }) => enemy),
        ...Object.fromEntries(checkpointKeys.map(key => [key, key === 'enemySmoke' ? run.enemySmoke.map(({ owner, ...puff }) => puff) : run[key]]))
      });
    },

    canContinue() {
      const saved = this.profile.checkpoint;
      return !this.testing && Boolean(saved && (saved.mode !== 'christmas' || AG.christmasModeLive()) && !this.isShipLocked(saved.shipId) && Object.hasOwn(MODES, saved.mode) && Number.isInteger(saved.wave) &&
        saved.wave >= 1 && (saved.wave < MODES[saved.mode] ||
          (saved.wave === MODES[saved.mode] && Number.isFinite(saved.breakTime))) && this.profile.unlocked.includes(saved.shipId) &&
        saved.player?.hp > 0 && saved.stats?.bossKills && Array.isArray(saved.drops) && Array.isArray(saved.allies));
    },

    continueRun() {
      if (!this.canContinue()) return false;
      const saved = clone(this.profile.checkpoint);
      this.start(saved.mode, saved.shipId, false);
      for (const key of checkpointKeys) if (key !== 'level' && key !== 'xp' && Object.hasOwn(saved, key)) this.run[key] = saved[key];
      if (!Object.hasOwn(saved, 'asteroidDelay')) this.run.asteroidDelay = null;
      this.run.killed = saved.killed ?? saved.resolved ?? 0;
      Object.assign(this.run.player, saved.player);
      this.run.player.hp = Math.min(this.run.player.hp, this.maxHull());
      this.run.enemies = saved.allies;
      for (const type of ['shield', 'fortress']) {
        if (this.run.boosts[type]?.length && this.run.shieldHp[type] === undefined) this.run.shieldHp[type] = BOOSTS[type].shieldHp;
      }
      this.run.energy = clamp(this.run.energy, 0, this.run.energyCap);
      if (this.run.ufo) {
        // Restore saves from before Plasma Cannon cooldowns were tracked.
        this.run.ufo = { ...AG.createUfoState(), ...this.run.ufo, targetMode: false, blasts: [], waveBeam: null };
        this.run.ufo.laserEnabled = this.run.ufo.laserEnabled === true;
        this.syncUfoHull();
      }
      this.run.tendrils = (saved.anchors ?? []).map(anchor => ({ ...anchor, captures: new Map() }));
      if (this.run.loadout.ability3 && !this.run.loadout.ability1) this.run.loadout.ability1 = this.run.loadout.ability3;
      else if (this.run.loadout.ability3 && !this.run.loadout.ability2) this.run.loadout.ability2 = this.run.loadout.ability3;
      delete this.run.loadout.ability3;
      this.run.loadout = AG.fitLoadout(this.run.ship, this.run.loadout, this.profile.upgrades);
      if (!this.nativeUltimateEnabled()) {
        this.run.aegisShield = 0;
        this.run.barrage = null;
      }
      if (!this.run.ship.sleigh || !this.nativeUltimateEnabled()) {
        this.run.sleighs = [];
        this.run.sleighDraining = false;
        this.run.sleighChargeCount = 0;
        this.run.sleighChargeSlow = 0;
      } else if (!Object.hasOwn(saved, 'sleighs') && saved.sleigh) {
        this.run.sleighs = [saved.sleigh];
      }
      if (!this.upgradeEffects().vertical) this.run.player.y = HEIGHT - 58;
      // Older checkpoints had no break timer. Resume them at the next wave as before.
      if (!Number.isFinite(saved.breakTime)) {
        this.run.drops.forEach((drop, id) => { drop.checkpointId = saved.drops[id].checkpointId = id; });
        this.profile.checkpoint.drops = clone(saved.drops);
        this.beginWave(saved.wave + 1);
      } else {
        this.run.wave = saved.wave;
        this.run.diff = saved.mode === 'alienSiege' ? AG.siegeDifficulty(saved.wave) : AG.difficultyFor(saved.wave);
        this.run.pending = [];
        this.run.total = saved.total ?? 0;
        this.run.spawned = saved.spawned ?? this.run.total;
        this.run.resolved = saved.resolved ?? this.run.total;
        this.run.killed = saved.killed ?? saved.resolved ?? 0;
        this.run.breakTime = Math.min(saved.breakTime, this.waveBreakTime);
        this.state = 'intermission';
      }
      return true;
    },

    newRun() {
      this.abandonSavedRun();
      this.start();
      this.save();
    },

    shipCount(id) {
      return this.profile.unlocked.includes(id) ? (this.profile.copies[id] ?? 1) : 0;
    },

    useAlienCrafter() {
      if (!this.canVisitBase() || this.profile.alienPermitUsed || !this.itemCount('alienPermit')) return false;
      this.profile.alienPermitUsed = true;
      this.save();
      return true;
    },

    recipe(grid, scope = 'normal') {
      if (!this.canVisitBase() || !Array.isArray(grid) || grid.length !== 9) return '';
      if (craftRecipeAvailable(RECIPES.ship, this, scope)) {
        const donor = grid[4];
        const items = this.profile.materials;
        if (items.alienCell >= 9 && RECIPES.mind.pattern.every((id, index) => grid[index] === id)) return 'mind';
        if (items.alienMind > 0 && items.alienCell >= 8 && RECIPES.serum.pattern.every((id, index) => grid[index] === id)) return 'serum';
        if (this.controlRecipeShip(grid)) return 'control';
        if (this.shipCount(donor) && canAlienateShip(SHIPS[donor]) && items.alienMind > 0 && items.alienSerum > 0 && items.alienCell >= 6 &&
            RECIPES.ship.pattern.every((id, index) => grid[index] === (id === 'donor' ? donor : id))) return 'ship';
      }
      if (!AG.contentActive()) return '';
      const placed = Array.from(grid, id => id || '');
      const selected = placed.filter(Boolean);
      const needed = {};
      for (const id of selected) needed[id] = (needed[id] ?? 0) + 1;
      if (Object.entries(needed).some(([id, count]) => this.itemCount(id) < count)) return '';
      for (const [key, spec] of Object.entries(RECIPES)) {
        if (!spec.output || !craftRecipeAvailable(spec, this, scope)) continue;
        if (spec.pattern) {
          const matches = pattern => pattern.every((id, index) => id === placed[index]);
          if (matches(spec.pattern) || (spec.shift && matches(['', '', '', ...spec.pattern.slice(0, 6)]))) return key;
        } else if (selected.length === spec.ingredients.length && spec.ingredients.every(id => needed[id] === 1)) return key;
      }
      return '';
    },

    controlRecipeShip(grid) {
      const chosen = grid.filter(Boolean);
      const shipId = chosen.find(id => SHIPS[id]?.alien);
      if (chosen.length !== 3 || !shipId || this.isShipLocked(shipId) || !this.shipCount(shipId) || SHIPS[shipId].mindControl ||
          !chosen.includes('alienSerum') || !chosen.includes('alienMind') ||
          !(this.profile.materials.alienSerum > 0) || !(this.profile.materials.alienMind > 0)) return '';
      return shipId;
    },

    addAlien(donor) {
      const ownerUfo = AG.testGame && donor === BASE_SHIPS.ufo && this.isTestOwner?.();
      if (!ownerUfo && !canAlienateShip(donor)) return '';
      let nextId = 1;
      while (this.profile.alienShips['alien-' + nextId]) nextId++;
      const id = 'alien-' + nextId;
      this.profile.alienShips[id] = ownerUfo
        ? { ...donor, name: 'Alienated UFO', alien: true, donor: donor.name }
        : createAlien(donor);
      syncShips(this.profile);
      return id;
    },

    craftPlan(grid, scope = 'normal') {
      const recipe = this.recipe(grid, scope);
      if (!recipe) return { recipe, limit: 0 };
      const output = RECIPES[recipe].output ?? ({ mind: 'alienMind', serum: 'alienSerum' })[recipe];
      const { gems, credits } = recipeCost(recipe);
      const ingredients = new Map();
      for (const id of grid.filter(Boolean)) ingredients.set(id, (ingredients.get(id) ?? 0) + 1);
      const materials = Array.from(ingredients, ([id, count]) => Math.floor(this.itemCount(id) / count));
      const capacity = output ? Number.MAX_SAFE_INTEGER - this.itemCount(output) : 1;
      const limit = Math.min(capacity, ...materials, gems ? Math.floor(this.profile.gems / gems) : Infinity,
        credits ? Math.floor(this.credits / credits) : Infinity);
      return { recipe, output, ingredients, gems, credits, limit };
    },

    craft(grid, scope = 'normal', count = 1) {
      const { recipe, output, ingredients, gems, credits, limit } = this.craftPlan(grid, scope);
      if (!Number.isSafeInteger(count) || count < 1 || count > limit) return '';
      const profile = this.profile;
      const donor = grid[4];
      const pay = () => { profile.gems -= gems * count; profile.credits -= credits * count; };
      if (output) {
        pay();
        for (const [part, used] of ingredients) this.itemStock(part)[part] -= used * count;
        for (const [id, mounts] of Object.entries(profile.loadouts)) {
          profile.loadouts[id] = AG.fitLoadout(SHIPS[id], mounts, profile.upgrades);
        }
        for (const [id, copies] of Object.entries(profile.copyLoadouts)) {
          for (const [copy, mounts] of Object.entries(copies)) {
            const fitted = AG.fitLoadout(SHIPS[id], mounts, profile.upgrades);
            if (Object.keys(fitted).length) copies[copy] = fitted;
            else delete copies[copy];
          }
          if (!Object.keys(copies).length) delete profile.copyLoadouts[id];
        }
        this.grantItem(output, count);
        return output;
      }
      if (recipe === 'control') {
        const id = this.controlRecipeShip(grid);
        pay();
        profile.materials.alienSerum--;
        profile.materials.alienMind--;
        profile.alienShips[id].mindControl = true;
        profile.serumUsed = true;
        this.save();
        return id;
      }
      const id = this.addAlien(SHIPS[donor]);
      if (!id) return '';
      pay();
      profile.materials.alienMind--;
      profile.materials.alienSerum--;
      profile.materials.alienCell -= 6;
      const copies = this.shipCount(donor);
      if (copies > 1) {
        profile.copies[donor] = copies - 1;
        if (profile.copyLoadouts[donor]) delete profile.copyLoadouts[donor][copies];
        if (profile.ship === donor && profile.shipCopy >= copies) profile.shipCopy = copies - 1;
      } else {
        profile.unlocked = profile.unlocked.filter(ship => ship !== donor);
        profile.favoriteShips = profile.favoriteShips.filter(ship => ship !== donor);
        delete profile.alienShips[donor];
        delete profile.loadouts[donor];
        delete profile.copyLoadouts[donor];
        delete profile.copies[donor];
        if (profile.checkpoint?.shipId === donor) profile.checkpoint = null;
        if (profile.ship === donor) {
          profile.ship = id;
          profile.shipCopy = 1;
        }
        syncShips(profile);
      }
      profile.favoriteShipCopies = profile.favoriteShipCopies.filter(key =>
        !key.startsWith(donor + ':') || Number(key.split(':')[1]) < copies);
      this.grantItem(id);
      return id;
    },

    flagshipPrice(id) {
      return this.gemPurchasePrice(id, AG.gemBasePrice(id, SHIPS[id]?.gemPrice, this.now()) * 2 ** this.profile.flagshipPurchases);
    },
    flagshipWait() {
      return this.alienTokenFree('supernova') ? 0 : this.premiumWait(this.profile.flagshipTime, this.profile.flagshipPurchases);
    },

    applyAdminLoadout(donorId, alienated = false) {
      if (!this.testing || !this.canVisitBase() || !ADMIN_PRESET_SHIPS.includes(donorId)) return '';
      const donor = BASE_SHIPS[donorId];
      const id = alienated ? Object.keys(this.profile.alienShips).find(key =>
        this.profile.alienShips[key].donor === donor.name && this.shipCount(key)) || this.addAlien(donor) : donorId;
      const upgrades = { nose: 'tripleCannon', ability1: 'magnet', ability2: 'boostOverdrive',
        leftWing: 'carbon', rightWing: 'carbon', engine1: 'vector', engine2: 'radioactiveSmoke',
        engine3: 'radioactiveSmoke', special: 'beacon' };
      const slots = ['goldenTrident', 'snowCrystal', 'overdrive'];
      const supplies = { [id]: 1, tripleCannon: 1, magnet: 1, boostOverdrive: 1, carbon: 2,
        vector: 1, radioactiveSmoke: 2, beacon: 1, goldenTrident: 1, snowCrystal: 1, overdrive: 150 };
      for (const [item, count] of Object.entries(supplies)) {
        const missing = count - this.itemCount(item);
        if (missing > 0) this.addItem(item, missing);
        this.discoverItem(item, false);
      }
      this.saveShipLoadout(id, 1, AG.fitLoadout(SHIPS[id], upgrades, this.profile.upgrades));
      const { capacity } = AG.UPGRADES.boostOverdrive.boostRelay;
      this.profile.boostReserves.boostOverdrive = { rapidFire: capacity, doubleDamage: capacity, fortress: capacity };
      this.profile.boostSlots = slots;
      if (this.profile.bestPilotLevel < 10) {
        this.profile.bestPilotLevel = 10;
        this.profile.pilotXp = 0;
      }
      return this.equip(id) ? id : '';
    },

    grantEverything() {
      if (!this.testing) return false;
      const silentGrant = { showLoot: false };
      // Testing can grant the UFO before the Battle Pass opens.
      if (!this.shipCount('ufo')) this.addItem('ufo', 1);
      if (AG.testGame && this.isTestOwner?.() && !Object.values(this.profile.alienShips).some(ship => ship.frame === 'ufo')) {
        this.addItem(this.addAlien(BASE_SHIPS.ufo), 1);
      }
      for (const id of Object.keys(BASE_SHIPS).filter(id => AG.itemAvailable(id, this.now()))) if (!this.shipCount(id)) this.grantItem(id, 1, false, silentGrant);
      for (const [id, ship] of Object.entries(BASE_SHIPS)) {
        if (!canAlienateShip(ship) || !AG.itemAvailable(id, this.now())) continue;
        if (!Object.values(this.profile.alienShips).some(alien => alien.donor === ship.name)) {
          this.grantItem(this.addAlien(ship), 1, false, silentGrant);
        }
      }
      for (const [bucket, specs] of [['materials', MATERIALS], ['upgrades', AG.UPGRADES], ['boosts', BOOSTS], ['crates', AG.CRATES], ['trails', AG.TRAILS]]) {
        for (const id of Object.keys(specs)) {
          if (AG.itemAvailable(id, this.now()) && AG.canAwardItem(this.profile, id)) this.profile[bucket][id] = 999;
        }
      }
      for (const id of this.profile.unlocked) {
        if (!this.isShipLocked(id)) this.profile.copies[id] = 999;
      }
      this.profile.bestPilotLevel = 999;
      this.profile.pilotXp = 0;
      if (this.run) { this.run.level = 999; this.run.xp = 0; }
      this.profile.credits = 999999999999;
      this.profile.gems = 999999999999;
      return true;
    },

    setBinding(action, key) {
      const { bindings } = this.profile;
      if (!Object.hasOwn(bindings, action) || !/^[a-z]$/.test(key) || 'wasdpi'.includes(key) ||
          Object.entries(bindings).some(([name, value]) => name !== action && value === key)) return false;
      bindings[action] = key;
      this.save();
      return true;
    },

    alienHit(enemy, source, damage) {
      if (!this.run.practice && eventActive(this.now()) && BOSSES[enemy.type] && damage > 0 &&
          source !== 'ally' && this.rollLoot(AG.cosmeticsLive(this.now()) ? .0009 : .009)) this.dropItem('alienCell', enemy.x, enemy.y);
    },

    rewardAlien(enemy) {
      const run = this.run;
      const boss = BOSSES[enemy.type];
      const { x, y } = enemy;
      if (boss) {
        run.stats.bossKills[enemy.type] = (run.stats.bossKills[enemy.type] ?? 0) + 1;
        if (!this.profile.bounties.includes(enemy.type)) {
          this.profile.bounties.push(enemy.type);
          const amount = boss.tier + 2;
          run.stats.gems += amount;
          this.grantItem('gem', amount);
          this.notify('upgrade', boss.name + ' first defeat · +' + amount + ' Star Gems');
        }
      }
      const dropScale = AG.cosmeticsLive(this.now()) ? .1 : 1;
      if (eventActive(this.now())) {
        if (this.rollLoot((boss ? .06 : .0015) * dropScale)) this.dropItem('alienCell', x, y);
        if (!boss) return;
        if (this.rollLoot(.01 * dropScale)) this.dropItem('alienMind', x - 20, y);
        if (run.wave === 50 && enemy.type === 'nexus' && !this.profile.serumUsed && this.rollLoot(.005 * dropScale)) {
          this.dropItem('alienSerum', x + 20, y);
        }
      } else if (boss) {
        if (dropScale === 1 || this.rollLoot(dropScale)) this.dropItem('alienCell', x, y, 6);
        if (enemy.type === mainBoss(run.wave, run.mode) && this.rollLoot(.5 * dropScale)) this.dropItem('alienMind', x - 20, y);
        if (enemy.type === 'nexus' && (dropScale === 1 || this.rollLoot(dropScale))) this.dropItem('alienSerum', x + 20, y);
      }
    },

    extendTendril() {
      const run = this.run;
      if (this.state !== 'playing' || !run?.ship.alien || run.energy + 1e-8 < 25 || run.enemies.some(enemy => enemy.allied)) return false;
      const { player, tendrils } = run;
      run.energy = Math.max(0, run.energy - 25);
      tendrils.push({ anchorX: player.x <= WIDTH / 2 ? 0 : WIDTH, anchorY: player.y, captures: new Map() });
      return true;
    },

    canEnergyOverdrive() {
      return !!this.run && !this.run.ufo && this.run.energy <= this.run.energyCap + 1e-8 &&
        !this.run.ship.alien && !this.hasSingularityBarrage() && !(this.run.ship.sleigh && this.nativeUltimateEnabled()) && !this.upgradeEffects().laser;
    },

    hasEnergyOverdriveBoost() {
      const run = this.run;
      return run.energyOverdrive && this.canEnergyOverdrive() && (!AG.balanceActive(this.now()) || run.energy > run.energyCap / 4 + 1e-8);
    },

    overdriveStacks() {
      return this.boostCount('overdrive') + Number(this.hasEnergyOverdriveBoost());
    },

    gainEnergy(amount, ceiling = this.run.energyCap, duration = 0) {
      const run = this.run;
      if (run.ufo?.shield > 0 || run.sleighDraining || run.energyOverdrive || run.energy > run.energyCap) return;
      if (run.sleighChargeSlow > 0) {
        const slowedFraction = duration > 0 ? Math.min(duration, run.sleighChargeSlow) / duration : 1;
        amount *= 1 - slowedFraction / 2;
      }
      if (run.energy < ceiling) run.energy = Math.min(ceiling, run.energy + amount);
      this.tryEnergyOverdrive();
    },

    tryEnergyOverdrive() {
      const run = this.run;
      if (!this.canEnergyOverdrive() || run.energyOverdrive || run.overdriveSuppressed ||
          run.energy + 1e-8 < run.energyCap) return false;
      run.energyOverdrive = true;
      run.overdriveTick = 0;
      this.notify('upgrade', 'Energy Overdrive active');
      return true;
    },

    toggleEnergyOverdrive() {
      if (!['playing', 'intermission'].includes(this.state) || !this.canEnergyOverdrive()) return false;
      const run = this.run;
      if (run.energyOverdrive) {
        run.energyOverdrive = false;
        run.overdriveTick = 0;
        run.overdriveSuppressed = run.energy >= run.energyCap;
        return true;
      }
      run.overdriveSuppressed = false;
      return this.tryEnergyOverdrive();
    },

    updateEnergy(dt) {
      const run = this.run;
      const now = this.now();
      if (!this.canEnergyOverdrive()) run.energyOverdrive = false;
      if (run.energyOverdrive && AG.balanceActive(now)) {
        const floor = run.energyCap / 4;
        run.energy = Math.max(floor, run.energy - 5 * dt);
        if (run.energy <= floor + 1e-8) { run.energy = floor; run.energyOverdrive = false; run.overdriveTick = 0; }
      } else if (run.energyOverdrive) {
        run.overdriveTick += dt;
        const intervals = Math.floor((run.overdriveTick + 1e-9) / .25);
        if (intervals) {
          run.overdriveTick -= intervals * .25;
          run.energy = Math.max(0, run.energy - intervals * run.energyCap * .01);
          if (run.energy < 1e-8) {
            run.energy = 0;
            run.energyOverdrive = false;
            run.overdriveTick = 0;
          }
        }
      } else {
        if (run.energy < run.energyCap) run.overdriveSuppressed = false;
        if (run.tendrils.length) run.energy = Math.max(0, run.energy - .5 * run.tendrils.length * dt);
        else if (AG.combatLive(now) && run.ship.frame === 'ufo') {
          this.gainEnergy((run.ufo?.laserEnabled && run.energy >= 100 ? 2 : 2.5) * dt, run.energyCap);
        }
        else if (AG.combatLive(now) && run.ship.alien) this.gainEnergy(3 * dt, run.energyCap);
        else this.gainEnergy(.75 * dt, run.energyCap, dt);
      }
      run.sleighChargeSlow = Math.max(0, run.sleighChargeSlow - dt);
      if (run.energy <= 1e-8 && run.tendrils.length) while (this.retractTendril()) {}
      run.serumCooldown = Math.max(0, (run.serumCooldown ?? 0) - dt);
      if (run.ship.mindControl && run.mindCooldown > 0) {
        run.mindCooldown = Math.max(0, run.mindCooldown - dt);
        if (run.mindCooldown === 0) this.notify('upgrade', 'Mind control ready · select an enemy');
      }
    },

    releaseCapture(tendril, enemy) {
      const capture = tendril.captures.get(enemy);
      enemy.grips = Math.max(0, (enemy.grips ?? 1) - 1);
      this.repair(capture.drained * .35, false);
      tendril.captures.delete(enemy);
    },

    retractTendril() {
      const tendril = this.run?.tendrils.pop();
      if (!tendril) return false;
      for (const enemy of tendril.captures.keys()) this.releaseCapture(tendril, enemy);
      return true;
    },

    updateAlien(dt) {
      const run = this.run;
      if (!run.tendrils.length) return;
      const live = new Set(run.enemies);
      const intersections = new Map();
      for (const tendril of run.tendrils) {
        for (const [enemy, capture] of tendril.captures) {
          if (!live.has(enemy) || enemy.allied) {
            this.releaseCapture(tendril, enemy);
            continue;
          }
          capture.time += dt;
          if (capture.ticks < 8 && capture.time + 1e-8 >= (capture.ticks + 1) * .5) {
            capture.ticks++;
            if (capture.ticks === 4) this.gainEnergy(1);
            const tickDamage = Math.max(2, Number((this.shotDamage(false) * .6).toFixed(2)));
            capture.drained += Math.min(enemy.hp, tickDamage);
            const index = run.enemies.indexOf(enemy);
            if (index >= 0) this.hitEnemy(index, tickDamage, 'tendril');
            if (enemy.hp <= 0) live.delete(enemy);
          }
          if (capture.ticks === 8 || enemy.hp <= 0) {
            (enemy.freed ??= new WeakSet()).add(tendril);
            this.releaseCapture(tendril, enemy);
          }
        }
        const { anchorX, anchorY } = tendril;
        const key = anchorX + ':' + anchorY;
        let candidates = intersections.get(key);
        if (!candidates) {
          candidates = [];
          intersections.set(key, candidates);
          const dx = run.player.x - anchorX;
          const dy = run.player.y - anchorY;
          const lengthSquared = dx * dx + dy * dy;
          const minX = Math.min(anchorX, run.player.x);
          const maxX = Math.max(anchorX, run.player.x);
          const minY = Math.min(anchorY, run.player.y);
          const maxY = Math.max(anchorY, run.player.y);
          for (const enemy of run.enemies) {
            const radius = enemy.size + 9;
            if (enemy.type === 'krampus' || enemy.allied || enemy.y < 0 || enemy.x < minX - radius || enemy.x > maxX + radius ||
                enemy.y < minY - radius || enemy.y > maxY + radius) continue;
            const x = enemy.x - anchorX;
            const y = enemy.y - anchorY;
            const t = lengthSquared ? clamp((x * dx + y * dy) / lengthSquared, 0, 1) : 0;
            if ((x - dx * t) ** 2 + (y - dy * t) ** 2 <= radius ** 2) candidates.push(enemy);
          }
        }
        for (const enemy of candidates) {
          if (!live.has(enemy) || tendril.captures.has(enemy) || enemy.freed?.has(tendril)) continue;
          enemy.grips = (enemy.grips ?? 0) + 1;
          tendril.captures.set(enemy, { time: 0, ticks: 0, drained: 0 });
        }
      }
    },

    mindControl(point) {
      const run = this.run;
      if (this.state !== 'playing' || !run) return false;
      const serum = run.serumAim && this.itemCount('alienSerum') > 0;
      if (!serum && (!run.ship.mindControl || run.mindCooldown > 0)) return false;
      const enemy = run.enemies.find(target => !target.allied && target.y >= 0 &&
        Math.hypot(target.x - point.x, target.y - point.y) <= target.size + 8);
      if (!enemy) return false;
      if (enemy.type === mainBoss(run.wave, run.mode) && enemy.bornWave === run.wave && !enemy.escort) {
        this.notify('upgrade', 'The lead boss resists mind control');
        return true;
      }
      while (this.retractTendril()) {}
      enemy.joinedAtY = enemy.y;
      enemy.controlOrder = ++run.controlSequence;
      enemy.allied = true;
      enemy.frozen = enemy.slimeTime = enemy.poisonTime = 0;
      enemy.regenDelay = 5;
      enemy.alliedFor = BOSSES[enemy.type] ? 60 : null;
      if (enemy.bornWave === run.wave) run.resolved++;
      if (serum) {
        run.serumAim = false;
        run.serumCooldown = 20;
        this.profile.materials.alienSerum--;
        this.recordQuest('boosts');
        this.save();
      } else run.mindCooldown = 25;
      this.notify('upgrade', 'Mind control active');
      return true;
    },

    releaseControlledEnemy(enemy) {
      enemy.allied = false;
      enemy.x = enemy.origin;
      enemy.y = enemy.joinedAtY ?? enemy.y;
      if (enemy.bornWave === this.run.wave) this.run.resolved--;
    },

    releaseMindControl() {
      if (this.state !== 'playing') return false;
      const enemy = this.run.enemies.filter(entry => entry.allied)
        .reduce((latest, entry) => (entry.controlOrder ?? 0) >= (latest?.controlOrder ?? 0) ? entry : latest, null);
      if (!enemy) return false;
      this.releaseControlledEnemy(enemy);
      return true;
    },

    actAsAlly(enemy, dt, followingOnly = false) {
      const run = this.run;
      if (Number.isFinite(enemy.alliedFor)) {
        enemy.alliedFor -= dt;
        if (enemy.alliedFor <= 0) {
          if (!followingOnly) this.releaseControlledEnemy(enemy);
          return false;
        }
      }

      const regenDelay = enemy.regenDelay ?? 5;
      enemy.regenDelay = Math.max(0, regenDelay - dt);
      if (regenDelay < dt) enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * .02 * (dt - regenDelay));
      const allies = run.enemies.filter(entry => entry.allied);
      const index = allies.indexOf(enemy);
      const offset = (index % 2 === 0 ? -1 : 1) * (52 + 27 * Math.floor(index / 2));
      const targetX = clamp(run.player.x + offset, enemy.size, WIDTH - enemy.size);
      const targetY = clamp(run.player.y - 40, 85, HEIGHT - enemy.size);
      const step = Math.min(1, dt * 5);
      enemy.x += (targetX - enemy.x) * step;
      enemy.y += (targetY - enemy.y) * step;

      if (followingOnly) return true;
      const boss = BOSSES[enemy.type];
      enemy.fireIn -= dt;
      if (enemy.fireIn > 0) return;
      let target;
      let nearest = Infinity;
      for (const candidate of run.enemies) {
        if (candidate.allied || candidate.y < 0) continue;
        const distance = Math.hypot(candidate.x - enemy.x, candidate.y - enemy.y);
        if (distance >= nearest) continue;
        nearest = distance;
        target = candidate;
      }
      if (!target) return;
      const speed = 425;
      const lead = Math.min(.65, nearest / speed) * .7;
      const aim = Math.atan2(target.y + (BOSSES[target.type] ? 0 : target.speed * lead) - enemy.y, target.x - enemy.x);
      const count = boss?.shots ?? 1;
      for (let shot = 0; shot < count; shot++) {
        const angle = aim + (shot - (count - 1) / 2) * (boss?.spread ?? 0) * .65;
        run.allyShots.push({ x: enemy.x, y: enemy.y, size: 5, vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed, damage: this.shotDamage(false), color: run.ship.color });
      }
      enemy.fireIn = boss?.cadence ?? (['shooter', 'tank'].includes(enemy.type) ? 1.35 : 1.1);
    },

    fillPractice(kind) {
      const run = this.run;
      Object.assign(run, { practice: kind, enemies: [], shots: [], missiles: [], hostile: [], allyShots: [],
        pending: [], energy: run.energyCap, spawned: 0, resolved: 0 });
      run.player.hp = run.ship.hull;
      const types = kind === 'cluster' ? ['grunt', 'grunt', 'shooter', 'grunt', 'grunt'] : [kind === 'moving' ? 'diver' : 'boss'];
      run.total = types.length;
      types.forEach((type, i) => {
        this.spawn(type);
        const enemy = run.enemies.at(-1);
        enemy.x = enemy.origin = WIDTH / 2 + (i - (types.length - 1) / 2) * 56;
        enemy.y = 245 + i % 2 * 20;
        enemy.hp = enemy.maxHp = kind === 'boss' ? 220 : kind === 'moving' ? 30 : 8;
      });
    },

    startPractice(kind) {
      this.start('hard');
      this.fillPractice(kind);
    }
  });

  Object.assign(AG, { createAlien, canAlienateShip, MODES, ADMIN_PRESET_SHIPS, EVENT_END, MATERIALS, BASE_SHIPS, RECIPES, craftRecipeAvailable, recipeCost, eventActive, siegeModeAvailable, mainBoss, crateRoll, crateTotals, pickBoost, bundleTotals, jollyGiftTotals, stockingTotals, alienEggTotals, fieldChestRewards, sealedAlienChestTotals, syncShips });
})();
