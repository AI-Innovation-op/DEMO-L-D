import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VISUAL_PACK_SPRITESHEETS,
  getVisualPackAnimOrigin
} from '../../src/presentation/assets/VisualPackCatalog';
import { Enemy } from '../../src/domain/enemy/Enemy';
import { Vector2 } from '../../src/domain/shared/Vector2';

describe('Etapa 1 (Bloques A + B): 52 Hojas de Jefes, Subjefes, Héroes y Aliados', () => {
  const manifestPath = path.resolve(__dirname, '../../art/visuales-v2/manifest.json');
  const hasLocalManifest = fs.existsSync(manifestPath);
  const stage1Assets = hasLocalManifest
    ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
        assets: Array<{
          block: string;
          key: string;
          target: string;
          cell_width: number;
          cell_height: number;
          frames: number;
          fps: number;
          loop: boolean;
          origin: [number, number];
        }>;
      }).assets.filter(a => a.block === 'A' || a.block === 'B')
    : [];

  it('registers and deploys all 52 PNG sheets from Blocks A (36) and B (16) in public/assets/', () => {
    for (const spec of VISUAL_PACK_SPRITESHEETS) {
      const diskPath = path.resolve(__dirname, '../../public', spec.url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing spritesheet on disk: ${spec.url}`).toBe(true);
    }

    if (hasLocalManifest) {
      expect(stage1Assets.length).toBe(52);
      for (const asset of stage1Assets) {
        const deployedPath = path.resolve(__dirname, '../../', asset.target);
        expect(fs.existsSync(deployedPath), `Missing deployed PNG: ${asset.target}`).toBe(true);

        const spec = VISUAL_PACK_SPRITESHEETS.find(s => s.id === asset.key);
        expect(spec, `Missing VISUAL_PACK_SPRITESHEETS entry for ${asset.key}`).toBeDefined();
        expect(spec!.frameWidth).toBe(asset.cell_width);
        expect(spec!.frameHeight).toBe(asset.cell_height);
        expect(spec!.frames).toBe(asset.frames);
        expect(spec!.url).toBe('/' + asset.target.replace(/^public\//, ''));
      }
    }
  });

  it('enforces exact non-looping state sub-ranges for Inquisitor, Astaroth Dawn Birth, and Vane Shield Break', () => {
    const inquisitorStunDeath = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'inquisitor_stun_death');
    expect(inquisitorStunDeath?.subAnimations).toEqual([
      { key: 'inquisitor_stun', start: 0, end: 1, frameRate: 10, repeat: 0 },
      { key: 'inquisitor_death', start: 2, end: 5, frameRate: 10, repeat: 0 }
    ]);

    const astarothDawn = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'astaroth_dawn_birth');
    expect(astarothDawn?.subAnimations).toEqual([
      { key: 'astaroth_dawn_birth', start: 0, end: 5, frameRate: 8, repeat: 0 },
      { key: 'astaroth_dawn_pulse', start: 4, end: 5, frameRate: 8, repeat: -1 }
    ]);

    const vaneBreak = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'captain_vane_shield_break_stun');
    expect(vaneBreak?.repeat).toBe(0);
    expect(vaneBreak?.frames).toBe(5);
  });

  it('locks foot-pivot origins across multi-size transitions (Khaterine 64->96 and Martín 48->64)', () => {
    const khatIdle = getVisualPackAnimOrigin('khaterine_idle')!;
    const khatVortex = getVisualPackAnimOrigin('khaterine_echo_vortex')!;
    expect(khatIdle).toEqual([0.5, 0.9375]);
    expect(khatVortex).toEqual([0.5, 0.958333]);
    // Both leave exact 4px bottom margin below feet: 64*(1-0.9375) == 4 and 96*(1-0.958333) == 4
    expect(Math.round(64 * (1 - khatIdle[1]))).toBe(4);
    expect(Math.round(96 * (1 - khatVortex[1]))).toBe(4);

    const martinPrisoner = getVisualPackAnimOrigin('npc_martin_prisoner')!;
    const martinAttack = getVisualPackAnimOrigin('npc_martin_attack')!;
    expect(Math.round(48 * (1 - martinPrisoner[1]))).toBe(4);
    expect(Math.round(64 * (1 - martinAttack[1]))).toBe(4);

    // Sub-animation keys also inherit parent sheet origin
    expect(getVisualPackAnimOrigin('inquisitor_stun')).toEqual([0.5, 0.958333]);
    expect(getVisualPackAnimOrigin('inquisitor_death')).toEqual([0.5, 0.958333]);
    expect(getVisualPackAnimOrigin('astaroth_dawn_pulse')).toEqual([0.5, 0.925]);
  });

  it('creates canonical Hollow Inquisitor and Root Prowler 2D enemy entities', () => {
    const inq = Enemy.createHollowInquisitor('inquisitor_1', new Vector2(450, 280));
    expect(inq.type).toBe('pyre_inquisitor');
    expect(inq.maxHealth).toBeGreaterThanOrEqual(200);

    const prowler = Enemy.createRootProwler('root_prowler_1', new Vector2(465, 282));
    expect(prowler.type).toBe('root_prowler');
    expect(prowler.speed).toBeGreaterThan(100);
  });
});
