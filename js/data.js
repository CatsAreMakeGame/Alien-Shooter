window.AG = (() => {
  'use strict';

  const cosmeticsPreview = new URLSearchParams(location.search).get('preview') === 'cosmetics';
  const testGame = cosmeticsPreview || new URLSearchParams(location.search).get('test') === '1';
  const enemyRevampLaunch = Date.parse('2026-12-14T19:30:00+11:00');
  const enemyRevampLive = () => testGame || Date.now() >= enemyRevampLaunch;
  const christmasModeLive = () => testGame || (releaseSchedule.christmas !== null && Date.now() >= releaseAt('christmas'));
  const orbitLaunch = Date.parse('2026-12-13T20:20:00+11:00');
  const orbitLive = () => !testGame && Date.now() >= orbitLaunch;
  const WIDTH = 900;
  const HEIGHT = 600;
  const LAST_WAVE = 50;
  const MAX_WAVE = 2147483647;
  const SUPPLY_LEVEL = 5;
  const STACKED_TEST_PICKUP_MIN = 512;
  const MAX_TEST_PICKUP_COUNT = 10_000_000_000;
  const AUTO_SKIP_AT = 0.6;
  const ICONS = {
    locked: 'icons/game-icons/vector-icons/ui/locked-supplies.png',
    supplies: 'icons/game-icons/vector-icons/ui/flight-supplies.png'
  };
  const RARITIES = { common: '#d5d9df', rare: '#75df95', epic: '#bc80d6', legendary: '#ffbf51', mythical: '#ff626b', godly: '#8872ff', exclusive: '#58eee2' };
  const formatFireRate = (interval, unit = 'shots/s') => Number((1 / interval).toFixed(2)) + ' ' + unit;
  // Hull, speed, shot interval, damage, engine mounts, silhouette, accent, rarity, price.
  const shipRows = {
    scout: ['Scout', 100, 450, .28, 1, 1, 'dart', '#d5fa74', 'common', 0],
    falcon: ['Falcon', 105, 530, .22, 1.5, 2, 'swept', '#7ed6fb', 'rare', 900],
    bastion: ['Bastion', 175, 380, .30, 2.5, 2, 'block', '#ffd080', 'rare', 1500],
    wraith: ['Wraith', 115, 585, .20, 2, 2, 'split', '#bb8cff', 'rare', 2250],
    tempest: ['Tempest', 140, 515, .22, 3, 2, 'crescent', '#73f2b0', 'epic', 4000],
    solaris: ['Solaris', 160, 490, .23, 3.5, 3, 'delta', '#ff9474', 'epic', 6500],
    leviathan: ['Leviathan', 250, 420, .26, 5.5, 3, 'hex', '#ffbe68', 'legendary', 10500],
    aurora: ['Aurora', 185, 585, .19, 4.5, 3, 'arrow', '#83fff3', 'legendary', 15000],
    comet: ['Comet', 120, 615, .20, 2, 2, 'needle', '#6edaff', 'rare', null],
    eclipse: ['Eclipse', 155, 555, .20, 3.5, 3, 'fang', '#e0a1ff', 'epic', null],
    singularity: ['Singularity', 210, 595, .18, 5, 3, 'star', '#ff81bf', 'mythical', null],
    zenith: ['Zenith', 190, 605, .18, 4.5, 3, 'zenith', '#f9c383', 'legendary', null],
    enemyGrunt: ['Grunt', 110, 440, .26, 1, 1, 'enemyGrunt', '#a4e991', 'common', null],
    enemyShooter: ['Shooter', 130, 475, .21, 2, 2, 'enemyShooter', '#c99dff', 'rare', null],
    enemyDiver: ['Diver', 135, 625, .19, 3, 2, 'enemyDiver', '#ff927c', 'epic', null],
    enemyTank: ['Tank', 220, 410, .26, 4.5, 3, 'enemyTank', '#fbd575', 'epic', null],
    enemyBlinker: ['Blinker', 205, 600, .185, 5, 3, 'enemyBlinker', '#ff8a23', 'mythical', null],
    enemySmokeNinja: ['Smoke Ninja', 195, 590, .185, 4.5, 3, 'enemySmokeNinja', '#cbb4e5', 'legendary', null],
    santa: ['Santa', 193.5, 544.5, .185, 4.5, 3, 'santa', '#e95f61', 'mythical', null],
    snowman: ['Snowman', 220, 610, .185, 5.5, 3, 'snowman', '#d9f7ff', 'godly', null],
    ufo: ['UFO', 185, 550, .20, 4.5, 3, 'ufo', '#a9fb80', 'godly', null],
    supernova: ['Supernova', 245, 635, .165, 6, 3, 'supernova', '#b99aff', 'godly', null]
  };
  const SHIPS = Object.fromEntries(Object.entries(shipRows).map(([id, row]) => {
    const [name, hull, originalSpeed, delay, damage, engines, frame, color, rarity, price] = row;
    const speed = originalSpeed * .8;
    return [id, { name, hull, speed, delay, damage, engines, frame, color, rarity, price,
      description: hull + ' hull · ' + speed + ' speed · ' + damage + ' damage · ' + formatFireRate(delay) + ' · ' + engines + (engines === 1 ? ' engine' : ' engines') }];
  }));
  SHIPS.ufo.specialAbilityCount = 2;
  SHIPS.ufo.ufo = {
    beam: { interval: .1 }, shooter: { interval: .25, damage: 4.5 },
    shieldHull: 3, tractor: { cost: 40, seconds: 3 },
    plasma: { cost: 100, damage: 600, radius: 210, beamCost: 300, duration: 3 }
  };
  Object.assign(SHIPS.supernova, {
    gemPrice: 200,
    ability: { name: 'Nova Aegis', interval: 20, startInterval: 12, capacity: 50 }
  });
  SHIPS.santa.sleigh = { name: 'Sleigh Ride', energyCap: 150, thresholds: [50, 100], drainRate: 10, slowDuration: 5, duration: 8, targetDuration: 6, speed: 340, exitSpeed: 420, damage: 80, damageScale: 12 };
  SHIPS.singularity.barrage = { name: 'Singularity Barrage', energy: 100, shots: 960, duration: 8, sweepPasses: 6, arcDegrees: 120, damageScale: 1.35 };
  const aegisCapacity = ship => contentActive() ? ship.hull * 1.5 : ship.ability?.capacity ?? 0;
  for (const id of ['enemyGrunt', 'enemyShooter', 'enemyDiver', 'enemyTank', 'enemySmokeNinja', 'enemyBlinker']) SHIPS[id].enemyFrame = true;
  const BOSSES = {
    boss: { name: 'Mothership', hp: 110, size: 49, color: '#ff7894', score: 600, tier: 0, shots: 5, spread: .18, cadence: 2.2 },
    prism: { name: 'Prism Carrier', hp: 190, size: 44, color: '#bf8cff', score: 850, tier: 1, shots: 3, spread: .15, cadence: 1.8 },
    dread: { name: 'Iron Dreadnought', hp: 280, size: 53, color: '#ffc26e', score: 1150, tier: 2, shots: 8, spread: .22, cadence: 2.7 },
    phantom: { name: 'Phantom Ark', hp: 360, size: 46, color: '#6ef6d9', score: 1500, tier: 3, shots: 4, spread: .1, cadence: 1.6 },
    nexus: { name: 'Nexus Overlord', hp: 500, size: 57, color: '#fa83d9', score: 2100, tier: 4, shots: 9, spread: .27, cadence: 2.45 },
    krampus: { name: 'Krampus', hp: 650, size: 71.25, color: '#ed5267', score: 2400, tier: 5, shots: 5, spread: .19, cadence: 2.6 },
    alienKing: { name: 'The Alien King', hp: 4200, size: 61, color: '#a7f964', score: 2800, tier: 5, shots: 5, spread: .19, cadence: 2.9 }
  };
  function bossLineup(wave, mode) {
    if (wave % 10) return [];
    if (mode === 'alienSiege' && wave === 30) return ['alienKing', 'prism', 'dread'];
    if (mode === 'christmas' && wave === 60) return ['krampus', 'boss', 'prism', 'dread', 'phantom', 'nexus'];
    const types = Object.keys(BOSSES).filter(type => type !== 'alienKing' && type !== 'krampus');
    const tiers = Math.floor(wave / 10);
    const count = tiers <= 5 ? tiers : Math.min(48, 5 + Math.ceil(9 * Math.log10(wave / 50)));
    return Array.from({ length: count }, (_, i) => types[i % types.length]);
  }

  const ENEMIES = {
    grunt: { hp: 2, size: 19, unlock: 1, speed: 1, color: '#a4e991', score: 10 },
    shooter: { hp: 3, size: 21, unlock: 3, speed: 0.72, color: '#c99dff', score: 28 },
    diver: { hp: 2, size: 17, unlock: 5, speed: 1.55, color: '#ff927c', score: 18 },
    tank: { hp: 7, size: 27, unlock: 8, speed: 0.52, color: '#fbd575', score: 55 },
    blinker: { name: 'Blinker', hp: 55, size: 27, unlock: 35, speed: .35, color: '#ff861c', score: 250 },
    smokeNinja: { name: 'Smoke Ninja', hp: 24, size: 24, unlock: 30, speed: .67, color: '#cbb4e5', score: 170 },
    ...BOSSES
  };
  const releaseSchedule = {"revision":"2026-12-18-hat-reset-1","christmas":"2026-12-14T23:00:00+11:00","qualityOfLife":"2026-11-29T18:50:00+11:00","alienEventRevamp":"2026-11-29T18:55:00+11:00","battlePass":"2026-11-29T17:00:00+11:00","computer":null,"refreshOpenTabs":true,"combatBalance":"2026-11-30T00:17:00+11:00","rewardsRefresh":"2026-11-30T00:20:00+11:00","pilotEconomy":"2026-11-30T00:23:00+11:00","hangarRefresh":"2026-11-30T00:26:00+11:00","alienSiege":"2026-11-30T00:30:00+11:00","ufoUpdate":"2026-12-09T11:30:00+11:00","fixesUpdate":"2026-12-10T13:13:59.000Z","itemIcons":"2026-12-15T13:00:00+11:00","trailIcons":"2026-12-16T17:00:00+11:00","blinker":"2026-12-17T15:00:00+11:00","cosmetics":"2026-12-18T15:00:00+11:00"};
  let christmasOverride;
  function applyChristmasTime(schedule) {
    christmasOverride = schedule;
  }
  function releaseAt(key) {
    const value = releaseSchedule[key];
    if (key === 'christmas' && christmasOverride?.base === Date.parse(value) &&
        Number.isSafeInteger(christmasOverride.launch)) return christmasOverride.launch;
    return value === null ? null : Date.parse(value);
  }
  const alienPassActive = (now = Date.now()) => now >= releaseAt('battlePass');
  const qolActive = (now = Date.now()) => now >= releaseAt('qualityOfLife');
  const alienRevampActive = (now = Date.now()) => now >= releaseAt('alienEventRevamp');
  const updateLive = (key, now = Date.now()) => now >= releaseAt(key);
  const ufoUpdateActive = now => updateLive('ufoUpdate', now);
  const combatLive = now => updateLive('combatBalance', now);
  const rewardsLive = now => updateLive('rewardsRefresh', now);
  const economyLive = now => updateLive('pilotEconomy', now);
  const hangarLive = now => updateLive('hangarRefresh', now);
  const siegeLive = now => updateLive('alienSiege', now);
  function hullText(text, profile = window.AG?.game?.profile) {
    const label = profile?.hullLabel === 'health' ? 'health' : 'hull';
    return String(text).replace(/\b(?:hull|health)\b/gi, match =>
      match === match.toUpperCase() ? label.toUpperCase() :
        match[0] === match[0].toUpperCase() ? label[0].toUpperCase() + label.slice(1) : label);
  }
  const SNOW_START = Date.parse('2026-12-01T00:00:00+11:00');
  const SNOW_END = Date.parse('2027-01-01T00:00:00+11:00');
  const TRAILS_START = Date.parse('2026-11-28T22:53:00+11:00');
  const ALIEN_TOKEN_START = Date.parse('2026-11-28T22:55:00+11:00');
  const trailsActive = (now = Date.now()) => now >= TRAILS_START;
  const alienTokenActive = (now = Date.now()) => now >= ALIEN_TOKEN_START;
  const alienChestEvent = (now = Date.now()) => alienTokenActive(now);
  const ALIEN_TOKEN_DURATION = 72 * 3600000;
  const ALIEN_TOKEN_ODDS = 1 / 4975;
  const ALIEN_EGG_DROP_ODDS = .0015;
  const WISP_TRAIL_ODDS = .006;
  const snowSeason = (now = Date.now()) => now >= SNOW_START && now < SNOW_END;
  const QUESTS_START = Date.parse('2026-11-28T15:00:00+11:00');
  const questsActive = (now = Date.now()) => now >= QUESTS_START;
  const CHRISTMAS_DROPS = {
    snowman: { snowfall: .00025 },
    santa: { snowfall: .00075 },
    hotChocolate: { snowfall: .0015 },
    gingerbread: { snowfall: .16, enemy: .008, milestone: .25 },
    candyCane: { snowfall: .12, enemy: .006, milestone: .20 },
    jollyGiftBag: { snowfall: .15, enemy: .0015, milestone: .15 },
    stocking: { enemy: .006 }
  };
  const BOOSTS = {
    gingerbread: { name: 'Gingerbread', rarity: 'rare', glyph: '✦', duration: 35, storePickup: true,
      description: 'Increases the chance of random enemy loot drops by 25% for 35 seconds.' },
    candyCane: { name: 'Candy Cane', rarity: 'rare', glyph: '✦', duration: 35, storePickup: true,
      description: 'Increases the speed of your projectiles by 30% for 35 seconds.' },
    goldenTrident: { name: 'Golden Trident', rarity: 'legendary', duration: 0, coreWeapon: true, glyph: '♆',
      get description() { return 'Halves current enemy health (' + (orbitLive() ? 60 : 90) + '-second cooldown). Use once at any time on wave 50, even during cooldown. If the Nexus Overlord has yet to appear, the Trident arms for its arrival. It destroys the other enemies and exposes the lead Nexus Overlord’s Energy Core, empowering it into a 5×-health raid boss.'; } },
    hotChocolate: { name: 'Hot Chocolate', rarity: 'mythical', glyph: testGame ? '■' : '☕', duration: 15, storePickup: true,
      icon: 'icons/game-icons/vector-icons/source-pack/Holiday/Hot%20Chocolate/Hot%20Chocolate%2064.png',
      description: 'For 15 seconds, enemies and their projectiles move 50% slower, you take 50% less damage, and you deal 50% more damage.' },
    snowCrystal: { name: 'Snow Crystal', rarity: 'epic', duration: 0, snowfall: true,
      glyph: testGame ? '✦' : '❄', description: 'Summons snowfall from a boost slot. 60-second cooldown.' },
    quickload: { name: 'Quickload Cache', rarity: 'epic', duration: 10, barrels: 2, pickupChance: .0045,
      glyph: 'Ⅱ', description: 'Fires two projectiles per volley for 10 seconds. Stacks with cannon upgrades and Salvo Cache. Also used to craft Twin Cannon.' },
    salvoAmmo: { name: 'Salvo Cache', rarity: 'legendary', duration: 12, barrels: 3, pickupChance: .0018,
      glyph: 'Ⅲ', description: 'Fires three projectiles per volley for 12 seconds. Stacks with cannon upgrades and Quickload Cache. Also used to craft Triple Cannon.' },
    heal: { name: 'Hull repair', description: 'Restores up to 35 hull.', file: 'heal', color: '#71efad', glyph: '+', duration: 0 },
    rapidFire: { name: 'Rapid fire', description: 'Fires faster for 10 seconds.', file: 'rapid-fire', color: '#ffe177', glyph: '»', duration: 10 },
    doubleDamage: { name: 'Double damage', description: 'Doubles shot damage for 10 seconds.', file: 'double-damage', color: '#ffab83', glyph: '×', duration: 10 },
    shield: { name: 'Shield', description: 'Absorbs up to 120 damage for 12 seconds. Can be activated every 3 seconds.', shieldHp: 120, cooldown: 3, file: 'shield', color: '#87def9', glyph: '◇', duration: 12 }
  };
  Object.assign(BOOSTS, {
    overdrive: { name: 'Overdrive', description: 'Boosts speed by 40% and firing rate for 14 seconds.', color: '#c597ff', glyph: testGame ? 'ϟ' : '⚡', duration: 14, rarity: 'epic' },
    fortress: { name: 'Fortress Shield', description: 'Absorbs up to 260 damage for 20 seconds. Can be activated every 5 seconds.', shieldHp: 260, cooldown: 5, color: '#ffce70', glyph: '⬡', duration: 20, rarity: 'legendary' },
    nanites: { name: 'Nanite Repair', description: 'Restores up to 90 hull.', color: '#c597ff', glyph: '✚', duration: 0, repair: 90, rarity: 'epic' }
  });
  BOOSTS.heal.repair = 35;
  const REPAIR_DROP_MULTIPLIER = 1.5;
  BOOSTS.rapidFire.rarity = BOOSTS.doubleDamage.rarity = BOOSTS.shield.rarity = 'rare';

  const UPGRADES = {
    vector: { name: 'Vector Engine', description: 'Unlocks vertical and horizontal steering.',
      slot: 'Engine', rarity: 'legendary', color: '#87def9', glyph: testGame ? '↑↓' : '↕', vertical: true },
    wings: { name: 'Swift Wings', description: 'Increases movement speed by 20%.',
      slot: 'Wings', rarity: 'rare', chance: 0.035, color: '#d5fa74', glyph: '»', speed: .2 },
    cannon: { name: 'Pulse Cannon', description: 'Adds 1.5 damage to every shot.',
      slot: 'Weapon', rarity: 'rare', chance: 0.03, killDropChance: .02, color: '#ffad83', glyph: '✦', damage: 1.5 },
    booster: { name: 'Auxiliary Booster', slot: 'Engine', rarity: 'rare', chance: .03, color: '#70c9ff', glyph: '▲', speed: .14, description: 'Adds 14% movement speed.' },
    carbon: { name: 'Carbon Wing', slot: 'Wings', rarity: 'epic', chance: .015, color: '#c597ff', glyph: testGame ? '◂' : '◀', speed: .32, description: 'Adds 32% movement speed.' },
    rail: { name: 'Rail Lance', slot: 'Weapon', rarity: 'epic', chance: .02, color: '#c597ff', glyph: '↑', damage: 3, description: 'Adds 3 damage to every shot.' },
    fusion: { name: 'Fusion Drive', slot: 'Engine', rarity: 'epic', chance: .012, color: '#c597ff', glyph: '☼', speed: .26, description: 'Adds 26% movement speed.' },
    nova: { name: 'Nova Emitter', slot: 'Weapon', rarity: 'mythical', chance: .002, color: '#ff7ba7', glyph: '✹', damage: 5.5, description: 'Adds 5.5 damage to every shot.' },
    rocket: { name: 'Blast Missile', slot: 'Weapon', rarity: 'rare', chance: .025, glyph: '◆', missile: 'blast',
      description: 'Launches toward a target’s current position every 1.5s for 2.5× shot damage in an area blast.' },
    seeker: { name: 'Heat-Seeking Missile', slot: 'Weapon', rarity: 'legendary', glyph: '➶', missile: 'homing',
      description: 'Steers after its target every 1.05s for 4× shot damage with a small blast, retargeting if destroyed.' },
    smokeBomb: { name: 'Smoke Bomb', slot: 'Engine', rarity: 'rare', glyph: testGame ? '◌' : '☁', smoke: 8,
      description: 'Leaves a five-second smoke trail with range 8. Deals 6 damage every half second.' },
    radioactiveSmoke: { name: 'Radioactive Smoke Bomb', slot: 'Engine', rarity: 'mythical', glyph: testGame ? '⊙' : '☢', smoke: 7, radioactive: true,
      description: 'Leaves radioactive smoke with range 7. Poisons enemies for five seconds after exposure and deals 12 damage every half second.' },
    slimeCannon: { name: 'Slime Cannon', slot: 'Wings', rarity: 'epic', glyph: '●', slime: true,
      description: 'Fires straight slime shots every 1.6s that splash, slow enemies by 50% for six seconds, and deal 100% of unmodified base shot damage (minimum 2).' },
    twinCannon: { name: 'Twin Cannon', slot: 'Weapon', rarity: 'mythical', glyph: 'Ⅱ', barrels: 2, damage: 1.5, barrelDelay: 1.1,
      description: 'Fires two parallel projectiles per shot with +1.5 damage per projectile (1.1× shot interval).' },
    tripleCannon: { name: 'Triple Cannon', slot: 'Weapon', rarity: 'godly', glyph: 'Ⅲ', barrels: 3, damage: 2, barrelDelay: 1.2,
      description: 'Fires three parallel projectiles per shot with +2 damage per projectile (1.2× shot interval).' },
    beacon: { name: 'Lightning Beacon', slot: 'Special', rarity: 'godly', glyph: testGame ? 'ϟ' : '⚡', laser: true,
      description: 'Giant piercing energy beam. Aim with the pointer. Right-click to toggle, or hold the Lightning Beacon key. Moves at 45% speed while firing. Each 0.1-second pulse uses 1% energy and deals 80% of shot damage to enemies and enemy projectiles. Charged Nexus projectiles are tougher.' },
    salvageScanner: { name: 'Salvage Scanner', slot: 'Ability', rarity: 'rare', glyph: '⌖',
      lootPull: { range: 5, delay: 1 }, tankDropChance: .002,
      description: 'Pulls ordinary loot from within 5× your ship’s hitbox width. Sold by the Merchant and rarely dropped by Tanks.' },
    magnet: { name: 'Loot Magnet', slot: 'Ability', rarity: 'legendary', glyph: '∪', lootPull: { range: 10, delay: .75 },
      description: 'Pulls ordinary loot from within 10× your ship’s hitbox width after 0.75 seconds. Crafted from two Salvage Scanners and a Vector Engine.' },
    boostRelay: { name: 'Boost Cycle', slot: 'Ability', rarity: 'epic', glyph: '▣', boostRelay: { types: 3, capacity: 20, interval: 1.5 },
      description: 'Holds up to 20 each of three boost types, with 1.5 seconds between activations. Right-click its equipped slot in Ship Loadout to configure it. Switch it on manually during flight.' },
    boostCascade: { name: 'Boost Cascade', slot: 'Ability', rarity: 'legendary', glyph: '▣',
      boostRelay: { types: 5, capacity: 40, interval: .4 },
      description: 'Holds up to 40 each of five boost types, with 0.4 seconds between activations.' },
    boostOverdrive: { name: 'Boost Overdrive', slot: 'Ability', rarity: 'mythical', glyph: '▣', premium: 120,
      boostRelay: { types: 3, capacity: 150, interval: 0 },
      description: 'Holds up to 150 each of three boost types and activates eligible boosts without a delay.' }
  };
  const TRAILS = {
    wispTrail: { name: 'Wisp Trail', rarity: 'rare', glyph: testGame ? '∿' : '〰', description: 'Wisps of wind drift behind your ship.' },
    rocketTrail: { name: 'Rocket Trail', rarity: 'epic', glyph: testGame ? '▲' : '🔥', creditPrice: 1500, description: 'Red, orange and yellow rocket exhaust with grey smoke.' },
    bubbleTrail: { name: 'Bubble Trail', rarity: 'exclusive', glyph: testGame ? '○' : '🫧', gemPrice: 45, description: 'Translucent bubbles float behind your ship.' },
    rainbowTrail: { name: 'Rainbow Trail', rarity: 'exclusive', glyph: testGame ? '≋' : '🌈', gemPrice: 80, description: 'A six-colour ribbon follows your ship.' },
    christmasTrail: { name: 'Christmas Trail', rarity: 'legendary', glyph: testGame ? '✧' : '🎄', description: 'Red and green sparks celebrate Christmas.' }
  };
  const CRATES = {
    alienChest: { name: 'Alien Chest', rarity: 'rare', glyph: '▣', sealedChest: true,
      description: 'Battlefield drops open on pickup. Open sealed rewards in Inventory. Contains 25–75 Credits with chances for Star Gems, seasonal loot and an Alien Token.' },
    alienEgg: { name: 'Alien Egg', rarity: 'epic', glyph: testGame ? '⬭' : '🥚',
      egg: { mindChance: .40, serumChance: .10, fallbackXp: 60 },
      description: 'Contains 3–5 Alien Cells. Independent rolls: 40% for an Alien Mind and 10% for Alien Mind Serum. Each missed roll grants 60 Pilot XP.' },
    jollyGiftBag: { name: 'Jolly Gift Bag', rarity: 'legendary', glyph: '◆', gift: true,
      description: 'Contains three random items, including possible Credits, Star Gems, gear, or ships.' },
    stocking: { name: 'Christmas Stocking', rarity: 'legendary', glyph: '◆', stocking: true,
      description: 'Contains a Jolly Gift Bag (20%), 3-6 Snowflakes (48%), 1 Snowball (31.5%), or Santa (0.5%).' },
    shipCrate: { name: 'Spaceship Crate', rarity: 'epic', glyph: '▣', price: 10, outcomes: [
      { rarity: 'rare', weight: 60, items: ['comet'] }, { rarity: 'epic', weight: 27, items: ['eclipse'] },
      { rarity: 'legendary', weight: 12, items: ['zenith'] },
      { rarity: 'mythical', weight: 1, items: ['singularity'] }
    ] },
    enemyCrate: { name: 'Enemy Crate', rarity: 'epic', glyph: '▣', price: 8, outcomes: [
      { rarity: 'common', weight: 36, items: ['enemyGrunt'] },
      { rarity: 'rare', weight: 26, items: ['enemyShooter'] },
      { rarity: 'epic', weight: 18, items: ['enemyDiver'] },
      { rarity: 'epic', weight: 13, items: ['enemyTank'] },
      { rarity: 'legendary', weight: 7, items: ['enemySmokeNinja'] }
    ] },
    upgradeCrate: { name: 'Upgrade Crate', rarity: 'rare', glyph: '▧', price: 8, outcomes: [
      { rarity: 'rare', weight: 52, items: ['booster', 'wings', 'cannon', 'rocket'] },
      { rarity: 'epic', weight: 45, items: ['rail', 'fusion', 'carbon', 'boostRelay'] },
      { rarity: 'mythical', weight: 1.5, items: ['nova'] },
      { rarity: 'godly', weight: 1.5, items: ['beacon'] }
    ] },
    boostBundle: { name: 'Boost Bundle', rarity: 'rare', glyph: '▣', bundle: [5, 16],
      pool: ['heal', 'rapidFire', 'doubleDamage', 'shield', 'overdrive', 'nanites'],
      bonus: { quickload: .15, salvoAmmo: .06 }, description: 'Contains 5–16 boosts, with a chance for bonus ammo caches.' },
    upgradeBundle: { name: 'Upgrade Bundle', rarity: 'epic', glyph: '▣', bundle: [2, 4],
      pool: ['booster', 'wings', 'cannon', 'rocket', 'nova', 'rail', 'fusion', 'carbon'], description: 'Contains 2–4 upgrades across several types.' }
  };
  const CURRENCIES = {
    credit: { name: 'Credits', rarity: 'common', glyph: '●', file: 'icons/game-icons/vector-icons/currencies/credits.png' },
    gem: { name: 'Star Gems', rarity: 'legendary', glyph: '◆', file: 'icons/game-icons/vector-icons/currencies/star-gems.png' }
  };
  const cosmeticsLive = (now = Date.now()) => cosmeticsPreview || now >= releaseAt('cosmetics');
  const hatIcon = name => 'icons/game-icons/hats/' + name + '.svg';
  const SNOWFALL_SECONDS = 18;
  const SANTA_HAT_DROP_ODDS = 1 / 3000;
  const HATS = {
    santaHat: { name: 'Santa Hat', rarity: 'legendary', icon: hatIcon('SantaHat'), description: '1% chance each wave for 18 seconds of decorative snow and 1.5× ship stats except energy. Drops from hatted Christmas enemies at 1 in 3,000.' },
    slimeBuddy: { name: 'Slime Buddy', rarity: 'epic', icon: hatIcon('SlimeBuddy'), description: 'Shots slow movement and fire rate by 15% for 5 seconds. 1% drop from slime-covered bosses.' },
    rubberDuck: { name: 'Rubber Duck', rarity: 'rare', icon: hatIcon('RubberDuck'), description: '5% chance to double a collected Credit token. Every 10th boss kill has a 10% drop chance.' },
    paperCrown: { name: 'Paper Crown', rarity: 'common', icon: hatIcon('PaperCrown'), description: 'Reach Pilot Level 5 to claim this decorative hat.' }
  };
  const ITEMS = { ...HATS, ...SHIPS, ...UPGRADES, ...BOOSTS, ...CRATES, ...CURRENCIES, ...TRAILS,
    fieldChest: { name: 'Chest', rarity: 'rare', icon: 'icons/game-icons/vector-icons/crates/alien-chest.png', glyph: '▣', description: 'Spills 12–28 Credits with a 3% chance for one Star Gem.' },
    coreRegen: { name: 'Core Regeneration', rarity: 'mythical', glyph: '+', description: 'Restores 6 hull per second for 15 seconds.' },
    energyOverdrive: { name: 'Energy Overdrive', rarity: 'epic', glyph: testGame ? 'ϟ' : '⚡',
      description: 'At full energy, grants 40% more movement speed and a faster fire rate until 25% of energy capacity remains.' }
  };
  const SLOTS = {
    leftWing: ['Wings', 'Left wing'], rightWing: ['Wings', 'Right wing'],
    engine1: ['Engine', 'Centre engine'], engine2: ['Engine', 'Left engine'], engine3: ['Engine', 'Right engine'],
    nose: ['Weapon', 'Nose'], special: ['Special', 'Ultimate ability'], ability1: ['Ability', 'Ability 1'], ability2: ['Ability', 'Ability 2']
  };
  function slotAvailable(ship, slot) {
    if (!Object.hasOwn(SLOTS, slot) || (ship.frame === 'ufo' && slot === 'special')) return false;
    if (!slot.startsWith('engine')) return true;
    return ship.engines === 3 || (ship.engines === 1 ? slot === 'engine1' : slot !== 'engine1');
  }

  function fitLoadout(ship, entries, upgrades) {
    const mounts = {};
    const used = {};
    const ordered = Object.entries(entries).sort(([a], [b]) => Number(slotAvailable(ship, b)) - Number(slotAvailable(ship, a)));
    for (const [slot, id] of ordered) {
      if (!upgrades[id] || used[id] >= upgrades[id] || SLOTS[slot]?.[0] !== UPGRADES[id]?.slot) continue;
      const fits = key => SLOTS[key][0] === SLOTS[slot][0] && slotAvailable(ship, key) && !mounts[key];
      const target = fits(slot) ? slot : Object.keys(SLOTS).find(fits);
      if (!target) continue;
      mounts[target] = id;
      used[id] = (used[id] ?? 0) + 1;
    }
    return mounts;
  }

  const SHIP_ORDER = ['supernova', 'snowman', 'singularity', 'santa', 'aurora', 'zenith', 'enemyBlinker', 'enemySmokeNinja', 'leviathan', 'enemyTank', 'eclipse', 'solaris', 'enemyDiver', 'tempest', 'bastion', 'enemyShooter', 'comet', 'wraith', 'falcon', 'enemyGrunt', 'scout'];
  const BOOST_LOCK = 'icons/game-icons/vector-icons/ui/admin.png';
  const CONTENT_START = Date.parse('2026-11-28T12:15:00+11:00');
  const BALANCE_START = Date.parse('2026-11-28T02:08:22.000Z');
  const balanceActive = (now = Date.now()) => now >= BALANCE_START;
  const contentActive = (now = Date.now()) => now >= CONTENT_START;
  const LAUNCH_DEALS_END = Date.parse('2026-11-29T00:00:00+11:00');
  const ENEMY_CRATE_DEAL_END = Date.parse('2026-12-01T00:00:00+11:00');
  const BOXING_DAY_START = Date.parse('2026-12-26T00:00:00+11:00');
  const BOXING_DAY_END = BOXING_DAY_START + 86400000;
  const boxingDaySaleActive = (now = Date.now()) => now >= BOXING_DAY_START && now < BOXING_DAY_END;
  const enemyCrateDealActive = (now = Date.now()) => contentActive(now) && now < ENEMY_CRATE_DEAL_END;
  const SHIP_CRATE_OFFER_PRICE = CRATES.shipCrate.price / 4;
  const launchDealsActive = (now = Date.now()) => contentActive(now) && now < LAUNCH_DEALS_END;
  const PREMIUM_PURCHASE_COOLDOWN = 3600000;
  const CRATE_BUY_AMOUNTS = [1, 4, 10];
  const giftCalendar = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const updateGiftDay = now => giftCalendar.format(now);
  let resetDay = '';
  let nextResetAt = 0;
  function nextDailyReset(now) {
    const day = updateGiftDay(now);
    if (day === resetDay) return nextResetAt;
    // Find the first minute of the next calendar day, including 23- and 25-hour days.
    const minute = 60000;
    let low = Math.floor(now / minute);
    let high = low + 27 * 60;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (updateGiftDay(mid * minute) === day) low = mid;
      else high = mid;
    }
    resetDay = day;
    nextResetAt = high * minute;
    return nextResetAt;
  }
  function timeRemaining(milliseconds) {
    const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
    const hours = Math.floor(seconds / 3600);
    return (hours ? hours + 'h ' : '') + Math.floor(seconds / 60) % 60 + 'm ' + seconds % 60 + 's';
  }
  const VIP_VOUCHER_CLAIM_ENABLED = false;
  const VIP_VOUCHER_LEVEL = 15;
  const VIP_GEM_DISCOUNT = .5;
  const SUPERNOVA_SHOP_LISTED = false;
  const SHOP_ACCESS = {
    premiumShopAccess: { name: 'Premium Shop Access', level: 5, cost: 5000 },
    vipShopAccess: { name: 'VIP Shopper', level: 10, cost: 15000 }
  };
  const newGemPrices = { shipCrate: 8, upgradeCrate: 6, enemyCrate: 6, supernova: 200,
    boostOverdrive: 150, bubbleTrail: 40, rainbowTrail: 70 };
  const gemBasePrice = (id, previous, now) => economyLive(now) ? newGemPrices[id] ?? previous : previous;
  const creditShipPrice = id => SHIPS[id]?.price;
  const UPDATE_GIFTS = [
    { wait: 180000, rewards: { credit: 100, gem: 1 } },
    { wait: 300000, rewards: { credit: 200, gem: 2, upgradeBundle: 1, boostBundle: 1 } },
    { wait: 720000, rewards: { credit: 350, gem: 4, upgradeBundle: 2, boostBundle: 2, upgradeCrate: 1, fortress: 1 } }
  ];
  const rotation = ['shipCrate', 'upgradeCrate', 'enemyCrate'];
  const featuredCrate = now => rotation[Math.floor(now / 3600000) % rotation.length];
  const showHints = profile => profile.showHints ?? (profile.bestPilotLevel < 5);
  const crateUnitPrice = (id, now = Date.now()) => gemBasePrice(id,
    id === 'shipCrate' && !contentActive(now) ? 3 : CRATES[id]?.price ?? 0, now);
  // Shared by the flight renderer, enemy AI and the countdown preview.
  const blinkerLive = (now = Date.now()) => now >= releaseAt('blinker');
  function blinkerPhase(seconds, hiddenMs = 3000) {
    const ms = Math.floor(seconds * 1000 + 1e-6) % (5500 + hiddenMs);
    if (ms < 5000) return 'visible';
    if (ms >= 5500) return 'hidden';
    return (ms - 5000) % 250 < 125 ? 'flash' : 'dim';
  }
  function liveCrate(id, now = Date.now()) {
    const crate = CRATES[id];
    if (id === 'enemyCrate' && balanceActive(now)) {
      if (blinkerLive(now)) {
        const weights = [34, 24, 17, 13, 7];
        const outcomes = crate.outcomes.map((tier, i) => ({ ...tier, weight: weights[i] }));
        outcomes.push({ rarity: 'mythical', weight: 5, items: ['enemyBlinker'] });
        return { ...crate, outcomes };
      }
      const weights = [36, 26, 18, 13, 7];
      return { ...crate, outcomes: crate.outcomes.map((tier, i) => ({ ...tier, weight: weights[i] })) };
    }
    if (contentActive(now) || !crate) return crate;
    if (id === 'shipCrate') return { ...crate, price: crateUnitPrice(id, now), outcomes: crate.outcomes.filter(tier => tier.rarity !== 'legendary')
      .map(tier => tier.rarity === 'rare' ? { ...tier, weight: 72 } : tier) };
    if (id !== 'upgradeCrate') return crate;
    return { ...crate, outcomes: crate.outcomes.map(tier =>
      tier.rarity === 'epic' ? { ...tier, items: tier.items.filter(item => item !== 'boostRelay') } : tier) };
  }
  const canAwardItem = (profile, id) => id !== 'energyCore' || profile?.nexusCoreCollected === true;
  const isFlightItem = id => Object.hasOwn(BOOSTS, id) || id === 'alienSerum' || id === 'energyCore' || id === 'snowflake' || id === 'slime' && cosmeticsLive();
  const isRelayBoost = id => Object.hasOwn(BOOSTS, id) && !BOOSTS[id].snowfall && !BOOSTS[id].coreWeapon;
  const newContent = new Set(['zenith', 'enemyCrate', 'enemyGrunt', 'enemyShooter', 'enemyDiver', 'enemyTank', 'enemySmokeNinja', 'boostCascade', 'boostOverdrive', 'twinCannon', 'tripleCannon', 'slimeCannon', 'radioactiveSmoke', 'slime', 'uranium', 'boostBundle', 'upgradeBundle']);
  function itemAvailable(id, now = Date.now()) {
    if (Object.hasOwn(HATS, id)) return cosmeticsLive(now);
    if (id === 'enemyBlinker') return blinkerLive(now);
    if (id === 'alienCore') return siegeLive(now);
    if (['santa', 'snowball', 'stocking', 'hotChocolate'].includes(id)) return now >= SNOW_START;
    if (id === 'ufo' || id === 'alienEgg') return alienPassActive(now);
    if (Object.hasOwn(TRAILS, id)) return trailsActive(now);
    if (id === 'alienToken' || id === 'alienChest') return alienTokenActive(now);
    return contentActive(now) || !newContent.has(id);
  }
  const MERCHANT = { boostCascade: 3000, seeker: 2200, vector: 2200, salvageScanner: 1400 };
  const merchantCatalog = (now = Date.now()) => ({
    ...(contentActive(now) ? MERCHANT : { boostRelay: 1600, seeker: 2200, vector: 2200, salvageScanner: 1400 })
  });
  const TARGET_MODES = { nearest: 'Closest to ship', bottom: 'Closest to bottom', strongest: 'Strongest', weakest: 'Weakest' };
  const SUPPLIES = {
    heal: { name: 'Hull repair', description: 'Restores up to 35 hull.', price: 60 },
    rapidFire: { name: 'Rapid Fire+', description: 'Fires faster for 10 seconds of flight.', price: 150 }
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const xpForLevel = (level, now) => combatLive(now)
    ? Math.round(75 + 35 * (level - 1) + 8 * (level - 1) ** 2)
    : Math.round(30 * 1.3 ** (level - 1));
  function siegeDifficulty(wave) {
    const pressure = 1.14 ** (clamp(wave, 1, 30) - 1);
    const base = difficultyFor(8);
    return {
      ...base,
      boss: wave % 10 === 0,
      pack: 2,
      count: Math.ceil(base.count * pressure ** .24),
      health: base.health * pressure ** .42,
      bossHealth: base.bossHealth * 1.15 * pressure ** .36,
      damage: base.damage * pressure ** .14,
      spawn: base.spawn / pressure ** .10
    };
  }

  function difficultyFor(wave) {
    const step = Math.min(wave, 50) - 1;
    const extra = Math.max(0, Math.log10(wave / 50));
    return {
      count: Math.ceil(6 * 1.046 ** step * (1 + extra * 3.2)),
      damage: 1 + .014 * step + .75 * extra,
      bossHealth: 1 + .025 * step + 1.8 * extra + .6 * extra ** 2,
      pack: Math.min(12, 1 + Math.floor(3 * extra)),
      bossPack: Math.min(5, 1 + Math.floor(extra)),
      bossCap: Math.min(12, 5 + Math.floor(2 * extra)),
      bossSpawn: Math.max(.35, 1.35 / (1 + extra)),
      health: 1.042 ** step * (1 + 2.2 * extra + .8 * extra ** 2),
      speed: Math.min(175, 48 * 1.026 ** step),
      spawn: Math.max(.14, .9 * .965 ** step / (1 + .55 * extra)),
      fire: Math.max(.42, 3.5 * .958 ** step / (1 + .4 * extra)),
      boss: wave % 10 === 0
    };
  }

  function readProfile(storage) {
    let saved;
    for (const key of ['alien-shooter.profile.v1', 'alien-shooter.profile.v1.backup']) {
      try {
        const value = JSON.parse(storage?.getItem(key));
        if (value && typeof value === 'object' && !Array.isArray(value)) { saved = value; break; }
      } catch {}
    }
    const hatsReset = saved?.hatInventoryVersion === 1;
    const alienShips = Object.fromEntries(Object.entries(saved?.alienShips ?? {}).filter(([id, ship]) =>
      /^alien-[1-9]\d*$/.test(id) && ship?.alien === true && typeof ship.name === 'string' &&
      Object.values(shipRows).some(row => row[6] === ship.frame) && Number.isFinite(ship.damage) &&
      Number.isFinite(ship.hull) && Number.isFinite(ship.speed) && ship.delay > 0 && ship.engines >= 1 && ship.engines <= 3));
    for (const ship of Object.values(alienShips)) {
      delete ship.barrage;
      delete ship.ability;
      delete ship.sleigh;
      const original = Object.values(SHIPS).find(base => !base.alien && base.name === ship.donor?.replace(/^(Alien )+/, ''));
      if (original) {
        Object.assign(ship, window.AG.createAlien(original), { mindControl: ship.mindControl });
      }
      ship.rarity = original?.rarity ?? (Object.hasOwn(RARITIES, ship.donorRarity) ? ship.donorRarity : ship.rarity);
      ship.mindControl = ship.mindControl === true || (saved?.serumUsed === true && saved?.mindControlPerShip !== true);
    }
    const catalog = { ...SHIPS, ...alienShips };
    const unlocked = Array.isArray(saved?.unlocked) ? [] : ['scout'];
    if (Array.isArray(saved?.unlocked)) {
      for (const id of saved.unlocked) if (Object.hasOwn(catalog, id) && !unlocked.includes(id)) unlocked.push(id);
    }
    if (!unlocked.length) unlocked.push('scout');
    const counts = (key, catalog) => Object.fromEntries(Object.entries(saved?.[key] ?? {})
      .filter(([id, count]) => Object.hasOwn(catalog, id) && Number.isSafeInteger(count) && count > 0));
    const shipCopies = counts('copies', catalog);
    const upgrades = counts('upgrades', UPGRADES);
    const trails = counts('trails', TRAILS);
    const loadouts = {};
    for (const ship of unlocked) {
      const mounts = {};
      for (const [slot, id] of Object.entries(saved?.loadouts?.[ship] ?? {})) {
        const key = slot === 'collector' ? 'ability1' : slot === 'relay' ? 'ability2' :
          !saved?.layoutVersion && catalog[ship].engines === 2 && slot.startsWith('engine') ? 'engine' + (+slot.slice(-1) + 1) : slot;
        mounts[key] = id;
      }
      if (mounts.ability3 && !mounts.ability1) mounts.ability1 = mounts.ability3;
      else if (mounts.ability3 && !mounts.ability2) mounts.ability2 = mounts.ability3;
      loadouts[ship] = fitLoadout(catalog[ship], mounts, upgrades);
    }
    const copyLoadouts = {};
    for (const ship of unlocked) {
      const count = shipCopies[ship] ?? 1;
      for (const [ordinal, mounts] of Object.entries(saved?.copyLoadouts?.[ship] ?? {})) {
        const copy = Number(ordinal);
        if (!Number.isSafeInteger(copy) || copy < 2 || copy > count || !mounts || typeof mounts !== 'object') continue;
        const fitted = fitLoadout(catalog[ship], mounts, upgrades);
        if (Object.keys(fitted).length) (copyLoadouts[ship] ??= {})[copy] = fitted;
      }
    }
    const materials = counts('materials', window.AG?.MATERIALS ?? {});
    const canonicalMaterial = id => id === 'alienBrain' ? 'alienMind' : id === 'craftingSerum' ? 'alienSerum' : id;
    for (const oldId of ['alienBrain', 'craftingSerum']) {
      const quantity = saved?.materials?.[oldId];
      if (!Number.isSafeInteger(quantity) || quantity <= 0) continue;
      const id = canonicalMaterial(oldId);
      materials[id] = Math.min(Number.MAX_SAFE_INTEGER, (materials[id] ?? 0) + quantity);
    }
    const checkpoint = saved?.checkpoint ?? null;
    if (Array.isArray(checkpoint?.drops)) {
      checkpoint.drops = checkpoint.drops.filter(drop => drop && (hatsReset || !Object.hasOwn(HATS, drop.type)) && Number.isFinite(drop.x) && Number.isFinite(drop.y) &&
        Number.isSafeInteger(drop.amount) && drop.amount > 0 && Object.hasOwn(ITEMS, canonicalMaterial(drop.type)))
        .map(drop => ({
          ...drop, type: canonicalMaterial(drop.type),
          amount: cosmeticsLive() && Number.isFinite(drop.fallDelay) &&
            (drop.type === 'snowball' || drop.type === 'snowflake') ? 1 : drop.amount
        }));
    }
    if (checkpoint?.stats?.rarest) checkpoint.stats.rarest = canonicalMaterial(checkpoint.stats.rarest);
    const discoveries = new Set((Array.isArray(saved?.discoveries) ? saved.discoveries : [])
      .filter(id => Object.hasOwn(ITEMS, id) || Object.hasOwn(catalog, id)));
    for (const id of unlocked) discoveries.add(id);
    for (const group of [upgrades, materials, trails, counts('boosts', BOOSTS), counts('crates', CRATES), counts('boostReserve', BOOSTS)]) {
      for (const id of Object.keys(group)) discoveries.add(id);
    }
    if (saved?.credits > 0) discoveries.add('credit');
    if (saved?.gems > 0) discoveries.add('gem');
    const boostStock = counts('boosts', BOOSTS);
    const boostReserves = {};
    for (const id of ['boostRelay', 'boostCascade', 'boostOverdrive']) {
      const { types, capacity } = UPGRADES[id].boostRelay;
      const target = boostReserves[id] = {};
      const entries = id === 'boostRelay' ? (saved?.boostReserves?.boostRelay ?? counts('boostReserve', BOOSTS)) : (saved?.boostReserves?.[id] ?? {});
      for (const [type, count] of Object.entries(entries)) {
        if (!Object.hasOwn(BOOSTS, type) || !Number.isSafeInteger(count) || count <= 0) continue;
        const loaded = Object.keys(target).length < types ? Math.min(count, capacity) : 0;
        if (loaded) target[type] = loaded;
        if (count > loaded) boostStock[type] = Math.min(Number.MAX_SAFE_INTEGER, (boostStock[type] ?? 0) + count - loaded);
        discoveries.add(type);
      }
    }
    const bindings = { extend: saved?.bindings?.extend || 'e', retract: saved?.bindings?.retract || 'q', laser: saved?.bindings?.laser || 'f' };
    const usedKeys = Object.values(bindings);
    const relayKey = saved?.bindings?.relay;
    bindings.relay = /^[a-z]$/.test(relayKey ?? '') && !'wasdpi'.includes(relayKey) && !usedKeys.includes(relayKey)
      ? relayKey : [...'bgrtchjklmnuovxyz'].find(key => !usedKeys.includes(key));
    const readNumber = key => Number.isSafeInteger(saved?.[key]) ? Math.max(0, saved[key]) : 0;
    const snowmanSnowballs = Math.min(150, saved?.snowmanSnowballs === undefined ?
      Math.ceil(Math.min(100, readNumber('snowmanProgress')) * 1.5) : readNumber('snowmanSnowballs'));
    const giftSave = saved?.updateGifts;
    const claimed = Number.isSafeInteger(giftSave?.claimed) ? Math.min(UPDATE_GIFTS.length, Math.max(0, giftSave.claimed)) : 0;
    let nextAt = Number.isSafeInteger(giftSave?.nextAt) ? Math.max(0, giftSave.nextAt) : 0;
    if (giftSave?.version !== 2 && claimed === 2 && nextAt > 0 && nextAt <= 8640000000000000 - 60000) nextAt += 60000;
    // Older saves used three- and six-minute follow-up waits.
    if (giftSave?.version !== 3 && nextAt > 0) nextAt += claimed === 1 ? 120000 : claimed === 2 ? 360000 : 0;
    const previousClaim = nextAt - (UPDATE_GIFTS[claimed]?.wait ?? 0);
    const giftDay = typeof giftSave?.day === 'string' ? giftSave.day :
      claimed && nextAt <= 8640000000000000 && previousClaim > 0 ? updateGiftDay(previousClaim) : '';
    return {
      unlocked, ship: unlocked.includes(saved?.ship) ? saved.ship : unlocked[0], alienShips,
      enhancedNexusDefeated: saved?.enhancedNexusDefeated === true,
      nexusCoreCollected: saved?.nexusCoreCollected === true,
      premiumShopAccess: saved?.premiumShopAccess === true,
      vipShopAccess: saved?.vipShopAccess === true,
      vipVoucherClaimed: saved?.vipVoucherClaimed === true,
      lifetime: Object.fromEntries(['kills', 'waves', 'wins', 'bossKills'].map(key => [key,
        Number.isSafeInteger(saved?.lifetime?.[key]) ? Math.max(0, saved.lifetime[key]) : 0])),
      hullLabel: saved?.hullLabel === 'health' ? 'health' : 'hull',
      favoriteShips: [...new Set(Array.isArray(saved?.favoriteShips) ? saved.favoriteShips.filter(id => Object.hasOwn(catalog, id)) : [])],
      favoriteShipCopies: [...new Set((Array.isArray(saved?.favoriteShipCopies) ? saved.favoriteShipCopies :
        Array.isArray(saved?.favoriteShips) ? saved.favoriteShips.map(id => id + ':1') : []).filter(key => {
        if (typeof key !== 'string') return false;
        const [id, ordinal, extra] = key.split(':');
        const copy = Number(ordinal);
        return extra === undefined && /^\d+$/.test(ordinal) && unlocked.includes(id) && Number.isSafeInteger(copy) &&
          copy > 0 && copy <= (shipCopies[id] ?? 1);
      }))],
      shipCopy: Number.isSafeInteger(saved?.shipCopy) && saved.shipCopy > 0 &&
        saved.shipCopy <= (shipCopies[saved?.ship] ?? 1) ? saved.shipCopy : 1,
      hatInventoryVersion: 1,
      hats: hatsReset ? counts('hats', HATS) : {},
      hat: hatsReset && Object.hasOwn(HATS, saved?.hat) && saved?.hats?.[saved.hat] > 0 ? saved.hat : '',
      materials, trails, trail: trails[saved?.trail] ? saved.trail : '',
      alienTokenUntil: Math.min(readNumber('alienTokenUntil'), 8640000000000000),
      alienTokenClaims: Object.fromEntries(Object.entries(saved?.alienTokenClaims ?? {}).filter(([key, day]) =>
        /^(supernova|boostOverdrive|trail:(bubbleTrail|rainbowTrail|rocketTrail)|crate:(shipCrate|enemyCrate|upgradeCrate):(1|4|10))$/.test(key) &&
        typeof day === 'string')),
      copies: shipCopies, copyLoadouts, flagshipPurchases: Math.max(0, saved?.flagshipPurchases === undefined ? Number(unlocked.includes('supernova')) : readNumber('flagshipPurchases')),
      flagshipTime: readNumber('flagshipTime'), boostOverdriveTime: readNumber('boostOverdriveTime'),
      boostOverdrivePurchases: saved?.boostOverdrivePurchases === undefined ? Number(readNumber('boostOverdriveTime') > 0) : readNumber('boostOverdrivePurchases'),
      serumUsed: saved?.serumUsed === true, mindControlPerShip: true,
      quests: saved?.quests ?? null,
      alienPass: saved?.alienPass ?? null,
      alienPermitAwarded: readNumber('alienPermitAwarded'),
      alienPermitUsed: saved?.alienPermitUsed === true,
      snowmanSnowballs,
      snowmanClaims: window.AG.readSnowmanClaims(saved?.snowmanClaims, snowmanSnowballs),
      hotChocolateClaims: window.AG.readSnowmanClaims(saved?.hotChocolateClaims ?? [], snowmanSnowballs)
        .filter(goal => window.AG.SNOWMAN_MILESTONES[goal].hotChocolate),
      questSupernovaTime: readNumber('questSupernovaTime'),
      updateGifts: { version: 3, day: giftDay, claimed, nextAt },
      shipCrateOfferUsed: saved?.shipCrateOfferUsed === true,
      bounties: (Array.isArray(saved?.bounties) ? saved.bounties : []).filter(id => Object.hasOwn(BOSSES, id)),
      boostSlots: Array.from({ length: 3 }, (_, i) => {
        const id = (saved?.boostSlots ?? saved?.favoriteBoosts)?.[i];
        return isFlightItem(id) ? id : '';
      }),
      bestPilotLevel: Math.min(50, Math.max(1, readNumber('bestPilotLevel'), Number.isInteger(checkpoint?.level) ? checkpoint.level : 1)),
      pilotXp: saved?.pilotXp === undefined ? Math.max(0, Number.isSafeInteger(checkpoint?.xp) ? checkpoint.xp : 0) : readNumber('pilotXp'),
      pendingMilestones: Object.fromEntries(Object.entries(counts('pendingMilestones', window.AG?.ITEMS ?? {}))
        .filter(([id]) => !Object.hasOwn(HATS, id))),
      lastRewards: counts('lastRewards', window.AG?.ITEMS ?? {}),
      lastDropRewards: counts('lastDropRewards', window.AG?.ITEMS ?? {}),
      merchant: saved?.merchant ?? null,
      merchantRestocks: saved?.merchantRestocks ?? null,
      trailRestocks: Object.fromEntries(Object.entries(saved?.trailRestocks ?? {}).filter(([id, until]) =>
        Object.hasOwn(TRAILS, id) && Number.isSafeInteger(until) && until > 0)),
      boostSide: saved?.boostSide === 'left' ? 'left' : 'right',
      showHints: typeof saved?.showHints === 'boolean' ? saved.showHints : null,
      uiScale: Number.isFinite(saved?.uiScale) ? clamp(Math.round(saved.uiScale), 75, 125) : 100,
      flightUiLayout: saved?.flightUiLayout === 'classic' ? 'classic' : 'scaled',
      layoutVersion: 1,
      presets: Array.from({ length: 2 }, (_, i) => {
        const entry = saved?.presets?.[i];
        return entry && typeof entry === 'object' ? Object.fromEntries(Object.entries(entry)
          .filter(([key, id]) => Object.hasOwn(SLOTS, key) && Object.hasOwn(UPGRADES, id))) : null;
      }),
      nameStyle: ['original', 'roman', 'numeric'].includes(saved?.nameStyle) ? saved.nameStyle : 'original',
      bindings, boostReserves, discoveries: [...discoveries],
      mode: Object.hasOwn(window.AG?.MODES ?? {}, saved?.mode) ? saved.mode : 'hard',
      checkpoint, modeRecords: Object.fromEntries(Object.entries(saved?.modeRecords ?? {}).filter(([mode, wave]) =>
        Object.hasOwn(window.AG?.MODES ?? {}, mode) && Number.isSafeInteger(wave) && wave > 0)),
      credits: readNumber('credits'), gems: readNumber('gems'), upgrades, loadouts,
      boosts: boostStock, crates: counts('crates', CRATES), bestScore: readNumber('bestScore'),
      bestWave: Math.min(LAST_WAVE, readNumber('bestWave')),
      tutorialSeen: saved?.tutorialSeen === true,
      sound: saved?.soundPreferenceVersion !== 1 || saved.sound !== false,
      soundPreferenceVersion: 1, auto: saved?.auto === true
    };
  }

  function energyCapacity(ship) {
    if (ship.alien) return energyCapacity(
      Object.values(SHIPS).find(base => !base.alien && base.name === ship.donor?.replace(/^(Alien )+/, '')) ??
      { rarity: ship.donorRarity ?? 'mythical' });
    if (ship.name === 'UFO') return 300;
    if (ship.sleigh) return ship.sleigh.energyCap;
    if (ship.frame === 'enemyBlinker') return 100;
    if (ship.name === 'Snowman') return 115;
    if (ship.name === 'Supernova') return 120;
    return { common: 40, rare: 60, epic: 80, legendary: 100, mythical: 115, godly: 120 }[ship.rarity] ?? 40;
  }

  const statNames = { booster: ['Speed', 1], wings: ['Speed', 2], fusion: ['Speed', 3], carbon: ['Speed', 4],
    cannon: ['Damage', 1], rail: ['Damage', 2], nova: ['Damage', 3] };
  function itemName(id, style = window.AG?.game?.profile.nameStyle) {
    const tier = statNames[id];
    if (!tier || !['roman', 'numeric'].includes(style)) return ITEMS[id] ? ITEMS[id].name + (SHIPS[id]?.mindControl && !testGame ? ' 🧠' : '') : id;
    return tier[0] + ' ' + (style === 'roman' ? ['I','II','III','IV'][tier[1] - 1] : tier[1]);
  }

  function sleighEnergyDescription(spec) {
    return 'Summons a sleigh at ' + spec.thresholds.join('% and ') + '% energy while charging and draining. At ' +
      spec.energyCap + '% energy, drains ' + spec.drainRate + ' percentage points per second to 0%, then charges again. ' +
      'Energy charges at half speed for ' + spec.slowDuration + 's after each summon.';
  }

  function formatCurrency(amount) {
    for (const [value, suffix] of [[1e12, 't'], [1e9, 'b'], [1e6, 'm'], [1e3, 'k']]) {
      if (Math.abs(amount) >= value) return Number((amount / value).toFixed(2)).toString() + suffix;
    }
    return String(amount);
  }

  return { testGame, cosmeticsPreview, cosmeticsLive, SNOWFALL_SECONDS, SANTA_HAT_DROP_ODDS, HATS, hatIcon, blinkerLive, blinkerPhase, christmasModeLive, enemyRevampLaunch, enemyRevampLive, orbitLaunch, orbitLive, featuredCrate, showHints, get ALIEN_PASS_START() { return releaseAt('battlePass'); }, releaseSchedule, releaseAt, applyChristmasTime, alienPassActive,
    qolActive, alienRevampActive, ufoUpdateActive, combatLive, rewardsLive, economyLive, hangarLive, siegeLive, hullText, REPAIR_DROP_MULTIPLIER, canAwardItem, isFlightItem, isRelayBoost, CHRISTMAS_DROPS, TRAILS, TRAILS_START, ALIEN_TOKEN_START, ALIEN_TOKEN_DURATION, ALIEN_TOKEN_ODDS, ALIEN_EGG_DROP_ODDS, WISP_TRAIL_ODDS, trailsActive, alienTokenActive, alienChestEvent, QUESTS_START, questsActive, SNOW_START, SNOW_END, snowSeason, BALANCE_START, balanceActive, aegisCapacity, crateUnitPrice, CONTENT_START, LAUNCH_DEALS_END, SHIP_CRATE_OFFER_PRICE, launchDealsActive, enemyCrateDealActive, boxingDaySaleActive, BOXING_DAY_END, PREMIUM_PURCHASE_COOLDOWN, updateGiftDay, nextDailyReset, timeRemaining, CURRENCIES, CRATE_BUY_AMOUNTS, VIP_VOUCHER_CLAIM_ENABLED, VIP_VOUCHER_LEVEL, VIP_GEM_DISCOUNT, SUPERNOVA_SHOP_LISTED, SHOP_ACCESS, gemBasePrice, creditShipPrice, UPDATE_GIFTS, contentActive, itemAvailable, liveCrate, merchantCatalog, formatCurrency, energyCapacity, sleighEnergyDescription, formatFireRate, itemName, slotAvailable, fitLoadout, SHIP_ORDER, MERCHANT, BOOST_LOCK, WIDTH, HEIGHT, LAST_WAVE, MAX_WAVE, TARGET_MODES, BOSSES, bossLineup, RARITIES, CRATES, ITEMS, SLOTS, SUPPLY_LEVEL, STACKED_TEST_PICKUP_MIN, MAX_TEST_PICKUP_COUNT, AUTO_SKIP_AT, ICONS, SHIPS, ENEMIES,
    BOOSTS, UPGRADES, SUPPLIES, clamp, difficultyFor, siegeDifficulty, xpForLevel, readProfile };
})();
