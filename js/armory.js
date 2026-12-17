(() => {
  'use strict';

  const AG = window.AG;
  const { ITEMS, SHIPS, UPGRADES, BOOSTS, CRATES, SLOTS, RARITIES } = AG;

  const MENU_ICONS = {
    "ships": "ui/spaceships.png",
    "upgrades": "ui/upgrades.png",
    "boosts": "ui/boosts.png",
    "items": "ui/items.png",
    "trails": "ui/trails.png",
    "crates": "ui/crates.png",
    "flagship": "ui/flagship.png",
    "recipes": "ui/recipes.png",
    "alienRecipes": "ui/alien-recipes.png",
    "keybinds": "ui/keybinds.png",
    "inventory": "ui/inventory.png",
    "shop": "source-pack/General/Shopping%20Basket/Shopping%20Basket%20Yellow%2064.png",
    "craft": "ui/crafter.png",
    "settings": "ui/settings.png",
    "help": "ui/help.png",
    "admin": "ui/admin.png",
    "rewards": "ui/shop-gift.png",
    "snowball": "../items/snowball.svg",
    "snowballs": "../items/snowball_stack.svg",
    "alienSiege": "events/alien.png"
  };

  function menuIcon(control, id) {
    const img = document.createElement('img');
    img.className = 'menu-icon';
    img.src = AG.testGame && (id === 'snowball' || id === 'snowballs')
      ? ITEMS.snowball.icon : 'icons/game-icons/vector-icons/' + MENU_ICONS[id];
    img.alt = '';
    control.prepend(img);
    return control;
  }

  function graphic(id, hover = true, artwork = 'inventory') {
    const item = ITEMS[id];
    if (SHIPS[id]) {
      const ship = AG.shipGraphic(id, SHIPS[id], artwork);
      if (hover) itemHover(ship, id);
      return ship;
    }
    const badge = document.createElement('span');
    badge.className = 'item-icon';
    badge.style.setProperty('--rarity', RARITIES[item.rarity ?? 'common']);
    badge.setAttribute('aria-hidden', 'true');
    if (item.icon || ['credit', 'gem'].includes(id)) {
      const image = document.createElement('img');
      image.src = item.icon ?? item.file;
      image.alt = '';
      image.addEventListener('error', () => { badge.textContent = item.glyph; }, { once: true });
      badge.append(image);
    } else {
      badge.textContent = item.glyph;
    }
    if (hover) itemHover(badge, id);
    return badge;
  }

  function sortItems(catalog, strength) {
    const ranks = Object.keys(RARITIES);
    return Object.keys(catalog).sort((a, b) =>
      ranks.indexOf(catalog[b].rarity ?? 'common') - ranks.indexOf(catalog[a].rarity ?? 'common') ||
      strength(catalog[b]) - strength(catalog[a]) || catalog[a].name.localeCompare(catalog[b].name));
  }

  const titleCase = value => value[0].toUpperCase() + value.slice(1);
  const tooltipText = id => {
    const item = ITEMS[id];
    const snowman = item.frame === 'snowman' ?
      ' · Every 20th homing snowball deals 2× damage and can freeze an enemy once: 5s for the current wave’s main boss and 8s otherwise. Hull, speed, damage and fire rate are 1.4× during snowfall. Both passives work with a fitted Ultimate.' : '';
    if (item.alien) return item.hull + ' hull · ' + Math.round(item.speed) + ' speed · ' + item.damage +
      ' damage · ' + AG.formatFireRate(item.delay) + ' · ' + item.engines + (item.engines === 1 ? ' engine' : ' engines') + ' · ' + AG.energyCapacity(item) + '% energy' + snowman;
    if (!SHIPS[id]) return item.description ?? '';
    if (item.ufo && AG.ufoUpdateActive(AG.game?.now())) {
      return item.hull + ' hull · ' + Math.round(item.speed) + ' speed · 300% energy · 4.5 damage at 4 shots/s before energy bonuses. ' +
        'E toggles laser at 100% energy. Right-click locks energy and weapons behind a shield. 1 aims Tractor Beam and 2 fires a 100% energy splash pulse. Hold E and press 2 at 300% to clear the wave.';
    }
    const barrage = AG.contentActive() && !item.alien && item.barrage;
    return item.description + ' · ' + AG.energyCapacity(item) + '% energy' +
      snowman + (item.ability ? ' · ' + item.ability.name + ' requires an empty Ultimate slot.' : '') +
      (item.sleigh && !item.alien ? ' · ' + item.sleigh.name + ': ' + AG.sleighEnergyDescription(item.sleigh) + ' Requires an empty Ultimate slot.' : '') +
      (barrage ? ' · ' + barrage.name + ' fires ' + barrage.shots + ' shots at ' + barrage.energy + '% energy with at least half of the wave left. Requires an empty Ultimate slot.' : '');
  };

  function specialAbilityLabel(count) {
    const label = document.createElement('strong');
    const icon = document.createElement('img');
    label.className = 'special-ability-label';
    icon.src = 'icons/game-icons/vector-icons/ui/gold-star.png';
    icon.alt = '';
    label.append(icon, count + ' special abilities');
    return label;
  }

  let tooltip;
  let tooltipOwner;
  let tooltipId;
  let openInventoryContext;
  function closeInventoryContext() {
    openInventoryContext?.();
  }

  function hideTooltip() {
    tooltip?.remove();
    tooltip = null;
    tooltipOwner = null;
    tooltipId = null;
  }

  function showItemTooltip(node, id, x, y) {
    if (openInventoryContext) return;
    if (tooltipOwner !== node || tooltipId !== id || !tooltip?.isConnected) {
      hideTooltip();
      tooltipOwner = node;
      tooltipId = id;
      const item = ITEMS[id];
      const tier = item.rarity ?? 'common';
      const crate = AG.liveCrate(id, AG.game?.now?.());
      const label = document.createElement('strong');
      label.textContent = AG.itemName(id) + (item.alien ? ' · Alienated' : '');
      const rarity = document.createElement('small');
      rarity.textContent = titleCase(tier);
      tooltip = document.createElement('aside');
      tooltip.className = 'item-tooltip';
      tooltip.setAttribute('role', 'tooltip');
      tooltip.style.setProperty('--rarity', RARITIES[tier]);
      if (item.icon?.startsWith('icons/revamp-20261215/items/') || item.icon?.startsWith('icons/game-icons/items/test/')) {
        const header = document.createElement('div');
        header.className = 'updated-item-tooltip-heading';
        header.append(graphic(id, false), label);
        tooltip.append(header, rarity);
      } else tooltip.append(label, rarity);
      if (['alienCell', 'alienMind', 'alienSerum', 'gingerbread', 'candyCane', 'hotChocolate', 'snowCrystal'].includes(id) ||
          AG.orbitLive() && (id.startsWith('alien') && !SHIPS[id] ||
            ['snowball', 'snowflake', 'stocking', 'jollyGiftBag', 'christmasTrail'].includes(id))) {
        const eventTag = document.createElement('span');
        eventTag.className = 'event-tag';
        eventTag.textContent = 'Event';
        tooltip.append(eventTag);
      }
      if (crate?.outcomes) {
        const list = document.createElement('ul');
        for (const outcome of crate.outcomes) for (const reward of outcome.items) {
          const row = document.createElement('li');
          const name = document.createElement('span');
          name.textContent = AG.itemName(reward);
          const odds = document.createElement('b');
          odds.textContent = (outcome.weight / outcome.items.length).toLocaleString(undefined, { maximumFractionDigits: 2 }) + '%';
          row.append(graphic(reward, false), name, odds);
          list.append(row);
        }
        tooltip.append(list);
      } else if (tooltipText(id)) {
        const description = document.createElement('p');
        description.textContent = AG.hullText(tooltipText(id));
        tooltip.append(description);
      }
      if (item.specialAbilityCount) {
        if (AG.qolActive(AG.game?.now())) tooltip.append(specialAbilityLabel(item.specialAbilityCount));
        else tooltip.append(document.createTextNode(item.specialAbilityCount + ' special abilities'));
      }
      (node.closest?.('dialog') ?? document.body).append(tooltip);
    }
    const maxX = Math.max(4, window.innerWidth - tooltip.offsetWidth - 6);
    const maxY = Math.max(4, window.innerHeight - tooltip.offsetHeight - 6);
    tooltip.style.left = Math.max(4, Math.min(x + 13, maxX)) + 'px';
    tooltip.style.top = Math.max(4, Math.min(y + 13, maxY)) + 'px';
  }

  function itemHover(node, id, pointer = true) {
    if (pointer) {
      node.addEventListener('pointerenter', event => showItemTooltip(node, id, event.clientX, event.clientY));
      node.addEventListener('pointermove', event => showItemTooltip(node, id, event.clientX, event.clientY));
      node.addEventListener('pointerleave', () => { if (tooltipOwner === node) hideTooltip(); });
    }
    node.addEventListener('focus', () => {
      if (!node.matches(':focus-visible')) return;
      const rect = node.getBoundingClientRect();
      showItemTooltip(node, id, rect.right, rect.top);
    });
    node.addEventListener('blur', () => { if (tooltipOwner === node) hideTooltip(); });
  }

  function dragIcon(event, control) {
    const source = control.querySelector('img');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 28;
    canvas.className = 'drag-icon';
    canvas.style.left = event.clientX + 'px';
    canvas.style.top = event.clientY + 'px';
    const ctx = canvas.getContext('2d');
    if (source?.complete && source.naturalWidth) {
      const scale = 28 / Math.max(source.naturalWidth, source.naturalHeight);
      const width = source.naturalWidth * scale;
      const height = source.naturalHeight * scale;
      ctx.drawImage(source, (28 - width) / 2, (28 - height) / 2, width, height);
    } else {
      ctx.font = '19px system-ui';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(control.firstElementChild?.textContent.trim() || '•', 14, 14);
    }
    document.body.append(canvas);
    event.dataTransfer.setDragImage(canvas, 14, 14);
    requestAnimationFrame(() => canvas.remove());
  }

  function revealBundleRewards(type, rewards, element, button) {
    const dialog = element('dialog', '', 'crate-reveal bundle-reveal');
    const title = element('h2', 'Rewards collected');
    title.id = 'bundle-reward-title';
    dialog.setAttribute('aria-labelledby', title.id);
    const grid = element('div', '', 'inventory-tiles');
    const rarityOrder = Object.keys(RARITIES);
    const items = Object.keys(rewards).filter(id => id !== 'pilotXp').sort((a, b) =>
      rarityOrder.indexOf(ITEMS[a].rarity ?? 'common') - rarityOrder.indexOf(ITEMS[b].rarity ?? 'common') ||
      AG.itemName(a).localeCompare(AG.itemName(b)));
    for (const id of items) {
      const amount = rewards[id];
      const tile = element('div', '', 'inventory-tile');
      decorateRarity(tile, ITEMS[id]);
      tile.tabIndex = 0;
      tile.setAttribute('aria-label', AG.itemName(id) + ', ' + amount.toLocaleString());
      tile.append(graphic(id), element('span', '×' + amount.toLocaleString(), 'inventory-count'));
      grid.append(tile);
    }
    dialog.append(title, grid);
    if (rewards.pilotXp) dialog.append(element('p', '+' + rewards.pilotXp.toLocaleString() + ' Pilot XP', 'panel-note'));
    dialog.append(button('Done', () => dialog.close(), { primary: true }));
    document.body.append(dialog);
    dialog.showModal();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      hideTooltip();
      dialog.remove();
    }, { once: true });
  }

  function buildCrateReel(crate, winningId, random = Math.random) {
    const ranks = Object.keys(RARITIES);
    const tierRank = tier => ranks.indexOf(tier.rarity ?? 'common');
    const sortedRanks = [...new Set(crate.outcomes.map(tierRank))].sort((a, b) => b - a);
    const bestRank = sortedRanks[0];
    const secondRank = sortedRanks[1];
    const bestItems = crate.outcomes.filter(t => tierRank(t) === bestRank).flatMap(t => t.items);
    const godlyItems = crate.outcomes.filter(t => t.rarity === 'godly').flatMap(t => t.items);
    const mythicalItems = crate.outcomes.filter(t => t.rarity === 'mythical').flatMap(t => t.items);
    const chasePool = godlyItems.length || mythicalItems.length ? [...new Set([...godlyItems, ...mythicalItems])] : bestItems;
    const lowerItems = crate.outcomes.filter(t => tierRank(t) < bestRank).flatMap(t => t.items);
    const fallbackPool = lowerItems.length ? lowerItems : crate.outcomes.flatMap(t => t.items);
    const pick = list => list[Math.floor(random() * list.length)];

    const boosted = crate.outcomes.map(t => {
      const r = tierRank(t);
      const mult = r === bestRank ? 4 : secondRank !== undefined && r === secondRank ? 2 : 1;
      return { ...t, weight: t.weight * mult };
    });
    const weightTotal = boosted.reduce((sum, t) => sum + t.weight, 0) || 1;
    const visualCrate = { ...crate, outcomes: boosted.map(t => ({ ...t, weight: 100 * t.weight / weightTotal })) };

    const stopAt = 24;
    const total = stopAt + 5;
    const slots = Array.from({ length: total }, (_, i) => i === stopAt ? winningId : AG.crateRoll(visualCrate, random).id);
    const protectedSlots = new Set([stopAt]);

    const buckets = [[5, 8], [10, 13], [15, 17], [19, 20]];
    const appearances = 3 + (random() < .5 ? 1 : 0);
    for (let b = 0; b < appearances; b++) {
      const [lo, hi] = buckets[b];
      const idx = lo + Math.floor(random() * (hi - lo + 1));
      slots[idx] = pick(bestItems);
      protectedSlots.add(idx);
    }

    if (!bestItems.includes(winningId)) {
      const pickChase = () => {
        if (godlyItems.length && mythicalItems.length) return pick(random() < .60 ? godlyItems : mythicalItems);
        if (mythicalItems.length) return pick(mythicalItems);
        return pick(bestItems);
      };
      const adjacent = [stopAt - 1, stopAt + 1];
      const nonChaseItems = lowerItems.filter(id => !chasePool.includes(id));
      const adjacentPool = nonChaseItems.length ? nonChaseItems : lowerItems;
      for (const index of adjacent) {
        if (bestItems.includes(slots[index]) || chasePool.includes(slots[index])) slots[index] = pick(adjacentPool);
        protectedSlots.add(index);
      }
      if (random() < .15) {
        const primary = random() < .55 ? adjacent[1] : adjacent[0];
        slots[primary] = pick(bestItems);
      } else if (random() < .45) {
        const offset = random() < .5 ? stopAt + 2 : stopAt - 2;
        slots[offset] = pickChase();
        protectedSlots.add(offset);
      }
    }

    for (let i = 1; i < total; i++) {
      if (slots[i] !== slots[i - 1]) continue;
      if (!bestItems.includes(slots[i]) && !chasePool.includes(slots[i])) continue;
      const target = !protectedSlots.has(i) ? i : !protectedSlots.has(i - 1) ? i - 1 : -1;
      if (target < 0 || target === stopAt) continue;
      const alt = fallbackPool.filter(id => id !== slots[target - 1] && id !== slots[target + 1]);
      slots[target] = pick(alt.length ? alt : fallbackPool);
    }

    return { slots, stopAt, bestRank };
  }

  function revealCrate(crateId, batch, element, button, game) {
    const { count, featured: result, rewards } = batch;
    const crate = AG.liveCrate(crateId, game.now());
    const item = ITEMS[result.type];
    const dialog = element('dialog', '', 'crate-reveal');
    const title = element('h2', crate.name + (count > 1 ? ' ×' + count.toLocaleString() : ''));
    title.id = 'crate-reveal-title';
    dialog.setAttribute('aria-labelledby', title.id);
    dialog.style.setProperty('--reward', RARITIES[item.rarity ?? 'common']);
    const viewport = element('div', '', 'reel-window');
    viewport.setAttribute('aria-hidden', 'true');
    const track = element('div', '', 'reel-track');
    const marker = element('div', '', 'reel-marker');
    const enhancedReel = AG.updateUnlocked ? AG.updateUnlocked() : true;
    const stopAt = enhancedReel ? 24 : 16;
    const ranks = Object.keys(RARITIES);
    const { slots, bestRank } = enhancedReel
      ? buildCrateReel(crate, result.type)
      : {
          slots: Array.from({ length: stopAt + 4 }, (_, index) => index === stopAt ? result.type : AG.crateRoll(crate).id),
          bestRank: -1
        };
    let winner;
    slots.forEach((id, index) => {
      const winning = index === stopAt;
      const spec = ITEMS[id];
      const tile = element('div', '', 'reel-tile');
      if (enhancedReel) {
        const r = ranks.indexOf(spec.rarity ?? 'common');
        if (spec.rarity === 'godly' || spec.rarity === 'mythical' || r === bestRank) tile.classList.add('reel-tile-chase');
      }
      tile.style.setProperty('--rarity', RARITIES[spec.rarity ?? 'common']);
      tile.append(graphic(id), element('span', AG.itemName(id)));
      track.append(tile);
      if (winning) {
        winner = tile;
      }
    });
    viewport.append(track, marker);
    const message = element('p', 'Opening crate…', 'reel-result');
    message.setAttribute('role', 'status');
    const centered = tile => 'translateX(' + (viewport.clientWidth / 2 - tile.offsetLeft - tile.offsetWidth / 2) + 'px)';
    let animation;
    let revealed = false;
    function showReward() {
      if (revealed || !dialog.open) return;
      revealed = true;
      animation?.cancel();
      track.style.transform = centered(winner);
      winner.append(element('b', '×' + result.amount.toLocaleString(), 'reel-quantity'));
      winner.classList.add('reel-winner');
      dialog.classList.add('reel-revealed');
      message.textContent = AG.itemName(result.type) + ' ×' + result.amount.toLocaleString() + ' · ' + (item.rarity ?? 'common');
      summary.hidden = false;
      next.hidden = false;
      next.focus({ preventScroll: true });
    }
    const next = button('Done', () => dialog.close(), { primary: true });
    next.hidden = true;
    dialog.addEventListener('cancel', event => { if (!revealed) event.preventDefault(); });
    dialog.append(title, viewport, message, next);
    const summary = element('section', '', 'reel-other');
    summary.hidden = true;
    summary.append(element('h3', 'All rewards'));
    const items = element('ul', '', 'reel-rewards');
    for (const reward of rewards) {
      const spec = ITEMS[reward.type];
      const tile = element('li', '', 'reel-reward-tile');
      tile.style.setProperty('--rarity', RARITIES[spec.rarity ?? 'common']);
      tile.append(graphic(reward.type), element('span', AG.itemName(reward.type)), element('b', '×' + reward.amount.toLocaleString()));
      items.append(tile);
    }
    summary.append(items);
    dialog.append(summary);
    if (batch.stored) dialog.append(element('p', batch.stored.toLocaleString() + ' saved in Inventory.', 'reel-batch-note'));
    document.body.append(dialog);
    dialog.addEventListener('close', () => {
      animation?.cancel();
      dialog.remove();
      for (const reward of rewards) {
        game.notify('loot', reward);
        if (reward.discovered && (!AG.contentActive() || (AG.balanceActive() && game.canVisitBase()))) game.notify('discovery', reward.type);
      }
    }, { once: true });
    dialog.showModal();
    const end = centered(winner);
    track.style.transform = end;
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !track.animate) {
      showReward();
      return;
    }
    animation = track.animate([{ transform: centered(track.children[3]) }, { transform: end }],
      enhancedReel
        ? { duration: 4800, easing: 'cubic-bezier(.16,.82,.22,1)' }
        : { duration: 4600, easing: 'cubic-bezier(.23,.66,.24,1)' });
    animation.addEventListener('finish', showReward, { once: true });
  }

  const craftStackLimit = id => SHIPS[id] ? 1 : 64;
  const makeCraftStack = (id, count) => count > 0 ? { id, count } : null;

  function renderCraft({ game, state, element, button, body, refresh }) {
    const scope = state.alienEventView ? 'alien' : 'normal';
    const stock = id => AG.itemAvailable(id, game.now()) ? game.itemCount(id) : 0;
    const recipes = Object.entries(AG.RECIPES).filter(([, spec]) => AG.craftRecipeAvailable(spec, game, scope));
    const parts = recipes.flatMap(([, recipe]) => recipe.pattern ?? recipe.ingredients);
    const donors = AG.alienRevampActive(game.now()) && scope === 'normal' ? [] : game.profile.unlocked;
    const products = recipes.map(([key, recipe]) => recipe.output ?? ({ mind: 'alienMind', serum: 'alienSerum' })[key]);
    const catalog = [...new Set([...donors, ...parts, ...products])].filter(id => ITEMS[id] &&
      !game.isShipLocked(id) && (!SHIPS[id] || SHIPS[id].alien || AG.canAlienateShip(SHIPS[id])));
    if (state.craftScope !== scope) {
      state.recipeQuery = '';
      state.craftableOnly = false;
      state.craftScope = scope;
      state.craftQuantity = 1;
      state.grid.fill(null);
      state.heldStack = null;
      state.missing = [];
    }
    const missing = state.missing ??= [];
    const reserved = {};
    function reconcile(stack) {
      if (!stack?.id || !ITEMS[stack.id]) return null;
      const { id } = stack;
      const count = Math.min(stack.count, craftStackLimit(id), stock(id) - (reserved[id] ?? 0));
      if (count > 0) reserved[id] = (reserved[id] ?? 0) + count;
      return makeCraftStack(id, count);
    }
    state.grid = state.grid.map(reconcile);
    state.heldStack = reconcile(state.heldStack);
    const categoryFor = id => SHIPS[id] ? 'ships' : UPGRADES[id] ? 'upgrades' : 'items';
    const bankIds = [...new Set([...catalog, state.heldStack?.id, ...state.grid.map(stack => stack?.id)])]
      .filter(id => id && stock(id) > 0);
    const category = state.ingredientTab ?? categoryFor(bankIds[0]);
    const layout = element('div', '', 'craft-layout');
    const table = element('div', '', 'craft-table');
    const grid = element('div', '', 'craft-grid');
    grid.setAttribute('aria-label', 'Crafting grid');
    const bank = element('div', '', 'craft-bank');
    const ingredients = element('div', '', 'ingredient-bank inventory-tiles');
    const cursor = element('span', '', 'craft-cursor');
    cursor.setAttribute('aria-hidden', 'true');
    ingredients.addEventListener('scroll', () => { state.ingredientScroll = ingredients.scrollTop; });
    const listeners = new AbortController();
    state.stopCraftPointer = () => listeners.abort();
    let gesture;

    function drawStack(node, stack, hover = true) {
      node.replaceChildren();
      if (stack) node.append(graphic(stack.id, hover), element('b', '×' + stack.count.toLocaleString(), 'inventory-count craft-count'));
    }

    function showCursor(stack, point) {
      const key = stack ? stack.id + ':' + stack.count : '';
      if (cursor.dataset.stack !== key) {
        cursor.dataset.stack = key;
        drawStack(cursor, stack, false);
      }
      cursor.hidden = !stack || !point;
      if (!cursor.hidden) {
        cursor.style.left = point.x + 'px';
        cursor.style.top = point.y + 'px';
      }
    }

    const remaining = id => Math.max(0, stock(id) -
      state.grid.reduce((total, stack) => total + (stack?.id === id ? stack.count : 0), 0) -
      (state.heldStack?.id === id ? state.heldStack.count : 0));

    function takeFromBank(id, addOne) {
      const held = state.heldStack?.id === id ? state.heldStack.count : 0;
      if (held && !addOne) {
        state.heldStack = null;
      } else {
        const count = Math.min(remaining(id), craftStackLimit(id) - held, addOne ? 1 : Infinity);
        if (!count) return;
        state.heldStack = makeCraftStack(id, held + count);
      }
      state.ingredientTab = categoryFor(id);
      refresh();
    }

    function clickSlot(index, addOne) {
      const slot = state.grid[index];
      const hand = state.heldStack;
      if (addOne || !hand) {
        if (!slot || (hand && slot.id !== hand.id)) return;
        const held = hand?.count ?? 0;
        const taken = Math.min(addOne ? 1 : slot.count, craftStackLimit(slot.id) - held);
        if (!taken) return;
        state.heldStack = makeCraftStack(slot.id, held + taken);
        state.grid[index] = makeCraftStack(slot.id, slot.count - taken);
      } else if (!slot || slot.id === hand.id) {
        const count = slot?.count ?? 0;
        const moved = Math.min(1, craftStackLimit(hand.id) - count);
        if (!moved) return;
        state.grid[index] = makeCraftStack(hand.id, count + moved);
        state.heldStack = makeCraftStack(hand.id, hand.count - moved);
      } else return;
      delete missing[index];
      refresh();
    }

    function returnStack(slotIndex) {
      state.heldStack = null;
      if (slotIndex !== undefined) {
        state.grid[slotIndex] = null;
        delete missing[slotIndex];
      }
      refresh();
    }

    function drawSlot(index, stack, preview = false) {
      const tile = grid.children[index];
      const wanted = missing[index];
      tile.classList.toggle('craft-preview', preview);
      tile.classList.toggle('missing-ingredient', !stack && Boolean(wanted));
      drawStack(tile, stack, !preview);
      if (!stack && wanted) tile.append(graphic(['alienShip', 'donor'].includes(wanted) ? game.profile.ship : wanted));
      const name = stack ? stack.count + ' × ' + AG.itemName(stack.id) : wanted ? 'Missing ' +
        (wanted === 'alienShip' ? 'an Alien spaceship' : wanted === 'donor' ? 'an eligible spaceship' : AG.itemName(wanted)) : 'empty';
      tile.setAttribute('aria-label', 'Slot ' + (index + 1) + ' · ' + name);
    }

    const maxCraftQuantity = 2_147_483_647;
    function readRecipe(slots) {
      const ids = slots.map(stack => stack?.id ?? '');
      const { recipe: key, output, limit } = game.craftPlan(ids, scope);
      const donor = key === 'control' ? game.controlRecipeShip(ids) : ids[4];
      return { ids, key, output: output ?? donor, limit: AG.testGame ? limit : Math.min(limit, maxCraftQuantity) };
    }

    function craft() {
      const { ids, limit } = readRecipe(state.grid);
      const amount = Math.min(quantity, limit);
      if (!amount) return;
      const id = game.craft(ids, scope, amount);
      if (!id) return;
      state.grid = state.grid.map(stack => stack && makeCraftStack(stack.id, stack.count - amount));
      state.craftQuantity = 1;
      state.result = amount.toLocaleString() + ' × ' + AG.itemName(id) + ' crafted.';
      refresh();
    }

    const output = button('', craft);
    output.classList.add('craft-output-slot');
    const outputNote = element('span', '', 'craft-output-note');
    const quantityControls = element('div', '', 'craft-quantity');
    quantityControls.setAttribute('aria-label', 'Craft quantity');
    quantityControls.setAttribute('role', 'group');
    const amountLabel = element('output', '', 'craft-quantity-value');
    amountLabel.setAttribute('aria-live', 'polite');
    const decrease = button('↓', () => changeQuantity(-1));
    const increase = button('↑', () => changeQuantity(1));
    decrease.setAttribute('aria-label', 'Decrease craft quantity');
    increase.setAttribute('aria-label', 'Increase craft quantity');
    quantityControls.append(decrease, amountLabel, increase);
    const craftButton = button('Craft', craft, { primary: true });
    let quantity = 1;
    let displayedLimit = 0;

    function updateQuantity() {
      amountLabel.textContent = quantity.toLocaleString();
      decrease.disabled = quantity <= 1 || !displayedLimit;
      increase.disabled = quantity >= displayedLimit;
      craftButton.disabled = !displayedLimit;
      craftButton.textContent = 'Craft ×' + quantity.toLocaleString();
    }

    function changeQuantity(delta) {
      quantity = Math.max(1, Math.min(displayedLimit, quantity + delta));
      state.craftQuantity = quantity;
      updateQuantity();
    }

    function enableQuantityHold(control, direction) {
      let timer;
      let repeated = false;
      const { signal } = listeners;
      function stop() {
        clearInterval(timer);
      }
      control.style.touchAction = 'none';
      control.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || control.disabled) return;
        stop();
        repeated = false;
        control.setPointerCapture(event.pointerId);
        let ticks = 0;
        timer = setInterval(() => {
          if (control.disabled || !control.isConnected || document.hidden) return stop();
          repeated = true;
          const step = Math.min(maxCraftQuantity, 2 ** Math.floor(ticks / 10));
          changeQuantity(direction * step);
          ticks++;
          if (control.disabled) stop();
        }, 500);
      }, { signal });
      // Keep single clicks and keyboard activation, suppress the release click after a hold.
      control.addEventListener('click', event => {
        if (repeated && event.detail) event.stopImmediatePropagation();
        repeated = false;
      }, { capture: true, signal });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        control.addEventListener(type, stop, { signal });
      }
      window.addEventListener('blur', stop, { signal });
      signal.addEventListener('abort', stop, { once: true });
    }

    if (!AG.testGame) {
      enableQuantityHold(decrease, -1);
      enableQuantityHold(increase, 1);
    }

    function drawOutput(slots, preview = false) {
      const { ids, key, output: id, limit } = readRecipe(slots);
      const pattern = key ? ids.join('|') : '';
      if (!preview && state.craftPattern !== pattern) {
        state.craftPattern = pattern;
        state.craftQuantity = 1;
      }
      const name = key === 'ship' ? 'Alien ' + AG.itemName(id) :
        key === 'control' ? AG.itemName(id) + ' with Mind Control' : key ? AG.itemName(id) : '';
      drawStack(output, key ? { id, count: 1 } : null);
      if (AG.fleetLive() && key === 'ship' && SHIPS[id]) {
        const previewShip = AG.shipGraphic(id, AG.createAlien(SHIPS[id]));
        const icon = output.querySelector('.ship-graphic');
        if (icon) {
          icon.src = previewShip.src;
          icon.className = previewShip.className;
        }
      }
      output.setAttribute('aria-label', key ? 'Craft ' + name : 'Crafting output empty');
      output.disabled = !limit;
      outputNote.textContent = key ? name + ' · ' + recipeCostLabel(key) : 'Output';
      displayedLimit = limit;
      quantity = Math.max(1, Math.min(limit, state.craftQuantity ?? 1));
      updateQuantity();
      layout.toggleAttribute('data-match', Boolean(key));
      if (key) layout.closest('.panel')?.style.setProperty('--craft-aura', RARITIES[recipeRarity(key, id)]);
    }

    function startGesture(event, source, click) {
      if (event.pointerType !== 'mouse' || event.button !== 0 || gesture) return;
      const point = { x: event.clientX, y: event.clientY };
      state.craftPointer = point;
      gesture = { pointer: event.pointerId, target: event.currentTarget, source, click, point, visited: new Set() };
      layout.setPointerCapture(event.pointerId);
    }

    function dragSlots(event) {
      if (gesture?.pointer !== event.pointerId) return;
      const from = gesture.point;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      const distance = Math.hypot(dx, dy);
      if (!gesture.draft && distance < 5) return;
      if (!gesture.draft) {
        gesture.draft = state.grid.slice();
        gesture.hand = state.heldStack;
        const { bankId, slotIndex } = gesture.source;
        if (!gesture.hand && bankId) gesture.hand = makeCraftStack(bankId, Math.min(remaining(bankId), craftStackLimit(bankId)));
        if (!gesture.hand && slotIndex !== undefined) {
          gesture.hand = gesture.draft[slotIndex];
          gesture.draft[slotIndex] = null;
        }
      }
      if (!gesture.hand) return;
      hideTooltip();
      const { hand, draft, visited } = gesture;
      const previousCount = visited.size;
      const steps = Math.max(1, Math.ceil(distance / 10));
      for (let step = 0; step <= steps; step++) {
        const tile = document.elementFromPoint(from.x + dx * step / steps, from.y + dy * step / steps)?.closest('[data-craft-slot]');
        if (tile?.parentElement !== grid) continue;
        const index = Number(tile.dataset.craftSlot);
        const stack = draft[index];
        if ((!stack || stack.id === hand.id) && (stack?.count ?? 0) < craftStackLimit(hand.id)) visited.add(index);
      }
      gesture.point = { x: event.clientX, y: event.clientY };
      if (gesture.preview && visited.size === previousCount) return;
      const perSlot = Math.max(1, Math.floor(hand.count / Math.max(1, visited.size)));
      const preview = draft.slice();
      let left = hand.count;
      for (const index of visited) {
        const count = preview[index]?.count ?? 0;
        const moved = Math.min(left, perSlot, craftStackLimit(hand.id) - count);
        preview[index] = makeCraftStack(hand.id, count + moved);
        left -= moved;
      }
      gesture.preview = preview;
      gesture.left = makeCraftStack(hand.id, left);
      preview.forEach((stack, index) => drawSlot(index, stack, stack !== state.grid[index]));
      drawOutput(preview, true);
    }

    function finishGesture(event, cancel = false) {
      if (gesture?.pointer !== event.pointerId) return;
      const { pointer, target, click, draft, preview, visited } = gesture;
      gesture = undefined;
      if (layout.hasPointerCapture(pointer)) layout.releasePointerCapture(pointer);
      if (cancel) {
        state.grid.forEach((stack, index) => drawSlot(index, stack));
        drawOutput(state.grid);
      } else if (!draft) {
        if (target.contains(document.elementFromPoint(event.clientX, event.clientY))) click();
      } else {
        if (preview && visited.size) {
          for (const index of visited) delete missing[index];
          state.grid = preview;
        }
        state.heldStack = null;
        refresh();
      }
      showCursor(state.heldStack, state.craftPointer);
    }

    layout.addEventListener('dragstart', event => event.preventDefault());
    layout.addEventListener('pointermove', event => {
      if (!(event.buttons & 1)) finishGesture(event);
      else dragSlots(event);
    });
    layout.addEventListener('pointerup', event => {
      if (event.button !== 0) return;
      state.craftPointer = { x: event.clientX, y: event.clientY };
      dragSlots(event);
      finishGesture(event);
    });
    layout.addEventListener('lostpointercapture', event => finishGesture(event, true));
    layout.addEventListener('pointercancel', event => finishGesture(event, true));
    window.addEventListener('blur', () => {
      state.craftPointer = undefined;
      if (gesture) finishGesture({ pointerId: gesture.pointer }, true);
      showCursor(state.heldStack);
    }, { signal: listeners.signal });
    body.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      state.craftPointer = { x: event.clientX, y: event.clientY };
      showCursor(gesture?.preview ? gesture.left : state.heldStack, state.craftPointer);
    }, { signal: listeners.signal });
    body.addEventListener('pointerleave', () => {
      state.craftPointer = undefined;
      showCursor(state.heldStack);
    }, { signal: listeners.signal });

    function wireStack(control, source, click) {
      control.addEventListener('pointerdown', event => {
        if (!event.shiftKey) startGesture(event, source, () => click(false));
      });
      control.addEventListener('contextmenu', event => {
        event.preventDefault();
        if (!gesture) {
          state.craftPointer = { x: event.clientX, y: event.clientY };
          returnStack(source.slotIndex);
        }
      });
    }

    layout.addEventListener('contextmenu', event => {
      if (event.defaultPrevented || gesture || !state.heldStack) return;
      event.preventDefault();
      returnStack();
    });

    state.grid.forEach((stack, index) => {
      const click = split => clickSlot(index, split);
      const tile = button('', event => click(event.shiftKey));
      tile.dataset.craftSlot = index;
      grid.append(tile);
      wireStack(tile, { slotIndex: index }, click);
      drawSlot(index, stack);
    });
    const tabs = element('div', '', 'inventory-tabs craft-tabs');
    for (const [id, label] of [['ships', 'Spaceships'], ['upgrades', 'Upgrades'], ['items', 'Items']]) {
      const tab = button(label, () => { state.ingredientTab = id; state.ingredientScroll = 0; refresh(); });
      tab.setAttribute('aria-pressed', String(category === id));
      tabs.append(tab);
    }
    for (const id of bankIds.filter(id => categoryFor(id) === category)) {
      const count = remaining(id);
      const selected = state.heldStack?.id === id;
      const click = split => takeFromBank(id, split);
      const tile = button('', event => click(event.shiftKey), { disabled: !count && !selected });
      tile.classList.add('inventory-tile', 'craft-inventory-slot');
      decorateRarity(tile, ITEMS[id]);
      tile.setAttribute('aria-pressed', String(selected));
      tile.setAttribute('aria-label', AG.itemName(id) + ' · ' + count + ' in inventory');
      drawStack(tile, { id, count });
      wireStack(tile, { bankId: id }, click);
      ingredients.append(tile);
    }
    if (!ingredients.children.length) ingredients.append(element('p', 'No crafting items in this tab.', 'panel-note'));
    const result = element('div', '', 'craft-output');
    result.append(output, outputNote, quantityControls, craftButton);
    const arrow = element('span', '→', 'craft-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    const workspace = element('div', '', 'craft-workspace');
    const clear = button('Clear grid', () => {
      state.grid.fill(null);
      state.result = '';
      state.missing = [];
      state.craftQuantity = 1;
      state.heldStack = null;
      refresh();
    });
    clear.className = 'quiet clear-craft';
    workspace.append(grid, clear);
    table.append(workspace, arrow, result);
    bank.append(tabs, ingredients);
    layout.append(table, bank, cursor);
    body.append(layout);
    if (game.profile.bestPilotLevel >= 10 && recipes.length) {
      const book = element('section', '', 'quick-recipes');
      const tools = element('div', '', 'recipe-tools');
      const search = element('input');
      search.type = 'search';
      search.placeholder = 'Find a recipe';
      search.setAttribute('aria-label', 'Find a recipe');
      search.value = state.recipeQuery ?? '';
      const filter = button('Craftable only', () => {
        state.craftableOnly = !state.craftableOnly;
        drawChoices();
      });
      tools.append(element('strong', 'Fill recipe'), search, filter);
      const choices = element('div', '', 'recipe-choices');
      const donors = {};
      for (const mode of ['ship', 'control']) {
        if (!recipes.some(([id]) => id === mode)) continue;
        const select = element('select');
        const label = element('label', mode === 'ship' ? 'Donor ship ' : 'Alien ship ');
        const ids = game.profile.unlocked.filter(id => mode === 'ship'
          ? AG.canAlienateShip(SHIPS[id]) : SHIPS[id].alien && !SHIPS[id].mindControl);
        for (const id of ids) {
          const option = element('option', AG.itemName(id));
          option.value = id;
          select.append(option);
        }
        if (!ids.length) {
          select.disabled = true;
          select.append(element('option', 'None available'));
        }
        const selected = state.recipeDonors?.[mode] ?? game.profile.ship;
        if (ids.includes(selected)) select.value = selected;
        donors[mode] = select;
        select.addEventListener('change', () => {
          (state.recipeDonors ??= {})[mode] = select.value;
          drawChoices();
        });
        label.append(select);
        tools.append(label);
      }
      function drawChoices() {
        choices.replaceChildren();
        filter.setAttribute('aria-pressed', String(Boolean(state.craftableOnly)));
        const query = search.value.trim().toLowerCase();
        for (const [key, recipe] of recipes) {
          if (!recipe.name.toLowerCase().includes(query)) continue;
          const donor = donors[key];
          const ship = donor && !donor.disabled ? donor.value : '';
          const pattern = recipe.pattern ?? recipe.ingredients;
          const ids = Array.from({ length: 9 }, (_, i) => {
            const part = pattern[i] || '';
            return ['donor', 'alienShip'].includes(part) ? ship || part : part;
          });
          const limit = donor?.disabled ? 0 : game.craftPlan(ids, scope).limit;
          if (!limit && state.craftableOnly) continue;
          const choice = button('', event => {
            const count = event.shiftKey && limit ? Math.min(64, limit) : 1;
            const allocated = {};
            state.heldStack = null;
            state.missing = [];
            state.grid = ids.map((id, i) => {
              if (!id) return null;
              allocated[id] = (allocated[id] ?? 0) + count;
              if (ITEMS[id] && allocated[id] <= stock(id)) return makeCraftStack(id, count);
              state.missing[i] = id;
              return null;
            });
            state.craftPattern = ids.join('|');
            state.craftQuantity = count;
            state.result = limit ? '' : state.missing.some(Boolean) ? 'Missing ingredients are marked in red.' : 'Requires ' + recipeCostLabel(key) + '.';
            refresh();
          });
          choice.className = 'recipe-choice';
          choice.dataset.recipe = key;
          const icon = recipe.output ?? ({ mind: 'alienMind', serum: 'alienSerum' })[key] ?? (ship || game.profile.ship);
          const copy = element('span', recipe.name);
          copy.append(element('small', limit ? 'Can make ' + limit.toLocaleString() : 'View requirements'));
          choice.classList.toggle('recipe-short', !limit);
          choice.append(graphic(icon, false), copy);
          choices.append(choice);
        }
        if (!choices.childElementCount) choices.append(element('small', 'No matching recipes.'));
      }
      search.addEventListener('input', () => { state.recipeQuery = search.value; drawChoices(); });
      drawChoices();
      book.append(tools, choices);
      if (AG.showHints(game.profile)) book.append(element('small', 'Select a recipe to fill the grid. Shift-click to fill up to 64.'));
      layout.insertBefore(book, bank);
    }
    if (AG.showHints(game.profile)) body.append(element('p', 'Click to pick up a stack. Shift-click to add one item to the cursor. Click a slot to place one, or hold left click and drag to spread the stack. Right-click to return items to inventory.', 'panel-note'));
    drawOutput(state.grid);
    showCursor(state.heldStack, state.craftPointer);
    ingredients.scrollTop = state.ingredientScroll ?? 0;
  }

  function recipeResult(key, donor, element) {
    const recipe = AG.RECIPES[key];
    if (!recipe) return null;
    const id = recipe.output ?? ({ mind: 'alienMind', serum: 'alienSerum' })[key] ?? donor;
    const result = element('div', '', 'recipe-result');
    const text = key === 'ship' ? 'Alien Ship ×1' : key === 'control' ? 'Mind Control added to the Alien ship' : recipe.name + ' ×1';
    const copy = element('div');
    copy.append(element('small', 'Output'), element('strong', text));
    if (key === 'ship') copy.append(element('small', 'The donor ship is converted to an Alien ship. UFO is ineligible.'));
    if (id && ITEMS[id]) result.append(graphic(id));
    result.append(copy);
    return result;
  }

  function recipeRarity(id, ship) {
    if (id === 'ship') return 'godly';
    const result = AG.RECIPES[id]?.output ?? ({ mind: 'alienMind', serum: 'alienSerum' })[id] ?? ship;
    return ITEMS[result]?.rarity ?? 'common';
  }

  function recipeCostLabel(id) {
    const { gems, credits } = AG.recipeCost(id);
    if (!gems && !credits) return 'Free';
    return gems + ' Star Gems + ' + credits.toLocaleString() + ' Credits';
  }

  function renderRecipes(body, element, button, game, state, refresh) {
    const split = AG.alienRevampActive(game.now());
    const scope = state.alienEventView ? 'alien' : 'normal';
    const activeTab = state.recipeTab ?? (AG.contentActive() ? 'normal' : 'event');
    if (!split) {
      const tabs = element('div', '', 'inventory-tabs');
      tabs.setAttribute('role', 'group');
      tabs.setAttribute('aria-label', 'Recipe categories');
      for (const [id, label] of [['normal', 'Normal'], ['event', 'Event']]) {
        const tab = button(label, () => { state.recipeTab = id; refresh(); });
        tab.setAttribute('aria-pressed', String(activeTab === id));
        tabs.append(tab);
      }
      body.append(tabs);
    }
    const list = element('div', '', 'recipe-list');
    body.append(list);
    const ships = Object.keys(AG.BASE_SHIPS).filter(id => AG.itemAvailable(id, game.now()) && AG.canAlienateShip(SHIPS[id]));
    const example = ships.includes(game.profile.ship) ? game.profile.ship : ships[0];
    const alienExample = game.profile.unlocked.find(id => SHIPS[id].alien) ?? example;
    const ingredients = {
      ship: [['alienCell', 'Alien Cells ×6'], [example, 'Any owned spaceship ×1'],
        ['alienMind', 'Alien Mind ×1'], ['alienSerum', 'Alien Mind Serum ×1']],
      mind: [['alienCell', 'Alien Cells ×9']],
      serum: [['alienCell', 'Alien Cells ×8'], ['alienMind', 'Alien Mind ×1']],
      control: [[alienExample, 'Any Alien spaceship ×1'], ['alienSerum', 'Alien Mind Serum ×1'], ['alienMind', 'Alien Mind ×1']]
    };
    const rank = id => Object.keys(RARITIES).indexOf(recipeRarity(id, id === 'control' ? alienExample : example));
    const order = game.profile.bestPilotLevel >= 10 ? -1 : 1;
    const recipes = Object.entries(AG.RECIPES).sort(([a], [b]) => order *
      (rank(a) - rank(b) || AG.recipeCost(a).gems - AG.recipeCost(b).gems));
    for (const [key, recipe] of recipes) {
      if (!AG.craftRecipeAvailable(recipe, game, scope)) continue;
      if (!split && Boolean(recipe.event) !== (activeTab === 'event')) continue;
      const card = element('article', '', 'recipe-card');
      card.style.setProperty('--recipe-rarity', RARITIES[recipeRarity(key, key === 'control' ? alienExample : example)]);
      card.append(element('h3', recipe.name));
      if (key === 'ship') {
        card.classList.add('alien-recipe');
        card.append(element('p', 'Enhanced ship · 1.15× donor stats', 'alien-recipe-label'));
      }
      card.append(element('p', recipeCostLabel(key), 'panel-note'));
      if (recipe.pattern) {
        const grid = element('div', '', 'craft-grid recipe-grid');
        for (const id of recipe.pattern) {
          const slot = element('div', '', 'recipe-slot');
          if (!id) { grid.append(slot); continue; }
          const anyShip = id === 'donor';
          const name = anyShip ? 'Any owned spaceship' : AG.itemName(id);
          slot.setAttribute('role', 'img');
          slot.setAttribute('aria-label', name);
          slot.title = name;
          slot.append(graphic(anyShip ? example : id));
          if (anyShip && ships.length > 1) {
            let index = Math.max(0, ships.indexOf(example));
            const rotation = setInterval(() => {
              if (!slot.isConnected) { clearInterval(rotation); return; }
              index = (index + 1) % ships.length;
              slot.replaceChildren(graphic(ships[index]));
            }, 850);
          }
          grid.append(slot);
        }
        card.append(grid);
      } else card.append(element('p', 'Place the three ingredients anywhere in the grid.'));
      const legend = element('ul', '', 'recipe-legend');
      const counts = {};
      for (const id of (recipe.pattern ?? recipe.ingredients).filter(Boolean)) counts[id] = (counts[id] ?? 0) + 1;
      const labels = ingredients[key] ?? Object.entries(counts).map(([id, count]) => [id, AG.itemName(id) + ' ×' + count]);
      for (const [id, label] of labels) {
        const row = element('li');
        row.append(graphic(id), element('span', label));
        legend.append(row);
      }
      card.append(legend);
      card.append(recipeResult(key, key === 'control' ? alienExample : example, element));
      list.append(card);
    }
    if (!list.children.length) body.append(element('p', 'Normal recipes unlock with the Asteroid update.', 'panel-note'));
  }

  function decorateRarity(node, item) {
    const donor = Object.values(AG.BASE_SHIPS).find(ship => ship.name === item.donor?.replace(/^Alien /, ''));
    node.style.setProperty('--rarity', RARITIES[item.rarity ?? 'common']);
    if (item.alien) {
      node.classList.add('alien-rarity');
      node.style.setProperty('--donor-rarity', RARITIES[item.donorRarity ?? donor?.rarity ?? item.rarity]);
    }
    node.classList.add('rarity-outline');
  }

  const rarityRank = id => Object.keys(RARITIES).indexOf(SHIPS[id].rarity);

  function shipRank(id) {
    const ship = SHIPS[id];
    const base = ship.alien ? Object.keys(AG.BASE_SHIPS).find(key => AG.BASE_SHIPS[key].name === ship.donor?.replace(/^Alien /, '')) : id;
    const rank = AG.SHIP_ORDER.indexOf(base);
    return (rank < 0 ? AG.SHIP_ORDER.length : rank) - (ship.alien ? .25 : 0);
  }

  function confirmPremiumPurchase(name, price) {
    return price === 0 || AG.confirmAction({
      title: 'Confirm purchase',
      message: name + ' costs ' + price.toLocaleString() + ' Star Gems.',
      action: 'Buy'
    });
  }

  function renderCrateShop(game, state, element, button, refresh) {
    const shelf = element('div', '', 'shop-crates');
    const flash = state.crateFlash;
    state.crateFlash = '';
    const featured = AG.featuredCrate(game.now());
    const clock = element('small', '', 'rotation-clock');
    const updateClock = () => {
      const now = game.now();
      const remaining = Math.ceil((3600000 - now % 3600000) / 1000);
      const next = AG.featuredCrate(now + 3600000);
      clock.textContent = 'Next · ' + CRATES[next].name + ' in ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
    };
    updateClock();
    const timer = setInterval(() => {
      if (!shelf.isConnected) clearInterval(timer);
      else if (featured !== AG.featuredCrate(game.now())) { clearInterval(timer); refresh(); }
      else updateClock();
    }, 1000);
    if (AG.itemAvailable(featured, game.now())) {
      const id = featured;
      const crate = CRATES[id];
      const limit = game.cratePurchaseLimit(id);
      const card = element('article', '', 'shop-crate');
      card.style.setProperty('--rarity', RARITIES[crate.rarity]);
      if (flash === id) card.classList.add('crate-purchased');
      const art = element('div', '', 'shop-crate-art');
      const icon = graphic(id);
      icon.tabIndex = 0;
      icon.removeAttribute('aria-hidden');
      icon.setAttribute('aria-label', crate.name + ' drop rates');
      art.append(icon);
      const info = element('div', '', 'shop-crate-info');
      const title = element('h3', crate.name);
      const unitPrice = game.discountedGemPrice(AG.crateUnitPrice(id, game.now()));
      const pricing = element('p', unitPrice + ' Star Gems each · ' + game.itemCount(id).toLocaleString() + ' owned', 'panel-note');
      const quick = element('div', '', 'crate-quick-buy');
      function quote(count) {
        const now = game.now();
        const price = game.cratePurchasePrice(id, count, now);
        const introductory = price !== 0 && AG.balanceActive(now) && id === 'shipCrate' && count === 1 &&
          AG.launchDealsActive(now) && !game.profile.shipCrateOfferUsed;
        return { introductory, price: introductory ? AG.SHIP_CRATE_OFFER_PRICE : price };
      }
      async function purchase(count, shown) {
        const current = quote(count);
        if (shown.price !== current.price || shown.introductory !== current.introductory) {
          state.result = 'The price changed. Check the new price and try again.';
          refresh();
          return;
        }
        if (!await confirmPremiumPurchase(count.toLocaleString() + ' × ' + crate.name, current.price)) return;
        if (!(current.introductory ? game.buyIntroShipCrate() : game.buyCrates(id, count, current.price))) return refresh();
        state.result = count.toLocaleString() + (count === 1 ? ' crate saved in Inventory.' : ' crates saved in Inventory.');
        state.crateFlash = id;
        refresh();
      }
      for (const count of AG.CRATE_BUY_AMOUNTS) {
        const shown = quote(count);
        const { introductory, price } = shown;
        const choice = button('Buy ' + count, () => purchase(count, shown), { disabled: !(introductory ? game.canBuyIntroShipCrate() : game.canBuyCrates(id, count)) });
        const amount = element('small', '', price < count * unitPrice ? 'sale-price' : '');

        if (introductory) amount.classList.add('intro-price');
        amount.append(element('span', price === 0 ? 'Free · Alien Token' : price + (price === 1 ? ' Gem' : ' Gems')));
        choice.append(amount);
        choice.setAttribute('aria-label', 'Buy ' + count + ' ' + crate.name + (count === 1 ? '' : 's') +
          (price === 0 ? ' free with Alien Token' : ' for ' + price + ' Star Gems'));
        quick.append(choice);
      }
      info.append(title, pricing, clock);
      info.append(quick);
      if (id === 'enemyCrate' && AG.enemyCrateDealActive(game.now())) {
        info.append(element('p', '25% off Buy 1, Buy 4 and Buy 10', 'sale-note'));
      }
      if (!AG.balanceActive(game.now()) && id === 'shipCrate' && AG.launchDealsActive(game.now()) && !game.profile.shipCrateOfferUsed) {
        const offer = button('One-time offer · ' + AG.SHIP_CRATE_OFFER_PRICE + ' Star Gem', async () => {
          if (!await confirmPremiumPurchase(crate.name, AG.SHIP_CRATE_OFFER_PRICE) || !game.buyIntroShipCrate()) return;
          state.result = 'Spaceship Crate saved in Inventory.';
          state.crateFlash = id;
          refresh();
        }, { disabled: !game.canBuyIntroShipCrate() });
        offer.classList.add('crate-intro-offer');
        info.append(element('p', '75% off one Spaceship Crate', 'sale-note'), offer);
      }
      if (game.canBuyCustomCrateAmount) {
        const controls = element('form', '', 'crate-batch-controls crate-admin-buy');
        const quantity = element('input');
        quantity.type = 'number';
        quantity.min = '1';
        quantity.max = String(Math.max(1, limit));
        quantity.step = '1';
        quantity.value = '1';
        quantity.disabled = limit < 1;
        quantity.setAttribute('aria-label', crate.name + ' custom purchase quantity');
        let shown;
        const buy = button('Buy custom', () => purchase(quantity.valueAsNumber, shown), { disabled: limit < 1 });
        buy.type = 'button';
        function updateTotal() {
          const count = quantity.valueAsNumber;
          shown = quote(count);
          buy.disabled = !(shown.introductory ? game.canBuyIntroShipCrate() : game.canBuyCrates(id, count));
          buy.textContent = buy.disabled ? 'Buy custom' : 'Buy custom · ' + (shown.price === 0 ? 'Free · Alien Token' : AG.formatCurrency(shown.price) + ' Gems');
        }
        controls.addEventListener('submit', event => {
          event.preventDefault();
          if (!buy.disabled) purchase(quantity.valueAsNumber, shown);
        });
        quantity.addEventListener('input', updateTotal);
        updateTotal();
        controls.append(quantity, buy);
        info.append(controls);
      }
      card.append(art, info);
      shelf.append(card);
    }
    return shelf;
  }

  function renderUpdateGifts(game, state, element, button, refresh) {
    const section = element('section', '', 'update-gifts');
    section.setAttribute('aria-label', 'Free update gifts');
    const { day, claimed, nextAt } = game.updateGiftProgress();
    const resetAt = AG.nextDailyReset(game.now());
    const reset = element('p', 'Resets in ' + AG.timeRemaining(resetAt - game.now()), 'panel-note');
    section.append(element('h3', 'Daily free gifts'), reset);
    const steps = element('ol', '', 'gift-steps');
    AG.UPDATE_GIFTS.forEach(({ rewards }, index) => {
      const step = element('li', '', 'gift-step');
      if (index === claimed) step.classList.add('gift-current');
      const items = element('ul', '', 'gift-items');
      for (const [id, count] of Object.entries(rewards)) {
        const row = element('li');
        row.append(graphic(id), element('span', count.toLocaleString() + ' × ' + AG.itemName(id)));
        items.append(row);
      }
      step.append(element('h4', ['Small Gift', 'Medium Gift', 'Large Gift'][index]), items);
      if (index === claimed) {
        const claim = button('Claim free gift', () => {
          if (!game.claimUpdateGift()) return;
          state.result = AG.rewardsLive(game.now()) ? ['Small Gift', 'Medium Gift', 'Large Gift'][index] + ' claimed.' : 'Update gift claimed.';
          refresh();
        }, { primary: true });
        const update = () => {
          const remaining = game.giftWaitSeconds(claimed, nextAt);
          const text = remaining ? 'Ready in ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0') : 'Claim free gift';
          if (claim.textContent !== text) claim.textContent = text;
          claim.disabled = remaining > 0 || !game.canVisitBase();
          return remaining;
        };
        if (update()) {
          const timer = setInterval(() => {
            if (!claim.isConnected || !update()) clearInterval(timer);
          }, 250);
        }
        step.append(claim);
      } else if (index < claimed) step.append(element('p', 'Claimed', 'gift-status'));
      steps.append(step);
    });
    section.append(steps);
    const dayTimer = setInterval(() => {
      if (!section.isConnected) clearInterval(dayTimer);
      else if (AG.updateGiftDay(game.now()) !== day) { clearInterval(dayTimer); refresh(); }
      else reset.textContent = 'Resets in ' + AG.timeRemaining(resetAt - game.now());
    }, 1000);
    return section;
  }

  function premiumTime(milliseconds) {
    const seconds = Math.ceil(milliseconds / 1000);
    return (seconds >= 3600 ? Math.floor(seconds / 3600) + 'h ' : '') +
      Math.floor(seconds / 60) % 60 + 'm ' + seconds % 60 + 's';
  }

  function shopAccessCard(game, key, element, button, refresh) {
    const { name, level } = AG.SHOP_ACCESS[key];
    const cost = game.shopAccessPrice(key);
    const vip = key === 'vipShopAccess';
    const section = element('section', '', 'shop-access-card' + (vip ? ' shop-access-vip' : ''));
    const header = element('header', '', 'shop-access-head');
    const title = element('h3', name);
    const badge = element('img');
    badge.src = vip ? ITEMS.vipPassVoucher.icon : 'icons/game-icons/vector-icons/' + MENU_ICONS.shop;
    badge.alt = '';
    const decor = element('span', '', 'shop-access-decor');
    for (const icon of vip ? ['vip-crown', 'shop-gift'] : ['gold-star', 'shop-gift']) {
      const art = element('img');
      art.src = 'icons/game-icons/vector-icons/ui/' + icon + '.png';
      art.alt = '';
      decor.append(art);
    }
    header.append(badge, title, decor);
    section.append(header);
    if (vip) {
      const perks = element('ul', '', 'shop-access-perks');
      perks.append(element('li', Math.round(AG.VIP_GEM_DISCOUNT * 100) + '% off Star Gem prices in the Premium Shop'),
        element('li', 'Instant daily Small Gift'));
      section.append(element('strong', 'Perks'), perks);
    } else section.append(element('p', 'Unlock the Premium Shop and its daily gifts.'));
    const owned = game.profile[key];
    const requirements = element('ul', '', 'shop-access-requirements');
    requirements.setAttribute('aria-label', name + ' requirements');
    for (const [label, met] of [
      ['Pilot level ' + level, owned || game.profile.bestPilotLevel >= level],
      [cost.toLocaleString() + ' Credits', owned || game.credits >= cost]
    ]) {
      const row = element('li');
      const status = element('span', met ? '✓' : '–', 'shop-access-status' + (met ? ' is-met' : ''));
      status.setAttribute('role', 'img');
      status.setAttribute('aria-label', met ? 'Requirement met' : 'Requirement pending');
      row.append(status, element('span', label));
      requirements.append(row);
    }
    section.append(requirements);
    if (owned) section.append(element('p', 'Access owned', 'panel-note'));
    else section.append(button('Unlock · ' + cost.toLocaleString() + ' Credits', () => {
      if (game.buyShopAccess(key)) refresh();
    }, { primary: true, disabled: !game.canBuyShopAccess(key) }));
    return section;
  }

  function renderArmory({ kind, state, game, body, button, element, open, dismiss, refresh, alienInventory = false }) {
    const profile = game.profile;
    const base = game.canVisitBase();
    const gemLabel = price => price === 0 ? 'Free · Alien Token' : 'Buy · ' + AG.formatCurrency(price) + ' Star Gems';
    const cards = element('div', '', 'cards armory-cards');
    const tiles = element('div', '', 'inventory-tiles');
    const eventTiles = element('div', '', 'inventory-tiles');
    const starredTiles = element('div', '', 'inventory-tiles starred-ship-tiles');
    const qol = AG.qolActive(game.now());
    const tileChoices = new Map();
    closeInventoryContext();

    function inventoryContext(tile, id, action, x, y, favorite) {
      if (!action) return;
      closeInventoryContext();
      hideTooltip();
      const menu = element('div', '', 'item-tooltip inventory-context');
      menu.setAttribute('role', 'group');
      menu.setAttribute('aria-label', AG.itemName(id) + ' actions');
      menu.style.setProperty('--rarity', RARITIES[ITEMS[id].rarity ?? 'common']);
      const name = element('strong', AG.itemName(id));
      if (favorite) {
        const heading = element('header', '', 'inventory-context-heading');
        heading.append(name, favorite);
        menu.append(heading);
      } else menu.append(name);
      menu.append(element('small', titleCase(ITEMS[id].rarity ?? 'common')), action);
      document.body.append(menu);
      menu.style.left = Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4)) + 'px';
        const anchor = tile.getBoundingClientRect();
      const top = y + menu.offsetHeight <= innerHeight - 4 ? y : anchor.top - menu.offsetHeight - 4;
      menu.style.top = Math.max(4, top) + 'px';
      tile.setAttribute('aria-expanded', 'true');
      const listeners = new AbortController();
      openInventoryContext = () => {
        listeners.abort();
        menu.remove();
        tile.setAttribute('aria-expanded', 'false');
        openInventoryContext = null;
      };
      document.addEventListener('pointerdown', event => {
        if (!menu.contains(event.target)) closeInventoryContext();
      }, { signal: listeners.signal });
      document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        closeInventoryContext();
        tile.focus({ preventScroll: true });
      }, { capture: true, signal: listeners.signal });
      menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    }

    function trailPurchase(id, quote, canBuy, buy, label) {
      let price = quote();
      const control = button('', async () => {
        if (await buy(price)) state.result = AG.itemName(id) + (kind === 'shop' && !AG.testGame ? ' purchased.' : ' acquired.');
        refresh();
      });
      function update() {
        price = quote();
        const wait = game.trailWait(id);
        control.disabled = Boolean(wait) || !canBuy();
        control.textContent = wait ? 'Restocks in ' + premiumTime(wait) : label(price);
      }
      update();
      const timer = setInterval(() => {
        if (control.isConnected) update();
        else clearInterval(timer);
      }, 1000);
      return control;
    }

    function tileCard(id, action, count, doubleClick, copy) {
      const key = copy ? id + ':' + copy : id;
      const item = ITEMS[id];
      const rarity = item.rarity ?? 'common';
      let contextStar;
      function showActions(event) {
        const box = tile.getBoundingClientRect();
        inventoryContext(tile, id, action, event.clientX || box.left, box.bottom + 4, contextStar);
      }
      const tile = button('', event => {
        state.selectedItem = state.selectedItem === key ? '' : key;
        for (const [itemKey, entry] of tileChoices) entry.tile.setAttribute('aria-pressed', String(itemKey === state.selectedItem));
        if (event.pointerType === 'touch') showActions(event);
      });
      if (doubleClick) tile.addEventListener('dblclick', doubleClick);
      if (action) {
        tile.setAttribute('aria-expanded', 'false');
        tile.addEventListener('contextmenu', event => { event.preventDefault(); showActions(event); });
        tile.addEventListener('keydown', event => {
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); showActions(event); }
        });
      }
      tile.className = 'inventory-tile';
      tile.style.setProperty('--rarity', RARITIES[rarity]);
      decorateRarity(tile, item);
      if (item.frame === 'enemyBlinker') tile.classList.add('blinker-inventory-tile');
      itemHover(tile, id, false);
      tile.setAttribute('aria-label', AG.itemName(id) + ', ' + rarity + (copy && count === 1 ? ', copy ' + copy : ', quantity ' + (count || 1)));
      const artwork = AG.testGame && kind === 'inventory' && SHIPS[id] ? 'flight' : 'inventory';
      tile.append(graphic(id, true, artwork));
      if (game.isShipLocked(id)) {
        tile.append(element('b', 'Locked', 'inventory-lock'));
        tile.setAttribute('aria-label', AG.itemName(id) + ', locked, owner only');
        tile.disabled = true;
        tiles.append(tile);
        tileChoices.set(key, { tile, action: null });
        return;
      }
      if (!copy || count > 1) tile.append(element('b', '×' + (count || 1).toLocaleString(), 'inventory-count'));
      if (copy && profile.ship === id && profile.shipCopy === copy) tile.classList.add('equipped-ship-copy');
      tile.draggable = true;
      tile.addEventListener('dragstart', event => {
        event.dataTransfer.setData('text/plain', id);
        hideTooltip();
        dragIcon(event, tile);
      });
      if (qol && SHIPS[id]) {
        const favoriteKey = copy ? 'favoriteShipCopies' : 'favoriteShips';
        const starred = profile[favoriteKey].includes(key);
        const entry = element('div', '', 'ship-inventory-entry');
        const name = AG.itemName(id);
        const star = button(copy || AG.testGame ? '' : '★', () => {
          profile[favoriteKey] = starred ? profile[favoriteKey].filter(ship => ship !== key) : [...profile[favoriteKey], key];
          if (copy && !starred && state.inventoryScroll) state.inventoryScroll.ships = 0;
          game.save();
          refresh();
          const target = AG.testGame ? 'data-inventory-ship' : 'data-favorite-ship';
          body.querySelector('[' + target + '="' + key + '"]')?.focus({ preventScroll: true });
        });
        if (copy || AG.testGame) {
          const icon = element('img');
          icon.src = 'icons/game-icons/vector-icons/ui/gold-star.png';
          icon.alt = '';
          star.append(icon);
        }
        star.className = 'favorite-ship';
        star.dataset.favoriteShip = key;
        star.setAttribute('aria-pressed', String(starred));
        star.setAttribute('aria-label', (starred ? 'Unstar ' : 'Star ') + name + (count > 1 ? ' stack' : copy ? ' copy ' + copy : ''));
        entry.append(tile);
        if (AG.testGame) {
          contextStar = star;
          tile.dataset.inventoryShip = key;
        } else entry.append(star);
        (starred ? starredTiles : tiles).append(entry);
      } else tiles.append(tile);
      tileChoices.set(key, { tile, action });
    }

    function card(id, text, action, count = 0, doubleClick) {
      if (kind === 'inventory') { tileCard(id, action, count, doubleClick); return; }
      const item = ITEMS[id];
      const row = element('div', '', 'card item-card');
      if (qol && (kind === 'merchant' || kind === 'hangar' && SHIPS[id] || kind === 'shop' && AG.TRAILS[id])) row.classList.add('shop-lift');
      if (SHIPS[id]) decorateRarity(row, item);
      const copy = element('div');
      const header = element('strong', AG.itemName(id) + (count ? ' ×' + count : ''));
      const rarity = element('span', item.rarity ?? 'common', 'item-rarity');
      rarity.style.color = RARITIES[item.rarity ?? 'common'];
      copy.append(header, rarity, element('small', text));
      
      row.append(graphic(id), copy);
      if (action) row.append(action);
      cards.append(row);
    }

    function footer(...actions) {
      const row = element('div', '', 'home-actions');
      row.append(...actions, button('Back', dismiss));
      body.append(row);
    }

    if (kind === 'shipPicker') {
      const list = element('div', '', 'ship-picker');
      for (const id of [...profile.unlocked].sort((a, b) => rarityRank(b) - rarityRank(a) || shipRank(a) - shipRank(b))) {
        const ship = SHIPS[id];
        if (game.isShipLocked(id)) continue;
        const pick = button('', () => open('outfit', { ship: id, copy: profile.ship === id ? profile.shipCopy : 1, part: state.part }));
        pick.append(graphic(id), element('strong', AG.itemName(id)),
          element('small', (ship.alien ? 'Alienated · ' : '') + titleCase(ship.rarity) + ' · ' + AG.formatFireRate(ship.delay)));
        itemHover(pick, id, false);
        decorateRarity(pick, ship);
        list.append(pick);
      }
      body.append(list);
      footer();
    } else if (kind === 'merchant') {
      body.append(element('p', AG.formatCurrency(game.credits) + ' Credits available', 'panel-note'));
      const stock = game.merchantStock();
      const clock = element('p', '', 'panel-note');
      const updateStockClock = () => {
        const seconds = Math.max(0, Math.ceil((stock.until - game.now()) / 1000));
        clock.textContent = 'Restock in ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
        return seconds;
      };
      const restock = button('', () => {
        if (game.buyMerchantRestock(restockPrice)) state.result = 'Merchant restocked.';
        refresh();
      });
      let restockPrice;
      function updateRestock() {
        restockPrice = game.merchantRestockPrice();
        restock.textContent = restockPrice === null ? 'Restock limit reached · Resets next hour' :
          'Restock · ' + AG.formatCurrency(restockPrice) + ' Credits';
        restock.disabled = !base || restockPrice === null || game.credits < restockPrice;
      }
      updateStockClock();
      updateRestock();
      body.append(clock, restock);
      if (game.canAdminRestock?.()) {
        body.append(button('Restock until Godly', () => {
          if (game.restockUntilGodly()) {
            state.result = 'Godly upgrade in stock.';
            refresh();
          }
        }, { disabled: !base || game.run?.practice }));
      }
      const timer = setInterval(() => {
        if (!clock.isConnected) { clearInterval(timer); return; }
        updateRestock();
        if (!updateStockClock()) { clearInterval(timer); refresh(); }
      }, 1000);
      for (const id of stock.ids) {
        const price = game.merchantPrice(id);
        const required = game.merchantLevel(stock.ids.indexOf(id));
        const locked = profile.bestPilotLevel < required;
        const sold = stock.sold.includes(id);
        card(id, ITEMS[id].description, button(locked ? 'Pilot level ' + required : sold ? 'Out of stock' : AG.formatCurrency(price) + ' Credits', () => {
          if (game.buyMerchant(id)) state.result = ITEMS[id].name + ' purchased.';
          refresh();
        }, { disabled: locked || sold || !base || game.credits < price }));
      }
      if (!AG.orbitLive() && AG.trailsActive(game.now())) {
        const id = 'rocketTrail';
        const price = AG.TRAILS[id].creditPrice;
        card(id, ITEMS[id].description, trailPurchase(id, () => price, () => base && game.credits >= price,
          () => game.buyMerchant(id), value => AG.formatCurrency(value) + ' Credits'));
      }
      body.append(cards);
      footer();
    } else if (kind === 'autoBoost') {
      const headings = element('div', '', 'inventory-tabs');
      for (const [id, label] of [['load', 'Available boosts'], ['queue', 'Loaded boosts']]) {
        const tab = button(label, () => { state.relayTab = id; refresh(); });
        tab.setAttribute('aria-pressed', String((state.relayTab ?? 'load') === id));
        headings.append(tab);
      }
      const reserve = element('section', '', 'reserve-grid');
      const relay = state.relayItem ?? 'boostRelay';
      const { capacity, types: maxTypes } = UPGRADES[relay].boostRelay;
      const stock = profile.boostReserves[relay];
      const types = Object.keys(stock).length;
      if (state.relayTab !== 'queue') reserve.append(button('Load all', () => { game.loadAllBoosts(relay); refresh(); }));
      reserve.append(element('p', types + '/' + maxTypes + ' boost types · up to ' + capacity + ' copies per type', 'panel-note'));
      let rows = 0;
      for (const [id, boost] of Object.entries(BOOSTS)) {
        const available = profile.boosts[id] ?? 0;
        const stored = stock[id] ?? 0;
        const unloading = state.relayTab === 'queue';
        if (unloading ? !stored : !available || !AG.isRelayBoost(id)) continue;
        const row = element('div', '', 'reserve-row');
        const action = button(unloading ? 'Unload' : 'Load', () => {
          if (game.adjustBoostReserve(id, unloading ? -1 : 1, relay)) refresh();
        }, { disabled: !unloading && (stored >= capacity || (!stored && types >= maxTypes)) });
        if (AG.showHints(profile)) action.title = unloading ? 'Right-click to unload all' : 'Right-click to load as many as fit';
        action.addEventListener('contextmenu', event => {
          event.preventDefault();
          if (game.adjustBoostReserve(id, unloading ? -capacity : capacity, relay)) refresh();
        });
        row.append(graphic(id), element('span', boost.name + ' · ' + stored + '/' + capacity + ' loaded'), action);
        reserve.append(row);
        rows++;
      }
      if (!rows) reserve.append(element('p', 'No boosts here yet.'));
      body.append(headings, reserve);
      footer();
    } else if (kind === 'shop') {
      if (AG.boxingDaySaleActive(game.now())) {
        const sale = element('aside', '', 'boxing-day-sale');
        const remaining = element('span');
        function updateSale() { remaining.textContent = 'Ends in ' + AG.timeRemaining(AG.BOXING_DAY_END - game.now()); }
        updateSale();
        sale.append(element('strong', 'Boxing Day sale · 25% off'), remaining);
        body.append(sale);
        const timer = setInterval(() => {
          if (!sale.isConnected) clearInterval(timer);
          else if (!AG.boxingDaySaleActive(game.now())) { clearInterval(timer); refresh(); }
          else updateSale();
        }, 1000);
      }
      if (!game.canAccessPremium()) {
        body.append(shopAccessCard(game, 'premiumShopAccess', element, button, refresh));
        footer();
        return;
      }
      if (AG.economyLive(game.now())) {
        const drawer = element('aside', '', 'vip-drawer');
        const toggle = button('', event => {
          setOpen(event.pointerType === 'mouse' || !drawer.classList.contains('expanded'));
        });
        toggle.className = 'vip-toggle';
        toggle.setAttribute('aria-label', 'VIP Shopper');
        toggle.setAttribute('aria-controls', 'vip-offer');
        const crown = element('img');
        crown.alt = '';
        crown.src = 'icons/game-icons/vector-icons/ui/vip-crown.png';
        toggle.append(crown);
        const offer = shopAccessCard(game, 'vipShopAccess', element, button, refresh);
        offer.id = 'vip-offer';
        function setOpen(value) {
          drawer.classList.toggle('expanded', value);
          toggle.setAttribute('aria-expanded', String(value));
          offer.inert = !value;
        }
        setOpen(false);
        drawer.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') setOpen(true); });
        drawer.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !offer.contains(document.activeElement)) setOpen(false); });
        drawer.addEventListener('focusout', e => { if (!drawer.contains(e.relatedTarget)) setOpen(false); });
        drawer.addEventListener('keydown', e => {
          if (e.key === 'Escape') { e.stopPropagation(); toggle.focus(); setOpen(false); }
        });
        drawer.append(toggle, offer);
        (body.querySelector('.shop-tabs') ?? body).append(drawer);
      }
      if (AG.alienTokenActive(game.now()) && profile.alienTokenUntil > game.now()) {
        const tokenStatus = element('p', '', 'panel-note');
        const resetAt = AG.nextDailyReset(game.now());
        function updateTokenStatus() {
          const now = game.now();
          tokenStatus.textContent = 'Alien Token expires in ' + AG.timeRemaining(profile.alienTokenUntil - now) +
            ' · Free options reset in ' + AG.timeRemaining(resetAt - now) + '.';
        }
        updateTokenStatus();
        body.append(tokenStatus);
        const timer = setInterval(() => {
          if (!tokenStatus.isConnected) clearInterval(timer);
          else if (game.now() >= Math.min(resetAt, profile.alienTokenUntil)) { clearInterval(timer); refresh(); }
          else updateTokenStatus();
        }, 1000);
      }
      body.append(renderCrateShop(game, state, element, button, refresh));
      if (AG.SUPERNOVA_SHOP_LISTED) {
        const shipGroup = element('section', '', 'supernova-shop');
        const ship = SHIPS.supernova;
        const ability = ship.ability;
        const featured = element('article', '', qol ? 'flagship shop-lift' : 'flagship');
        const visual = element('div', '', 'flagship-visual');
        visual.append(graphic('supernova'));
        const details = element('div', '', 'flagship-details');
        const stats = element('dl', '', 'flagship-stats');
        for (const [label, value] of [['Hull', ship.hull], ['Speed', ship.speed], ['Shot damage', ship.damage],
          ['Fire rate', AG.formatFireRate(ship.delay)], ['Shot interval', ship.delay + 's'], ['Engine mounts', ship.engines]]) {
          const stat = element('div');
          stat.append(element('dt', label), element('dd', String(value)));
          stats.append(stat);
        }
        let price = game.flagshipPrice('supernova');
        const savings = element('progress');
        savings.max = Number.isSafeInteger(price) && price > 0 ? price : 100;
        savings.hidden = price === 0;
        savings.value = Math.min(profile.gems, savings.max);
        savings.setAttribute('aria-label', 'Star Gems saved toward next Supernova');
        const buy = button((Number.isSafeInteger(price) ? gemLabel(price) : 'Maximum price'), async () => {
          const quotedPrice = price;
          if (!await confirmPremiumPurchase(ship.name, quotedPrice)) return;
          if (game.unlockFlagship('supernova', quotedPrice)) state.result = AG.testGame ? 'Supernova acquired. Equip it in Inventory.' : 'Supernova purchased. Equip it in Inventory.';
          refresh();
        }, { primary: true, disabled: !game.canUnlockFlagship('supernova') });
        const wait = element('p');
        const status = () => {
          price = game.flagshipPrice('supernova');
          const seconds = Math.ceil(game.flagshipWait() / 1000);
          wait.textContent = seconds ? 'Next purchase in ' + premiumTime(seconds * 1000) : 'Available to purchase';
          buy.disabled = !game.canUnlockFlagship('supernova');
          buy.textContent = seconds ? 'Out of stock' : (Number.isSafeInteger(game.flagshipPrice('supernova')) ? gemLabel(game.flagshipPrice('supernova')) : 'Maximum price');
          return seconds;
        };
        if (status()) {
          const timer = setInterval(() => {
            if (!wait.isConnected || !status()) clearInterval(timer);
          }, 1000);
        }
        details.append(element('span', 'Godly', 'flagship-rarity'), element('h3', ship.name), stats,
          element('h4', ability.name), element('p', 'Absorbs up to ' + AG.aegisCapacity(ship) + ' damage. Recharges ' + ability.interval + ' seconds after the shield breaks. Requires an empty Ultimate slot.'),
          element('p', 'Owned ×' + game.shipCount('supernova') + ' · ' + AG.formatCurrency(profile.gems) + ' Star Gems saved'),
          savings, wait, buy);
        featured.append(visual, details);
        shipGroup.append(featured);
        body.append(shipGroup);
      }
      if (AG.contentActive()) {
        const id = 'boostOverdrive';
        const item = UPGRADES[id];
        const feature = element('article', '', 'overdrive-feature');
        const art = element('div', '', 'overdrive-art');
        art.append(graphic(id));
        const info = element('div', '', 'overdrive-info');
        const benefits = element('ul', '', 'overdrive-benefits');
        const { types, capacity } = item.boostRelay;
        for (const benefit of [
          'Loads up to ' + types + ' different boost types',
          'Stores up to ' + capacity + ' boosts of each type',
          'Activates eligible boosts with no delay'
        ]) benefits.append(element('li', benefit));
        const rarity = element('span', 'Mythical · Ability upgrade', 'overdrive-rarity');
        const wait = element('p', '', 'panel-note');
        let price = game.premiumUpgradePrice(id);
        const buy = button(gemLabel(price), async () => {
          const quotedPrice = price;
          if (!await confirmPremiumPurchase(item.name, quotedPrice)) return;
          if (game.buyPremiumUpgrade(id, quotedPrice)) state.result = item.name + ' purchased.';
          refresh();
        }, { primary: true, disabled: !game.canBuyPremiumUpgrade(id) });
        function refreshCooldown() {
          price = game.premiumUpgradePrice(id);
          const seconds = Math.ceil(game.premiumUpgradeWait() / 1000);
          wait.textContent = seconds ? 'Next purchase in ' + premiumTime(seconds * 1000) : 'Available to purchase';
          buy.disabled = !game.canBuyPremiumUpgrade(id);
          buy.textContent = seconds ? 'Out of stock' : gemLabel(price);
          return seconds;
        }
        if (refreshCooldown()) {
          const timer = setInterval(() => {
            if (!wait.isConnected || !refreshCooldown()) clearInterval(timer);
          }, 1000);
        }
        info.append(rarity, element('h3', item.name), benefits, wait, buy);
        feature.append(art, info);
        body.append(feature);
      }
      if (AG.trailsActive(game.now())) {
        const trailShop = element('section', '', 'premium-trails');
        const trailTitle = element('h3', 'Cosmetic Trails');
        trailTitle.id = 'premium-trails-title';
        trailShop.setAttribute('aria-labelledby', trailTitle.id);
        for (const id of ['bubbleTrail', 'rainbowTrail']) {
          card(id, AG.TRAILS[id].description, trailPurchase(id, () => game.premiumTrailPrice(id),
            () => game.canBuyPremiumTrail(id), async price => await confirmPremiumPurchase(AG.itemName(id), price) && game.buyPremiumTrail(id, price), gemLabel), game.itemCount(id));
        }
        trailShop.append(trailTitle, cards);
        body.append(trailShop);
      }
      if (AG.contentActive(game.now())) body.append(renderUpdateGifts(game, state, element, button, refresh));
      footer();
    } else if (kind === 'hangar') {
        const prices = Object.keys(AG.BASE_SHIPS).map(id => [id, AG.creditShipPrice(id)])
          .filter(([, price]) => Number.isFinite(price))
          .sort(([a, priceA], [b, priceB]) => rarityRank(a) - rarityRank(b) || priceA - priceB);
        for (const [id, price] of prices) {
          const ship = SHIPS[id];
          const owned = profile.unlocked.includes(id);
          const equipped = profile.ship === id;
          const action = owned ? button(equipped ? 'Equipped' : 'Equip', () => {
            if (game.equip(id, 1)) game.notify('ship-equipped', id);
            refresh();
          }, { disabled: equipped || !base }) :
            button(price ? AG.formatCurrency(price) + ' Credits' : 'Reclaim Scout', () => {
              game.unlockShip(id);
              refresh();
            }, { disabled: !game.canUnlockShip(id) });
          card(id, ship.description, action);
        }
        body.append(cards);
        footer();
    } else if (kind === 'inventory') {
      const tab = alienInventory ? 'items' : state.inventoryTab;
      if (!alienInventory) {
        const tabs = element('div', '', 'inventory-tabs inventory-category-tabs');
        for (const [id, label] of [['ships', 'Spaceships'], ['upgrades', 'Upgrades'], ['boosts', 'Boosts'], ['items', 'Items'], ['crates', 'Crates'], ...(AG.trailsActive(game.now()) ? [['trails', AG.cosmeticsLive(game.now()) ? 'Cosmetics' : 'Trails']] : [])]) {
          const control = menuIcon(button(label, () => { state.inventoryTab = id; state.selectedItem = ''; refresh(); }), id);
          control.setAttribute('aria-pressed', String(tab === id));
          tabs.append(control);
        }
        body.append(tabs);
      }
      if (tab === 'ships') {
        const models = [...profile.unlocked].sort((a, b) => rarityRank(b) - rarityRank(a) || shipRank(a) - shipRank(b));
        function renderShipCopy(id, copy, count = 1) {
          const equipped = profile.ship === id && (!copy || profile.shipCopy === copy);
          const ship = SHIPS[id];
          const info = tooltipText(id) + (ship.ability ? ' · ' + ship.ability.name : '');
          const controls = element('div', '', 'home-actions');
          function equip() {
            if (!game.equip(id, copy ?? 1)) return;
            game.notify('ship-equipped', id);
            refresh();
          }
          controls.append(button(equipped ? 'Equipped' : 'Equip', equip, { disabled: equipped || !base }),
            button(count > 1 ? 'Configure one' : 'Configure', () => open('outfit', { ship: id, copy: copy ?? 1 }), { disabled: !base }));
          const onDoubleClick = () => { if (!equipped) equip(); };
          if (copy) tileCard(id, controls, count, onDoubleClick, copy);
          else card(id, info, controls, game.shipCount(id), onDoubleClick);
        }
        if (AG.hangarLive(game.now())) {
          const favorites = new Set(profile.favoriteShipCopies);
          const groups = AG.siegeLive(game.now()) ? new Map(models.map(id => [id, game.shipInventoryGroups(id)])) : null;
          const total = models.reduce((sum, id) => Math.min(Number.MAX_SAFE_INTEGER, sum + (groups?.get(id).length ?? game.shipCount(id))), 0);
          const pageSize = 60;
          const lastPage = Math.max(0, Math.ceil(total / pageSize) - 1);
          const page = Math.min(lastPage, state.shipPage ?? 0);
          const first = page * pageSize;
          for (const key of favorites) {
            const [id, raw] = key.split(':');
            const copy = Number(raw);
            const group = groups?.get(id)?.find(entry => entry.copy === copy);
            if (group || (!groups && models.includes(id) && copy <= game.shipCount(id))) renderShipCopy(id, copy, group?.count);
          }
          let offset = 0;
          for (const id of models) {
            const modelGroups = groups?.get(id);
            const count = modelGroups?.length ?? game.shipCount(id);
            const start = Math.max(1, first - offset + 1);
            const end = Math.min(count, first - offset + pageSize);
            for (let ordinal = start; ordinal <= end; ordinal++) {
              const copy = modelGroups?.[ordinal - 1]?.copy ?? ordinal;
              if (!favorites.has(id + ':' + copy)) renderShipCopy(id, copy, modelGroups?.[ordinal - 1]?.count);
            }
            offset += count;
            if (offset >= first + pageSize) break;
          }
          if (lastPage) {
            const pages = element('div', '', 'home-actions ship-inventory-pages');
            function go(next) {
              state.shipPage = next;
              if (state.inventoryScroll) state.inventoryScroll.ships = 0;
              refresh();
            }
            pages.append(button('Previous', () => go(page - 1), { disabled: page === 0 }),
              element('span', 'Page ' + (page + 1).toLocaleString() + ' / ' + (lastPage + 1).toLocaleString()),
              button('Next', () => go(page + 1), { disabled: page === lastPage }));
            body.append(pages);
          }
        } else for (const id of models) renderShipCopy(id);
      } else if (tab === 'upgrades') {
        for (const id of sortItems(UPGRADES, part => (part.damage ?? part.speed ?? 0))) {
          if (!profile.upgrades[id]) continue;
          const outfit = button('Use', () => {
            state.selectedUpgrade = id;
            open('shipPicker', { part: id });
          });
          outfit.classList.add('context-upgrade-use');
          if (state.selectedUpgrade === id) outfit.setAttribute('aria-pressed', 'true');
          card(id, UPGRADES[id].description, outfit, profile.upgrades[id]);
        }
      } else if (tab === 'trails') {
        if (AG.cosmeticsLive(game.now())) {
          const categories = element('div', '', 'inventory-tabs');
          for (const label of ['Trails', 'Hats']) {
            const control = button(label, () => { state.cosmeticCategory = label; refresh(); });
            control.setAttribute('aria-pressed', String((state.cosmeticCategory ?? 'Trails') === label));
            categories.append(control);
          }
          body.insertBefore(categories, tiles.parentNode === body ? tiles : null);
        }
        if (AG.cosmeticsLive(game.now()) && state.cosmeticCategory === 'Hats') {
          for (const [id, hat] of Object.entries(AG.HATS)) {
            const count = game.itemCount(id);
            const equipped = profile.hat === id;
            const action = count ? button(equipped ? 'Unequip hat' : 'Equip hat', () => {
              if (game.selectHat(equipped ? '' : id)) refresh();
            }, { disabled: !base }) : button('Locked', () => {}, { disabled: true });
            card(id, hat.description, action, count);
          }
        } else
        for (const id of sortItems(AG.TRAILS, () => 0)) {
          if (!profile.trails[id]) continue;
          card(id, ITEMS[id].description, button(profile.trail === id ? 'Unequip trail' : 'Equip trail', () => {
            game.selectTrail(profile.trail === id ? '' : id);
            refresh();
          }, { disabled: !base }), profile.trails[id], () => {
            if (game.selectTrail(id)) { game.notify('upgrade', AG.itemName(id) + ' equipped'); refresh(); }
          });
        }
      } else if (tab === 'boosts' || tab === 'items') {
        const assigned = element('div', '', 'boost-assign');
        function assign(index, type) {
          if (!game.boostSlotOpen(index)) return;
          if (type && (!AG.isFlightItem(type) || !game.itemCount(type))) {
            state.result = 'Item can’t be put in a slot.';
            refresh();
            return;
          }
          profile.boostSlots[index] = type;
          game.save();
          refresh();
        }
        function placement(type) {
          const actions = element('div', '', 'inventory-slot-actions');
          profile.boostSlots.forEach((current, index) => {
            if (!game.boostSlotOpen(index)) return;
            const label = (current && current !== type ? 'Replace slot ' : 'Place in slot ') + (index + 1);
            const control = button(label, () => assign(index, type), { disabled: current === type });
            if (current) control.title = AG.itemName(current);
            actions.append(control);
          });
          return actions;
        }
        profile.boostSlots.forEach((id, i) => {
          const slot = button('', () => { if (state.selectedItem) assign(i, state.selectedItem); });
          slot.setAttribute('aria-label', 'Flight item slot ' + (i + 1));
          const unlocked = game.boostSlotOpen(i);
          slot.disabled = !unlocked;
          if (!unlocked) {
            const lock = element('img', '', 'boost-lock');
            lock.src = AG.BOOST_LOCK;
            lock.alt = 'Locked';
            slot.append(lock);
          } else if (id) slot.append(graphic(id));
          slot.append(element('small', 'Level ' + [1, 5, 10][i]));
          slot.addEventListener('contextmenu', event => { event.preventDefault(); assign(i, ''); });
          slot.addEventListener('dragover', event => event.preventDefault());
          slot.addEventListener('drop', event => {
            event.preventDefault();
            const type = event.dataTransfer.getData('text/plain');
            if (type) assign(i, type);
          });
          assigned.append(slot);
        });
        body.append(assigned);
        if (AG.showHints(profile)) body.append(element('p', 'Drag, select, or right-click a boost or item to place it in a slot. Right-click a slot to clear it.', 'panel-note'));
        if (tab === 'boosts') for (const id of sortItems(BOOSTS, boost => boost.repair ?? boost.duration)) {
          if (!profile.boosts[id]) continue;
          card(id, BOOSTS[id].description, placement(id), profile.boosts[id]);
        }
        if (tab === 'items') for (const id of sortItems(AG.MATERIALS, () => 0)) {
          if (!AG.itemAvailable(id, game.now()) || !profile.materials[id] || (alienInventory && !id.startsWith('alien'))) continue;
          let action = null;
          if (id === 'alienToken') action = button('Use Alien Token', () => {
            const dialog = element('dialog', '', 'crate-reveal bundle-reveal');
            dialog.setAttribute('aria-label', 'Use Alien Token');
            const controls = element('div', '', 'home-actions');
            controls.append(button('Yes, use token', () => {
              if (game.useAlienToken()) state.result = 'Alien Token access is active. Three days added.';
              dialog.close();
              refresh();
            }, { primary: true }), button('Cancel', () => dialog.close()));
            dialog.append(element('h2', 'Use Alien Token?'), element('p', ITEMS[id].description), controls);
            document.body.append(dialog);
            dialog.addEventListener('close', () => dialog.remove(), { once: true });
            dialog.showModal();
          }, { disabled: !base });
          if (id === 'vipPassVoucher') {
            const access = AG.SHOP_ACCESS[game.vipVoucherAccess()];
            action = button(access ? 'Redeem for ' + access.name : 'Both accesses unlocked', () => {
              const key = game.useVipVoucher();
              if (!key) return;
              state.result = AG.SHOP_ACCESS[key].name + ' unlocked.';
              refresh();
            }, { disabled: !base || !access });
          }
          if (id === 'alienPermit') action = button(profile.alienPermitUsed ? 'Already used' : 'Use', () => {
            if (!game.useAlienCrafter()) return;
            state.result = 'Alien Recipes unlocked.';
            refresh();
          }, { disabled: !base || profile.alienPermitUsed });
          if (!action && AG.isFlightItem(id)) action = placement(id);
          card(id, ITEMS[id].description, action, profile.materials[id]);
          if (id.startsWith('alien')) eventTiles.append(tileChoices.get(id).tile);
        }
      } else {
        for (const id of sortItems(CRATES, crate => crate.price ?? 0)) {
          if (!AG.itemAvailable(id, game.now()) || !profile.crates[id]) continue;
          const count = profile.crates[id];
          const isBundle = Boolean(CRATES[id].bundle || CRATES[id].gift || CRATES[id].stocking || CRATES[id].egg || CRATES[id].sealedChest);
          const limit = Math.min(count, game.crateBatchLimit());
          function openBatch(quantity) {
            if (isBundle) {
              const rewards = game.openBundle(id, quantity);
              state.result = rewards ? Object.entries(rewards).map(([reward, amount]) => reward === 'pilotXp'
                ? '+' + amount.toLocaleString() + ' Pilot XP' : AG.itemName(reward) + ' ×' + amount.toLocaleString()).join(' · ') :
                CRATES[id].name + ' could not be opened.';
              refresh();
              if (rewards && (quantity > 1 || CRATES[id].egg || CRATES[id].gift || CRATES[id].stocking || CRATES[id].sealedChest)) revealBundleRewards(id, rewards, element, button);
              if ((CRATES[id].sealedChest || CRATES[id].gift) && rewards?.alienToken) game.notify('token-reveal', rewards.alienToken);
              return;
            }
            const batch = game.openCrates(id, quantity);
            if (!batch) {
              state.result = 'Enter a whole number from 1 to ' + limit.toLocaleString() + ' within your inventory limits.';
              refresh();
              return;
            }
            state.result = '';
            refresh();
            revealCrate(id, batch, element, button, game);
          }

          const controls = element('div', '', 'crate-batch-controls');
          controls.append(button('Open 1', () => openBatch(1)),
            button('Open 4', () => openBatch(4), { disabled: limit < 4 }),
            button('Open 10', () => openBatch(10), { disabled: limit < 10 }));
          if (game.testing || game.adminUnlocked) {
            const quantity = element('input');
            quantity.type = 'number';
            quantity.min = '1';
            quantity.max = String(limit);
            quantity.step = '1';
            quantity.value = '1';
            quantity.setAttribute('aria-label', CRATES[id].name + ' quantity');
            controls.append(quantity, button('Open', () => openBatch(quantity.valueAsNumber), { primary: true }),
              button('Open all', () => openBatch(limit)));
          }
          card(id, '', controls, count, () => openBatch(1));
        }
      }
      {
        const shell = element('div', '', 'inventory-shell');
        const scroll = element('div', '', 'inventory-scroll');
        scroll.setAttribute('aria-label', 'Collected ' + tab);
        if (tileChoices.size) {
          if (starredTiles.children.length) {
            const starred = element('section', '', 'starred-ships');
            starred.setAttribute('aria-label', 'Favourites');
            const heading = element('h3', 'Favourites', 'inventory-subsection');
            if (AG.testGame) {
              const icon = element('img');
              icon.src = 'icons/game-icons/vector-icons/ui/gold-star.png';
              icon.alt = '';
              heading.classList.add('test-favourites-heading');
              heading.prepend(icon);
            }
            starred.append(heading, starredTiles);
            scroll.append(starred);
            if (AG.testGame && tab === 'ships' && tiles.children.length) {
              scroll.append(element('hr', '', 'test-ship-favorites-divider'));
            }
          }
          if (tiles.children.length) scroll.append(tiles);
          if (eventTiles.children.length) scroll.append(element('h3', 'Event', 'inventory-subsection'), eventTiles);
          shell.append(scroll);
          body.append(shell);
          const positions = state.inventoryScroll ??= {};
          scroll.scrollTop = positions[tab] ?? 0;
          scroll.addEventListener('scroll', () => { positions[tab] = scroll.scrollTop; });
        } else {
          shell.append(element('p', 'No ' + tab + ' collected yet.', 'panel-note'));
          body.append(shell);
        }
      }
      
      footer();
    } else if (kind === 'craft') {
      const bookIcon = state.alienEventView && AG.alienRevampActive(game.now()) ? 'alienRecipes' : 'recipes';
      const book = menuIcon(button('Recipe Book', () => open('recipes')), bookIcon);
      book.classList.add('open-recipe-book');
      body.append(book);
      renderCraft({ game, state, element, button, body, refresh });
      footer();
    } else if (kind === 'recipes') {
      renderRecipes(body, element, button, game, state, refresh);
      footer();
    } else {
      const ship = base ? (profile.unlocked.includes(state.ship) ? state.ship : profile.ship) : game.run.shipId;
      if (game.isShipLocked(ship)) {
        body.append(element('p', 'Locked · Owner only', 'panel-note'));
        footer();
        return;
      }
      const copy = base ? state.copy ?? (profile.ship === ship ? profile.shipCopy : 1) : undefined;
      const crafts = base ? game.shipLoadout(ship, copy) : game.run.loadout;
      const layout = element('div', '', 'outfit-layout');
      const diagram = element('div', '', 'ship-diagram');
      const art = graphic(ship, true, 'flight');
      art.classList.add('diagram-art');
      diagram.append(art);
      const parts = element('div', '', 'outfit-parts');
      function place(slot, id) {
        if (!id) return;
        const ok = game.mountUpgrade(ship, slot, id, copy);
        state.result = ok ? AG.itemName(id) + ' fitted.' : 'Choose a matching mount and an available copy.';
        if (ok) state.part = '';
        refresh();
      }
      const spec = SHIPS[ship];
      const preview = element('p', '', 'outfit-summary');
      preview.setAttribute('aria-live', 'polite');
      const current = game.upgradeEffects(ship, crafts);
      const describe = effects => {
        const speed = Math.round(spec.speed * effects.speed);
        const vertical = Math.round(spec.speed * effects.speed * (1 + (effects.vectors - 1) * .2));
        return speed + ' speed · ' + (effects.vertical ? vertical + ' vertical speed' : 'Horizontal steering') +
          ' · ' + Number((spec.damage + effects.damage).toFixed(3)) + ' damage' +
          ' · ' + AG.formatFireRate(spec.delay * (AG.balanceActive(game.now()) ? effects.barrelDelay : 1),
            effects.barrels > 1 ? 'volleys/s' : 'shots/s') +
          (effects.barrels > 1 ? ' · ' + effects.barrels + ' projectiles per volley' : '') +
          (effects.missile ? ' · ' + (effects.missile === 'homing' ? 'Heat-Seeking Missile' : 'Blast Missile') : '') +
          (effects.slimeMounts.length ? ' · Slime Cannon' + (effects.slimeMounts.length > 1 ? ' ×' + effects.slimeMounts.length : '') : '') +
          (effects.smoke ? ' · ' + (effects.radioactive ? 'Radioactive Smoke' : 'Smoke') + (effects.smoke > 1 ? ' ×' + effects.smoke : '') : '') +
          (effects.laser ? ' · Lightning Beacon' : '') +
          (effects.lootPull ? ' · Loot pull ' + effects.lootPull.range + '× hitbox width' : '') +
          (effects.boostRelay ? ' · ' + AG.itemName(effects.boostRelay) : '');
      };
      preview.textContent = describe(current);
      const indicators = [];
      for (const [slot, [type, name]] of Object.entries(SLOTS)) {
        const mounted = crafts[slot];
        const locked = !AG.slotAvailable(spec, slot);
        const mount = button(name, () => {
          if (state.part) place(slot, state.part);
          else if (mounted) {
            game.mountUpgrade(ship, slot, null, copy);
            state.result = AG.itemName(mounted) + ' removed.';
            refresh();
          }
        }, { disabled: locked });
        mount.className = 'mount mount-' + slot;
        function compatible() {
          const otherCopies = Object.entries(crafts).filter(([key, id]) => key !== slot && id === state.part).length;
          return !locked && UPGRADES[state.part]?.slot === type && otherCopies < (profile.upgrades[state.part] ?? 0);
        }
        function predict() {
          if (compatible()) preview.textContent = name + ' · ' + describe(current) + ' → ' +
            describe(game.upgradeEffects(ship, { ...crafts, [slot]: state.part }));
        }
        const highlight = () => mount.classList.toggle('compatible', compatible());
        indicators.push(highlight);
        highlight();
        predict();
        mount.addEventListener('pointerenter', predict);
        mount.addEventListener('focus', predict);
        if (mounted) mount.append(graphic(mounted));
        if (UPGRADES[mounted]?.boostRelay) mount.addEventListener('contextmenu', event => {
          event.preventDefault(); open('autoBoost', { ship, relayItem: mounted });
        });
        mount.append(element('small', locked ? 'Unavailable' :
          mounted ? AG.itemName(mounted) : 'Empty'));
        if (!locked) {
          mount.addEventListener('dragover', event => { if (compatible()) { event.preventDefault(); predict(); } });
          mount.addEventListener('drop', event => { event.preventDefault(); place(slot, event.dataTransfer.getData('text/plain')); });
        }
        diagram.append(mount);
      }
      for (const id of sortItems(UPGRADES, item => item.speed ?? item.damage ?? 0)) {
        if (!profile.upgrades[id]) continue;
        const part = UPGRADES[id];
        const exhausted = Object.values(crafts).filter(mounted => mounted === id).length >= profile.upgrades[id];
        const choose = button('', () => {
          if (exhausted) return;
          state.part = state.part === id ? '' : id; state.selectedUpgrade = id; refresh();
        });
        choose.classList.toggle('spent-part', exhausted);
        if (exhausted) choose.setAttribute('aria-disabled', 'true');
        choose.append(graphic(id), element('span', AG.itemName(id)));
        choose.style.setProperty('--rarity', RARITIES[part.rarity]);
        itemHover(choose, id, false);
        choose.draggable = !exhausted;
        choose.setAttribute('aria-pressed', String(state.part === id));
        choose.addEventListener('dragstart', event => {
          state.part = id;
          indicators.forEach(highlight => highlight());
          event.dataTransfer.setData('text/plain', id);
          event.dataTransfer.effectAllowed = 'copy';
          hideTooltip();
          dragIcon(event, choose);
        });
        parts.append(choose);
      }
      if (!parts.children.length) parts.append(element('p', 'Collect upgrades in flight or open an Upgrade Crate.', 'panel-note'));
      body.append(element('h3', AG.itemName(ship)));
      const nativeUltimate = spec.ability ?? spec.barrage ?? spec.sleigh;
      if (nativeUltimate && !spec.alien) body.append(element('p', nativeUltimate.name +
        (game.nativeUltimateEnabled(spec, crafts) ? ' · Active' : ' · Disabled by fitted Ultimate'), 'panel-note'));
      for (const id of new Set(Object.values(crafts))) {
        if (UPGRADES[id]?.boostRelay) body.append(button('Configure ' + AG.itemName(id), () => open('autoBoost', { ship, relayItem: id })));
      }
      const presets = element('div', '', 'loadout-presets');
      for (let i = 0; i < profile.presets.length; i++) {
        const row = element('div');
        row.append(element('strong', 'Preset ' + (i + 1)), button('Save', () => {
          if (game.setPreset(i, ship, true, copy)) { state.result = 'Preset saved.'; refresh(); }
        }), button('Apply', () => {
          if (game.setPreset(i, ship, false, copy)) { state.result = 'Available parts fitted from preset.'; refresh(); }
        }, { disabled: !profile.presets[i] }));
        presets.append(row);
      }
      body.append(preview);
      if (AG.showHints(profile)) body.append(element('p', 'Drag a part onto a matching mount, or select it and tap a mount. Select a fitted mount to remove the part.', 'panel-note'));
      layout.append(diagram, parts);
      body.append(layout);
      body.append(presets);
      const equipped = profile.ship === ship && (!AG.siegeLive(game.now()) || profile.shipCopy === copy);
      if (qol) footer(button(equipped ? 'Ship equipped' : 'Equip ship', () => {
        if (game.equip(ship, copy ?? 1)) {
          game.notify('ship-equipped', ship);
          refresh();
        }
      }, { primary: true, disabled: !base || equipped }));
      else footer();
    }
    if (state.result) {
      const feedback = element('p', state.result, 'admin-status');
      feedback.setAttribute('role', 'status');
      body.prepend(feedback);
    }
  }
  Object.assign(AG, { renderArmory, buildCrateReel, shopAccessCard, closeInventoryContext, itemGraphic: graphic, specialAbilityLabel, menuIcon, hideItemTooltip: hideTooltip, showItemTooltip });
})();
