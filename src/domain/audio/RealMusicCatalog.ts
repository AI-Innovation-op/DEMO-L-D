import { SoundscapeTrackId } from './ActSoundscapeCatalog';

export interface RealMusicTrackSpec {
  readonly id: string;
  readonly title: string;
  readonly composer: string;
  readonly url: string;
  readonly baseGain: number;
  readonly loop: boolean;
  readonly fadeInSec: number;
  readonly fadeOutSec: number;
  /** Scales the subtle procedural environmental noise bed while real music plays (0..1). */
  readonly ambientUnderlayScale: number;
}

export interface NowPlayingAudioInfo {
  readonly trackId: SoundscapeTrackId;
  readonly title: string;
  readonly composer: string;
  readonly isRealAudio: boolean;
  readonly assetUrl?: string;
}

export const EPIC_WALK_ON_THE_ALBION: RealMusicTrackSpec = {
  id: 'epic_walk_on_the_albion',
  title: 'Epic Walk on the Albion',
  composer: 'Kevin',
  url: '/assets/audio/epic_walk_on_the_albion.mp3',
  baseGain: 0.78,
  loop: true,
  fadeInSec: 0.95,
  fadeOutSec: 0.55,
  ambientUnderlayScale: 0.28
};

/**
 * Maps canonical SoundscapeTrackIds to real recorded OST files under `public/assets/audio/`.
 * Any track slot left unmapped automatically uses the dark-gothic procedural WebAudio soundscape,
 * and if any real audio file fails to load/decode, WebAudioSoundAdapter seamlessly falls back
 * to the procedural soundscape for that Act with zero errors.
 */
export const REAL_MUSIC_TRACK_ASSIGNMENTS: Partial<Record<SoundscapeTrackId, RealMusicTrackSpec>> = {
  bgm_oakhaven_dawn: EPIC_WALK_ON_THE_ALBION,
  bgm_oakhaven_night: EPIC_WALK_ON_THE_ALBION,
  bgm_great_stone_bridge: EPIC_WALK_ON_THE_ALBION,
  bgm_first_dawn_epilogue: EPIC_WALK_ON_THE_ALBION
};

export const REAL_MUSIC_CATALOG_BY_ID: Record<string, RealMusicTrackSpec> = {
  epic_walk_on_the_albion: EPIC_WALK_ON_THE_ALBION
};

export function resolveRealMusicTrack(trackKey: string, normalizedId: SoundscapeTrackId): RealMusicTrackSpec | null {
  const lower = trackKey.toLowerCase();
  if (lower in REAL_MUSIC_CATALOG_BY_ID) {
    return REAL_MUSIC_CATALOG_BY_ID[lower];
  }
  return REAL_MUSIC_TRACK_ASSIGNMENTS[normalizedId] ?? null;
}
