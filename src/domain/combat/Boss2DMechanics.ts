/**
 * Pure domain controller for unique 2D Boss Combat Mechanics across Acts II – V:
 * - Act II (`guardian_crisol`): Molten Slag Eruption + Exposed Furnace Valve (+50% vulnerability window)
 * - Act III (`capitan_aureo`): Monumental Tower Shield Guard (blocks 65% frontal light hits until shattered by Heavy/Parry/Thrown/Silver Arrow -> +35% damage while broken)
 * - Act IV (`rex_malphas`): Astral *Ley del Deseo* Decoys weakened/nullified by shattering the 3 Venetian Guilt Mirrors (+25% truth vulnerability at 3/3 mirrors)
 * - Act V (`astaroth`): Eclipsed Black Sun Gravitational Pull + *Alba Gris* Bisected Dawn bonus (+35% damage)
 */
export interface BossHitContext2D {
  bossId: string;
  baseDamage: number;
  isHeavy: boolean;
  isComboFinisher?: boolean;
  isSilverArrow?: boolean;
  weaponId?: string;
  shatteredMirrorsCount?: number;
}

export interface BossHitResolution2D {
  finalDamage: number;
  shieldBlocked: boolean;
  shieldShatteredNow: boolean;
  bonusCallout?: string;
  calloutColor?: string;
}

export class Boss2DMechanicsController {
  // Act II: Crucible Guardian
  private slagCooldownMs: number = 3400;
  private valveExposedRemainingMs: number = 0;

  // Act III: Captain Áureo Vane
  private vaneShieldBrokenRemainingMs: number = 0;

  // Act IV: Rex Malphas
  private malphasWarpCooldownMs: number = 4200;

  public resetForAct(_scenarioIndex: number): void {
    this.slagCooldownMs = 3400;
    this.valveExposedRemainingMs = 0;
    this.vaneShieldBrokenRemainingMs = 0;
    this.malphasWarpCooldownMs = 4200;
  }

  public update(deltaMs: number, bossId?: string, isBossAlive: boolean = true): {
    triggerCrucibleSlagEruption: boolean;
    triggerMalphasAstralDecoy: boolean;
    vaneShieldRestoredNow: boolean;
  } {
    if (!bossId || !isBossAlive || deltaMs <= 0) {
      return {
        triggerCrucibleSlagEruption: false,
        triggerMalphasAstralDecoy: false,
        vaneShieldRestoredNow: false
      };
    }

    let triggerCrucibleSlagEruption = false;
    let triggerMalphasAstralDecoy = false;
    let vaneShieldRestoredNow = false;

    if (this.valveExposedRemainingMs > 0) {
      this.valveExposedRemainingMs = Math.max(0, this.valveExposedRemainingMs - deltaMs);
    }

    if (this.vaneShieldBrokenRemainingMs > 0) {
      this.vaneShieldBrokenRemainingMs = Math.max(0, this.vaneShieldBrokenRemainingMs - deltaMs);
      if (this.vaneShieldBrokenRemainingMs === 0 && bossId === 'capitan_aureo') {
        vaneShieldRestoredNow = true;
      }
    }

    if (bossId === 'guardian_crisol') {
      this.slagCooldownMs -= deltaMs;
      if (this.slagCooldownMs <= 0) {
        this.slagCooldownMs = 5200;
        this.valveExposedRemainingMs = 2400;
        triggerCrucibleSlagEruption = true;
      }
    } else if (bossId === 'rex_malphas') {
      this.malphasWarpCooldownMs -= deltaMs;
      if (this.malphasWarpCooldownMs <= 0) {
        this.malphasWarpCooldownMs = 5000;
        triggerMalphasAstralDecoy = true;
      }
    }

    return {
      triggerCrucibleSlagEruption,
      triggerMalphasAstralDecoy,
      vaneShieldRestoredNow
    };
  }

  public exposeCrucibleValve(durationMs: number = 2800): void {
    this.valveExposedRemainingMs = Math.max(this.valveExposedRemainingMs, durationMs);
  }

  public isCrucibleValveExposed(): boolean {
    return this.valveExposedRemainingMs > 0;
  }

  public breakVaneTowerShield(durationMs: number = 4800): boolean {
    const wasIntact = this.vaneShieldBrokenRemainingMs <= 0;
    this.vaneShieldBrokenRemainingMs = Math.max(this.vaneShieldBrokenRemainingMs, durationMs);
    return wasIntact;
  }

  public isVaneTowerShieldUp(bossId?: string): boolean {
    return bossId === 'capitan_aureo' && this.vaneShieldBrokenRemainingMs <= 0;
  }

  /**
   * Computes astral decoy detonation damage for Rex Malphas based on shattered Venetian Guilt Mirrors (0..3).
   * At 3/3 shattered mirrors, illusions are completely dispelled (0 damage).
   */
  public computeMalphasDecoyDamage(shatteredMirrorsCount: number, baseDamage: number = 18): number {
    const clamped = Math.max(0, Math.min(3, shatteredMirrorsCount));
    if (clamped >= 3) return 0;
    const factor = 1 - clamped * 0.3;
    return Math.max(4, Math.round(baseDamage * factor));
  }

  /**
   * Computes horizontal & vertical inward gravitational pull vector toward Astaroth's Black Sun core.
   */
  public computeAstarothGravityPull(
    playerX: number,
    playerY: number,
    bossX: number,
    bossY: number,
    deltaMs: number,
    isActivePull: boolean
  ): { pullDx: number; pullDy: number } {
    if (!isActivePull || deltaMs <= 0) {
      return { pullDx: 0, pullDy: 0 };
    }
    const dx = bossX - playerX;
    const dy = bossY - playerY;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 360) {
      return { pullDx: 0, pullDy: 0 };
    }
    const pullSpeed = 42 * (deltaMs / 1000);
    return {
      pullDx: (dx / dist) * pullSpeed,
      pullDy: (dy / dist) * pullSpeed * 0.55
    };
  }

  /**
   * Resolves boss-specific incoming hit modifiers across Acts II – V.
   */
  public resolveHitOnBoss(ctx: BossHitContext2D): BossHitResolution2D {
    const base = Math.max(1, Math.round(ctx.baseDamage));

    // Act II: Crucible Guardian (+50% damage while chest furnace valve is exposed)
    if (ctx.bossId === 'guardian_crisol') {
      if (this.valveExposedRemainingMs > 0) {
        return {
          finalDamage: Math.round(base * 1.5),
          shieldBlocked: false,
          shieldShatteredNow: false,
          bonusCallout: '✦ ¡VÁLVULA EXPUESTA! +50%',
          calloutColor: '#ffaa44'
        };
      }
      return { finalDamage: base, shieldBlocked: false, shieldShatteredNow: false };
    }

    // Act III: Captain Áureo Vane (Tower Shield blocks light hits unless shattered)
    if (ctx.bossId === 'capitan_aureo') {
      const canShatter = Boolean(ctx.isHeavy || ctx.isComboFinisher || ctx.isSilverArrow);
      if (this.vaneShieldBrokenRemainingMs <= 0) {
        if (canShatter) {
          this.breakVaneTowerShield(4800);
          return {
            finalDamage: Math.round(base * 1.25),
            shieldBlocked: false,
            shieldShatteredNow: true,
            bonusCallout: '✦ ¡ESCUDO DE TORRE QUEBRADO!',
            calloutColor: '#ffd700'
          };
        }
        return {
          finalDamage: Math.max(2, Math.round(base * 0.35)),
          shieldBlocked: true,
          shieldShatteredNow: false,
          bonusCallout: '▸ ESCUDO SOLAR [USA K / PARRY / PLATA]',
          calloutColor: '#ffe082'
        };
      }
      // Shield currently broken -> +35% exposed damage
      return {
        finalDamage: Math.round(base * 1.35),
        shieldBlocked: false,
        shieldShatteredNow: false
      };
    }

    // Act IV: Rex Malphas (+25% truth damage once all 3 Venetian Guilt Mirrors are shattered)
    if (ctx.bossId === 'rex_malphas') {
      if ((ctx.shatteredMirrorsCount ?? 0) >= 3) {
        return {
          finalDamage: Math.round(base * 1.25),
          shieldBlocked: false,
          shieldShatteredNow: false,
          bonusCallout: '✦ VERDAD SIN ESPEJOS +25%',
          calloutColor: '#e8b0ff'
        };
      }
      return { finalDamage: base, shieldBlocked: false, shieldShatteredNow: false };
    }

    // Act V: Astaroth (+35% Bisected Dawn damage when struck by Alba Gris)
    if (ctx.bossId === 'astaroth' && ctx.weaponId === 'alba_gris') {
      return {
        finalDamage: Math.round(base * 1.35),
        shieldBlocked: false,
        shieldShatteredNow: false,
        bonusCallout: '✦ ¡CORTE DE ALBA GRIS!',
        calloutColor: '#fff3a8'
      };
    }

    return { finalDamage: base, shieldBlocked: false, shieldShatteredNow: false };
  }
}
