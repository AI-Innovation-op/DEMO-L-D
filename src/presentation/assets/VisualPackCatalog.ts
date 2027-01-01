import Phaser from 'phaser';
import { resolvePublicAssetUrl } from '../../infrastructure/assets/AssetPathResolver';

export interface SpriteSubAnimSpec {
  key: string;
  start: number;
  end: number;
  frameRate: number;
  repeat: number;
}

export interface SpriteSheetSpec {
  id: string;
  url: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  frameRate: number;
  repeat: number;
  originX?: number;
  originY?: number;
  subAnimations?: readonly SpriteSubAnimSpec[];
}

export interface Concept3DSpec {
  id: string;
  title: string;
  category: 'personaje' | 'enemigo' | 'prop';
  url: string;
  description: string;
}

/**
 * Complete catalog of the 65 animation sheets, 11 props, 11 VFX, 14 icons, and 22 3D reference sheets
 * from Kevin's visual pack (Mejoras a futuro/Mejoras visuales/manifiesto.json).
 */
export const VISUAL_PACK_SPRITESHEETS: readonly SpriteSheetSpec[] = [
  // 1. Thomas el Acólito (15 sheets, 64x64)
  { id: 'thomas_idle', url: '/assets/characters/thomas_idle.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 8, repeat: -1 },
  { id: 'thomas_walk', url: '/assets/characters/thomas_walk.png', frameWidth: 64, frameHeight: 64, frames: 8, frameRate: 10, repeat: -1 },
  { id: 'thomas_run', url: '/assets/characters/thomas_run.png', frameWidth: 64, frameHeight: 64, frames: 8, frameRate: 12, repeat: -1 },
  { id: 'thomas_slash_light', url: '/assets/characters/thomas_slash_light.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 14, repeat: 0 },
  { id: 'thomas_slash_heavy', url: '/assets/characters/thomas_slash_heavy.png', frameWidth: 64, frameHeight: 64, frames: 7, frameRate: 12, repeat: 0 },
  { id: 'thomas_guard', url: '/assets/characters/thomas_guard.png', frameWidth: 64, frameHeight: 64, frames: 3, frameRate: 10, repeat: 0 },
  { id: 'thomas_parry', url: '/assets/characters/thomas_parry.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 16, repeat: 0 },
  { id: 'thomas_dodge', url: '/assets/characters/thomas_dodge.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0 },
  { id: 'thomas_throw_sword', url: '/assets/characters/thomas_throw_sword.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 12, repeat: 0 },
  { id: 'thomas_hurt', url: '/assets/characters/thomas_hurt.png', frameWidth: 64, frameHeight: 64, frames: 3, frameRate: 12, repeat: 0 },
  { id: 'thomas_death', url: '/assets/characters/thomas_death.png', frameWidth: 64, frameHeight: 64, frames: 8, frameRate: 8, repeat: 0 },
  { id: 'thomas_finisher', url: '/assets/characters/thomas_finisher.png', frameWidth: 64, frameHeight: 64, frames: 9, frameRate: 14, repeat: 0 },
  { id: 'thomas_unarmed_idle', url: '/assets/characters/thomas_unarmed_idle.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'thomas_punch_light', url: '/assets/characters/thomas_punch_light.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 14, repeat: 0 },
  { id: 'thomas_punch_heavy', url: '/assets/characters/thomas_punch_heavy.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 12, repeat: 0 },

  // 2. Khaterine la Cazadora del Sauce Negro (10 sheets, 64x64)
  { id: 'khaterine_idle', url: '/assets/characters/khaterine_idle.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 8, repeat: -1 },
  { id: 'khaterine_walk', url: '/assets/characters/khaterine_walk.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'khaterine_run', url: '/assets/characters/khaterine_run.png', frameWidth: 64, frameHeight: 64, frames: 8, frameRate: 12, repeat: -1 },
  { id: 'khaterine_aim', url: '/assets/characters/khaterine_aim.png', frameWidth: 64, frameHeight: 64, frames: 3, frameRate: 12, repeat: 0 },
  { id: 'khaterine_shoot_light', url: '/assets/characters/khaterine_shoot_light.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 14, repeat: 0 },
  { id: 'khaterine_shoot_heavy', url: '/assets/characters/khaterine_shoot_heavy.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 12, repeat: 0 },
  { id: 'khaterine_ward', url: '/assets/characters/khaterine_ward.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 10, repeat: 0 },
  { id: 'khaterine_dodge', url: '/assets/characters/khaterine_dodge.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 14, repeat: 0 },
  { id: 'khaterine_hurt', url: '/assets/characters/khaterine_hurt.png', frameWidth: 64, frameHeight: 64, frames: 3, frameRate: 12, repeat: 0 },
  { id: 'khaterine_death', url: '/assets/characters/khaterine_death.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 8, repeat: 0 },

  // 3. Shalem el Gato (4 sheets, 32x32)
  { id: 'shalem_sit_idle', url: '/assets/characters/shalem_sit_idle.png', frameWidth: 32, frameHeight: 32, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'shalem_lick_paw', url: '/assets/characters/shalem_lick_paw.png', frameWidth: 32, frameHeight: 32, frames: 6, frameRate: 10, repeat: 0 },
  { id: 'shalem_stretch', url: '/assets/characters/shalem_stretch.png', frameWidth: 32, frameHeight: 32, frames: 5, frameRate: 10, repeat: 0 },
  { id: 'shalem_walk', url: '/assets/characters/shalem_walk.png', frameWidth: 32, frameHeight: 32, frames: 6, frameRate: 10, repeat: -1 },

  // 4. Elowen de Oakhaven (3 sheets, 48x48)
  { id: 'elowen_idle', url: '/assets/characters/elowen_idle.png', frameWidth: 48, frameHeight: 48, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'elowen_pray', url: '/assets/characters/elowen_pray.png', frameWidth: 48, frameHeight: 48, frames: 6, frameRate: 10, repeat: 0 },
  { id: 'elowen_speak', url: '/assets/characters/elowen_speak.png', frameWidth: 48, frameHeight: 48, frames: 4, frameRate: 10, repeat: 0 },

  // 5. Padre Cedric (2 sheets, 48x48)
  { id: 'cedric_idle', url: '/assets/characters/cedric_idle.png', frameWidth: 48, frameHeight: 48, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'cedric_bless', url: '/assets/characters/cedric_bless.png', frameWidth: 48, frameHeight: 48, frames: 6, frameRate: 10, repeat: 0 },

  // 6. Sabueso de Ceniza (6 sheets, 64x48)
  { id: 'hound_patrol', url: '/assets/enemies/hound_patrol.png', frameWidth: 64, frameHeight: 48, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'hound_alert', url: '/assets/enemies/hound_alert.png', frameWidth: 64, frameHeight: 48, frames: 3, frameRate: 10, repeat: 0 },
  { id: 'hound_windup', url: '/assets/enemies/hound_windup.png', frameWidth: 64, frameHeight: 48, frames: 4, frameRate: 10, repeat: 0 },
  { id: 'hound_bite', url: '/assets/enemies/hound_bite.png', frameWidth: 64, frameHeight: 48, frames: 4, frameRate: 12, repeat: 0 },
  { id: 'hound_stagger', url: '/assets/enemies/hound_stagger.png', frameWidth: 64, frameHeight: 48, frames: 4, frameRate: 10, repeat: 0 },
  { id: 'hound_death', url: '/assets/enemies/hound_death.png', frameWidth: 64, frameHeight: 48, frames: 6, frameRate: 10, repeat: 0 },

  // 7. Cultista del Incensario (5 sheets, 48x48)
  { id: 'cultist_patrol', url: '/assets/enemies/cultist_patrol.png', frameWidth: 48, frameHeight: 48, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'cultist_alert', url: '/assets/enemies/cultist_alert.png', frameWidth: 48, frameHeight: 48, frames: 3, frameRate: 10, repeat: 0 },
  { id: 'cultist_swing', url: '/assets/enemies/cultist_swing.png', frameWidth: 48, frameHeight: 48, frames: 5, frameRate: 12, repeat: 0 },
  { id: 'cultist_stagger', url: '/assets/enemies/cultist_stagger.png', frameWidth: 48, frameHeight: 48, frames: 3, frameRate: 10, repeat: 0 },
  { id: 'cultist_death', url: '/assets/enemies/cultist_death.png', frameWidth: 48, frameHeight: 48, frames: 6, frameRate: 10, repeat: 0 },

  // 8. Flagelante con Cadena (5 sheets, 64x64)
  { id: 'zealot_patrol', url: '/assets/enemies/zealot_patrol.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'zealot_alert', url: '/assets/enemies/zealot_alert.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 10, repeat: 0 },
  { id: 'zealot_chain_whip', url: '/assets/enemies/zealot_chain_whip.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 12, repeat: 0 },
  { id: 'zealot_heavy_slam', url: '/assets/enemies/zealot_heavy_slam.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 12, repeat: 0 },
  { id: 'zealot_death', url: '/assets/enemies/zealot_death.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 10, repeat: 0 },

  // 9. Penitente de la Cripta (5 sheets, 64x64)
  { id: 'skeleton_patrol', url: '/assets/enemies/skeleton_patrol.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'skeleton_alert', url: '/assets/enemies/skeleton_alert.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 10, repeat: 0 },
  { id: 'skeleton_claymore_slash', url: '/assets/enemies/skeleton_claymore_slash.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 12, repeat: 0 },
  { id: 'skeleton_parried', url: '/assets/enemies/skeleton_parried.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 10, repeat: 0 },
  { id: 'skeleton_finisher_shatter', url: '/assets/enemies/skeleton_finisher_shatter.png', frameWidth: 64, frameHeight: 64, frames: 8, frameRate: 10, repeat: 0 },

  // 10. Madre Morwenna Fase 1 (4 sheets, 96x96) & Fase 2 (6 sheets, 128x128)
  { id: 'morwenna_levitate_idle', url: '/assets/enemies/morwenna_levitate_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1 },
  { id: 'morwenna_cast_flame', url: '/assets/enemies/morwenna_cast_flame.png', frameWidth: 96, frameHeight: 96, frames: 8, frameRate: 12, repeat: 0 },
  { id: 'morwenna_swing_crucible', url: '/assets/enemies/morwenna_swing_crucible.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 12, repeat: 0 },
  { id: 'morwenna_stunned', url: '/assets/enemies/morwenna_stunned.png', frameWidth: 96, frameHeight: 96, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'morwenna_phase2_shockwave', url: '/assets/enemies/morwenna_phase2_shockwave.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 12, repeat: 0 },
  { id: 'morwenna_phase2_idle', url: '/assets/enemies/morwenna_phase2_idle.png', frameWidth: 128, frameHeight: 128, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'morwenna_phase2_whirlwind', url: '/assets/enemies/morwenna_phase2_whirlwind.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 14, repeat: 0 },
  { id: 'morwenna_phase2_geysers_cast', url: '/assets/enemies/morwenna_phase2_geysers_cast.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 12, repeat: 0 },
  { id: 'morwenna_phase2_lunge', url: '/assets/enemies/morwenna_phase2_lunge.png', frameWidth: 128, frameHeight: 128, frames: 6, frameRate: 14, repeat: 0 },
  { id: 'morwenna_purified', url: '/assets/enemies/morwenna_purified.png', frameWidth: 128, frameHeight: 128, frames: 10, frameRate: 10, repeat: 0 },

  // 11. Props Destructibles & Escenografía (11 sheets)
  { id: 'prop_barrel', url: '/assets/props/prop_barrel.png', frameWidth: 32, frameHeight: 48, frames: 3, frameRate: 8, repeat: 0 },
  { id: 'prop_parish_crate', url: '/assets/props/prop_parish_crate.png', frameWidth: 32, frameHeight: 32, frames: 3, frameRate: 8, repeat: 0 },
  { id: 'prop_street_lamp', url: '/assets/props/prop_street_lamp.png', frameWidth: 32, frameHeight: 96, frames: 5, frameRate: 6, repeat: -1 },
  { id: 'prop_sanctuary_cross', url: '/assets/props/prop_sanctuary_cross.png', frameWidth: 48, frameHeight: 80, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'prop_sanctuary_altar', url: '/assets/props/prop_sanctuary_altar.png', frameWidth: 64, frameHeight: 48, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'prop_great_pyre', url: '/assets/props/prop_great_pyre.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'prop_cemetery_gate', url: '/assets/props/prop_cemetery_gate.png', frameWidth: 64, frameHeight: 96, frames: 5, frameRate: 8, repeat: 0 },
  { id: 'prop_celtic_gravestone', url: '/assets/props/prop_celtic_gravestone.png', frameWidth: 32, frameHeight: 48, frames: 3, frameRate: 8, repeat: 0 },
  { id: 'prop_monumental_sarcophagus', url: '/assets/props/prop_monumental_sarcophagus.png', frameWidth: 64, frameHeight: 64, frames: 3, frameRate: 8, repeat: 0 },
  { id: 'prop_soul_brazier', url: '/assets/props/prop_soul_brazier.png', frameWidth: 32, frameHeight: 48, frames: 4, frameRate: 10, repeat: -1 },
  { id: 'prop_mausoleum_facade', url: '/assets/props/prop_mausoleum_facade.png', frameWidth: 96, frameHeight: 128, frames: 4, frameRate: 8, repeat: -1 },

  // 12. VFX de Combate y Magia (11 sheets)
  { id: 'fx_slash_gold', url: '/assets/vfx/fx_slash_gold.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 16, repeat: 0 },
  { id: 'fx_slash_abyss', url: '/assets/vfx/fx_slash_abyss.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 16, repeat: 0 },
  { id: 'fx_parry_spark', url: '/assets/vfx/fx_parry_spark.png', frameWidth: 64, frameHeight: 64, frames: 3, frameRate: 18, repeat: 0 },
  { id: 'fx_arrow_abyssal', url: '/assets/vfx/fx_arrow_abyssal.png', frameWidth: 64, frameHeight: 32, frames: 3, frameRate: 14, repeat: -1 },
  { id: 'fx_pyre_explosion', url: '/assets/vfx/fx_pyre_explosion.png', frameWidth: 128, frameHeight: 128, frames: 6, frameRate: 14, repeat: 0 },
  { id: 'fx_flame_geyser_ground', url: '/assets/vfx/fx_flame_geyser_ground.png', frameWidth: 96, frameHeight: 64, frames: 4, frameRate: 12, repeat: -1 },
  { id: 'fx_flame_pillar', url: '/assets/vfx/fx_flame_pillar.png', frameWidth: 64, frameHeight: 128, frames: 6, frameRate: 14, repeat: 0 },
  { id: 'fx_spectral_soul_flame', url: '/assets/vfx/fx_spectral_soul_flame.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 12, repeat: -1 },
  { id: 'fx_bone_shatter', url: '/assets/vfx/fx_bone_shatter.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 14, repeat: 0 },
  { id: 'fx_wood_splinters', url: '/assets/vfx/fx_wood_splinters.png', frameWidth: 32, frameHeight: 32, frames: 4, frameRate: 14, repeat: 0 },
  { id: 'fx_stone_debris', url: '/assets/vfx/fx_stone_debris.png', frameWidth: 48, frameHeight: 48, frames: 4, frameRate: 14, repeat: 0 },

  // =========================================================================
  // ETAPA 1 — BLOQUE A: 6 Jefes y Subjefes (36 hojas, orientadas a la derecha ->)
  // =========================================================================
  // A.1. El Guardián del Crisol de Bronce (Acto II, 112x112, baseline y=106)
  { id: 'crucible_guardian_idle', url: '/assets/enemies/crucible_guardian_idle.png', frameWidth: 112, frameHeight: 112, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.946429 },
  { id: 'crucible_guardian_walk', url: '/assets/enemies/crucible_guardian_walk.png', frameWidth: 112, frameHeight: 112, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.946429 },
  { id: 'crucible_guardian_hammer_slam', url: '/assets/enemies/crucible_guardian_hammer_slam.png', frameWidth: 112, frameHeight: 112, frames: 7, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.946429 },
  { id: 'crucible_guardian_slag_burst', url: '/assets/enemies/crucible_guardian_slag_burst.png', frameWidth: 112, frameHeight: 112, frames: 8, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.946429 },
  { id: 'crucible_guardian_stun', url: '/assets/enemies/crucible_guardian_stun.png', frameWidth: 112, frameHeight: 112, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.946429 },
  { id: 'crucible_guardian_death', url: '/assets/enemies/crucible_guardian_death.png', frameWidth: 112, frameHeight: 112, frames: 8, frameRate: 10, repeat: 0, originX: 0.5, originY: 0.946429 },

  // A.2. Capitán Áureo Vane (Acto III, 96x96, baseline y=91)
  { id: 'captain_vane_guard_idle', url: '/assets/enemies/captain_vane_guard_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.947917 },
  { id: 'captain_vane_march', url: '/assets/enemies/captain_vane_march.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 10, repeat: -1, originX: 0.5, originY: 0.947917 },
  { id: 'captain_vane_shield_bash', url: '/assets/enemies/captain_vane_shield_bash.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.947917 },
  { id: 'captain_vane_verdict_slash', url: '/assets/enemies/captain_vane_verdict_slash.png', frameWidth: 96, frameHeight: 96, frames: 7, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.947917 },
  { id: 'captain_vane_shield_break_stun', url: '/assets/enemies/captain_vane_shield_break_stun.png', frameWidth: 96, frameHeight: 96, frames: 5, frameRate: 10, repeat: 0, originX: 0.5, originY: 0.947917 },
  { id: 'captain_vane_death', url: '/assets/enemies/captain_vane_death.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: 0, originX: 0.5, originY: 0.947917 },

  // A.3. Rex Malphas / Rey Alaric (Acto IV, 112x112, baseline y=104)
  { id: 'malphas_astral_idle', url: '/assets/enemies/malphas_astral_idle.png', frameWidth: 112, frameHeight: 112, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.928571 },
  { id: 'malphas_solar_combo', url: '/assets/enemies/malphas_solar_combo.png', frameWidth: 112, frameHeight: 112, frames: 8, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.928571 },
  { id: 'malphas_phase2_transform', url: '/assets/enemies/malphas_phase2_transform.png', frameWidth: 112, frameHeight: 112, frames: 8, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.928571 },
  { id: 'malphas_ley_del_deseo_warp', url: '/assets/enemies/malphas_ley_del_deseo_warp.png', frameWidth: 112, frameHeight: 112, frames: 8, frameRate: 16, repeat: 0, originX: 0.5, originY: 0.928571 },
  { id: 'malphas_stun', url: '/assets/enemies/malphas_stun.png', frameWidth: 112, frameHeight: 112, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.928571 },
  { id: 'malphas_death', url: '/assets/enemies/malphas_death.png', frameWidth: 112, frameHeight: 112, frames: 8, frameRate: 8, repeat: 0, originX: 0.5, originY: 0.928571 },

  // A.4. Astaroth, Padre de las Cenizas (Acto V, 160x160, baseline y=148)
  { id: 'astaroth_cosmic_idle', url: '/assets/enemies/astaroth_cosmic_idle.png', frameWidth: 160, frameHeight: 160, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.925 },
  { id: 'astaroth_meteor_storm', url: '/assets/enemies/astaroth_meteor_storm.png', frameWidth: 160, frameHeight: 160, frames: 8, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.925 },
  { id: 'astaroth_black_sun_burst', url: '/assets/enemies/astaroth_black_sun_burst.png', frameWidth: 160, frameHeight: 160, frames: 8, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.925 },
  { id: 'astaroth_core_exposed_stun', url: '/assets/enemies/astaroth_core_exposed_stun.png', frameWidth: 160, frameHeight: 160, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.925 },
  { id: 'astaroth_purified_collapse', url: '/assets/enemies/astaroth_purified_collapse.png', frameWidth: 160, frameHeight: 160, frames: 8, frameRate: 10, repeat: 0, originX: 0.5, originY: 0.925 },
  {
    id: 'astaroth_dawn_birth',
    url: '/assets/enemies/astaroth_dawn_birth.png',
    frameWidth: 160,
    frameHeight: 160,
    frames: 6,
    frameRate: 8,
    repeat: 0,
    originX: 0.5,
    originY: 0.925,
    subAnimations: [
      { key: 'astaroth_dawn_birth', start: 0, end: 5, frameRate: 8, repeat: 0 },
      { key: 'astaroth_dawn_pulse', start: 4, end: 5, frameRate: 8, repeat: -1 }
    ]
  },

  // A.5. El Inquisidor Hueco de San Jude (Subjefe Criptas, 96x96, baseline y=92)
  { id: 'inquisitor_idle', url: '/assets/enemies/inquisitor_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'inquisitor_walk', url: '/assets/enemies/inquisitor_walk.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'inquisitor_shield_block', url: '/assets/enemies/inquisitor_shield_block.png', frameWidth: 96, frameHeight: 96, frames: 4, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.958333 },
  { id: 'inquisitor_mace_swing', url: '/assets/enemies/inquisitor_mace_swing.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.958333 },
  { id: 'inquisitor_holy_slam', url: '/assets/enemies/inquisitor_holy_slam.png', frameWidth: 96, frameHeight: 96, frames: 8, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.958333 },
  {
    id: 'inquisitor_stun_death',
    url: '/assets/enemies/inquisitor_stun_death.png',
    frameWidth: 96,
    frameHeight: 96,
    frames: 6,
    frameRate: 10,
    repeat: 0,
    originX: 0.5,
    originY: 0.958333,
    subAnimations: [
      { key: 'inquisitor_stun', start: 0, end: 1, frameRate: 10, repeat: 0 },
      { key: 'inquisitor_death', start: 2, end: 5, frameRate: 10, repeat: 0 }
    ]
  },

  // A.6. Acechador de Raíces del Sauce Negro (Subjefe Bosque, 96x64, baseline y=60)
  { id: 'root_prowler_patrol', url: '/assets/enemies/root_prowler_patrol.png', frameWidth: 96, frameHeight: 64, frames: 6, frameRate: 10, repeat: -1, originX: 0.5, originY: 0.9375 },
  { id: 'root_prowler_alert', url: '/assets/enemies/root_prowler_alert.png', frameWidth: 96, frameHeight: 64, frames: 4, frameRate: 10, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'root_prowler_run', url: '/assets/enemies/root_prowler_run.png', frameWidth: 96, frameHeight: 64, frames: 6, frameRate: 14, repeat: -1, originX: 0.5, originY: 0.9375 },
  { id: 'root_prowler_pounce', url: '/assets/enemies/root_prowler_pounce.png', frameWidth: 96, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'root_prowler_stun', url: '/assets/enemies/root_prowler_stun.png', frameWidth: 96, frameHeight: 64, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.9375 },
  { id: 'root_prowler_death', url: '/assets/enemies/root_prowler_death.png', frameWidth: 96, frameHeight: 64, frames: 6, frameRate: 10, repeat: 0, originX: 0.5, originY: 0.9375 },

  // =========================================================================
  // ETAPA 1 — BLOQUE B: Shalem León, Héroes, Aliados y Guardia Solar (16 hojas)
  // =========================================================================
  { id: 'shalem_lion_idle', url: '/assets/characters/shalem_lion_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 10, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'shalem_lion_pounce', url: '/assets/characters/shalem_lion_pounce.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.958333 },
  { id: 'shalem_lion_roar', url: '/assets/characters/shalem_lion_roar.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.958333 },
  { id: 'thomas_combo_slash_2', url: '/assets/characters/thomas_combo_slash_2.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 15, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'thomas_alba_gris_idle', url: '/assets/characters/thomas_alba_gris_idle.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.9375 },
  { id: 'thomas_alba_gris_slash', url: '/assets/characters/thomas_alba_gris_slash.png', frameWidth: 64, frameHeight: 64, frames: 8, frameRate: 16, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'thomas_throw_flask', url: '/assets/characters/thomas_throw_flask.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'khaterine_echo_vortex', url: '/assets/characters/khaterine_echo_vortex.png', frameWidth: 96, frameHeight: 96, frames: 8, frameRate: 16, repeat: 0, originX: 0.5, originY: 0.958333 },
  { id: 'khaterine_shoot_fire', url: '/assets/characters/khaterine_shoot_fire.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'khaterine_shoot_silver', url: '/assets/characters/khaterine_shoot_silver.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'elowen_dawn_idle', url: '/assets/characters/elowen_dawn_idle.png', frameWidth: 48, frameHeight: 48, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.916667 },
  { id: 'npc_martin_prisoner', url: '/assets/characters/npc_martin_prisoner.png', frameWidth: 48, frameHeight: 48, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.916667 },
  { id: 'npc_martin_attack', url: '/assets/characters/npc_martin_attack.png', frameWidth: 64, frameHeight: 64, frames: 5, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.9375 },
  { id: 'npc_tobias_acolyte', url: '/assets/characters/npc_tobias_acolyte.png', frameWidth: 48, frameHeight: 48, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.916667 },
  { id: 'sun_paladin_patrol', url: '/assets/enemies/sun_paladin_patrol.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 10, repeat: -1, originX: 0.5, originY: 0.9375 },
  { id: 'sun_paladin_slash', url: '/assets/enemies/sun_paladin_slash.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.9375 },

  // =========================================================================
  // ETAPA 2 — BLOQUE D: 16 Props Interactivos y Escenografía Canónica
  // =========================================================================
  // Losa del granero: estados fijos 0 cerrada / 1 reliquia visible / 2 recogida (sin animación en bucle)
  { id: 'prop_burned_barn_slab', url: '/assets/props/prop_burned_barn_slab.png', frameWidth: 64, frameHeight: 48, frames: 3, frameRate: 0, repeat: 0, originX: 0.5, originY: 0.916667 },
  { id: 'prop_salt_cage_elowen', url: '/assets/props/prop_salt_cage_elowen.png', frameWidth: 80, frameHeight: 96, frames: 4, frameRate: 6, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'prop_bronze_bell', url: '/assets/props/prop_bronze_bell.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'prop_crucible_furnace', url: '/assets/props/prop_crucible_furnace.png', frameWidth: 128, frameHeight: 128, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.96875 },
  { id: 'prop_prisoner_wagon', url: '/assets/props/prop_prisoner_wagon.png', frameWidth: 128, frameHeight: 80, frames: 4, frameRate: 6, repeat: -1, originX: 0.5, originY: 0.95 },
  { id: 'prop_heretic_cross_brazier', url: '/assets/props/prop_heretic_cross_brazier.png', frameWidth: 64, frameHeight: 96, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.958333 },
  {
    id: 'prop_illusion_mirror',
    url: '/assets/props/prop_illusion_mirror.png',
    frameWidth: 64,
    frameHeight: 112,
    frames: 6,
    frameRate: 8,
    repeat: 0,
    originX: 0.5,
    originY: 0.964286,
    subAnimations: [
      { key: 'illusion_mirror_idle', start: 0, end: 3, frameRate: 8, repeat: -1 },
      { key: 'illusion_mirror_break', start: 4, end: 5, frameRate: 8, repeat: 0 }
    ]
  },
  {
    id: 'prop_narcotic_brazier_gold',
    url: '/assets/props/prop_narcotic_brazier_gold.png',
    frameWidth: 40,
    frameHeight: 56,
    frames: 4,
    frameRate: 10,
    repeat: -1,
    originX: 0.5,
    originY: 0.928571,
    subAnimations: [{ key: 'narcotic_brazier_idle', start: 0, end: 2, frameRate: 10, repeat: -1 }]
  },
  { id: 'prop_astral_throne', url: '/assets/props/prop_astral_throne.png', frameWidth: 128, frameHeight: 128, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.96875 },
  { id: 'prop_communion_altar_dawn', url: '/assets/props/prop_communion_altar_dawn.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'prop_dawn_white_flowers', url: '/assets/props/prop_dawn_white_flowers.png', frameWidth: 48, frameHeight: 32, frames: 4, frameRate: 6, repeat: -1, originX: 0.5, originY: 0.875 },
  { id: 'prop_golden_dawn_arch', url: '/assets/props/prop_golden_dawn_arch.png', frameWidth: 96, frameHeight: 128, frames: 4, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.96875 },
  { id: 'prop_elowen_cauldron', url: '/assets/props/prop_elowen_cauldron.png', frameWidth: 64, frameHeight: 64, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.9375 },
  // Estacas: 0 retraídas (sin daño) / 1 aviso / 2..3 despliegue (una sola vez)
  { id: 'prop_spike_trap', url: '/assets/props/prop_spike_trap.png', frameWidth: 64, frameHeight: 32, frames: 4, frameRate: 12, repeat: 0, originX: 0.5, originY: 0.875 },
  { id: 'prop_sister_altar', url: '/assets/props/prop_sister_altar.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1, originX: 0.5, originY: 0.958333 },
  { id: 'prop_great_black_willow', url: '/assets/props/prop_great_black_willow.png', frameWidth: 160, frameHeight: 192, frames: 4, frameRate: 6, repeat: -1, originX: 0.5, originY: 0.979167 },

  // =========================================================================
  // ETAPA 3 — BLOQUE G: 8 VFX de Combate, Proyectiles y Magia Canónica
  // =========================================================================
  { id: 'fx_alba_gris_bisect', url: '/assets/vfx/fx_alba_gris_bisect.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 18, repeat: 0, originX: 0.5, originY: 0.5 },
  { id: 'fx_arrow_fire_trail', url: '/assets/vfx/fx_arrow_fire_trail.png', frameWidth: 64, frameHeight: 32, frames: 4, frameRate: 16, repeat: -1, originX: 0.5, originY: 0.5 },
  { id: 'fx_arrow_silver_trail', url: '/assets/vfx/fx_arrow_silver_trail.png', frameWidth: 64, frameHeight: 32, frames: 4, frameRate: 16, repeat: -1, originX: 0.5, originY: 0.5 },
  { id: 'fx_dagger_vortex_echo', url: '/assets/vfx/fx_dagger_vortex_echo.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 18, repeat: 0, originX: 0.5, originY: 0.5 },
  { id: 'fx_slag_eruption', url: '/assets/vfx/fx_slag_eruption.png', frameWidth: 96, frameHeight: 64, frames: 6, frameRate: 14, repeat: 0, originX: 0.5, originY: 0.96875 },
  { id: 'fx_shield_shatter_gold', url: '/assets/vfx/fx_shield_shatter_gold.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 16, repeat: 0, originX: 0.5, originY: 0.5 },
  { id: 'fx_astral_time_warp', url: '/assets/vfx/fx_astral_time_warp.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 16, repeat: 0, originX: 0.5, originY: 0.5 },
  { id: 'fx_black_sun_collapse', url: '/assets/vfx/fx_black_sun_collapse.png', frameWidth: 128, frameHeight: 128, frames: 8, frameRate: 16, repeat: 0, originX: 0.5, originY: 0.5 }
];

/**
 * ETAPA 2 — BLOQUE C: 6 panoramas 2.5D (1180x360) alineados a y=184 (terrazas), y=202 (horizonte) y y=330 (borde HUD).
 * Reemplazan automáticamente a los fondos procedurales (ProceduralAssetGenerator solo genera si la clave no existe).
 */
export const VISUAL_PACK_BACKGROUNDS: readonly { id: string; url: string }[] = [
  { id: 'bg_oakhaven', url: '/assets/backgrounds/bg_oakhaven.png' },
  { id: 'bg_belltower', url: '/assets/backgrounds/bg_belltower.png' },
  { id: 'bg_bridge', url: '/assets/backgrounds/bg_bridge.png' },
  { id: 'bg_londinium', url: '/assets/backgrounds/bg_londinium.png' },
  { id: 'bg_cathedral', url: '/assets/backgrounds/bg_cathedral.png' },
  { id: 'bg_oakhaven_dawn', url: '/assets/backgrounds/bg_oakhaven_dawn.png' }
];

export const VISUAL_PACK_ICONS: readonly { id: string; url: string }[] = [
  { id: 'icon_maiden_balm', url: '/assets/icons/icon_maiden_balm.png' },
  { id: 'icon_jude_rosary', url: '/assets/icons/icon_jude_rosary.png' },
  { id: 'icon_consecrated_ash', url: '/assets/icons/icon_consecrated_ash.png' },
  { id: 'icon_dusk_balm', url: '/assets/icons/icon_dusk_balm.png' },
  { id: 'icon_holy_water', url: '/assets/icons/icon_holy_water.png' },
  { id: 'icon_crypt_key', url: '/assets/icons/icon_crypt_key.png' },
  { id: 'icon_oakhaven_cross', url: '/assets/icons/icon_oakhaven_cross.png' },
  { id: 'icon_black_willow_feather', url: '/assets/icons/icon_black_willow_feather.png' },
  { id: 'icon_skill_shield_slam', url: '/assets/icons/icon_skill_shield_slam.png' },
  { id: 'icon_skill_holy_edge', url: '/assets/icons/icon_skill_holy_edge.png' },
  { id: 'icon_skill_unyielding', url: '/assets/icons/icon_skill_unyielding.png' },
  { id: 'icon_skill_piercing_arrow', url: '/assets/icons/icon_skill_piercing_arrow.png' },
  { id: 'icon_skill_spectral_step', url: '/assets/icons/icon_skill_spectral_step.png' },
  { id: 'icon_skill_willow_sanctuary', url: '/assets/icons/icon_skill_willow_sanctuary.png' },
  // ETAPA 3 — BLOQUE F: 16 Iconos Canónicos 32x32 (6 Armas, 3 Flechas, Reliquias y Materiales)
  { id: 'icon_weapon_short_sword', url: '/assets/icons/icon_weapon_short_sword.png' },
  { id: 'icon_oakhaven_lament', url: '/assets/icons/icon_oakhaven_lament.png' },
  { id: 'icon_willow_fang_daggers', url: '/assets/icons/icon_willow_fang_daggers.png' },
  { id: 'icon_false_verdict', url: '/assets/icons/icon_false_verdict.png' },
  { id: 'icon_shattered_crown', url: '/assets/icons/icon_shattered_crown.png' },
  { id: 'icon_dawn_grey_sword', url: '/assets/icons/icon_dawn_grey_sword.png' },
  { id: 'icon_arrow_abyssal', url: '/assets/icons/icon_arrow_abyssal.png' },
  { id: 'icon_arrow_fire', url: '/assets/icons/icon_arrow_fire.png' },
  { id: 'icon_arrow_silver', url: '/assets/icons/icon_arrow_silver.png' },
  { id: 'icon_carved_willow_bird', url: '/assets/icons/icon_carved_willow_bird.png' },
  { id: 'icon_inquisition_seal', url: '/assets/icons/icon_inquisition_seal.png' },
  { id: 'icon_first_dawn_albion', url: '/assets/icons/icon_first_dawn_albion.png' },
  { id: 'icon_holy_fire_flask', url: '/assets/icons/icon_holy_fire_flask.png' },
  { id: 'icon_prophecy_tablet', url: '/assets/icons/icon_prophecy_tablet.png' },
  { id: 'icon_herb_silverleaf', url: '/assets/icons/icon_herb_silverleaf.png' },
  { id: 'icon_essence_willow_blood', url: '/assets/icons/icon_essence_willow_blood.png' }
];

/**
 * ETAPA 3 — BLOQUE E: Retratos 256x256 con medallón gótico circular (11 nuevos/actualizados + héroes base).
 */
export const VISUAL_PACK_PORTRAITS: readonly { id: string; url: string }[] = [
  { id: 'portrait_thomas', url: '/assets/characters/portrait_thomas.png' },
  { id: 'portrait_khaterine', url: '/assets/characters/portrait_khaterine.png' },
  { id: 'portrait_shalem', url: '/assets/characters/portrait_shalem.png' },
  { id: 'portrait_shalem_lion', url: '/assets/characters/portrait_shalem_lion.png' },
  { id: 'portrait_elowen', url: '/assets/characters/portrait_elowen.png' },
  { id: 'portrait_cedric', url: '/assets/characters/portrait_cedric.png' },
  { id: 'portrait_morwenna', url: '/assets/characters/portrait_morwenna.png' },
  { id: 'portrait_morwenna_phase2', url: '/assets/characters/portrait_morwenna_phase2.png' },
  { id: 'portrait_crucible_guardian', url: '/assets/characters/portrait_crucible_guardian.png' },
  { id: 'portrait_captain_vane', url: '/assets/characters/portrait_captain_vane.png' },
  { id: 'portrait_malphas', url: '/assets/characters/portrait_malphas.png' },
  { id: 'portrait_astaroth', url: '/assets/characters/portrait_astaroth.png' },
  { id: 'portrait_inquisitor', url: '/assets/characters/portrait_inquisitor.png' },
  { id: 'portrait_root_prowler', url: '/assets/characters/portrait_root_prowler.png' },
  { id: 'portrait_martin_tobias', url: '/assets/characters/portrait_martin_tobias.png' },
  { id: 'portrait_lyra_echo', url: '/assets/characters/portrait_lyra_echo.png' }
];

/**
 * ETAPA 3 — BLOQUE H: 6 Ilustraciones HD 1280x720 (filtrado LINEAR) de Carga y Finales + pantallas previas.
 */
export const VISUAL_PACK_LOADING_SCREENS: readonly { id: string; url: string; manifestKey?: string }[] = [
  { id: 'loading_belltower_crucible', url: '/assets/loading/belltower-crucible.png', manifestKey: 'belltower-crucible' },
  { id: 'loading_inverted_cathedral', url: '/assets/loading/inverted-cathedral-abyss.png', manifestKey: 'inverted-cathedral-abyss' },
  { id: 'loading_first_dawn_oakhaven', url: '/assets/loading/first-dawn-oakhaven.png', manifestKey: 'first-dawn-oakhaven' },
  { id: 'loading_eclipse_ash', url: '/assets/loading/eclipse-of-ash-ending.png', manifestKey: 'eclipse-of-ash-ending' },
  { id: 'loading_san_jude_crypts', url: '/assets/loading/san-jude-crypts.png', manifestKey: 'san-jude-crypts' },
  { id: 'loading_black_willow_forest', url: '/assets/loading/black-willow-forest.png', manifestKey: 'black-willow-forest' },
  { id: 'loading_shalem_wall', url: '/assets/loading/shalem-opening.png' },
  { id: 'loading_bridge_journey', url: '/assets/loading/road-to-londinium.png' },
  { id: 'loading_londinium_gate', url: '/assets/loading/londinium-gates.png' },
  { id: 'loading_pyre_remains', url: '/assets/loading/oakhaven-aftermath.png' }
];

export function resolveWeaponIconKey2D(weaponId: string): string {
  switch (weaponId) {
    case 'short_sword':
      return 'icon_weapon_short_sword';
    case 'lamento_oakhaven':
      return 'icon_oakhaven_lament';
    case 'colmillo_sauce':
      return 'icon_willow_fang_daggers';
    case 'falso_veredicto':
      return 'icon_false_verdict';
    case 'espejismo_oro':
      return 'icon_shattered_crown';
    case 'alba_gris':
      return 'icon_dawn_grey_sword';
    default:
      return 'icon_weapon_short_sword';
  }
}

export function resolveArrowIconKey2D(arrowType: string): string {
  switch (arrowType) {
    case 'fire':
      return 'icon_arrow_fire';
    case 'silver':
      return 'icon_arrow_silver';
    default:
      return 'icon_arrow_abyssal';
  }
}

export function resolveBossPortraitKey2D(bossId: string, isPhase2: boolean = false): string {
  switch (bossId) {
    case 'madre_morwenna':
      return isPhase2 ? 'portrait_morwenna_phase2' : 'portrait_morwenna';
    case 'guardian_crisol':
      return 'portrait_crucible_guardian';
    case 'capitan_aureo':
      return 'portrait_captain_vane';
    case 'rex_malphas':
      return 'portrait_malphas';
    case 'astaroth':
      return 'portrait_astaroth';
    default:
      return 'portrait_morwenna';
  }
}

export const VISUAL_PACK_3D_CONCEPTS: readonly Concept3DSpec[] = [
  { id: 'concept_thomas', title: 'Thomas el Acólito (Turnaround 3D & Wireframe)', category: 'personaje', url: '/assets/concepts/concept_thomas.png', description: 'Túnica clerical gris/ciruela, Sello de Ceniza emisivo en el pecho y nodo weapon_sword desmontable.' },
  { id: 'concept_khaterine', title: 'Khaterine la Cazadora (Turnaround 3D & Arco Abisal)', category: 'personaje', url: '/assets/concepts/concept_khaterine.png', description: 'Hábito negro abisal, velo translúcido, runas amatistas y arco de madera del Sauce Negro.' },
  { id: 'concept_shalem', title: 'Shalem el Gato Persa (Turnaround 3D & Rig de Cola)', category: 'personaje', url: '/assets/concepts/concept_shalem.png', description: 'Pelaje negro carbón, ojos dorados emisivos (#ffd700) y cola articulada de 4 segmentos.' },
  { id: 'concept_elowen', title: 'Elowen de Oakhaven (Turnaround 3D & Pájaro de Madera)', category: 'personaje', url: '/assets/concepts/concept_elowen.png', description: 'Vestido azul noche, delantal de lino penitente, diadema argéntea y pájaro tallado en pino.' },
  { id: 'concept_cedric', title: 'Padre Cedric (Turnaround 3D & Farol de Aceite)', category: 'personaje', url: '/assets/concepts/concept_cedric.png', description: 'Hábito franciscano marrón, cíngulo blanco, barba larga y báculo con farol cálido.' },
  { id: 'concept_morwenna', title: 'Madre Morwenna Fase 1 (Vigía de la Pira)', category: 'enemigo', url: '/assets/concepts/concept_morwenna.png', description: 'Túnica carmesí inquisitorial con ribetes de oro, alto capirote y Crisol de Fuego Sagrado.' },
  { id: 'concept_morwenna_phase2', title: 'Madre Morwenna Fase 2 (Pira del Abismo Desatada)', category: 'enemigo', url: '/assets/concepts/concept_morwenna_phase2.png', description: 'Alas de ceniza y fuego de 12 plumas, Corona de Espinas candente y Gran Mandoble Flamígero.' },
  { id: 'concept_hound', title: 'Sabueso de Ceniza (Patrulla Cuadrúpeda 3D)', category: 'enemigo', url: '/assets/concepts/concept_hound.png', description: 'Bestia carbonizada con grietas de brasa interna, ojos rubí emisivos y fauces dentadas.' },
  { id: 'concept_cultist', title: 'Cultista del Incensario (Patrulla del Santo Oficio)', category: 'enemigo', url: '/assets/concepts/concept_cultist.png', description: 'Túnica oscura, máscara de ceniza y cadena oscilante con incensario de bronce ardiente.' },
  { id: 'concept_zealot', title: 'Flagelante con Cadena (Penitente del Mangual)', category: 'enemigo', url: '/assets/concepts/concept_zealot.png', description: 'Faldón carmesí, vendas blancas en los ojos y mangual pesado de hierro con púas.' },
  { id: 'concept_skeleton', title: 'Penitente de la Cripta (Guardián Esqueleto)', category: 'enemigo', url: '/assets/concepts/concept_skeleton.png', description: 'Osamenta ancestral, cuencas oculares cian (#00e5ff), mortaja rota y Claymore oxidada.' },
  { id: 'concept_prop_great_pyre', title: 'Gran Pira de Oakhaven (Arquitectura & Fuego)', category: 'prop', url: '/assets/concepts/concept_prop_great_pyre.png', description: 'Pira ceremonial de troncos y piedra en la plaza norte donde Morwenna celebra el auto de fe.' },
  { id: 'concept_prop_sanctuary_cross', title: 'Cruz del Santuario de San Jude', category: 'prop', url: '/assets/concepts/concept_prop_sanctuary_cross.png', description: 'Cruz monumental con grabados y velas votivas para guardar progreso y consagrar.' },
  { id: 'concept_prop_sanctuary_altar', title: 'Altar de Piedra de San Jude', category: 'prop', url: '/assets/concepts/concept_prop_sanctuary_altar.png', description: 'Mesa ritual de piedra con cirios encendidos junto al Padre Cedric.' },
  { id: 'concept_prop_street_lamp', title: 'Farola Victoriana de Aceite', category: 'prop', url: '/assets/concepts/concept_prop_street_lamp.png', description: 'Poste de hierro forjado con farol acristalado y estados de luz intacta, parpadeo y rotura.' },
  { id: 'concept_prop_cemetery_gate', title: 'Verja de Hierro del Cementerio', category: 'prop', url: '/assets/concepts/concept_prop_cemetery_gate.png', description: 'Pilares de granito con cruces y doble hoja batiente de hierro forjado.' },
  { id: 'concept_prop_mausoleum_facade', title: 'Fachada del Mausoleo y Cripta de San Jude', category: 'prop', url: '/assets/concepts/concept_prop_mausoleum_facade.png', description: 'Arco ojival gótico que conduce a las catacumbas subterráneas.' },
  { id: 'concept_prop_soul_brazier', title: 'Pebetero Espectral de Almas', category: 'prop', url: '/assets/concepts/concept_prop_soul_brazier.png', description: 'Trípode de hierro con llama espiritual cian (#00e5ff) que ilumina cementerio y criptas.' },
  { id: 'concept_prop_monumental_sarcophagus', title: 'Gran Sarcófago Monumental', category: 'prop', url: '/assets/concepts/concept_prop_monumental_sarcophagus.png', description: 'Tumba de piedra tallada con tapa deslizable e inscripción funeraria.' },
  { id: 'concept_prop_celtic_gravestone', title: 'Lápida Celta Destructible', category: 'prop', url: '/assets/concepts/concept_prop_celtic_gravestone.png', description: 'Lápida de granito con cruz celta y submallas de fractura.' },
  { id: 'concept_prop_barrel', title: 'Barril Parroquial Destructible', category: 'prop', url: '/assets/concepts/concept_prop_barrel.png', description: 'Barril de roble con aros de hierro y duelas fragmentables.' },
  { id: 'concept_prop_parish_crate', title: 'Caja de Suministros Destructible', category: 'prop', url: '/assets/concepts/concept_prop_parish_crate.png', description: 'Caja claveteada de madera con tablas astillables.' }
];

export function preloadVisualPackInPhaser(scene: Phaser.Scene): void {
  for (const spec of VISUAL_PACK_SPRITESHEETS) {
    scene.load.spritesheet(spec.id, resolvePublicAssetUrl(spec.url), {
      frameWidth: spec.frameWidth,
      frameHeight: spec.frameHeight
    });
  }
  for (const icon of VISUAL_PACK_ICONS) {
    scene.load.image(icon.id, resolvePublicAssetUrl(icon.url));
  }
  for (const bg of VISUAL_PACK_BACKGROUNDS) {
    scene.load.image(bg.id, resolvePublicAssetUrl(bg.url));
  }
  for (const portrait of VISUAL_PACK_PORTRAITS) {
    scene.load.image(portrait.id, resolvePublicAssetUrl(portrait.url));
  }
  for (const loading of VISUAL_PACK_LOADING_SCREENS) {
    scene.load.image(loading.id, resolvePublicAssetUrl(loading.url));
  }
}

const ANIM_ORIGIN_MAP: Map<string, readonly [number, number]> = (() => {
  const map = new Map<string, readonly [number, number]>();
  for (const spec of VISUAL_PACK_SPRITESHEETS) {
    // Baseline lock for all explicit manifest origins + existing 64x64 Thomas/Khaterine sheets (y=60 -> 0.9375)
    let origin: readonly [number, number] | undefined;
    if (spec.originX !== undefined && spec.originY !== undefined) {
      origin = [spec.originX, spec.originY] as const;
    } else if (
      (spec.id.startsWith('thomas_') || spec.id.startsWith('khaterine_')) &&
      spec.frameWidth === 64 &&
      spec.frameHeight === 64
    ) {
      origin = [0.5, 0.9375] as const;
    }
    if (origin) {
      map.set(spec.id, origin);
      if (spec.subAnimations) {
        for (const sub of spec.subAnimations) {
          map.set(sub.key, origin);
        }
      }
    }
  }
  map.set('thomas_walk_anim', [0.5, 0.9375] as const);
  return map;
})();

/**
 * Returns the exact normalized foot-pivot origin `[originX, originY]` for an animation/texture key
 * so switching across cell sizes (e.g. `64x64` -> `96x96` `khaterine_echo_vortex`, or `48x48` -> `64x64` `npc_martin_attack`)
 * keeps the character's feet locked to the exact ground pixel without vertical jitter.
 */
export function getVisualPackAnimOrigin(animOrTexKey: string): readonly [number, number] | undefined {
  return ANIM_ORIGIN_MAP.get(animOrTexKey);
}

export function registerVisualPackAnimations(scene: Phaser.Scene): void {
  for (const spec of VISUAL_PACK_SPRITESHEETS) {
    if (spec.frames <= 1 || spec.frameRate <= 0) continue;
    if (!scene.textures.exists(spec.id)) continue;

    if (spec.subAnimations && spec.subAnimations.length > 0) {
      for (const sub of spec.subAnimations) {
        if (!scene.anims.exists(sub.key)) {
          scene.anims.create({
            key: sub.key,
            frames: scene.anims.generateFrameNumbers(spec.id, { start: sub.start, end: sub.end }),
            frameRate: sub.frameRate,
            repeat: sub.repeat
          });
        }
      }
      continue;
    }

    // Register under exact id (e.g. 'thomas_idle', 'thomas_walk', 'hound_patrol')
    if (!scene.anims.exists(spec.id)) {
      scene.anims.create({
        key: spec.id,
        frames: scene.anims.generateFrameNumbers(spec.id, { start: 0, end: spec.frames - 1 }),
        frameRate: spec.frameRate,
        repeat: spec.repeat
      });
    }
  }

  // Legacy alias used by older calls
  if (!scene.anims.exists('thomas_walk_anim') && scene.textures.exists('thomas_walk')) {
    scene.anims.create({
      key: 'thomas_walk_anim',
      frames: scene.anims.generateFrameNumbers('thomas_walk', { start: 0, end: 7 }),
      frameRate: 10,
      repeat: -1
    });
  }
}

/**
 * Planned expansion slots for Acts II - V dedicated PNG sprite sheets
 * (see Mejoras a futuro/Mejoras visuales/DISENOS_FALTANTES_Y_REQUERIDOS_CANON_COMPLETO.md).
 * Move entries into VISUAL_PACK_SPRITESHEETS once their PNG files are added under public/assets/.
 */
export const FUTURE_CANON_VISUAL_EXPANSION_SLOTS: readonly SpriteSheetSpec[] = [
  { id: 'crucible_idle', url: '/assets/enemies/crucible_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1 },
  { id: 'vane_idle', url: '/assets/enemies/vane_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1 },
  { id: 'malphas_idle', url: '/assets/enemies/malphas_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 8, repeat: -1 },
  { id: 'astaroth_idle', url: '/assets/enemies/astaroth_idle.png', frameWidth: 128, frameHeight: 128, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'shalem_lion_idle', url: '/assets/characters/shalem_lion_idle.png', frameWidth: 96, frameHeight: 96, frames: 6, frameRate: 10, repeat: -1 },
  { id: 'martin_ally_idle', url: '/assets/characters/martin_ally_idle.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 8, repeat: -1 },
  { id: 'tobias_ally_idle', url: '/assets/characters/tobias_ally_idle.png', frameWidth: 64, frameHeight: 64, frames: 4, frameRate: 8, repeat: -1 }
];
