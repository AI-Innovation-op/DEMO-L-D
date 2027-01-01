import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CrossModeSaveBridge,
  map3DAreaToActNumber,
  mapActNumberTo3DChapter
} from '../../src/domain/save/CrossModeSaveBridge';
import { SessionStateStore } from '../../src/domain/save/SessionStateStore';
import { resolvePublicAssetUrl } from '../../src/infrastructure/assets/AssetPathResolver';

const ROOT = path.resolve(__dirname, '../..');

describe('Bloque 4 — Guardado Cruzado 2D ↔ 3D y Empaquetado Portable Release v1.0.0', () => {
  beforeEach(() => {
    CrossModeSaveBridge.clearAllProgress();
  });

  it('resolves public asset URLs portably across root, relative itch.io/desktop, and GitHub Pages subpaths', () => {
    expect(resolvePublicAssetUrl('/assets/audio/epic_walk_on_the_albion.mp3', '/')).toBe(
      '/assets/audio/epic_walk_on_the_albion.mp3'
    );
    expect(resolvePublicAssetUrl('/assets/audio/epic_walk_on_the_albion.mp3', './')).toBe(
      './assets/audio/epic_walk_on_the_albion.mp3'
    );
    expect(resolvePublicAssetUrl('/assets/characters/thomas_idle.png', '/DEMO-L-D/')).toBe(
      '/DEMO-L-D/assets/characters/thomas_idle.png'
    );
    expect(resolvePublicAssetUrl('https://cdn.example.com/a.png', './')).toBe('https://cdn.example.com/a.png');
    expect(resolvePublicAssetUrl('blob:http://localhost:3000/123', './')).toBe('blob:http://localhost:3000/123');
  });

  it('maps 3D areas & epilogue cleanly to canonical Acts 1..6 and chapters', () => {
    expect(map3DAreaToActNumber('surface', 'DAWN_CALM')).toBe(1);
    expect(map3DAreaToActNumber('belltower_summit')).toBe(2);
    expect(map3DAreaToActNumber('great_stone_bridge')).toBe(3);
    expect(map3DAreaToActNumber('londinium_citadel')).toBe(4);
    expect(map3DAreaToActNumber('inverted_cathedral')).toBe(5);
    expect(map3DAreaToActNumber('surface', 'FIRST_DAWN_EPILOGUE')).toBe(6);

    expect(mapActNumberTo3DChapter(1)).toBe(1);
    expect(mapActNumberTo3DChapter(2)).toBe(7);
    expect(mapActNumberTo3DChapter(3)).toBe(10);
    expect(mapActNumberTo3DChapter(4)).toBe(14);
    expect(mapActNumberTo3DChapter(5)).toBe(18);
    expect(mapActNumberTo3DChapter(6)).toBe(20);
  });

  it('synchronizes progress bidirectionally between 2D and 3D modes and supports unified JSON backup roundtrip', () => {
    // 1. Progress in 2D Act II as Khaterine unlocking Colmillo del Sauce
    const snap2D = CrossModeSaveBridge.syncProgressFrom2D({
      scenarioIndex: 2,
      leaderId: 'khaterine',
      unlockedWeaponIds: ['short_sword', 'lamento_oakhaven', 'colmillo_sauce'],
      activeArrowType: 'fire'
    });
    expect(snap2D.lastMode).toBe('2d');
    expect(snap2D.scenarioIndex).toBe(2);
    expect(snap2D.leaderId).toBe('khaterine');
    expect(snap2D.unlockedWeaponIds).toContain('colmillo_sauce');

    // 2. Continue in 3D reaching Act V Catedral Invertida & forging Alba Gris
    const snap3D = CrossModeSaveBridge.syncProgressFrom3D({
      area: 'inverted_cathedral',
      narrativePhase: 'MIDNIGHT_SIEGE',
      leaderId: 'thomas',
      currentChapterId: 20,
      unlockedWeaponIds: ['short_sword', 'alba_gris'],
      activeArrowType: 'silver'
    });
    expect(snap3D.lastMode).toBe('3d');
    expect(snap3D.scenarioIndex).toBe(5);
    expect(snap3D.leaderId).toBe('thomas');
    // Previously unlocked 2D weapons are preserved alongside 3D Alba Gris
    expect(snap3D.unlockedWeaponIds).toContain('colmillo_sauce');
    expect(snap3D.unlockedWeaponIds).toContain('alba_gris');

    // 3. SessionStateStore reflects 3D sync automatically
    const session = SessionStateStore.getInstance();
    expect(session.currentAct).toBe(5);
    expect(session.leaderId).toBe('thomas');
    expect(session.unlockedWeaponIds).toContain('alba_gris');

    // 4. Unified JSON export -> clear -> re-import roundtrip
    const backupJson = CrossModeSaveBridge.exportUnifiedBackupJson();
    expect(backupJson).toContain('"format": "litd_unified_backup_v1"');

    CrossModeSaveBridge.clearAllProgress();
    expect(CrossModeSaveBridge.readSnapshot()).toBeNull();

    expect(CrossModeSaveBridge.importUnifiedBackupJson(backupJson)).toBe(true);
    const restored = CrossModeSaveBridge.readSnapshot();
    expect(restored?.scenarioIndex).toBe(5);
    expect(restored?.unlockedWeaponIds).toContain('alba_gris');
    expect(restored?.unlockedWeaponIds).toContain('colmillo_sauce');
  });

  it('ships portable Vite release config, itch.io packager, GitHub Pages CI, favicon, and v1.0.0 manifest', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.version).toBe('1.0.0');
    expect(pkg.scripts['release:zip']).toContain('package-itch-release.ps1');

    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain("base: process.env.VITE_BASE_PATH || './'");

    expect(fs.existsSync(path.join(ROOT, 'public/favicon.svg'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/.nojekyll'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'scripts/package-itch-release.ps1'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, '.github/workflows/deploy-pages.yml'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'docs/GUIA_DE_LANZAMIENTO_Y_EMPAQUETADO.md'))).toBe(true);

    const loadingSrc = fs.readFileSync(path.join(ROOT, 'src/presentation/scenes/LoadingScene.ts'), 'utf8');
    expect(loadingSrc).toContain('this.load.image(key, resolvePublicAssetUrl(url))');

    const expSrc = fs.readFileSync(path.join(ROOT, 'src/presentation/three/Oakhaven3DExperience.ts'), 'utf8');
    expect(expSrc).toContain('resolvePublicAssetUrl(iconMap[item.id])');
    expect(expSrc).toContain('resolvePublicAssetUrl(skillIconMap[skill.id])');
    expect(expSrc).toContain('resolvePublicAssetUrl(concept.url)');
  });
});
