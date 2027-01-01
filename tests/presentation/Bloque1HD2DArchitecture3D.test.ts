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

describe('Bloque 1 — Arquitectura 3D HD-2D (Casas Tudor, Gran Pira, Farolas y Rejas Góticas)', () => {
  it('registers all 9 HD-2D pixel-art architectural patterns and gracefully handles headless environments', () => {
    const hd2dPatterns: GothicSurfacePattern[] = [
      'hd2d_tudor_facade',
      'hd2d_slate_roof',
      'hd2d_leaded_window',
      'hd2d_cottage_door',
      'hd2d_cobblestone_street',
      'hd2d_mossy_stone',
      'hd2d_oak_bark',
      'hd2d_autumn_foliage',
      'hd2d_wood_planks'
    ];

    for (const pattern of hd2dPatterns) {
      expect(GothicMaterialLibrary3D.isPixelArtPattern(pattern)).toBe(true);
      expect(() => GothicMaterialLibrary3D.getSurfaceTexture(pattern, 2, 2)).not.toThrow();
    }

    expect(GothicMaterialLibrary3D.isPixelArtPattern('gothic_stone')).toBe(false);
  });

  it('replaces flat dodecahedron Great Pyre, solid cemetery walls, and blocky houses with HD-2D textured architecture', () => {
    const expSrc = readRepoFile('src/presentation/three/Oakhaven3DExperience.ts');

    // Old flat orange dodecahedron blocking prop_great_pyre.png is completely removed
    expect(expSrc).not.toContain('new THREE.DodecahedronGeometry(1.2)');
    // Enlarged unobstructed animated pixel-art Great Pyre billboard + sculpted stone hearth & charred logs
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

  it('upgrades stained_glass rose window in GothicMaterialLibrary3D to radial Gothic petals', () => {
    const libSrc = readRepoFile('src/presentation/three/GothicMaterialLibrary3D.ts');
    expect(libSrc).toContain('Radial Gothic Cathedral Rose Window');
    expect(libSrc).toContain('NearestFilter');
  });
});
