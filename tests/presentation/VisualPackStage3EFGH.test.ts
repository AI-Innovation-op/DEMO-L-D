import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VISUAL_PACK_BACKGROUNDS,
  VISUAL_PACK_ICONS,
  VISUAL_PACK_LOADING_SCREENS,
  VISUAL_PACK_PORTRAITS,
  VISUAL_PACK_SPRITESHEETS,
  resolveArrowIconKey2D,
  resolveBossPortraitKey2D,
  resolveWeaponIconKey2D
} from '../../src/presentation/assets/VisualPackCatalog';
import { applyHybridPixelArtFilterPolicy } from '../../src/presentation/ui/CrispTextPipeline';

describe('Etapa 3 (Bloques E, F, G, H) & Verificación Integral de los 115 Activos Visuales v2', () => {
  const manifestPath = path.resolve(__dirname, '../../art/visuales-v2/manifest.json');
  const hasLocalManifest = fs.existsSync(manifestPath);
  const manifestAssets = hasLocalManifest
    ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
        assets: Array<{
          block: string;
          key: string;
          target: string;
          sha256: string;
          cell_width: number | null;
          cell_height: number | null;
          width: number;
          height: number;
          frames: number;
          filter: 'NEAREST' | 'LINEAR';
        }>;
      }).assets
    : [];

  it('verifies all deployed catalog PNGs exist on disk (and exact 115/115 SHA-256 integrity when manifest is present)', () => {
    for (const p of VISUAL_PACK_PORTRAITS) {
      expect(fs.existsSync(path.resolve(__dirname, '../../public', p.url.replace(/^\//, ''))), `Missing ${p.url}`).toBe(true);
    }
    for (const ic of VISUAL_PACK_ICONS) {
      expect(fs.existsSync(path.resolve(__dirname, '../../public', ic.url.replace(/^\//, ''))), `Missing ${ic.url}`).toBe(true);
    }
    for (const ld of VISUAL_PACK_LOADING_SCREENS) {
      expect(fs.existsSync(path.resolve(__dirname, '../../public', ld.url.replace(/^\//, ''))), `Missing ${ld.url}`).toBe(true);
    }

    if (hasLocalManifest) {
      expect(manifestAssets.length).toBe(115);
      for (const asset of manifestAssets) {
        const deployedPath = path.resolve(__dirname, '../../', asset.target);
        expect(fs.existsSync(deployedPath), `Missing deployed PNG: ${asset.target}`).toBe(true);
        const hash = crypto.createHash('sha256').update(fs.readFileSync(deployedPath)).digest('hex');
        expect(hash, `SHA-256 mismatch on ${asset.target}`).toBe(asset.sha256);
      }
    }
  });

  it('registers all 11 Block E portraits (256x256), 16 Block F icons (32x32), 8 Block G VFX sheets, and 6 Block H 1280x720 screens', () => {
    expect(VISUAL_PACK_PORTRAITS.length).toBe(16);
    expect(VISUAL_PACK_ICONS.length).toBe(30);
    expect(VISUAL_PACK_LOADING_SCREENS.filter(x => x.manifestKey).length).toBe(6);

    if (hasLocalManifest) {
      const blockE = manifestAssets.filter(a => a.block === 'E');
      const blockF = manifestAssets.filter(a => a.block === 'F');
      const blockG = manifestAssets.filter(a => a.block === 'G');
      const blockH = manifestAssets.filter(a => a.block === 'H');

      expect(blockE.length).toBe(11);
      expect(blockF.length).toBe(16);
      expect(blockG.length).toBe(8);
      expect(blockH.length).toBe(6);

      for (const p of blockE) {
        expect(VISUAL_PACK_PORTRAITS.some(x => x.id === p.key)).toBe(true);
      }
      for (const ic of blockF) {
        expect(VISUAL_PACK_ICONS.some(x => x.id === ic.key)).toBe(true);
      }
      for (const fx of blockG) {
        const spec = VISUAL_PACK_SPRITESHEETS.find(s => s.id === fx.key);
        expect(spec, `Missing VFX spritesheet ${fx.key}`).toBeDefined();
        expect(spec!.frameWidth).toBe(fx.cell_width);
        expect(spec!.frameHeight).toBe(fx.cell_height);
        expect(spec!.frames).toBe(fx.frames);
      }
      for (const ld of blockH) {
        expect(VISUAL_PACK_LOADING_SCREENS.some(x => x.manifestKey === ld.key)).toBe(true);
      }
    }
  });

  it('maps all 6 canonical weapons, 3 elemental arrows, and 5 bosses (+ Morwenna Phase 2) to dedicated icons and portraits', () => {
    expect(resolveWeaponIconKey2D('short_sword')).toBe('icon_weapon_short_sword');
    expect(resolveWeaponIconKey2D('lamento_oakhaven')).toBe('icon_oakhaven_lament');
    expect(resolveWeaponIconKey2D('colmillo_sauce')).toBe('icon_willow_fang_daggers');
    expect(resolveWeaponIconKey2D('falso_veredicto')).toBe('icon_false_verdict');
    expect(resolveWeaponIconKey2D('espejismo_oro')).toBe('icon_shattered_crown');
    expect(resolveWeaponIconKey2D('alba_gris')).toBe('icon_dawn_grey_sword');

    expect(resolveArrowIconKey2D('abyssal')).toBe('icon_arrow_abyssal');
    expect(resolveArrowIconKey2D('fire')).toBe('icon_arrow_fire');
    expect(resolveArrowIconKey2D('silver')).toBe('icon_arrow_silver');

    expect(resolveBossPortraitKey2D('madre_morwenna', false)).toBe('portrait_morwenna');
    expect(resolveBossPortraitKey2D('madre_morwenna', true)).toBe('portrait_morwenna_phase2');
    expect(resolveBossPortraitKey2D('guardian_crisol')).toBe('portrait_crucible_guardian');
    expect(resolveBossPortraitKey2D('capitan_aureo')).toBe('portrait_captain_vane');
    expect(resolveBossPortraitKey2D('rex_malphas')).toBe('portrait_malphas');
    expect(resolveBossPortraitKey2D('astaroth')).toBe('portrait_astaroth');
  });

  it('applies LINEAR filtering to all 6 Block H 1280x720 loading screens and NEAREST to pixel-art backgrounds/icons/portraits', () => {
    const appliedFilters = new Map<string, number>();
    const keys = [
      ...VISUAL_PACK_LOADING_SCREENS.map(x => x.id),
      ...VISUAL_PACK_BACKGROUNDS.map(x => x.id),
      'portrait_shalem_lion',
      'icon_dawn_grey_sword',
      'fx_alba_gris_bisect'
    ];
    const mockTextures = {
      getTextureKeys: () => keys,
      get: (k: string) => ({
        key: k,
        setFilter: (mode: number) => appliedFilters.set(k, mode)
      }),
      on: () => undefined
    };

    applyHybridPixelArtFilterPolicy(mockTextures as never);

    // FilterMode: LINEAR = 0, NEAREST = 1
    expect(appliedFilters.get('loading_belltower_crucible')).toBe(0);
    expect(appliedFilters.get('loading_inverted_cathedral')).toBe(0);
    expect(appliedFilters.get('loading_first_dawn_oakhaven')).toBe(0);
    expect(appliedFilters.get('loading_eclipse_ash')).toBe(0);
    expect(appliedFilters.get('loading_san_jude_crypts')).toBe(0);
    expect(appliedFilters.get('loading_black_willow_forest')).toBe(0);

    expect(appliedFilters.get('bg_oakhaven')).toBe(1);
    expect(appliedFilters.get('bg_oakhaven_dawn')).toBe(1);
    expect(appliedFilters.get('portrait_shalem_lion')).toBe(1);
    expect(appliedFilters.get('icon_dawn_grey_sword')).toBe(1);
    expect(appliedFilters.get('fx_alba_gris_bisect')).toBe(1);
  });
});
