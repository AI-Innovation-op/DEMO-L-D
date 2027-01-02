import type Phaser from 'phaser';
import { i18n } from '../../domain/i18n/I18nService';

/**
 * Global Phaser ↔ JSON i18n bridge.
 *
 * Patches `Phaser.GameObjects.Text.prototype.setText` once so every 2D text
 * (title menus, HUD, dialogues, codex, inventory, cinematics, credits…) stores its
 * canonical Spanish source string and renders the active-locale translation
 * from `src/domain/i18n/translations.json`.
 *
 * On locale change, `retranslateAllPhaserTexts()` re-renders every live Text object
 * across all scenes (including nested Containers) without restarting gameplay.
 */

const SOURCE_KEY = '__i18nSource';

type TextWithSource = Phaser.GameObjects.Text & { [SOURCE_KEY]?: string };
type SetTextFn = (this: Phaser.GameObjects.Text, value: string | string[]) => Phaser.GameObjects.Text;

let originalSetText: SetTextFn | null = null;

export function installPhaserI18nBridge(phaserNamespace: typeof Phaser): void {
  if (originalSetText) return;

  const proto = phaserNamespace.GameObjects.Text.prototype as unknown as { setText: SetTextFn };
  originalSetText = proto.setText;
  const baseSetText = originalSetText;

  proto.setText = function (this: Phaser.GameObjects.Text, value: string | string[]): Phaser.GameObjects.Text {
    const raw = Array.isArray(value) ? value.join('\n') : value;
    const source = raw === undefined || raw === null ? '' : String(raw);
    (this as TextWithSource)[SOURCE_KEY] = source;
    return baseSetText.call(this, i18n.tr(source));
  };
}

export function getPhaserTextSource(text: Phaser.GameObjects.Text): string | undefined {
  return (text as TextWithSource)[SOURCE_KEY];
}

function retranslateGameObject(obj: Phaser.GameObjects.GameObject): void {
  const candidate = obj as unknown as TextWithSource & { list?: Phaser.GameObjects.GameObject[] };
  if (candidate.type === 'Text' && typeof candidate[SOURCE_KEY] === 'string' && originalSetText) {
    originalSetText.call(candidate, i18n.tr(candidate[SOURCE_KEY] as string));
  }
  if (Array.isArray(candidate.list)) {
    candidate.list.forEach(child => retranslateGameObject(child));
  }
}

export function retranslateAllPhaserTexts(game: Phaser.Game | null): number {
  if (!game || !originalSetText) return 0;
  let scenesVisited = 0;
  game.scene.getScenes(false).forEach(scene => {
    const displayList = scene.sys?.displayList;
    if (!displayList) return;
    scenesVisited++;
    displayList.list.forEach(obj => retranslateGameObject(obj));
  });
  return scenesVisited;
}
