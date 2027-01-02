import { CharacterId } from '../character/CharacterEnums';
import { ArrowType2D } from '../combat/Combat2DFluidity';
import { SAVE_KEY_V1, SessionStateStore } from './SessionStateStore';
import { GameSaveManager } from '../../infrastructure/storage/GameSaveManager';
import { i18n, SupportedLocale } from '../i18n/I18nService';

export const CROSS_MODE_SYNC_KEY = 'litd_cross_mode_sync_v1';
export const LIGHTWEIGHT_CHECKPOINT_KEY = 'litd_checkpoint';

export interface CrossModeProgressSnapshot {
  readonly version: 1;
  readonly lastMode: '2d' | '3d';
  readonly scenarioIndex: number; // 1..6 (6 = First Dawn Epilogue)
  readonly leaderId: CharacterId;
  readonly unlockedWeaponIds: string[];
  readonly activeArrowType: ArrowType2D;
  readonly currentChapterId: number;
  readonly timestamp: number;
}

export interface UnifiedBackupBundle {
  readonly format: 'litd_unified_backup_v1';
  readonly appVersion: string;
  readonly exportedAt: string;
  readonly locale?: SupportedLocale;
  readonly crossMode: CrossModeProgressSnapshot | null;
  readonly checkpoint: { characterId: string; scenarioIndex: number; timestamp: number } | null;
  readonly save2D: unknown | null;
  readonly save3D: unknown | null;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, val: string): void;
  removeItem(key: string): void;
}

const memoryFallback = new Map<string, string>();

function getSafeStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing or Node fallback
  }
  return {
    getItem: (k: string) => memoryFallback.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryFallback.set(k, v);
    },
    removeItem: (k: string) => {
      memoryFallback.delete(k);
    }
  };
}

export function map3DAreaToActNumber(area: string, narrativePhase?: string): number {
  if (narrativePhase === 'FIRST_DAWN_EPILOGUE') return 6;
  switch (area) {
    case 'belltower_summit':
      return 2;
    case 'great_stone_bridge':
      return 3;
    case 'londinium_citadel':
      return 4;
    case 'inverted_cathedral':
      return 5;
    default:
      return 1;
  }
}

export function mapActNumberTo3DChapter(act: number): number {
  switch (act) {
    case 2:
      return 7;
    case 3:
      return 10;
    case 4:
      return 14;
    case 5:
      return 18;
    case 6:
      return 20;
    default:
      return 1;
  }
}

function normalizeArrowType(raw: unknown): ArrowType2D {
  if (raw === 'fire' || raw === 'silver') return raw;
  return 'abyssal';
}

function clampAct(act: number): number {
  if (!Number.isFinite(act)) return 1;
  return Math.max(1, Math.min(6, Math.round(act)));
}

/**
 * Unifies 2D (Phaser `SessionStateStore` + `litd_checkpoint`) and 3D (Three.js `GameSaveManager`)
 * progression so switching modes or continuing from `TitleScene` always preserves the latest Act,
 * active leader (Thomas / Khaterine), unlocked canonical arsenal, and JSON export/import backups.
 */
export class CrossModeSaveBridge {
  public static readSnapshot(): CrossModeProgressSnapshot | null {
    try {
      const raw = getSafeStorage().getItem(CROSS_MODE_SYNC_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CrossModeProgressSnapshot>;
      if (!parsed || parsed.version !== 1) return null;
      return {
        version: 1,
        lastMode: parsed.lastMode === '3d' ? '3d' : '2d',
        scenarioIndex: clampAct(parsed.scenarioIndex ?? 1),
        leaderId: parsed.leaderId === 'khaterine' ? 'khaterine' : 'thomas',
        unlockedWeaponIds: Array.isArray(parsed.unlockedWeaponIds)
          ? Array.from(new Set(parsed.unlockedWeaponIds.filter((w): w is string => typeof w === 'string')))
          : ['short_sword'],
        activeArrowType: normalizeArrowType(parsed.activeArrowType),
        currentChapterId:
          typeof parsed.currentChapterId === 'number' && Number.isFinite(parsed.currentChapterId)
            ? parsed.currentChapterId
            : mapActNumberTo3DChapter(parsed.scenarioIndex ?? 1),
        timestamp: typeof parsed.timestamp === 'number' ? parsed.timestamp : Date.now()
      };
    } catch {
      return null;
    }
  }

  public static syncProgressFrom2D(input: {
    scenarioIndex: number;
    leaderId: CharacterId;
    unlockedWeaponIds: string[];
    activeArrowType?: ArrowType2D;
  }): CrossModeProgressSnapshot {
    const prev = this.readSnapshot();
    const mergedWeapons = Array.from(
      new Set(['short_sword', ...(prev?.unlockedWeaponIds ?? []), ...input.unlockedWeaponIds])
    );
    const act = clampAct(input.scenarioIndex);
    const snapshot: CrossModeProgressSnapshot = {
      version: 1,
      lastMode: '2d',
      scenarioIndex: act,
      leaderId: input.leaderId === 'khaterine' ? 'khaterine' : 'thomas',
      unlockedWeaponIds: mergedWeapons,
      activeArrowType: normalizeArrowType(input.activeArrowType ?? prev?.activeArrowType),
      currentChapterId: Math.max(prev?.currentChapterId ?? 1, mapActNumberTo3DChapter(act)),
      timestamp: Date.now()
    };

    const storage = getSafeStorage();
    try {
      storage.setItem(CROSS_MODE_SYNC_KEY, JSON.stringify(snapshot));
      storage.setItem(
        LIGHTWEIGHT_CHECKPOINT_KEY,
        JSON.stringify({
          characterId: snapshot.leaderId,
          scenarioIndex: snapshot.scenarioIndex,
          timestamp: snapshot.timestamp
        })
      );
    } catch {}

    return snapshot;
  }

  public static syncProgressFrom3D(input: {
    area: string;
    narrativePhase?: string;
    leaderId: CharacterId;
    currentChapterId?: number;
    unlockedWeaponIds?: string[];
    activeArrowType?: string;
  }): CrossModeProgressSnapshot {
    const prev = this.readSnapshot();
    const act = map3DAreaToActNumber(input.area, input.narrativePhase);
    const mergedWeapons = Array.from(
      new Set(['short_sword', ...(prev?.unlockedWeaponIds ?? []), ...(input.unlockedWeaponIds ?? [])])
    );
    const snapshot: CrossModeProgressSnapshot = {
      version: 1,
      lastMode: '3d',
      scenarioIndex: act,
      leaderId: input.leaderId === 'khaterine' ? 'khaterine' : 'thomas',
      unlockedWeaponIds: mergedWeapons,
      activeArrowType: normalizeArrowType(input.activeArrowType ?? prev?.activeArrowType),
      currentChapterId:
        typeof input.currentChapterId === 'number' && Number.isFinite(input.currentChapterId)
          ? input.currentChapterId
          : mapActNumberTo3DChapter(act),
      timestamp: Date.now()
    };

    const storage = getSafeStorage();
    try {
      storage.setItem(CROSS_MODE_SYNC_KEY, JSON.stringify(snapshot));
      storage.setItem(
        LIGHTWEIGHT_CHECKPOINT_KEY,
        JSON.stringify({
          characterId: snapshot.leaderId,
          scenarioIndex: snapshot.scenarioIndex,
          timestamp: snapshot.timestamp
        })
      );
    } catch {}

    // Mirror act, active leader & unlocked weapons into 2D SessionStateStore
    const session = SessionStateStore.getInstance();
    session.loadFromStorage();
    session.currentAct = snapshot.scenarioIndex;
    session.leaderId = snapshot.leaderId;
    snapshot.unlockedWeaponIds.forEach(wId => {
      if (!session.unlockedWeaponIds.includes(wId)) {
        session.unlockedWeaponIds.push(wId);
      }
    });
    session.persistToStorage();

    return snapshot;
  }

  public static exportUnifiedBackupJson(): string {
    const storage = getSafeStorage();
    const parseSafe = (key: string): unknown | null => {
      try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    };

    const bundle: UnifiedBackupBundle = {
      format: 'litd_unified_backup_v1',
      appVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      locale: i18n.getLocale(),
      crossMode: this.readSnapshot(),
      checkpoint: parseSafe(LIGHTWEIGHT_CHECKPOINT_KEY) as UnifiedBackupBundle['checkpoint'],
      save2D: parseSafe(SAVE_KEY_V1),
      save3D: GameSaveManager.loadGame()
    };

    return JSON.stringify(bundle, null, 2);
  }

  public static importUnifiedBackupJson(rawJson: string): boolean {
    try {
      const parsed = JSON.parse(rawJson) as Partial<UnifiedBackupBundle>;
      if (!parsed || typeof parsed !== 'object') return false;

      // Also support importing a direct GameSaveManager V2 JSON file
      if ((parsed as { schemaVersion?: number }).schemaVersion === 2) {
        return GameSaveManager.importSaveFromJson(rawJson);
      }

      if (parsed.format !== 'litd_unified_backup_v1') return false;

      if (parsed.locale === 'en' || parsed.locale === 'es') {
        i18n.setLocale(parsed.locale);
      }

      const storage = getSafeStorage();
      if (parsed.crossMode) {
        storage.setItem(CROSS_MODE_SYNC_KEY, JSON.stringify(parsed.crossMode));
      }
      if (parsed.checkpoint) {
        storage.setItem(LIGHTWEIGHT_CHECKPOINT_KEY, JSON.stringify(parsed.checkpoint));
      }
      if (parsed.save2D) {
        storage.setItem(SAVE_KEY_V1, JSON.stringify(parsed.save2D));
        SessionStateStore.getInstance().loadFromStorage();
      }
      if (parsed.save3D) {
        GameSaveManager.importSaveFromJson(JSON.stringify(parsed.save3D));
      }
      return true;
    } catch {
      return false;
    }
  }

  public static clearAllProgress(): void {
    const storage = getSafeStorage();
    try {
      storage.removeItem(CROSS_MODE_SYNC_KEY);
      storage.removeItem(LIGHTWEIGHT_CHECKPOINT_KEY);
      storage.removeItem(SAVE_KEY_V1);
    } catch {}
    GameSaveManager.clearSave();
    SessionStateStore.getInstance().resetToDefaults('thomas', 1);
  }
}
