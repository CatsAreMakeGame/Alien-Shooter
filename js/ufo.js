(() => {
  'use strict';
  const AG = window.AG;
  const { Game, HEIGHT, WIDTH, clamp } = AG;
  const epsilon = 1e-8;
  const flightStates = ['playing', 'intermission'];

  function createUfoState() {
    return { laserEnabled: false, peakTier: false, hullMultiplier: 1, shield: 0, shieldStored: null, shieldRearm: 0, shieldSinceFill: 0, targetMode: false,
      fireIn: 0, beamVisible: false, beamCount: 1, laserCooldown: 0, tractorCooldown: 0, plasmaCooldown: 0,
      shieldCooldown: 0, waveBeam: null, blasts: [] };
  }

  function tierForEnergy(energy, peakTier = false) {
    if (energy + epsilon >= 300 || (peakTier && energy + epsilon >= 285)) return 1.6;
    return energy >= 200 ? 1.4 : energy >= 100 ? 1.2 : 1;
  }

  Object.assign(Game.prototype, {
    ufoStatMultiplier() {
      const run = this.run;
      if (!run?.ufo) return 1;
      if (run.energy + epsilon >= 300) run.ufo.peakTier = true;
      else if (run.energy + epsilon < 285) run.ufo.peakTier = false;
      return tierForEnergy(run.energy, run.ufo.peakTier);
    },

    syncUfoHull() {
      const { ufo, player } = this.run;
      if (!ufo) return;
      const multiplier = this.ufoStatMultiplier();
      if (ufo.hullMultiplier === multiplier) return;
      player.hp *= multiplier / ufo.hullMultiplier;
      ufo.hullMultiplier = multiplier;
    },

    canUseUfo() {
      return Boolean(this.run?.ufo && this.run.player.hp > 0 && flightStates.includes(this.state));
    },

    toggleUfoMode() {
      if (!this.canUseUfo() || this.run.ufo.shield > 0) return false;
      const { ufo, energy } = this.run;
      if (ufo.waveBeam || ufo.laserCooldown > epsilon) return false;
      if (!ufo.laserEnabled && energy + epsilon < 100) return false;
      ufo.laserEnabled = !ufo.laserEnabled;
      ufo.laserCooldown = 1;
      ufo.beamVisible = false;
      return true;
    },

    ufoShieldRefillSeconds() {
      return this.ufoStatMultiplier() >= 1.6 ? 20 : 30;
    },

    lowerUfoShield() {
      const { ufo } = this.run;
      ufo.shieldStored = ufo.shield;
      ufo.shield = 0;
      ufo.shieldRearm = 1;
    },

    toggleUfoShield() {
      if (!this.canUseUfo()) return false;
      const { ufo, player, ship } = this.run;
      if (ufo.waveBeam || ufo.shieldCooldown > epsilon) return false;
      if (ufo.shield > 0) {
        this.lowerUfoShield();
        return true;
      }
      if (ufo.shieldRearm > epsilon) return false;
      this.syncUfoHull();
      const canRefill = ufo.shieldStored == null || ufo.shieldSinceFill + epsilon >= this.ufoShieldRefillSeconds();
      if (canRefill) {
        ufo.shieldStored = player.hp * ship.ufo.shieldHull;
        ufo.shieldSinceFill = 0;
      }
      if (!(ufo.shieldStored > 0)) return false;
      ufo.shield = ufo.shieldStored;
      ufo.shieldCooldown = 1;
      player.regenDelay = 0;
      ufo.targetMode = false;
      ufo.beamVisible = false;
      return true;
    },

    toggleUfoTractor() {
      if (!this.canUseUfo()) return false;
      const { ufo, ship, energy } = this.run;
      if (ufo.shield > 0 || ufo.waveBeam || ufo.tractorCooldown > epsilon) return false;
      if (!ufo.targetMode && (this.state !== 'playing' || energy + epsilon < ship.ufo.tractor.cost)) return false;
      ufo.targetMode = !ufo.targetMode;
      return true;
    },

    selectUfoTractor(point) {
      if (!this.canUseUfo() || this.state !== 'playing' || !this.run.ufo.targetMode || this.run.ufo.shield > 0 || !point) return false;
      const run = this.run;
      const spec = run.ship.ufo.tractor;
      if (run.energy + epsilon < spec.cost) return false;
      let target = null;
      let nearest = Infinity;
      for (const enemy of run.enemies) {
        if (enemy.type === 'krampus' || enemy.allied || enemy.hp <= 0 || enemy.y < -enemy.size) continue;
        const distance = Math.hypot(point.x - enemy.x, point.y - enemy.y);
        if (distance <= enemy.size + 12 && distance < nearest) { target = enemy; nearest = distance; }
      }
      if (!target) return false;
      run.ufo.targetMode = false;
      run.ufo.tractorCooldown = 1;
      run.energy = Math.max(0, run.energy - spec.cost);
      this.syncUfoHull();
      target.ufoStun = spec.seconds;
      target.ufoPull = .35;
      target.energyBlastCharge = null;
      target.tendrilCharge = null;
      return true;
    },

    updateUfoStun(enemy, dt) {
      if (!(enemy.ufoStun > 0)) return false;
      const { player } = this.run;
      if (enemy.ufoPull > 0) {
        const step = Math.min(1, dt / enemy.ufoPull);
        const x = clamp(player.x, enemy.size, WIDTH - enemy.size);
        const y = Math.max(enemy.size, player.y - 76);
        enemy.x += (x - enemy.x) * step;
        enemy.y += (y - enemy.y) * step;
        enemy.ufoPull = Math.max(0, enemy.ufoPull - dt);
      }
      enemy.ufoStun = Math.max(0, enemy.ufoStun - dt);
      return true;
    },

    fireUfoPlasma(adminRepeat = false, ultra = false, raisedByTap = false) {
      if (!this.canUseUfo()) return false;
      const run = this.run;
      const { ufo, ship, player } = run;
      const spec = ship.ufo.plasma;
      const replaceShield = ultra && raisedByTap && AG.orbitLive() && ufo.shield > 0;
      if (ufo.waveBeam || ufo.plasmaCooldown > epsilon || (ufo.shield > 0 && !replaceShield)) return false;
      if (AG.orbitLive() ? ultra : this.keys.has('e')) {
        if (this.state !== 'playing' || (AG.orbitLive() ? run.energy < spec.beamCost : run.energy !== spec.beamCost)) return false;
        if (replaceShield) this.lowerUfoShield();
        ufo.waveBeam = AG.orbitLive()
          ? { wave: run.wave, left: 7.5, ultra: true }
          : { wave: run.wave, left: spec.duration };
        ufo.targetMode = ufo.beamVisible = ufo.laserEnabled = false;
        ufo.plasmaCooldown = 1;
        run.energy -= spec.beamCost;
        this.syncUfoHull();
        if (!ufo.waveBeam.ultra) run.hostile.length = 0;
        this.notify('fire');
        return true;
      }
      const freeCast = adminRepeat && this.testing;
      if (!freeCast && run.energy + epsilon < spec.cost) return false;
      ufo.plasmaCooldown = 1;
      const multiplier = this.ufoStatMultiplier();
      if (!freeCast) run.energy = Math.max(0, run.energy - spec.cost);
      this.syncUfoHull();
      run.shots.push({ x: player.x, y: player.y - 18, vx: 0, vy: -950, size: 39, radius: spec.radius,
        ufoShot: 'pulse', damage: spec.damage * multiplier * 2 ** this.boostCount('doubleDamage') * this.snowflakeMultiplier() });
      this.notify('fire');
      return true;
    },

    detonatePlasma(shot) {
      const { enemies, asteroids, ufo } = this.run;
      const { x, y, radius, damage } = shot;
      const inside = object => Math.hypot(object.x - x, object.y - y) <= radius + object.size;
      ufo.blasts.push({ x, y, radius, life: .48 });
      for (let i = enemies.length - 1; i >= 0; i--) {
        if (!enemies[i].allied && inside(enemies[i])) this.hitEnemy(i, damage, 'plasma');
      }
      for (const rock of asteroids) if (rock.hp > 0 && inside(rock)) this.hitAsteroid(rock, damage);
    },

    resolveWaveBeam() {
      const run = this.run;
      const { ufo, player } = run;
      const beam = ufo.waveBeam;
      const wave = beam.wave;
      if (wave !== run.wave || this.state !== 'playing') {
        ufo.waveBeam = null;
        return;
      }
      if (!beam.shock) {
        for (const prior of run.carryWaves) this.spawnPendingTogether(prior);
        run.carryWaves.length = 0;
        this.spawnPendingTogether();
        run.hostile.length = 0;
        const x = player.x, y = player.y * .5;
        if (beam.ultra) {
          beam.left = .5;
          beam.shock = { x, y, radius: 0, limit: Math.hypot(Math.max(x, WIDTH - x), Math.max(y, HEIGHT - y)) };
        } else {
          ufo.blasts.push({ x, y, radius: Math.hypot(WIDTH, HEIGHT), life: .72, wave: true });
        }
      }
      const shock = beam.shock;
      if (shock) shock.radius = shock.limit * Math.min(1, 1 - beam.left / .5);
      const firstDrop = run.drops.length;
      for (let i = run.enemies.length - 1; i >= 0; i--) {
        const enemy = run.enemies[i];
        if (enemy.allied || enemy.bornWave > wave) continue;
        if (!shock || enemy.x < 0 || enemy.x > WIDTH || enemy.y < 0 || enemy.y > HEIGHT) {
          enemy.x = clamp(enemy.x, 90, WIDTH - 90);
          if (enemy.y < 75) enemy.y = 90 + (i * 73 % 170);
          enemy.y = Math.min(enemy.y, HEIGHT - 100);
        }
        if (shock && beam.left > epsilon && Math.hypot(enemy.x - shock.x, enemy.y - shock.y) > shock.radius) continue;
        this.removeEnemy(i, true);
      }
      if (!shock || beam.left <= epsilon) {
        ufo.waveBeam = null;
        if (beam.ultra && !(this.testing && this.skipShipCooldowns)) ufo.plasmaCooldown = 1;
      }
      if (wave === this.waveLimit) {
        for (let i = firstDrop; i < run.drops.length; i++) run.drops[i].waveBeamLoot = true;
      }
    },

    ultraSlowMotion() {
      const beam = this.run?.ufo?.waveBeam;
      return Boolean(beam?.ultra && !beam.shock && beam.left <= 7 + epsilon);
    },

    updateUfo(dt, beamDt = dt) {
      const run = this.run;
      if (!run.ufo) return;
      const { ufo } = run;
      for (const key of ['laserCooldown', 'shieldCooldown', 'tractorCooldown', 'plasmaCooldown']) {
        ufo[key] = Math.max(0, ufo[key] - dt);
      }
      if (ufo.blasts.length) ufo.blasts = ufo.blasts.filter(blast => (blast.life -= dt) > 0);
      if (ufo.waveBeam) {
        ufo.waveBeam.left -= beamDt;
        if (ufo.waveBeam.shock || ufo.waveBeam.left <= epsilon) this.resolveWaveBeam();
      }
      run.ufo.shieldRearm = Math.max(0, (run.ufo.shieldRearm ?? 0) - dt);
      run.ufo.shieldSinceFill = Math.min(30, (run.ufo.shieldSinceFill ?? 0) + dt);
      run.ufo.beamVisible = false;
      if (run.energy + epsilon < 100) run.ufo.laserEnabled = false;
      this.syncUfoHull();
    },

    ufoBeamX(index) {
      const { player, ufo } = this.run;
      const span = (ufo.beamCount - 1) * 16;
      // Shift the entire bank at screen edges so every beam stays distinct and playable.
      return clamp(player.x - span / 2, 8, WIDTH - 8 - span) + index * 16;
    },

    hitUfoBeam(x, halfWidth, damage) {
      const run = this.run;
      const { player } = run;
      for (let index = run.enemies.length - 1; index >= 0; index--) {
        const enemy = run.enemies[index];
        if (enemy.allied || enemy.y >= player.y || enemy.y < -enemy.size ||
            Math.abs(enemy.x - x) > halfWidth + enemy.size) continue;
        this.hitEnemy(index, damage, 'ufoBeam', enemy.x);
      }
      for (const rock of run.asteroids) {
        if (rock.y < player.y && Math.abs(rock.x - x) <= halfWidth + rock.size) this.hitAsteroid(rock, damage);
      }
    },

    fireUfoPrimary(dt) {
      const run = this.run;
      const { ufo, ship, player } = run;
      if (ufo.shield > 0 || ufo.waveBeam) return;
      const laser = ufo.laserEnabled && run.energy + epsilon >= 100;
      const spec = laser ? ship.ufo.beam : ship.ufo.shooter;
      const multiplier = this.ufoStatMultiplier();
      ufo.beamVisible = laser;
      if (laser) ufo.beamCount = this.primaryProjectileCount(this.upgradeEffects().barrels);
      ufo.fireIn -= dt;
      if (ufo.fireIn > epsilon) return;
      const interval = spec.interval * this.fireIntervalMultiplier() / ((laser ? 1 : multiplier) * this.snowflakeMultiplier());
      ufo.fireIn = Math.max(0, ufo.fireIn + interval);
      if (!laser) {
        const count = this.primaryProjectileCount(this.upgradeEffects().barrels);
        const damage = this.shotDamage();
        const pierceLimit = multiplier >= 1.6 ? 3 : multiplier >= 1.4 ? 2 : 1;
        for (let index = 0; index < count; index++) {
          const x = player.x + (index - (count - 1) / 2) * 16;
          run.shots.push({ x, y: player.y - 18, vx: 0, vy: -850, size: 8, ufoShot: 'bolt', damage, pierceLimit });
        }
        this.notify('fire');
      } else {
        const damage = this.shotDamage() * .5;
        for (let index = 0; index < ufo.beamCount; index++) {
          this.hitUfoBeam(this.ufoBeamX(index), 14, damage);
        }
      }
    }
  });

  Object.assign(AG, { createUfoState, tierForEnergy });
})();
