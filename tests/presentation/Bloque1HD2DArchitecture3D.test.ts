import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GothicMaterialLibrary3D,
  GothicSurfacePattern
} from '../../src/presentation/three/GothicMaterialLibrary3D';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Arquitectura 3D HD-2D Completa (Acto I Oakhaven, Sauce Negro y Actos II–V)', () => {
  it('registers all 15 HD-2D pixel-art architectural patterns across Acts I–V and gracefully handles headless environments', () => {
    const hd2dPatterns: GothicSurfacePattern[] = [
      // Act I Oakhaven, Old Oak & Crypts
      'hd2d_tudor_facade',
      'hd2d_slate_roof',
      'hd2d_leaded_window',
      'hd2d_cottage_door',
      'hd2d_cobblestone_street',
      'hd2d_mossy_stone',
      'hd2d_oak_bark',
      'hd2d_autumn_foliage',
      'hd2d_wood_planks',
      // Black Willow Forest & Acts II–V
      'hd2d_willow_forest_floor',
      'hd2d_willow_foliage',
      'hd2d_foundry_brick_bronze',
      'hd2d_bridge_ashlar_wet',
      'hd2d_londinium_gilded_marble',
      'hd2d_abyssal_cathedral_obsidian'
    ];

    for (const pattern of hd2dPatterns) {
      expect(GothicMaterialLibrary3D.isPixelArtPattern(pattern)).toBe(true);
      expect(() => GothicMaterialLibrary3D.getSurfaceTexture(pattern, 2, 2)).not.toThrow();
      expect(() => GothicMaterialLibrary3D.getHD2DTexture(pattern, 2, 2)).not.toThrow();
    }

    expect(GothicMaterialLibrary3D.isPixelArtPattern('gothic_stone')).toBe(false);
  });

  it('replaces flat dodecahedron Great Pyre, solid cemetery walls, and blocky houses in Act I with HD-2D textured architecture', () => {
    const expSrc = readRepoFile('src/presentation/three/Oakhaven3DExperience.ts');

    // Old flat orange dodecahedron blocking prop_great_pyre.png is completely removed
    expect(expSrc).not.toContain('new THREE.DodecahedronGeometry(1.2)');
    // Enlarged unobstructed animated pixel-art Great Pyre billboard + sculpted stone hearth
    expect(expSrc).toContain("id: 'landmark_great_pyre', x: 0, y: 2.28, z: -22, w: 4.5, h: 4.5");
    expect(expSrc).toContain('const emberBed = new THREE.Mesh(');

    // HD-2D Tudor cottages, slate roofs, leaded windows, doors, cobblestone street, mossy stone & Old Oak
    expect(expSrc).toContain("getHD2DTexture('hd2d_tudor_facade'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_slate_roof'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_leaded_window'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_cottage_door'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_cobblestone_street'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_mossy_stone'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_oak_bark'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_autumn_foliage'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_wood_planks'");

    // Open wrought-iron picket cemetery railings & sculpted Victorian glass lantern
    expect(expSrc).toContain('const buildWroughtIronFence =');
    expect(expSrc).toContain('const wickFlame = new THREE.Mesh(');
  });

  it('extends HD-2D textures and clears overlapping 3D geometry on Black Willow Forest and Acts II–V landmarks', () => {
    const expSrc = readRepoFile('src/presentation/three/Oakhaven3DExperience.ts');
    const archSrc = readRepoFile('src/presentation/three/GothicArchitectureBuilder3D.ts');

    // Black Willow Forest + Acts II–V HD-2D bindings in Oakhaven3DExperience & GothicArchitectureBuilder3D
    expect(expSrc).toContain("getHD2DTexture('hd2d_willow_forest_floor'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_willow_foliage'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_foundry_brick_bronze'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_bridge_ashlar_wet'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_londinium_gilded_marble'");
    expect(expSrc).toContain("getHD2DTexture('hd2d_abyssal_cathedral_obsidian'");

    expect(archSrc).toContain("getHD2DTexture('hd2d_foundry_brick_bronze'");
    expect(archSrc).toContain("getHD2DTexture('hd2d_bridge_ashlar_wet'");
    expect(archSrc).toContain("getHD2DTexture('hd2d_londinium_gilded_marble'");
    expect(archSrc).toContain("getHD2DTexture('hd2d_abyssal_cathedral_obsidian'");

    // Unobstructed Visual Pack v2 animated landmark coordinates (Astral Throne on dais, Communion Altar at z=-378)
    expect(expSrc).toContain("id: 'landmark_astral_throne', x: 0, y: 2.85, z: -336");
    expect(expSrc).toContain("computeWorldTerrainHeight('inverted_cathedral', 0, -378) + 1.55");
    expect(expSrc).toContain("z: -378");
  });

  it('upgrades stained_glass rose window and ships v1.0.0 showcase docs + desktop launcher', () => {
    const libSrc = readRepoFile('src/presentation/three/GothicMaterialLibrary3D.ts');
    expect(libSrc).toContain('Radial Gothic Cathedral Rose Window');
    expect(libSrc).toContain('NearestFilter');

    const readme = readRepoFile('README.md');
    expect(readme).toContain('The Light in the Darkness (v1.0.0)');
    expect(readme).toContain('Todos los derechos de autor reservados © Kevin');
    expect(readme).toContain('Epic Walk on the Albion');

    expect(fs.existsSync(path.join(ROOT, 'electron/main.cjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'docs/TEXTO_PAGINA_ITCH_IO.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'docs/FICHA_COMPOSICION_BSO_FALTANTE.md'))).toBe(true);
  });
});
