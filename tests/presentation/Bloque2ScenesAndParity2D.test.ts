import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Bloque 2 — Créditos Finales, Escenas Secundarias v2 y Paridad Fina 2D', () => {
  it('registers FinalCreditsScene in main.ts and routes Epilogue ending into it', () => {
    const mainSrc = readRepoFile('src/main.ts');
    const cinematicSrc = readRepoFile('src/presentation/scenes/CinematicScene.ts');
    const creditsSrc = readRepoFile('src/presentation/scenes/FinalCreditsScene.ts');

    expect(mainSrc).toContain("import { FinalCreditsScene } from './presentation/scenes/FinalCreditsScene'");
    expect(mainSrc).toContain('FinalCreditsScene');
    expect(cinematicSrc).toContain("this.scene.start('FinalCreditsScene'");
    expect(creditsSrc).toContain("super('FinalCreditsScene')");
    expect(creditsSrc).toContain('loading_first_dawn_oakhaven');
    expect(creditsSrc).toContain('CANONICAL_CAST_SPOTLIGHTS');
    expect(creditsSrc).toContain('resolveWeaponIconKey2D');
  });

  it('updates TitleScene Continue modal with Block H HD illustrations and Scenario 6 Epilogue', () => {
    const titleSrc = readRepoFile('src/presentation/scenes/TitleScene.ts');

    expect(titleSrc).toContain("6: 'Epílogo · Primer Amanecer'");
    expect(titleSrc).toContain("tag: 'EPÍLOGO'");
    expect(titleSrc).toContain("image: 'loading_belltower_crucible'");
    expect(titleSrc).toContain("image: 'loading_inverted_cathedral'");
    expect(titleSrc).toContain("image: 'loading_first_dawn_oakhaven'");
    expect(titleSrc).not.toContain("image: 'loading_concept_art'");
    expect(titleSrc).not.toContain("image: 'loading_shalem_wall'");
    expect(titleSrc).toContain("this.scene.start('FinalCreditsScene'");
  });

  it('modernizes InventoryScene, ShalemMinigameScene, and StoryIntroScene with Visual Pack v2 icons & frames', () => {
    const invSrc = readRepoFile('src/presentation/scenes/InventoryScene.ts');
    const shalemSrc = readRepoFile('src/presentation/scenes/ShalemMinigameScene.ts');
    const introSrc = readRepoFile('src/presentation/scenes/StoryIntroScene.ts');

    expect(invSrc).toContain('resolveWeaponIconKey2D');
    expect(invSrc).toContain('resolveArrowIconKey2D');
    expect(invSrc).toContain('icon_jude_rosary');
    expect(invSrc).toContain('icon_prophecy_tablet');
    expect(invSrc).toContain('drawGothicOrnamentFrame');

    expect(shalemSrc).toContain('portrait_shalem');
    expect(shalemSrc).toContain('resolveWeaponIconKey2D');
    expect(shalemSrc).toContain('drawGothicOrnamentFrame');

    expect(introSrc).toContain('loading_black_willow_forest');
    expect(introSrc).toContain('loading_belltower_crucible');
    expect(introSrc).toContain('loading_inverted_cathedral');
    expect(introSrc).toContain('drawGothicOrnamentFrame');
  });

  it('adds interactive Elowen Cauldron, Act I Crypt/Willow sub-incursions, and unobstructed finisher flash', () => {
    const gameSrc = readRepoFile('src/presentation/scenes/GameScene.ts');
    const hudSrc = readRepoFile('src/presentation/scenes/HUDScene.ts');

    expect(gameSrc).toContain('interactWithElowenCauldron2D');
    expect(gameSrc).toContain("enterAct1SubZone2D('san_jude_crypts')");
    expect(gameSrc).toContain("enterAct1SubZone2D('black_willow_forest')");
    expect(gameSrc).toContain('loading_san_jude_crypts');
    expect(gameSrc).toContain('loading_black_willow_forest');
    expect(gameSrc).toContain('prop_great_black_willow');

    // Finisher flash no longer blinds the center of the screen at alpha 0.65 / y=180
    expect(hudSrc).toContain('this.cinematicOverlay.setAlpha(0.16)');
    expect(hudSrc).toContain('this.cinematicTopBar');
    expect(hudSrc).toContain('this.cinematicBottomBar');
    expect(hudSrc).not.toContain('this.cinematicOverlay.setAlpha(0.65)');
  });
});
