import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VISUAL_PACK_BACKGROUNDS,
  VISUAL_PACK_SPRITESHEETS,
  getVisualPackAnimOrigin
} from '../../src/presentation/assets/VisualPackCatalog';

describe('Etapa 2 (Bloques C + D): 6 Fondos Panorámicos 1180x360 y 16 Props Interactivos', () => {
  const manifestPath = path.resolve(__dirname, '../../art/visuales-v2/manifest.json');
  const hasLocalManifest = fs.existsSync(manifestPath);
  const manifestAssets = hasLocalManifest
    ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
        assets: Array<{
          block: string;
          key: string;
          target: string;
          cell_width: number | null;
          cell_height: number | null;
          width: number;
          height: number;
          frames: number;
        }>;
      }).assets
    : [];

  const blockC = manifestAssets.filter(a => a.block === 'C');
  const blockD = manifestAssets.filter(a => a.block === 'D');

  it('deploys and registers all 6 panoramic 1180x360 backgrounds (Block C)', () => {
    expect(VISUAL_PACK_BACKGROUNDS.length).toBe(6);
    for (const entry of VISUAL_PACK_BACKGROUNDS) {
      const diskPath = path.resolve(__dirname, '../../public', entry.url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing background PNG: ${entry.url}`).toBe(true);
    }

    if (hasLocalManifest) {
      expect(blockC.length).toBe(6);
      for (const bg of blockC) {
        expect(bg.width).toBe(1180);
        expect(bg.height).toBe(360);
        const entry = VISUAL_PACK_BACKGROUNDS.find(b => b.id === bg.key);
        expect(entry, `Missing VISUAL_PACK_BACKGROUNDS entry for ${bg.key}`).toBeDefined();
        expect(entry!.url).toBe('/' + bg.target.replace(/^public\//, ''));
      }
    }
  });

  it('deploys and registers all 16 canonical interactive props (Block D)', () => {
    if (hasLocalManifest) {
      expect(blockD.length).toBe(16);
      for (const prop of blockD) {
        const deployedPath = path.resolve(__dirname, '../../', prop.target);
        expect(fs.existsSync(deployedPath), `Missing prop PNG: ${prop.target}`).toBe(true);

        const spec = VISUAL_PACK_SPRITESHEETS.find(s => s.id === prop.key);
        expect(spec, `Missing VISUAL_PACK_SPRITESHEETS entry for ${prop.key}`).toBeDefined();
        expect(spec!.frameWidth).toBe(prop.cell_width);
        expect(spec!.frameHeight).toBe(prop.cell_height);
        expect(spec!.frames).toBe(prop.frames);
        expect(spec!.url).toBe('/' + prop.target.replace(/^public\//, ''));
      }
    } else {
      const propSpecs = VISUAL_PACK_SPRITESHEETS.filter(s => s.url.startsWith('/assets/props/'));
      expect(propSpecs.length).toBeGreaterThanOrEqual(27);
    }
  });

  it('enforces exact non-looping state sub-ranges for Barn Slab, Illusion Mirrors, Narcotic Braziers, and Spike Traps', () => {
    // Burned Barn Slab: state-driven (0 closed, 1 relic_visible, 2 collected), never looped
    const slab = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'prop_burned_barn_slab');
    expect(slab?.frameRate).toBe(0);
    expect(slab?.repeat).toBe(0);
    expect(slab?.frames).toBe(3);

    // Venetian Guilt Mirror: 0..3 intact loop, 4..5 break one-shot, 5 persistent broken
    const mirror = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'prop_illusion_mirror');
    expect(mirror?.subAnimations).toEqual([
      { key: 'illusion_mirror_idle', start: 0, end: 3, frameRate: 8, repeat: -1 },
      { key: 'illusion_mirror_break', start: 4, end: 5, frameRate: 8, repeat: 0 }
    ]);
    expect(getVisualPackAnimOrigin('illusion_mirror_break')).toEqual([0.5, 0.964286]);

    // Narcotic Brazier Gold: 0..2 burning loop, frame 3 destroyed state
    const brazier = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'prop_narcotic_brazier_gold');
    expect(brazier?.subAnimations).toEqual([
      { key: 'narcotic_brazier_idle', start: 0, end: 2, frameRate: 10, repeat: -1 }
    ]);

    // Spike Trap: one-shot deployment (0 inactive / 1 warning / 2..3 deployed)
    const trap = VISUAL_PACK_SPRITESHEETS.find(s => s.id === 'prop_spike_trap');
    expect(trap?.repeat).toBe(0);
    expect(trap?.frames).toBe(4);
  });
});
