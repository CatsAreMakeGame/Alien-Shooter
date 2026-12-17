(() => {
  'use strict';

  const AG = window.AG;
  const { WIDTH, HEIGHT, ENEMIES } = AG;

  function polygon(ctx, points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fill();
  }

  function disc(ctx, x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const fleetLaunch = Date.parse(document.getElementById('fleet-clock').dateTime);
  const fleetLive = () => AG.testGame || Date.now() >= fleetLaunch;
  const shipDirectory = 'icons/game-icons/spaceships/';
  const revamped = 'icons/revamp-20261215/';
  const artRevision = '?v=2026-12-13-test-full-fleet-1';
  function nozzles(points, width, sideLength, centreLength) {
    return points.map(([x, y]) =>
      ({ x, y, dx: 0, dy: 1, width, length: x === 256 ? centreLength : sideLength }));
  }
  const supernovaEngines = nozzles([[182, 406], [256, 426], [330, 406]], 36, 60, 66);
  const santaEngines = nozzles([[205, 433], [256, 443], [307, 433]], 28, 33, 43);
  const snowmanEngines = nozzles([[168, 435], [256, 435], [344, 435]], 28, 33, 43);
  function shipArt(name, emitters, flame, core) {
    return {
      get file() { return name !== 'Blinker' && AG.itemIconsActive && !name.startsWith('Alienated')
        ? revamped + 'spaceships/in-game/' + name + '.svg'
        : shipDirectory + 'in-game/' + name + '.svg' + artRevision; },
      viewBox: [0, 0, 512, 512], emitters, flame, core
    };
  }
  function pairedArt(id, name, points, flame, core) {
    const engines = nozzles(points, 32, 36, 45);
    return {
      [id]: shipArt(name, engines, flame, core),
      [id + 'Alien']: shipArt('Alienated' + name, engines, '#8ae86c', '#cef5c1')
    };
  }
  const blinkerArt = shipArt('Blinker', nozzles([[256, 418]], 30, 36, 48), '#ff7719', '#fff4a8');
  const exhaustProfiles = {
    enemyBlinker: blinkerArt,
    enemyBlinkerAlien: shipArt('AlienatedBlinker', blinkerArt.emitters, '#8ae86c', '#cef5c1'),
    ...pairedArt('scout', 'Scout', [[256, 444]], '#d5fa74', '#edfdc5'),
    ...pairedArt('falcon', 'Falcon', [[218, 404], [295, 404]], '#7ed6fb', '#c9eefd'),
    ...pairedArt('bastion', 'Bastion', [[213, 406], [299, 406]], '#ffd080', '#ffebca'),
    ...pairedArt('wraith', 'Wraith', [[256, 417]], '#bb8cff', '#e2cfff'),
    ...pairedArt('tempest', 'Tempest', [[219, 402], [293, 402]], '#73f2b0', '#c4fade'),
    ...pairedArt('solaris', 'Solaris', [[176, 414], [256, 421], [336, 414]], '#ff9474', '#ffd2c5'),
    ...pairedArt('comet', 'Comet', [[220, 403], [292, 403]], '#6edaff', '#c2efff'),
    ...pairedArt('eclipse', 'Eclipse', [[218, 393], [294, 393]], '#e0a1ff', '#f2d8ff'),
    ...pairedArt('enemyGrunt', 'Grunt', [[256, 415]], '#a4e991', '#d9f6d1'),
    ...pairedArt('enemyShooter', 'Shooter', [[214, 420], [298, 420]], '#c99dff', '#e8d6ff'),
    ...pairedArt('enemyDiver', 'Diver', [[217, 397], [295, 397]], '#ff927c', '#ffd1c8'),
    ...pairedArt('enemyTank', 'Tank', [[177, 417], [256, 417], [335, 417]], '#fbd575', '#fdedc5'),
    ufo: shipArt('UFO', []),
    ufoAlien: shipArt('AlienatedUFO', []),
    ...pairedArt('singularity', 'Singularity', [[186, 388], [256, 384], [326, 388]], '#ff81bf', '#ffcae4'),
    ...pairedArt('aurora', 'Aurora', [[186, 401], [256, 384], [326, 401]], '#83fff3', '#cbfffa'),
    ...pairedArt('zenith', 'Zenith', [[186, 384], [256, 409], [326, 384]], '#f9c383', '#fce6cb'),
    ...pairedArt('enemySmokeNinja', 'SmokeNinja', [[186, 387], [256, 406], [326, 387]], '#cbb4e5', '#e9e0f4'),
    ...pairedArt('leviathan', 'Leviathan', [[186, 391], [256, 391], [326, 391]], '#ffbe68', '#ffe4c0'),
    supernova: shipArt('Supernova', supernovaEngines, '#B9ADF9', '#EEE9FF'),
    supernovaAlien: shipArt('AlienatedSupernova', supernovaEngines, '#8AE86C', '#BBFF94'),
    supernovaAlienV1: shipArt('AlienatedSupernova-v1', supernovaEngines, '#78CD64', '#D1F8A4'),
    santa: shipArt('Santa', santaEngines, '#FFD990', '#FFF2CF'),
    santaAlien: shipArt('AlienatedSanta', santaEngines, '#FFCF69', '#FFF3CE'),
    snowman: shipArt('Snowman', snowmanEngines, '#88DFFF', '#E7FCFF'),
    snowmanAlien: shipArt('AlienatedSnowman', snowmanEngines, '#8AE86C', '#BBFF94')
  };
  const alternateAlienArt = AG.testGame && new URLSearchParams(location.search).get('alienSupernova') === '1';
  const shipByFrame = Object.fromEntries(Object.entries(AG.BASE_SHIPS).map(([id, ship]) => [ship.frame, id]));
  const spriteCache = new Map();
  const assetName = id => id.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase());

  const enemyRevampArt = {
    "grunt": "Grunt",
    "shooter": "Shooter",
    "diver": "Diver",
    "tank": "Tank",
    "blinker": "Blinker",
    "smokeNinja": "SmokeNinja",
    "boss": "Mothership",
    "prism": "PrismCarrier",
    "dread": "IronDreadnought",
    "phantom": "PhantomArk",
    "nexus": "NexusOverlord",
    "alienKing": "AlienKing",
    "krampus": "Krampus"
  };
  const enemyRevampPath = name => name === 'Blinker' ? blinkerArt.file : AG.itemIconsActive && ['Grunt', 'Shooter', 'Diver', 'Tank', 'SmokeNinja'].includes(name)
    ? revamped + 'enemies/' + name + '.svg' : shipDirectory + 'enemies/revamp/' + name + '.svg';
  const enemyPath = type => type === 'blinker' ? blinkerArt.file : shipDirectory + 'enemies/' + assetName(type) + '.svg';
  function shipPath(id, ship = AG.SHIPS[id]) {
    if (ship.frame === 'enemyBlinker') return exhaustProfiles[ship.alien ? 'enemyBlinkerAlien' : 'enemyBlinker'].file;
    if (ship.enemyFrame && !ship.alien) return enemyPath(ship.frame[5].toLowerCase() + ship.frame.slice(6));
    const base = ship.alien ? shipByFrame[ship.frame] : id;
    const original = AG.BASE_SHIPS[base];
    const category = ['computer', 'quantum', 'supercomputer'].includes(base) ? 'unreleased' :
      ['ufo', 'santa', 'snowman'].includes(base) ? 'event' : base === 'supernova' ? 'premium-shop' :
      Number.isFinite(original?.price) ? 'credit' : 'crate';
    const folder = ship.alien ? 'alienated/' : 'normal/' + category + '/';
    return shipDirectory + folder + assetName(base) + (ship.alien ? '-alien' : '') + '.svg';
  }

  function loadSprite(path) {
    if (!spriteCache.has(path)) {
      const image = new Image();
      image.src = path;
      spriteCache.set(path, image);
    }
    return spriteCache.get(path);
  }

  function exhaustProfile(id, ship) {
    if (!ship.alien) return exhaustProfiles[id];
    if (ship.frame === 'supernova' && alternateAlienArt) return exhaustProfiles.supernovaAlienV1;
    return exhaustProfiles[shipByFrame[ship.frame] + 'Alien'];
  }

  function shipGraphic(id, ship = AG.SHIPS[id]) {
    const image = document.createElement('img');
    image.className = 'ship-graphic';
    image.setAttribute('aria-hidden', 'true');
    image.alt = '';
    image.draggable = false;
    const profile = exhaustProfile(id, ship);
    if (profile && !fleetLive()) {
      image.dataset.fleetSprite = profile.file;
      image.src = shipPath(id, ship);
      return image;
    }
    image.src = profile ? profile.file : shipPath(id, ship);
    return image;
  }

  class FlightView {
    constructor(canvas) {
      this.ctx = canvas.getContext('2d');
      this.effects = [];
      this.trailParticles = [];
      this.exhaustParticles = [];
      this.exhaustRun = null;
      this.exhaustTimer = 0;
      this.exhaustThrust = 1;
      this.trailTimer = 0;
      this.damageNumbers = [];
      this.damageOffset = 0;
      this.time = 0;
      this.images = {};
      this.stars = Array.from({ length: 125 }, (_, index) => ({
        x: (index * 149.713) % WIDTH,
        y: (index * 227.63) % HEIGHT,
        depth: index % 3 + 1
      }));
      for (const id of Object.keys(AG.BASE_SHIPS)) loadSprite(shipPath(id));
      for (const profile of Object.values(exhaustProfiles)) loadSprite(profile.file);
      for (const name of Object.values(enemyRevampArt)) loadSprite(enemyRevampPath(name));
      for (const type of Object.keys(ENEMIES)) {
        if (type === 'alienKing' || type === 'krampus') continue;
        this.images['enemies/' + type] = loadSprite(enemyPath(type));
      }
      for (const [id, item] of Object.entries(AG.ITEMS)) {
        if (item.icon || item.file && (id === 'credit' || id === 'gem')) {
          this.images[id] = loadSprite(item.icon ?? item.file);
        }
      }
      this.backdrop = this.createBackdrop();
    }

    createBackdrop() {
      const background = document.createElement('canvas');
      background.width = WIDTH;
      background.height = HEIGHT;
      const ctx = background.getContext('2d');
      const sky = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
      sky.addColorStop(0, '#08151b');
      sky.addColorStop(0.54, '#112e31');
      sky.addColorStop(1, '#050e17');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const glow = ctx.createRadialGradient(675, 375, 26, 675, 375, 365);
      glow.addColorStop(0, '#5e947350');
      glow.addColorStop(1, '#5e947300');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.strokeStyle = '#56827b35';
      for (let ring = 0; ring < 4; ring++) {
        ctx.beginPath();
        ctx.ellipse(705, 354, 139 + ring * 45, 102 + ring * 19, -0.56, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(705, 354, 127, 0, Math.PI * 2);
      ctx.clip();
      const planet = ctx.createLinearGradient(590, 245, 760, 449);
      planet.addColorStop(0, '#8ca889');
      planet.addColorStop(0.28, '#426e61');
      planet.addColorStop(0.61, '#142e32');
      planet.addColorStop(1, '#091c24');
      ctx.fillStyle = planet;
      ctx.fillRect(578, 227, 254, 254);
      ctx.strokeStyle = '#96c0a325';
      for (let line = 0; line < 16; line++) {
        ctx.beginPath();
        ctx.ellipse(706, 254 + line * 15, 136, 50, -0.4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#8ab99c75';
      ctx.beginPath();
      ctx.arc(705, 354, 127, 3.18, 5.65);
      ctx.stroke();
      return background;
    }

    drawSprite(image, size) {
      if (!image?.complete || !image.naturalWidth) return false;
      const scale = size * 2 / Math.max(image.naturalWidth, image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      this.ctx.drawImage(image, -width / 2, -height / 2, width, height);
      return true;
    }

    sprite(key, size) {
      const path = AG.ITEMS[key]?.icon;
      const image = path ? loadSprite(path) : this.images[key];
      return this.drawSprite(image, size);
    }

    flightExhaust(id) {
      if (!fleetLive()) return null;
      const ship = AG.SHIPS[id];
      const profile = exhaustProfile(id, ship);
      if (!profile) return null;
      const image = loadSprite(profile.file);
      if (!image.complete || !image.naturalWidth) return null;
      const [minX, minY, width, height] = profile.viewBox;
      const imageScale = 76 / Math.max(image.naturalWidth, image.naturalHeight);
      const unit = Math.min(image.naturalWidth * imageScale / width, image.naturalHeight * imageScale / height);
      return { profile, image, unit, left: -width * unit / 2 - minX * unit, top: -height * unit / 2 - minY * unit };
    }

    drawExhaustTrail(run, art, scale, dt, boosted) {
      if (this.exhaustRun !== run) {
        this.exhaustRun = run;
        this.exhaustParticles.length = 0;
        this.exhaustTimer = 0;
        this.exhaustThrust = 1;
      }
      this.exhaustThrust += ((boosted ? 1.3 : 1) - this.exhaustThrust) * (1 - Math.exp(-10 * dt));
      const { player } = run;
      this.exhaustTimer += dt;
      if (art && player.hp > 0 && this.exhaustTimer >= .035) {
        this.exhaustTimer %= .035;
        for (const nozzle of art.profile.emitters) {
          this.exhaustParticles.push({
            x: player.x + (art.left + nozzle.x * art.unit) * scale,
            y: player.y + (art.top + nozzle.y * art.unit) * scale,
            vx: nozzle.dx * 48, vy: nozzle.dy * 48,
            radius: nozzle.width * art.unit * scale * .25,
            colour: art.profile.flame, life: .2
          });
        }
        if (this.exhaustParticles.length > 72) this.exhaustParticles.splice(0, this.exhaustParticles.length - 72);
      }
      const ctx = this.ctx;
      ctx.save();
      this.exhaustParticles = this.exhaustParticles.filter(particle => {
        particle.life -= dt;
        if (particle.life <= 0) return false;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        ctx.globalAlpha = particle.life / .2 * .38;
        disc(ctx, particle.x, particle.y, particle.radius, particle.colour);
        return true;
      });
      ctx.restore();
    }

    drawAttachedExhaust(art) {
      const ctx = this.ctx;
      const { profile, unit, left, top } = art;
      profile.emitters.forEach((nozzle, index) => {
        const width = nozzle.width * unit / 2;
        const length = nozzle.length * unit * this.exhaustThrust * (1 + .1 * Math.sin(this.time * 23 + index * 2));
        ctx.save();
        ctx.translate(left + nozzle.x * unit, top + nozzle.y * unit);
        ctx.rotate(Math.atan2(-nozzle.dx, nozzle.dy));
        for (const [spread, lift, colour] of [[1, 1, profile.flame], [.46, .72, profile.core]]) {
          const half = width * spread;
          const tip = length * lift;
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.moveTo(-half, -1);
          ctx.quadraticCurveTo(-half, tip * .43, 0, tip);
          ctx.quadraticCurveTo(half, tip * .43, half, -1);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      });
    }

    ship(x, y, color, scale, id, exhaust = null) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      const ship = AG.SHIPS[id];
      if (exhaust) this.drawAttachedExhaust(exhaust);
      else if (ship.frame !== 'ufo') {
        const flame = 29 + Math.sin(this.time * 23) * 4;
        for (let i = 0; i < ship.engines; i++) {
          const engineX = (i - (ship.engines - 1) / 2) * 11;
          polygon(ctx, [[engineX - 4, 12], [engineX, flame], [engineX + 4, 12]], ship.color);
        }
      }
      if (!this.drawSprite(exhaust?.image ?? loadSprite(shipPath(id)), 38)) disc(ctx, 0, 0, 10, ship.color);
      ctx.restore();
    }

    drawHat(id, x, y, size) {
      const icon = AG.HATS[id]?.icon;
      if (!icon) return;
      this.ctx.save();
      this.ctx.translate(x, y);
      this.drawSprite(loadSprite(icon), size);
      this.ctx.restore();
    }

    enemy(enemy, festive = false, hatsLive = false) {
      const ctx = this.ctx;
      const { type, size } = enemy;
      const color = enemy.allied ? '#9ff387' : enemy.flash > 0 ? '#fffaf3' : ENEMIES[type].color;
      ctx.save();
      if (enemy.ghostTime > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(.45, enemy.ghostTime);
        disc(ctx, enemy.ghostX, enemy.y, size, '#a8ffe6');
        ctx.restore();
      }
      ctx.translate(enemy.x, enemy.y);
      if (!enemy.allied && enemy.slimeItemVisualTime > 0) {
        disc(ctx, 0, 0, size + 9, '#73fb3260');
        ctx.strokeStyle = '#a2ff51';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, size + 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (!enemy.allied && (enemy.slimeTime > 0 || enemy.hatSlimeTime > 0 || enemy.poisonTime > 0)) {
        disc(ctx, 0, 0, size + 6, enemy.poisonTime > 0 ? '#9aff514d' : '#5ddf4f4d');
      }
      if ((enemy.formation === 'pair' && !enemy.shieldBroken) || enemy.allied || enemy.coreTime > 0) {
        ctx.strokeStyle = enemy.allied ? '#9ff387' : enemy.coreTime > 0 ? '#ffe99c' : '#6dceff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, size + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (enemy.allied || (enemy.alienated && type !== 'alienKing')) ctx.filter = 'sepia(1) hue-rotate(44deg) saturate(2)';
      else if (enemy.flash > 0) ctx.filter = 'brightness(1.9) saturate(.35)';
      let drawn = false;
      if (AG.enemyRevampLive() && Object.hasOwn(enemyRevampArt, type)) {
        ctx.save();
        if (!AG.BOSSES[type] && !enemy.allied) ctx.rotate(Math.PI);
        drawn = this.drawSprite(loadSprite(enemyRevampPath(enemyRevampArt[type])), size * 1.25);
        ctx.restore();
      }
      if (!drawn && type === 'alienKing') {
        polygon(ctx, [[-55, -13], [-43, 24], [-20, 39], [0, 45], [20, 39], [43, 24], [55, -13], [27, -4], [0, -24], [-27, -4]], '#246a43');
        polygon(ctx, [[-43, 8], [-34, 26], [-13, 31], [0, 40], [13, 31], [34, 26], [43, 8], [22, 12], [0, -6], [-22, 12]], '#7de256');
        polygon(ctx, [[-28, -10], [-35, -42], [-15, -29], [0, -49], [15, -29], [35, -42], [28, -10]], '#e0ab4b');
        disc(ctx, 0, 9, 12, '#13252f');
        disc(ctx, 0, 9, 7, '#e6ff8a');
      } else if (!drawn && !this.sprite('enemies/' + type, size * 1.25)) disc(ctx, 0, 0, size * .65, color);
      if (festive && hatsLive) {
        ctx.filter = 'none';
        this.drawHat('santaHat', 0, -size * .87, size * .62);
      } else if (festive) {
        ctx.filter = 'none';
        const y = -size * .78, w = size * .44;
        polygon(ctx, [[-w, y], [-w * .75, y - w * .7], [w * .12, y - w * 1.25], [w * .65, y - w * .72], [w, y]], '#d82943');
        ctx.fillStyle = '#fff2ed';
        ctx.fillRect(-w, y - w * .12, w * 2, Math.max(2, w * .25));
        disc(ctx, w * .63, y - w * .75, Math.max(2, w * .24), '#fff9f0');
      }
      ctx.restore();
      if (AG.BOSSES[type] && enemy.y > 75) {
        ctx.fillStyle = '#131921';
        ctx.fillRect(enemy.x - 32, enemy.y + size + 4, 64, 4);
        ctx.fillStyle = ENEMIES[type].color;
        ctx.fillRect(enemy.x - 32, enemy.y + size + 4, 64 * enemy.hp / enemy.maxHp, 4);
        ctx.save();
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#10131e';
        ctx.fillStyle = '#fff4f4';
        const label = Number(enemy.hp.toFixed(2)) + '/' + enemy.maxHp + ' HP';
        ctx.strokeText(label, enemy.x, enemy.y + size + 10);
        ctx.fillText(label, enemy.x, enemy.y + size + 10);
        if (type === 'krampus' && enemy.stolen != null) {
          const rage = enemy.hp <= enemy.maxHp / 2;
          ctx.fillStyle = rage ? '#ff8574' : '#ffdb69';
          const info = enemy.stolen + ' Credits stolen' + (rage ? ' · 10x' : '');
          const x = Math.max(105, Math.min(WIDTH - 105, enemy.x));
          ctx.strokeText(info, x, enemy.y + size + 26);
          ctx.fillText(info, x, enemy.y + size + 26);
        }
        ctx.restore();
      }
    }

    addDamageNumber({ x, y, size, amount, source, red }) {
      const laser = source === 'laser' || source === 'trident';
      const offset = (this.damageOffset++ % 5 - 2) * 5;
      this.damageNumbers.push({
        x: x + offset, y: Math.max(103, y - size - 3),
        label: amount.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), size: laser ? 23 : 17,
        color: red || laser ? '#ff5267' : source === 'missile' ? '#ffc185' : '#fff0cf',
        life: laser ? .78 : .64, age: 0
      });
    }

    drawDamageNumbers(dt) {
      const ctx = this.ctx;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#111320';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      this.damageNumbers = this.damageNumbers.filter(number => {
        number.age += dt;
        if (number.age >= number.life) return false;
        ctx.font = 'bold ' + number.size + 'px ui-monospace, monospace';
        const margin = Math.min(64, ctx.measureText(number.label).width / 2) + 5;
        const x = AG.clamp(number.x, margin, WIDTH - margin);
        const y = number.y - 61 * number.age;
        ctx.globalAlpha = Math.min(1, (number.life - number.age) / .2);
        ctx.fillStyle = number.color;
        ctx.strokeText(number.label, x, y, 128);
        ctx.fillText(number.label, x, y, 128);
        return true;
      });
      ctx.restore();
    }

    burst(enemy) {
      const boss = AG.BOSSES[enemy.type];
      if (boss && AG.balanceActive()) {
        const pieces = boss.tier % 2 ? 2 : 3;
        for (let i = 0; i < pieces; i++) {
          const offset = i - (pieces - 1) / 2;
          this.effects.push({ x: enemy.x + offset * enemy.size * .48, y: enemy.y, vx: offset * 46,
            vy: 115 + i * 20, life: Infinity, debris: enemy.size * .46, spin: (i % 2 ? -1 : 1) * 1.6,
            angle: i * .9, color: boss.color });
        }
      }
      const count = boss ? 40 : 10;
      for (let index = 0; index < count; index++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 38 + Math.random() * 160;
        this.effects.push({ x: enemy.x, y: enemy.y, vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed, life: 0.25 + Math.random() * 0.45, color: ENEMIES[enemy.type].color });
      }
    }

    blast({ x, y, radius, color = '#ffb376' }) {
      for (let i = 0; i < 22; i++) {
        const angle = i * Math.PI * 2 / 22;
        const speed = radius * (1.2 + (i % 4) * .32);
        this.effects.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          life: .33 + (i % 3) * .12, color: i % 3 ? color : '#fff3cc' });
      }
    }

    missile(shot) {
      const ctx = this.ctx;
      const guided = shot.kind === 'homing';
      const color = guided ? '#72dcff' : '#ffc581';
      ctx.save();
      ctx.translate(shot.x, shot.y);
      ctx.rotate(shot.angle);
      const flicker = 17 + Math.sin(this.time * 52) * 4;
      polygon(ctx, [[-4,-4],[-flicker,0],[-4,4]], color);
      polygon(ctx, [[9,0],[2,-4],[-6,-3],[-6,3],[2,4]], '#f6fbff');
      ctx.restore();
    }

    beacon(game) {
      const ctx = this.ctx;
      const { x, y, ux, uy, reach } = game.laserRay();
      const length = Math.min(reach,
        ux > 0 ? (WIDTH + 24 - x) / ux : ux < 0 ? (-24 - x) / ux : Infinity,
        uy > 0 ? (HEIGHT + 24 - y) / uy : uy < 0 ? (-24 - y) / uy : Infinity);
      const t = this.time;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      function strand(color, width, amplitude, phase) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let distance = 16; distance < length; distance += 16) {
          const noise = Math.sin(distance * .19 + phase + t * 31) * .58 +
            Math.sin(distance * .065 - phase - t * 19) * .42;
          ctx.lineTo(distance, noise * amplitude);
        }
        ctx.lineTo(length, 0);
        ctx.stroke();
      }

      const pulse = (Math.sin(t * 22) + 1) / 2;
      strand('#4520bf24', 104 + pulse * 12, 8, 0);
      strand('#216aff55', 73, 6, 0);
      strand('#4594ff80', 43, 4, 0);
      strand('#77d8ffee', 25 + pulse * 3, 3, 0);
      strand('#f0fdff', 9, 1.5, 0);
      strand('#8177ff9c', 2.5, 32, 2);
      strand('#3b9affb8', 2.5, 23, 4);
      strand('#a8f6ffbd', 1.5, 17, 6);
      for (let i = 0; i < 34; i++) {
        const progress = (i * 37 + t * (130 + (i % 4) * 65)) % Math.max(1, length);
        const side = i % 2 ? -1 : 1;
        const width = side * (13 + (i * 3 % 24) + Math.sin(t * 15 + i) * 8);
        ctx.strokeStyle = i % 3 ? '#5eb8ffad' : '#e6faff';
        ctx.lineWidth = i % 3 ? 1 : 2;
        ctx.beginPath();
        ctx.moveTo(progress - 6, width * .68);
        ctx.lineTo(progress, width);
        ctx.lineTo(progress + 8, width * .87);
        ctx.stroke();
      }
      const flare = ctx.createRadialGradient(0, 0, 2, 0, 0, 38);
      flare.addColorStop(0, '#ffffff');
      flare.addColorStop(.35, '#86ddffbd');
      flare.addColorStop(1, '#318aff00');
      disc(ctx, 0, 0, 38, flare);
      disc(ctx, 0, 0, 14 + pulse * 3, '#8fdcff');
      disc(ctx, 0, 0, 5, '#effcff');
      ctx.restore();
    }

    drawSantaSleigh({ x, y, vx = 340, vy = 0, facing = 1 }) {
      const image = loadSprite('icons/game-icons/items/santa_sleigh.svg');
      if (!image.complete || !image.naturalWidth) return;
      const { ctx } = this;
      const tilt = AG.clamp(vy / Math.max(120, Math.hypot(vx, vy)) * .32, -.32, .32);
      ctx.save();
      ctx.translate(x, y);
      if (facing < 0) ctx.scale(-1, 1);
      ctx.rotate(tilt);
      ctx.shadowColor = '#ffd278';
      ctx.shadowBlur = 13;
      ctx.drawImage(image, -100, -34, 200, 68);
      ctx.restore();
    }

    drawTrail(run, id, dt) {
      if (this.trailRun !== run || this.trailId !== id) {
        this.trailRun = run;
        this.trailId = id;
        this.trailParticles = [];
        this.trailTimer = 0;
      }
      if (!id) return;
      const { player } = run;
      const { ctx } = this;
      this.trailTimer -= dt;
      if (dt > 0 && player.hp > 0 && this.trailTimer <= 0) {
        this.trailTimer = id === 'bubbleTrail' ? .065 : .024;
        this.trailParticles.push({ x: player.x, y: player.y + 13, age: 0, phase: this.time * 19 });
      }
      const lifetime = id === 'bubbleTrail' ? 1.1 : .95;
      this.trailParticles = this.trailParticles.filter(particle => (particle.age += dt) < lifetime);
      ctx.save();
      if (id === 'rocketTrail') this.drawRocketTrail();
      else if (id === 'rainbowTrail') this.drawRainbowTrail();
      else for (const { x, y, age, phase } of this.trailParticles) {
        const opacity = 1 - age / lifetime;
        const wave = Math.sin(phase);
        const px = x + wave * (7 + age * 23);
        const py = Math.min(HEIGHT - 5, y + age * 76);
        ctx.globalAlpha = opacity * .82;
        if (id === 'wispTrail') {
          ctx.strokeStyle = '#a9ffeb';
          ctx.shadowBlur = 9;
          ctx.shadowColor = '#7eefd9';
          ctx.lineWidth = 1.5 + opacity * 2.2;
          ctx.beginPath();
          ctx.ellipse(px, py, 8 + age * 12, 3 + age * 2, wave * .4, .08 * Math.PI, 1.2 * Math.PI);
          ctx.stroke();
        } else if (id === 'bubbleTrail') {
          const radius = 5 + (wave + 1) * 2.8 + age * 5;
          disc(ctx, px, py, radius, '#5ddded33');
          ctx.strokeStyle = '#a2f5ff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.stroke();
          disc(ctx, px - radius * .29, py - radius * .33, Math.max(2, radius * .22), '#f2ffff');
        } else if (id === 'christmasTrail') {
          const ornament = Math.floor(phase * 2) % 3;
          if (ornament === 2) {
            ctx.strokeStyle = '#e7ffff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let i = 0; i < 3; i++) {
              const angle = phase + i * Math.PI / 3;
              const dx = Math.cos(angle) * 6;
              const dy = Math.sin(angle) * 6;
              ctx.moveTo(px - dx, py - dy);
              ctx.lineTo(px + dx, py + dy);
            }
            ctx.stroke();
          } else {
            disc(ctx, px, py, 4.5 + age * 2, ornament ? '#62de88' : '#fb526d');
            disc(ctx, px - 1.5, py - 1.5, 1.8, '#fff2bc');
            ctx.fillStyle = '#ffe189';
            ctx.fillRect(px - 1.5, py - 7, 3, 3);
          }
        }
      }
      ctx.restore();
    }

    drawRocketTrail() {
      const { ctx } = this;
      for (const { x, y, age, phase } of this.trailParticles) {
        if (age < .18) continue;
        const smokeAge = age - .18;
        const radius = 8 + smokeAge * 21;
        const px = x + Math.sin(phase) * (3 + smokeAge * 24);
        const py = y + 28 + smokeAge * 59;
        const haze = ctx.createRadialGradient(px, py, 0, px, py, radius);
        haze.addColorStop(0, '#bec5d1');
        haze.addColorStop(.48, '#8c97a6ac');
        haze.addColorStop(1, '#65708200');
        ctx.globalAlpha = (1 - age / .95) * .55;
        disc(ctx, px, py, radius, haze);
      }
      for (const { x, y, age, phase } of this.trailParticles) {
        if (age >= .27) continue;
        const heat = 1 - age / .27;
        const px = x + Math.sin(phase) * (2 + age * 14);
        const py = y + age * 95;
        ctx.globalAlpha = heat * .94;
        ctx.fillStyle = heat > .68 ? '#ffed8a' : heat > .34 ? '#ff9d32' : '#f75037';
        ctx.beginPath();
        ctx.ellipse(px, py, 2.8 + heat * 3.4, 5 + heat * 5, Math.sin(phase) * .25, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawRainbowTrail() {
      const { ctx } = this;
      const colors = ['#ff5574', '#ffa24f', '#ffe665', '#87f277', '#64d5ff', '#b79aff'];
      ctx.lineCap = 'round';
      ctx.lineWidth = 4.5;
      for (let band = 0; band < colors.length; band++) {
        const shift = (band - 2.5) * 4.3;
        ctx.strokeStyle = colors[band];
        let previous = null;
        for (const { x, y, age } of this.trailParticles) {
          const point = { x: x + shift, y: y + age * 83 };
          if (previous) {
            ctx.globalAlpha = (1 - age / .95) * .92;
            ctx.beginPath();
            ctx.moveTo(previous.x, previous.y);
            ctx.lineTo(point.x, point.y);
            ctx.stroke();
          }
          previous = point;
        }
      }
    }

    drawUfoBeam(x, player, multiple) {
      const ctx = this.ctx;
      const top = Math.max(0, player.y - 12);
      ctx.save();
      const radius = multiple ? 13 : 33;
      const glow = ctx.createLinearGradient(x - radius, 0, x + radius, 0);
      glow.addColorStop(0, '#74ff6500');
      glow.addColorStop(.34, '#45fc4c39');
      glow.addColorStop(.5, '#b3ffa4dc');
      glow.addColorStop(.66, '#45fc4c39');
      glow.addColorStop(1, '#74ff6500');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, 0, radius * 2, top);
      ctx.strokeStyle = '#e4ffcb';
      ctx.shadowColor = '#70ff58';
      ctx.shadowBlur = multiple ? 5 : 13;
      ctx.lineWidth = 4 + Math.sin(this.time * 21);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, 0);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#8dff86a0';
      for (const direction of [-1, 1]) {
        ctx.beginPath();
        for (let y = 0; y <= top; y += 9) {
          const at = x + direction * ((multiple ? 5 : 8) + Math.sin(y * .1 + this.time * 26) * (multiple ? 1 : 3));
          if (y === 0) ctx.moveTo(at, y);
          else ctx.lineTo(at, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    drawPlasma(run, reduced) {
      const { ctx, time } = this;
      const { waveBeam, blasts } = run.ufo;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (waveBeam?.shock) {
        const { x, y, radius } = waveBeam.shock;
        const fade = Math.max(0, waveBeam.left * 2);
        ctx.save();
        ctx.translate(x, y);
        const ring = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(1, radius));
        ring.addColorStop(0, '#caffda22');
        ring.addColorStop(.72, '#14ff8744');
        ring.addColorStop(.94, '#42ff91aa');
        ring.addColorStop(1, '#edffdaff');
        disc(ctx, 0, 0, radius, ring);
        ctx.shadowColor = '#78ffab';
        ctx.shadowBlur = reduced ? 0 : 22;
        ctx.lineWidth = 3 + 7 * fade;
        ctx.strokeStyle = '#efffca';
        ctx.stroke();
        if (!reduced) {
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, radius * .85, 0, Math.PI * 2);
          ctx.stroke();
          disc(ctx, 0, 0, 85 * fade, '#beffaf88');
        }
        ctx.restore();
      } else if (waveBeam?.ultra && waveBeam.left <= 7) {
        const charge = Math.min(1, (7 - waveBeam.left) / 3);
        ctx.save();
        ctx.globalAlpha = .35 + .55 * charge;
        for (const [x, y, dx, dy] of [[0, 0, 72, 0], [WIDTH, 0, -72, 0], [0, 0, 0, 72], [0, HEIGHT, 0, -72]]) {
          const edge = ctx.createLinearGradient(x, y, x + dx, y + dy);
          edge.addColorStop(0, '#38ff91c0');
          edge.addColorStop(.28, '#16e97752');
          edge.addColorStop(1, '#00ac5800');
          ctx.fillStyle = edge;
          ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
        ctx.restore();
        if (waveBeam.left > 4) {
          const x = run.player.x, y = run.player.y - 18;
          const radius = 16 + 37 * charge;
          const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
          glow.addColorStop(0, '#e5ffed');
          glow.addColorStop(.22, '#55ff99cc');
          glow.addColorStop(1, '#10ed7500');
          disc(ctx, x, y, radius, glow);
          if (!reduced) for (let i = 0; i < 94; i++) {
            const phase = (i * .618 + charge * (2 + i % 4 * .25)) % 1;
            const distance = (1 - phase ** 2) * (60 + i * 37 % 160);
            const angle = i * 2.4 + phase * .85;
            const px = x + Math.cos(angle) * distance;
            const py = y - (1.15 + Math.sin(angle)) * distance * .65;
            ctx.globalAlpha = Math.min(1, phase * 5);
            disc(ctx, px, py, 1 + phase * 2, i % 3 ? '#3aff83' : '#c6ffdc');
          }
          ctx.globalAlpha = 1;
        }
      }
      if (waveBeam && !waveBeam.shock && (!waveBeam.ultra || waveBeam.left <= 4)) {
        ctx.save();
        const { x, y } = run.player;
        const t = reduced ? 0 : time;
        const travel = waveBeam.ultra ? Math.min(1, (4 - waveBeam.left) / .5) : 1;
        const tip = y - (y + 15) * travel;
        ctx.beginPath();
        ctx.rect(0, tip, WIDTH, HEIGHT + 15);
        ctx.clip();
        const width = 95 + ((waveBeam.ultra ? 4 : 3) - waveBeam.left) * 14 + 6 * Math.sin(t * 24);
        const beam = ctx.createLinearGradient(x - width, 0, x + width, 0);
        for (const [offset, color] of [[0, '#12ff7200'], [.18, '#00cd5a99'], [.28, '#41ff7b'],
          [.43, '#e1ffdf'], [.57, '#e1ffdf'], [.72, '#41ff7b'], [.82, '#00cd5a99'], [1, '#12ff7200']]) {
          beam.addColorStop(offset, color);
        }
        ctx.fillStyle = beam;
        ctx.fillRect(x - width, -15, width * 2, y + 2);
        disc(ctx, x, y - 15, width * .58, '#72ff9060');
        for (const side of [-1, 1]) {
          ctx.beginPath();
          for (let j = 0; j <= y; j += 5) {
            ctx.lineTo(x + side * width * (.56 + .09 * Math.sin(j * .06 + t * 14)), j);
          }
          ctx.strokeStyle = '#9affa3';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        if (!reduced) for (let i = 0; i < 140; i++) {
          const progress = (t * (1 + i % 5 * .26) + i * .618) % 1;
          const offset = (i % 2 ? 1 : -1) * (width * .38 + progress * (50 + i * 31 % 410));
          disc(ctx, x + offset, y - ((i * 67 + progress * 270) % y), (1 - progress) * 4 + 1, '#57ff9ec0');
        }
        if (travel < 1) disc(ctx, x, tip, width * .55, '#d5ffe9cc');
        ctx.restore();
      }
      for (const blast of blasts) {
        const fade = blast.life / (blast.wave ? .72 : .48);
        const radius = blast.radius * (reduced ? 1 : 1 - fade ** 3);
        ctx.globalAlpha = fade;
        disc(ctx, blast.x, blast.y, radius, '#2aff6c44');
        ctx.strokeStyle = '#caffb9';
        ctx.lineWidth = 4 + 10 * fade;
        ctx.stroke();
        if (!reduced) for (let i = 0; i < 54; i++) {
          const angle = i * 2.4;
          const r = radius * (.32 + (i % 9) / 12);
          disc(ctx, blast.x + r * Math.cos(angle), blast.y + r * Math.sin(angle), fade * 5, '#7dff87');
        }
      }
      ctx.restore();
    }

    draw(game, dt) {
      const ctx = this.ctx;
      this.time += dt;
      ctx.drawImage(this.backdrop, 0, 0);
      for (const star of this.stars) {
        const y = (star.y + this.time * 11 * star.depth) % HEIGHT;
        ctx.fillStyle = ['#bfd9d14a', '#b8ead272', '#d6e9cda1'][star.depth - 1];
        ctx.fillRect(star.x, y, star.depth * 0.66, star.depth * 1.14);
      }
      const run = game.run;
      if (!run || game.state === 'home') {
        this.exhaustRun = null;
        this.exhaustParticles.length = 0;
        const drift = Math.sin(this.time * 1.25) * 11;
        this.ship(685, 321 + drift, '#d5fa74', 2.8, game.profile.ship, AG.orbitLive() ? this.flightExhaust(game.profile.ship) : null);
        return;
      }
      ctx.save();
      const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (dt > 0 && !reduced && ((run.ufo?.waveBeam && (!run.ufo.waveBeam.ultra || run.ufo.waveBeam.left <= 4)) || run.ufo?.blasts.some(b => b.wave))) {
        ctx.translate(Math.sin(this.time * 95) * 6, Math.cos(this.time * 123) * 4);
      } else if (dt > 0 && game.laserActive() && !reduced) {
        ctx.translate(Math.sin(this.time * 43) * 1.65, Math.cos(this.time * 37) * 1.25);
      }
      for (const puff of run.enemySmoke) {
        const haze = ctx.createRadialGradient(puff.x, puff.y, puff.size * .13, puff.x, puff.y, puff.size);
        haze.addColorStop(0, '#9f73c274');
        haze.addColorStop(.65, '#784a9c59');
        haze.addColorStop(1, '#5e3f7900');
        ctx.save();
        ctx.globalAlpha = Math.min(1, puff.life);
        disc(ctx, puff.x, puff.y, puff.size, haze);
        ctx.restore();
      }
      for (const puff of run.smoke) {
        ctx.save();
        ctx.globalAlpha = .23 * puff.life / puff.duration;
        const haze = ctx.createRadialGradient(puff.x, puff.y, 2, puff.x, puff.y, puff.size);
        haze.addColorStop(0, puff.poison ? '#b8ff62' : '#c9d8ac');
        haze.addColorStop(.55, puff.poison ? '#5be14c' : '#9da88d');
        haze.addColorStop(1, '#79836d00');
        disc(ctx, puff.x, puff.y, puff.size, haze);
        ctx.restore();
      }
      for (const rock of run.asteroids) {
        if (rock.hp <= 0) continue;
        ctx.save();
        ctx.translate(rock.x, rock.y);
        const r = rock.size;
        polygon(ctx, [[-r * .76, 0], [-r * .6 - rock.vx * .12, -r * 3.3], [r * .8, 0]],
          rock.green ? '#80fc4a56' : '#fc995355');
        ctx.rotate(rock.spin);
        ctx.shadowColor = rock.green ? '#98ff61' : '#ffad79';
        ctx.shadowBlur = rock.green ? 18 : 6;
        polygon(ctx, [[-r, .1 * r], [-.67 * r, -.7 * r], [.17 * r, -r], [.89 * r, -.42 * r],
          [r, .28 * r], [.3 * r, .93 * r], [-.63 * r, .65 * r]], rock.green ? '#72cb3a' : '#79606c');
        ctx.shadowBlur = 0;
        disc(ctx, r * .22, r * .1, r * .28, rock.green ? '#c5ff77' : '#a58a87');
        disc(ctx, -r * .43, -r * .24, r * .17, rock.green ? '#427439' : '#543e51');
        ctx.restore();
      }
      for (const shot of run.slimeShots) {
        disc(ctx, shot.x - shot.vx * 8, shot.y - shot.vy * 8, 4, '#65d75188');
        disc(ctx, shot.x, shot.y, 6, '#65d751');
        disc(ctx, shot.x + 1, shot.y - 2, 2, '#c4ff8e');
      }
      for (const shot of run.hostile) {
        if (shot.blinkerLaser) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.shadowColor = '#ff6100';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(shot.x - shot.vx * .23, shot.y - shot.vy * .23);
          ctx.lineTo(shot.x, shot.y);
          ctx.strokeStyle = '#ff6900';
          ctx.lineWidth = 8;
          ctx.stroke();
          ctx.strokeStyle = '#fff1a8';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.restore();
          continue;
        }
        if (run.mode === 'christmas') {
          const radius = shot.size;
          if (shot.creditStealer) {
            ctx.save();
            ctx.strokeStyle = '#ff586b';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(shot.x - shot.vx * .13, shot.y - shot.vy * .13);
            ctx.lineTo(shot.x, shot.y);
            ctx.stroke();
            ctx.restore();
            disc(ctx, shot.x, shot.y, radius + 5, '#ff8e4d77');
            polygon(ctx, [[shot.x, shot.y - radius], [shot.x + radius, shot.y],
              [shot.x, shot.y + radius], [shot.x - radius, shot.y]], '#ffd46a');
            disc(ctx, shot.x, shot.y, radius * .36, '#fff4b7');
          } else {
            disc(ctx, shot.x, shot.y, radius, '#c6e9ff');
            disc(ctx, shot.x - radius * .2, shot.y - radius * .28, radius * .63, '#f8fdff');
          }
          continue;
        }
        if (shot.tendril) {
          ctx.save();
          ctx.strokeStyle = '#8cff57';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(shot.x - shot.vx * .14, shot.y - shot.vy * .14);
          ctx.quadraticCurveTo(shot.x - shot.vx * .07 + 12, shot.y - shot.vy * .07, shot.x, shot.y);
          ctx.stroke();
          ctx.restore();
          disc(ctx, shot.x, shot.y, 6, '#ddffac');
          continue;
        }
        if (shot.energyBlast) {
          disc(ctx, shot.x, shot.y, shot.size + 7, shot.color + '36');
          disc(ctx, shot.x, shot.y, shot.size, shot.color);
          disc(ctx, shot.x, shot.y, shot.size * .72, '#ffc18c');
          disc(ctx, shot.x, shot.y, shot.size * .45, '#fff4d8');
          continue;
        }
        disc(ctx, shot.x, shot.y, 7, '#e1516355');
        disc(ctx, shot.x, shot.y, 4, '#ffa280');
      }
      for (const shots of [run.shots, run.allyShots]) {
        for (const shot of shots) {
          if (shot.ufoShot) {
            const pulse = shot.ufoShot === 'pulse';
            const width = pulse ? 42 : 4;
            const trail = pulse ? 125 : 33;
            const leading = pulse ? 46 : 12;
            ctx.save();
            ctx.translate(shot.x, shot.y);
            const length = ctx.createLinearGradient(0, -leading, 0, trail);
            length.addColorStop(0, '#d4ffaa');
            length.addColorStop(.28, '#62ff69');
            length.addColorStop(1, '#43ff6200');
            ctx.fillStyle = length;
            ctx.shadowColor = '#67ff47';
            ctx.shadowBlur = pulse ? 25 : 10;
            ctx.beginPath();
            ctx.moveTo(0, -leading);
            ctx.quadraticCurveTo(width * 1.8, -leading * .2, width, 10);
            ctx.lineTo(0, trail);
            ctx.lineTo(-width, 10);
            ctx.quadraticCurveTo(-width * 1.8, -leading * .2, 0, -leading);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#eeffd9';
            ctx.beginPath();
            ctx.ellipse(0, -4, width * .44, leading * .78, 0, 0, Math.PI * 2);
            ctx.fill();
            if (pulse) {
              ctx.strokeStyle = '#b0ff9de0';
              ctx.lineWidth = 2;
              for (const [rx, ry, y] of [[47, 14, 4], [35, 10, 27]]) {
                ctx.beginPath();
                ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
                ctx.stroke();
              }
            }
            ctx.restore();
            continue;
          }
          if (shot.snowball) {
            if (shot.snowCrystal) polygon(ctx, [[shot.x, shot.y - 10], [shot.x + 7, shot.y], [shot.x, shot.y + 10], [shot.x - 7, shot.y]], shot.alienSnow ? '#96ff8e' : '#78ddff');
            else {
              const glow = shot.alienSnow ? '#78eb82' : '#9ae5ff';
              const core = shot.alienSnow ? '#a8f6a5' : '#f4fdff';
              const speed = Math.hypot(shot.vx, shot.vy) || 1;
              disc(ctx, shot.x - shot.vx / speed * 9, shot.y - shot.vy / speed * 9, 3.5, glow);
              disc(ctx, shot.x, shot.y, 6, core);
              disc(ctx, shot.x - 1.5, shot.y - 1.5, 2.5, '#fff9');
            }
            continue;
          }
          if (shot.enemyRound) {
            disc(ctx, shot.x, shot.y, 7, '#e1516355');
            disc(ctx, shot.x, shot.y, 4, '#ffa280');
            continue;
          }
          ctx.save();
          ctx.translate(shot.x, shot.y);
          ctx.rotate(Math.atan2(shot.vy, shot.vx) + Math.PI / 2);
          ctx.fillStyle = shot.color ?? run.ship.color;
          ctx.shadowColor = ctx.fillStyle;
          ctx.shadowBlur = shot.barrage ? 0 : 6;
          if (shot.barrage) ctx.fillRect(-1.5, -19, 3, 38);
          else ctx.fillRect(-2, -9, 4, 18);
          ctx.restore();
        }
      }
      const tendrilVisuals = new Map();
      for (const { anchorX, anchorY, captures } of run.tendrils) {
        const key = anchorX + ':' + anchorY;
        if (!tendrilVisuals.has(key)) tendrilVisuals.set(key, { anchorX, anchorY, captures: new Set() });
        const visual = tendrilVisuals.get(key);
        for (const enemy of captures.keys()) visual.captures.add(enemy);
      }
      const detailedTendrils = tendrilVisuals.size <= 12;
      for (const tendril of tendrilVisuals.values()) {
        const dx = run.player.x - tendril.anchorX;
        const dy = run.player.y - tendril.anchorY;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const nx = -dy / length;
        const ny = dx / length;
        const segments = Math.max(8, Math.ceil(length / (detailedTendrils ? 20 : 48)));
        const point = (t, shift = 0) => {
          const twist = Math.sin(t * 28 - this.time * 7 + shift) * Math.sin(Math.PI * t) * 3;
          return [tendril.anchorX + dx * t + nx * twist, tendril.anchorY + dy * t + ny * twist];
        };
        const strand = (shift, color, width) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(tendril.anchorX, tendril.anchorY);
          for (let i = 1; i <= segments; i++) ctx.lineTo(...point(i / segments, shift));
          ctx.stroke();
        };
        ctx.save();
        ctx.lineCap = 'round';
        ctx.shadowColor = '#57ed98';
        ctx.shadowBlur = detailedTendrils ? 10 : 0;
        strand(0, '#236b4e', 10);
        ctx.shadowBlur = 2;
        strand(0, '#86ec7a', 4);
        if (detailedTendrils) strand(Math.PI, '#cfed87', 1.35);
        for (let i = 1; detailedTendrils && i < segments; i += 3) {
          const [x, y] = point(i / segments);
          const direction = i % 2 ? 1 : -1;
          ctx.strokeStyle = '#8df597aa';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + nx * 10 * direction, y + ny * 10 * direction,
            x + nx * 7 * direction + dx / length * 7, y + ny * 7 * direction + dy / length * 7);
          ctx.stroke();
        }
        const anchorX = tendril.anchorX === 0 ? 4 : WIDTH - 4;
        disc(ctx, anchorX, tendril.anchorY, 8, '#28694f');
        disc(ctx, anchorX, tendril.anchorY, 4, '#c9ff9c');
        for (const enemy of tendril.captures.keys()) {
          const t = AG.clamp(((enemy.x - tendril.anchorX) * dx + (enemy.y - tendril.anchorY) * dy) / (length * length), 0, 1);
          ctx.strokeStyle = '#98fca9';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(...point(t));
          ctx.lineTo(enemy.x, enemy.y);
          ctx.arc(enemy.x, enemy.y, enemy.size + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (run.coreBeam?.life > 0) {
        const { x, y, targets, life } = run.coreBeam;
        ctx.save();
        ctx.globalAlpha = Math.min(1, life * 2);
        ctx.strokeStyle = '#ffd868';
        ctx.shadowColor = '#ffc942';
        ctx.shadowBlur = 20;
        ctx.lineCap = 'round';
        ctx.lineWidth = 3;
        for (const target of targets) {
          const dx = target.x - x, dy = target.y - y;
          const length = Math.max(1, Math.hypot(dx, dy));
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (let i = 1; i < 8; i++) {
            const offset = Math.sin(i * 4 + this.time * 60) * 12;
            ctx.lineTo(x + dx * i / 8 - dy / length * offset, y + dy * i / 8 + dx / length * offset);
          }
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
        }
        ctx.restore();
      }
      for (const enemy of run.enemies) {
        const blink = enemy.type === 'blinker' && !enemy.allied ? AG.blinkerPhase(enemy.blinkAge ?? 0) : 'visible';
        if (blink === 'hidden') continue;
        if (enemy.kingLaser) {
          const { angle, charge } = enemy.kingLaser;
          const reach = Math.hypot(WIDTH, HEIGHT);
          ctx.save();
          ctx.translate(enemy.x, enemy.y);
          ctx.rotate(angle);
          ctx.lineCap = 'round';
          if (charge > 0) {
            ctx.strokeStyle = '#baff78';
            ctx.lineWidth = 3;
            ctx.setLineDash([10, 9]);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(reach, 0);
            ctx.stroke();
            ctx.setLineDash([]);
            disc(ctx, 0, 0, 21 + (1.4 - charge) * 17, '#9cff5777');
          } else {
            for (const [width, color] of [[55, '#65ff4c42'], [36, '#59fa52b8'], [16, '#a0ff67'], [5, '#edffd5']]) {
              ctx.strokeStyle = color;
              ctx.lineWidth = width;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(reach, 0);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
        ctx.save();
        if (blink === 'dim') ctx.globalAlpha = .08;
        if (blink === 'flash') {
          ctx.filter = 'brightness(1.6) saturate(2)';
          ctx.shadowColor = '#ff7100';
          ctx.shadowBlur = 20;
        }
        this.enemy(enemy, run.mode === 'christmas', AG.cosmeticsLive(game.now()));
        ctx.restore();
        if (enemy.tendrilCharge) {
          const target = enemy.tendrilCharge;
          ctx.save();
          ctx.strokeStyle = '#9aff7599';
          ctx.setLineDash([7, 10]);
          ctx.beginPath();
          ctx.moveTo(enemy.x, enemy.y);
          ctx.lineTo(target.x, target.y);
          ctx.stroke();
          ctx.restore();
        }
        if (enemy.energyBlastCharge) {
          const charge = enemy.energyBlastCharge;
          const strength = Math.max(0, 1 - charge.remaining / 1.35);
          const y = enemy.y + enemy.size * .36;
          const blastColor = ENEMIES[enemy.type]?.color;
          ctx.save();
          ctx.strokeStyle = '#ffd4a37a';
          ctx.setLineDash([8, 10]);
          ctx.beginPath();
          ctx.moveTo(enemy.x, y);
          ctx.lineTo(charge.x, charge.y);
          ctx.stroke();
          ctx.restore();
          disc(ctx, enemy.x, y, 9 + 22 * strength, blastColor ? blastColor + '66' : '#ffa25a66');
          disc(ctx, enemy.x, y, 4 + 13 * strength, '#fff4d8');
        }
        if (enemy.coreShield > 0) {
          ctx.save();
          ctx.strokeStyle = '#79eaff';
          ctx.lineWidth = 2 + 3 * enemy.coreShield / (enemy.coreShieldMax || 350);
          ctx.beginPath();
          ctx.arc(enemy.x, enemy.y, enemy.size + 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (enemy.coreCharged) {
          ctx.save();
          ctx.translate(enemy.x, enemy.y);
          ctx.shadowColor = '#ff7059';
          ctx.shadowBlur = 16;
          if (!this.sprite('energyCore', 15)) disc(ctx, 0, 0, 9, '#ff735c');
          ctx.restore();
        }
        if (enemy.tridentBar?.time > 0) {
          const { before, time } = enemy.tridentBar;
          const after = enemy.hp / enemy.maxHp;
          const health = after + Math.max(0, (time - .7) / .3) * Math.max(0, before - after);
          const y = enemy.y + enemy.size + 8;
          ctx.fillStyle = '#1a2331';
          ctx.fillRect(enemy.x - 19, y, 38, 4);
          ctx.fillStyle = '#ff5267';
          ctx.fillRect(enemy.x - 19, y, 38 * health, 4);
        }
        if (enemy.ufoStun > 0 && run.ufo) {
          ctx.save();
          ctx.strokeStyle = '#89ff92';
          ctx.lineWidth = 2;
          if (enemy.ufoPull > 0) {
            ctx.globalAlpha = .55;
            ctx.beginPath();
            ctx.moveTo(run.player.x, run.player.y - 15);
            ctx.lineTo(enemy.x, enemy.y);
            ctx.stroke();
          }
          ctx.globalAlpha = .85;
          ctx.beginPath();
          ctx.arc(enemy.x, enemy.y, enemy.size + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        if (enemy.frozen > 0) {
          disc(ctx, enemy.x, enemy.y, enemy.size, '#65bbff7a');
          ctx.font = 'bold 12px system-ui';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#b8ecff';
          ctx.fillText('Frozen', enemy.x, enemy.y - enemy.size - 8);
        }
      }
      const { missile, lootPull } = game.upgradeEffects();
      if (missile) {
        const target = game.pickMissileTarget();
        if (target) {
          ctx.save();
          ctx.translate(target.x, target.y);
          this.sprite('seeker', 9);
          ctx.restore();
        }
      }
      if (run.snowfall > 0) {
        for (let i = 0; i < 60; i++) {
          const x = (i * 137.5 + Math.sin(this.time + i) * 12 + WIDTH) % WIDTH;
          const y = (i * 83 + this.time * (34 + i % 9)) % HEIGHT;
          disc(ctx, x, y, 1.5 + i % 3 * .6, '#edfaffab');
        }
      }
      for (const drop of run.drops) {
        if (drop.fallDelay > 0) continue;
        const item = AG.ITEMS[drop.type];
        ctx.save();
        ctx.translate(drop.x, drop.y);
        if (AG.dropIsFlashing(drop, game.lootPullApplies(drop, lootPull))) {
          const pulse = .5 + .5 * Math.cos(this.time * 4 * Math.PI);
          ctx.strokeStyle = '#fff3aa';
          ctx.globalAlpha = .22 + .78 * pulse;
          ctx.lineWidth = 2 + pulse * 2;
          ctx.beginPath();
          ctx.arc(0, 0, drop.size + 4 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.filter = 'brightness(' + (1 + .85 * pulse) + ')';
        }
        if (drop.chestReward || drop.type === 'fieldChest' || AG.CRATES[drop.type] || ['legendary', 'mythical', 'godly'].includes(item.rarity)) {
          const pulse = .5 + .5 * Math.sin(this.time * 6 + drop.x);
          const light = drop.chestReward && drop.type === 'credit' ? '#ffca62' : drop.chestReward && drop.type === 'gem' ? '#7deaff' :
            drop.type === 'snowman' ? '#fff' : AG.RARITIES[item.rarity ?? 'legendary'];
          ctx.globalAlpha = .22 + pulse * .25;
          ctx.shadowColor = light;
          ctx.shadowBlur = 15;
          ctx.strokeStyle = light;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 22 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < 3; i++) {
            const angle = this.time * 1.7 + i * Math.PI * 2 / 3;
            const x = Math.cos(angle) * 25;
            const y = Math.sin(angle) * 25;
            disc(ctx, x, y, 1.5 + pulse, '#fff9ce');
          }
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
        }
        if (drop.type === 'snowflake' && (AG.itemIconsActive || AG.testGame) && this.sprite('snowflake', 16)) {
          // Use the supplied artwork when loaded.
        } else if (drop.type === 'snowflake') {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          ctx.shadowColor = '#9edcff';
          ctx.shadowBlur = 7;
          for (let i = 0; i < 6; i++) {
            ctx.save();
            ctx.rotate(i * Math.PI / 3);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -13);
            ctx.moveTo(-4, -9);
            ctx.lineTo(0, -6);
            ctx.lineTo(4, -9);
            ctx.stroke();
            ctx.restore();
          }
        } else if (drop.type === 'snowball') {
          // Both weather events use the same square vector-pack sprite and hitbox.
          this.sprite('snowball', drop.size);
        } else if (AG.SHIPS[drop.type]) {
          const art = this.flightExhaust(drop.type);
          if (!this.drawSprite(art?.image ?? loadSprite(shipPath(drop.type)), 17)) disc(ctx, 0, 0, 8, AG.SHIPS[drop.type].color);
        } else if (!this.sprite(drop.type, 16)) {
          const shape = item.slot ? [[-10, -15], [10, -15], [17, 0], [10, 15], [-10, 15], [-17, 0]] :
            [[0, -15], [15, 0], [0, 15], [-15, 0]];
          polygon(ctx, shape, AG.RARITIES[item.rarity ?? 'common']);
          ctx.font = 'bold 15px system-ui';
          ctx.fillStyle = '#101a20';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.glyph, 0, 0);
        }
        if (drop.amount > 1 && (drop.type === 'snowflake' || drop.type === 'snowball')) {
          ctx.filter = 'none';
          ctx.font = 'bold 12px system-ui';
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.fillText('×' + drop.amount, 0, 24);
        }
        ctx.restore();
      }
      for (const shot of run.missiles) this.missile(shot);
      if (game.laserActive()) this.beacon(game);
      const { player } = run;
      if (run.ufo?.waveBeam || run.ufo?.blasts.length) this.drawPlasma(run, reduced);
      if (run.ufo?.beamVisible) {
        for (let i = 0; i < run.ufo.beamCount; i++) {
          this.drawUfoBeam(game.ufoBeamX(i), player, run.ufo.beamCount > 1);
        }
      }
      if (run.ufo?.shield > 0) {
        ctx.save();
        ctx.shadowColor = '#62ff79';
        ctx.shadowBlur = 17;
        ctx.strokeStyle = '#88ff9c';
        ctx.fillStyle = '#49ff6029';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      if (run.boosts.shield || run.boosts.fortress) {
        ctx.strokeStyle = '#8be8fb';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 29, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (run.aegisShield > 0) {
        ctx.save();
        const strength = run.aegisShield / AG.aegisCapacity(run.ship);
        const glow = ctx.createLinearGradient(player.x - 32, player.y - 30, player.x + 32, player.y + 30);
        glow.addColorStop(0, '#9d66ff');
        glow.addColorStop(.5, '#e6c6ff');
        glow.addColorStop(1, '#7a57e7');
        ctx.globalAlpha = .26 + .57 * strength;
        ctx.strokeStyle = glow;
        ctx.lineWidth = 2 + strength * 2;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha *= .53;
        ctx.beginPath();
        const phase = this.time * 1.6;
        ctx.arc(player.x, player.y, 34, phase, phase + .9);
        ctx.stroke();
        ctx.restore();
      }
      const flake = run.hatFlake;
      if (flake && flake.age < 4) {
        ctx.save();
        ctx.translate(flake.x + Math.sin(flake.age * 2) * 9, flake.y + flake.age * 64);
        ctx.strokeStyle = '#d9f5ff';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (let spoke = 0; spoke < 6; spoke++) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -10);
          ctx.moveTo(-3, -8);
          ctx.lineTo(0, -5);
          ctx.lineTo(3, -8);
          ctx.stroke();
          ctx.rotate(Math.PI / 3);
        }
        ctx.restore();
      }
      for (const sleigh of run.sleighs) this.drawSantaSleigh(sleigh);
      ctx.save();
      if (run.blinkLeft > 0) ctx.globalAlpha = .22;
      this.drawTrail(run, AG.trailsActive(game.now()) ? game.profile.trail : '', dt);
      const exhaust = this.flightExhaust(run.shipId);
      if (fleetLive()) this.drawExhaustTrail(run, exhaust, .84, dt, game.overdriveStacks() > 0);
      if (player.hp > 0 && (player.invulnerable <= 0 || Math.floor(player.invulnerable * 12) % 2 === 0)) {
        this.ship(player.x, player.y, run.ship.color, .84, run.shipId, exhaust);
        this.drawHat(game.equippedHat(), player.x, player.y - 22, 16);
      }
      ctx.restore();
      this.effects = this.effects.filter(particle => {
        particle.life -= dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        if (particle.debris) {
          const r = particle.debris;
          particle.vy += 150 * dt;
          particle.angle += particle.spin * dt;
          ctx.save();
          ctx.translate(particle.x, particle.y);
          ctx.rotate(particle.angle);
          polygon(ctx, [[-r, -.2 * r], [-.3 * r, -r], [.9 * r, -.4 * r], [.45 * r, .25 * r], [.65 * r, .85 * r], [-.65 * r, .6 * r]], particle.color);
          polygon(ctx, [[-.55 * r, -.13 * r], [-.1 * r, -.63 * r], [.45 * r, -.33 * r], [.1 * r, .35 * r]], '#433248');
          ctx.restore();
          return particle.y < HEIGHT + r;
        }
        ctx.globalAlpha = Math.max(0, particle.life);
        disc(ctx, particle.x, particle.y, 2.7, particle.color);
        ctx.globalAlpha = 1;
        return particle.life > 0;
      });
      this.drawDamageNumbers(dt);
      ctx.restore();
    }
  }

  class FlightAudio {
    constructor(onStateChange = () => {}) {
      this.onStateChange = onStateChange;
    }

    get running() { return this.context?.state === 'running'; }

    async unlock() {
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return false;
        if (!this.context || this.context.state === 'closed') {
          this.context = new Audio();
          this.masterGain = this.context.createGain();
          this.masterGain.gain.value = 1.2;
          this.masterGain.connect(this.context.destination);
          this.context.addEventListener?.('statechange', this.onStateChange);
        }
        if (!this.running) await this.context.resume();
      } catch {}
      this.onStateChange();
      return this.running;
    }

    play(type) {
      const context = this.context;
      const tones = {
        fire: [410, 190, 0.085, 0.035], hit: [106, 50, 0.23, 0.095],
        destroy: [165, 46, 0.17, 0.06], upgrade: [370, 650, 0.21, 0.085],
        missile: [255, 115, .15, .055], blast: [110, 42, .22, .07],
        'pickup-credit': [680, 980, .095, .035], 'pickup-gem': [900, 1500, .19, .055],
        'pickup-item': [470, 780, .16, .045], celebration: [540, 1040, .32, .07],
        'token-reveal': [190, 910, .64, .1]
      };
      if (context?.state !== 'running' || !tones[type]) return;
      const [start, end, duration, volume] = tones[type];
      const now = context.currentTime;
      const voice = context.createOscillator();
      const gain = context.createGain();
      voice.type = type === 'hit' || type === 'destroy' ? 'triangle' : 'sine';
      voice.frequency.setValueAtTime(start, now);
      voice.frequency.exponentialRampToValueAtTime(end, now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      voice.connect(gain).connect(this.masterGain);
      voice.start(now);
      voice.stop(now + duration);
    }
  }

  Object.assign(AG, { FlightView, FlightAudio, shipGraphic, fleetLaunch, fleetLive });
})();
