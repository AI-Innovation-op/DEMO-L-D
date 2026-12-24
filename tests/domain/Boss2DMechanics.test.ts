import { describe, it, expect } from 'vitest';
import { Boss2DMechanicsController } from '../../src/domain/combat/Boss2DMechanics';

describe('Boss2DMechanicsController (Acts II–V Unique Boss Identities)', () => {
  it('Act II Crucible Guardian triggers molten slag eruption and exposes chest valve for +50% damage', () => {
    const ctrl = new Boss2DMechanicsController();
    expect(ctrl.isCrucibleValveExposed()).toBe(false);

    const normalHit = ctrl.resolveHitOnBoss({
      bossId: 'guardian_crisol',
      baseDamage: 20,
      isHeavy: false
    });
    expect(normalHit.finalDamage).toBe(20);

    const step = ctrl.update(3500, 'guardian_crisol', true);
    expect(step.triggerCrucibleSlagEruption).toBe(true);
    expect(ctrl.isCrucibleValveExposed()).toBe(true);

    const exposedHit = ctrl.resolveHitOnBoss({
      bossId: 'guardian_crisol',
      baseDamage: 20,
      isHeavy: false
    });
    expect(exposedHit.finalDamage).toBe(30);
    expect(exposedHit.bonusCallout).toContain('VÁLVULA EXPUESTA');
  });

  it('Act III Captain Áureo Vane blocks frontal light hits until shattered by Heavy, Parry, or Silver Arrow', () => {
    const ctrl = new Boss2DMechanicsController();
    expect(ctrl.isVaneTowerShieldUp('capitan_aureo')).toBe(true);

    const blocked = ctrl.resolveHitOnBoss({
      bossId: 'capitan_aureo',
      baseDamage: 20,
      isHeavy: false
    });
    expect(blocked.shieldBlocked).toBe(true);
    expect(blocked.finalDamage).toBe(7);

    const shattered = ctrl.resolveHitOnBoss({
      bossId: 'capitan_aureo',
      baseDamage: 20,
      isHeavy: false,
      isSilverArrow: true
    });
    expect(shattered.shieldShatteredNow).toBe(true);
    expect(shattered.finalDamage).toBe(25);
    expect(ctrl.isVaneTowerShieldUp('capitan_aureo')).toBe(false);

    // Follow-up light hit while broken deals +35%
    const exposed = ctrl.resolveHitOnBoss({
      bossId: 'capitan_aureo',
      baseDamage: 20,
      isHeavy: false
    });
    expect(exposed.shieldBlocked).toBe(false);
    expect(exposed.finalDamage).toBe(27);

    // Shield recovers after 4800ms
    const tick = ctrl.update(4900, 'capitan_aureo', true);
    expect(tick.vaneShieldRestoredNow).toBe(true);
    expect(ctrl.isVaneTowerShieldUp('capitan_aureo')).toBe(true);
  });

  it('Act IV Rex Malphas astral decoy weakens per shattered Guilt Mirror and dispels at 3/3 mirrors', () => {
    const ctrl = new Boss2DMechanicsController();
    expect(ctrl.computeMalphasDecoyDamage(0, 20)).toBe(20);
    expect(ctrl.computeMalphasDecoyDamage(1, 20)).toBe(14);
    expect(ctrl.computeMalphasDecoyDamage(2, 20)).toBe(8);
    expect(ctrl.computeMalphasDecoyDamage(3, 20)).toBe(0);

    const truthHit = ctrl.resolveHitOnBoss({
      bossId: 'rex_malphas',
      baseDamage: 24,
      isHeavy: false,
      shatteredMirrorsCount: 3
    });
    expect(truthHit.finalDamage).toBe(30);
    expect(truthHit.bonusCallout).toContain('VERDAD SIN ESPEJOS');
  });

  it('Act V Astaroth pulls hero inward during Black Sun windup and takes +35% from Alba Gris', () => {
    const ctrl = new Boss2DMechanicsController();
    const pull = ctrl.computeAstarothGravityPull(200, 250, 400, 250, 500, true);
    expect(pull.pullDx).toBeGreaterThan(15);
    expect(Math.abs(pull.pullDy)).toBeLessThan(0.1);

    const albaHit = ctrl.resolveHitOnBoss({
      bossId: 'astaroth',
      baseDamage: 40,
      isHeavy: true,
      weaponId: 'alba_gris'
    });
    expect(albaHit.finalDamage).toBe(54);
    expect(albaHit.bonusCallout).toContain('ALBA GRIS');
  });
});
