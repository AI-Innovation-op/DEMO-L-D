import * as THREE from 'three';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import {
  resolveDynamic3DSoundscape,
  ACT_SOUNDSCAPE_CATALOG,
  SoundscapeTrackId
} from '../../domain/audio/ActSoundscapeCatalog';
import { Inventory, CANONICAL_WILLOW_RELIC } from '../../domain/inventory/Inventory';
import { Progression } from '../../domain/progression/Progression';
import {
  ChronicleManager,
  CANONICAL_ACHIEVEMENTS,
  CanonicalAchievementSpec
} from '../../domain/progression/ChronicleAchievements';
import { HeroType } from '../../domain/progression/Skill';
import { GameSaveManager } from '../../infrastructure/storage/GameSaveManager';
import { CrossModeSaveBridge } from '../../domain/save/CrossModeSaveBridge';
import { resolvePublicAssetUrl } from '../../infrastructure/assets/AssetPathResolver';
import { i18n } from '../../domain/i18n/I18nService';
import { I18nDomTranslator } from '../ui/I18nDomTranslator';
import { GamepadInputAdapter3D, GamepadFrameState3D } from '../../infrastructure/input/GamepadInputAdapter3D';
import { Party } from '../../domain/party/Party';
import { HeroId, HERO_DEFINITIONS } from '../../domain/party/HeroCombatState';
import { MorwennaEncounter } from '../../domain/encounters/MorwennaEncounter';
import { AlchemyPot } from '../../domain/alchemy/AlchemyPot';
import { CANONICAL_MATERIALS } from '../../domain/alchemy/AlchemyRecipe';
import { DungeonAreaManager, DungeonArea } from '../../domain/encounters/DungeonAreaManager';
import { SpikeTrap } from '../../domain/encounters/SpikeTrap';
import { CatacombInquisitor } from '../../domain/encounters/CatacombInquisitor';
import { RootProwler } from '../../domain/encounters/RootProwler';
import { CrucibleGuardian, CaptainVane, RexMalphas, AstarothTitan } from '../../domain/encounters/ActBosses';
import { CanonChapterManager } from '../../domain/story/CanonChapterCompendium';
import {
  resolveActiveCampaignObjective,
  CAMPAIGN_PROLOGUE_SLIDES,
  CampaignObjective3D
} from '../../domain/story/CampaignSequence3D';
import {
  ACT_SECONDARY_ENEMY_SPECS_3D,
  ACT_COMPANION_ANCHORS_3D,
  CINEMATIC_CAMERA_BEATS_3D,
  ActEnemySpawnSpec3D,
  ActCompanionAnchorSpec3D,
  CinematicBeatSpec3D,
  LoreChoiceBranch3D
} from '../../domain/story/ActEncountersAndLore3D';
import { ArsenalManager, ArrowType } from '../../domain/combat/ArsenalManager';
import { CombatFlowController3D, THOMAS_COMBO_SPECS_3D, ThomasComboStep3D } from '../../domain/combat/CombatFlowController3D';
import { ThreeVisualDesignSystem } from './ThreeVisualDesignSystem';
import { VISUAL_PACK_3D_CONCEPTS } from '../assets/VisualPackCatalog';
import { GothicArticulatedRig3D } from './GothicArticulatedRig3D';
import { GothicMaterialLibrary3D } from './GothicMaterialLibrary3D';
import {
  GothicModelLoader3D,
  CANONICAL_GLB_SLOTS,
  CanonicalGlbSlotId
} from './GothicModelLoader3D';
import { HudCompactController3D } from './HudCompactController3D';
import { CombatSpectacleVfx3D } from './CombatSpectacleVfx3D';
import { GothicArchitectureBuilder3D } from './GothicArchitectureBuilder3D';
import { CameraOcclusionResolver3D } from './CameraOcclusionResolver3D';

export interface CombatStats3D {
  health: number;
  maxHealth: number;
  posture: number;
  maxPosture: number;
  isGuarding: boolean;
  isDodging: boolean;
  isArmed: boolean;
}

export interface Projectile3D {
  mesh: THREE.Group;
  light: THREE.PointLight;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  damage: number;
  isHeavy: boolean;
  arrowType?: ArrowType;
  isThrownFlask?: boolean;
  trailTimer?: number;
  isCounterShot?: boolean;
}

export interface DestructibleProp3D {
  id: string;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  radius: number;
  isDestroyed: boolean;
  name: string;
}

export interface DebrisParticle3D {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Computes deterministic 3D terrain height for vertical sub-sectors across Acts I, II and V:
 * - Act I (`surface`): Colina del Viejo Roble ascends smoothly from 0.0m to +2.2m.
 * - Act II (`belltower_summit`): Helical western stone stairs ascend smoothly to Elowen's Salt Cell (+2.8m).
 * - Act V (`inverted_cathedral`): Floating marble slabs ascend progressively to +2.4m toward Astaroth.
 */
export function computeWorldTerrainHeight(area: DungeonArea, x: number, z: number): number {
  if (area === 'surface') {
    if (x > 4.5 && z >= 0.4 && z <= 9.6) {
      const t = THREE.MathUtils.clamp((x - 4.5) / 3.9, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      return smooth * 2.2;
    }
  } else if (area === 'belltower_summit') {
    if (x < -2.6 && z <= -192.0 && z >= -205.5) {
      const t = THREE.MathUtils.clamp((-192.0 - z) / 8.5, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      return smooth * 2.8;
    }
  } else if (area === 'inverted_cathedral') {
    if (z <= -368.0) {
      const t = THREE.MathUtils.clamp((-368.0 - z) / 28.0, 0, 1);
      return t * 2.4;
    }
  }
  return 0;
}

/**
 * Evaluates whether a pushed enemy on the Great Stone Bridge (Act III) has crossed a broken
 * balustrade gap (`z ∈ [-249, -241]` or `z ∈ [-265, -255]`) or outer precipice edge (`|x| >= 4.3`).
 */
export function isBridgeAbyssDropZone(x: number, z: number): boolean {
  const absX = Math.abs(x);
  const inBrokenGap = (z >= -249 && z <= -241) || (z >= -265 && z <= -255);
  return (inBrokenGap && absX >= 4.1) || absX >= 4.3;
}

/**
 * Computes damage multiplier against Rex Malphas in Act IV based on destroyed narcotic braziers
 * (+15% per brazier, capped at 3 braziers = +45%).
 */
export function computeMalphasBrazierMultiplier(destroyedBraziers: number): number {
  const clamped = Math.max(0, Math.min(3, Math.floor(destroyedBraziers)));
  return 1 + clamped * 0.15;
}

export type InputContext = 'gameplay' | 'paused' | 'prologue' | 'dialogue' | 'inventory' | 'skillTree' | 'alchemy' | 'compendium' | 'designs' | 'moralDilemma' | 'defeated';

export class Oakhaven3DExperience {
  private container: HTMLElement;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private clock!: THREE.Clock;
  private audio: WebAudioSoundAdapter;

  // Inventory & Relics System
  private inventory: Inventory = Inventory.createDefault();
  private isInventoryOpen: boolean = false;
  private attackBuffMultiplier: number = 1.0;
  private attackBuffTimer: number = 0;

  // Alchemy & Apothecary System (Elowen's Cauldron)
  private alchemyPot: AlchemyPot = new AlchemyPot();
  private isAlchemyOpen: boolean = false;
  private alchemyModalEl?: HTMLDivElement;
  private cauldronGroup!: THREE.Group;
  private cauldronLight!: THREE.PointLight;
  private cauldronVapors: { mesh: THREE.Mesh; basePos: THREE.Vector3; speed: number; phase: number }[] = [];

  // Camera & View Settings (OpenLara & Vice City Architecture — Default Third-Person Close Camera)
  private cameraMode: 'isometric' | 'third_person' = 'third_person';
  private targetCameraPos = new THREE.Vector3();
  private targetCameraLook = new THREE.Vector3();
  private currentCameraLook = new THREE.Vector3(0, 1.4, 4);
  private cameraYaw: number = 0;
  private targetCameraYaw: number = 0;
  private isPointerDragging: boolean = false;
  private pointerDragStartX: number = 0;
  private lastManualOrbitTime: number = 0;

  // Combat Lock-On Targeting System ([R] / Right-Click)
  private isLockOnActive: boolean = false;
  private lockedTargetGroup?: THREE.Object3D;
  private lockOnRingMesh!: THREE.Mesh;

  // Dual Hero System (Thomas & Khaterine) & OpenLara Articulated 3D Rigs
  public get activeHero(): 'thomas' | 'khaterine' {
    return (this.party.getActiveHeroId() === 'khaterine' ? 'khaterine' : 'thomas');
  }
  private playerGroup!: THREE.Group;
  private playerBody!: THREE.Object3D;
  private thomasModelGroup!: THREE.Group;
  private khaterineModelGroup!: THREE.Group;
  private thomasRig!: GothicArticulatedRig3D;
  private khaterineRig!: GothicArticulatedRig3D;
  private khaterineBowMesh!: THREE.Group;
  private wardBarrierMesh!: THREE.Mesh;
  private thomasNpcGroup!: THREE.Group;
  private playerSwordMesh!: THREE.Group;
  private playerFistsGroup!: THREE.Group;
  private playerLight!: THREE.PointLight;
  public party: Party = new Party('thomas');
  public morwennaEncounter: MorwennaEncounter = new MorwennaEncounter(280);

  public get playerStats(): CombatStats3D {
    const active = this.party.getActiveHero();
    const id = this.party.getActiveHeroId();
    const bonusHp = this.progression && (id === 'thomas' || id === 'khaterine')
      ? this.progression.getMaxHealthBonus(id as HeroType)
      : 0;
    return {
      get health() { return active.health; },
      set health(v: number) { active.health = v; },
      get maxHealth() { return HERO_DEFINITIONS[id].baseMaxHealth + bonusHp; },
      set maxHealth(_v: number) {},
      get posture() { return active.posture; },
      set posture(v: number) { active.posture = v; },
      get maxPosture() { return HERO_DEFINITIONS[id].baseMaxPosture; },
      set maxPosture(_v: number) {},
      get isGuarding() { return active.isGuarding; },
      set isGuarding(v: boolean) { active.isGuarding = v; },
      get isDodging() { return active.isDodging; },
      set isDodging(v: boolean) { active.isDodging = v; },
      get isArmed() { return active.isArmed; },
      set isArmed(v: boolean) { active.isArmed = v; }
    };
  }
  private playerVelocity = new THREE.Vector3();
  private isPlayerAttacking: boolean = false;
  private attackCooldown: number = 0;
  private dodgeTimer: number = 0;
  private lastGuardTime: number = 0;

  // Dropped Sword in 3D
  private droppedSwordGroup?: THREE.Group;
  private droppedSwordLight?: THREE.PointLight;

  // Abyssal Ranged Projectiles & Destructible Environment
  private projectiles: Projectile3D[] = [];
  private destructibles: DestructibleProp3D[] = [];
  private debrisParticles: DebrisParticle3D[] = [];

  // Enemy 1: Ash Prowler (Sabueso de Ceniza con Patrulla)
  private enemyGroup!: THREE.Group;
  private enemyHealth: number = 120;
  private enemyMaxHealth: number = 120;
  private enemyState: 'PATROL' | 'ALERT' | 'CHASE' | 'WINDUP' | 'ATTACK' | 'RECOVERY' | 'STUNNED' | 'DEAD' | 'RETURNING' = 'PATROL';
  private enemyTimer: number = 0;
  private enemyWarningMesh!: THREE.Mesh;
  private enemyHpBarContainer!: HTMLDivElement;
  private enemyHpBarFill!: HTMLDivElement;
  private enemyWaypoints: THREE.Vector3[] = [new THREE.Vector3(-1.2, 0, -4.5), new THREE.Vector3(1.2, 0, -9.5)];
  private enemyCurrentWaypointIndex: number = 0;

  // Enemy 2: Censer Bearer Cultist (Cultista del Incensario con Patrulla)
  private cultistGroup!: THREE.Group;
  private cultistHealth: number = 90;
  private cultistMaxHealth: number = 90;
  private cultistState: 'PATROL' | 'ALERT' | 'CHASE' | 'WINDUP' | 'ATTACK' | 'RECOVERY' | 'STUNNED' | 'DEAD' | 'RETURNING' = 'PATROL';
  private cultistTimer: number = 0;
  private cultistWarningMesh!: THREE.Mesh;
  private cultistCenserMesh!: THREE.Group;
  private cultistCenserLight!: THREE.PointLight;
  private cultistWaypoints: THREE.Vector3[] = [new THREE.Vector3(-2.4, 0, -11.0), new THREE.Vector3(2.4, 0, -15.0)];
  private cultistCurrentWaypointIndex: number = 0;
  private cultistHpBarContainer?: HTMLDivElement;
  private cultistHpBarFill?: HTMLDivElement;

  // Enemy 3: Chain Zealot Flagellant (Flagelante con Cadena y Mangual)
  private zealotGroup!: THREE.Group;
  private zealotHealth: number = 130;
  private zealotMaxHealth: number = 130;
  private zealotState: 'PATROL' | 'ALERT' | 'CHASE' | 'WINDUP' | 'ATTACK' | 'RECOVERY' | 'STUNNED' | 'DEAD' | 'RETURNING' = 'PATROL';
  private zealotTimer: number = 0;
  private zealotWarningMesh!: THREE.Mesh;
  private zealotChainGroup!: THREE.Group;
  private zealotFlailBallMesh!: THREE.Mesh;
  private zealotWaypoints: THREE.Vector3[] = [new THREE.Vector3(-2.8, 0, -16.0), new THREE.Vector3(2.8, 0, -19.5)];
  private zealotCurrentWaypointIndex: number = 0;
  private zealotHpBarContainer?: HTMLDivElement;
  private zealotHpBarFill?: HTMLDivElement;

  // Progression & Skill Tree System
  private progression: Progression = Progression.createDefault();
  private isSkillTreeOpen: boolean = false;
  private skillTreeModalEl?: HTMLDivElement;

  // Sanctuary Checkpoint Altar Light
  private sanctuaryCrossLight?: THREE.PointLight;

  // Shalem 3D (Gato Guía)
  private shalemGroup!: THREE.Group;
  private shalemTail!: THREE.Mesh;
  private shalemSpoke: boolean = false;

  // Interactive Characters 3D (Elowen, Cedric, Khaterine, Thomas NPC)
  private elowenGroup!: THREE.Group;
  private elowenLight!: THREE.PointLight;
  private hasTalkedToElowen3D: boolean = false;

  private cedricGroup!: THREE.Group;
  private cedricLanternLight!: THREE.PointLight;
  private hasTalkedToCedric3D: boolean = false;

  private khaterineGroup!: THREE.Group;
  private hasTalkedToKhaterine3D: boolean = false;
  private hasTalkedToThomas3D: boolean = false;

  // Boss 3D (Madre Morwenna en la Gran Pira & Fase 2 Desatada)
  private morwennaGroup!: THREE.Group;
  private morwennaHealth: number = 280;
  private morwennaMaxHealth: number = 280;
  private morwennaPhase: 1 | 2 = 1;
  private morwennaState:
    | 'DORMANT'
    | 'CHASE'
    | 'WINDUP'
    | 'ATTACK'
    | 'RECOVERY'
    | 'STUNNED'
    | 'PHASE2_TRANSITION'
    | 'DEAD' = 'DORMANT';
  private morwennaTimer: number = 0;
  private morwennaCrucibleLight!: THREE.PointLight;
  private morwennaWarningMesh!: THREE.Mesh;
  private morwennaHpBarContainer?: HTMLDivElement;
  private morwennaHpBarFill?: HTMLDivElement;
  private morwennaFlameWingsGroup?: THREE.Group;
  private morwennaFlameSwordMesh?: THREE.Mesh;
  private morwennaThornHaloMesh?: THREE.Mesh;
  private morwennaEyeL!: THREE.Mesh;
  private morwennaEyeR!: THREE.Mesh;
  private morwennaAttackPattern: 'CRUCIBLE_STRIKE' | 'WHIRLWIND' | 'FLAME_GEYSERS' | 'LUNGE' = 'CRUCIBLE_STRIKE';
  private flameGeysers: Array<{ markerMesh: THREE.Mesh; pillarMesh: THREE.Mesh; pos: THREE.Vector3; timer: number; hasErupted: boolean }> = [];

  // Cemetery & Crypts Expansion (North of Pyre)
  private cemeteryGateLeft!: THREE.Group;
  private cemeteryGateRight!: THREE.Group;
  private cemeteryGateOpen: boolean = false;

  // Enemy 4: Crypt Penitent (Penitente de la Cripta)
  private skeletonGroup!: THREE.Group;
  private skeletonHealth: number = 130;
  private skeletonMaxHealth: number = 130;
  private skeletonState: 'PATROL' | 'ALERT' | 'CHASE' | 'WINDUP' | 'ATTACK' | 'RECOVERY' | 'STUNNED' | 'DEAD' = 'PATROL';
  private skeletonTimer: number = 0;
  private skeletonWarningMesh!: THREE.Mesh;
  private skeletonWaypoints: THREE.Vector3[] = [];
  private skeletonCurrentWaypointIndex: number = 0;
  private skeletonHpBarContainer?: HTMLDivElement;
  private skeletonHpBarFill?: HTMLDivElement;
  private skeletonSwordMesh!: THREE.Mesh;

  // Subterranean Crypts (Dungeon Crawler Expansion)
  private dungeonAreaManager: DungeonAreaManager = new DungeonAreaManager();
  private spikeTraps: { trap: SpikeTrap; meshGroup: THREE.Group; spikeMeshes: THREE.Mesh[] }[] = [];
  private inquisitorEncounter: CatacombInquisitor = new CatacombInquisitor();
  private inquisitorGroup!: THREE.Group;
  private inquisitorHpBarContainer?: HTMLDivElement;
  private inquisitorHpBarFill?: HTMLDivElement;
  private inquisitorWarningMesh!: THREE.Mesh;
  private inquisitorSlamTelegraphMesh!: THREE.Mesh;
  private inquisitorTimer: number = 0;
  private inquisitorSpecialCooldown: number = 4.0;
  private cryptInteriorGroup!: THREE.Group;
  private cryptSarcophagusLootGroup!: THREE.Group;
  private cryptSarcophagusAmbushGroup!: THREE.Group;
  private cryptAmbushSkeletonGroup!: THREE.Group;
  private cryptAmbushAwakened: boolean = false;
  private cryptAmbushDead: boolean = false;
  private cryptAmbushHp: number = 70;
  private cryptAmbushTimer: number = 0;
  private isZoneTransitioning: boolean = false;
  private zoneTransitionOverlay?: HTMLDivElement;
  private zoneTitleEl?: HTMLDivElement;
  private zoneSubtitleEl?: HTMLDivElement;

  // Black Willow Forest & Root Prowler (Zone 3 Expansion)
  private rootProwlerEncounter: RootProwler = new RootProwler();
  private rootProwlerGroup!: THREE.Group;
  private rootProwlerHpBarContainer?: HTMLDivElement;
  private rootProwlerHpBarFill?: HTMLDivElement;
  private rootProwlerWarningMesh!: THREE.Mesh;
  private rootProwlerEyesLight!: THREE.PointLight;
  private rootProwlerTimer: number = 0;
  private rootProwlerPatrolDir: number = 1;
  private blackWillowForestGroup!: THREE.Group;
  private willowSporesPoints!: THREE.Points;
  private willowRelicMeshGroup!: THREE.Group;
  private sisterAltarGroup!: THREE.Group;
  private daggerVortexMeshGroup!: THREE.Group;
  private isDaggerVortexActive: boolean = false;
  private daggerVortexTimer: number = 0;
  private daggerVortexCooldown: number = 0;

  // Canonical 20-Chapter Compendium System
  private canonChapterManager: CanonChapterManager = new CanonChapterManager();
  private compendiumModalEl?: HTMLDivElement;
  private isCompendiumOpen: boolean = false;
  private currentCanonChapterId: number = 1;

  // Act II: Campanario del Sur & Guardián del Crisol
  private belltowerGroup!: THREE.Group;
  private crucibleGuardianEncounter: CrucibleGuardian = new CrucibleGuardian();
  private crucibleGuardianGroup!: THREE.Group;
  private crucibleHpBarContainer?: HTMLDivElement;
  private crucibleHpBarFill?: HTMLDivElement;
  private crucibleTimer: number = 0;
  private crucibleWarningMesh?: THREE.Mesh;
  private willowBirdMesh?: THREE.Group;
  private crucibleSlagLight?: THREE.PointLight;

  // Act III: Gran Puente de Piedra & Capitán Áureo Vane
  private greatStoneBridgeGroup!: THREE.Group;
  private captainVaneEncounter: CaptainVane = new CaptainVane();
  private captainVaneGroup!: THREE.Group;
  private vaneHpBarContainer?: HTMLDivElement;
  private vaneHpBarFill?: HTMLDivElement;
  private vaneTimer: number = 0;
  private vaneWarningMesh?: THREE.Mesh;
  private vaneShieldMesh?: THREE.Mesh;

  // Act IV: Londinium & Rex Malphas (Alaric)
  private londiniumCitadelGroup!: THREE.Group;
  private rexMalphasEncounter: RexMalphas = new RexMalphas();
  private rexMalphasGroup!: THREE.Group;
  private malphasHpBarContainer?: HTMLDivElement;
  private malphasHpBarFill?: HTMLDivElement;
  private malphasTimer: number = 0;
  private malphasWarningMesh?: THREE.Mesh;
  private malphasWarpRingMesh?: THREE.Mesh;

  // Act V: La Catedral Invertida & Astaroth (Sol del Abismo)
  private invertedCathedralGroup!: THREE.Group;
  private astarothEncounter: AstarothTitan = new AstarothTitan();
  private astarothGroup!: THREE.Group;
  private astarothHpBarContainer?: HTMLDivElement;
  private astarothHpBarFill?: HTMLDivElement;
  private astarothTimer: number = 0;
  private astarothWarningMesh?: THREE.Mesh;
  private astarothCoreLight?: THREE.PointLight;
  private astarothCoronaMesh?: THREE.Mesh;
  private dawnGreyTearMesh?: THREE.Mesh;
  private albaGrisBladeMesh?: THREE.Group;
  private hasForgedAlbaGris: boolean = false;
  private hasCollectedWillowBird: boolean = false;
  private hasFreedRefugees: boolean = false;
  private hasClearedMirrorGallery: boolean = false;

  // 3D Proximity Interactions & Modals
  private activeInteractTarget?: 'elowen' | 'cauldron' | 'cedric' | 'shalem' | 'khaterine' | 'thomas' | 'sword' | 'finisher' | 'cemetery_gate' | 'crypt_entrance' | 'crypt_exit' | 'crypt_sarcophagus_loot' | 'crypt_sarcophagus_ambush' | 'crypt_to_forest' | 'forest_to_crypt' | 'sister_altar' | 'forest_to_belltower' | 'belltower_to_forest' | 'elowen_cell' | 'burned_barn_slab' | 'crucible_furnace' | 'belltower_to_bridge' | 'refugees_cart' | 'vane_gate' | 'mirror_gallery' | 'astral_throne' | 'dawn_grey_altar' | 'black_sun_core' | 'villager_gedeon' | 'villager_marta' | 'oak_hill_bench' | 'tri_hero_synergy' | 'act_companion';
  private proximityBadgeEl?: HTMLDivElement;
  private dialogueModalEl?: HTMLDivElement;
  private inventoryModalEl?: HTMLDivElement;
  private isDialogueOpen: boolean = false;
  private isPlayerDefeated: boolean = false;

  // Multi-Sector Oakhaven, Dawn-to-Midnight Tempo & Chapter XX Moral Dilemma
  private oakhavenNarrativePhase: 'DAWN_CALM' | 'MIDNIGHT_SIEGE' | 'FIRST_DAWN_EPILOGUE' = 'DAWN_CALM';
  private hasDeliveredBirdOnOakHill: boolean = false;
  private oakHillGroup!: THREE.Group;
  private oakHillSunbeamMesh?: THREE.Mesh;
  private villagerGedeonGroup!: THREE.Group;
  private villagerMartaGroup!: THREE.Group;
  private hasHealedGedeon: boolean = false;
  private hasHealedMarta: boolean = false;
  private currentSubSectorLabel: string = 'ATRIO DE LA PARROQUIA DE SAN JUDE (CAP. I)';
  private isMoralDilemmaOpen: boolean = false;
  private moralDilemmaModalEl?: HTMLDivElement;
  private hasTriggeredCrucibleGearJam: boolean = false;
  private hasTriggeredTriHeroSynergy: boolean = false;
  private ambientLightRef?: THREE.AmbientLight;
  private hemiLightRef?: THREE.HemisphereLight;
  private moonLightRef?: THREE.DirectionalLight;
  private pyreLightRef?: THREE.PointLight;

  // Phase 2 - 4 World Architecture States (Acts II - V & Articulated Boss Rigs)
  private hasInspectedBurnedBarn: boolean = false;
  private bridgeGuards: Array<{
    id: string;
    group: THREE.Group;
    rig: GothicArticulatedRig3D;
    hp: number;
    maxHp: number;
    isDead: boolean;
    fallingToAbyss: boolean;
    fallVelocity: number;
    attackTimer: number;
  }> = [];
  private martinAllyGroup?: THREE.Group;
  private martinAllyRig?: GothicArticulatedRig3D;
  private tobiasAllyGroup?: THREE.Group;
  private tobiasAllyRig?: GothicArticulatedRig3D;
  private bridgeAlliesAttackTimer: number = 0;
  private bridgeWindParticles?: THREE.Points;
  private destroyedNarcoticBraziersCount: number = 0;
  private hypnotizedCitizens: Array<{ id: string; group: THREE.Group; hazeLight: THREE.PointLight; awakened: boolean }> = [];
  private shatteredGuiltMirrors: number = 0;
  private shalemLionGroup?: THREE.Group;
  private isShalemLionActive: boolean = false;
  private shalemLionAttackTimer: number = 0;
  private epilogueFlowersGroup?: THREE.Group;
  private bossRigs: Partial<Record<'crucible' | 'vane' | 'malphas', GothicArticulatedRig3D>> = {};

  // Sequential 3D Story Campaign Director (Prologue -> Chapters I-XX -> First Dawn Epilogue)
  private hasVisitedApothecary3D: boolean = false;
  private isPrologueOpen: boolean = false;
  private prologueSlideIndex: number = 0;
  private prologueModalEl?: HTMLDivElement;
  private chapterBannerEl?: HTMLDivElement;
  private chapterBannerTimer: number = 0;
  private announcedChapterIds: Set<number> = new Set();
  private storyBeaconGroup?: THREE.Group;
  private storyBeaconBeamMat?: THREE.MeshBasicMaterial;
  private storyBeaconDiamond?: THREE.Mesh;
  private storyBeaconRingMat?: THREE.MeshBasicMaterial;
  private storyBeaconLight?: THREE.PointLight;
  private activeCampaignObjective?: CampaignObjective3D;
  private actTransitionPortals: Array<{
    area: DungeonArea;
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
    light: THREE.PointLight;
    isUnlocked: () => boolean;
  }> = [];

  // Acts II, IV & V Secondary Enemies, Safe-Alcove Lore Companions & 3D Cinematic Camera Director
  private actEnemies: Array<{
    spec: ActEnemySpawnSpec3D;
    group: THREE.Group;
    rig: GothicArticulatedRig3D;
    warningMesh: THREE.Mesh;
    hp: number;
    maxHp: number;
    state: 'PATROL' | 'CHASE' | 'WINDUP' | 'STUNNED' | 'DEAD';
    timer: number;
  }> = [];
  private actEnemyHpBarContainer?: HTMLDivElement;
  private actEnemyHpBarTitle?: HTMLDivElement;
  private actEnemyHpBarFill?: HTMLDivElement;
  private actCompanions: Array<{ spec: ActCompanionAnchorSpec3D; group: THREE.Group }> = [];
  private activeCompanionAnchor?: ActCompanionAnchorSpec3D;
  private cinematicCam: {
    active: boolean;
    elapsed: number;
    duration: number;
    focusPos: THREE.Vector3;
    cameraOffset: THREE.Vector3;
    lookOffsetY: number;
  } = {
    active: false,
    elapsed: 0,
    duration: 0,
    focusPos: new THREE.Vector3(),
    cameraOffset: new THREE.Vector3(),
    lookOffsetY: 1.6
  };
  private cinematicTopBarEl?: HTMLDivElement;
  private cinematicBottomBarEl?: HTMLDivElement;
  private cinematicCaptionEl?: HTMLDivElement;

  // Compact 3D HUD & Collapsible Menu / Dev Drawers
  private hudCompactController: HudCompactController3D = new HudCompactController3D(7.5);
  private cameraOcclusionResolver: CameraOcclusionResolver3D = new CameraOcclusionResolver3D();
  private isDeveloperModeVisible: boolean =
    typeof window !== 'undefined' && window.location.search.includes('dev=1');
  private hudTopLeftEl?: HTMLDivElement;
  private hudTopRightEl?: HTMLDivElement;
  private compactMenuDrawerEl?: HTMLDivElement;
  private devDrawerEl?: HTMLDivElement;
  private controlsBarEl?: HTMLDivElement;
  private sectorCompassEl?: HTMLDivElement;
  private dialogueToastContainerEl?: HTMLDivElement;

  // Dynamic Act Soundscape & Adaptive Boss Music Director
  private activeSoundscapeTrack: SoundscapeTrackId | null = null;
  private soundscapeTitleEl?: HTMLDivElement;
  private soundscapeAtmosEl?: HTMLDivElement;

  // 3D Combat Spectacle, Boss Telegraphs, Meteors & Hitstop Engine
  private combatVfx!: CombatSpectacleVfx3D;
  private gothicArch: GothicArchitectureBuilder3D = new GothicArchitectureBuilder3D();
  private combatFlow: CombatFlowController3D = new CombatFlowController3D();
  private currentComboStep3D: number = 0;
  private slowMoVignetteEl?: HTMLDivElement;
  private combatFlowBadgeEl?: HTMLDivElement;

  // Pause Menu, Chronicle Achievements & Tactical Mini-Radar
  private chronicle: ChronicleManager = new ChronicleManager();
  private isPaused: boolean = false;
  private pauseModalEl?: HTMLDivElement;
  private pauseActiveTab: 'controls' | 'chronicle' = 'controls';
  private achievementToastEl?: HTMLDivElement;
  private achievementToastTimer: number = 0;
  private cameraSensitivity: number = 1.0;
  private minimapWrapEl?: HTMLDivElement;
  private minimapCanvasEl?: HTMLCanvasElement;
  private gamepadAdapter: GamepadInputAdapter3D = new GamepadInputAdapter3D();
  private latestGamepadState: GamepadFrameState3D | null = null;
  private gamepadStatusEl?: HTMLDivElement;

  // Arsenal & Munitions Manager
  private arsenalManager: ArsenalManager = new ArsenalManager();
  private activeBurnEffects: Array<{ targetId: string; ticksLeft: number; dmgPerTick: number; timer: number }> = [];

  // Dynamic Screen Effects (Damage Vignette, Holy Flash, Screen Trauma)
  private damageVignetteEl?: HTMLDivElement;
  private holyFlashEl?: HTMLDivElement;
  private damageVignetteOpacity: number = 0;
  private holyFlashOpacity: number = 0;
  private screenTrauma: number = 0;
  private lastHeartbeatTime: number = 0;

  // Environment & Lights
  private streetLamps: { light: THREE.PointLight; mesh: THREE.Mesh; baseIntensity: number }[] = [];
  private embersParticles!: THREE.Points;

  // Input states
  private keys: { [key: string]: boolean } = {};
  private isRunning: boolean = false;
  private animationFrameId?: number;

  // Floating Damage Numbers
  private floatingTexts: { el: HTMLDivElement; pos: THREE.Vector3; life: number; maxLife: number }[] = [];

  // UI Overlays
  private uiOverlay!: HTMLDivElement;
  private i18nDomTranslator: I18nDomTranslator | null = null;
  private onExitCallback?: () => void;

  // Official Visual Pack, GLB 3D Model Pipeline (Camino B) & 3D Illumination System
  private visualDesigns: ThreeVisualDesignSystem = new ThreeVisualDesignSystem();
  private modelLoader3D: GothicModelLoader3D = new GothicModelLoader3D();
  private playerAmbientFollowLight?: THREE.PointLight;
  private isDesignsModalOpen: boolean = false;
  private designsModalEl?: HTMLDivElement;

  constructor(container: HTMLElement, onExit?: () => void) {
    this.container = container;
    this.onExitCallback = onExit;
    this.audio = WebAudioSoundAdapter.getInstance();
  }

  public init(): void {
    this.clock = new THREE.Clock();

    // 1. Scene & Atmosphere (Starts in Chapters I-II Dawn Mist over Oakhaven, shifts to Midnight Siege in Chapter III)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x222c46);
    this.scene.fog = new THREE.FogExp2(0x242e48, 0.011);
    this.combatVfx = new CombatSpectacleVfx3D(this.scene);

    // 2. Camera (3rd-Person Close Follow Camera by default — OpenLara & Vice City Architecture)
    const aspect = this.container.clientWidth / this.container.clientHeight || 16 / 9;
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.1, 180);
    this.camera.position.set(0, 2.4, 8.0);
    this.currentCameraLook.set(0, 1.35, 4.0);
    this.targetCameraLook.set(0, 1.35, 4.0);
    this.camera.lookAt(this.currentCameraLook);

    // 3. Renderer with antialiasing and shadow maps
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.55;
    this.container.appendChild(this.renderer.domElement);

    // 4. Build Environment & World
    this.createLighting();
    this.createStreetEnvironment();
    this.gothicArch.enhanceOakhavenSanJudeAct1(this.scene);
    this.createOldOakHillAndVillagers();
    this.createSceneryProps();
    this.createEmbers();
    this.createLockOnTargetingRing();

    // 5. Build Characters & Allies
    this.createPlayer();
    this.createEnemy();
    this.createCultistEnemy();
    this.createZealotEnemy();
    this.createShalem();
    this.createElowen();
    this.createAlchemyCauldron();
    this.createCedric();
    this.createKhaterine();
    this.createThomasNPC();
    this.createBossMorwenna();
    this.createCemeteryAndCrypts();
    this.createSkeletonEnemy();
    this.createCryptInterior();
    this.createInquisitorBoss();
    this.createCryptAmbushSkeleton();
    this.createBlackWillowForest();
    this.createRootProwlerBeast();
    this.createDaggerVortexMesh();

    // Acts II - V Canonical Expansions
    this.createBelltowerAct2();
    this.createCrucibleGuardianBoss();
    this.createGreatStoneBridgeAct3();
    this.createCaptainVaneBoss();
    this.createLondiniumCitadelAct4();
    this.createRexMalphasBoss();
    this.createInvertedCathedralAct5();
    this.createAstarothBoss();
    this.createStoryWaypointBeacon();
    this.createActTransitionPortals();
    this.createActSecondaryEnemies3D();
    this.createActCompanionAnchors3D();
    this.setupOfficial3DVisualDesigns();

    // 6. Build 3D UI Overlay
    this.createUIOverlay();
    this.chronicle.setOnUnlock(spec => this.showAchievementToast(spec));
    const hadExistingSave = GameSaveManager.hasSave();
    this.loadSavedSanctuaryState();

    // 7. Bind Inputs
    this.bindInputs();

    // 8. Start Dynamic Atmospheric Soundscape & Sequential Campaign Entry
    this.syncDynamicSoundscape();
    this.syncCampaignSequence(0.016);
    if (!hadExistingSave) {
      this.openPrologueModal(0);
    } else {
      this.showCinematicChapterBanner(this.currentCanonChapterId);
    }

    this.isRunning = true;
    this.animate();
  }

  // =========================================================================
  // LIGHTING & ATMOSPHERE
  // =========================================================================
  private createLighting(): void {
    // Brightened gothic dawn/moon & sky illumination
    const ambient = new THREE.AmbientLight(0x64588c, 2.6);
    this.scene.add(ambient);
    this.ambientLightRef = ambient;

    const hemi = new THREE.HemisphereLight(0xb8d0f8, 0x4c3c68, 2.1);
    this.scene.add(hemi);
    this.hemiLightRef = hemi;

    // Moon / Dawn Directional Light casting crisp shadows
    const moonLight = new THREE.DirectionalLight(0xaac4ee, 2.65);
    moonLight.position.set(-15, 22, -10);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.width = 1024;
    moonLight.shadow.mapSize.height = 1024;
    moonLight.shadow.camera.near = 0.5;
    moonLight.shadow.camera.far = 50;
    moonLight.shadow.camera.left = -18;
    moonLight.shadow.camera.right = 18;
    moonLight.shadow.camera.top = 18;
    moonLight.shadow.camera.bottom = -18;
    moonLight.shadow.bias = -0.0005;
    this.scene.add(moonLight);
    this.moonLightRef = moonLight;

    // Player-following fill light so every zone (Crypts, Forest, Belltower, Bridge, Londinium, Cathedral) is clearly illuminated
    this.playerAmbientFollowLight = new THREE.PointLight(0xffeedd, 2.6, 30);
    this.playerAmbientFollowLight.position.set(0, 4.8, 4);
    this.scene.add(this.playerAmbientFollowLight);

    // Great Pyre at the end of the street (Z = -22)
    // Sculpted HD-2D stone hearth + charred timber logs + glowing ember coal bed
    // leaving Kevin's animated `prop_great_pyre.png` billboard completely unobstructed!
    const pyreLight = new THREE.PointLight(0xff5511, 5.8, 36);
    pyreLight.position.set(0, 3.2, -22);
    this.scene.add(pyreLight);
    this.pyreLightRef = pyreLight;

    const pyreStoneTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 3, 1);
    const pyreStoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 3, 1);
    const pyreBarkTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_oak_bark', 1, 2);

    const pyreHearthMat = new THREE.MeshStandardMaterial({
      color: 0xbcb6c8,
      ...(pyreStoneTex ? { map: pyreStoneTex } : { color: 0x362f42 }),
      ...(pyreStoneBump ? { bumpMap: pyreStoneBump, bumpScale: 0.06 } : {}),
      roughness: 0.9
    });
    const pyreHearth = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.55, 0.52, 8), pyreHearthMat);
    pyreHearth.position.set(0, 0.26, -22);
    pyreHearth.castShadow = true;
    pyreHearth.receiveShadow = true;
    this.scene.add(pyreHearth);

    // Subtle dark charred-ash pit inside the octagonal stone hearth (lets prop_great_pyre.png logs & flames shine cleanly)
    const emberBed = new THREE.Mesh(
      new THREE.CylinderGeometry(1.52, 1.62, 0.08, 8),
      new THREE.MeshStandardMaterial({
        color: 0x1f0d09,
        ...(pyreBarkTex ? { map: pyreBarkTex } : {}),
        emissive: 0x8f2806,
        emissiveIntensity: 0.55,
        roughness: 0.95
      })
    );
    emberBed.position.set(0, 0.52, -22);
    this.scene.add(emberBed);
  }

  // =========================================================================
  // STREET ENVIRONMENT (OAKHAVEN HD-2D COBBLESTONES & TUDOR GOTHIC COTTAGES)
  // =========================================================================
  private createStreetEnvironment(): void {
    // 1. Crisp HD-2D Moonlit Cobblestone Street + Raised Mossy Stone Curbs
    const groundTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_cobblestone_street', 6, 18);
    const groundBump = GothicMaterialLibrary3D.getSurfaceTexture('cobblestone', 6, 18);
    const curbStoneTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 18, 1);

    const groundGeo = new THREE.PlaneGeometry(16, 50);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xd8d2e8,
      ...(groundTex ? { map: groundTex } : { color: 0x282338 }),
      ...(groundBump ? { bumpMap: groundBump, bumpScale: 0.055 } : {}),
      roughness: 0.88,
      metalness: 0.14
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -2);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Raised stone street curbs lining both sides of Oakhaven road
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xc2bccf,
      ...(curbStoneTex ? { map: curbStoneTex } : { color: 0x3a344a }),
      roughness: 0.9
    });
    [-5.15, 5.15].forEach(cx => {
      if (cx > 0) {
        // Leave eastern opening at z = 2.6..7.6 for the Colina del Viejo Roble trail
        const northCurb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 26), curbMat);
        northCurb.position.set(cx, 0.08, -10.5);
        northCurb.receiveShadow = true;
        const southCurb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 9), curbMat);
        southCurb.position.set(cx, 0.08, 12.2);
        southCurb.receiveShadow = true;
        this.scene.add(northCurb, southCurb);
      } else {
        const westCurb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 40), curbMat);
        westCurb.position.set(cx, 0.08, -3.5);
        westCurb.receiveShadow = true;
        this.scene.add(westCurb);
      }
    });

    // 2. Textured HD-2D Tudor Gothic Cottages along the street (leaving East open at z = 5 for Old Oak Hill path)
    const tudorTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_tudor_facade', 1, 1);
    const tudorBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 2, 2);
    const slateTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_slate_roof', 2, 2);
    const slateBump = GothicMaterialLibrary3D.getSurfaceTexture('cobblestone', 2, 2);
    const barkTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_oak_bark', 1, 2);
    const windowTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_leaded_window', 1, 1);
    const doorTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_cottage_door', 1, 1);
    const chimneyTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 1, 2);

    const houseMat = new THREE.MeshStandardMaterial({
      color: 0xd9d2e8,
      ...(tudorTex ? { map: tudorTex } : { color: 0x362c4c }),
      ...(tudorBump ? { bumpMap: tudorBump, bumpScale: 0.05 } : {}),
      roughness: 0.88
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xd5cee8,
      ...(slateTex ? { map: slateTex } : { color: 0x241c38 }),
      ...(slateBump ? { bumpMap: slateBump, bumpScale: 0.05 } : {}),
      roughness: 0.78
    });
    const woodTrimMat = new THREE.MeshStandardMaterial({
      color: 0x9c7656,
      ...(barkTex ? { map: barkTex } : { color: 0x4d3320 }),
      roughness: 0.84
    });
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff3cc,
      ...(windowTex ? { map: windowTex, emissiveMap: windowTex } : {}),
      emissive: 0xffa638,
      emissiveIntensity: 1.15,
      roughness: 0.45
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0xd8c8b8,
      ...(doorTex ? { map: doorTex } : { color: 0x382317 }),
      roughness: 0.88
    });
    const chimneyMat = new THREE.MeshStandardMaterial({
      color: 0xbcb6c8,
      ...(chimneyTex ? { map: chimneyTex } : { color: 0x342f40 }),
      roughness: 0.92
    });

    let houseIdx = 0;
    for (let z = 12; z >= -24; z -= 7) {
      [-7.5, 7.5].forEach(sideX => {
        // Leave eastern archway open at z = 5 so the stone-and-moss trail climbs up to Colina del Viejo Roble
        if (sideX > 0 && Math.abs(z - 5) <= 3.6) return;

        houseIdx++;
        const hHeight = 4.7 + (houseIdx % 3) * 0.45;
        const faceSign = sideX < 0 ? 1 : -1;
        const streetFaceX = faceSign * 2.28;

        const houseGroup = new THREE.Group();
        houseGroup.position.set(sideX, 0, z);

        // Main Tudor half-timbered body
        const hBody = new THREE.Mesh(new THREE.BoxGeometry(4.5, hHeight, 5.6), houseMat);
        hBody.position.y = hHeight * 0.5;
        hBody.castShadow = true;
        hBody.receiveShadow = true;
        houseGroup.add(hBody);

        // Steep Gothic Slate Roof with overhanging eaves
        const hRoof = new THREE.Mesh(new THREE.ConeGeometry(4.05, 2.75, 4), roofMat);
        hRoof.position.y = hHeight + 1.32;
        hRoof.rotation.y = Math.PI / 4;
        hRoof.castShadow = true;
        houseGroup.add(hRoof);

        // Overhanging dark oak eaves cornice & mid-level Tudor timber jetting beam
        const eavesBeam = new THREE.Mesh(new THREE.BoxGeometry(4.78, 0.24, 5.88), woodTrimMat);
        eavesBeam.position.y = hHeight - 0.08;
        const midTimber = new THREE.Mesh(new THREE.BoxGeometry(4.66, 0.22, 5.76), woodTrimMat);
        midTimber.position.y = hHeight * 0.52;
        houseGroup.add(eavesBeam, midTimber);

        // Vertical corner timber posts facing the street
        [-2.72, 2.72].forEach(pz => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, hHeight, 0.24), woodTrimMat);
          post.position.set(streetFaceX, hHeight * 0.5, pz);
          houseGroup.add(post);
        });

        // Stone Chimney Stack with gothic crown
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.2, 0.72), chimneyMat);
        chimney.position.set(-faceSign * 0.9, hHeight + 1.5, (houseIdx % 2 === 0 ? 1 : -1) * 1.15);
        chimney.castShadow = true;
        const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.92), chimneyMat);
        chimneyCap.position.set(chimney.position.x, chimney.position.y + 1.12, chimney.position.z);
        houseGroup.add(chimney, chimneyCap);

        // Recessed Medieval Oak Door facing the street
        const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 1.15), doorMat);
        doorMesh.position.set(streetFaceX, 1.02, -1.05);
        const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 1.38), woodTrimMat);
        doorLintel.position.set(streetFaceX + faceSign * 0.04, 2.1, -1.05);
        houseGroup.add(doorMesh, doorLintel);

        // Twin Warm Leaded Gothic Windows (upper bay + ground bay) with carved oak sills
        const windowOffsets = [
          { y: hHeight * 0.74, z: -1.15, w: 0.96, h: 1.08 },
          { y: hHeight * 0.74, z: 1.25, w: 0.96, h: 1.08 },
          { y: 1.48, z: 1.25, w: 0.92, h: 0.96 }
        ];
        windowOffsets.forEach(wo => {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, wo.h, wo.w), windowGlowMat);
          win.position.set(streetFaceX, wo.y, wo.z);
          const sill = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, wo.w + 0.22), woodTrimMat);
          sill.position.set(streetFaceX + faceSign * 0.05, wo.y - wo.h * 0.52, wo.z);
          const header = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, wo.w + 0.18), woodTrimMat);
          header.position.set(streetFaceX + faceSign * 0.04, wo.y + wo.h * 0.52, wo.z);
          houseGroup.add(win, sill, header);
        });

        this.scene.add(houseGroup);
      });
    }

    // 3. Ornate Victorian Wrought-Iron Street Oil Lanterns with flickering point lights
    [-4.5, 4.5].forEach(lampX => {
      [6, -4, -14].forEach(lampZ => {
        this.createStreetLamp(lampX, lampZ);
      });
    });
  }

  private createStreetLamp(x: number, z: number): void {
    const lampGroup = new THREE.Group();
    lampGroup.position.set(x, 0, z);

    const ironBump = GothicMaterialLibrary3D.getSurfaceTexture('forged_metal', 1, 2);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x22232d,
      metalness: 0.82,
      roughness: 0.36,
      ...(ironBump ? { bumpMap: ironBump, bumpScale: 0.03 } : {})
    });

    // Fluted stone & cast-iron base plinth
    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.52, 6), postMat);
    basePlinth.position.y = 0.26;
    basePlinth.castShadow = true;

    // Tapered Victorian wrought-iron column + horizontal ladder rest bar
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.12, 3.15, 8), postMat);
    post.position.y = 1.85;
    post.castShadow = true;

    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6), postMat);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.y = 2.95;

    // Hexagonal Victorian Glass Lantern Housing (translucent warm glass + iron mullions + pointed iron hood)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xff8c22,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.72,
      roughness: 0.25
    });
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.48, 6), glassMat);
    cage.position.y = 3.62;

    // Bright inner candle/oil flame wick
    const wickFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.22, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff0aa })
    );
    wickFlame.position.y = 3.6;

    // Pointed wrought-iron lantern hood, finial spike & 4 corner ribs
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.26, 6), postMat);
    hood.position.y = 3.98;
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 5), postMat);
    finial.position.y = 4.18;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.11, 0.1, 6), postMat);
    collar.position.y = 3.35;

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.48, 0.025), postMat);
      rib.position.set(Math.cos(a) * 0.18, 3.62, Math.sin(a) * 0.18);
      lampGroup.add(rib);
    }

    // Warm flickering point light
    const lampLight = new THREE.PointLight(0xff9922, 2.35, 11);
    lampLight.position.set(0, 3.62, 0);
    lampLight.castShadow = true;
    lampLight.shadow.bias = -0.001;

    lampGroup.add(basePlinth, post, crossbar, collar, cage, wickFlame, hood, finial, lampLight);
    this.streetLamps.push({ light: lampLight, mesh: cage, baseIntensity: 2.35 });
    this.scene.add(lampGroup);
  }

  // =========================================================================
  // SCENERY PROPS (HD-2D VILLAGE SHRINE, IRON-BANDED BARRELS, SLATE WELL ROOF)
  // =========================================================================
  private createSceneryProps(): void {
    const plankTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_wood_planks', 1, 1);
    const woodBump = GothicMaterialLibrary3D.getSurfaceTexture('charred_wood', 1, 1);
    const stoneTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 1, 1);
    const stoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 1, 1);
    const slateTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_slate_roof', 2, 1);

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xc9b098,
      ...(plankTex ? { map: plankTex } : { color: 0x3d2716 }),
      ...(woodBump ? { bumpMap: woodBump, bumpScale: 0.045 } : {}),
      roughness: 0.85
    });
    const wellRoofMat = new THREE.MeshStandardMaterial({
      color: 0xd0c8e4,
      ...(slateTex ? { map: slateTex } : { color: 0x2a223b }),
      roughness: 0.8
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xbcb6c9,
      ...(stoneTex ? { map: stoneTex } : { color: 0x24202e }),
      ...(stoneBump ? { bumpMap: stoneBump, bumpScale: 0.055 } : {}),
      roughness: 0.9
    });
    const candleMat = new THREE.MeshStandardMaterial({ color: 0xe8dfc8, roughness: 0.5 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });

    // 1. Village Shrine Stone Dais & Votive Candles under `landmark_cross` (prop_sanctuary_cross.png at -4.2, 5.5)
    const shrineGroup = new THREE.Group();
    shrineGroup.position.set(-4.2, 0, 5.5);

    const shrineBase = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.98, 0.42, 8), stoneMat);
    shrineBase.position.y = 0.21;
    shrineBase.castShadow = true;
    shrineBase.receiveShadow = true;
    shrineGroup.add(shrineBase);

    // Votive Candles with glowing point light (pixel-art Sanctuary Cross stands cleanly atop this dais)
    [-0.38, 0, 0.38].forEach((cx, idx) => {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16 + idx * 0.04, 6), candleMat);
      candle.position.set(cx, 0.48, 0.32);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 5), flameMat);
      flame.position.set(cx, 0.60 + idx * 0.04, 0.32);
      shrineGroup.add(candle, flame);
    });

    const shrineLight = new THREE.PointLight(0xff9922, 1.35, 5);
    shrineLight.position.set(0, 1.0, 0.45);
    shrineGroup.add(shrineLight);

    // Leaning ancient stone crosses in foggy ground
    const grave1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.88, 0.12), stoneMat);
    grave1.position.set(-0.95, 0.42, -0.6);
    grave1.rotation.z = 0.18;
    grave1.castShadow = true;
    shrineGroup.add(grave1);

    this.scene.add(shrineGroup);

    // 2. Village Barrels & Crates beside cottages (Interactive Destructible Props)
    const barrelGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.9, 8);
    const crateGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);

    this.destructibles = [];

    // Left cluster (by Elowen's side)
    const b1 = new THREE.Mesh(barrelGeo, woodMat);
    b1.position.set(-4.8, 0.45, 1.8);
    b1.castShadow = true;
    b1.receiveShadow = true;
    this.scene.add(b1);
    this.destructibles.push({
      id: 'barrel-1',
      mesh: b1,
      position: b1.position,
      radius: 0.75,
      isDestroyed: false,
      name: 'Barril de Especias'
    });

    const c1 = new THREE.Mesh(crateGeo, woodMat);
    c1.position.set(-4.8, 0.38, 2.6);
    c1.castShadow = true;
    c1.receiveShadow = true;
    this.scene.add(c1);
    this.destructibles.push({
      id: 'crate-1',
      mesh: c1,
      position: c1.position,
      radius: 0.8,
      isDestroyed: false,
      name: 'Caja de Suministros'
    });

    // Right cluster (by well)
    const b2 = new THREE.Mesh(barrelGeo, woodMat);
    b2.position.set(4.8, 0.45, -0.5);
    b2.castShadow = true;
    b2.receiveShadow = true;
    this.scene.add(b2);
    this.destructibles.push({
      id: 'barrel-2',
      mesh: b2,
      position: b2.position,
      radius: 0.75,
      isDestroyed: false,
      name: 'Barril de Agua Bendita'
    });

    const b3 = new THREE.Mesh(barrelGeo, woodMat);
    b3.position.set(4.8, 0.45, 0.3);
    b3.castShadow = true;
    b3.receiveShadow = true;
    this.scene.add(b3);
    this.destructibles.push({
      id: 'barrel-3',
      mesh: b3,
      position: b3.position,
      radius: 0.75,
      isDestroyed: false,
      name: 'Barril de Papiro Antiguo'
    });

    const c2 = new THREE.Mesh(crateGeo, woodMat);
    c2.position.set(4.7, 0.38, -1.3);
    c2.castShadow = true;
    c2.receiveShadow = true;
    this.scene.add(c2);
    this.destructibles.push({
      id: 'crate-2',
      mesh: c2,
      position: c2.position,
      radius: 0.8,
      isDestroyed: false,
      name: 'Caja Parroquial'
    });

    // Mid-street clusters near Pyre plaza
    const b4 = new THREE.Mesh(barrelGeo, woodMat);
    b4.position.set(-4.2, 0.45, -11.5);
    b4.castShadow = true;
    this.scene.add(b4);
    this.destructibles.push({
      id: 'barrel-4',
      mesh: b4,
      position: b4.position,
      radius: 0.75,
      isDestroyed: false,
      name: 'Barril de Aceite de Lámpara'
    });

    const c3 = new THREE.Mesh(crateGeo, woodMat);
    c3.position.set(4.2, 0.38, -9.5);
    c3.castShadow = true;
    this.scene.add(c3);
    this.destructibles.push({
      id: 'crate-3',
      mesh: c3,
      position: c3.position,
      radius: 0.8,
      isDestroyed: false,
      name: 'Cofre de la Vigilia'
    });

    // 3. Shelter Roof over the Stone Well (where Shalem rests)
    const wellRoofGroup = new THREE.Group();
    wellRoofGroup.position.set(3.2, 0, 2);

    const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), woodMat);
    post1.position.set(-0.6, 1.15, 0);
    const post2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), woodMat);
    post2.position.set(0.6, 1.15, 0);

    const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.08, 0.58, 4), wellRoofMat);
    wellRoof.position.y = 2.55;
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.castShadow = true;

    wellRoofGroup.add(post1, post2, wellRoof);
    this.scene.add(wellRoofGroup);
  }

  // =========================================================================
  // SUB-SECTOR 2: COLINA DEL VIEJO ROBLE (+2.2M ELEVATION) & REACTIVE VILLAGERS
  // =========================================================================
  public getTerrainHeightAt(x: number, z: number): number {
    return computeWorldTerrainHeight(this.dungeonAreaManager.currentArea, x, z);
  }

  private createOldOakHillAndVillagers(): void {
    this.oakHillGroup = new THREE.Group();

    const mossStoneTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 2, 1);
    const barkTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_oak_bark', 2, 2);
    const foliageTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_autumn_foliage', 2, 2);
    const stoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 2, 1);

    const mossStoneMat = new THREE.MeshStandardMaterial({
      color: 0xc2ccb8,
      ...(mossStoneTex ? { map: mossStoneTex } : { color: 0x3b4238 }),
      ...(stoneBump ? { bumpMap: stoneBump, bumpScale: 0.055 } : {}),
      roughness: 0.9
    });
    const hillGrassMat = new THREE.MeshStandardMaterial({
      color: 0x456348,
      ...(foliageTex ? { map: foliageTex } : { color: 0x263829 }),
      roughness: 0.94
    });
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0xc4aa92,
      ...(barkTex ? { map: barkTex } : { color: 0x362316 }),
      roughness: 0.92
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xd9c2a0,
      ...(foliageTex ? { map: foliageTex } : { color: 0x5c3e1e }),
      emissive: 0x241508,
      emissiveIntensity: 0.28,
      roughness: 0.85
    });

    // 1. Six Mossy Stone Steps ascending from x = 4.7 to x = 8.3 (z = 5.0) + Visible Lit Guide Trail from Atrium!
    for (let i = 0; i < 6; i++) {
      const stepX = 4.9 + i * 0.62;
      const stepH = this.getTerrainHeightAt(stepX, 5.0);
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(0.75, stepH + 0.25, 3.6), mossStoneMat);
      stepMesh.position.set(stepX, (stepH - 0.12) * 0.5, 5.0);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      this.oakHillGroup.add(stepMesh);
    }

    // Warm Diegetic Trail Lanterns & Silver-Gold Stepping Markers guiding players from San Jude Atrium up to Elowen
    const postWoodMat = new THREE.MeshStandardMaterial({ color: 0x3d2817, roughness: 0.85 });
    const lanternFlameMat = new THREE.MeshBasicMaterial({ color: 0xffd97d });
    const trailGuideSpots = [
      { x: 2.9, z: 4.85 },
      { x: 4.45, z: 3.45 },
      { x: 6.25, z: 3.45 },
      { x: 8.1, z: 3.55 }
    ];
    for (const spot of trailGuideSpots) {
      const groundY = this.getTerrainHeightAt(spot.x, spot.z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.05, 6), postWoodMat);
      post.position.set(spot.x, groundY + 0.52, spot.z);
      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), lanternFlameMat);
      lantern.position.set(spot.x, groundY + 1.08, spot.z);
      const glow = new THREE.PointLight(0xffcc66, 1.15, 4.8);
      glow.position.set(spot.x, groundY + 1.12, spot.z);
      this.oakHillGroup.add(post, lantern, glow);
    }

    // 2. Old Oak Hill Plateau (x: 8.2..13.2, z: 1.0..9.0, height: 2.2m)
    const hillMound = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.4, 2.2, 16), hillGrassMat);
    hillMound.position.set(10.5, 1.1, 5.0);
    hillMound.receiveShadow = true;
    this.oakHillGroup.add(hillMound);

    // Celtic Low Stone Perimeter along the Hilltop Overlook
    for (let a = -1.1; a <= 1.1; a += 0.55) {
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.7), mossStoneMat);
      stone.position.set(10.5 + Math.cos(a) * 3.7, 2.45, 5.0 + Math.sin(a) * 3.7);
      stone.rotation.y = -a;
      stone.castShadow = true;
      this.oakHillGroup.add(stone);
    }

    // 3. The Ancient Gnarled Oak of Oakhaven (El Viejo Roble — Capítulos II y XX)
    const oakTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.92, 4.4, 10), barkMat);
    oakTrunk.position.set(11.3, 4.2, 5.0);
    oakTrunk.castShadow = true;
    this.oakHillGroup.add(oakTrunk);

    const canopyOffsets = [
      { x: 11.1, y: 6.7, z: 5.0, r: 2.3 },
      { x: 10.1, y: 6.1, z: 4.1, r: 1.7 },
      { x: 10.2, y: 6.2, z: 6.0, r: 1.75 },
      { x: 12.0, y: 6.3, z: 5.1, r: 1.8 }
    ];
    canopyOffsets.forEach(c => {
      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(c.r, 1), canopyMat);
      foliage.position.set(c.x, c.y, c.z);
      foliage.castShadow = true;
      this.oakHillGroup.add(foliage);
    });

    // 4. The Mossy Stone Bench under the Old Oak (where Elowen awaits in Chapter II)
    const mossyBench = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, 0.75), mossStoneMat);
    mossyBench.position.set(10.1, 2.44, 5.0);
    mossyBench.castShadow = true;
    this.oakHillGroup.add(mossyBench);

    // Carved Wooden Willow Bird resting on the mossy stone edge
    const birdMat = new THREE.MeshStandardMaterial({ color: 0xd4a359, roughness: 0.55 });
    const birdBody = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), birdMat);
    birdBody.rotation.z = Math.PI / 2;
    birdBody.position.set(9.75, 2.75, 5.2);
    this.oakHillGroup.add(birdBody);

    // Warm Dawn Sunbeam Shaft illuminating the Old Oak Hill
    const sunbeamGeo = new THREE.CylinderGeometry(1.4, 2.5, 8.5, 16, 1, true);
    const sunbeamMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.oakHillSunbeamMesh = new THREE.Mesh(sunbeamGeo, sunbeamMat);
    this.oakHillSunbeamMesh.position.set(9.8, 5.6, 5.0);
    this.oakHillSunbeamMesh.rotation.z = -0.18;
    this.oakHillGroup.add(this.oakHillSunbeamMesh);

    const oakLight = new THREE.PointLight(0xffdd99, 2.8, 12);
    oakLight.position.set(9.8, 4.8, 5.0);
    this.oakHillGroup.add(oakLight);

    this.scene.add(this.oakHillGroup);

    // 5. Reactive Sick Villagers / Lepers in the Parish Atrium (Chapter I: El Peso de la Ceniza)
    const villagerCloakMat = new THREE.MeshStandardMaterial({ color: 0x3b322c, roughness: 0.92 });
    const bandageMat = new THREE.MeshStandardMaterial({ color: 0xcfc4b4, roughness: 0.85 });

    this.villagerGedeonGroup = new THREE.Group();
    this.villagerGedeonGroup.position.set(-2.5, 0, 2.7);
    const gBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.05, 8), villagerCloakMat);
    gBody.position.y = 0.52;
    const gHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), bandageMat);
    gHead.position.set(0, 1.18, 0.05);
    this.villagerGedeonGroup.add(gBody, gHead);
    this.villagerGedeonGroup.rotation.y = Math.PI * 0.35;
    this.scene.add(this.villagerGedeonGroup);

    this.villagerMartaGroup = new THREE.Group();
    this.villagerMartaGroup.position.set(2.3, 0, 3.9);
    const mBody = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.4, 1.0, 8), villagerCloakMat);
    mBody.position.y = 0.5;
    const mHead = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), bandageMat);
    mHead.position.set(0, 1.12, 0.04);
    this.villagerMartaGroup.add(mBody, mHead);
    this.villagerMartaGroup.rotation.y = -Math.PI * 0.4;
    this.scene.add(this.villagerMartaGroup);
  }

  private createLockOnTargetingRing(): void {
    const ringGeo = new THREE.RingGeometry(0.75, 0.98, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88
    });
    this.lockOnRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.lockOnRingMesh.rotation.x = -Math.PI / 2;
    this.lockOnRingMesh.position.y = 0.06;
    this.lockOnRingMesh.visible = false;
    this.scene.add(this.lockOnRingMesh);
  }

  private createEmbers(): void {
    const count = 180;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 12;
      pos[i * 3 + 1] = Math.random() * 6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 36 - 6;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xff6622,
      size: 0.12,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending
    });

    this.embersParticles = new THREE.Points(geo, mat);
    this.scene.add(this.embersParticles);
  }

  // =========================================================================
  // PLAYER 3D (DUAL HERO SYSTEM: THOMAS & KHATERINE WITH OPENLARA 3D RIG)
  // =========================================================================
  private createPlayer(): void {
    this.playerGroup = new THREE.Group();
    this.playerGroup.position.set(0, 0, 4);

    // -----------------------------------------------------------------------
    // A. THOMAS THE ACOLYTE ARTICULATED 3D RIG (OpenLara Hierarchical Joints)
    // -----------------------------------------------------------------------
    this.thomasModelGroup = new THREE.Group();
    this.thomasRig = new GothicArticulatedRig3D('thomas');
    this.thomasModelGroup.add(this.thomasRig.nodes.root);
    this.playerBody = this.thomasRig.nodes.torso;

    // Equipped Weapon: Short Sword with Dark Fire Runes (attached to right hand weaponSocketR)
    this.playerSwordMesh = new THREE.Group();
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xdcd6eb,
      metalness: 0.9,
      roughness: 0.2,
      emissive: 0x331044
    });
    const hiltMat = new THREE.MeshStandardMaterial({ color: 0x4a3219, roughness: 0.6 });

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.02), bladeMat);
    blade.position.y = 0.52;
    blade.castShadow = true;
    this.playerSwordMesh.add(blade);

    const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 0.06), hiltMat);
    crossguard.position.y = 0.06;
    this.playerSwordMesh.add(crossguard);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), hiltMat);
    handle.position.y = -0.05;
    this.playerSwordMesh.add(handle);

    this.playerSwordMesh.rotation.set(Math.PI * 0.38, 0, 0);
    this.thomasRig.nodes.weaponSocketR.add(this.playerSwordMesh);

    // Unarmed Fists Aura Group (Visible when disarmed)
    this.playerFistsGroup = new THREE.Group();
    const fistGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const fistMat = new THREE.MeshBasicMaterial({ color: 0xaa55ff });
    const rightFist = new THREE.Mesh(fistGeo, fistMat);
    this.playerFistsGroup.add(rightFist);
    this.playerFistsGroup.visible = false;
    this.thomasRig.nodes.weaponSocketR.add(this.playerFistsGroup);

    // Standard local forward convention: -Z. Primitives constructed facing +Z are rotated by PI.
    this.thomasModelGroup.rotation.y = Math.PI;
    this.playerGroup.add(this.thomasModelGroup);

    // -----------------------------------------------------------------------
    // B. KHATERINE THE OUTCAST ARTICULATED 3D RIG (PLAYABLE HERO)
    // -----------------------------------------------------------------------
    this.khaterineModelGroup = new THREE.Group();
    this.khaterineRig = new GothicArticulatedRig3D('khaterine');
    this.khaterineModelGroup.add(this.khaterineRig.nodes.root);

    const kBowWoodMat = new THREE.MeshStandardMaterial({ color: 0x2b1338, roughness: 0.4, metalness: 0.3 });
    const kGlowMat = new THREE.MeshBasicMaterial({ color: 0xcc66ff });

    // Abyssal Bow attached to Khaterine's left hand weaponSocketL
    this.khaterineBowMesh = new THREE.Group();
    const bowCurve = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 6, 16, Math.PI * 0.9), kBowWoodMat);
    bowCurve.rotation.z = Math.PI * 0.55;
    this.khaterineBowMesh.add(bowCurve);

    // Glowing Bow String
    const bowString = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.82, 4), kGlowMat);
    bowString.position.x = 0.04;
    this.khaterineBowMesh.add(bowString);

    this.khaterineBowMesh.rotation.set(0.2, -0.2, 0.1);
    this.khaterineRig.nodes.weaponSocketL.add(this.khaterineBowMesh);

    // Standard local forward convention: -Z. Primitives constructed facing +Z are rotated by PI.
    this.khaterineModelGroup.rotation.y = Math.PI;
    this.khaterineModelGroup.visible = false;
    this.playerGroup.add(this.khaterineModelGroup);

    // -----------------------------------------------------------------------
    // C. ABYSSAL WARD BARRIER (VISIBLE DURING [L] GUARD WITH KHATERINE)
    // -----------------------------------------------------------------------
    const wardGeo = new THREE.SphereGeometry(1.25, 16, 16);
    const wardMat = new THREE.MeshStandardMaterial({
      color: 0xaa33ff,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      emissive: 0x6611aa
    });
    this.wardBarrierMesh = new THREE.Mesh(wardGeo, wardMat);
    this.wardBarrierMesh.position.y = 1.1;
    this.wardBarrierMesh.visible = false;
    this.playerGroup.add(this.wardBarrierMesh);

    // Soul Aura around active hero
    this.playerLight = new THREE.PointLight(0xaa44ff, 1.4, 4);
    this.playerLight.position.set(0, 1.4, 0);
    this.playerGroup.add(this.playerLight);

    this.scene.add(this.playerGroup);
  }

  // =========================================================================
  // THOMAS 3D NPC (VISIBLE WHEN PLAYING AS KHATERINE)
  // =========================================================================
  private createThomasNPC(): void {
    this.thomasNpcGroup = new THREE.Group();
    this.thomasNpcGroup.position.set(1.8, 0, 5.5);

    const tunicMat = new THREE.MeshStandardMaterial({ color: 0x221a29, roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3d2719, roughness: 0.9 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3219, roughness: 0.6 });

    // Torso & Tunic
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.1, 8), tunicMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    this.thomasNpcGroup.add(torso);

    // Head & Hair
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), skinMat);
    head.position.y = 1.8;
    this.thomasNpcGroup.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), hairMat);
    hair.position.set(0, 1.88, -0.04);
    this.thomasNpcGroup.add(hair);

    // Prayer scroll in hands
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6), woodMat);
    scroll.position.set(0, 1.1, 0.3);
    scroll.rotation.z = Math.PI / 2;
    this.thomasNpcGroup.add(scroll);

    const tLight = new THREE.PointLight(0xffd700, 1.0, 3);
    tLight.position.set(0, 1.4, 0.2);
    this.thomasNpcGroup.add(tLight);

    // Turn toward road
    this.thomasNpcGroup.rotation.y = -Math.PI / 2;
    this.thomasNpcGroup.visible = false;
    this.scene.add(this.thomasNpcGroup);
  }

  // =========================================================================
  // ENEMY 1: ASH PROWLER 3D (SABUESO DE CENIZA CON PATRULLA)
  // =========================================================================
  private createEnemy(): void {
    this.enemyGroup = new THREE.Group();
    this.enemyGroup.position.copy(this.enemyWaypoints[0]);

    const houndMat = new THREE.MeshStandardMaterial({ color: 0x140d0d, roughness: 0.9 });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff3300 });

    // Quadruped Torso
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.65, 1.4), houndMat);
    body.position.y = 0.65;
    body.castShadow = true;
    this.enemyGroup.add(body);

    // Head with snout
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.6), houndMat);
    head.position.set(0, 0.85, 0.9);
    head.castShadow = true;
    this.enemyGroup.add(head);

    // Glowing Ember Eyes
    const eyeGeo = new THREE.SphereGeometry(0.06, 6, 6);
    const eyeLeft = new THREE.Mesh(eyeGeo, emberMat);
    eyeLeft.position.set(-0.16, 0.95, 1.18);
    const eyeRight = new THREE.Mesh(eyeGeo, emberMat);
    eyeRight.position.set(0.16, 0.95, 1.18);
    this.enemyGroup.add(eyeLeft, eyeRight);

    // Glowing Spikes on Back
    const spikeGeo = new THREE.ConeGeometry(0.1, 0.35, 4);
    for (let i = -0.4; i <= 0.4; i += 0.28) {
      const spike = new THREE.Mesh(spikeGeo, emberMat);
      spike.position.set(0, 1.05, i);
      this.enemyGroup.add(spike);
    }

    // Telegraphed Warning Indicator (Floating Red ⚠️ Diamond above head)
    const warnGeo = new THREE.OctahedronGeometry(0.22);
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff0033 });
    this.enemyWarningMesh = new THREE.Mesh(warnGeo, warnMat);
    this.enemyWarningMesh.position.set(0, 1.7, 0.5);
    this.enemyWarningMesh.visible = false;
    this.enemyGroup.add(this.enemyWarningMesh);

    this.scene.add(this.enemyGroup);
  }

  // =========================================================================
  // ENEMY 2: CENSER BEARER CULTIST 3D (CULTISTA DEL INCENSARIO CON PATRULLA)
  // =========================================================================
  private createCultistEnemy(): void {
    this.cultistGroup = new THREE.Group();
    this.cultistGroup.position.copy(this.cultistWaypoints[0]);

    const robeMat = new THREE.MeshStandardMaterial({ color: 0x1f142b, roughness: 0.85 });
    const cowlMat = new THREE.MeshStandardMaterial({ color: 0x160c22, roughness: 0.75 });
    const maskMat = new THREE.MeshStandardMaterial({ color: 0xd6c7ba, roughness: 0.6 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x9c6536, metalness: 0.8, roughness: 0.3 });
    const censerFlameMat = new THREE.MeshBasicMaterial({ color: 0xff6611 });

    // Cultist Body / Robe
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.54, 1.45, 8), robeMat);
    robe.position.y = 0.72;
    robe.castShadow = true;
    this.cultistGroup.add(robe);

    // Pointed Hood Cowl
    const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 4), cowlMat);
    cowl.position.set(0, 1.72, -0.05);
    cowl.rotation.y = Math.PI / 4;
    this.cultistGroup.add(cowl);

    // Ash Mask
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), maskMat);
    mask.position.set(0, 1.48, 0.16);
    this.cultistGroup.add(mask);

    // Swinging Censer (Incensario con Cadena)
    this.cultistCenserMesh = new THREE.Group();
    this.cultistCenserMesh.position.set(0.48, 1.15, 0.25);

    // Chain links
    const chainMat = new THREE.MeshStandardMaterial({ color: 0x555566, metalness: 0.8, roughness: 0.3 });
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 4), chainMat);
    chain.position.y = -0.28;
    this.cultistCenserMesh.add(chain);

    // Bronze Censer Basin
    const censerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.28, 6), bronzeMat);
    censerBody.position.y = -0.58;
    censerBody.castShadow = true;
    this.cultistCenserMesh.add(censerBody);

    // Glowing Inner Flame & Smoke Core
    const flameCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09), censerFlameMat);
    flameCore.position.y = -0.56;
    this.cultistCenserMesh.add(flameCore);

    this.cultistCenserLight = new THREE.PointLight(0xff6622, 2.0, 5);
    this.cultistCenserLight.position.y = -0.56;
    this.cultistCenserMesh.add(this.cultistCenserLight);

    this.cultistGroup.add(this.cultistCenserMesh);

    // Telegraphed Warning Octahedron above Cultist
    const warnGeo = new THREE.OctahedronGeometry(0.24);
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff3300 });
    this.cultistWarningMesh = new THREE.Mesh(warnGeo, warnMat);
    this.cultistWarningMesh.position.set(0, 2.25, 0);
    this.cultistWarningMesh.visible = false;
    this.cultistGroup.add(this.cultistWarningMesh);

    this.scene.add(this.cultistGroup);
  }

  // =========================================================================
  // ENEMY 3: CHAIN ZEALOT FLAGELLANT 3D (FLAGELANTE CON CADENA Y MANGUAL)
  // =========================================================================
  private createZealotEnemy(): void {
    this.zealotGroup = new THREE.Group();
    this.zealotGroup.position.copy(this.zealotWaypoints[0]);

    const crimsonRobeMat = new THREE.MeshStandardMaterial({ color: 0x3d1015, roughness: 0.85 });
    const darkLeatherMat = new THREE.MeshStandardMaterial({ color: 0x1f1412, roughness: 0.9 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x666677, metalness: 0.85, roughness: 0.25 });
    const bandageMat = new THREE.MeshStandardMaterial({ color: 0xd8c8b8, roughness: 0.95 });

    // Lower Robe / Skirt
    const robeLower = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.25, 7), crimsonRobeMat);
    robeLower.position.y = 0.62;
    robeLower.castShadow = true;
    this.zealotGroup.add(robeLower);

    // Torso with iron straps
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.6, 0.3), darkLeatherMat);
    torso.position.y = 1.35;
    torso.castShadow = true;
    this.zealotGroup.add(torso);

    // Hood & Head
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 7), crimsonRobeMat);
    hood.position.set(0, 1.82, 0);
    this.zealotGroup.add(hood);

    // White Penitential Eye Bandages
    const bandage = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.18), bandageMat);
    bandage.position.set(0, 1.84, 0.18);
    this.zealotGroup.add(bandage);

    // Chain & Spiked Flail Ball Group
    this.zealotChainGroup = new THREE.Group();
    this.zealotChainGroup.position.set(0.5, 1.35, 0.2);

    // Chain links shaft
    const chainShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5), ironMat);
    chainShaft.position.y = -0.55;
    this.zealotChainGroup.add(chainShaft);

    // Spiked Flail Ball
    this.zealotFlailBallMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18), ironMat);
    this.zealotFlailBallMesh.position.y = -1.15;
    this.zealotFlailBallMesh.castShadow = true;

    // Add 6 iron spikes to ball
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 4), ironMat);
      const angle = (i / 6) * Math.PI * 2;
      spike.position.set(Math.cos(angle) * 0.18, -1.15, Math.sin(angle) * 0.18);
      spike.rotation.z = Math.PI / 2;
      spike.rotation.y = angle;
      this.zealotChainGroup.add(spike);
    }
    this.zealotChainGroup.add(this.zealotFlailBallMesh);
    this.zealotGroup.add(this.zealotChainGroup);

    // Telegraphed Warning Octahedron above Zealot
    const warnGeo = new THREE.OctahedronGeometry(0.26);
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff1122 });
    this.zealotWarningMesh = new THREE.Mesh(warnGeo, warnMat);
    this.zealotWarningMesh.position.set(0, 2.35, 0);
    this.zealotWarningMesh.visible = false;
    this.zealotGroup.add(this.zealotWarningMesh);

    this.scene.add(this.zealotGroup);
  }

  // =========================================================================
  // SHALEM THE BLACK CAT 3D
  // =========================================================================
  private createShalem(): void {
    this.shalemGroup = new THREE.Group();
    // Sitting on a stone roadside well at (3.2, 0, 2)
    this.shalemGroup.position.set(3.2, 0, 2);

    // Stone Well Pedestal
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x221c2e, roughness: 0.9 });
    const well = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 1.0, 8), wellMat);
    well.position.y = 0.5;
    well.castShadow = true;
    well.receiveShadow = true;
    this.shalemGroup.add(well);

    // Cat Body
    const catMat = new THREE.MeshStandardMaterial({ color: 0x08060b, roughness: 0.85 });
    const catEyesMat = new THREE.MeshBasicMaterial({ color: 0xffd700 });

    const cBody = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), catMat);
    cBody.position.set(0, 1.25, 0);
    cBody.scale.set(0.9, 1.2, 0.9);
    cBody.castShadow = true;
    this.shalemGroup.add(cBody);

    const cHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), catMat);
    cHead.position.set(0, 1.55, 0.12);
    this.shalemGroup.add(cHead);

    // Cat Ears
    const earGeo = new THREE.ConeGeometry(0.08, 0.16, 4);
    const earL = new THREE.Mesh(earGeo, catMat);
    earL.position.set(-0.1, 1.74, 0.1);
    const earR = new THREE.Mesh(earGeo, catMat);
    earR.position.set(0.1, 1.74, 0.1);
    this.shalemGroup.add(earL, earR);

    // Gold Eyes
    const eyeGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, catEyesMat);
    eyeL.position.set(-0.07, 1.58, 0.28);
    const eyeR = new THREE.Mesh(eyeGeo, catEyesMat);
    eyeR.position.set(0.07, 1.58, 0.28);
    this.shalemGroup.add(eyeL, eyeR);

    // Curled Animated Tail
    const tailGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.45, 6);
    this.shalemTail = new THREE.Mesh(tailGeo, catMat);
    this.shalemTail.position.set(0, 1.15, -0.22);
    this.shalemTail.rotation.x = -Math.PI / 3;
    this.shalemGroup.add(this.shalemTail);

    this.scene.add(this.shalemGroup);
  }

  // =========================================================================
  // ELOWEN OF OAKHAVEN 3D (MAIDEN OF SILVER LIGHT)
  // =========================================================================
  private createElowen(): void {
    this.elowenGroup = new THREE.Group();
    // Chapter II: Starts atop Colina del Viejo Roble (+2.2m elevation) during DAWN_CALM
    this.elowenGroup.position.set(9.4, 2.2, 5.0);

    const dressMat = new THREE.MeshStandardMaterial({ color: 0x3d4b6e, roughness: 0.75 });
    const apronMat = new THREE.MeshStandardMaterial({ color: 0xede8f5, roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2d6c4, roughness: 0.5 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x4a2e1b, roughness: 0.9 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.8 });

    // Flowing Dress
    const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.46, 1.25, 8), dressMat);
    dress.position.y = 0.62;
    dress.castShadow = true;
    this.elowenGroup.add(dress);

    // White Apron / Linen sash
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.75, 0.04), apronMat);
    apron.position.set(0, 0.65, 0.24);
    this.elowenGroup.add(apron);

    // Head & Hair
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), skinMat);
    head.position.y = 1.45;
    head.castShadow = true;
    this.elowenGroup.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), hairMat);
    hair.position.set(0, 1.5, -0.04);
    this.elowenGroup.add(hair);

    // Silver Headband / Diadem
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xddedff, metalness: 0.8, roughness: 0.2 });
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 6, 12), crownMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 1.55;
    this.elowenGroup.add(crown);

    // Wooden Bird in hands (pájaro de madera)
    const bird = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.15), woodMat);
    bird.position.set(0, 1.0, 0.3);
    bird.rotation.x = 0.2;
    this.elowenGroup.add(bird);

    // Divine Moonlight Silver Aura
    this.elowenLight = new THREE.PointLight(0xb5d4ff, 1.3, 4);
    this.elowenLight.position.set(0, 1.4, 0.2);
    this.elowenGroup.add(this.elowenLight);

    // Face toward street
    this.elowenGroup.rotation.y = Math.PI / 2;
    this.scene.add(this.elowenGroup);
  }

  // =========================================================================
  // ELOWEN'S ALCHEMY CAULDRON 3D (BOTICA & TRANSMUTACIÓN)
  // =========================================================================
  private createAlchemyCauldron(): void {
    this.cauldronGroup = new THREE.Group();
    this.cauldronGroup.position.set(-2.4, 0, -0.7);

    // Stone hearth base
    const stoneHearthMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.95 });
    const stoneHearth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.12, 12), stoneHearthMat);
    stoneHearth.position.y = 0.06;
    stoneHearth.receiveShadow = true;
    this.cauldronGroup.add(stoneHearth);

    // Glowing ember coals
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0xff3300,
      emissive: 0xff4400,
      emissiveIntensity: 0.7,
      roughness: 0.8
    });
    const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.08, 8), coalMat);
    coals.position.y = 0.12;
    this.cauldronGroup.add(coals);

    // Iron Tripod Legs
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1f1f22, metalness: 0.85, roughness: 0.4 });
    for (let i = 0; i < 3; i++) {
      const angle = (i * 2 * Math.PI) / 3;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.58, 6), ironMat);
      leg.position.set(Math.cos(angle) * 0.28, 0.28, Math.sin(angle) * 0.28);
      leg.rotation.z = Math.cos(angle) * 0.22;
      leg.rotation.x = -Math.sin(angle) * 0.22;
      leg.castShadow = true;
      this.cauldronGroup.add(leg);
    }

    // Bronze Cauldron Pot Body
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x5a4832,
      metalness: 0.65,
      roughness: 0.55
    });
    const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.26, 0.45, 12), bronzeMat);
    potBody.position.y = 0.42;
    potBody.castShadow = true;
    this.cauldronGroup.add(potBody);

    // Cauldron Rim
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 16), bronzeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.64;
    this.cauldronGroup.add(rim);

    // Cauldron Handles
    const handleMat = new THREE.MeshStandardMaterial({ color: 0x3d3224, metalness: 0.7, roughness: 0.5 });
    const handle1 = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 10), handleMat);
    handle1.position.set(0.44, 0.55, 0);
    this.cauldronGroup.add(handle1);
    const handle2 = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 10), handleMat);
    handle2.position.set(-0.44, 0.55, 0);
    this.cauldronGroup.add(handle2);

    // Simmering Emerald Liquid
    const liquidMat = new THREE.MeshStandardMaterial({
      color: 0x2ecc71,
      emissive: 0x145a32,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.3
    });
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.02, 16), liquidMat);
    liquid.position.y = 0.58;
    this.cauldronGroup.add(liquid);

    // Pulsating Emerald Light
    this.cauldronLight = new THREE.PointLight(0x2ecc71, 1.8, 4.5);
    this.cauldronLight.position.set(0, 0.7, 0);
    this.cauldronGroup.add(this.cauldronLight);

    // Rising Vapor / Steam Meshes
    this.cauldronVapors = [];
    const vaporMat = new THREE.MeshBasicMaterial({
      color: 0x88ffcc,
      transparent: true,
      opacity: 0.35
    });
    for (let i = 0; i < 6; i++) {
      const vGeo = new THREE.SphereGeometry(0.06 + Math.random() * 0.04, 6, 6);
      const vMesh = new THREE.Mesh(vGeo, vaporMat.clone());
      const basePos = new THREE.Vector3(
        (Math.random() - 0.5) * 0.35,
        0.65 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.35
      );
      vMesh.position.copy(basePos);
      this.cauldronGroup.add(vMesh);
      this.cauldronVapors.push({
        mesh: vMesh,
        basePos,
        speed: 0.4 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2
      });
    }

    // Apothecary Side Table with Phials
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x4a3219, roughness: 0.85 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.6, 0.4), tableMat);
    table.position.set(-0.65, 0.3, 0.1);
    table.castShadow = true;
    this.cauldronGroup.add(table);

    // Phials on table
    const glassColors = [0x2ecc71, 0x3498db, 0xe74c3c];
    for (let i = 0; i < 3; i++) {
      const phialMat = new THREE.MeshStandardMaterial({
        color: glassColors[i],
        emissive: glassColors[i],
        emissiveIntensity: 0.4,
        roughness: 0.2,
        transparent: true,
        opacity: 0.8
      });
      const phial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 6), phialMat);
      phial.position.set(-0.75 + i * 0.1, 0.67, 0.1);
      this.cauldronGroup.add(phial);
    }

    this.scene.add(this.cauldronGroup);
  }

  private updateCauldron(delta: number): void {
    if (!this.cauldronGroup) return;

    // Pulsate cauldron light
    const elapsed = this.clock.getElapsedTime();
    if (this.cauldronLight) {
      this.cauldronLight.intensity = 1.6 + Math.sin(elapsed * 5) * 0.4;
    }

    // Animate vapor puffs rising and resetting
    for (const v of this.cauldronVapors) {
      v.mesh.position.y += delta * v.speed;
      v.mesh.position.x = v.basePos.x + Math.sin(elapsed * 3 + v.phase) * 0.08;
      v.mesh.position.z = v.basePos.z + Math.cos(elapsed * 3 + v.phase) * 0.08;

      const scale = 1.0 + (v.mesh.position.y - v.basePos.y) * 1.5;
      v.mesh.scale.set(scale, scale, scale);

      const mat = v.mesh.material as THREE.MeshBasicMaterial;
      if (mat) {
        mat.opacity = Math.max(0, 0.4 - (v.mesh.position.y - v.basePos.y) * 0.5);
      }

      if (v.mesh.position.y > 1.4) {
        v.mesh.position.y = v.basePos.y;
        if (mat) mat.opacity = 0.35;
      }
    }
  }

  // =========================================================================
  // FATHER CEDRIC 3D (OLD DEVOUT PRIEST)
  // =========================================================================
  private createCedric(): void {
    this.cedricGroup = new THREE.Group();
    this.cedricGroup.position.set(-3.2, 0, 5.5);

    const habitMat = new THREE.MeshStandardMaterial({ color: 0x2c1f15, roughness: 0.9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9b596, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xd2cbbf, roughness: 0.9 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3d2716, roughness: 0.8 });
    const cordMat = new THREE.MeshStandardMaterial({ color: 0xe8dfd5, roughness: 0.6 });

    // Monk Robe
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 1.35, 8), habitMat);
    robe.position.y = 0.68;
    robe.castShadow = true;
    this.cedricGroup.add(robe);

    // White Rope Belt (Cíngulo)
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 6, 12), cordMat);
    cord.rotation.x = Math.PI / 2;
    cord.position.y = 0.8;
    this.cedricGroup.add(cord);

    // Head with Tonsure
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), skinMat);
    head.position.y = 1.55;
    head.castShadow = true;
    this.cedricGroup.add(head);

    const hairTonsure = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 6, 12), hairMat);
    hairTonsure.rotation.x = Math.PI / 2;
    hairTonsure.position.y = 1.6;
    this.cedricGroup.add(hairTonsure);

    // Long White Beard
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 6), hairMat);
    beard.rotation.x = -Math.PI;
    beard.position.set(0, 1.25, 0.16);
    this.cedricGroup.add(beard);

    // Wooden Staff with Hanging Oil Lantern
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.85, 6), woodMat);
    staff.position.set(0.42, 0.92, 0.2);
    this.cedricGroup.add(staff);

    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), new THREE.MeshBasicMaterial({ color: 0xffaa33 }));
    lantern.position.set(0.42, 1.55, 0.3);
    this.cedricGroup.add(lantern);

    this.cedricLanternLight = new THREE.PointLight(0xff9922, 1.8, 5);
    this.cedricLanternLight.position.set(0.42, 1.55, 0.3);
    this.cedricGroup.add(this.cedricLanternLight);

    // Stone Altar & Sanctuary Cross beacon beside Cedric
    const altarMat = new THREE.MeshStandardMaterial({ color: 0x241d2e, roughness: 0.85 });
    const altar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.5), altarMat);
    altar.position.set(0.95, 0.35, 0);
    this.cedricGroup.add(altar);

    const crossMat = new THREE.MeshStandardMaterial({ color: 0xffd700, roughness: 0.3, metalness: 0.8 });
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.04), crossMat);
    crossV.position.set(0.95, 0.96, 0);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.04), crossMat);
    crossH.position.set(0.95, 1.06, 0);
    this.cedricGroup.add(crossV, crossH);

    this.sanctuaryCrossLight = new THREE.PointLight(0xffd700, 2.2, 6);
    this.sanctuaryCrossLight.position.set(0.95, 1.15, 0);
    this.cedricGroup.add(this.sanctuaryCrossLight);

    // Face street
    this.cedricGroup.rotation.y = Math.PI / 2;
    this.scene.add(this.cedricGroup);
  }

  // =========================================================================
  // KHATERINE 3D (BLACK WILLOW OUTCAST)
  // =========================================================================
  private createKhaterine(): void {
    this.khaterineGroup = new THREE.Group();
    this.khaterineGroup.position.set(3.4, 0, 6.2);

    const robeMat = new THREE.MeshStandardMaterial({ color: 0x1f112e, roughness: 0.8 });
    const veilMat = new THREE.MeshStandardMaterial({ color: 0x140a1f, roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0c4b2, roughness: 0.5 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1724, roughness: 0.9 });
    const bowMat = new THREE.MeshStandardMaterial({ color: 0x3d1c52, roughness: 0.4 });

    // Abyssal Robe
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.48, 1.3, 8), robeMat);
    robe.position.y = 0.65;
    robe.castShadow = true;
    this.khaterineGroup.add(robe);

    // Head & Dark Hair
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 8), skinMat);
    head.position.y = 1.5;
    head.castShadow = true;
    this.khaterineGroup.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), hairMat);
    hair.position.set(0, 1.54, -0.04);
    this.khaterineGroup.add(hair);

    // Veil covering shoulders
    const veil = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.75, 8), veilMat);
    veil.position.set(0, 1.35, -0.05);
    this.khaterineGroup.add(veil);

    // Abyssal Bow strapped to back
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.025, 6, 12, Math.PI * 0.85), bowMat);
    bow.position.set(-0.25, 1.05, -0.2);
    bow.rotation.set(0.4, 0.5, 0.8);
    this.khaterineGroup.add(bow);

    // Glowing Purple Rune Light
    const runeLight = new THREE.PointLight(0xa344ff, 1.2, 3.5);
    runeLight.position.set(0, 1.3, 0.2);
    this.khaterineGroup.add(runeLight);

    // Face street
    this.khaterineGroup.rotation.y = -Math.PI / 2;
    this.scene.add(this.khaterineGroup);
  }

  // =========================================================================
  // MOTHER MORWENNA 3D (VIGIL OF THE SACRED PYRE BOSS)
  // =========================================================================
  private createBossMorwenna(): void {
    this.morwennaGroup = new THREE.Group();
    this.morwennaGroup.position.set(0, 0, -18);

    const inquisitorRobeMat = new THREE.MeshStandardMaterial({ color: 0x3b0a12, roughness: 0.85 });
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.3 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x8c532b, metalness: 0.7, roughness: 0.4 });
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xff4400 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff1122 });

    // Tall Imposing Robe
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.72, 1.65, 8), inquisitorRobeMat);
    robe.position.y = 0.82;
    robe.castShadow = true;
    this.morwennaGroup.add(robe);

    // Gold Trim Mantle
    const mantle = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.55), goldTrimMat);
    mantle.position.y = 1.6;
    this.morwennaGroup.add(mantle);

    // High Ceremonial Cowl
    const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 4), inquisitorRobeMat);
    cowl.position.set(0, 2.15, -0.05);
    cowl.rotation.y = Math.PI / 4;
    cowl.castShadow = true;
    this.morwennaGroup.add(cowl);

    // Dark shrouded face with Glowing Ruby Eyes
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 4, 4), eyeMat);
    eyeL.position.set(-0.11, 1.72, 0.24);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.045, 4, 4), eyeMat);
    eyeR.position.set(0.11, 1.72, 0.24);
    this.morwennaEyeL = eyeL;
    this.morwennaEyeR = eyeR;
    this.morwennaGroup.add(eyeL, eyeR);

    // Sacred Bronze Crucible (Crisol de Fuego Sagrado) held in hand
    const crucible = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 8), bronzeMat);
    crucible.position.set(0.55, 1.05, 0.35);
    this.morwennaGroup.add(crucible);

    const flameCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16), fireMat);
    flameCore.position.set(0.55, 1.25, 0.35);
    this.morwennaGroup.add(flameCore);

    this.morwennaCrucibleLight = new THREE.PointLight(0xff3300, 3.2, 9);
    this.morwennaCrucibleLight.position.set(0.55, 1.25, 0.35);
    this.morwennaGroup.add(this.morwennaCrucibleLight);

    // Phase 2: Blazing Wings of Ashes
    this.morwennaFlameWingsGroup = new THREE.Group();
    const wingMat = new THREE.MeshBasicMaterial({ color: 0xff3300, side: THREE.DoubleSide });
    const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.8, 3), wingMat);
    wingL.position.set(-0.65, 1.3, -0.25);
    wingL.rotation.set(0.3, 0.4, 0.85);
    const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.8, 3), wingMat);
    wingR.position.set(0.65, 1.3, -0.25);
    wingR.rotation.set(0.3, -0.4, -0.85);
    this.morwennaFlameWingsGroup.add(wingL, wingR);
    this.morwennaFlameWingsGroup.visible = false;
    this.morwennaGroup.add(this.morwennaFlameWingsGroup);

    // Phase 2: Blazing Executioner Greatsword
    const swordGroup = new THREE.Group();
    swordGroup.position.set(-0.6, 1.05, 0.35);
    swordGroup.rotation.set(0.2, 0, -0.3);
    const bladeMat = new THREE.MeshBasicMaterial({ color: 0xff5500 });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.05), bladeMat);
    blade.position.y = 0.65;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.08), goldTrimMat);
    guard.position.y = -0.05;
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 6), bronzeMat);
    hilt.position.y = -0.22;
    swordGroup.add(blade, guard, hilt);
    this.morwennaFlameSwordMesh = swordGroup as any;
    swordGroup.visible = false;
    this.morwennaGroup.add(swordGroup);

    // Phase 2: Halo of Fiery Thorns
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 2.65, -0.05);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 6, 16), fireMat);
    haloRing.rotation.x = Math.PI / 2;
    haloGroup.add(haloRing);
    for (let i = 0; i < 6; i++) {
      const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18, 4), goldTrimMat);
      const ang = (i / 6) * Math.PI * 2;
      thorn.position.set(Math.cos(ang) * 0.42, 0, Math.sin(ang) * 0.42);
      thorn.rotation.y = ang;
      haloGroup.add(thorn);
    }
    this.morwennaThornHaloMesh = haloGroup as any;
    haloGroup.visible = false;
    this.morwennaGroup.add(haloGroup);

    // Telegraphed Warning Octahedron above Morwenna
    const warnGeo = new THREE.OctahedronGeometry(0.28);
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff0044 });
    this.morwennaWarningMesh = new THREE.Mesh(warnGeo, warnMat);
    this.morwennaWarningMesh.position.set(0, 2.8, 0);
    this.morwennaWarningMesh.visible = false;
    this.morwennaGroup.add(this.morwennaWarningMesh);

    this.scene.add(this.morwennaGroup);
  }

  // =========================================================================
  // CEMETERY & CRYPTS EXPANSION (HD-2D WROUGHT-IRON FENCE & MOSSY STONE)
  // =========================================================================
  private createCemeteryAndCrypts(): void {
    const mossyTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 1, 2);
    const stoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 1, 2);
    const ironBump = GothicMaterialLibrary3D.getSurfaceTexture('forged_metal', 1, 2);
    const cemGroundTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_cobblestone_street', 6, 10);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xbcb6ca,
      ...(mossyTex ? { map: mossyTex } : { color: 0x3c384a }),
      ...(stoneBump ? { bumpMap: stoneBump, bumpScale: 0.06 } : {}),
      roughness: 0.9
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x22232f,
      metalness: 0.86,
      roughness: 0.34,
      ...(ironBump ? { bumpMap: ironBump, bumpScale: 0.03 } : {})
    });

    // Helper: Open Gothic Wrought-Iron Picket Fence (replaces opaque black walls!)
    const buildWroughtIronFence = (width: number, height: number): THREE.Group => {
      const fence = new THREE.Group();
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, 0.09), darkIronMat);
      topRail.position.y = height - 0.16;
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.07), darkIronMat);
      midRail.position.y = height * 0.45;
      const lowRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.1), darkIronMat);
      lowRail.position.y = 0.22;
      fence.add(topRail, midRail, lowRail);

      const picketCount = Math.max(3, Math.floor(width / 0.36));
      for (let i = 0; i <= picketCount; i++) {
        const px = -width * 0.5 + (i / picketCount) * width;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, height, 6), darkIronMat);
        bar.position.set(px, height * 0.5, 0);
        const spear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), darkIronMat);
        spear.position.set(px, height + 0.09, 0);
        fence.add(bar, spear);
      }
      return fence;
    };

    // 1. Cemetery Ground (Extending from z: -23.5 to z: -48)
    const cemeteryGeo = new THREE.PlaneGeometry(16, 26);
    const cemeteryMat = new THREE.MeshStandardMaterial({
      color: 0x8b86a3,
      ...(cemGroundTex ? { map: cemGroundTex } : { color: 0x252232 }),
      roughness: 0.92
    });
    const cemeteryGround = new THREE.Mesh(cemeteryGeo, cemeteryMat);
    cemeteryGround.rotation.x = -Math.PI / 2;
    cemeteryGround.position.set(0, 0.01, -36);
    cemeteryGround.receiveShadow = true;
    this.scene.add(cemeteryGround);

    // 2. Gothic Stone Pillars & Open Wrought-Iron Cemetery Gate at z: -23.5
    [-2.8, 2.8].forEach(px => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 3.8, 0.84), stoneMat);
      pillar.position.set(px, 1.9, -23.5);
      pillar.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.22, 1.04), stoneMat);
      cap.position.set(px, 3.86, -23.5);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.92, 0.16), stoneMat);
      cross.position.set(px, 4.35, -23.5);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.16), stoneMat);
      crossH.position.set(px, 4.55, -23.5);
      this.scene.add(pillar, cap, cross, crossH);
    });

    // Open wrought-iron side railings connecting to village borders
    const sideFenceL = buildWroughtIronFence(4.5, 2.35);
    sideFenceL.position.set(-5.4, 0, -23.5);
    const sideFenceR = buildWroughtIronFence(4.5, 2.35);
    sideFenceR.position.set(5.4, 0, -23.5);
    this.scene.add(sideFenceL, sideFenceR);

    // Swinging Open-Picket Gate Wings
    this.cemeteryGateLeft = new THREE.Group();
    this.cemeteryGateLeft.position.set(-2.4, 0, -23.5);
    const leftBars = buildWroughtIronFence(2.3, 2.75);
    leftBars.position.set(1.15, 0, 0);
    this.cemeteryGateLeft.add(leftBars);
    this.scene.add(this.cemeteryGateLeft);

    this.cemeteryGateRight = new THREE.Group();
    this.cemeteryGateRight.position.set(2.4, 0, -23.5);
    const rightBars = buildWroughtIronFence(2.3, 2.75);
    rightBars.position.set(-1.15, 0, 0);
    this.cemeteryGateRight.add(rightBars);
    this.scene.add(this.cemeteryGateRight);

    // 3. Destructible Gravestones in the Cemetery
    const graveGeo = new THREE.BoxGeometry(0.55, 0.95, 0.2);
    const gravePositions = [
      { id: 'grave-1', x: -3.2, z: -27.5, name: 'Lápida de Penitente de Oakhaven' },
      { id: 'grave-2', x: 3.5, z: -29.0, name: 'Lápida Devota de San Jude' },
      { id: 'grave-3', x: -2.8, z: -35.0, name: 'Lápida Antigua de los Proscritos' },
      { id: 'grave-4', x: 3.2, z: -37.5, name: 'Lápida Consagrada' }
    ];

    gravePositions.forEach(gp => {
      const grave = new THREE.Mesh(graveGeo, stoneMat);
      grave.position.set(gp.x, 0.48, gp.z);
      grave.rotation.y = (Math.random() - 0.5) * 0.4;
      grave.castShadow = true;
      this.scene.add(grave);
      this.destructibles.push({
        id: gp.id,
        mesh: grave,
        position: grave.position,
        radius: 0.75,
        isDestroyed: false,
        name: gp.name
      });
    });

    // Destructible Ancient Sarcophagus
    const sarcGeo = new THREE.BoxGeometry(1.2, 0.75, 2.2);
    const sarcMesh = new THREE.Mesh(sarcGeo, stoneMat);
    sarcMesh.position.set(0, 0.38, -33.5);
    sarcMesh.castShadow = true;
    this.scene.add(sarcMesh);
    this.destructibles.push({
      id: 'sarcophagus-1',
      mesh: sarcMesh,
      position: sarcMesh.position,
      radius: 1.2,
      isDestroyed: false,
      name: 'Sarcófago de Piedra de San Jude'
    });

    // 4. Spectral Soul Braziers (stone dais + cyan dynamic light supporting `landmark_brazier_l/r` pixel-art sprites)
    [-2.5, 2.5].forEach(tx => {
      const torchBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.45, 6), stoneMat);
      torchBase.position.set(tx, 0.22, -31);
      const light = new THREE.PointLight(0x00e5ff, 2.4, 8);
      light.position.set(tx, 1.45, -31);
      this.scene.add(torchBase, light);
    });

    // 5. Crypt Mausoleum Entrance at z: -45
    const cryptGroup = new THREE.Group();
    cryptGroup.position.set(0, 0, -45);

    const cryptArch = new THREE.Mesh(new THREE.BoxGeometry(7.5, 5.0, 2.5), stoneMat);
    cryptArch.position.y = 2.5;
    cryptArch.castShadow = true;
    cryptGroup.add(cryptArch);

    // Dark descending portal
    const portalMat = new THREE.MeshBasicMaterial({ color: 0x020408 });
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.4), portalMat);
    portal.position.set(0, 1.7, 1.26);
    cryptGroup.add(portal);

    // Crypt Soul Light from inside
    const cryptLight = new THREE.PointLight(0x00e5ff, 3.0, 9);
    cryptLight.position.set(0, 2.0, 0.5);
    cryptGroup.add(cryptLight);

    this.scene.add(cryptGroup);
  }

  // =========================================================================
  // ENEMY 4: CRYPT PENITENT (SKELETON GUARDIAN)
  // =========================================================================
  private createSkeletonEnemy(): void {
    this.skeletonGroup = new THREE.Group();
    this.skeletonGroup.position.set(0, 0, -32);

    const boneMat = new THREE.MeshStandardMaterial({ color: 0xd8ceb8, roughness: 0.7 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x222228, metalness: 0.85, roughness: 0.4 });
    const cyanEyeMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    const tatteredMat = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.95 });

    // Spine and Ribs
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.1, 6), boneMat);
    spine.position.y = 1.0;
    spine.castShadow = true;
    this.skeletonGroup.add(spine);

    // Ribcage
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 4, 8, Math.PI), boneMat);
      rib.position.set(0, 0.85 + r * 0.16, 0.05);
      rib.rotation.x = Math.PI;
      this.skeletonGroup.add(rib);
    }

    // Tattered Shroud / Cloak
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.44, 1.4, 6), tatteredMat);
    cloak.position.y = 0.75;
    this.skeletonGroup.add(cloak);

    // Skull
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.32), boneMat);
    skull.position.set(0, 1.75, 0);
    skull.castShadow = true;
    this.skeletonGroup.add(skull);

    // Glowing Cyan Eyes
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 4, 4), cyanEyeMat);
    eyeL.position.set(-0.07, 1.76, 0.16);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.04, 4, 4), cyanEyeMat);
    eyeR.position.set(0.07, 1.76, 0.16);
    this.skeletonGroup.add(eyeL, eyeR);

    // Greatsword (Rusted Claymore)
    const swordGroup = new THREE.Group();
    swordGroup.position.set(0.48, 1.1, 0.25);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.04), darkMetalMat);
    blade.position.y = 0.6;
    blade.castShadow = true;
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), darkMetalMat);
    hilt.position.y = -0.2;
    swordGroup.add(blade, hilt);
    this.skeletonSwordMesh = swordGroup as any;
    this.skeletonGroup.add(swordGroup);

    // Warning Octahedron
    const warnMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    this.skeletonWarningMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), warnMat);
    this.skeletonWarningMesh.position.set(0, 2.3, 0);
    this.skeletonWarningMesh.visible = false;
    this.skeletonGroup.add(this.skeletonWarningMesh);

    // Waypoints in Cemetery
    this.skeletonWaypoints = [
      new THREE.Vector3(-2.0, 0, -28),
      new THREE.Vector3(2.5, 0, -34),
      new THREE.Vector3(-1.5, 0, -40)
    ];

    this.scene.add(this.skeletonGroup);
  }

  // =========================================================================
  // SUBTERRANEAN CRYPTS (DUNGEON CRAWLER EXPANSION)
  // =========================================================================
  private createCryptInterior(): void {
    this.cryptInteriorGroup = new THREE.Group();
    // Crypt spans from z: -68 to z: -114 (46 meters long), x: -6.5 to +6.5 (13 meters wide)
    const cryptFloorTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_cobblestone_street', 5, 16);
    const cryptWallTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 12, 2);
    const cryptArchTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 1, 2);
    const cryptBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 4, 4);

    const cryptStoneMat = new THREE.MeshStandardMaterial({
      color: 0xa29cb8,
      ...(cryptFloorTex ? { map: cryptFloorTex } : { color: 0x2c2838 }),
      ...(cryptBump ? { bumpMap: cryptBump, bumpScale: 0.05 } : {}),
      roughness: 0.9
    });
    const wallStoneMat = new THREE.MeshStandardMaterial({
      color: 0xb0a9c4,
      ...(cryptWallTex ? { map: cryptWallTex } : { color: 0x363246 }),
      ...(cryptBump ? { bumpMap: cryptBump, bumpScale: 0.06 } : {}),
      roughness: 0.88
    });
    const archMat = new THREE.MeshStandardMaterial({
      color: 0xc2bcd6,
      ...(cryptArchTex ? { map: cryptArchTex } : { color: 0x443e56 }),
      roughness: 0.84
    });
    const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x181820, metalness: 0.85, roughness: 0.35 });
    const bronzeGrateMat = new THREE.MeshStandardMaterial({ color: 0x3d2812, metalness: 0.7, roughness: 0.5 });
    const ironSpikeMat = new THREE.MeshStandardMaterial({ color: 0x2b2b33, metalness: 0.9, roughness: 0.25 });
    const torchWoodMat = new THREE.MeshStandardMaterial({ color: 0x201408, roughness: 0.9 });
    const torchFlameMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.88 });
    const torchCoreMat = new THREE.MeshBasicMaterial({ color: 0xffee99 });
    const cyanFlameMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.9 });

    // 1. Crypt Flagstone Floor
    const floorGeo = new THREE.PlaneGeometry(13, 46);
    const cryptFloor = new THREE.Mesh(floorGeo, cryptStoneMat);
    cryptFloor.rotation.x = -Math.PI / 2;
    cryptFloor.position.set(0, 0.01, -91);
    cryptFloor.receiveShadow = true;
    this.cryptInteriorGroup.add(cryptFloor);

    // 2. Vaulted Ceiling (y = 5.2)
    const ceilingGeo = new THREE.PlaneGeometry(13, 46);
    const cryptCeiling = new THREE.Mesh(ceilingGeo, wallStoneMat);
    cryptCeiling.rotation.x = Math.PI / 2;
    cryptCeiling.position.set(0, 5.2, -91);
    this.cryptInteriorGroup.add(cryptCeiling);

    // 3. Side Walls (Left x = -6.5, Right x = 6.5)
    const wallGeo = new THREE.BoxGeometry(0.8, 5.2, 46);
    const wallL = new THREE.Mesh(wallGeo, wallStoneMat);
    wallL.position.set(-6.5, 2.6, -91);
    wallL.receiveShadow = true;
    const wallR = new THREE.Mesh(wallGeo, wallStoneMat);
    wallR.position.set(6.5, 2.6, -91);
    wallR.receiveShadow = true;
    this.cryptInteriorGroup.add(wallL, wallR);

    // 4. Entrance End Wall (z = -68) and Deep Altar Wall (z = -114)
    const endWallGeo = new THREE.BoxGeometry(13, 5.2, 0.8);
    const wallEntrance = new THREE.Mesh(endWallGeo, wallStoneMat);
    wallEntrance.position.set(0, 2.6, -68);
    const wallDeep = new THREE.Mesh(endWallGeo, wallStoneMat);
    wallDeep.position.set(0, 2.6, -114);
    this.cryptInteriorGroup.add(wallEntrance, wallDeep);

    // 5. Entrance Staircase & Exit Portal at z = -70
    for (let s = 0; s < 5; s++) {
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 0.6), archMat);
      stepMesh.position.set(0, 0.125 + s * 0.22, -68.8 - s * 0.5);
      this.cryptInteriorGroup.add(stepMesh);
    }
    const exitArch = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4.0, 0.6), archMat);
    exitArch.position.set(0, 2.0, -69.2);
    const exitPortalMat = new THREE.MeshBasicMaterial({ color: 0x050d1a });
    const exitPortal = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.2), exitPortalMat);
    exitPortal.position.set(0, 1.6, -68.8);
    const exitLight = new THREE.PointLight(0x4488ff, 1.8, 7);
    exitLight.position.set(0, 1.8, -70.0);
    this.cryptInteriorGroup.add(exitArch, exitPortal, exitLight);

    // 6. Transverse Gothic Rib Arches & Heavy Pillars every 6m
    const archZPositions = [-74, -80, -86, -92, -98, -104, -110];
    archZPositions.forEach(az => {
      // Left Pillar
      const pilL = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 5.2, 8), archMat);
      pilL.position.set(-4.5, 2.6, az);
      pilL.castShadow = true;
      // Right Pillar
      const pilR = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 5.2, 8), archMat);
      pilR.position.set(4.5, 2.6, az);
      pilR.castShadow = true;
      // Gothic Rib Beam across ceiling
      const archBeam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.4, 0.6), archMat);
      archBeam.position.set(0, 5.0, az);

      this.cryptInteriorGroup.add(pilL, pilR, archBeam);

      // Iron Torch Sconces on Pillars (dual-layer sculpted flame instead of blocky dodecahedron)
      [-4.1, 4.1].forEach((tx) => {
        const torchSconce = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.24), torchWoodMat);
        torchSconce.position.set(tx, 2.4, az);
        const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 6), torchFlameMat);
        flameOuter.position.set(tx, 2.75, az);
        const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 6), torchCoreMat);
        flameInner.position.set(tx, 2.7, az);
        const light = new THREE.PointLight(0xff7722, 1.7, 8.5);
        light.position.set(tx, 2.78, az);
        this.cryptInteriorGroup.add(torchSconce, flameOuter, flameInner, light);
      });
    });

    // 7. Spike Traps (Trap 1: x: -1.2, z: -80 | Trap 2: x: 1.5, z: -91)
    const trapConfigs = [
      { x: -1.2, z: -80 },
      { x: 1.5, z: -91 }
    ];
    this.spikeTraps = [];
    trapConfigs.forEach(tc => {
      const trapDomain = new SpikeTrap({ x: tc.x, z: tc.z, triggerRadius: 1.2, damage: 25, resetCooldown: 2.2 });
      const trapMeshGroup = new THREE.Group();
      trapMeshGroup.position.set(tc.x, 0.02, tc.z);

      // Iron frame grate
      const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 1.8), bronzeGrateMat);
      trapMeshGroup.add(frameMesh);

      // Spikes (8 spikes inside slots)
      const spikes: THREE.Mesh[] = [];
      const spikeGeo = new THREE.ConeGeometry(0.06, 0.75, 6);
      for (let ix = -0.6; ix <= 0.6; ix += 0.4) {
        for (let iz = -0.4; iz <= 0.4; iz += 0.8) {
          const spike = new THREE.Mesh(spikeGeo, ironSpikeMat);
          spike.position.set(ix, -0.35, iz);
          trapMeshGroup.add(spike);
          spikes.push(spike);
        }
      }

      this.cryptInteriorGroup.add(trapMeshGroup);
      this.spikeTraps.push({
        trap: trapDomain,
        meshGroup: trapMeshGroup,
        spikeMeshes: spikes
      });
    });

    // 8. Sarcophagi
    // Sarcophagus 1 (Loot): Profaned sarcophagus at (-3.8, 0, -85)
    this.cryptSarcophagusLootGroup = new THREE.Group();
    this.cryptSarcophagusLootGroup.position.set(-3.8, 0, -85);
    const sarcBase1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 2.4), archMat);
    sarcBase1.position.y = 0.4;
    sarcBase1.castShadow = true;
    const sarcLid1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 2.5), archMat);
    sarcLid1.position.set(0, 0.9, 0);
    sarcLid1.name = 'sarcLid1';
    this.cryptSarcophagusLootGroup.add(sarcBase1, sarcLid1);
    this.cryptInteriorGroup.add(this.cryptSarcophagusLootGroup);

    // Sarcophagus 2 (Ambush): Sealed tomb at (3.8, 0, -97)
    this.cryptSarcophagusAmbushGroup = new THREE.Group();
    this.cryptSarcophagusAmbushGroup.position.set(3.8, 0, -97);
    const sarcBase2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 2.4), archMat);
    sarcBase2.position.y = 0.4;
    sarcBase2.castShadow = true;
    const sarcLid2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 2.5), archMat);
    sarcLid2.position.set(0, 0.9, 0);
    sarcLid2.name = 'sarcLid2';
    this.cryptSarcophagusAmbushGroup.add(sarcBase2, sarcLid2);
    this.cryptInteriorGroup.add(this.cryptSarcophagusAmbushGroup);

    // 9. Great Inquisitor Altar at z = -108
    const altarGroup = new THREE.Group();
    altarGroup.position.set(0, 0, -108);
    const altarBase = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.1, 2.4), archMat);
    altarBase.position.y = 0.55;
    altarBase.castShadow = true;
    const altarCross = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 0.15), archMat);
    altarCross.position.set(0, 2.2, 0);
    const altarCrossH = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 0.15), archMat);
    altarCrossH.position.set(0, 2.6, 0);
    altarGroup.add(altarBase, altarCross, altarCrossH);

    // 2 Cyan Spectral Pebeteros flanking the altar
    [-2.8, 2.8].forEach(px => {
      const brazer = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.2, 1.2, 8), darkIronMat);
      brazer.position.set(px, 0.6, -106);
      const brazerFlameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 6), cyanFlameMat);
      brazerFlameOuter.position.set(px, 1.44, -106);
      const brazerFlameInner = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.28, 6),
        new THREE.MeshBasicMaterial({ color: 0xccffff })
      );
      brazerFlameInner.position.set(px, 1.38, -106);
      const brazerLight = new THREE.PointLight(0x00e5ff, 2.5, 9);
      brazerLight.position.set(px, 1.5, -106);
      altarGroup.add(brazer, brazerFlameOuter, brazerFlameInner, brazerLight);
    });
    this.cryptInteriorGroup.add(altarGroup);

    // 10. Gateway Archway to El Bosque del Sauce Negro at z = -110.8
    const forestPortalArch = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.6, 0.7), archMat);
    forestPortalArch.position.set(0, 2.3, -110.8);

    const forestPortalMat = new THREE.MeshBasicMaterial({
      color: 0x8822cc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75
    });
    const forestPortalPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8), forestPortalMat);
    forestPortalPlane.position.set(0, 1.9, -110.5);

    const forestPortalLight = new THREE.PointLight(0xbb44ff, 2.2, 9);
    forestPortalLight.position.set(0, 2.0, -110.0);

    const rootMat = new THREE.MeshStandardMaterial({ color: 0x181014, roughness: 0.95 });
    [-1.6, 1.6].forEach(rx => {
      const rootTendril = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 4.8, 6), rootMat);
      rootTendril.position.set(rx, 2.4, -110.4);
      rootTendril.rotation.z = rx > 0 ? -0.15 : 0.15;
      this.cryptInteriorGroup.add(rootTendril);
    });

    this.cryptInteriorGroup.add(forestPortalArch, forestPortalPlane, forestPortalLight);

    this.scene.add(this.cryptInteriorGroup);
  }

  // =========================================================================
  // SUB-BOSS: EL INQUISIDOR CAÍDO DE LAS CATACUMBAS
  // =========================================================================
  private createInquisitorBoss(): void {
    this.inquisitorGroup = new THREE.Group();
    this.inquisitorGroup.position.set(0, 0, -105);

    const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x14141c, metalness: 0.88, roughness: 0.3 });
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0x8a6d2b, metalness: 0.8, roughness: 0.4 });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x220c18, roughness: 0.95 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xd2c7b2, roughness: 0.7 });
    const violetGlowMat = new THREE.MeshBasicMaterial({ color: 0x9b59b6 });
    const redGlowMat = new THREE.MeshBasicMaterial({ color: 0xff1144 });

    // Armored Torso / Breastplate
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.9, 0.42), darkIronMat);
    torso.position.y = 1.35;
    torso.castShadow = true;
    this.inquisitorGroup.add(torso);

    // Gold Inquisitorial Cross on breastplate
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.05), goldTrimMat);
    crossV.position.set(0, 1.35, 0.22);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.05), goldTrimMat);
    crossH.position.set(0, 1.5, 0.22);
    this.inquisitorGroup.add(crossV, crossH);

    // Pauldrons (Spiked Shoulder Guards)
    [-0.52, 0.52].forEach(px => {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.4), darkIronMat);
      pauldron.position.set(px, 1.8, 0);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.25, 4), darkIronMat);
      spike.position.set(px, 2.05, 0);
      this.inquisitorGroup.add(pauldron, spike);
    });

    // Skull Head
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.34), boneMat);
    skull.position.set(0, 2.0, 0);
    this.inquisitorGroup.add(skull);

    // Glowing Eyes
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), redGlowMat);
    eyeL.position.set(-0.08, 2.02, 0.18);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), redGlowMat);
    eyeR.position.set(0.08, 2.02, 0.18);
    const eyeLight = new THREE.PointLight(0xff1144, 2.0, 5);
    eyeLight.position.set(0, 2.05, 0.3);
    this.inquisitorGroup.add(eyeL, eyeR, eyeLight);

    // Inquisitor Wide-Brimmed Hat
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.06, 16), clothMat);
    hatBrim.position.set(0, 2.22, 0);
    const hatCrown = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 8), clothMat);
    hatCrown.position.set(0, 2.62, 0);
    this.inquisitorGroup.add(hatBrim, hatCrown);

    // Ragged Cloak & Tabard
    const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.06), clothMat);
    tabard.position.set(0, 0.85, 0.15);
    const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.4, 0.08), clothMat);
    cloak.position.set(0, 1.05, -0.22);
    this.inquisitorGroup.add(tabard, cloak);

    // Armored Legs
    [-0.22, 0.22].forEach(lx => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, 0.24), darkIronMat);
      leg.position.set(lx, 0.45, 0);
      leg.castShadow = true;
      this.inquisitorGroup.add(leg);
    });

    // Weapon: Spiked Morningstar / Mace (Right Hand)
    const maceGroup = new THREE.Group();
    maceGroup.position.set(0.62, 1.1, 0.2);
    const maceHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 6), darkIronMat);
    maceHaft.rotation.x = Math.PI / 4;
    const maceHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), darkIronMat);
    maceHead.position.set(0, 0.45, 0.45);
    maceGroup.add(maceHaft, maceHead);

    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), darkIronMat);
      const angle = (i / 6) * Math.PI * 2;
      sp.position.set(Math.cos(angle) * 0.2, 0.45 + Math.sin(angle) * 0.2, 0.45);
      maceGroup.add(sp);
    }
    this.inquisitorGroup.add(maceGroup);

    // Offhand: Corrupted Shield of Dark Fire (Left Hand)
    const shieldGroup = new THREE.Group();
    shieldGroup.position.set(-0.62, 1.25, 0.3);
    const shieldPlate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.0, 0.08), darkIronMat);
    shieldPlate.castShadow = true;
    const shieldCross = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 0.1), violetGlowMat);
    shieldCross.position.z = 0.02;
    const shieldLight = new THREE.PointLight(0x9b59b6, 1.5, 4);
    shieldLight.position.set(0, 0, 0.25);
    shieldGroup.add(shieldPlate, shieldCross, shieldLight);
    this.inquisitorGroup.add(shieldGroup);

    // Warning mesh above head for windup
    const warnGeo = new THREE.ConeGeometry(0.18, 0.4, 4);
    this.inquisitorWarningMesh = new THREE.Mesh(warnGeo, redGlowMat);
    this.inquisitorWarningMesh.position.set(0, 3.2, 0);
    this.inquisitorWarningMesh.visible = false;
    this.inquisitorGroup.add(this.inquisitorWarningMesh);

    // Ground Slam AoE Telegraph Mesh
    const telegraphGeo = new THREE.RingGeometry(0.3, CatacombInquisitor.SLAM_RADIUS, 32);
    const telegraphMat = new THREE.MeshBasicMaterial({ color: 0x9b59b6, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
    this.inquisitorSlamTelegraphMesh = new THREE.Mesh(telegraphGeo, telegraphMat);
    this.inquisitorSlamTelegraphMesh.rotation.x = -Math.PI / 2;
    this.inquisitorSlamTelegraphMesh.position.set(0, 0.05, 0);
    this.inquisitorSlamTelegraphMesh.visible = false;
    this.scene.add(this.inquisitorSlamTelegraphMesh);

    this.scene.add(this.inquisitorGroup);
  }

  // =========================================================================
  // AMBUSH SKELETON IN SARCOPHAGUS 2
  // =========================================================================
  private createCryptAmbushSkeleton(): void {
    this.cryptAmbushSkeletonGroup = new THREE.Group();
    this.cryptAmbushSkeletonGroup.position.set(3.8, -1.0, -97);
    this.cryptAmbushSkeletonGroup.visible = false;

    const boneMat = new THREE.MeshStandardMaterial({ color: 0xc8baa0, roughness: 0.75 });
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 6), boneMat);
    spine.position.y = 0.9;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.28), boneMat);
    skull.position.set(0, 1.6, 0);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 4, 4), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    eyeL.position.set(-0.06, 1.62, 0.14);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.03, 4, 4), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    eyeR.position.set(0.06, 1.62, 0.14);

    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.04), new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.8 }));
    sword.position.set(0.45, 1.1, 0.2);

    this.cryptAmbushSkeletonGroup.add(spine, skull, eyeL, eyeR, sword);
    this.scene.add(this.cryptAmbushSkeletonGroup);
  }

  // =========================================================================
  // ZONE 3: EL BOSQUE DEL SAUCE NEGRO (BLACK WILLOW FOREST)
  // =========================================================================
  private createBlackWillowForest(): void {
    this.blackWillowForestGroup = new THREE.Group();

    const forestSoilTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_willow_forest_floor', 6, 18);
    const barkTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_oak_bark', 2, 3);
    const willowLeafTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_willow_foliage', 3, 3);
    const mossyStoneTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_mossy_stone', 2, 2);
    const stoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 2, 2);

    // 1. HD-2D Moonlit Mossy Soil & Fallen Silver-Leaf Ground (z: -125 to -172, x: -7.5 to 7.5)
    const forestGroundGeo = new THREE.PlaneGeometry(16, 52, 16, 16);
    const forestGroundMat = new THREE.MeshStandardMaterial({
      color: 0xc8dcd0,
      ...(forestSoilTex ? { map: forestSoilTex } : { color: 0x243428 }),
      roughness: 0.9,
      metalness: 0.06
    });
    const forestGround = new THREE.Mesh(forestGroundGeo, forestGroundMat);
    forestGround.rotation.x = -Math.PI / 2;
    forestGround.position.set(0, 0, -148.5);
    forestGround.receiveShadow = true;
    this.blackWillowForestGroup.add(forestGround);

    // 2. Gateway Arch returning to Crypts at z = -125.8
    const stoneArchMat = new THREE.MeshStandardMaterial({
      color: 0xb6b0c8,
      ...(mossyStoneTex ? { map: mossyStoneTex } : { color: 0x222226 }),
      ...(stoneBump ? { bumpMap: stoneBump, bumpScale: 0.055 } : {}),
      roughness: 0.9
    });
    const cryptReturnArch = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.6, 0.7), stoneArchMat);
    cryptReturnArch.position.set(0, 2.3, -125.8);

    const cryptReturnMat = new THREE.MeshBasicMaterial({
      color: 0x00c8ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75
    });
    const cryptReturnPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8), cryptReturnMat);
    cryptReturnPlane.position.set(0, 1.9, -126.1);

    const cryptReturnLight = new THREE.PointLight(0x00e5ff, 2.0, 8);
    cryptReturnLight.position.set(0, 2.0, -126.5);
    this.blackWillowForestGroup.add(cryptReturnArch, cryptReturnPlane, cryptReturnLight);

    // 3. Ancient Gnarled Black Willows (14 trees scattered along the trail with HD-2D bark & weeping violet foliage)
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x8f7462,
      ...(barkTex ? { map: barkTex } : { color: 0x1a1210 }),
      roughness: 0.95
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xcbb8e8,
      ...(willowLeafTex ? { map: willowLeafTex } : { color: 0x22132a }),
      emissive: 0x140822,
      emissiveIntensity: 0.25,
      roughness: 0.86
    });

    const willowConfigs = [
      { x: -5.2, z: -129, scale: 1.1, rot: 0.2 },
      { x: 4.8, z: -131, scale: 1.2, rot: -0.3 },
      { x: -4.5, z: -136, scale: 1.0, rot: 0.5 },
      { x: 5.5, z: -138, scale: 1.3, rot: -0.4 },
      { x: -6.0, z: -143, scale: 1.25, rot: 0.1 },
      { x: 6.2, z: -145, scale: 1.15, rot: -0.2 },
      { x: -4.8, z: -152, scale: 1.35, rot: 0.4 },
      { x: 5.2, z: -153, scale: 1.2, rot: -0.5 },
      { x: -5.8, z: -160, scale: 1.1, rot: 0.3 },
      { x: 5.6, z: -162, scale: 1.3, rot: -0.1 },
      { x: -4.2, z: -167, scale: 1.15, rot: 0.2 },
      { x: 4.5, z: -168, scale: 1.2, rot: -0.3 },
      { x: -2.8, z: -171, scale: 1.0, rot: 0.1 },
      { x: 2.8, z: -171, scale: 1.0, rot: -0.2 }
    ];

    willowConfigs.forEach(tc => {
      const treeGroup = new THREE.Group();
      treeGroup.position.set(tc.x, 0, tc.z);
      treeGroup.rotation.y = tc.rot;
      treeGroup.scale.set(tc.scale, tc.scale, tc.scale);

      // Twisted Trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.65, 5.2, 7), trunkMat);
      trunk.position.y = 2.6;
      trunk.castShadow = true;
      treeGroup.add(trunk);

      // Hanging weeping foliage canopy (cascade of 3 drooping layers)
      [
        { y: 4.8, r: 1.6, h: 2.2 },
        { y: 3.8, r: 2.1, h: 2.0 },
        { y: 2.9, r: 1.7, h: 1.6 }
      ].forEach(layer => {
        const foliage = new THREE.Mesh(new THREE.ConeGeometry(layer.r, layer.h, 7), leafMat);
        foliage.position.y = layer.y;
        foliage.castShadow = true;
        treeGroup.add(foliage);
      });

      this.blackWillowForestGroup.add(treeGroup);
    });

    // 4. Monumental Central Black Willow Sanctuary Base at (0, 0, -150)
    // Low gnarled root buttresses + mossy mound supporting the unobstructed 7.2x8.6m `prop_great_black_willow.png` HD-2D sprite!
    const greatWillowGroup = new THREE.Group();
    greatWillowGroup.position.set(0, 0, -150);

    const greatTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x7d6254,
      ...(barkTex ? { map: barkTex } : { color: 0x11090c }),
      roughness: 0.96
    });

    const rootMound = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.1, 0.48, 12), stoneArchMat);
    rootMound.position.y = 0.24;
    rootMound.receiveShadow = true;
    greatWillowGroup.add(rootMound);

    // 4 Low Spreading Root Spurs around the base (never blocking the pixel-art tree trunk/canopy!)
    [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].forEach(ang => {
      const rootArch = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 2.4, 6), greatTrunkMat);
      rootArch.position.set(Math.cos(ang) * 2.15, 0.42, Math.sin(ang) * 2.15);
      rootArch.rotation.z = Math.sin(ang) * 1.15;
      rootArch.rotation.x = Math.cos(ang) * 1.15;
      greatWillowGroup.add(rootArch);
    });

    // Ambient Ethereal Core Glow of the Great Willow
    const greatWillowLight = new THREE.PointLight(0xaa33ff, 3.4, 24);
    greatWillowLight.position.set(0, 4.2, 0.6);
    greatWillowGroup.add(greatWillowLight);

    this.blackWillowForestGroup.add(greatWillowGroup);

    // 5. Altar del Aquelarre (Altar de las Nueve Hermanas) at (0, 0, -155)
    this.sisterAltarGroup = new THREE.Group();
    this.sisterAltarGroup.position.set(0, 0, -155);

    const altarSlateMat = stoneArchMat;
    // Circular dais
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.45, 18), altarSlateMat);
    dais.position.y = 0.22;
    dais.receiveShadow = true;
    this.sisterAltarGroup.add(dais);

    // Glowing Runic Circle on Dais
    const runicMat = new THREE.MeshBasicMaterial({
      color: 0xcc66ff,
      side: THREE.DoubleSide
    });
    const runicRing = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.55, 32), runicMat);
    runicRing.rotation.x = -Math.PI / 2;
    runicRing.position.y = 0.46;
    this.sisterAltarGroup.add(runicRing);

    // 9 Standing Megalith Stones (Las Nueve Hermanas)
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2;
      const menhir = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.6, 0.32), altarSlateMat);
      menhir.position.set(Math.cos(angle) * 2.3, 0.8, Math.sin(angle) * 2.3);
      menhir.rotation.y = angle;
      menhir.castShadow = true;
      this.sisterAltarGroup.add(menhir);
    }

    // Central Offering Pedestal
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.1, 8), altarSlateMat);
    pedestal.position.y = 0.95;
    pedestal.castShadow = true;
    this.sisterAltarGroup.add(pedestal);

    // Floating Relic Mesh: Colmillo del Sauce Negro (Twin ritual daggers)
    this.willowRelicMeshGroup = new THREE.Group();
    this.willowRelicMeshGroup.position.set(0, 1.7, 0);

    const daggerBladeMat = new THREE.MeshStandardMaterial({
      color: 0x221133,
      metalness: 0.85,
      roughness: 0.25,
      emissive: 0x9933ee,
      emissiveIntensity: 0.6
    });
    const daggerHiltMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.3 });

    // Dagger 1
    const d1 = new THREE.Group();
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.02), daggerBladeMat);
    const guard1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.04), daggerHiltMat);
    guard1.position.y = -0.32;
    const grip1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), daggerHiltMat);
    grip1.position.y = -0.45;
    d1.add(blade1, guard1, grip1);
    d1.rotation.z = 0.4;
    d1.position.x = -0.15;

    // Dagger 2
    const d2 = new THREE.Group();
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.02), daggerBladeMat);
    const guard2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.04), daggerHiltMat);
    guard2.position.y = -0.32;
    const grip2 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), daggerHiltMat);
    grip2.position.y = -0.45;
    d2.add(blade2, guard2, grip2);
    d2.rotation.z = -0.4;
    d2.position.x = 0.15;

    this.willowRelicMeshGroup.add(d1, d2);

    const relicGlow = new THREE.PointLight(0xcc55ff, 2.5, 6);
    this.willowRelicMeshGroup.add(relicGlow);

    this.sisterAltarGroup.add(this.willowRelicMeshGroup);
    this.blackWillowForestGroup.add(this.sisterAltarGroup);

    // 6. Bioluminescent Spores Particles (120 drifting motes)
    const sporeCount = 120;
    const sporeGeo = new THREE.BufferGeometry();
    const sporePositions = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      sporePositions[i * 3] = (Math.random() - 0.5) * 14;     // x: -7 to 7
      sporePositions[i * 3 + 1] = 0.4 + Math.random() * 4.5; // y: 0.4 to 4.9
      sporePositions[i * 3 + 2] = -126 - Math.random() * 44; // z: -126 to -170
    }
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePositions, 3));
    const sporeMat = new THREE.PointsMaterial({
      color: 0xbb55ff,
      size: 0.18,
      transparent: true,
      opacity: 0.8
    });
    this.willowSporesPoints = new THREE.Points(sporeGeo, sporeMat);
    this.blackWillowForestGroup.add(this.willowSporesPoints);

    this.scene.add(this.blackWillowForestGroup);
  }

  // =========================================================================
  // ENEMY: ACECHADOR DE RAÍCES DEL SAUCE NEGRO (ROOT PROWLER)
  // =========================================================================
  private createRootProwlerBeast(): void {
    this.rootProwlerGroup = new THREE.Group();
    this.rootProwlerGroup.position.set(0, 0, -140);

    const rootWoodMat = new THREE.MeshStandardMaterial({
      color: 0x1f140e,
      roughness: 0.95,
      metalness: 0.05
    });
    const spineThornMat = new THREE.MeshStandardMaterial({
      color: 0x331c12,
      roughness: 0.8
    });
    const beastEyesMat = new THREE.MeshBasicMaterial({ color: 0xbb44ff });

    // 1. Quadruped Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 1.7), rootWoodMat);
    torso.position.y = 0.8;
    torso.castShadow = true;
    this.rootProwlerGroup.add(torso);

    // 2. Thorny Spine Ridge (4 thorny cones along the back)
    for (let i = 0; i < 4; i++) {
      const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 5), spineThornMat);
      thorn.position.set(0, 1.25, -0.6 + i * 0.4);
      thorn.rotation.x = -0.2;
      this.rootProwlerGroup.add(thorn);
    }

    // 3. Predatory Lupine/Feline Root Skull
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.95, 0.95);

    const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.65), rootWoodMat);
    cranium.castShadow = true;
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.5), rootWoodMat);
    snout.position.set(0, -0.08, 0.45);

    // Glowing Violet Eyes
    const eyeGeo = new THREE.SphereGeometry(0.06, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, beastEyesMat);
    eyeL.position.set(-0.16, 0.08, 0.32);
    const eyeR = new THREE.Mesh(eyeGeo, beastEyesMat);
    eyeR.position.set(0.16, 0.08, 0.32);

    this.rootProwlerEyesLight = new THREE.PointLight(0xbb44ff, 1.8, 5.0);
    this.rootProwlerEyesLight.position.set(0, 0.1, 0.4);

    headGroup.add(cranium, snout, eyeL, eyeR, this.rootProwlerEyesLight);
    this.rootProwlerGroup.add(headGroup);

    // 4. Quadruped Limbs (4 clawed root legs)
    const legGeo = new THREE.CylinderGeometry(0.1, 0.07, 0.85, 6);
    const legOffsets = [
      { x: -0.42, z: 0.6 },
      { x: 0.42, z: 0.6 },
      { x: -0.42, z: -0.6 },
      { x: 0.42, z: -0.6 }
    ];
    legOffsets.forEach(lo => {
      const leg = new THREE.Mesh(legGeo, rootWoodMat);
      leg.position.set(lo.x, 0.42, lo.z);
      leg.castShadow = true;
      this.rootProwlerGroup.add(leg);
    });

    // 5. Warning Telegraph Ring (for lunging pounce attack)
    const warnMat = new THREE.MeshBasicMaterial({
      color: 0xff2266,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide
    });
    this.rootProwlerWarningMesh = new THREE.Mesh(new THREE.RingGeometry(0.8, 2.2, 24), warnMat);
    this.rootProwlerWarningMesh.rotation.x = -Math.PI / 2;
    this.rootProwlerWarningMesh.position.set(0, 0.04, 0);
    this.rootProwlerWarningMesh.visible = false;
    this.rootProwlerGroup.add(this.rootProwlerWarningMesh);

    this.scene.add(this.rootProwlerGroup);
  }

  // =========================================================================
  // KHATERINE SPECIAL: ECO DEL AQUELARRE SPECTRAL DAGGER VORTEX
  // =========================================================================
  private createDaggerVortexMesh(): void {
    this.daggerVortexMeshGroup = new THREE.Group();

    const spectralMat = new THREE.MeshBasicMaterial({
      color: 0xcc66ff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide
    });

    // 2 Spectral Daggers orbiting at 180 degrees
    [-1.6, 1.6].forEach(dx => {
      const dMesh = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95, 4), spectralMat);
      dMesh.rotation.z = Math.PI / 2;
      dMesh.position.set(dx, 0.9, 0);
      this.daggerVortexMeshGroup.add(dMesh);
    });

    // Swirling trail ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xbb33ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const vortexRing = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.8, 32), ringMat);
    vortexRing.rotation.x = -Math.PI / 2;
    vortexRing.position.y = 0.9;
    this.daggerVortexMeshGroup.add(vortexRing);

    this.daggerVortexMeshGroup.visible = false;
    this.scene.add(this.daggerVortexMeshGroup);
  }

  // =========================================================================
  // ACT II: CAMPANARIO DEL SUR, CELDA DE SAL & GRAN CRISOL (CAPS VII - IX)
  // =========================================================================
  private createBelltowerAct2(): void {
    this.belltowerGroup = new THREE.Group();
    this.belltowerGroup.position.set(0, 0, -202);

    const foundryBrickTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_foundry_brick_bronze', 6, 6);
    const plankTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_wood_planks', 1, 3);
    const stoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 4, 4);
    const woodBump = GothicMaterialLibrary3D.getSurfaceTexture('charred_wood', 2, 4);
    const metalBump = GothicMaterialLibrary3D.getSurfaceTexture('forged_metal', 2, 2);

    const stoneFloorMat = new THREE.MeshStandardMaterial({
      color: 0xc8bcc8,
      ...(foundryBrickTex ? { map: foundryBrickTex } : { color: 0x221e28 }),
      roughness: 0.86,
      ...(stoneBump ? { bumpMap: stoneBump, bumpScale: 0.06 } : {})
    });
    const woodBeamMat = new THREE.MeshStandardMaterial({
      color: 0xb89c82,
      ...(plankTex ? { map: plankTex } : { color: 0x3d2719 }),
      roughness: 0.85,
      ...(woodBump ? { bumpMap: woodBump, bumpScale: 0.05 } : {})
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x9c7218,
      metalness: 0.86,
      roughness: 0.32,
      ...(metalBump ? { bumpMap: metalBump, bumpScale: 0.04 } : {})
    });
    const saltMat = new THREE.MeshStandardMaterial({ color: 0xf5f5fa, roughness: 0.4, emissive: 0x222233 });

    // 1. Circular Stone Platform (HD-2D foundry brick & bronze trim)
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(14, 15, 0.8, 24), stoneFloorMat);
    platform.position.y = -0.4;
    platform.receiveShadow = true;
    this.belltowerGroup.add(platform);

    // 2. Timber Scaffolding (4 upright posts & crossbeams framing `landmark_bronze_bell` prop_bronze_bell.png!)
    const postPositions = [
      { x: -3.5, z: -3.5 },
      { x: 3.5, z: -3.5 },
      { x: -3.5, z: 3.5 },
      { x: 3.5, z: 3.5 }
    ];
    postPositions.forEach(p => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 9.0, 0.45), woodBeamMat);
      post.position.set(p.x, 4.5, p.z);
      post.castShadow = true;
      this.belltowerGroup.add(post);
    });

    // Crossbeams + central bronze yoke supporting the animated pixel-art Bronze Bell (`prop_bronze_bell.png` at y=6.4)
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.4, 0.4), woodBeamMat);
    beam1.position.set(0, 8.8, -3.5);
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.4, 0.4), woodBeamMat);
    beam2.position.set(0, 8.8, 3.5);
    const beam3 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 7.5), woodBeamMat);
    beam3.position.set(-3.5, 8.8, 0);
    const beam4 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 7.5), woodBeamMat);
    beam4.position.set(3.5, 8.8, 0);
    const bellYokeBeam = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 0.36), bronzeMat);
    bellYokeBeam.position.set(0, 8.2, 0);
    this.belltowerGroup.add(beam1, beam2, beam3, beam4, bellYokeBeam);

    // 4. Sub-sector 2A: Ruinas del Granero del Sur Quemado (world z: -187..-194, x: 2.2..5.4 -> local z: +15..+8)
    const charredBeamMat = new THREE.MeshStandardMaterial({ color: 0x1c1310, roughness: 0.96 });
    const runeSlabMat = new THREE.MeshStandardMaterial({
      color: 0x352c44,
      emissive: 0x552288,
      emissiveIntensity: 0.55,
      roughness: 0.75
    });
    const barnGroup = new THREE.Group();
    barnGroup.position.set(3.8, 0, 10.5); // World: (3.8, 0, -191.5)
    const barnBeams = [
      { x: -1.1, y: 1.1, z: -0.9, rx: 0.25, rz: 0.42 },
      { x: 1.0, y: 1.25, z: -0.6, rx: -0.2, rz: -0.38 },
      { x: -0.7, y: 0.9, z: 1.1, rx: -0.3, rz: 0.28 },
      { x: 0.9, y: 0.85, z: 1.0, rx: 0.22, rz: -0.35 }
    ];
    barnBeams.forEach(b => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.8, 0.26), charredBeamMat);
      beam.position.set(b.x, b.y, b.z);
      beam.rotation.set(b.rx, 0, b.rz);
      beam.castShadow = true;
      barnGroup.add(beam);
    });
    const barnSlab = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 1.15), runeSlabMat);
    barnSlab.position.set(0, 0.08, 0);
    barnSlab.receiveShadow = true;
    const barnRuneLight = new THREE.PointLight(0xaa44ff, 1.8, 4.5);
    barnRuneLight.position.set(0, 0.75, 0);
    barnGroup.add(barnSlab, barnRuneLight);
    this.belltowerGroup.add(barnGroup);

    // 4b. Sub-sector 2B: Escalera Helicoidal Occidental (+2.8m) y Celda de Sal Elevada de Elowen (world -5.0, 2.8, -202)
    for (let i = 0; i < 7; i++) {
      const worldZ = -193.0 - i * 1.15;
      const stepX = -4.2 - (i / 6) * 0.6;
      const stepY = computeWorldTerrainHeight('belltower_summit', stepX, worldZ);
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(2.3, Math.max(0.35, stepY), 1.3), stoneFloorMat);
      stepMesh.position.set(stepX, Math.max(0.35, stepY) * 0.5, worldZ + 202);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      this.belltowerGroup.add(stepMesh);
    }

    // Elevated Stone Terrace & Support Pillars under Elowen's Salt Cell
    const cellTerrace = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.55, 0.35, 10), stoneFloorMat);
    cellTerrace.position.set(-5.0, 2.65, 0);
    cellTerrace.receiveShadow = true;
    this.belltowerGroup.add(cellTerrace);

    [
      { x: -6.4, z: -1.4 },
      { x: -3.6, z: -1.4 },
      { x: -6.4, z: 1.4 },
      { x: -3.6, z: 1.4 }
    ].forEach(p => {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.65, 8), stoneFloorMat);
      pillar.position.set(p.x, 1.32, p.z);
      pillar.castShadow = true;
      this.belltowerGroup.add(pillar);
    });

    // Diegetic Trail Markers (Hilos de Lino y Carbón hacia la Celda de Sal)
    const trailMat = new THREE.MeshBasicMaterial({ color: 0xffdd99 });
    const trailPoints = [
      { x: 0.5, y: 0.05, z: -189.0 },
      { x: -1.5, y: 0.05, z: -191.5 },
      { x: -3.8, y: 0.42, z: -194.0 },
      { x: -4.5, y: 1.55, z: -197.5 },
      { x: -4.8, y: 2.84, z: -200.5 }
    ];
    trailPoints.forEach(tp => {
      const ribbon = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), trailMat);
      ribbon.position.set(tp.x, tp.y + 0.08, tp.z + 202);
      this.belltowerGroup.add(ribbon);
    });

    // Celda de Sal de Elowen Dais (supports unobstructed `landmark_salt_cage` prop_salt_cage_elowen.png at (-5.0, 4.2, -202))
    const cellGroup = new THREE.Group();
    cellGroup.position.set(-5.0, 2.8, 0);

    const cellBase = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.95, 0.22, 8), stoneFloorMat);
    cellBase.position.y = 0.11;
    cellGroup.add(cellBase);

    const saltBed = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.08, 8), saltMat);
    saltBed.position.y = 0.24;
    cellGroup.add(saltBed);

    // Carved Willow Bird (Pájaro de Madera de Sauce) glowing aura
    this.willowBirdMesh = new THREE.Group();
    this.willowBirdMesh.position.set(0, 0.65, 0);
    const birdLight = new THREE.PointLight(0xffd700, 1.8, 4.5);
    birdLight.position.y = 0.3;
    this.willowBirdMesh.add(birdLight);
    cellGroup.add(this.willowBirdMesh);

    this.belltowerGroup.add(cellGroup);

    // 5. The Great Bronze Crucible Furnace Hearth (supports unobstructed `landmark_crucible_furnace` prop_crucible_furnace.png at z = -214!)
    const crucibleFurnaceGroup = new THREE.Group();
    crucibleFurnaceGroup.position.set(0, 0, -12);

    const cruciblePlinth = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.55, 0.44, 12), stoneFloorMat);
    cruciblePlinth.position.y = 0.22;
    cruciblePlinth.castShadow = true;
    crucibleFurnaceGroup.add(cruciblePlinth);

    const slagMat = new THREE.MeshStandardMaterial({
      color: 0x3b1005,
      emissive: 0xff4400,
      emissiveIntensity: 1.1,
      roughness: 0.85
    });
    const slagPool = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.9, 0.08, 12), slagMat);
    slagPool.position.y = 0.45;
    crucibleFurnaceGroup.add(slagPool);

    this.crucibleSlagLight = new THREE.PointLight(0xff5511, 4.2, 18);
    this.crucibleSlagLight.position.set(0, 2.8, 0.6);
    crucibleFurnaceGroup.add(this.crucibleSlagLight);

    this.belltowerGroup.add(crucibleFurnaceGroup);

    // Ambient Warm Light for Belltower
    const belltowerLight = new THREE.PointLight(0xff7722, 2.2, 25);
    belltowerLight.position.set(0, 5.0, 0);
    this.belltowerGroup.add(belltowerLight);

    this.gothicArch.enhanceBelltowerAct2(this.belltowerGroup);
    this.scene.add(this.belltowerGroup);
  }

  // =========================================================================
  // ACT II BOSS: EL GUARDIÁN DEL CRISOL (ARTICULATED 3D BOSS RIG)
  // =========================================================================
  private createCrucibleGuardianBoss(): void {
    this.crucibleGuardianGroup = new THREE.Group();
    this.crucibleGuardianGroup.position.set(0, 0, -204);

    const ironArmorMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, metalness: 0.82, roughness: 0.38 });
    const slagCoreMat = new THREE.MeshBasicMaterial({ color: 0xff4400 });

    const rig = new GothicArticulatedRig3D('crucible_guardian');
    rig.nodes.root.rotation.y = Math.PI; // Align +Z boss facing with rig forward (-Z)
    this.bossRigs.crucible = rig;

    // Mount Massive Foundry Sledgehammer in right articulated weapon socket
    const hammerGroup = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8), ironArmorMat);
    handle.position.y = 0.55;
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.42, 0.44), ironArmorMat);
    hammerHead.position.set(0, 1.4, 0);
    const slagCore = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.46), slagCoreMat);
    slagCore.position.set(0, 1.4, 0);
    hammerGroup.add(handle, hammerHead, slagCore);
    hammerGroup.rotation.x = Math.PI / 5;
    rig.nodes.weaponSocketR.add(hammerGroup);
    this.crucibleGuardianGroup.add(rig.nodes.root);

    // Glowing Red Slag Core Light
    const coreLight = new THREE.PointLight(0xff4400, 2.5, 8);
    coreLight.position.set(0, 1.6, 0.4);
    this.crucibleGuardianGroup.add(coreLight);

    // Warning Telegraph Ring
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff3300, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    this.crucibleWarningMesh = new THREE.Mesh(new THREE.RingGeometry(1.0, 2.8, 24), warnMat);
    this.crucibleWarningMesh.rotation.x = -Math.PI / 2;
    this.crucibleWarningMesh.position.set(0, 0.04, 0);
    this.crucibleWarningMesh.visible = false;
    this.crucibleGuardianGroup.add(this.crucibleWarningMesh);

    this.scene.add(this.crucibleGuardianGroup);
  }

  // =========================================================================
  // ACT III: EL GRAN PUENTE DE PIEDRA — EL CAMINO DE LOS HEREJES (CAPS X - XIII)
  // =========================================================================
  private createGreatStoneBridgeAct3(): void {
    this.greatStoneBridgeGroup = new THREE.Group();
    this.greatStoneBridgeGroup.position.set(0, 0, -255);

    const bridgeWetTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_bridge_ashlar_wet', 4, 16);
    const bridgeWoodTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_wood_planks', 1, 2);
    const bridgeStoneBump = GothicMaterialLibrary3D.getSurfaceTexture('gothic_stone', 3, 12);
    const bridgeWoodBump = GothicMaterialLibrary3D.getSurfaceTexture('charred_wood', 2, 2);
    const graniteMat = new THREE.MeshStandardMaterial({
      color: 0xc8d0de,
      ...(bridgeWetTex ? { map: bridgeWetTex } : { color: 0x38353d }),
      roughness: 0.84,
      metalness: 0.14,
      ...(bridgeStoneBump ? { bumpMap: bridgeStoneBump, bumpScale: 0.065 } : {})
    });
    const woodCrossMat = new THREE.MeshStandardMaterial({
      color: 0xb89c82,
      ...(bridgeWoodTex ? { map: bridgeWoodTex } : { color: 0x2b1c11 }),
      roughness: 0.9,
      ...(bridgeWoodBump ? { bumpMap: bridgeWoodBump, bumpScale: 0.05 } : {})
    });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1f1f24, metalness: 0.8, roughness: 0.35 });

    // 1. Massive Stone Bridge Roadway (48m long, 10.6m wide to match DungeonAreaManager bounds)
    const roadway = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.2, 48), graniteMat);
    roadway.position.y = -0.6;
    roadway.receiveShadow = true;
    this.greatStoneBridgeGroup.add(roadway);

    // 2. Segmented Heavy Stone Balustrades leaving 2 Broken Gaps on Both Sides:
    // World z ∈ [-248, -242] (local +7..+13) and World z ∈ [-264, -256] (local -9..-1)
    const intactSegments = [
      { zCenter: 18.5, length: 11.0 },
      { zCenter: 3.0, length: 8.0 },
      { zCenter: -16.5, length: 15.0 }
    ];
    [-5.05, 5.05].forEach(xPos => {
      intactSegments.forEach(seg => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, seg.length), graniteMat);
        wall.position.set(xPos, 0.55, seg.zCenter);
        wall.castShadow = true;
        this.greatStoneBridgeGroup.add(wall);
      });

      // Jagged broken stone posts & blue warning flame torches framing each broken precipice gap
      const gapEdges = [13.0, 7.0, -1.0, -9.0];
      const blueFlameMat = new THREE.MeshBasicMaterial({ color: 0x44bbff });
      gapEdges.forEach(gz => {
        const brokenPost = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.68, 0.58), graniteMat);
        brokenPost.position.set(xPos, 0.34, gz);
        brokenPost.rotation.set(0.12, 0.25, xPos < 0 ? 0.14 : -0.14);
        this.greatStoneBridgeGroup.add(brokenPost);

        const blueFlame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 6), blueFlameMat);
        blueFlame.position.set(xPos, 0.92, gz);
        this.greatStoneBridgeGroup.add(blueFlame);

        const gapLight = new THREE.PointLight(0x44aaff, 1.3, 5.5);
        gapLight.position.set(xPos, 1.1, gz);
        this.greatStoneBridgeGroup.add(gapLight);
      });
    });

    // Lateral River Wind / Mist Streaks sweeping across the Great Stone Bridge
    const windCount = 120;
    const windGeo = new THREE.BufferGeometry();
    const windPos = new Float32Array(windCount * 3);
    for (let i = 0; i < windCount; i++) {
      windPos[i * 3] = (Math.random() - 0.5) * 14;
      windPos[i * 3 + 1] = 0.4 + Math.random() * 4.5;
      windPos[i * 3 + 2] = -278 + Math.random() * 44;
    }
    windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
    const windMat = new THREE.PointsMaterial({ color: 0x99ccff, size: 0.09, transparent: true, opacity: 0.6 });
    this.bridgeWindParticles = new THREE.Points(windGeo, windMat);
    this.scene.add(this.bridgeWindParticles);

    // 2b. Two Vanguard Golden Bridge Guards (positioned beside the broken balustrade gaps for knock-off combat!)
    const guardSpawns = [
      { id: 'bridge_guard_1', x: -2.2, z: -245.0 },
      { id: 'bridge_guard_2', x: 2.4, z: -259.0 }
    ];
    const spearMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.25 });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.85 });

    guardSpawns.forEach(gs => {
      const gGroup = new THREE.Group();
      gGroup.position.set(gs.x, 0, gs.z);
      const rig = new GothicArticulatedRig3D('bridge_guard');
      rig.nodes.root.rotation.y = Math.PI;
      const halberd = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.75, 6), shaftMat);
      shaft.position.y = 0.6;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.35, 5), spearMat);
      blade.position.y = 1.55;
      halberd.add(shaft, blade);
      halberd.rotation.x = Math.PI / 6;
      rig.nodes.weaponSocketR.add(halberd);
      gGroup.add(rig.nodes.root);
      this.scene.add(gGroup);

      this.bridgeGuards.push({
        id: gs.id,
        group: gGroup,
        rig,
        hp: 90,
        maxHp: 90,
        isDead: false,
        fallingToAbyss: false,
        fallVelocity: 0,
        attackTimer: 1.4
      });
    });

    // 2c. Active Combat Allies Martín el Armero & Tobías el Leñador (start inside cart, charge Vane once freed)
    const createAllyWithSpear = (archetype: 'martin_ally' | 'tobias_ally', worldX: number, worldZ: number) => {
      const group = new THREE.Group();
      group.position.set(worldX, 0.55, worldZ);
      const rig = new GothicArticulatedRig3D(archetype);
      rig.nodes.root.rotation.y = Math.PI;
      const spear = new THREE.Group();
      const sShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.7, 6), shaftMat);
      sShaft.position.y = 0.55;
      const sTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.3, 5),
        new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.9, roughness: 0.2 })
      );
      sTip.position.y = 1.45;
      spear.add(sShaft, sTip);
      spear.rotation.x = Math.PI / 5;
      rig.nodes.weaponSocketR.add(spear);
      group.add(rig.nodes.root);
      this.scene.add(group);
      return { group, rig };
    };
    const martin = createAllyWithSpear('martin_ally', -2.9, -248.6);
    this.martinAllyGroup = martin.group;
    this.martinAllyRig = martin.rig;
    const tobias = createAllyWithSpear('tobias_ally', -2.3, -249.4);
    this.tobiasAllyGroup = tobias.group;
    this.tobiasAllyRig = tobias.rig;

    // 3. Heretic Crosses along the balustrades (6 crosses with braziers)
    [-15, 0, 15].forEach(zPos => {
      [-5.0, 5.0].forEach(xPos => {
        const crossVert = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 0.18), woodCrossMat);
        crossVert.position.set(xPos, 1.8, zPos);
        crossVert.castShadow = true;
        const crossHoriz = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.18), woodCrossMat);
        crossHoriz.position.set(xPos, 2.4, zPos);
        this.greatStoneBridgeGroup.add(crossVert, crossHoriz);

        // Small iron brazier with flame
        const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.25, 6), ironMat);
        brazier.position.set(xPos, 1.1, zPos);
        const bLight = new THREE.PointLight(0xff6622, 1.2, 5);
        bLight.position.set(xPos, 1.3, zPos);
        this.greatStoneBridgeGroup.add(brazier, bLight);
      });
    });

    // 4. Prisoner Transport Wagon of Martín and Tobías (at x: -2.6, z: 6)
    const cartGroup = new THREE.Group();
    cartGroup.position.set(-2.6, 0, 6);

    const wagonWood = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 3.4), woodCrossMat);
    wagonWood.position.y = 0.5;
    wagonWood.castShadow = true;
    cartGroup.add(wagonWood);

    // Iron Barred Cage on Wagon
    for (let i = 0; i < 6; i++) {
      const zb = -1.4 + i * 0.55;
      const bL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 4), ironMat);
      bL.position.set(-0.95, 1.4, zb);
      const bR = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 4), ironMat);
      bR.position.set(0.95, 1.4, zb);
      cartGroup.add(bL, bR);
    }
    const cageRoof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 3.5), woodCrossMat);
    cageRoof.position.y = 2.2;
    cartGroup.add(cageRoof);

    // Wagon Lantern
    const cartLantern = new THREE.PointLight(0xffaa44, 1.8, 6);
    cartLantern.position.set(0, 1.8, 1.6);
    cartGroup.add(cartLantern);

    this.greatStoneBridgeGroup.add(cartGroup);

    // River Mist Ambient Light beneath the bridge
    const riverLight = new THREE.PointLight(0x446688, 2.5, 30);
    riverLight.position.set(0, -3.0, 0);
    this.greatStoneBridgeGroup.add(riverLight);

    this.gothicArch.enhanceGreatStoneBridgeAct3(this.greatStoneBridgeGroup);
    this.scene.add(this.greatStoneBridgeGroup);
  }

  // =========================================================================
  // ACT III BOSS: CAPITÁN ÁUREO VANE — ARTICULATED 3D TOWER-SHIELD BOSS RIG
  // =========================================================================
  private createCaptainVaneBoss(): void {
    this.captainVaneGroup = new THREE.Group();
    this.captainVaneGroup.position.set(0, 0, -260);

    const goldPlateMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.95, roughness: 0.2 });
    const steelBladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.15, emissive: 0xffaa00, emissiveIntensity: 0.3 });

    const rig = new GothicArticulatedRig3D('captain_vane');
    rig.nodes.root.rotation.y = Math.PI;
    this.bossRigs.vane = rig;

    // Massive Articulated Tower Shield in left weapon socket
    this.vaneShieldMesh = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.7, 0.14), goldPlateMat);
    this.vaneShieldMesh.castShadow = true;
    this.vaneShieldMesh.position.set(-0.15, 0.15, -0.25);
    const sunMedallion = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), new THREE.MeshBasicMaterial({ color: 0xffea77 }));
    sunMedallion.rotation.x = Math.PI / 2;
    sunMedallion.position.z = -0.08;
    this.vaneShieldMesh.add(sunMedallion);
    rig.nodes.weaponSocketL.add(this.vaneShieldMesh);

    // Solar Greatsword in right weapon socket
    const swordGroup = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.45, 0.04), steelBladeMat);
    blade.position.y = 0.65;
    blade.castShadow = true;
    const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.07), goldPlateMat);
    crossguard.position.y = -0.05;
    swordGroup.add(blade, crossguard);
    swordGroup.rotation.x = Math.PI / 6;
    rig.nodes.weaponSocketR.add(swordGroup);

    this.captainVaneGroup.add(rig.nodes.root);

    // Radiant Solar Aura Light
    const solarLight = new THREE.PointLight(0xffdd55, 2.4, 8);
    solarLight.position.set(0, 1.8, 0.3);
    this.captainVaneGroup.add(solarLight);

    // Warning Ring
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    this.vaneWarningMesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 2.6, 24), warnMat);
    this.vaneWarningMesh.rotation.x = -Math.PI / 2;
    this.vaneWarningMesh.position.set(0, 0.04, 0);
    this.vaneWarningMesh.visible = false;
    this.captainVaneGroup.add(this.vaneWarningMesh);

    this.scene.add(this.captainVaneGroup);
  }

  // =========================================================================
  // ACT IV: LONDINIUM — LA CIUDADELA DORADA (CAPS XIV - XVII)
  // =========================================================================
  private createLondiniumCitadelAct4(): void {
    this.londiniumCitadelGroup = new THREE.Group();
    this.londiniumCitadelGroup.position.set(0, 0, -320);

    const gildedMarbleTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_londinium_gilded_marble', 4, 12);
    const colMarbleTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_londinium_gilded_marble', 1, 3);
    const marbleBump = GothicMaterialLibrary3D.getSurfaceTexture('veined_marble', 4, 10);
    const goldBump = GothicMaterialLibrary3D.getSurfaceTexture('forged_metal', 2, 2);
    const velvetBump = GothicMaterialLibrary3D.getSurfaceTexture('woven_cloth', 3, 3);

    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xf6f2ff,
      ...(gildedMarbleTex ? { map: gildedMarbleTex } : {}),
      roughness: 0.22,
      metalness: 0.14,
      ...(marbleBump ? { bumpMap: marbleBump, bumpScale: 0.035 } : {})
    });
    const colMarbleMat = new THREE.MeshStandardMaterial({
      color: 0xf6f2ff,
      ...(colMarbleTex ? { map: colMarbleTex } : {}),
      roughness: 0.24,
      metalness: 0.14
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.95,
      roughness: 0.22,
      ...(goldBump ? { bumpMap: goldBump, bumpScale: 0.04 } : {})
    });
    const velvetMat = new THREE.MeshStandardMaterial({
      color: 0x6b091e,
      roughness: 0.7,
      ...(velvetBump ? { bumpMap: velvetBump, bumpScale: 0.035 } : {})
    });
    void velvetMat;
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xd8e8f8, metalness: 0.95, roughness: 0.05 });

    // 1. Polished HD-2D Gilded Palace Marble Floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 48), marbleMat);
    floor.position.y = -0.4;
    floor.receiveShadow = true;
    this.londiniumCitadelGroup.add(floor);

    // 2. Colonnade of 10 Classical Gilded-Marble Columns
    [-6.8, 6.8].forEach(xPos => {
      [-18, -9, 0, 9, 18].forEach(zPos => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 6.5, 16), colMarbleMat);
        col.position.set(xPos, 2.85, zPos);
        col.castShadow = true;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.45, 0.4, 16), goldMat);
        cap.position.set(xPos, 6.2, zPos);
        this.londiniumCitadelGroup.add(col, cap);
      });
    });

    // 3. Hall of Mirrors (Salón de los Espejos on left wall)
    [-10, 0, 10].forEach(zPos => {
      const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.8, 2.2), goldMat);
      mirrorFrame.position.set(-7.5, 2.4, zPos);
      const mirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 3.4, 1.8), mirrorMat);
      mirrorGlass.position.set(-7.45, 2.4, zPos);
      this.londiniumCitadelGroup.add(mirrorFrame, mirrorGlass);
    });

    // 4. Three-Tiered Gilded Marble Dais supporting `landmark_astral_throne` (`prop_astral_throne.png` at z = -336!)
    const throneGroup = new THREE.Group();
    throneGroup.position.set(0, 0, -16);

    [
      { r: 3.2, h: 0.3, y: 0.15 },
      { r: 2.4, h: 0.3, y: 0.45 },
      { r: 1.6, h: 0.3, y: 0.75 }
    ].forEach(t => {
      const step = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r + 0.2, t.h, 16), colMarbleMat);
      step.position.y = t.y;
      const goldRim = new THREE.Mesh(new THREE.TorusGeometry(t.r + 0.08, 0.035, 6, 24), goldMat);
      goldRim.rotation.x = Math.PI / 2;
      goldRim.position.y = t.y + t.h * 0.5;
      throneGroup.add(step, goldRim);
    });

    this.londiniumCitadelGroup.add(throneGroup);

    // 5. 3 Destructible Royal Narcotic Incense Braziers + Kneeling Hypnotized Noble Citizens (Cap. XIV)
    const brazierConfigs = [
      { id: 'narcotic_brazier_1', x: -4.2, z: -304.0, citizenOffsetX: 1.05 },
      { id: 'narcotic_brazier_2', x: 4.2, z: -311.0, citizenOffsetX: -1.05 },
      { id: 'narcotic_brazier_3', x: 0.0, z: -317.0, citizenOffsetX: 1.1 }
    ];
    const hazeEmissiveMat = new THREE.MeshBasicMaterial({ color: 0xffdd55, transparent: true, opacity: 0.72 });
    const nobleRobeMat = new THREE.MeshStandardMaterial({ color: 0x4b245c, roughness: 0.75 });
    const nobleSkinMat = new THREE.MeshStandardMaterial({ color: 0xe2c4a8, roughness: 0.55 });

    brazierConfigs.forEach(cfg => {
      // Destructible golden narcotic brazier added directly to scene at world coords for destroyProp
      const brazierMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.32, 1.1, 10), goldMat);
      brazierMesh.position.set(cfg.x, 0.55, cfg.z);
      brazierMesh.castShadow = true;

      const incenseDome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), hazeEmissiveMat);
      incenseDome.position.y = 0.65;
      brazierMesh.add(incenseDome);

      const smokeHalo = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.06, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0xffee88, transparent: true, opacity: 0.55 })
      );
      smokeHalo.rotation.x = Math.PI / 2;
      smokeHalo.position.y = 1.05;
      brazierMesh.add(smokeHalo);

      this.scene.add(brazierMesh);
      this.destructibles.push({
        id: cfg.id,
        mesh: brazierMesh,
        position: new THREE.Vector3(cfg.x, 0.55, cfg.z),
        radius: 0.95,
        isDestroyed: false,
        name: 'Brasero de Incienso Narcótico'
      });

      // Kneeling Hypnotized Noble Citizen beside the brazier
      const citizenGroup = new THREE.Group();
      citizenGroup.position.set(cfg.x + cfg.citizenOffsetX, 0, cfg.z);
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 8), nobleRobeMat);
      body.position.y = 0.48;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), nobleSkinMat);
      head.position.set(0, 1.05, 0.08);
      const hazeLight = new THREE.PointLight(0xffcc44, 1.9, 5.5);
      hazeLight.position.set(0, 1.35, 0);
      citizenGroup.add(body, head, hazeLight);
      this.scene.add(citizenGroup);

      this.hypnotizedCitizens.push({
        id: cfg.id,
        group: citizenGroup,
        hazeLight,
        awakened: false
      });
    });

    // Cosmic Astral Nebula Illumination
    const astralLight = new THREE.PointLight(0x9944ff, 3.5, 30);
    astralLight.position.set(0, 5.5, -6);
    this.londiniumCitadelGroup.add(astralLight);

    this.gothicArch.enhanceLondiniumCitadelAct4(this.londiniumCitadelGroup);
    this.scene.add(this.londiniumCitadelGroup);
  }

  // =========================================================================
  // ACT IV BOSS: REX MALPHAS / ALARIC — ARTICULATED 3D ASTRAL DESPOT RIG
  // =========================================================================
  private createRexMalphasBoss(): void {
    this.rexMalphasGroup = new THREE.Group();
    this.rexMalphasGroup.position.set(0, 0, -325);

    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.95, roughness: 0.2 });
    const swordBladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.1, emissive: 0xcc66ff, emissiveIntensity: 0.45 });

    const rig = new GothicArticulatedRig3D('rex_malphas');
    rig.nodes.root.rotation.y = Math.PI;
    this.bossRigs.malphas = rig;

    // Twin Solar Greatswords mounted in right & left weapon sockets
    const buildSolarBlade = (length: number) => {
      const swordGroup = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, length, 0.045), swordBladeMat);
      blade.position.y = length * 0.45;
      blade.castShadow = true;
      const crossguard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.07), goldMat);
      crossguard.position.y = -0.05;
      swordGroup.add(blade, crossguard);
      swordGroup.rotation.x = Math.PI / 6;
      return swordGroup;
    };
    rig.nodes.weaponSocketR.add(buildSolarBlade(1.6));
    rig.nodes.weaponSocketL.add(buildSolarBlade(1.35));
    this.rexMalphasGroup.add(rig.nodes.root);

    // Phase 2 Astral Warp Ring (Ley del Deseo halo)
    const warpRingMat = new THREE.MeshBasicMaterial({ color: 0xaa22ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
    this.malphasWarpRingMesh = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 12, 32), warpRingMat);
    this.malphasWarpRingMesh.position.set(0, 1.6, -0.4);
    this.malphasWarpRingMesh.visible = false;
    this.rexMalphasGroup.add(this.malphasWarpRingMesh);

    // Astral Light
    const astralLight = new THREE.PointLight(0xaa22ff, 2.5, 9);
    astralLight.position.set(0, 1.8, 0.2);
    this.rexMalphasGroup.add(astralLight);

    // Warning Ring
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xcc44ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    this.malphasWarningMesh = new THREE.Mesh(new THREE.RingGeometry(1.1, 3.0, 24), warnMat);
    this.malphasWarningMesh.rotation.x = -Math.PI / 2;
    this.malphasWarningMesh.position.set(0, 0.04, 0);
    this.malphasWarningMesh.visible = false;
    this.rexMalphasGroup.add(this.malphasWarningMesh);

    this.scene.add(this.rexMalphasGroup);
  }

  // =========================================================================
  // ACT V: LA CATEDRAL INVERTIDA — EL SOL DEL ABISMO (CAPS XVIII - XX)
  // =========================================================================
  private createInvertedCathedralAct5(): void {
    this.invertedCathedralGroup = new THREE.Group();
    this.invertedCathedralGroup.position.set(0, 0, -385);

    const abyssObsidianTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_abyssal_cathedral_obsidian', 5, 14);
    const astralMarbleTex = GothicMaterialLibrary3D.getHD2DTexture('hd2d_londinium_gilded_marble', 2, 1);
    const stainedGlassTex = GothicMaterialLibrary3D.getHD2DTexture('stained_glass', 1, 1);
    const obsidianBump = GothicMaterialLibrary3D.getSurfaceTexture('carved_obsidian', 4, 10);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0xd0c4e8,
      ...(abyssObsidianTex ? { map: abyssObsidianTex } : { color: 0x120c18 }),
      ...(obsidianBump ? { bumpMap: obsidianBump, bumpScale: 0.06 } : {}),
      roughness: 0.78,
      metalness: 0.28
    });
    const whiteAlabasterMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      ...(astralMarbleTex ? { map: astralMarbleTex } : {}),
      roughness: 0.22,
      emissive: 0x334455,
      emissiveIntensity: 0.3
    });

    // 1. Floating Runic Obsidian Platform
    const platform = new THREE.Mesh(new THREE.BoxGeometry(18, 1.0, 50), obsidianMat);
    platform.position.y = -0.5;
    platform.receiveShadow = true;
    this.invertedCathedralGroup.add(platform);

    // 2. Inverted Ribbed Gothic Arches pointing into the abyss
    [-8.0, 8.0].forEach(xPos => {
      [-16, -8, 0, 8, 16].forEach(zPos => {
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 7.0, 8), obsidianMat);
        rib.position.set(xPos, -3.5, zPos);
        rib.rotation.z = xPos < 0 ? 0.2 : -0.2;
        this.invertedCathedralGroup.add(rib);
      });
    });

    // 3. Stained Glass Rose Windows of the Nine Witches (Hovering around perimeter)
    const glassColors = [0x66f0ff, 0xff55aa, 0xffcc55, 0x66ffaa, 0xbb66ff, 0xff6677, 0x77ddff, 0xffe477, 0xe888ff];
    glassColors.forEach((colorHex, idx) => {
      const angle = (idx / 9) * Math.PI * 2;
      const glassMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        ...(stainedGlassTex ? { map: stainedGlassTex } : {}),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      });
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 0.08), glassMat);
      glass.position.set(Math.cos(angle) * 8.5, 2.5, Math.sin(angle) * 16.0);
      glass.rotation.y = angle;
      this.invertedCathedralGroup.add(glass);
    });

    // 3b. Floating Astral Marble Slabs ascending progressively toward the Communion Altar & Black Sun (+2.4m)
    const floatingMarbleMat = new THREE.MeshStandardMaterial({
      color: 0xe6ecff,
      ...(astralMarbleTex ? { map: astralMarbleTex } : {}),
      emissive: 0x3b2266,
      emissiveIntensity: 0.32,
      roughness: 0.28
    });
    const slabEdgeMat = new THREE.MeshBasicMaterial({ color: 0x88eeff, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 8; i++) {
      const worldZ = -369.5 - i * 3.8;
      const slabY = computeWorldTerrainHeight('inverted_cathedral', 0, worldZ);
      const slabW = i >= 6 ? 14.0 : 8.5 + (i % 2) * 1.4;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(slabW, 0.34, 3.3), floatingMarbleMat);
      slab.position.set(0, slabY - 0.17, worldZ + 385);
      slab.receiveShadow = true;
      const glowTrim = new THREE.Mesh(new THREE.BoxGeometry(slabW + 0.12, 0.06, 0.14), slabEdgeMat);
      glowTrim.position.set(0, slabY - 0.02, worldZ + 385 + 1.65);
      this.invertedCathedralGroup.add(slab, glowTrim);
    }

    // 4. White Communion Altar (Altar de la Comunión Inmaculada at world z: -378 -> elevated on floating marble)
    const altarGroup = new THREE.Group();
    altarGroup.position.set(0, computeWorldTerrainHeight('inverted_cathedral', 0, -378), 7.0);

    const altarDais = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 0.5, 16), whiteAlabasterMat);
    altarDais.position.y = 0.25;
    altarGroup.add(altarDais);

    // Floating Tear of Divine Light (Gota de Luz Divina)
    this.dawnGreyTearMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    this.dawnGreyTearMesh.position.set(0, 1.4, 0);
    altarGroup.add(this.dawnGreyTearMesh);

    const tearLight = new THREE.PointLight(0x88eeff, 3.5, 10);
    tearLight.position.set(0, 1.4, 0);
    altarGroup.add(tearLight);

    this.invertedCathedralGroup.add(altarGroup);

    // Ambient Cosmic Abyss Illumination
    const abyssLight = new THREE.PointLight(0x7700cc, 4.0, 35);
    abyssLight.position.set(0, 6.0, 0);
    this.invertedCathedralGroup.add(abyssLight);

    this.gothicArch.enhanceInvertedCathedralAct5(this.invertedCathedralGroup);
    this.scene.add(this.invertedCathedralGroup);
  }

  // =========================================================================
  // ACT V FINAL TITAN: ASTAROTH — EL SOL DEL ABISMO (SOLAR TITAN)
  // =========================================================================
  private createAstarothBoss(): void {
    this.astarothGroup = new THREE.Group();
    this.astarothGroup.position.set(0, 0, -395);

    // 1. Black Sun Primordial Core
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x080210,
      roughness: 0.9,
      emissive: 0x330055,
      emissiveIntensity: 1.8
    });
    const sunCore = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 24), coreMat);
    sunCore.position.y = 3.5;
    this.astarothGroup.add(sunCore);

    // 2. Coronal Flare Ring
    const coronaMat = new THREE.MeshBasicMaterial({
      color: 0x8811cc,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide
    });
    this.astarothCoronaMesh = new THREE.Mesh(new THREE.RingGeometry(2.6, 4.2, 36), coronaMat);
    this.astarothCoronaMesh.position.y = 3.5;
    this.astarothGroup.add(this.astarothCoronaMesh);

    // 3. Primordial Titan Horns
    const hornMat = new THREE.MeshStandardMaterial({ color: 0x331144, roughness: 0.8 });
    const hornL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 2.4, 8), hornMat);
    hornL.position.set(-1.8, 5.2, 0);
    hornL.rotation.z = -0.55;
    const hornR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 2.4, 8), hornMat);
    hornR.position.set(1.8, 5.2, 0);
    hornR.rotation.z = 0.55;
    this.astarothGroup.add(hornL, hornR);

    // 4. Central Eye of the Void
    const eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 12), new THREE.MeshBasicMaterial({ color: 0xff33bb }));
    eyeMesh.position.set(0, 3.5, 2.3);
    this.astarothGroup.add(eyeMesh);

    // 5. Abyssal Radiant Light
    this.astarothCoreLight = new THREE.PointLight(0x8800cc, 4.5, 22);
    this.astarothCoreLight.position.set(0, 3.5, 0);
    this.astarothGroup.add(this.astarothCoreLight);

    // 6. Warning Ring
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff2288, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    this.astarothWarningMesh = new THREE.Mesh(new THREE.RingGeometry(1.6, 4.6, 32), warnMat);
    this.astarothWarningMesh.rotation.x = -Math.PI / 2;
    this.astarothWarningMesh.position.set(0, 0.04, 0);
    this.astarothWarningMesh.visible = false;
    this.astarothGroup.add(this.astarothWarningMesh);

    this.scene.add(this.astarothGroup);
  }

  // =========================================================================
  // CANONICAL FORGE: ALBA GRIS (ESPADA DE LA ELECCIÓN DEFINITIVA)
  // =========================================================================
  private applyAlbaGrisSwordVisual(): void {
    // Visually transform player sword into Alba Gris (dual-tone bisection blade)
    if (this.playerSwordMesh && !this.albaGrisBladeMesh) {
      while (this.playerSwordMesh.children.length > 0) {
        this.playerSwordMesh.remove(this.playerSwordMesh.children[0]);
      }

      this.albaGrisBladeMesh = new THREE.Group();

      const celestialWhiteMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.9,
        roughness: 0.1,
        emissive: 0x88eeff,
        emissiveIntensity: 1.4
      });
      const abyssalBlackMat = new THREE.MeshStandardMaterial({
        color: 0x110022,
        metalness: 0.9,
        roughness: 0.1,
        emissive: 0x550077,
        emissiveIntensity: 1.4
      });
      const hiltGoldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.95, roughness: 0.2 });

      // Left half: Celestial Light
      const whiteHalf = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.25, 0.025), celestialWhiteMat);
      whiteHalf.position.set(-0.02, 0.65, 0);
      whiteHalf.castShadow = true;

      // Right half: Abyssal Fire
      const blackHalf = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.25, 0.025), abyssalBlackMat);
      blackHalf.position.set(0.02, 0.65, 0);
      blackHalf.castShadow = true;

      // Golden Crossguard & Star Gem
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 0.07), hiltGoldMat);
      guard.position.y = 0.05;

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6), hiltGoldMat);
      grip.position.y = -0.08;

      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), new THREE.MeshBasicMaterial({ color: 0x88ffff }));
      gem.position.set(0, 0.05, 0.04);

      const auraLight = new THREE.PointLight(0x88ffff, 2.2, 5);
      auraLight.position.set(0, 0.7, 0);

      this.albaGrisBladeMesh.add(whiteHalf, blackHalf, guard, grip, gem, auraLight);
      this.playerSwordMesh.add(this.albaGrisBladeMesh);
    }

    if (this.dawnGreyTearMesh) {
      this.dawnGreyTearMesh.visible = false;
    }
  }

  public forgeAlbaGrisSword(): void {
    if (this.hasForgedAlbaGris) return;

    this.hasForgedAlbaGris = true;
    this.chronicle.unlock('alba_gris_forged');
    this.audio.playCosmicChime?.();
    this.triggerHolyFlash(1.2);
    this.applyAlbaGrisSwordVisual();

    // Award Relic in Inventory & Unlock Canon Chapter 19
    this.inventory.addItem({
      id: 'weapon_dawn_grey',
      name: 'Alba Gris (Espada Biseccionada)',
      description: 'Espada sagrada biseccionada forjada por Elowen y Thomas. Funde la Gota de Luz y el Fuego Negro en perfecta armonía. Inflige +100% daño crítico contra Astaroth.',
      category: 'relic',
      icon: '✨',
      quantity: 1,
      maxQuantity: 1,
      effectType: 'buff_attack',
      effectValue: 70,
      isEquipped: true
    });

    this.canonChapterManager.unlockChapter(19);
    this.spawnFloatingText(this.playerGroup.position, '✨ ¡ALBA GRIS FORJADA! (+100% DAÑO CRÍTICO CONTRA EL TITÁN)', '#88eeff');

    this.showDialogueModal(
      '✦ FORJA DE ALBA GRIS — LA ESPADA DE LA ELECCIÓN DEFINITIVA ✦',
      '«Elowen deposita en tus manos la Gota de Luz Divina, su pureza cristalizada en lágrima celestial. Thomas canaliza a través del pomo el Fuego Negro primordial de su linaje. Ambas energías convergen sin destruirse, fundiéndose en una hoja biseccionada: un filo de blanco estelar puro y un contrafilo de obsidiana abisal. ¡Alba Gris ha nacido para quebrar el Sol de las Tinieblas!»',
      '✦ RECOMPENSA: ESPADA SAGRADA ALBA GRIS FORJADA & EQUIPADA ✦'
    );

    this.updateHUD();
  }

  // =========================================================================
  // SUBTERRANEAN ZONE TRANSITION & SARCOPHAGI INTERACTION
  // =========================================================================
  public transitionToArea(targetArea: DungeonArea): void {
    if (this.isZoneTransitioning) return;
    this.isZoneTransitioning = true;
    this.audio.playCryptDoor?.();

    if (this.zoneTitleEl && this.zoneSubtitleEl && this.zoneTransitionOverlay) {
      if (targetArea === 'inverted_cathedral') {
        this.zoneTitleEl.innerText = '🌌 LA CATEDRAL INVERTIDA — EL SOL DEL ABISMO 🌌';
        this.zoneSubtitleEl.innerText = '«Bajo un cielo de estrellas muertas, la comunión de luz y sombra desafía al Padre de las Cenizas»';
      } else if (targetArea === 'londinium_citadel') {
        this.zoneTitleEl.innerText = '🏛 LONDINIUM — LA CIUDADELA DORADA 🏛';
        this.zoneSubtitleEl.innerText = '«Mármol blanco, falsos ídolos solares y la Ley del Deseo del Rey Malphas»';
      } else if (targetArea === 'great_stone_bridge') {
        this.zoneTitleEl.innerText = '🌉 EL GRAN PUENTE DE PIEDRA — EL CAMINO DE LOS HEREJES 🌉';
        this.zoneSubtitleEl.innerText = '«Sobre las aguas heladas del abismo fluvial, la égida del Capitán Vane bloquea el paso»';
      } else if (targetArea === 'belltower_summit') {
        this.zoneTitleEl.innerText = '🔔 EL CAMPANARIO DEL SUR & EL GRAN CRISOL 🔔';
        this.zoneSubtitleEl.innerText = '«El tañido de hierro ensordecedor y el calor del horno donde Elowen permanece encadenada»';
      } else if (targetArea === 'black_willow_forest') {
        this.zoneTitleEl.innerText = '🌿 EL BOSQUE DEL SAUCE NEGRO 🌿';
        this.zoneSubtitleEl.innerText = '«Entre raíces retorcidas y esporas luminiscentes, el eco del aquelarre ancestral aún palpita»';
      } else if (targetArea === 'crypts_interior') {
        this.zoneTitleEl.innerText = '⚔ CRIPTAS SUBTERRÁNEAS DE SAN JUDE ⚔';
        this.zoneSubtitleEl.innerText = '«Bajo las losas de piedra, la penumbra custodia los secretos del Santo Oficio»';
      } else {
        this.zoneTitleEl.innerText = '🌲 SUPERFICIE DE OAKHAVEN — CEMENTERIO 🌲';
        this.zoneSubtitleEl.innerText = '«El viento helado de la noche susurra entre las tumbas y las cruces»';
      }
      this.zoneTransitionOverlay.style.opacity = '1';
    }

    setTimeout(() => {
      // Hide all enemy & boss HUDs upon area transition and collapse open menus
      this.endCinematicCameraBeat();
      this.hudCompactController.closeDrawers();
      this.syncCompactHudUI();
      [
        this.enemyHpBarContainer,
        this.cultistHpBarContainer,
        this.zealotHpBarContainer,
        this.skeletonHpBarContainer,
        this.morwennaHpBarContainer,
        this.inquisitorHpBarContainer,
        this.rootProwlerHpBarContainer,
        this.crucibleHpBarContainer,
        this.vaneHpBarContainer,
        this.malphasHpBarContainer,
        this.astarothHpBarContainer,
        this.actEnemyHpBarContainer
      ].forEach(hud => {
        if (hud) hud.style.display = 'none';
      });

      if (targetArea === 'inverted_cathedral') {
        this.dungeonAreaManager.enterInvertedCathedral();
        this.setPlayerPosition(0, 0, -370);
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.unlockAndAdvanceCanonChapter(18);
        this.audio.playCosmicChime?.();
        this.setDialogueToast(
          'La Catedral Invertida',
          '«La gravedad se invierte ante el vacío cósmico. El Altar de la Comunión aguarda la Gota de Luz de Elowen.»',
          '/assets/icons/icon_crypt_key.png',
          '#ff33aa'
        );
      } else if (targetArea === 'londinium_citadel') {
        this.dungeonAreaManager.enterLondiniumCitadel();
        this.setPlayerPosition(0, 0, -305);
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.unlockAndAdvanceCanonChapter(14);
        this.audio.playAstralDistortion?.();
        this.setDialogueToast(
          'Londinium — Ciudadela Dorada',
          '«El Salón de los Espejos y el Trono Astral resplandecen con oro falso. La presencia de Malphas es abrumadora.»',
          '/assets/icons/icon_oakhaven_cross.png',
          '#cc44ff'
        );
      } else if (targetArea === 'great_stone_bridge') {
        this.dungeonAreaManager.enterGreatStoneBridge();
        this.setPlayerPosition(0, 0, -242);
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.unlockAndAdvanceCanonChapter(10);
        this.audio.playShieldCrush?.();
        this.setDialogueToast(
          'Gran Puente de Piedra',
          '«La calzada fluvial se alza sobre la niebla. El convoy de prisioneros y el Capitán Vane aguardan más adelante.»',
          '/assets/icons/icon_oakhaven_cross.png',
          '#ffd700'
        );
      } else if (targetArea === 'belltower_summit') {
        this.dungeonAreaManager.enterBelltower();
        this.setPlayerPosition(0, 0, -188);
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.unlockAndAdvanceCanonChapter(7);
        this.audio.playBellToll?.();
        this.setDialogueToast(
          'Campanario del Sur',
          '«El calor del Gran Crisol hace temblar las vigas. La celda de sal de Elowen se encuentra en esta cúspide.»',
          '/assets/icons/icon_black_willow_feather.png',
          '#ff7722'
        );
      } else if (targetArea === 'black_willow_forest') {
        this.dungeonAreaManager.enterBlackWillowForest();
        this.setPlayerPosition(0, 0, -128);
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.unlockAndAdvanceCanonChapter(8);
        this.audio.playWillowWhisper?.();
        this.setDialogueToast(
          'Bosque del Sauce Negro',
          '«La savia ancestral empapa la tierra. El Gran Sauce Negro vigila desde el centro del aquelarre.»',
          '/assets/icons/icon_black_willow_feather.png',
          '#bb44ff'
        );
      } else if (targetArea === 'crypts_interior') {
        const wasInForest = this.dungeonAreaManager.currentArea === 'black_willow_forest';
        if (wasInForest) {
          this.dungeonAreaManager.exitForestToCrypts();
          this.setPlayerPosition(0, 0, -107);
        } else {
          this.dungeonAreaManager.enterCrypts();
          this.setPlayerPosition(0, 0, -73);
          this.unlockAndAdvanceCanonChapter(6);
        }
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.setDialogueToast(
          'Criptas de San Jude',
          '«El aire es frío y huele a polvo consagrado. Cuidado con las baldosas de hierro y las sombras que vigilan el altar.»',
          '/assets/icons/icon_crypt_key.png',
          '#00e5ff'
        );
      } else {
        this.dungeonAreaManager.exitToSurface();
        this.setPlayerPosition(0, 0, -42);
        this.cameraYaw = 0;
        this.targetCameraYaw = 0;
        this.setDialogueToast(
          'Cementerio de Oakhaven',
          '«Has regresado a la superficie. La niebla de Oakhaven te envuelve una vez más.»',
          '/assets/icons/icon_crypt_key.png',
          '#ffd700'
        );
      }

      setTimeout(() => {
        if (this.zoneTransitionOverlay) {
          this.zoneTransitionOverlay.style.opacity = '0';
        }
        setTimeout(() => {
          this.isZoneTransitioning = false;
        }, 350);
      }, 400);
    }, 380);
  }

  public interactWithLootSarcophagus(): void {
    const sarc = this.dungeonAreaManager.getSarcophagus('sarcophagus_loot');
    if (!sarc || sarc.isOpened) {
      this.spawnFloatingText(new THREE.Vector3(-3.8, 1.2, -85), 'El sarcófago ya está vacío.', '#aaaaaa');
      return;
    }

    this.dungeonAreaManager.openSarcophagus('sarcophagus_loot');
    this.audio.playCryptDoor?.();

    // Slide lid open
    const lid = this.cryptSarcophagusLootGroup.getObjectByName('sarcLid1');
    if (lid) {
      lid.position.z += 0.9;
    }

    this.progression.addExp(40);
    this.inventory.addItem(CANONICAL_MATERIALS.herb_silverleaf, 2);
    this.inventory.addItem(CANONICAL_MATERIALS.water_blessed, 1);
    this.spawnFloatingText(new THREE.Vector3(-3.8, 1.5, -85), '✦ +40 EXP • 2 HOJA DE PLATA • 1 AGUA BENDITA ✦', '#ffd700');
    this.updateHUD();

    this.setDialogueToast(
      'Sarcófago Profanado',
      '«Dentro del ataúd de piedra reposaban frascos de agua bendita y hierbas de plata usadas en los antiguos ritos funerarios.»',
      '/assets/icons/icon_holy_water.png',
      '#a3ffc7'
    );
  }

  public interactWithAmbushSarcophagus(): void {
    if (this.cryptAmbushAwakened) {
      this.spawnFloatingText(new THREE.Vector3(3.8, 1.2, -97), 'El sarcófago ha sido forzado.', '#aaaaaa');
      return;
    }

    this.cryptAmbushAwakened = true;
    this.dungeonAreaManager.openSarcophagus('sarcophagus_ambush');

    // Slide lid
    const lid = this.cryptSarcophagusAmbushGroup.getObjectByName('sarcLid2');
    if (lid) {
      lid.position.x += 1.0;
    }

    this.cryptAmbushSkeletonGroup.visible = true;
    this.cryptAmbushSkeletonGroup.position.set(3.8, 0, -97);
    this.audio.playGlassShatter?.();
    this.audio.playSfx('warning');
    this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, '⚠️ ¡EMBOSCADA DE PENITENTE!', '#ff4444');

    this.setDialogueToast(
      'Penitente de las Catacumbas',
      '«¡Malditos seáis los profanadores del santuario! ¡Vuestra sangre sellará esta cripta!»',
      '/assets/icons/icon_crypt_key.png',
      '#ff4444'
    );
  }

  public handleInquisitorDefeat(): void {
    this.audio.playFinisherSound(true);
    this.triggerHolyFlash(1.0);
    this.triggerScreenShake(0.75);
    this.combatVfx?.spawnBossDefeatCataclysm(this.inquisitorGroup.position, 'abyss_willow');
    this.spawnFloatingText(this.inquisitorGroup.position, '👑 ¡INQUISIDOR PURIFICADO! (+250 EXP)', '#ffd700');
    this.inquisitorGroup.position.y = -0.4;

    const rewards = this.inquisitorEncounter.claimRewards(this.inventory, this.progression);
    if (rewards.claimed) {
      this.awardEnemyKillRewards('inquisitor', true);
      // Restore player health to max
      this.playerStats.health = this.playerStats.maxHealth;
      this.spawnFloatingText(this.playerGroup.position, '✝ SALUD RESTAURADA AL MÁXIMO ✝', '#88ffaa');
      this.updateHUD();

      this.setDialogueToast(
        'El Inquisidor Caído',
        '«Las cadenas del fanatismo se rompen... El Sello de la Inquisición es tuyo. Llévalo ante la luz.»',
        '/assets/icons/icon_oakhaven_cross.png',
        '#ffd700'
      );
    }

    if (this.inquisitorHpBarContainer) {
      setTimeout(() => {
        if (this.inquisitorHpBarContainer) {
          this.inquisitorHpBarContainer.style.display = 'none';
        }
      }, 2500);
    }
  }

  // =========================================================================
  // ZONE 3: SISTER ALTAR, ROOT PROWLER BEAST & ECO DEL AQUELARRE
  // =========================================================================
  public interactWithSisterAltar(): void {
    if (this.inventory.hasWillowFang()) {
      this.showDialogueModal(
        '✦ ALTAR DEL AQUELARRE — LAS NUEVE HERMANAS ✦',
        '«El altar de piedra descansa en serena comunión con las raíces del Gran Sauce Negro. El Colmillo del Sauce reposa a tu cinto: pulsa [U] para liberar el Eco del Aquelarre siempre que las sombras te rodeen.»',
        '✦ ALTAR SAGRADO CONSAGRADO — ECO DEL AQUELARRE [U] DISPONIBLE ✦'
      );
      return;
    }

    this.inventory.addItem(CANONICAL_WILLOW_RELIC);
    this.unlockAndAdvanceCanonChapter(8);
    this.audio.playWillowWhisper?.();
    this.triggerHolyFlash(0.5);

    if (this.willowRelicMeshGroup) {
      this.willowRelicMeshGroup.visible = false;
    }

    this.spawnFloatingText(
      this.playerGroup.position,
      '✨ ¡COLMILLO DEL SAUCE NEGRO RECLAMADO! [U] DESBLOQUEADO',
      '#cc66ff'
    );

    this.showDialogueModal(
      '✦ ALTAR DEL AQUELARRE — EL COLMILLO DEL SAUCE NEGRO ✦',
      '«Khaterine... Sientes la sangre antigua hervir en tus venas ante los monolitos de tus hermanas caídas. De las raíces pétreas emerge el Colmillo del Sauce Negro: dagas gemelas de obsidiana consagradas con la memoria del aquelarre. Ahora puedes pulsar [U] para liberar el Eco del Aquelarre, un vórtice espectral lacerante que desgarra a todos los enemigos a tu alrededor y te confiere invulnerabilidad momentánea.»',
      '✦ RECOMPENSA: RELIQUIA COLMILLO DEL SAUCE NEGRO & HABILIDAD [U] DESBLOQUEADA ✦'
    );
    this.updateHUD();
  }

  public handleRootProwlerDefeat(): void {
    this.rootProwlerEncounter.setState('DEAD');
    this.rootProwlerGroup.position.y = -0.4;
    this.rootProwlerEyesLight.intensity = 0;
    this.audio.playFinisherSound(true);
    this.triggerScreenShake(0.75);
    this.combatVfx?.spawnBossDefeatCataclysm(this.rootProwlerGroup.position, 'abyss_willow');

    const reward = this.rootProwlerEncounter.claimRewards(this.inventory, this.progression);
    if (reward.claimed) {
      this.spawnFloatingText(
        this.rootProwlerGroup.position,
        `🌿 ¡ACECHADOR PURIFICADO! (+${reward.expAwarded} EXP & ESENCIA DEL SAUCE)`,
        '#bb44ff'
      );
      this.setDialogueToast(
        'Acechador de Raíces Purificado',
        '«La savia corrupta del Sauce Negro se evapora. Las raíces retroceden abriendo el paso hacia el Altar de las Hermanas.»',
        '/assets/icons/icon_black_willow_feather.png',
        '#bb44ff'
      );
    }
    if (this.rootProwlerHpBarContainer) {
      setTimeout(() => {
        if (this.rootProwlerHpBarContainer) {
          this.rootProwlerHpBarContainer.style.display = 'none';
        }
      }, 2500);
    }
    this.updateHUD();
  }

  public executeKhaterineEchoVortex(): void {
    if (this.activeHero !== 'khaterine') {
      this.spawnFloatingText(this.playerGroup.position, '¡Solo Khaterine puede desatar el Eco del Aquelarre!', '#bb44ff');
      return;
    }

    if (!this.inventory.hasWillowFang()) {
      this.audio.playSfx('warning');
      this.spawnFloatingText(this.playerGroup.position, '🔒 Requiere el Colmillo del Sauce Negro (Altar de las Hermanas)', '#bb44ff');
      return;
    }

    if (this.daggerVortexCooldown > 0) {
      this.audio.playSfx('warning');
      this.spawnFloatingText(this.playerGroup.position, `⌛ En recarga (${this.daggerVortexCooldown.toFixed(1)}s)`, '#ffd700');
      return;
    }

    this.daggerVortexCooldown = 6.0;
    this.isDaggerVortexActive = true;
    this.daggerVortexTimer = 0.8;
    this.playerStats.isDodging = true;
    setTimeout(() => { this.playerStats.isDodging = false; }, 600);

    this.audio.playDaggerVortex?.();
    this.triggerScreenShake(0.5);
    this.spawnFloatingText(this.playerGroup.position, '🗡️ ¡ECO DEL AQUELARRE!', '#cc66ff');

    const vortexRadius = 3.6;
    const pPos = this.playerGroup.position;

    // 1. Check Root Prowler in Forest
    if (this.dungeonAreaManager.currentArea === 'black_willow_forest' && !this.rootProwlerEncounter.isDefeated) {
      if (pPos.distanceTo(this.rootProwlerGroup.position) <= vortexRadius) {
        const hitRes = this.rootProwlerEncounter.takeDamage(60, false);
        this.spawnFloatingText(this.rootProwlerGroup.position, `🗡️ -${hitRes.actualDamage} (VÓRTICE)`, '#cc66ff');
        this.rootProwlerEncounter.setState('STUNNED');
        this.rootProwlerTimer = 1.3;
        if (this.rootProwlerHpBarFill) {
          this.rootProwlerHpBarFill.style.width = `${Math.max(0, (this.rootProwlerEncounter.health / this.rootProwlerEncounter.maxHealth) * 100)}%`;
        }
        if (hitRes.defeated) {
          this.handleRootProwlerDefeat();
        }
      }
    }

    // 2. Check Catacomb Inquisitor
    if (this.dungeonAreaManager.currentArea === 'crypts_interior' && !this.inquisitorEncounter.isDefeated) {
      if (pPos.distanceTo(this.inquisitorGroup.position) <= vortexRadius) {
        const hitRes = this.inquisitorEncounter.takeDamage(60, false);
        this.spawnFloatingText(this.inquisitorGroup.position, `🗡️ -${hitRes.actualDamage} (VÓRTICE)`, '#cc66ff');
        if (this.inquisitorHpBarFill) {
          this.inquisitorHpBarFill.style.width = `${Math.max(0, (this.inquisitorEncounter.health / this.inquisitorEncounter.maxHealth) * 100)}%`;
        }
        if (hitRes.defeated) {
          this.handleInquisitorDefeat();
        }
      }
    }

    // 3. Check Standard Enemies
    [
      { grp: this.enemyGroup, alive: this.enemyState !== 'DEAD', applyDmg: (dmg: number) => { this.enemyHealth = Math.max(0, this.enemyHealth - dmg); if (this.enemyHealth <= 0) { this.enemyState = 'DEAD'; this.enemyGroup.position.y = -0.3; this.awardEnemyKillRewards('hound', false); } } },
      { grp: this.cultistGroup, alive: this.cultistState !== 'DEAD', applyDmg: (dmg: number) => { this.cultistHealth = Math.max(0, this.cultistHealth - dmg); if (this.cultistHealth <= 0) { this.cultistState = 'DEAD'; this.cultistGroup.position.y = -0.3; this.awardEnemyKillRewards('cultist', false); } } },
      { grp: this.zealotGroup, alive: this.zealotState !== 'DEAD', applyDmg: (dmg: number) => { this.zealotHealth = Math.max(0, this.zealotHealth - dmg); if (this.zealotHealth <= 0) { this.zealotState = 'DEAD'; this.zealotGroup.position.y = -0.3; this.awardEnemyKillRewards('zealot', false); } } },
      { grp: this.skeletonGroup, alive: this.skeletonState !== 'DEAD', applyDmg: (dmg: number) => { this.skeletonHealth = Math.max(0, this.skeletonHealth - dmg); if (this.skeletonHealth <= 0) { this.skeletonState = 'DEAD'; this.skeletonGroup.position.y = -0.3; this.awardEnemyKillRewards('skeleton', false); } } },
      { grp: this.cryptAmbushSkeletonGroup, alive: this.cryptAmbushAwakened && !this.cryptAmbushDead, applyDmg: (dmg: number) => { this.cryptAmbushHp = Math.max(0, this.cryptAmbushHp - dmg); if (this.cryptAmbushHp <= 0) { this.cryptAmbushDead = true; this.cryptAmbushSkeletonGroup.position.y = -0.3; this.awardEnemyKillRewards('crypt_ambush', false); } } }
    ].forEach(e => {
      if (e.alive && pPos.distanceTo(e.grp.position) <= vortexRadius) {
        e.applyDmg(60);
        this.spawnFloatingText(e.grp.position, '🗡️ -60 (VÓRTICE)', '#cc66ff');
      }
    });

    // 4. Check Morwenna
    if (this.morwennaState !== 'DORMANT' && this.morwennaState !== 'DEAD' && pPos.distanceTo(this.morwennaGroup.position) <= vortexRadius) {
      const mResult = this.morwennaEncounter.takeDamage(60);
      this.morwennaHealth = mResult.currentHealth;
      this.spawnFloatingText(this.morwennaGroup.position, '🗡️ -60 (VÓRTICE)', '#cc66ff');
      if (mResult.transitionedToPhase2) {
        this.triggerMorwennaPhase2();
      } else if (mResult.defeated) {
        this.handleMorwennaDefeat();
      }
    }

    // 5. Check Act II - V Canonical Bosses
    if (this.dungeonAreaManager.currentArea === 'belltower_summit' && !this.crucibleGuardianEncounter.isDefeated) {
      if (pPos.distanceTo(this.crucibleGuardianGroup.position) <= vortexRadius) {
        const hitRes = this.crucibleGuardianEncounter.takeDamage(65, this.crucibleGuardianEncounter.state === 'STUNNED');
        this.spawnFloatingText(this.crucibleGuardianGroup.position, `🗡️ -${hitRes.actualDamage} (VÓRTICE)`, '#cc66ff');
        this.crucibleGuardianEncounter.setState('STUNNED');
        this.crucibleTimer = 1.4;
        if (hitRes.defeated) this.handleCrucibleGuardianDefeat();
      }
    }

    if (this.dungeonAreaManager.currentArea === 'great_stone_bridge' && !this.captainVaneEncounter.isDefeated) {
      if (pPos.distanceTo(this.captainVaneGroup.position) <= vortexRadius) {
        if (this.captainVaneEncounter.shieldRaised) {
          this.captainVaneEncounter.breakShield();
          this.vaneTimer = 1.8;
          this.audio.playSfx('shield_break');
          if (this.vaneShieldMesh) this.vaneShieldMesh.rotation.x = 1.1;
          this.spawnFloatingText(this.captainVaneGroup.position, '💥 ¡ESCUDO DE TORRE QUEBRADO!', '#ffd700');
        }
        const hitRes = this.captainVaneEncounter.takeDamage(65, false, true);
        this.spawnFloatingText(this.captainVaneGroup.position, `🗡️ -${hitRes.actualDamage} (VÓRTICE)`, '#cc66ff');
        if (hitRes.defeated) this.handleCaptainVaneDefeat();
      }
    }

    if (this.dungeonAreaManager.currentArea === 'londinium_citadel' && !this.rexMalphasEncounter.isDefeated) {
      if (pPos.distanceTo(this.rexMalphasGroup.position) <= vortexRadius) {
        const hitRes = this.rexMalphasEncounter.takeDamage(65);
        this.spawnFloatingText(this.rexMalphasGroup.position, `🗡️ -${hitRes.actualDamage} (VÓRTICE)`, '#cc66ff');
        if (hitRes.transitionedToPhase2) this.triggerRexMalphasPhase2();
        if (hitRes.defeated) this.handleRexMalphasDefeat();
      }
    }

    if (this.dungeonAreaManager.currentArea === 'inverted_cathedral' && !this.astarothEncounter.isDefeated) {
      const distHoriz = new THREE.Vector2(pPos.x - this.astarothGroup.position.x, pPos.z - this.astarothGroup.position.z).length();
      if (distHoriz <= vortexRadius + 1.4) {
        const hitRes = this.astarothEncounter.takeDamage(65, this.hasForgedAlbaGris);
        this.spawnFloatingText(this.astarothGroup.position, `🗡️ -${hitRes.actualDamage} (VÓRTICE)`, '#cc66ff');
        if (hitRes.defeated) this.handleAstarothDefeat();
      }
    }

    this.updateHUD();
  }

  private updateRootProwler(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'black_willow_forest') {
      if (this.rootProwlerHpBarContainer) {
        this.rootProwlerHpBarContainer.style.display = 'none';
      }
      return;
    }

    if (this.rootProwlerEncounter.isDefeated) {
      this.rootProwlerEyesLight.intensity = 0;
      this.rootProwlerGroup.position.y = -0.4;
      return;
    }

    if (!this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;
    const prowlerPos = this.rootProwlerGroup.position;
    const distToPlayer = prowlerPos.distanceTo(pPos);

    if (this.rootProwlerHpBarContainer) {
      this.rootProwlerHpBarContainer.style.display = distToPlayer <= 14 ? 'block' : 'none';
    }

    if (this.rootProwlerEncounter.state === 'PATROL') {
      prowlerPos.x += this.rootProwlerPatrolDir * delta * 1.6;
      if (prowlerPos.x > 3.5) {
        prowlerPos.x = 3.5;
        this.rootProwlerPatrolDir = -1;
      } else if (prowlerPos.x < -3.5) {
        prowlerPos.x = -3.5;
        this.rootProwlerPatrolDir = 1;
      }
      this.rootProwlerGroup.rotation.y = this.rootProwlerPatrolDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

      if (distToPlayer <= 7.5) {
        this.rootProwlerEncounter.setState('ALERT');
        this.rootProwlerTimer = 0.6;
        this.audio.playBeastRoar?.();
        this.spawnFloatingText(prowlerPos, '🐾 ¡ACECHADOR DE RAÍCES ALERTA!', '#bb44ff');
      }
    } else if (this.rootProwlerEncounter.state === 'ALERT') {
      this.rootProwlerTimer -= delta;
      this.rootProwlerGroup.lookAt(pPos.x, prowlerPos.y, pPos.z);
      if (this.rootProwlerTimer <= 0) {
        this.rootProwlerEncounter.setState('CHASE');
      }
    } else if (this.rootProwlerEncounter.state === 'CHASE') {
      this.rootProwlerGroup.lookAt(pPos.x, prowlerPos.y, pPos.z);
      const dir = pPos.clone().sub(prowlerPos).normalize();
      prowlerPos.addScaledVector(dir, delta * 3.4);

      if (distToPlayer <= 2.2) {
        this.rootProwlerEncounter.setState('WINDUP');
        this.rootProwlerTimer = 0.45;
        this.rootProwlerWarningMesh.visible = false;
      } else if (distToPlayer <= 4.2 && distToPlayer > 2.8) {
        this.rootProwlerEncounter.setState('WINDUP');
        this.rootProwlerTimer = 0.65;
        this.rootProwlerWarningMesh.visible = true;
      }
    } else if (this.rootProwlerEncounter.state === 'WINDUP') {
      this.rootProwlerTimer -= delta;
      this.rootProwlerGroup.lookAt(pPos.x, prowlerPos.y, pPos.z);
      if (this.rootProwlerTimer <= 0) {
        const isPounce = this.rootProwlerWarningMesh.visible;
        this.rootProwlerWarningMesh.visible = false;
        this.rootProwlerEncounter.setState('ATTACK');

        const atkRes = this.rootProwlerEncounter.evaluateAttack(distToPlayer, this.playerStats.isDodging, isPounce);
        if (atkRes.hit) {
          if (this.playerStats.isGuarding) {
            this.playerStats.posture = Math.max(0, this.playerStats.posture - (isPounce ? 35 : 20));
            this.audio.playSfx('parry');
            this.spawnFloatingText(pPos, '🛡️ ¡ZARPA BLOQUEADA!', '#ffd700');
          } else {
            const dmg = this.calculateIncomingDamage(atkRes.damage, 6);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.triggerScreenShake(isPounce ? 0.4 : 0.2);
            this.triggerDamageVignette(0.6);
            this.audio.playCombatHit(true);
            this.spawnFloatingText(pPos, `-${dmg} (ZARPAS DE RAÍZ)`, '#ff3344');

            if (this.playerStats.health <= 0) {
              this.handlePlayerDefeatAndRespawn();
            }
          }
        } else if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        }

        this.rootProwlerEncounter.setState('RECOVERY');
        this.rootProwlerTimer = 1.0;
        this.updateHUD();
      }
    } else if (this.rootProwlerEncounter.state === 'RECOVERY') {
      this.rootProwlerTimer -= delta;
      if (this.rootProwlerTimer <= 0) {
        this.rootProwlerEncounter.setState('CHASE');
      }
    } else if (this.rootProwlerEncounter.state === 'STUNNED') {
      this.rootProwlerTimer -= delta;
      this.rootProwlerGroup.position.y = -0.15;
      if (this.rootProwlerTimer <= 0) {
        this.rootProwlerGroup.position.y = 0;
        this.rootProwlerEncounter.setState('CHASE');
      }
    }
  }

  // =========================================================================
  // ACT II BOSS: EL GUARDIÁN DEL CRISOL (CRUCIBLE GUARDIAN UPDATE LOOP)
  // =========================================================================
  private updateCrucibleGuardian(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'belltower_summit') {
      if (this.crucibleHpBarContainer) this.crucibleHpBarContainer.style.display = 'none';
      return;
    }

    if (this.crucibleGuardianEncounter.isDefeated) {
      this.crucibleGuardianGroup.position.y = -0.4;
      if (this.crucibleSlagLight) this.crucibleSlagLight.intensity = Math.max(0, this.crucibleSlagLight.intensity - delta * 2);
      this.bossRigs.crucible?.update({
        delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
        isMoving: false, isDodging: false, isGuarding: false, isAttacking: false,
        isHeavyAttack: false, isArmed: true, isDefeated: true
      });
      return;
    }

    if (!this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;
    const gPos = this.crucibleGuardianGroup.position;
    const toPlayer = pPos.clone().sub(gPos);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    if (this.crucibleHpBarContainer) {
      this.crucibleHpBarContainer.style.display = distToPlayer <= 16 ? 'block' : 'none';
    }

    // Update Articulated 3D Boss Rig for Crucible Guardian
    const crucibleMoving = this.crucibleGuardianEncounter.state === 'CHASE' && distToPlayer > 2.8;
    const crucibleAttacking = this.crucibleGuardianEncounter.state === 'HAMMER_SLAM' || this.crucibleGuardianEncounter.state === 'SLAG_BURST';
    this.bossRigs.crucible?.update({
      delta,
      elapsedTime: this.clock.elapsedTime,
      planarSpeed: crucibleMoving ? 2.2 : 0,
      isMoving: crucibleMoving,
      isDodging: false,
      isGuarding: false,
      isAttacking: crucibleAttacking,
      isHeavyAttack: this.crucibleGuardianEncounter.state === 'SLAG_BURST',
      isArmed: true,
      isDefeated: false
    });

    // Orient towards player
    if (distToPlayer > 0.1) {
      const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
      this.crucibleGuardianGroup.rotation.y = THREE.MathUtils.lerp(this.crucibleGuardianGroup.rotation.y, targetAngle, 0.08);
    }

    if (this.crucibleGuardianEncounter.state === 'DORMANT') {
      if (pPos.z <= -191) {
        this.crucibleGuardianEncounter.setState('CHASE');
        this.triggerCinematicCameraBeat('crucible_awaken', this.crucibleGuardianGroup.position);
        this.audio.playBellToll?.();
        this.audio.playSfx('warning');
        this.spawnFloatingText(gPos, '🔨 ¡EL GUARDIÁN DEL CRISOL DESPIERTA!', '#ff7722');
        this.setDialogueToast(
          'El Guardián del Crisol',
          '«¡Nadie profanará la torre sagrada! ¡El crisol de bronce devorará la carne de los herejes!»',
          '/assets/concepts/concept_morwenna.png',
          '#ff7722'
        );
      }
      return;
    }

    if (this.crucibleGuardianEncounter.state === 'CHASE') {
      if (this.crucibleWarningMesh) this.crucibleWarningMesh.visible = false;
      if (distToPlayer > 2.8) {
        toPlayer.normalize();
        gPos.add(toPlayer.multiplyScalar(2.2 * delta));
        gPos.x = THREE.MathUtils.clamp(gPos.x, -5.5, 5.5);
        gPos.z = THREE.MathUtils.clamp(gPos.z, -218, -186);
      } else {
        const isBurst = Math.random() < 0.35;
        this.crucibleGuardianEncounter.setState(isBurst ? 'SLAG_BURST' : 'HAMMER_SLAM');
        this.crucibleTimer = isBurst ? 0.8 : 0.65;
        if (this.crucibleWarningMesh) this.crucibleWarningMesh.visible = true;
        this.combatVfx?.spawnGroundTelegraph(gPos, isBurst ? 3.8 : 2.9, this.crucibleTimer, 'molten_bronze');
        this.audio.playSfx('warning');
      }
    } else if (this.crucibleGuardianEncounter.state === 'HAMMER_SLAM' || this.crucibleGuardianEncounter.state === 'SLAG_BURST') {
      this.crucibleTimer -= delta;
      if (this.crucibleWarningMesh) {
        this.crucibleWarningMesh.rotation.y += delta * 8;
        this.crucibleWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;
      }

      if (this.crucibleTimer <= 0) {
        if (this.crucibleWarningMesh) this.crucibleWarningMesh.visible = false;
        const isBurst = this.crucibleGuardianEncounter.state === 'SLAG_BURST';
        this.combatVfx?.spawnShockwaveRing(gPos, 0.5, isBurst ? 4.6 : 3.2, 0.45, 0xff7722, true);
        this.combatVfx?.spawnParticleBurst(gPos, isBurst ? 22 : 12, 'molten_bronze', { speed: 6.4, upwardBoost: 4.5 });
        this.triggerScreenShake(isBurst ? 0.55 : 0.35);
        const attackRes = this.crucibleGuardianEncounter.evaluateAttack(distToPlayer, this.playerStats.isDodging, isBurst);
        if (attackRes.hit) {
          const parryWindow = 280 + this.inventory.getParryBonusMs();
          const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
          if (isParry) {
            this.audio.playSfx('parry');
            this.triggerHolyFlash(0.85);
            this.chronicle.recordPerfectParry();
            this.combatVfx?.spawnParryOrCritFlash(pPos, 'parry');
            this.crucibleGuardianEncounter.setState('STUNNED');
            this.crucibleTimer = 2.0 * this.getStaggerMultiplier();
            this.spawnFloatingText(pPos, '⚡ ¡PARRY DE MARTILLO!', '#66ccff');
            this.spawnFloatingText(gPos, '⚡ ¡VULNERABLE! [E] ¡REMATAR!', '#ffd700');
            this.updateHUD();
            return;
          } else if (this.playerStats.isGuarding) {
            const blockedDmg = Math.round(attackRes.damage * 0.4);
            this.playerStats.health = Math.max(0, this.playerStats.health - blockedDmg);
            this.playerStats.posture = Math.max(0, this.playerStats.posture - 25);
            this.audio.playShieldCrush();
            this.spawnFloatingText(pPos, `-${blockedDmg} (¡BLOQUEO!)`, '#ffd700');
          } else {
            const dmg = this.calculateIncomingDamage(attackRes.damage, 6);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.triggerDamageVignette(0.65);
            this.audio.playCombatHit(true);
            this.spawnFloatingText(pPos, `-${dmg} (${isBurst ? 'ESTALLIDO DE ESCORIA' : 'MARTILLAZO DE CRISOL'})`, '#ff3344');

            if (this.playerStats.health <= 0) {
              this.handlePlayerDefeatAndRespawn();
              return;
            }
          }
        } else if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        }

        this.crucibleGuardianEncounter.setState('CHASE');
        this.updateHUD();
      }
    } else if (this.crucibleGuardianEncounter.state === 'STUNNED') {
      this.crucibleTimer -= delta;
      this.crucibleGuardianGroup.position.y = -0.15;
      if (this.crucibleTimer <= 0) {
        this.crucibleGuardianGroup.position.y = 0;
        this.crucibleGuardianEncounter.setState('CHASE');
      }
    }
  }

  public handleCrucibleGuardianDefeat(): void {
    this.crucibleGuardianEncounter.setState('DEAD');
    this.crucibleGuardianGroup.position.y = -0.4;
    if (this.crucibleWarningMesh) this.crucibleWarningMesh.visible = false;
    this.audio.playFinisherSound(true);
    this.triggerHolyFlash(1.0);
    this.triggerScreenShake(0.85);
    this.combatVfx?.spawnBossDefeatCataclysm(this.crucibleGuardianGroup.position, 'molten_bronze');

    const reward = this.crucibleGuardianEncounter.claimRewards(this.inventory, this.progression);
    if (reward.claimed) {
      this.chronicle.recordEnemyPurified(true);
      this.spawnFloatingText(
        this.crucibleGuardianGroup.position,
        `👑 ¡GUARDIÁN DEL CRISOL PURIFICADO! (+${reward.expAwarded} EXP & LAMENTO DE OAKHAVEN)`,
        '#ffaa44'
      );
      this.unlockAndAdvanceCanonChapter(9);
      this.setDialogueToast(
        'El Guardián del Crisol Derrotado',
        '«El coloso de bronce colapsa despidiendo ascuas. La celda de sal de Elowen ha quedado abierta y la reliquia del Lamento de Oakhaven es tuya. Avanza hacia el Gran Crisol para marchar al Gran Puente.»',
        '/assets/concepts/concept_morwenna.png',
        '#ffd700'
      );
    }
    if (this.crucibleHpBarContainer) {
      setTimeout(() => {
        if (this.crucibleHpBarContainer) this.crucibleHpBarContainer.style.display = 'none';
      }, 2500);
    }
    this.updateHUD();
  }

  // =========================================================================
  // ACT III BOSS: CAPITÁN ÁUREO VANE (CAPTAIN VANE UPDATE LOOP)
  // =========================================================================
  private updateCaptainVane(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'great_stone_bridge') {
      if (this.vaneHpBarContainer) this.vaneHpBarContainer.style.display = 'none';
      return;
    }

    if (this.captainVaneEncounter.isDefeated) {
      this.captainVaneGroup.position.y = -0.4;
      this.bossRigs.vane?.update({
        delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
        isMoving: false, isDodging: false, isGuarding: false, isAttacking: false,
        isHeavyAttack: false, isArmed: true, isDefeated: true, windSway: 0.9
      });
      return;
    }

    if (!this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;
    const vPos = this.captainVaneGroup.position;
    const toPlayer = pPos.clone().sub(vPos);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    if (this.vaneHpBarContainer) {
      this.vaneHpBarContainer.style.display = distToPlayer <= 16 ? 'block' : 'none';
    }

    // Update Articulated 3D Boss Rig for Captain Áureo Vane
    const vaneMoving = this.captainVaneEncounter.state === 'CHASE' && distToPlayer > 2.6;
    const vaneAttacking = this.captainVaneEncounter.state === 'BASH' || this.captainVaneEncounter.state === 'GREAT_SLASH';
    this.bossRigs.vane?.update({
      delta,
      elapsedTime: this.clock.elapsedTime,
      planarSpeed: vaneMoving ? 2.4 : 0,
      isMoving: vaneMoving,
      isDodging: false,
      isGuarding: this.captainVaneEncounter.shieldRaised && !this.hasFreedRefugees,
      isAttacking: vaneAttacking,
      isHeavyAttack: this.captainVaneEncounter.state === 'GREAT_SLASH',
      isArmed: true,
      isDefeated: false,
      windSway: 0.9
    });
    if (this.vaneShieldMesh) {
      // Slightly open shield when Martín & Tobías flank Vane
      const targetShieldRotY = this.hasFreedRefugees ? -0.55 : 0;
      this.vaneShieldMesh.rotation.y = THREE.MathUtils.lerp(this.vaneShieldMesh.rotation.y, targetShieldRotY, 0.08);
    }

    // Orient towards player
    if (distToPlayer > 0.1) {
      const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
      this.captainVaneGroup.rotation.y = THREE.MathUtils.lerp(this.captainVaneGroup.rotation.y, targetAngle, 0.08);
    }

    if (this.captainVaneEncounter.state === 'GUARDING') {
      if (pPos.z <= -248) {
        this.captainVaneEncounter.setState('CHASE');
        this.unlockAndAdvanceCanonChapter(12);
        this.triggerCinematicCameraBeat('vane_awaken', this.captainVaneGroup.position);
        this.audio.playShieldCrush?.();
        this.audio.playSfx('warning');
        this.spawnFloatingText(vPos, '🛡️ ¡EL CAPITÁN ÁUREO VANE ALZA SU ESCUDO!', '#ffd700');
        this.setDialogueToast(
          'Capitán Áureo Vane',
          '«¡Por el Rey Alaric y el Cáliz Solar! ¡Nadie cruzará el Gran Puente de Piedra con vida!»',
          '/assets/icons/icon_oakhaven_cross.png',
          '#ffd700'
        );
      }
      return;
    }

    if (this.captainVaneEncounter.state === 'CHASE') {
      if (this.vaneWarningMesh) this.vaneWarningMesh.visible = false;
      if (distToPlayer > 2.6) {
        toPlayer.normalize();
        vPos.add(toPlayer.multiplyScalar(2.4 * delta));
        vPos.x = THREE.MathUtils.clamp(vPos.x, -4.0, 4.0);
        vPos.z = THREE.MathUtils.clamp(vPos.z, -276, -244);
      } else {
        const isSlash = !this.captainVaneEncounter.shieldRaised || Math.random() < 0.5;
        this.captainVaneEncounter.setState(isSlash ? 'GREAT_SLASH' : 'BASH');
        this.vaneTimer = isSlash ? 0.65 : 0.55;
        if (this.vaneWarningMesh) this.vaneWarningMesh.visible = true;
        this.combatVfx?.spawnGroundTelegraph(vPos, isSlash ? 3.3 : 2.6, this.vaneTimer, 'solar_gold');
        this.audio.playSfx('warning');
      }
    } else if (this.captainVaneEncounter.state === 'BASH' || this.captainVaneEncounter.state === 'GREAT_SLASH') {
      this.vaneTimer -= delta;
      if (this.vaneWarningMesh) {
        this.vaneWarningMesh.rotation.y += delta * 8;
        this.vaneWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;
      }

      if (this.vaneTimer <= 0) {
        if (this.vaneWarningMesh) this.vaneWarningMesh.visible = false;
        const isSlash = this.captainVaneEncounter.state === 'GREAT_SLASH';
        this.combatVfx?.spawnShockwaveRing(vPos, 0.4, isSlash ? 3.8 : 2.8, 0.4, 0xffd700, true);
        this.combatVfx?.spawnParticleBurst(vPos, 14, 'solar_gold', { useShards: true });
        this.triggerScreenShake(0.4);
        const attackRes = this.captainVaneEncounter.evaluateAttack(distToPlayer, this.playerStats.isDodging, isSlash);
        if (attackRes.hit) {
          const parryWindow = 280 + this.inventory.getParryBonusMs();
          const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
          if (isParry) {
            this.audio.playSfx('parry');
            this.audio.playSfx('shield_break');
            this.triggerHolyFlash(0.85);
            this.chronicle.recordPerfectParry();
            this.combatVfx?.spawnParryOrCritFlash(pPos, 'parry');
            this.combatVfx?.spawnParticleBurst(vPos, 18, 'solar_gold', { useShards: true, speed: 6.8 });
            this.captainVaneEncounter.breakShield();
            if (this.vaneShieldMesh) this.vaneShieldMesh.rotation.x = 1.1;
            this.vaneTimer = 2.0 * this.getStaggerMultiplier();
            this.spawnFloatingText(pPos, '⚡ ¡PARRY PERFECTO! ¡ESCUDO QUEBRADO!', '#66ccff');
            this.spawnFloatingText(vPos, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
            this.updateHUD();
            return;
          } else if (this.playerStats.isGuarding) {
            const blockedDmg = Math.round(attackRes.damage * 0.4);
            this.playerStats.health = Math.max(0, this.playerStats.health - blockedDmg);
            this.playerStats.posture = Math.max(0, this.playerStats.posture - 25);
            this.audio.playShieldCrush();
            this.spawnFloatingText(pPos, `-${blockedDmg} (¡BLOQUEO!)`, '#ffd700');
          } else {
            const dmg = this.calculateIncomingDamage(attackRes.damage, 7);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.triggerDamageVignette(0.65);
            this.audio.playCombatHit(true);
            this.spawnFloatingText(pPos, `-${dmg} (${isSlash ? 'TAJO DE FALSO VEREDICTO' : 'GOLPE DE ESCUDO ÁUREO'})`, '#ffd700');

            if (this.playerStats.health <= 0) {
              this.handlePlayerDefeatAndRespawn();
              return;
            }
          }
        } else if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        }

        this.captainVaneEncounter.setState('CHASE');
        this.updateHUD();
      }
    } else if (this.captainVaneEncounter.state === 'STUNNED') {
      this.vaneTimer -= delta;
      this.captainVaneGroup.position.y = -0.15;
      if (this.vaneTimer <= 0) {
        this.captainVaneGroup.position.y = 0;
        this.captainVaneEncounter.setState('CHASE');
      }
    }
  }

  public handleCaptainVaneDefeat(): void {
    this.captainVaneEncounter.setState('DEAD');
    this.captainVaneGroup.position.y = -0.4;
    if (this.vaneWarningMesh) this.vaneWarningMesh.visible = false;
    this.audio.playFinisherSound(true);
    this.triggerHolyFlash(1.0);
    this.triggerScreenShake(0.85);
    this.combatVfx?.spawnBossDefeatCataclysm(this.captainVaneGroup.position, 'solar_gold');

    const reward = this.captainVaneEncounter.claimRewards(this.inventory, this.progression);
    if (reward.claimed) {
      this.chronicle.recordEnemyPurified(true);
      this.spawnFloatingText(
        this.captainVaneGroup.position,
        `👑 ¡CAPITÁN ÁUREO VANE DERROTADO! (+${reward.expAwarded} EXP & FALSO VEREDICTO)`,
        '#ffd700'
      );
      this.unlockAndAdvanceCanonChapter(13);
      this.setDialogueToast(
        'Capitán Áureo Vane Derrotado',
        '«El monumental escudo de torre cae con estruendo sobre las losas del puente. Has desarmado el Falso Veredicto y el acceso hacia Londinium al norte está libre.»',
        '/assets/icons/icon_oakhaven_cross.png',
        '#ffd700'
      );
    }
    if (this.vaneHpBarContainer) {
      setTimeout(() => {
        if (this.vaneHpBarContainer) this.vaneHpBarContainer.style.display = 'none';
      }, 2500);
    }
    this.updateHUD();
  }

  private checkBridgeAbyssKnockoff(
    guard: {
      id: string;
      group: THREE.Group;
      rig: GothicArticulatedRig3D;
      hp: number;
      maxHp: number;
      isDead: boolean;
      fallingToAbyss: boolean;
      fallVelocity: number;
      attackTimer: number;
    },
    pushDir: THREE.Vector3,
    isHeavyPush: boolean
  ): boolean {
    if (guard.isDead || guard.fallingToAbyss) return false;
    const flatDir = new THREE.Vector3(pushDir.x, 0, pushDir.z);
    if (flatDir.lengthSq() < 0.001) {
      flatDir.set(guard.group.position.x >= 0 ? 1 : -1, 0, 0);
    } else {
      flatDir.normalize();
    }

    const pushDist = isHeavyPush ? 2.4 : 0.75;
    guard.group.position.x += flatDir.x * pushDist;
    guard.group.position.z = THREE.MathUtils.clamp(guard.group.position.z + flatDir.z * (pushDist * 0.45), -277, -236);

    if (isHeavyPush && isBridgeAbyssDropZone(guard.group.position.x, guard.group.position.z)) {
      guard.fallingToAbyss = true;
      guard.fallVelocity = 0;
      guard.hp = 0;
      this.progression.addExp(100);
      this.chronicle.recordBridgeKnockoff();
      this.audio.playFinisherSound(true);
      this.triggerScreenShake(0.45);
      this.spawnFloatingText(
        guard.group.position.clone(),
        '🌊 ¡ARROJADO AL ABISMO DEL RÍO! (+100 EXP)',
        '#66ccff'
      );
      this.updateHUD();
      return true;
    }

    // Keep inside bridge walkway if not thrown through a broken gap
    guard.group.position.x = THREE.MathUtils.clamp(guard.group.position.x, -4.4, 4.4);
    return false;
  }

  private updateBridgeGuardsAndAllies(delta: number): void {
    const inBridge = this.dungeonAreaManager.currentArea === 'great_stone_bridge';

    // Animate lateral wind streaks on the bridge
    if (this.bridgeWindParticles) {
      this.bridgeWindParticles.visible = inBridge;
      if (inBridge) {
        const posAttr = this.bridgeWindParticles.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          let x = posAttr.getX(i) + delta * 6.5;
          if (x > 7.5) x = -7.5;
          posAttr.setX(i, x);
        }
        posAttr.needsUpdate = true;
      }
    }

    if (!inBridge || !this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;

    // 1. Update Vanguard Bridge Guards (patrol, lunge, or plummet into river abyss!)
    for (const guard of this.bridgeGuards) {
      if (guard.fallingToAbyss) {
        guard.fallVelocity += 14.0 * delta;
        guard.group.position.y -= guard.fallVelocity * delta;
        guard.group.rotation.x += 5.0 * delta;
        if (guard.group.position.y <= -11.5) {
          guard.fallingToAbyss = false;
          guard.isDead = true;
          guard.group.visible = false;
        }
        continue;
      }

      if (guard.isDead) {
        guard.group.position.y = -0.35;
        guard.rig.update({
          delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
          isMoving: false, isDodging: false, isGuarding: false, isAttacking: false,
          isHeavyAttack: false, isArmed: true, isDefeated: true, windSway: 1.0
        });
        continue;
      }

      const toPlayer = pPos.clone().sub(guard.group.position);
      toPlayer.y = 0;
      const dist = toPlayer.length();
      let isMoving = false;
      let isAttacking = false;

      if (dist <= 11.0) {
        const angle = Math.atan2(toPlayer.x, toPlayer.z);
        guard.group.rotation.y = THREE.MathUtils.lerp(guard.group.rotation.y, angle, 0.1);
        if (dist > 2.1) {
          toPlayer.normalize();
          guard.group.position.addScaledVector(toPlayer, 2.2 * delta);
          guard.group.position.x = THREE.MathUtils.clamp(guard.group.position.x, -4.3, 4.3);
          guard.group.position.z = THREE.MathUtils.clamp(guard.group.position.z, -276, -238);
          isMoving = true;
        } else {
          guard.attackTimer -= delta;
          if (guard.attackTimer <= 0) {
            isAttacking = true;
            guard.attackTimer = 1.65;
            if (!this.playerStats.isDodging) {
              const dmg = this.calculateIncomingDamage(12, 4);
              this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
              this.audio.playCombatHit(false);
              this.spawnFloatingText(pPos, `-${dmg} (GUARDIA DEL PUENTE)`, '#ffdd66');
              if (this.playerStats.health <= 0) {
                this.handlePlayerDefeatAndRespawn();
                return;
              }
              this.updateHUD();
            } else {
              this.spawnFloatingText(pPos, '⚡ ¡ESQUIVADO!', '#00e5ff');
            }
          }
        }
      }

      guard.rig.update({
        delta,
        elapsedTime: this.clock.elapsedTime,
        planarSpeed: isMoving ? 2.2 : 0,
        isMoving,
        isDodging: false,
        isGuarding: false,
        isAttacking,
        isHeavyAttack: false,
        isArmed: true,
        isDefeated: false,
        windSway: 1.0
      });
    }

    // 2. Update Active Combat Allies Martín el Armero & Tobías el Leñador
    if (this.martinAllyGroup && this.tobiasAllyGroup && this.martinAllyRig && this.tobiasAllyRig) {
      if (this.hasFreedRefugees && !this.captainVaneEncounter.isDefeated) {
        const vPos = this.captainVaneGroup.position;
        const martinTarget = new THREE.Vector3(
          THREE.MathUtils.clamp(vPos.x - 1.6, -4.1, 4.1),
          0,
          THREE.MathUtils.clamp(vPos.z + 1.5, -276, -240)
        );
        const tobiasTarget = new THREE.Vector3(
          THREE.MathUtils.clamp(vPos.x + 1.6, -4.1, 4.1),
          0,
          THREE.MathUtils.clamp(vPos.z + 1.5, -276, -240)
        );

        const moveAlly = (group: THREE.Group, target: THREE.Vector3): boolean => {
          const toT = target.clone().sub(group.position);
          const dist = Math.hypot(toT.x, toT.z);
          group.position.y = THREE.MathUtils.lerp(group.position.y, 0, 1 - Math.exp(-8 * delta));
          if (dist > 0.35) {
            const step = Math.min(dist, 3.6 * delta);
            group.position.x += (toT.x / dist) * step;
            group.position.z += (toT.z / dist) * step;
            group.rotation.y = Math.atan2(toT.x, toT.z);
            return true;
          }
          const toVane = vPos.clone().sub(group.position);
          group.rotation.y = Math.atan2(toVane.x, toVane.z);
          return false;
        };

        const martinMoving = moveAlly(this.martinAllyGroup, martinTarget);
        const tobiasMoving = moveAlly(this.tobiasAllyGroup, tobiasTarget);

        let alliesStruck = false;
        if (!martinMoving && !tobiasMoving) {
          this.bridgeAlliesAttackTimer += delta;
          if (this.bridgeAlliesAttackTimer >= 2.4) {
            this.bridgeAlliesAttackTimer = 0;
            alliesStruck = true;
            const res = this.captainVaneEncounter.takeDamage(18, false, true);
            this.audio.playCombatHit(false);
            this.spawnFloatingText(
              vPos.clone().add(new THREE.Vector3(0, 0.4, 0)),
              `⚔ ¡MARTÍN Y TOBÍAS FLANQUEAN! -${res.actualDamage}`,
              '#a3ffc7'
            );
            if (res.defeated) {
              this.handleCaptainVaneDefeat();
            }
            this.updateHUD();
          }
        }

        this.martinAllyRig.update({
          delta, elapsedTime: this.clock.elapsedTime, planarSpeed: martinMoving ? 3.6 : 0,
          isMoving: martinMoving, isDodging: false, isGuarding: false,
          isAttacking: alliesStruck, isHeavyAttack: false, isArmed: true, isDefeated: false, windSway: 1.0
        });
        this.tobiasAllyRig.update({
          delta, elapsedTime: this.clock.elapsedTime, planarSpeed: tobiasMoving ? 3.6 : 0,
          isMoving: tobiasMoving, isDodging: false, isGuarding: false,
          isAttacking: alliesStruck, isHeavyAttack: false, isArmed: true, isDefeated: false, windSway: 1.0
        });
      } else {
        this.martinAllyRig.update({
          delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
          isMoving: false, isDodging: false, isGuarding: false,
          isAttacking: false, isHeavyAttack: false, isArmed: true, isDefeated: false, windSway: 0.7
        });
        this.tobiasAllyRig.update({
          delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
          isMoving: false, isDodging: false, isGuarding: false,
          isAttacking: false, isHeavyAttack: false, isArmed: true, isDefeated: false, windSway: 0.7
        });
      }
    }
  }

  // =========================================================================
  // ACT IV BOSS: REX MALPHAS / ALARIC (THE ASTRAL DESPOT UPDATE LOOP)
  // =========================================================================
  private triggerRexMalphasPhase2(): void {
    this.audio.playBossPhaseChangeSound();
    this.audio.playAstralDistortion?.();
    this.triggerScreenShake(0.7);
    if (this.malphasWarpRingMesh) {
      this.malphasWarpRingMesh.visible = true;
    }
    this.malphasTimer = 0.85;
    this.spawnFloatingText(this.rexMalphasGroup.position, '🌌 ¡FASE 2: LA LEY DEL DESEO! 🌌', '#cc44ff');
    this.setDialogueToast(
      'Rex Malphas (Alaric)',
      '«¡La realidad misma se dobla ante mi voluntad! ¡Contempla la Ley del Deseo, hijo de las cenizas!»',
      '/assets/concepts/concept_thomas.png',
      '#cc44ff'
    );
    if (this.malphasHpBarContainer) {
      this.malphasHpBarContainer.style.borderColor = '#ff33cc';
      const titleEl = this.malphasHpBarContainer.querySelector('div') as HTMLDivElement | null;
      if (titleEl) {
        titleEl.innerText = '🌌 REX MALPHAS — FASE 2: LEY DEL DESEO 🌌';
        titleEl.style.color = '#ffaaee';
      }
    }
  }

  private updateRexMalphas(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'londinium_citadel') {
      if (this.malphasHpBarContainer) this.malphasHpBarContainer.style.display = 'none';
      return;
    }

    if (this.rexMalphasEncounter.isDefeated) {
      this.rexMalphasGroup.position.y = -0.4;
      if (this.malphasWarpRingMesh) this.malphasWarpRingMesh.visible = false;
      this.bossRigs.malphas?.update({
        delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
        isMoving: false, isDodging: false, isGuarding: false, isAttacking: false,
        isHeavyAttack: false, isArmed: true, isDefeated: true
      });
      return;
    }

    if (!this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;
    const mPos = this.rexMalphasGroup.position;
    const toPlayer = pPos.clone().sub(mPos);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    if (this.malphasHpBarContainer) {
      this.malphasHpBarContainer.style.display = distToPlayer <= 18 ? 'block' : 'none';
    }

    // Update Articulated 3D Boss Rig for Rex Malphas
    const malphasMoving = this.rexMalphasEncounter.state === 'CHASE' && distToPlayer > 2.7;
    const malphasAttacking = this.rexMalphasEncounter.state === 'SOLAR_COMBO' || this.rexMalphasEncounter.state === 'LEY_DEL_DESEO';
    this.bossRigs.malphas?.update({
      delta,
      elapsedTime: this.clock.elapsedTime,
      planarSpeed: malphasMoving ? (this.rexMalphasEncounter.phase === 2 ? 3.4 : 2.5) : 0,
      isMoving: malphasMoving,
      isDodging: false,
      isGuarding: false,
      isAttacking: malphasAttacking,
      isHeavyAttack: this.rexMalphasEncounter.state === 'LEY_DEL_DESEO',
      isArmed: true,
      isDefeated: false
    });

    // Orient towards player
    if (distToPlayer > 0.1) {
      const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
      this.rexMalphasGroup.rotation.y = THREE.MathUtils.lerp(this.rexMalphasGroup.rotation.y, targetAngle, 0.08);
    }

    // Phase 2 continuous warp halo rotation
    if (this.rexMalphasEncounter.phase === 2 && this.malphasWarpRingMesh) {
      this.malphasWarpRingMesh.visible = true;
      this.malphasWarpRingMesh.rotation.z += delta * 3.5;
    }

    if (this.rexMalphasEncounter.state === 'ASTRAL_IDLE') {
      if (pPos.z <= -310) {
        this.rexMalphasEncounter.setState('CHASE');
        this.unlockAndAdvanceCanonChapter(16);
        this.triggerCinematicCameraBeat('malphas_awaken', this.rexMalphasGroup.position);
        this.audio.playAstralDistortion?.();
        this.audio.playSfx('warning');
        this.spawnFloatingText(mPos, '👑 ¡REX MALPHAS DESCIENDE DEL TRONO!', '#cc44ff');
        this.setDialogueToast(
          'Rex Malphas (Alaric)',
          '«¿Reconoces a tu propio padre, Thomas? Yo fundé el Aquelarre del Sauce... y yo mismo lo sacrifiqué para ceñirme la corona de Londinium.»',
          '/assets/concepts/concept_thomas.png',
          '#cc44ff'
        );
      }
      return;
    }

    if (this.rexMalphasEncounter.state === 'CHASE') {
      if (this.malphasWarningMesh) this.malphasWarningMesh.visible = false;
      const speed = this.rexMalphasEncounter.phase === 2 ? 3.4 : 2.5;

      if (distToPlayer > 2.7) {
        toPlayer.normalize();
        mPos.add(toPlayer.multiplyScalar(speed * delta));
        mPos.x = THREE.MathUtils.clamp(mPos.x, -6.5, 6.5);
        mPos.z = THREE.MathUtils.clamp(mPos.z, -342, -308);
      } else {
        const isPhase2 = this.rexMalphasEncounter.phase === 2;
        this.rexMalphasEncounter.setState(isPhase2 ? 'LEY_DEL_DESEO' : 'SOLAR_COMBO');
        this.malphasTimer = isPhase2 ? 0.55 : 0.65;
        if (this.malphasWarningMesh) this.malphasWarningMesh.visible = true;
        this.combatVfx?.spawnGroundTelegraph(mPos, isPhase2 ? 3.8 : 2.9, this.malphasTimer, 'mirror_astral');
        this.audio.playSfx('warning');
      }
    } else if (this.rexMalphasEncounter.state === 'SOLAR_COMBO' || this.rexMalphasEncounter.state === 'LEY_DEL_DESEO') {
      this.malphasTimer -= delta;
      if (this.malphasWarningMesh) {
        this.malphasWarningMesh.rotation.y += delta * 8;
        this.malphasWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;
      }

      if (this.malphasTimer <= 0) {
        if (this.malphasWarningMesh) this.malphasWarningMesh.visible = false;
        const isTimeWarp = this.rexMalphasEncounter.state === 'LEY_DEL_DESEO';
        this.combatVfx?.spawnShockwaveRing(mPos, 0.5, isTimeWarp ? 4.8 : 3.2, 0.46, 0xcc44ff, true);
        this.combatVfx?.spawnParticleBurst(mPos, isTimeWarp ? 22 : 12, 'mirror_astral', { useShards: true, speed: 6.8 });
        this.triggerScreenShake(isTimeWarp ? 0.55 : 0.35);
        const attackRes = this.rexMalphasEncounter.evaluateAttack(distToPlayer, this.playerStats.isDodging, isTimeWarp);

        if (attackRes.hit) {
          const parryWindow = 280 + this.inventory.getParryBonusMs();
          const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
          if (isParry) {
            this.audio.playSfx('parry');
            this.triggerHolyFlash(0.85);
            this.chronicle.recordPerfectParry();
            this.combatVfx?.spawnParryOrCritFlash(pPos, 'parry');
            this.rexMalphasEncounter.setState('STUNNED');
            this.malphasTimer = 2.0 * this.getStaggerMultiplier();
            this.spawnFloatingText(pPos, '⚡ ¡PARRY ASTRAL PERFECTO!', '#66ccff');
            this.spawnFloatingText(mPos, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
            this.updateHUD();
            return;
          } else if (this.playerStats.isGuarding) {
            const blockedDmg = Math.round(attackRes.damage * 0.45);
            this.playerStats.health = Math.max(0, this.playerStats.health - blockedDmg);
            this.playerStats.posture = Math.max(0, this.playerStats.posture - 30);
            this.audio.playShieldCrush();
            this.spawnFloatingText(pPos, `-${blockedDmg} (¡BLOQUEO ASTRAL!)`, '#ffd700');
          } else {
            const dmg = this.calculateIncomingDamage(attackRes.damage, 8);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.triggerDamageVignette(0.7);
            this.audio.playCombatHit(true);
            this.spawnFloatingText(pPos, `-${dmg} (${isTimeWarp ? 'LEY DEL DESEO' : 'MANDOBLE ÁUREO'})`, '#cc44ff');

            if (this.playerStats.health <= 0) {
              this.handlePlayerDefeatAndRespawn();
              return;
            }
          }
        } else if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        }

        this.rexMalphasEncounter.setState('CHASE');
        this.updateHUD();
      }
    } else if (this.rexMalphasEncounter.state === 'STUNNED') {
      this.malphasTimer -= delta;
      this.rexMalphasGroup.position.y = -0.15;
      if (this.malphasTimer <= 0) {
        this.rexMalphasGroup.position.y = 0;
        this.rexMalphasEncounter.setState('CHASE');
      }
    }
  }

  public handleRexMalphasDefeat(): void {
    this.rexMalphasEncounter.setState('DEAD');
    this.rexMalphasGroup.position.y = -0.4;
    if (this.malphasWarningMesh) this.malphasWarningMesh.visible = false;
    if (this.malphasWarpRingMesh) this.malphasWarpRingMesh.visible = false;
    this.audio.playFinisherSound(true);
    this.triggerHolyFlash(1.0);
    this.triggerScreenShake(0.9);
    this.combatVfx?.spawnBossDefeatCataclysm(this.rexMalphasGroup.position, 'mirror_astral');

    const reward = this.rexMalphasEncounter.claimRewards(this.inventory, this.progression);
    if (reward.claimed) {
      this.chronicle.recordEnemyPurified(true);
      this.spawnFloatingText(
        this.rexMalphasGroup.position,
        `👑 ¡REX MALPHAS DERROCADO! (+${reward.expAwarded} EXP & ESPEJISMO DE ORO Y HUMO)`,
        '#cc44ff'
      );
      this.unlockAndAdvanceCanonChapter(17);
      this.setDialogueToast(
        'Rex Malphas Derrocado',
        '«Alaric cae sobre la escalinata del trono. La corona partida rueda por el mármol. Acércate al Trono Astral [E] para descender a la Catedral Invertida.»',
        '/assets/concepts/concept_thomas.png',
        '#cc44ff'
      );
    }
    if (this.malphasHpBarContainer) {
      setTimeout(() => {
        if (this.malphasHpBarContainer) this.malphasHpBarContainer.style.display = 'none';
      }, 2500);
    }
    this.updateHUD();
  }

  // =========================================================================
  // ACT V FINAL TITAN: ASTAROTH — EL SOL DEL ABISMO (TITAN UPDATE LOOP)
  // =========================================================================
  private updateAstarothTitan(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'inverted_cathedral') {
      if (this.astarothHpBarContainer) this.astarothHpBarContainer.style.display = 'none';
      return;
    }

    if (this.astarothEncounter.isDefeated) {
      if (this.astarothCoreLight) this.astarothCoreLight.intensity = Math.max(0, this.astarothCoreLight.intensity - delta * 2);
      return;
    }

    if (!this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;
    const aPos = this.astarothGroup.position;
    const toPlayer = pPos.clone().sub(aPos);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    if (this.astarothHpBarContainer) {
      this.astarothHpBarContainer.style.display = distToPlayer <= 25 ? 'block' : 'none';
    }

    // Floating Cosmic Bobbing aligned above the elevated floating marble steps
    const astarothBaseY = computeWorldTerrainHeight('inverted_cathedral', aPos.x, aPos.z);
    this.astarothGroup.position.y = astarothBaseY + Math.sin(this.clock.elapsedTime * 2.2) * 0.25;

    // Phase 3: Colossal Crimson Ember Lion Shalem actively orbits & strikes Astaroth every 3.0s!
    if (this.isShalemLionActive && this.shalemLionGroup && !this.astarothEncounter.isDefeated) {
      const orbitAngle = this.clock.elapsedTime * 1.6;
      const orbitRadius = 3.8;
      this.shalemLionGroup.position.set(
        aPos.x + Math.cos(orbitAngle) * orbitRadius,
        astarothBaseY + 0.15 + Math.abs(Math.sin(this.clock.elapsedTime * 5.2)) * 0.35,
        aPos.z + Math.sin(orbitAngle) * orbitRadius
      );
      this.shalemLionGroup.lookAt(aPos.x, astarothBaseY + 1.5, aPos.z);

      this.shalemLionAttackTimer += delta;
      if (this.shalemLionAttackTimer >= 3.0) {
        this.shalemLionAttackTimer = 0;
        const hit = this.astarothEncounter.takeDamage(45, true);
        this.visualDesigns.spawnVfxBillboard(
          this.scene,
          aPos.clone().add(new THREE.Vector3(0, 1.8, 0)),
          2.8,
          2.8,
          '/assets/vfx/fx_slash_gold.png',
          4,
          20
        );
        this.audio.playCombatHit(true);
        this.spawnFloatingText(aPos, `🦁 ¡SHALEM LEÓN DE BRASAS! -${hit.actualDamage}`, '#ff7722');
        if (this.astarothHpBarFill) {
          this.astarothHpBarFill.style.width = `${Math.max(0, (this.astarothEncounter.health / this.astarothEncounter.maxHealth) * 100)}%`;
        }
        if (hit.defeated) {
          this.handleAstarothDefeat();
          return;
        }
        this.updateHUD();
      }
    }

    if (this.astarothEncounter.state === 'COSMIC_DAWN') {
      if (pPos.z <= -382) {
        this.astarothEncounter.setState('CHASE');
        this.audio.playAstralDistortion?.();
        this.audio.playSfx('warning');
        this.spawnFloatingText(aPos, '🌌 ¡ASTAROTH: EL SOL DEL ABISMO HA DESPERTADO!', '#ff2288');
        this.setDialogueToast(
          'Astaroth: Padre de las Cenizas',
          '«Soy el Padre de las Cenizas, la noche eterna antes del primer alba. Vuestra carne arderá en el Sol del Abismo.»',
          '/assets/icons/icon_crypt_key.png',
          '#ff2288'
        );
      }
      return;
    }

    if (this.astarothEncounter.state === 'CHASE') {
      if (this.astarothWarningMesh) this.astarothWarningMesh.visible = false;

      if (distToPlayer > 3.8) {
        toPlayer.normalize();
        aPos.add(toPlayer.multiplyScalar(2.0 * delta));
        aPos.x = THREE.MathUtils.clamp(aPos.x, -7.5, 7.5);
        aPos.z = THREE.MathUtils.clamp(aPos.z, -412, -372);
      } else {
        const roll = Math.random();
        const isMeteor = roll < 0.5;
        this.astarothEncounter.setState(isMeteor ? 'METEOR_STORM' : 'BLACK_SUN_BURST');
        this.astarothTimer = 0.75;
        if (this.astarothWarningMesh) this.astarothWarningMesh.visible = true;
        if (isMeteor) {
          this.combatVfx?.spawnMeteorVolley(pPos, 3, 3.4, 'black_sun');
        } else {
          this.combatVfx?.spawnGroundTelegraph(aPos, 4.6, this.astarothTimer, 'black_sun');
        }
        this.audio.playSfx('warning');
      }
    } else if (this.astarothEncounter.state === 'METEOR_STORM' || this.astarothEncounter.state === 'BLACK_SUN_BURST') {
      this.astarothTimer -= delta;
      if (this.astarothWarningMesh) {
        this.astarothWarningMesh.rotation.y += delta * 6;
        this.astarothWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;
      }

      if (this.astarothTimer <= 0) {
        if (this.astarothWarningMesh) this.astarothWarningMesh.visible = false;
        const isBlackSun = this.astarothEncounter.state === 'BLACK_SUN_BURST';
        this.combatVfx?.spawnShockwaveRing(aPos, 0.6, isBlackSun ? 5.6 : 4.0, 0.55, 0xff2288, true);
        this.combatVfx?.spawnParticleBurst(aPos, 24, 'black_sun', { useShards: true, speed: 7.2, upwardBoost: 5.0 });
        this.triggerScreenShake(0.65);
        const attackRes = this.astarothEncounter.evaluateAttack(distToPlayer, this.playerStats.isDodging, isBlackSun);

        if (attackRes.hit) {
          const parryWindow = 280 + this.inventory.getParryBonusMs();
          const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
          if (isParry) {
            this.audio.playSfx('parry');
            this.triggerHolyFlash(1.0);
            this.chronicle.recordPerfectParry();
            this.combatVfx?.spawnParryOrCritFlash(pPos, 'parry');
            this.astarothEncounter.setState('STUNNED');
            this.astarothTimer = 2.0 * this.getStaggerMultiplier();
            this.spawnFloatingText(pPos, '⚡ ¡PARRY CÓSMICO PERFECTO!', '#88ffff');
            this.spawnFloatingText(aPos, '⚡ ¡SOL DEL ABISMO QUEBRADO! [E] ¡REMATAR!', '#ffd700');
            this.updateHUD();
            return;
          } else if (this.playerStats.isGuarding) {
            const blockedDmg = Math.round(attackRes.damage * 0.5);
            this.playerStats.health = Math.max(0, this.playerStats.health - blockedDmg);
            this.playerStats.posture = Math.max(0, this.playerStats.posture - 35);
            this.audio.playShieldCrush();
            this.spawnFloatingText(pPos, `-${blockedDmg} (¡BLOQUEO CÓSMICO!)`, '#ffd700');
          } else {
            const dmg = this.calculateIncomingDamage(attackRes.damage, 10);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.triggerDamageVignette(0.75);
            this.audio.playCombatHit(true);
            this.spawnFloatingText(pPos, `-${dmg} (${isBlackSun ? 'COLAPSO DEL SOL NEGRO' : 'TORMENTA DE METEOROS'})`, '#ff2288');

            if (this.playerStats.health <= 0) {
              this.handlePlayerDefeatAndRespawn();
              return;
            }
          }
        } else if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        }

        this.astarothEncounter.setState('CHASE');
        this.updateHUD();
      }
    } else if (this.astarothEncounter.state === 'STUNNED') {
      this.astarothTimer -= delta;
      if (this.astarothTimer <= 0) {
        this.astarothEncounter.setState('CHASE');
      }
    }
  }

  public handleAstarothDefeat(): void {
    this.astarothEncounter.setState('DEAD');
    if (this.astarothWarningMesh) this.astarothWarningMesh.visible = false;
    this.audio.playCosmicChime?.();
    this.triggerHolyFlash(1.8);
    this.triggerScreenShake(1.0);
    this.combatVfx?.spawnBossDefeatCataclysm(this.astarothGroup.position, 'solar_gold');
    this.combatVfx?.spawnBossDefeatCataclysm(this.astarothGroup.position, 'black_sun');

    const reward = this.astarothEncounter.claimRewards(this.inventory, this.progression);
    if (reward.claimed) {
      this.chronicle.recordEnemyPurified(true);
      this.hasForgedAlbaGris = true;
      this.chronicle.unlock('alba_gris_forged');
      this.applyAlbaGrisSwordVisual();
      this.spawnFloatingText(
        this.astarothGroup.position,
        `👑 ¡ASTAROTH HA SIDO DESTRUIDO! (+${reward.expAwarded} EXP & EL PRIMER AMANECER)`,
        '#ffd700'
      );
      this.unlockAndAdvanceCanonChapter(20);

      this.showDialogueModal(
        '👑 ¡EL SOL DEL ABISMO HA CAÍDO! — CAPÍTULO XX COMPLETADO 👑',
        '«El Sol Negro de Astaroth se quiebra en un cataclismo de luz dorada. La gravedad invertida se disuelve devolviendo Albion a la calma. Acércate al Núcleo Purificado del Sol [E] —o pulsa [Y]— para regresar a la Colina del Viejo Roble y vivir el Epílogo Jugable del Primer Amanecer junto a Elowen, Khaterine, Padre Cedric y Shalem.»',
        '🌅 SIGUIENTE PASO: PULSA [E] EN EL NÚCLEO DEL SOL O [Y] PARA EL EPÍLOGO DEL PRIMER AMANECER 🌅'
      );
    }
    if (this.astarothHpBarContainer) {
      setTimeout(() => {
        if (this.astarothHpBarContainer) this.astarothHpBarContainer.style.display = 'none';
      }, 2500);
    }
    this.updateHUD();
  }

  // =========================================================================
  // PHASE 3: SHALEM COLOSSAL CRIMSON EMBER LION & FIRST DAWN PLAYABLE EPILOGUE
  // =========================================================================
  private createOrActivateShalemLion(): void {
    if (!this.shalemLionGroup) {
      const lion = new THREE.Group();
      lion.scale.setScalar(1.9);

      const obsidianFurMat = new THREE.MeshStandardMaterial({ color: 0x120916, roughness: 0.6, metalness: 0.25 });
      const emberCrimsonMat = new THREE.MeshBasicMaterial({ color: 0xff4411 });
      const emberGoldMat = new THREE.MeshBasicMaterial({ color: 0xffaa22 });
      const solarEyeMat = new THREE.MeshBasicMaterial({ color: 0xffdd44 });

      // Muscular leonine obsidian torso & chest
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 1.25), obsidianFurMat);
      torso.position.set(0, 0.72, 0);
      torso.castShadow = true;
      lion.add(torso);

      // Head & snout
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.52), obsidianFurMat);
      head.position.set(0, 0.96, 0.74);
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), solarEyeMat);
      eyeL.position.set(-0.14, 1.02, 0.99);
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), solarEyeMat);
      eyeR.position.set(0.14, 1.02, 0.99);
      lion.add(head, eyeL, eyeR);

      // Fiery Crimson & Gold Mane (12 radial ember spikes)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const spike = new THREE.Mesh(
          new THREE.ConeGeometry(0.12, 0.46, 5),
          i % 2 === 0 ? emberCrimsonMat : emberGoldMat
        );
        spike.position.set(Math.cos(a) * 0.34, 0.96 + Math.sin(a) * 0.34, 0.62);
        spike.rotation.z = a - Math.PI / 2;
        lion.add(spike);
      }

      // 4 Articulated Legs with Fiery Claws
      const legOffsets = [
        { x: -0.24, z: 0.42 },
        { x: 0.24, z: 0.42 },
        { x: -0.24, z: -0.42 },
        { x: 0.24, z: -0.42 }
      ];
      legOffsets.forEach(lo => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.2), obsidianFurMat);
        leg.position.set(lo.x, 0.34, lo.z);
        const claw = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.24), emberGoldMat);
        claw.position.set(lo.x, 0.05, lo.z + 0.04);
        lion.add(leg, claw);
      });

      // Tail with Black-Crimson Fire Plume
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.85, 6), obsidianFurMat);
      tail.position.set(0, 0.86, -0.82);
      tail.rotation.x = -0.75;
      const tailPlume = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 6), emberCrimsonMat);
      tailPlume.position.set(0, 1.15, -1.16);
      tailPlume.rotation.x = -0.6;
      lion.add(tail, tailPlume);

      const lionLight = new THREE.PointLight(0xff4400, 4.5, 12);
      lionLight.position.set(0, 1.1, 0.5);
      lion.add(lionLight);

      this.shalemLionGroup = lion;
      this.scene.add(this.shalemLionGroup);
    }

    this.shalemLionGroup.visible = true;
    this.shalemLionGroup.position.set(2.5, 2.0, -392);
    this.isShalemLionActive = true;
    this.shalemLionAttackTimer = 1.6;
    this.triggerCinematicCameraBeat('shalem_lion_awaken', this.shalemLionGroup.position);
    this.audio.playBossPhaseChangeSound?.();
    this.spawnFloatingText(this.shalemLionGroup.position, '🦁 ¡SHALEM: EL LEÓN DE BRASAS CARMESÍES DESPIERTA!', '#ff6622');
  }

  public triggerFirstDawnPlayableEpilogue(): void {
    // 1. Return to Oakhaven Surface & teleport onto Old Oak Hill (+2.2m)
    this.dungeonAreaManager.exitToSurface();
    this.oakhavenNarrativePhase = 'FIRST_DAWN_EPILOGUE';
    this.canonChapterManager.unlockChapter(20);
    this.currentCanonChapterId = 20;

    // 2. Hide all Boss HUDs & Oakhaven Enemies
    [
      this.inquisitorHpBarContainer,
      this.rootProwlerHpBarContainer,
      this.crucibleHpBarContainer,
      this.vaneHpBarContainer,
      this.malphasHpBarContainer,
      this.astarothHpBarContainer,
      this.enemyHpBarContainer,
      this.cultistHpBarContainer,
      this.zealotHpBarContainer,
      this.skeletonHpBarContainer,
      this.morwennaHpBarContainer,
      this.actEnemyHpBarContainer
    ].forEach(hud => {
      if (hud) hud.style.display = 'none';
    });

    if (this.enemyGroup) this.enemyGroup.visible = false;
    if (this.cultistGroup) this.cultistGroup.visible = false;
    if (this.zealotGroup) this.zealotGroup.visible = false;
    if (this.morwennaGroup) this.morwennaGroup.visible = false;
    this.enemyState = 'DEAD';
    this.cultistState = 'DEAD';
    this.zealotState = 'DEAD';
    this.morwennaState = 'DEAD';
    if (this.shalemLionGroup) this.shalemLionGroup.visible = false;
    this.isShalemLionActive = false;

    // 3. Golden-Rose First Dawn Atmosphere & Warm Sunrise Lighting
    this.scene.background = new THREE.Color(0x4a3252);
    this.scene.fog = new THREE.FogExp2(0x583c5e, 0.008);
    if (this.ambientLightRef) {
      this.ambientLightRef.color.setHex(0xffe0b2);
      this.ambientLightRef.intensity = 3.2;
    }
    if (this.hemiLightRef) {
      this.hemiLightRef.color.setHex(0xfff0d4);
      this.hemiLightRef.groundColor.setHex(0x6b4b73);
    }
    if (this.moonLightRef) {
      this.moonLightRef.color.setHex(0xffdd88);
      this.moonLightRef.intensity = 3.5;
    }
    if (this.oakHillSunbeamMesh) {
      (this.oakHillSunbeamMesh.material as THREE.MeshBasicMaterial).color.setHex(0xffe899);
    }

    // 4. Gather all companions under the Old Oak (+2.2m)
    if (this.elowenGroup) {
      this.elowenGroup.visible = true;
      this.elowenGroup.position.set(9.6, 2.2, 5.0);
      this.elowenGroup.rotation.y = -Math.PI / 2;
    }
    if (this.khaterineGroup) {
      this.khaterineGroup.visible = this.activeHero === 'thomas';
      this.khaterineGroup.position.set(9.2, 2.2, 3.8);
      this.khaterineGroup.rotation.y = -Math.PI / 3;
    }
    if (this.thomasNpcGroup) {
      this.thomasNpcGroup.visible = this.activeHero === 'khaterine';
      this.thomasNpcGroup.position.set(9.2, 2.2, 3.8);
      this.thomasNpcGroup.rotation.y = -Math.PI / 3;
    }
    if (this.cedricGroup) {
      this.cedricGroup.visible = true;
      this.cedricGroup.position.set(8.2, 2.2, 6.2);
      this.cedricGroup.rotation.y = -Math.PI / 4;
    }
    if (this.shalemGroup) {
      this.shalemGroup.visible = true;
      this.shalemGroup.position.set(9.5, 2.2, 4.5);
      const existingAura = this.shalemGroup.getObjectByName('shalem_epilogue_aura');
      if (!existingAura) {
        const epilogueAura = new THREE.PointLight(0xffdd77, 2.4, 5.5);
        epilogueAura.name = 'shalem_epilogue_aura';
        epilogueAura.position.set(0, 0.7, 0);
        this.shalemGroup.add(epilogueAura);
      }
    }

    // 5. Sprout 16 White Dawn Flowers across Old Oak Hill
    if (!this.epilogueFlowersGroup) {
      this.epilogueFlowersGroup = new THREE.Group();
      const petalMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffe499,
        emissiveIntensity: 0.7,
        roughness: 0.3
      });
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x3e7a48, roughness: 0.85 });
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        const radius = 1.4 + (i % 3) * 0.85;
        const fx = 10.2 + Math.cos(angle) * radius;
        const fz = 5.0 + Math.sin(angle) * radius;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 5), stemMat);
        stem.position.set(fx, 2.31, fz);
        const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), petalMat);
        blossom.position.set(fx, 2.44, fz);
        this.epilogueFlowersGroup.add(stem, blossom);
      }
      this.scene.add(this.epilogueFlowersGroup);
    }
    this.epilogueFlowersGroup.visible = true;

    // 6. Restore full peace vitals & place hero on Old Oak Hill facing Elowen and the glowing Oak
    this.playerStats.health = this.playerStats.maxHealth;
    this.playerStats.posture = this.playerStats.maxPosture;
    const thomasHero = this.party.getHero('thomas');
    thomasHero.health = this.playerStats.maxHealth;
    thomasHero.posture = this.playerStats.maxPosture;
    const khaterineHero = this.party.getHero('khaterine');
    khaterineHero.health = this.playerStats.maxHealth;
    khaterineHero.posture = this.playerStats.maxPosture;
    this.setPlayerPosition(8.6, 2.2, 5.0);
    this.playerGroup.rotation.y = -Math.PI / 2;
    this.cameraYaw = -Math.PI / 2;
    this.targetCameraYaw = -Math.PI / 2;
    this.triggerCinematicCameraBeat('first_dawn_epilogue', new THREE.Vector3(9.6, 2.2, 5.0));
    this.audio.playCosmicChime?.();
    this.triggerHolyFlash(1.1);
    this.spawnFloatingText(this.playerGroup.position, '🌅 ¡EL PRIMER AMANECER DE OAKHAVEN!', '#ffd700');

    // 7. Canonical Chapter XX Epilogue Modal with Final Chronicle Rank
    this.chronicle.unlock('first_dawn_champion');
    const finalRank = this.chronicle.computeRank();
    this.showDialogueModal(
      '🌅 EPÍLOGO CANÓNICO — EL PRIMER AMANECER EN LA COLINA DEL VIEJO ROBLE 🌅',
      '«Por primera vez en dieciocho años, la niebla de ceniza se abre sobre el valle de Oakhaven y un sol cálido tiñe de oro las hojas del Viejo Roble. Shalem ronronea hecho un ovillo sobre la piedra musgosa, libre al fin de las cadenas del Abismo. Elowen apoya su frente sobre el hombro de Thomas mientras Khaterine contempla el horizonte en paz: "Ya no somos hijos de la noche ni del temor, Thomas. Somos la oscuridad que eligió amar."»',
      `👑 OBRA COMPLETA (20/20 CAPÍTULOS) · RANGO FINAL ${finalRank.grade}: ${finalRank.title.toUpperCase()} (${finalRank.unlockedCount}/${finalRank.totalCount} HAZAÑAS · PULSA [ESC] PARA VER TU CRÓNICA) 👑`
    );
    this.syncDynamicSoundscape();
    this.updateHUD();
  }

  // =========================================================================
  // SEQUENTIAL 3D CAMPAIGN DIRECTOR (WAYPOINT BEACON, PORTALS, PROLOGUE & CHAPTER BANNERS)
  // =========================================================================
  private createStoryWaypointBeacon(): void {
    this.storyBeaconGroup = new THREE.Group();

    this.storyBeaconBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.34, 5.6, 12, 1, true), this.storyBeaconBeamMat);
    beam.position.y = 2.8;
    this.storyBeaconGroup.add(beam);

    this.storyBeaconDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff2aa })
    );
    this.storyBeaconDiamond.position.y = 2.55;
    this.storyBeaconGroup.add(this.storyBeaconDiamond);

    this.storyBeaconRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide
    });
    const groundRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 24), this.storyBeaconRingMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.06;
    this.storyBeaconGroup.add(groundRing);

    this.storyBeaconLight = new THREE.PointLight(0xffd700, 1.8, 7.5);
    this.storyBeaconLight.position.y = 2.1;
    this.storyBeaconGroup.add(this.storyBeaconLight);

    this.scene.add(this.storyBeaconGroup);
  }

  private createActTransitionPortals(): void {
    const stonePillarMat = new THREE.MeshStandardMaterial({ color: 0x2c2438, roughness: 0.85, metalness: 0.2 });

    const configs: Array<{
      area: DungeonArea;
      x: number;
      y: number;
      z: number;
      lockedColor: number;
      openColor: number;
      isUnlocked: () => boolean;
    }> = [
      {
        area: 'black_willow_forest',
        x: 0,
        y: 0,
        z: -169.5,
        lockedColor: 0x664422,
        openColor: 0xffaa44,
        isUnlocked: () => this.rootProwlerEncounter.isDefeated
      },
      {
        area: 'belltower_summit',
        x: 0,
        y: 0,
        z: -217.5,
        lockedColor: 0x552211,
        openColor: 0xffd700,
        isUnlocked: () => this.crucibleGuardianEncounter.isDefeated
      },
      {
        area: 'great_stone_bridge',
        x: 0,
        y: 0,
        z: -276.5,
        lockedColor: 0x443311,
        openColor: 0xcc66ff,
        isUnlocked: () => this.captainVaneEncounter.isDefeated
      },
      {
        area: 'londinium_citadel',
        x: 0,
        y: 1.0,
        z: -336.5,
        lockedColor: 0x3b124d,
        openColor: 0xff33aa,
        isUnlocked: () => this.rexMalphasEncounter.isDefeated
      }
    ];

    configs.forEach(cfg => {
      const portalGroup = new THREE.Group();
      portalGroup.position.set(cfg.x, cfg.y, cfg.z);

      const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 0.45), stonePillarMat);
      pillarL.position.set(-1.95, 1.9, 0);
      const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 0.45), stonePillarMat);
      pillarR.position.set(1.95, 1.9, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.42, 0.55), stonePillarMat);
      lintel.position.set(0, 3.9, 0);

      const ringMat = new THREE.MeshBasicMaterial({
        color: cfg.lockedColor,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.08, 10, 28), ringMat);
      ring.position.set(0, 2.0, 0);

      const light = new THREE.PointLight(cfg.openColor, 1.4, 10);
      light.position.set(0, 2.2, 0.5);

      portalGroup.add(pillarL, pillarR, lintel, ring, light);
      this.scene.add(portalGroup);

      this.actTransitionPortals.push({
        area: cfg.area,
        ring,
        ringMat,
        light,
        isUnlocked: cfg.isUnlocked
      });
    });
  }

  // =========================================================================
  // ACTS II, IV & V SECONDARY ENEMIES, COMPANION LORE ANCHORS & CINEMATIC CAMERA
  // =========================================================================
  private createActSecondaryEnemies3D(): void {
    const metalBump = GothicMaterialLibrary3D.getSurfaceTexture('forged_metal', 1, 1);
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xc5ccd6,
      metalness: 0.9,
      roughness: 0.25,
      ...(metalBump ? { bumpMap: metalBump, bumpScale: 0.04 } : {})
    });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.85 });

    for (const spec of ACT_SECONDARY_ENEMY_SPECS_3D) {
      const group = new THREE.Group();
      group.position.set(spec.spawnPos.x, spec.spawnPos.y, spec.spawnPos.z);

      const rig = new GothicArticulatedRig3D(spec.archetype);
      rig.nodes.root.rotation.y = Math.PI;

      // Mount custom weapon in articulated right hand socket
      const weapon = new THREE.Group();
      const glowMat = new THREE.MeshBasicMaterial({ color: spec.accentColorHex });
      if (spec.weaponKind === 'flail' || spec.weaponKind === 'censer') {
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), steelMat);
        chain.position.y = 0.35;
        const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
        head.position.y = 0.78;
        weapon.add(chain, head);
      } else if (spec.weaponKind === 'halberd') {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.85, 6), shaftMat);
        pole.position.y = 0.7;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 5), steelMat);
        tip.position.y = 1.68;
        weapon.add(pole, tip);
      } else {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.35, 0.04), spec.weaponKind === 'void_claymore' ? glowMat : steelMat);
        blade.position.y = 0.65;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.06), glowMat);
        guard.position.y = 0.02;
        weapon.add(blade, guard);
      }
      weapon.rotation.x = Math.PI / 6;
      rig.nodes.weaponSocketR.add(weapon);
      group.add(rig.nodes.root);

      const accentLight = new THREE.PointLight(spec.accentColorHex, 1.5, 6);
      accentLight.position.set(0, 1.5, 0.2);
      group.add(accentLight);

      const warningMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.65, 1.45, 20),
        new THREE.MeshBasicMaterial({ color: spec.accentColorHex, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
      );
      warningMesh.rotation.x = -Math.PI / 2;
      warningMesh.position.y = 0.05;
      warningMesh.visible = false;
      warningMesh.name = 'WarningMesh';
      group.add(warningMesh);

      this.scene.add(group);
      this.actEnemies.push({
        spec,
        group,
        rig,
        warningMesh,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        state: 'PATROL',
        timer: 1.2
      });
    }
  }

  private createActCompanionAnchors3D(): void {
    for (const spec of ACT_COMPANION_ANCHORS_3D) {
      const group = new THREE.Group();
      group.position.set(spec.position.x, spec.position.y, spec.position.z);

      if (spec.roleArchetype === 'shalem') {
        const furMat = new THREE.MeshStandardMaterial({ color: 0x150d1d, roughness: 0.7 });
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd700 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.5), furMat);
        body.position.y = 0.22;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), furMat);
        head.position.set(0, 0.36, 0.24);
        const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), eyeMat);
        eyeL.position.set(-0.05, 0.38, 0.37);
        const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), eyeMat);
        eyeR.position.set(0.05, 0.38, 0.37);
        group.add(body, head, eyeL, eyeR);
      } else if (spec.roleArchetype === 'elowen') {
        const clothBump = GothicMaterialLibrary3D.getSurfaceTexture('woven_cloth');
        const dressMat = new THREE.MeshStandardMaterial({
          color: 0x26395e,
          emissive: 0x182b4a,
          emissiveIntensity: 0.45,
          roughness: 0.65,
          ...(clothBump ? { bumpMap: clothBump, bumpScale: 0.03 } : {})
        });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2dac4, roughness: 0.5 });
        const haloMat = new THREE.MeshBasicMaterial({ color: 0x88eeff });
        const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.42, 1.35, 14), dressMat);
        robe.position.y = 0.68;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), skinMat);
        head.position.y = 1.52;
        const diadem = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 6, 16), haloMat);
        diadem.rotation.x = Math.PI / 2;
        diadem.position.y = 1.64;
        group.add(robe, head, diadem);
      } else {
        const rig = new GothicArticulatedRig3D(spec.roleArchetype === 'khaterine' ? 'khaterine' : 'thomas');
        rig.nodes.root.rotation.y = spec.position.x < 0 ? 0.55 : -0.55;
        group.add(rig.nodes.root);
      }

      const auraRing = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.72, 20),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.badgeColor).getHex(),
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide
        })
      );
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.y = 0.04;
      group.add(auraRing);

      const auraLight = new THREE.PointLight(new THREE.Color(spec.badgeColor).getHex(), 1.6, 5.5);
      auraLight.position.set(0, 1.4, 0.2);
      group.add(auraLight);

      this.scene.add(group);
      this.actCompanions.push({ spec, group });
    }
  }

  public triggerCinematicCameraBeat(beatId: CinematicBeatSpec3D['id'], focusTarget: THREE.Vector3): void {
    const spec = CINEMATIC_CAMERA_BEATS_3D[beatId];
    if (!spec) return;

    this.cinematicCam.active = true;
    this.cinematicCam.elapsed = 0;
    this.cinematicCam.duration = spec.durationSec;
    this.cinematicCam.focusPos.copy(focusTarget);
    this.cinematicCam.cameraOffset.set(spec.cameraOffset.x, spec.cameraOffset.y, spec.cameraOffset.z);
    this.cinematicCam.lookOffsetY = spec.lookOffsetY;

    if (this.cinematicTopBarEl) this.cinematicTopBarEl.style.height = '26px';
    if (this.cinematicBottomBarEl) this.cinematicBottomBarEl.style.height = '26px';
    if (this.cinematicCaptionEl) {
      this.cinematicCaptionEl.innerText = spec.caption;
      this.cinematicCaptionEl.style.opacity = '1';
    }
    this.hudCompactController.setCinematicActive(true);
    this.syncCompactHudUI();
  }

  private endCinematicCameraBeat(): void {
    this.cinematicCam.active = false;
    if (this.cinematicTopBarEl) this.cinematicTopBarEl.style.height = '0px';
    if (this.cinematicBottomBarEl) this.cinematicBottomBarEl.style.height = '0px';
    if (this.cinematicCaptionEl) this.cinematicCaptionEl.style.opacity = '0';
    this.hudCompactController.setCinematicActive(false);
    this.syncCompactHudUI();
  }

  private syncCompactHudUI(): void {
    if (!this.uiOverlay) return;
    const st = this.hudCompactController.state;
    const hideChrome = this.hudCompactController.shouldHidePeripheralChrome();
    const anchors = this.hudCompactController.computeBottomAnchors();

    if (this.compactMenuDrawerEl) {
      this.compactMenuDrawerEl.style.display = st.activeDrawer === 'menu' && !hideChrome ? 'flex' : 'none';
    }
    if (this.devDrawerEl) {
      this.devDrawerEl.style.display = st.activeDrawer === 'dev' && !hideChrome ? 'flex' : 'none';
    }

    const btnMenu = this.uiOverlay.querySelector('#btn-toggle-compact-menu') as HTMLButtonElement | null;
    if (btnMenu) {
      const open = st.activeDrawer === 'menu';
      btnMenu.style.background = open ? '#422061' : '#26143a';
      btnMenu.style.borderColor = open ? '#ffe680' : '#d4af37';
      btnMenu.innerText = open ? '✕ [X] MENÚ' : '☰ [X] MENÚ';
    }

    const btnDev = this.uiOverlay.querySelector('#btn-toggle-dev-drawer') as HTMLButtonElement | null;
    if (btnDev) {
      const open = st.activeDrawer === 'dev';
      btnDev.style.background = open ? '#1e3d2a' : '#161b26';
      btnDev.style.borderColor = open ? '#2ecc71' : '#4a5a75';
      btnDev.style.color = open ? '#a3ffc7' : '#a9bdd9';
    }

    const btnMin = this.uiOverlay.querySelector('#btn-toggle-minimal-hud') as HTMLButtonElement | null;
    if (btnMin) {
      btnMin.style.background = st.minimalHud ? '#36234d' : '#181124';
      btnMin.style.borderColor = st.minimalHud ? '#ffd700' : '#5a4375';
      btnMin.style.color = st.minimalHud ? '#ffd700' : '#c9b8df';
    }

    if (this.hudTopLeftEl) {
      this.hudTopLeftEl.style.opacity = hideChrome ? '0' : '1';
      this.hudTopLeftEl.style.pointerEvents = hideChrome ? 'none' : 'auto';
    }
    if (this.hudTopRightEl) {
      this.hudTopRightEl.style.opacity = hideChrome ? '0' : '1';
      this.hudTopRightEl.style.pointerEvents = hideChrome ? 'none' : 'auto';
    }

    const questTracker = this.uiOverlay.querySelector('#p3d-quest-tracker') as HTMLDivElement | null;
    const questObj = this.uiOverlay.querySelector('#p3d-quest-objective') as HTMLDivElement | null;
    const btnQuestCollapse = this.uiOverlay.querySelector('#btn-toggle-quest-collapse') as HTMLButtonElement | null;
    if (questTracker) {
      questTracker.style.display = st.minimalHud ? 'none' : 'block';
    }
    if (questObj) {
      questObj.style.display = st.questTrackerCollapsed ? 'none' : 'block';
    }
    if (btnQuestCollapse) {
      btnQuestCollapse.innerText = st.questTrackerCollapsed ? '▸' : '▾';
    }

    if (this.dialogueToastContainerEl) {
      const showToast = st.toastVisible && !hideChrome;
      this.dialogueToastContainerEl.style.opacity = showToast ? '1' : '0';
      this.dialogueToastContainerEl.style.pointerEvents = showToast ? 'auto' : 'none';
      this.dialogueToastContainerEl.style.transform = showToast
        ? 'translateX(-50%) translateY(0px)'
        : 'translateX(-50%) translateY(8px)';
    }

    if (this.sectorCompassEl) {
      const showCompass = !hideChrome && !st.minimalHud;
      this.sectorCompassEl.style.opacity = showCompass ? '1' : '0';
      this.sectorCompassEl.style.bottom = `${anchors.compassBottomPx}px`;
    }

    if (this.proximityBadgeEl) {
      this.proximityBadgeEl.style.bottom = `${anchors.proximityBadgeBottomPx}px`;
    }

    if (this.controlsBarEl) {
      const showControls = !hideChrome && !st.minimalHud;
      this.controlsBarEl.style.opacity = showControls ? '1' : '0';
    }

    if (this.minimapWrapEl) {
      const showMap = !hideChrome && !st.minimalHud;
      this.minimapWrapEl.style.opacity = showMap ? '1' : '0';
    }
  }

  private syncDynamicSoundscape(): void {
    const nextTrack = resolveDynamic3DSoundscape({
      currentArea: this.dungeonAreaManager.currentArea,
      narrativePhase: this.oakhavenNarrativePhase,
      morwennaActive: this.morwennaState !== 'DORMANT' && this.morwennaState !== 'DEAD',
      inquisitorActive: !this.inquisitorEncounter.isDefeated && this.inquisitorEncounter.state !== 'DORMANT',
      rootProwlerActive: !this.rootProwlerEncounter.isDefeated && this.rootProwlerEncounter.state !== 'PATROL',
      crucibleActive: !this.crucibleGuardianEncounter.isDefeated && this.crucibleGuardianEncounter.state !== 'DORMANT',
      vaneActive: !this.captainVaneEncounter.isDefeated && this.captainVaneEncounter.state !== 'GUARDING',
      malphasActive: !this.rexMalphasEncounter.isDefeated && this.rexMalphasEncounter.state !== 'ASTRAL_IDLE',
      astarothActive: !this.astarothEncounter.isDefeated && this.astarothEncounter.state !== 'COSMIC_DAWN'
    });

    if (nextTrack === this.activeSoundscapeTrack) {
      return;
    }

    this.activeSoundscapeTrack = nextTrack;
    this.audio.playBgm(nextTrack);

    const spec = ACT_SOUNDSCAPE_CATALOG[nextTrack];
    if (this.soundscapeTitleEl) {
      this.soundscapeTitleEl.innerText = `🎼 ${spec.displayLabel}`;
      this.soundscapeTitleEl.style.color = spec.isBoss ? '#ff99aa' : '#ffd700';
    }
    if (this.soundscapeAtmosEl) {
      this.soundscapeAtmosEl.innerText = spec.atmosphereTag;
    }
  }

  private triggerPerfectDodge(): void {
    const activated = this.combatFlow.triggerPerfectDodge();
    this.audio.playSfx('dodge');
    if (!activated) {
      this.spawnFloatingText(this.playerGroup.position, '⚡ ¡ESQUIVADO!', '#00e5ff');
      return;
    }

    // Reward posture recovery + shadow-time VFX pulse + slow-mo counter window
    this.chronicle.recordPerfectDodge();
    this.playerStats.posture = Math.min(this.playerStats.maxPosture, this.playerStats.posture + 15);
    this.audio.playHolyFlash?.();
    this.combatVfx?.spawnPerfectDodgePulse(this.playerGroup.position);
    this.spawnFloatingText(
      this.playerGroup.position,
      '⚡ ¡ESQUIVA PERFECTA! CÁMARA LENTA · CONTRAATAQUE +50%',
      '#00eeff'
    );
    this.syncCombatFlowUI();
    this.updateHUD();
  }

  private syncCombatFlowUI(): void {
    const isSlowMo = this.combatFlow.isSlowMoActive;
    if (this.slowMoVignetteEl) {
      this.slowMoVignetteEl.style.opacity = isSlowMo ? '1' : '0';
    }
    if (this.combatFlowBadgeEl) {
      if (this.combatFlow.isCounterReady) {
        this.combatFlowBadgeEl.style.display = 'block';
        this.combatFlowBadgeEl.style.borderColor = '#00eeff';
        this.combatFlowBadgeEl.style.color = '#88ffff';
        this.combatFlowBadgeEl.innerText = `⚡ CONTRAATAQUE PERFECTO (+50% DAÑO) · ${this.combatFlow.counterRemainingSec.toFixed(1)}s`;
      } else if (this.combatFlow.activeComboStep > 0 && this.activeHero === 'thomas') {
        const spec = THOMAS_COMBO_SPECS_3D[this.combatFlow.activeComboStep as ThomasComboStep3D];
        this.combatFlowBadgeEl.style.display = 'block';
        this.combatFlowBadgeEl.style.borderColor = spec.step === 3 ? '#ff5522' : '#d4af37';
        this.combatFlowBadgeEl.style.color = spec.step === 3 ? '#ffaa66' : '#ffd700';
        this.combatFlowBadgeEl.innerText = `⚔ COMBO ${spec.step}/3 · ${spec.label} (x${spec.damageMultiplier.toFixed(2)})`;
      } else {
        this.combatFlowBadgeEl.style.display = 'none';
      }
    }
  }

  public togglePauseModal(initialTab?: 'controls' | 'chronicle'): void {
    if (!this.pauseModalEl) return;
    if (initialTab && this.isPaused && this.pauseActiveTab !== initialTab) {
      this.pauseActiveTab = initialTab;
      this.renderPauseModalState();
      return;
    }

    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      if (initialTab) this.pauseActiveTab = initialTab;
      this.releaseAllInputs();
      this.pauseModalEl.style.display = 'block';
      this.renderPauseModalState();
      this.audio.playSfx('menu_select');
    } else {
      this.pauseModalEl.style.display = 'none';
      this.audio.playSfx('menu_select');
    }
  }

  private renderPauseModalState(): void {
    if (!this.pauseModalEl) return;
    const controlsPane = this.pauseModalEl.querySelector('#p3d-pause-pane-controls') as HTMLDivElement | null;
    const chroniclePane = this.pauseModalEl.querySelector('#p3d-pause-pane-chronicle') as HTMLDivElement | null;
    const tabControls = this.pauseModalEl.querySelector('#p3d-pause-tab-controls') as HTMLButtonElement | null;
    const tabChronicle = this.pauseModalEl.querySelector('#p3d-pause-tab-chronicle') as HTMLButtonElement | null;

    const showingChronicle = this.pauseActiveTab === 'chronicle';
    if (controlsPane) controlsPane.style.display = showingChronicle ? 'none' : 'block';
    if (chroniclePane) chroniclePane.style.display = showingChronicle ? 'block' : 'none';

    if (tabControls) {
      tabControls.style.background = !showingChronicle ? '#3b2812' : '#1a162b';
      tabControls.style.color = !showingChronicle ? '#ffd7aa' : '#dcd0ea';
      tabControls.style.borderColor = !showingChronicle ? '#d49a37' : '#5a3d78';
    }
    if (tabChronicle) {
      const rank = this.chronicle.computeRank();
      tabChronicle.innerText = `🏆 CRÓNICA & HAZAÑAS (${rank.unlockedCount}/${rank.totalCount})`;
      tabChronicle.style.background = showingChronicle ? '#3b2812' : '#1a162b';
      tabChronicle.style.color = showingChronicle ? '#ffd7aa' : '#dcd0ea';
      tabChronicle.style.borderColor = showingChronicle ? '#d49a37' : '#5a3d78';
    }

    const volSlider = this.pauseModalEl.querySelector('#p3d-volume-slider') as HTMLInputElement | null;
    const volLabel = this.pauseModalEl.querySelector('#p3d-volume-val') as HTMLSpanElement | null;
    const curVol = Math.round(this.audio.getMasterVolume() * 100);
    if (volSlider) volSlider.value = String(curVol);
    if (volLabel) volLabel.innerText = `${curVol}%`;

    const musSlider = this.pauseModalEl.querySelector('#p3d-music-slider') as HTMLInputElement | null;
    const musLabel = this.pauseModalEl.querySelector('#p3d-music-val') as HTMLSpanElement | null;
    const curMus = Math.round(this.audio.getMusicVolume() * 100);
    if (musSlider) musSlider.value = String(curMus);
    if (musLabel) musLabel.innerText = `${curMus}%`;

    const sfxSlider = this.pauseModalEl.querySelector('#p3d-sfx-slider') as HTMLInputElement | null;
    const sfxLabel = this.pauseModalEl.querySelector('#p3d-sfx-val') as HTMLSpanElement | null;
    const curSfx = Math.round(this.audio.getSfxVolume() * 100);
    if (sfxSlider) sfxSlider.value = String(curSfx);
    if (sfxLabel) sfxLabel.innerText = `${curSfx}%`;

    const ambSlider = this.pauseModalEl.querySelector('#p3d-ambient-slider') as HTMLInputElement | null;
    const ambLabel = this.pauseModalEl.querySelector('#p3d-ambient-val') as HTMLSpanElement | null;
    const curAmb = Math.round(this.audio.getAmbientVolume() * 100);
    if (ambSlider) ambSlider.value = String(curAmb);
    if (ambLabel) ambLabel.innerText = `${curAmb}%`;

    const nowPlayingEl = this.pauseModalEl.querySelector('#p3d-now-playing') as HTMLDivElement | null;
    if (nowPlayingEl) {
      const np = this.audio.getNowPlayingInfo();
      nowPlayingEl.innerText = `♪ Ahora suena: «${np.title}» — ${np.composer}${np.isRealAudio ? ' (BSO Real)' : ''}`;
    }

    const sensSlider = this.pauseModalEl.querySelector('#p3d-camsens-slider') as HTMLInputElement | null;
    const sensLabel = this.pauseModalEl.querySelector('#p3d-camsens-val') as HTMLSpanElement | null;
    if (sensSlider) sensSlider.value = String(Math.round(this.cameraSensitivity * 100));
    if (sensLabel) sensLabel.innerText = `${this.cameraSensitivity.toFixed(1)}x`;

    if (showingChronicle) {
      this.renderChroniclePanel();
    }
  }

  private renderChroniclePanel(): void {
    if (!this.pauseModalEl) return;
    const summaryEl = this.pauseModalEl.querySelector('#p3d-chronicle-summary') as HTMLDivElement | null;
    const gridEl = this.pauseModalEl.querySelector('#p3d-chronicle-grid') as HTMLDivElement | null;
    const rank = this.chronicle.computeRank();
    const st = this.chronicle.getStats();
    const mins = Math.floor(st.playTimeSec / 60);
    const secs = Math.floor(st.playTimeSec % 60).toString().padStart(2, '0');

    if (summaryEl) {
      summaryEl.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div>
            <span style="color:#ffd700; font-weight:bold; font-size:9px;">RANGO ${rank.grade} · ${rank.title.toUpperCase()}</span>
            <div style="font-family:monospace; font-size:7px; color:#a3ffc7; margin-top:2px;">
              Hazañas: ${rank.unlockedCount}/${rank.totalCount} | Puntos: ${rank.score} | Tiempo: ${mins}:${secs}
            </div>
          </div>
          <div style="font-family:monospace; font-size:6.8px; color:#dcd0ea; text-align:right; line-height:1.4;">
            Parries: ${st.perfectParries} · Esquivas Perf.: ${st.perfectDodges}<br/>
            Combos III: ${st.comboFinishers} · Jefes: ${st.bossesPurified}
          </div>
        </div>
      `;
    }

    if (gridEl) {
      gridEl.innerHTML = CANONICAL_ACHIEVEMENTS.map(ach => {
        const unlocked = this.chronicle.isUnlocked(ach.id);
        return `
          <div style="background:${unlocked ? 'rgba(42, 28, 12, 0.85)' : 'rgba(18, 13, 28, 0.72)'}; border:1px solid ${unlocked ? '#d4af37' : '#3e2d54'}; border-radius:4px; padding:5px 7px; opacity:${unlocked ? '1' : '0.68'};">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:2px;">
              <span style="font-size:7.5px; font-weight:bold; color:${unlocked ? '#ffd700' : '#a99bb8'};">${ach.icon} ${ach.title}</span>
              <span style="font-family:monospace; font-size:6.2px; color:${unlocked ? '#88ffaa' : '#807094'};">${unlocked ? '✓ ' + ach.actLabel : ach.actLabel}</span>
            </div>
            <div style="font-family:monospace; font-size:6.4px; color:#dcd0ea; line-height:1.25;">${ach.description}</div>
          </div>
        `;
      }).join('');
    }
  }

  private showAchievementToast(spec: CanonicalAchievementSpec): void {
    if (!this.achievementToastEl) return;
    const titleEl = this.achievementToastEl.querySelector('#p3d-ach-title') as HTMLDivElement | null;
    const descEl = this.achievementToastEl.querySelector('#p3d-ach-desc') as HTMLDivElement | null;
    if (titleEl) titleEl.innerText = `🏆 ${spec.icon} ${spec.title.toUpperCase()}`;
    if (descEl) descEl.innerText = spec.description;
    this.achievementToastEl.style.opacity = '1';
    this.achievementToastEl.style.transform = 'translateY(0px)';
    this.achievementToastTimer = 4.2;
    this.audio.playCosmicChime?.();
  }

  private updateMiniRadar(): void {
    if (!this.minimapCanvasEl || !this.playerGroup) return;
    const ctx = this.minimapCanvasEl.getContext('2d');
    if (!ctx) return;

    const w = this.minimapCanvasEl.width;
    const h = this.minimapCanvasEl.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = cx - 4;
    const rangeMeters = 24;
    const scale = radius / rangeMeters;

    ctx.clearRect(0, 0, w, h);

    // Dark obsidian radar dial & subtle concentric rings
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 6, 18, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.52, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(155, 115, 200, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // North indicator
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, 10);

    const px = this.playerGroup.position.x;
    const pz = this.playerGroup.position.z;
    const area = this.dungeonAreaManager.currentArea;

    const drawBlip = (wx: number, wz: number, color: string, size: number, diamond = false): void => {
      let dx = (wx - px) * scale;
      let dz = (wz - pz) * scale;
      const dist = Math.hypot(dx, dz);
      const maxR = radius - 5;
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dz = (dz / dist) * maxR;
      }
      const bx = cx + dx;
      const by = cy + dz;
      ctx.fillStyle = color;
      ctx.beginPath();
      if (diamond) {
        ctx.moveTo(bx, by - size);
        ctx.lineTo(bx + size, by);
        ctx.lineTo(bx, by + size);
        ctx.lineTo(bx - size, by);
        ctx.closePath();
      } else {
        ctx.arc(bx, by, size, 0, Math.PI * 2);
      }
      ctx.fill();
    };

    // Active Campaign Objective Waypoint (pulsing gold)
    if (this.activeCampaignObjective?.waypoint && this.activeCampaignObjective.targetArea === area) {
      const pulse = 2.8 + Math.sin(this.clock.elapsedTime * 6) * 0.9;
      drawBlip(this.activeCampaignObjective.waypoint.x, this.activeCampaignObjective.waypoint.z, '#ffd700', pulse, true);
    }

    // Safe-Alcove Companions (cyan-lavender)
    for (const comp of this.actCompanions) {
      if (comp.spec.area === area) {
        drawBlip(comp.spec.position.x, comp.spec.position.z, '#88eeff', 2.5);
      }
    }

    // Active Secondary Enemies (orange-red)
    for (const enemy of this.actEnemies) {
      if (enemy.spec.area === area && enemy.state !== 'DEAD') {
        drawBlip(enemy.group.position.x, enemy.group.position.z, '#ff6644', 2.4);
      }
    }

    // Act Boss Blips (large crimson/magenta diamond)
    if (area === 'surface' && this.morwennaState !== 'DEAD' && this.morwennaGroup?.visible) {
      drawBlip(this.morwennaGroup.position.x, this.morwennaGroup.position.z, '#ff2244', 3.6, true);
    } else if (area === 'crypts_interior' && !this.inquisitorEncounter.isDefeated) {
      drawBlip(this.inquisitorGroup.position.x, this.inquisitorGroup.position.z, '#cc55ff', 3.6, true);
    } else if (area === 'black_willow_forest' && !this.rootProwlerEncounter.isDefeated) {
      drawBlip(this.rootProwlerGroup.position.x, this.rootProwlerGroup.position.z, '#bb44ff', 3.6, true);
    } else if (area === 'belltower_summit' && !this.crucibleGuardianEncounter.isDefeated) {
      drawBlip(this.crucibleGuardianGroup.position.x, this.crucibleGuardianGroup.position.z, '#ff7722', 3.6, true);
    } else if (area === 'great_stone_bridge' && !this.captainVaneEncounter.isDefeated) {
      drawBlip(this.captainVaneGroup.position.x, this.captainVaneGroup.position.z, '#ffd700', 3.6, true);
    } else if (area === 'londinium_citadel' && !this.rexMalphasEncounter.isDefeated) {
      drawBlip(this.rexMalphasGroup.position.x, this.rexMalphasGroup.position.z, '#cc44ff', 3.8, true);
    } else if (area === 'inverted_cathedral' && !this.astarothEncounter.isDefeated) {
      drawBlip(this.astarothGroup.position.x, this.astarothGroup.position.z, '#ff2288', 4.0, true);
    }

    // Center Hero Arrow oriented by playerGroup.rotation.y
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.playerGroup.rotation.y);
    ctx.fillStyle = '#a3ffc7';
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(3.2, 3.5);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-3.2, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private updateActSecondaryEnemies(delta: number): void {
    const area = this.dungeonAreaManager.currentArea;
    const pPos = this.playerGroup.position;
    let closestLiving: typeof this.actEnemies[number] | undefined;
    let closestDist = 14.0;

    for (const enemy of this.actEnemies) {
      if (enemy.spec.area !== area) continue;

      if (enemy.state === 'DEAD') {
        enemy.warningMesh.visible = false;
        enemy.group.position.y = computeWorldTerrainHeight(area, enemy.group.position.x, enemy.group.position.z) - 0.35;
        enemy.rig.update({
          delta, elapsedTime: this.clock.elapsedTime, planarSpeed: 0,
          isMoving: false, isDodging: false, isGuarding: false, isAttacking: false,
          isHeavyAttack: false, isArmed: true, isDefeated: true
        });
        continue;
      }

      const toPlayer = pPos.clone().sub(enemy.group.position);
      toPlayer.y = 0;
      const dist = toPlayer.length();
      if (dist < closestDist) {
        closestDist = dist;
        closestLiving = enemy;
      }

      if (!this.isGameplayActive()) continue;

      // Ground height sync (crucial for Act V floating marble steps!)
      const groundY = computeWorldTerrainHeight(area, enemy.group.position.x, enemy.group.position.z);
      enemy.group.position.y = THREE.MathUtils.lerp(enemy.group.position.y, groundY, 1 - Math.exp(-10 * delta));

      if (dist <= 11.5 && dist > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        enemy.group.rotation.y = THREE.MathUtils.lerp(enemy.group.rotation.y, targetAngle, 0.1);
      }

      let isMoving = false;
      let isAttacking = false;

      if (enemy.state === 'STUNNED') {
        enemy.warningMesh.visible = false;
        enemy.timer -= delta;
        if (enemy.timer <= 0) {
          enemy.state = 'CHASE';
        }
      } else if (enemy.state === 'PATROL') {
        enemy.warningMesh.visible = false;
        if (dist <= 8.0) {
          enemy.state = 'CHASE';
        }
      } else if (enemy.state === 'CHASE') {
        enemy.warningMesh.visible = false;
        if (dist > 2.25) {
          toPlayer.normalize();
          enemy.group.position.addScaledVector(toPlayer, enemy.spec.moveSpeed * delta);
          const bounds = this.dungeonAreaManager.getBounds();
          enemy.group.position.x = THREE.MathUtils.clamp(enemy.group.position.x, bounds.minX + 0.6, bounds.maxX - 0.6);
          enemy.group.position.z = THREE.MathUtils.clamp(enemy.group.position.z, bounds.minZ + 1.0, bounds.maxZ - 1.0);
          isMoving = true;
        } else {
          enemy.state = 'WINDUP';
          enemy.timer = 0.6;
          enemy.warningMesh.visible = true;
          this.audio.playSfx('warning');
        }
      } else if (enemy.state === 'WINDUP') {
        enemy.timer -= delta;
        enemy.warningMesh.rotation.z += delta * 6;
        enemy.warningMesh.visible = Math.floor(this.clock.elapsedTime * 18) % 2 === 0;
        isAttacking = true;

        if (enemy.timer <= 0) {
          enemy.warningMesh.visible = false;
          if (dist <= 2.75 && this.playerStats.isDodging) {
            this.triggerPerfectDodge();
            enemy.state = 'CHASE';
            continue;
          }
          if (dist <= 2.75 && !this.playerStats.isDodging) {
            const parryWindow = 280 + this.inventory.getParryBonusMs();
            const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
            if (isParry) {
              this.audio.playSfx('parry');
              this.triggerHolyFlash(0.6);
              this.chronicle.recordPerfectParry();
              enemy.state = 'STUNNED';
              enemy.timer = 2.0 * this.getStaggerMultiplier();
              this.spawnFloatingText(pPos, '⚡ ¡PARRY PERFECTO!', '#66ccff');
              this.spawnFloatingText(enemy.group.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
            } else {
              const dmg = this.calculateIncomingDamage(enemy.spec.attackDamage, Math.max(4, Math.round(enemy.spec.attackDamage * 0.35)));
              this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
              this.audio.playCombatHit(false);
              this.spawnFloatingText(pPos, `-${dmg} (${enemy.spec.name.toUpperCase()})`, '#ff6677');
              if (this.playerStats.health <= 0) {
                this.handlePlayerDefeatAndRespawn();
                return;
              }
              this.updateHUD();
              enemy.state = 'CHASE';
            }
          } else {
            if (this.playerStats.isDodging && dist <= 2.75) {
              this.spawnFloatingText(pPos, '⚡ ¡ESQUIVADO!', '#00e5ff');
            }
            enemy.state = 'CHASE';
          }
        }
      }

      enemy.rig.update({
        delta,
        elapsedTime: this.clock.elapsedTime,
        planarSpeed: isMoving ? enemy.spec.moveSpeed : 0,
        isMoving,
        isDodging: false,
        isGuarding: false,
        isAttacking,
        isHeavyAttack: false,
        isArmed: true,
        isDefeated: false
      });
    }

    // Update unified secondary enemy HUD bar (cleanly positioned below main boss HUD)
    if (this.actEnemyHpBarContainer && this.actEnemyHpBarTitle && this.actEnemyHpBarFill) {
      if (closestLiving) {
        this.actEnemyHpBarContainer.style.display = 'block';
        this.actEnemyHpBarTitle.innerText = `⚔ ${closestLiving.spec.name.toUpperCase()} ⚔`;
        this.actEnemyHpBarFill.style.width = `${Math.max(0, (closestLiving.hp / closestLiving.maxHp) * 100)}%`;
      } else {
        this.actEnemyHpBarContainer.style.display = 'none';
      }
    }
  }

  public interactWithActCompanion(): void {
    const anchor = this.activeCompanionAnchor;
    if (!anchor) return;
    this.audio.playSfx('menu_select');
    this.playerStats.posture = this.playerStats.maxPosture;
    this.showDialogueModal(
      anchor.title,
      anchor.greeting,
      '💬 ELIGE UNA PREGUNTA DE LORE CANÓNICO O PULSA [E / ESPACIO] PARA CONTINUAR',
      anchor.branches
    );
    this.updateHUD();
  }

  public unlockAndAdvanceCanonChapter(chapterId: number, announce: boolean = true): void {
    const clamped = Math.max(1, Math.min(20, Math.floor(chapterId)));
    const wasAlreadyUnlocked = this.canonChapterManager.isChapterUnlocked(clamped);
    this.canonChapterManager.unlockChapter(clamped);

    // Never regress active chapter backward when optional/earlier interactions are completed out of order!
    const isForwardOrCurrent = clamped >= this.currentCanonChapterId;
    if (isForwardOrCurrent) {
      this.canonChapterManager.selectChapter(clamped);
      this.currentCanonChapterId = clamped;
    }

    if (announce && isForwardOrCurrent && (!wasAlreadyUnlocked || !this.announcedChapterIds.has(clamped))) {
      this.showCinematicChapterBanner(clamped);
    }
  }

  public showCinematicChapterBanner(chapterId: number): void {
    const chapter = this.canonChapterManager.getChapter(chapterId);
    if (!chapter || !this.chapterBannerEl) return;

    this.announcedChapterIds.add(chapterId);
    const actEl = this.chapterBannerEl.querySelector('#p3d-chapter-banner-act') as HTMLDivElement | null;
    const titleEl = this.chapterBannerEl.querySelector('#p3d-chapter-banner-title') as HTMLDivElement | null;
    const subEl = this.chapterBannerEl.querySelector('#p3d-chapter-banner-sub') as HTMLDivElement | null;

    if (actEl) actEl.innerText = `✦ ${chapter.actTitle.toUpperCase()} · CAPÍTULO ${chapter.romanNumber} ✦`;
    if (titleEl) titleEl.innerText = chapter.title.toUpperCase();
    if (subEl) subEl.innerText = `📍 ${chapter.location}`;

    this.chapterBannerEl.style.opacity = '1';
    this.chapterBannerTimer = 4.2;
  }

  public openPrologueModal(startIndex: number = 0): void {
    if (!this.prologueModalEl) return;
    this.releaseAllInputs();
    this.prologueSlideIndex = Math.max(0, Math.min(CAMPAIGN_PROLOGUE_SLIDES.length - 1, startIndex));
    this.isPrologueOpen = true;
    this.prologueModalEl.style.display = 'block';
    this.renderPrologueSlide();
  }

  private renderPrologueSlide(): void {
    if (!this.prologueModalEl) return;
    const slide = CAMPAIGN_PROLOGUE_SLIDES[this.prologueSlideIndex];
    if (!slide) return;

    const headerEl = this.prologueModalEl.querySelector('#p3d-prologue-header') as HTMLDivElement | null;
    const subEl = this.prologueModalEl.querySelector('#p3d-prologue-subtitle') as HTMLDivElement | null;
    const imgEl = this.prologueModalEl.querySelector('#p3d-prologue-img') as HTMLImageElement | null;
    const bodyEl = this.prologueModalEl.querySelector('#p3d-prologue-body') as HTMLDivElement | null;
    const nextBtn = this.prologueModalEl.querySelector('#p3d-prologue-next') as HTMLButtonElement | null;

    this.prologueModalEl.style.borderColor = slide.accentColor;
    if (headerEl) {
      headerEl.innerText = slide.header;
      headerEl.style.color = slide.accentColor;
    }
    if (subEl) subEl.innerText = slide.subtitle;
    if (imgEl) imgEl.src = resolvePublicAssetUrl(slide.imageUrl);
    if (bodyEl) bodyEl.innerText = slide.body;
    if (nextBtn) {
      nextBtn.innerText =
        this.prologueSlideIndex < CAMPAIGN_PROLOGUE_SLIDES.length - 1
          ? 'SIGUIENTE [E / ESPACIO] ▸'
          : '⚔️ COMENZAR CAPÍTULO I [E / ESPACIO]';
    }
  }

  public advancePrologueSlide(): void {
    if (!this.isPrologueOpen) return;
    this.audio.playSfx('menu_select');
    if (this.prologueSlideIndex < CAMPAIGN_PROLOGUE_SLIDES.length - 1) {
      this.prologueSlideIndex++;
      this.renderPrologueSlide();
    } else {
      this.closePrologueModal();
    }
  }

  public closePrologueModal(): void {
    if (!this.isPrologueOpen) return;
    this.isPrologueOpen = false;
    if (this.prologueModalEl) {
      this.prologueModalEl.style.display = 'none';
    }
    this.showCinematicChapterBanner(this.currentCanonChapterId);
  }

  public resetAndStartNew3DCampaign(): void {
    GameSaveManager.clearSave();
    if (this.isCompendiumOpen) {
      this.toggleCompendiumModal();
    }
    this.canonChapterManager = new CanonChapterManager(1);
    this.currentCanonChapterId = 1;
    this.announcedChapterIds.clear();
    this.hasHealedGedeon = false;
    this.hasHealedMarta = false;
    this.hasTalkedToCedric3D = false;
    this.hasTalkedToElowen3D = false;
    this.hasTalkedToKhaterine3D = false;
    this.hasTalkedToThomas3D = false;
    this.hasDeliveredBirdOnOakHill = false;
    this.hasVisitedApothecary3D = false;
    this.hasInspectedBurnedBarn = false;
    this.hasCollectedWillowBird = false;
    this.hasTriggeredCrucibleGearJam = false;
    this.hasFreedRefugees = false;
    this.destroyedNarcoticBraziersCount = 0;
    this.shatteredGuiltMirrors = 0;
    this.hasClearedMirrorGallery = false;
    this.hasTriggeredTriHeroSynergy = false;
    this.hasForgedAlbaGris = false;
    this.isShalemLionActive = false;
    this.cemeteryGateOpen = false;
    this.combatFlow.reset();
    this.currentComboStep3D = 0;
    this.endCinematicCameraBeat();

    // Reset all 7 Boss Encounters & Surface/Act Enemies cleanly for a spotless New Campaign
    this.morwennaEncounter = new MorwennaEncounter();
    this.morwennaHealth = this.morwennaEncounter.maxHealth;
    this.morwennaMaxHealth = this.morwennaEncounter.maxHealth;
    this.morwennaPhase = 1;
    this.morwennaState = 'DORMANT';
    if (this.morwennaGroup) {
      this.morwennaGroup.visible = true;
      this.morwennaGroup.position.set(0, 0, -18.5);
      this.morwennaGroup.rotation.set(0, 0, 0);
    }
    if (this.morwennaFlameWingsGroup) this.morwennaFlameWingsGroup.visible = false;
    if (this.morwennaFlameSwordMesh) this.morwennaFlameSwordMesh.visible = false;
    if (this.morwennaThornHaloMesh) this.morwennaThornHaloMesh.visible = false;

    this.enemyHealth = this.enemyMaxHealth;
    this.enemyState = 'PATROL';
    if (this.enemyGroup) {
      this.enemyGroup.visible = true;
      this.enemyGroup.position.set(-1.5, 0, -4.5);
    }
    this.cultistHealth = this.cultistMaxHealth;
    this.cultistState = 'PATROL';
    if (this.cultistGroup) {
      this.cultistGroup.visible = true;
      this.cultistGroup.position.set(2.2, 0, -9.5);
    }
    this.zealotHealth = this.zealotMaxHealth;
    this.zealotState = 'PATROL';
    if (this.zealotGroup) {
      this.zealotGroup.visible = true;
      this.zealotGroup.position.set(-2.2, 0, -13.5);
    }

    this.inquisitorEncounter = new CatacombInquisitor();
    if (this.inquisitorGroup) this.inquisitorGroup.position.set(0, 0, -104);
    this.rootProwlerEncounter = new RootProwler();
    if (this.rootProwlerGroup) this.rootProwlerGroup.position.set(0, 0, -146);
    this.crucibleGuardianEncounter = new CrucibleGuardian();
    if (this.crucibleGuardianGroup) this.crucibleGuardianGroup.position.set(0, 0, -204);
    this.captainVaneEncounter = new CaptainVane();
    if (this.captainVaneGroup) this.captainVaneGroup.position.set(0, 0, -260);
    if (this.vaneShieldMesh) this.vaneShieldMesh.rotation.x = 0;
    this.rexMalphasEncounter = new RexMalphas();
    if (this.rexMalphasGroup) this.rexMalphasGroup.position.set(0, 0, -325);
    if (this.malphasWarpRingMesh) this.malphasWarpRingMesh.visible = false;
    this.astarothEncounter = new AstarothTitan();
    if (this.astarothGroup) this.astarothGroup.position.set(0, 0, -395);
    if (this.willowBirdMesh) this.willowBirdMesh.visible = true;
    if (this.dawnGreyTearMesh) this.dawnGreyTearMesh.visible = true;
    if (this.albaGrisBladeMesh) {
      this.albaGrisBladeMesh.visible = false;
      this.albaGrisBladeMesh = undefined;
    }

    for (const prop of this.destructibles) {
      prop.isDestroyed = false;
      prop.mesh.visible = true;
    }
    for (const cit of this.hypnotizedCitizens) {
      cit.awakened = false;
      cit.hazeLight.color.setHex(0xffcc44);
    }
    for (const guard of this.bridgeGuards) {
      guard.hp = guard.maxHp;
      guard.isDead = false;
      guard.fallingToAbyss = false;
      guard.fallVelocity = 0;
      guard.group.visible = true;
      guard.group.position.y = 0;
    }

    // Hide all Boss & Enemy HUDs cleanly
    [
      this.morwennaHpBarContainer,
      this.inquisitorHpBarContainer,
      this.rootProwlerHpBarContainer,
      this.crucibleHpBarContainer,
      this.vaneHpBarContainer,
      this.malphasHpBarContainer,
      this.astarothHpBarContainer,
      this.actEnemyHpBarContainer
    ].forEach(hud => {
      if (hud) hud.style.display = 'none';
    });

    // Restore Hero Full Vitals & Oakhaven Dawn NPC anchors
    this.playerStats.health = this.playerStats.maxHealth;
    this.playerStats.posture = this.playerStats.maxPosture;
    const resetThomas = this.party.getHero('thomas');
    resetThomas.health = this.playerStats.maxHealth;
    resetThomas.posture = this.playerStats.maxPosture;
    const resetKhaterine = this.party.getHero('khaterine');
    resetKhaterine.health = this.playerStats.maxHealth;
    resetKhaterine.posture = this.playerStats.maxPosture;
    if (this.elowenGroup) {
      this.elowenGroup.visible = true;
      this.elowenGroup.position.set(9.8, 2.2, 5.0);
    }
    if (this.cedricGroup) {
      this.cedricGroup.visible = true;
      this.cedricGroup.position.set(-2.5, 0, 2.7);
    }
    if (this.shalemGroup) {
      this.shalemGroup.visible = true;
      this.shalemGroup.position.set(1.2, 0, 4.4);
    }

    for (const actEnemy of this.actEnemies) {
      actEnemy.hp = actEnemy.maxHp;
      actEnemy.state = 'PATROL';
      actEnemy.warningMesh.visible = false;
      actEnemy.group.position.set(actEnemy.spec.spawnPos.x, actEnemy.spec.spawnPos.y, actEnemy.spec.spawnPos.z);
    }
    if (this.shalemLionGroup) this.shalemLionGroup.visible = false;
    if (this.epilogueFlowersGroup) this.epilogueFlowersGroup.visible = false;

    this.oakhavenNarrativePhase = 'DAWN_CALM';
    this.scene.background = new THREE.Color(0x222c46);
    this.scene.fog = new THREE.FogExp2(0x242e48, 0.011);
    if (this.ambientLightRef) {
      this.ambientLightRef.color.setHex(0x64588c);
      this.ambientLightRef.intensity = 2.6;
    }
    if (this.hemiLightRef) {
      this.hemiLightRef.color.setHex(0xb8d0f8);
      this.hemiLightRef.groundColor.setHex(0x4c3c68);
    }
    if (this.moonLightRef) {
      this.moonLightRef.color.setHex(0xddeaff);
      this.moonLightRef.intensity = 2.6;
    }

    this.dungeonAreaManager.exitToSurface();
    this.setPlayerPosition(0, 0, 4.0);
    this.playerGroup.rotation.y = 0;
    this.cameraYaw = 0;
    this.targetCameraYaw = 0;
    this.activeSoundscapeTrack = null;
    this.syncDynamicSoundscape();
    this.syncCampaignSequence(0.016);
    this.syncCombatFlowUI();
    this.updateHUD();
    this.openPrologueModal(0);
  }

  private syncCampaignSequence(delta: number): void {
    // 1. Fade out Cinematic Chapter Banner timer
    if (this.chapterBannerTimer > 0 && this.chapterBannerEl) {
      this.chapterBannerTimer -= delta;
      if (this.chapterBannerTimer <= 0) {
        this.chapterBannerEl.style.opacity = '0';
      }
    }

    // 2. Animate glowing Act Transition Portals
    for (const portal of this.actTransitionPortals) {
      const open = portal.isUnlocked();
      portal.ring.rotation.z += delta * (open ? 2.4 : 0.5);
      portal.light.intensity = open ? 3.2 + Math.sin(this.clock.elapsedTime * 5) * 0.7 : 0.7;
      portal.ringMat.opacity = open ? 0.92 : 0.35;
    }

    // 3. Resolve live active objective from deterministic CampaignSequence3D state machine
    const objective = resolveActiveCampaignObjective({
      currentArea: this.dungeonAreaManager.currentArea,
      narrativePhase: this.oakhavenNarrativePhase,
      hasAidedVillagersOrCedric: this.hasHealedGedeon || this.hasHealedMarta || this.hasTalkedToCedric3D,
      hasDeliveredBirdOnOakHill: this.hasDeliveredBirdOnOakHill,
      hasTalkedToKhaterineOrFought: this.hasTalkedToKhaterine3D || this.enemyState === 'DEAD' || this.cultistState === 'DEAD',
      hasVisitedApothecary: this.hasVisitedApothecary3D,
      morwennaAwakened: this.morwennaState !== 'DORMANT',
      morwennaDefeated: this.morwennaState === 'DEAD',
      cemeteryGateOpen: this.cemeteryGateOpen,
      inquisitorDefeated: this.inquisitorEncounter.isDefeated,
      rootProwlerDefeated: this.rootProwlerEncounter.isDefeated,
      hasWillowFang: this.inventory.hasWillowFang(),
      hasInspectedBurnedBarn: this.hasInspectedBurnedBarn,
      hasCollectedWillowBird: this.hasCollectedWillowBird,
      crucibleGuardianDefeated: this.crucibleGuardianEncounter.isDefeated,
      hasFreedRefugees: this.hasFreedRefugees,
      captainVaneAwakened: this.captainVaneEncounter.state !== 'GUARDING',
      captainVaneDefeated: this.captainVaneEncounter.isDefeated,
      destroyedNarcoticBraziersCount: this.destroyedNarcoticBraziersCount,
      shatteredGuiltMirrors: this.shatteredGuiltMirrors,
      hasClearedMirrorGallery: this.hasClearedMirrorGallery,
      rexMalphasAwakened: this.rexMalphasEncounter.state !== 'ASTRAL_IDLE',
      rexMalphasDefeated: this.rexMalphasEncounter.isDefeated,
      hasForgedAlbaGris: this.hasForgedAlbaGris,
      astarothDefeated: this.astarothEncounter.isDefeated
    });
    this.activeCampaignObjective = objective;

    // 4. Update 3D Diegetic Story Waypoint Pillar
    if (this.storyBeaconGroup && this.storyBeaconDiamond && this.storyBeaconBeamMat && this.storyBeaconRingMat && this.storyBeaconLight) {
      if (objective.waypoint && objective.targetArea === this.dungeonAreaManager.currentArea) {
        this.storyBeaconGroup.visible = true;
        const targetVec = new THREE.Vector3(objective.waypoint.x, objective.waypoint.y, objective.waypoint.z);
        this.storyBeaconGroup.position.lerp(targetVec, 1 - Math.exp(-8 * delta));
        this.storyBeaconBeamMat.color.setHex(objective.beaconColorHex);
        this.storyBeaconRingMat.color.setHex(objective.beaconColorHex);
        this.storyBeaconLight.color.setHex(objective.beaconColorHex);
        this.storyBeaconDiamond.rotation.y += delta * 2.2;
        this.storyBeaconDiamond.position.y = 2.55 + Math.sin(this.clock.elapsedTime * 3.5) * 0.22;
      } else {
        this.storyBeaconGroup.visible = false;
      }
    }

    // 5. Update Top-Left Live Campaign Quest Tracker UI
    if (this.uiOverlay) {
      const capEl = this.uiOverlay.querySelector('#p3d-quest-chapter') as HTMLDivElement | null;
      const objEl = this.uiOverlay.querySelector('#p3d-quest-objective') as HTMLDivElement | null;
      const distEl = this.uiOverlay.querySelector('#p3d-quest-distance') as HTMLSpanElement | null;
      const fillEl = this.uiOverlay.querySelector('#p3d-quest-progress-fill') as HTMLDivElement | null;

      const capText = `📜 ${objective.romanLabel} · ${objective.title.toUpperCase()}`;
      if (capEl && capEl.dataset.i18nRaw !== capText) {
        capEl.dataset.i18nRaw = capText;
        capEl.innerText = capText;
      }
      const objText = `🎯 ${objective.objectiveText}`;
      if (objEl && objEl.dataset.i18nRaw !== objText) {
        objEl.dataset.i18nRaw = objText;
        objEl.innerText = objText;
      }
      if (fillEl) {
        fillEl.style.width = `${objective.progressPct}%`;
      }
      if (distEl) {
        if (objective.waypoint && objective.targetArea === this.dungeonAreaManager.currentArea) {
          const d = Math.hypot(
            this.playerGroup.position.x - objective.waypoint.x,
            this.playerGroup.position.z - objective.waypoint.z
          );
          distEl.innerText = d <= 3.0 ? '✦ AQUÍ' : `🧭 ${d.toFixed(0)}m`;
        } else {
          distEl.innerText = `${objective.progressPct}%`;
        }
      }
    }
  }

  // =========================================================================
  // HTML / HUD OVERLAY FOR 3D EXPERIENCE
  // =========================================================================
  private createUIOverlay(): void {
    this.uiOverlay = document.createElement('div');
    this.uiOverlay.style.position = 'absolute';
    this.uiOverlay.style.top = '0';
    this.uiOverlay.style.left = '0';
    this.uiOverlay.style.width = '100%';
    this.uiOverlay.style.height = '100%';
    this.uiOverlay.style.pointerEvents = 'none';
    this.uiOverlay.style.fontFamily = "'Cinzel', Georgia, serif";
    this.uiOverlay.style.color = '#ffd700';
    this.uiOverlay.style.padding = '8px 10px';

    this.uiOverlay.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start;">
        <!-- Left Column: Compact Hero Vitals + Collapsible Live Quest Tracker (Readable HD Typography) -->
        <div id="p3d-hud-top-left" style="display: flex; flex-direction: column; gap: 6px; max-width: 286px; transition: opacity 0.35s ease; pointer-events: auto;">
          <div style="display: flex; gap: 8px; background: rgba(12, 8, 22, 0.90); backdrop-filter: blur(5px); border: 1.3px solid rgba(212, 175, 55, 0.90); border-radius: 6px; padding: 6px 8px; min-width: 248px; box-shadow: 0 4px 16px rgba(0,0,0,0.82); align-items: center;">
            <img id="p3d-hero-portrait" src="/assets/characters/portrait_thomas.png" alt="Retrato Héroe" style="width: 40px; height: 40px; border: 1.3px solid #d4af37; border-radius: 4px; object-fit: cover; object-position: center; background: #000; flex-shrink: 0; image-rendering: pixelated;" />
            <div style="flex: 1; min-width: 0;">
              <div id="p3d-hero-title" style="font-size: 11px; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 3px; color: #ffd700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ✦ THOMAS — OAKHAVEN ✦
              </div>
              <!-- Health Bar -->
              <div style="display: flex; align-items: center; gap: 5px; font-size: 10px; font-family: 'JetBrains Mono', monospace; color: #ffb3b3; margin-bottom: 3px;">
                <span>HP</span>
                <div style="flex: 1; height: 6.5px; background: #2b0c0c; border: 1px solid #8a2828; border-radius: 2px; overflow: hidden;">
                  <div id="p3d-hp" style="width: 100%; height: 100%; background: #25cc4c; transition: width 0.15s ease;"></div>
                </div>
                <span id="p3d-hp-text" style="flex-shrink: 0; font-weight: bold;">100/100</span>
              </div>
              <!-- Posture / Guard Bar -->
              <div style="display: flex; align-items: center; gap: 5px; font-size: 10px; font-family: 'JetBrains Mono', monospace; color: #b0c4ff; margin-bottom: 3px;">
                <span>POS</span>
                <div style="flex: 1; height: 4.5px; background: #0c142b; border: 1px solid #2b4f8a; border-radius: 2px; overflow: hidden;">
                  <div id="p3d-posture" style="width: 100%; height: 100%; background: #4b8cff; transition: width 0.15s ease;"></div>
                </div>
              </div>
              <!-- Weapon Status Badge -->
              <div id="p3d-weapon-badge" style="font-size: 10px; font-family: 'Inter', system-ui, sans-serif; color: #ece2fa; background: rgba(35, 20, 50, 0.78); padding: 2px 6px; border-radius: 3px; border: 1px solid #5a3d78; pointer-events: auto; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                <img src="/assets/icons/icon_weapon_short_sword.png" alt="" style="width:13px;height:13px;image-rendering:pixelated;vertical-align:-2px;margin-right:4px;" />Espada Corta · [T] Lanzar
              </div>
            </div>
          </div>

          <!-- Live 20-Chapter 3D Campaign Quest Tracker (Click opens Compendium [N]) -->
          <div id="p3d-quest-tracker" title="Haz clic para abrir el Compendio Canónico [N]" style="background: rgba(12, 8, 22, 0.88); backdrop-filter: blur(5px); border: 1px solid rgba(212, 175, 55, 0.72); border-left: 3px solid #d4af37; border-radius: 5px; padding: 6px 8px; box-shadow: 0 4px 14px rgba(0,0,0,0.78); pointer-events: auto; cursor: pointer;">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 3px;">
              <div id="p3d-quest-chapter" style="font-size: 10.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                📜 CAPÍTULO I · EL MONAGUILLO DE LAS SOMBRAS
              </div>
              <div style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
                <span id="p3d-quest-distance" style="font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #a3ffc7; font-weight: bold;">🧭 --</span>
                <button id="btn-toggle-quest-collapse" title="Plegar/desplegar objetivo" style="background: transparent; color: #d4af37; border: none; padding: 0 2px; font-size: 11px; cursor: pointer; line-height: 1;">▾</button>
              </div>
            </div>
            <div style="width: 100%; height: 3px; background: #241736; border-radius: 2px; overflow: hidden; margin-bottom: 4px;">
              <div id="p3d-quest-progress-fill" style="width: 5%; height: 100%; background: linear-gradient(90deg, #b8860b, #ffd700); transition: width 0.3s ease;"></div>
            </div>
            <div id="p3d-quest-objective" style="font-family: 'Inter', system-ui, sans-serif; font-size: 11px; color: #f2ebfc; line-height: 1.34;">
              🎯 Auxilia a Gedeón o Marta [E] junto al atrio de San Jude o conversa con Padre Cedric [E]
            </div>
          </div>

          <!-- Dynamic Combo Chain & Perfect Dodge Counter Badge (Hidden when idle) -->
          <div id="p3d-combat-flow-badge" style="display: none; background: rgba(14, 10, 28, 0.94); backdrop-filter: blur(4px); border: 1.2px solid #ffd700; border-radius: 4px; padding: 4px 8px; font-family: 'JetBrains Mono', monospace; font-size: 10.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.4px; box-shadow: 0 4px 14px rgba(0,0,0,0.85);">
            ⚔ COMBO 1/3 · TAJO DIAGONAL I
          </div>
        </div>

        <!-- Right: Clean Player Action Bar (DEV hidden from normal UI; press [F9] for Developer Tools) -->
        <div id="p3d-hud-top-right" style="pointer-events: auto; display: flex; flex-direction: column; gap: 5px; align-items: flex-end; transition: opacity 0.35s ease; z-index: 75;">
          <div style="display: flex; gap: 5px; align-items: center; background: rgba(12, 8, 22, 0.90); backdrop-filter: blur(5px); border: 1px solid rgba(212, 175, 55, 0.62); border-radius: 5px; padding: 4px 6px; box-shadow: 0 4px 16px rgba(0,0,0,0.8);">
            <button id="btn-quick-balm" title="Usar Bálsamo Rápido [Q]" style="background: #14331e; color: #a3ffc7; border: 1px solid #2ecc71; padding: 4px 8px; border-radius: 3px; font-family: 'JetBrains Mono', monospace; font-size: 10.5px; font-weight: bold; cursor: pointer;">
              🌿 [Q] (0)
            </button>
            <button id="btn-toggle-compact-menu" title="Abrir/Cerrar Menú [X]" style="background: #26143a; color: #ffd700; border: 1px solid #d4af37; padding: 4px 9px; border-radius: 3px; font-family: 'Cinzel', serif; font-size: 10.5px; font-weight: bold; cursor: pointer;">
              ☰ [X] MENÚ
            </button>
            <button id="btn-toggle-dev-drawer" title="Herramientas de Desarrollo [F9]" style="display: ${this.isDeveloperModeVisible ? 'inline-block' : 'none'}; background: #161b26; color: #a9bdd9; border: 1px solid #4a5a75; padding: 4px 7px; border-radius: 3px; font-family: monospace; font-size: 10px; font-weight: bold; cursor: pointer;">
              🛠 DEV
            </button>
            <button id="btn-toggle-minimal-hud" title="Modo HUD Inmersivo [Z]" style="background: #181124; color: #c9b8df; border: 1px solid #5a4375; padding: 4px 7px; border-radius: 3px; font-family: monospace; font-size: 10.5px; cursor: pointer;">
              👁️
            </button>
            <button id="btn-toggle-lang" title="Cambiar idioma / Switch language (Español ↔ English)" style="background: #14243a; color: #9fd8ff; border: 1px solid #3f7fbf; padding: 4px 8px; border-radius: 3px; font-family: 'JetBrains Mono', monospace; font-size: 10.5px; font-weight: bold; cursor: pointer;">🌐 ES</button>
            <button id="btn-return-2d" title="Volver al Menú Principal 2D" style="background: #2a1440; color: #ffd700; border: 1px solid #b8860b; padding: 4px 8px; border-radius: 3px; font-family: 'Cinzel', serif; font-size: 10.5px; font-weight: bold; cursor: pointer;">
              ⮌ 2D
            </button>
          </div>

          <!-- Collapsible Compact Game Menu Drawer ([X]) -->
          <div id="p3d-compact-menu-drawer" style="display: none; flex-direction: column; gap: 5px; width: 214px; background: rgba(12, 7, 22, 0.96); backdrop-filter: blur(8px); border: 1.3px solid #d4af37; border-radius: 5px; padding: 7px 8px; box-shadow: 0 10px 30px rgba(0,0,0,0.92);">
            <div style="font-size: 6.8px; font-weight: bold; color: #d4af37; letter-spacing: 0.9px; border-bottom: 1px solid rgba(212,175,55,0.28); padding-bottom: 2px;">
              ✦ AVENTURA & CÓDICE
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
              <button id="btn-toggle-inventory" style="background: #332210; color: #ffd7aa; border: 1px solid #d49a37; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; text-align: left;">
                🎒 [I] Bolsa
              </button>
              <button id="btn-toggle-alchemy" style="background: #0f2c1f; color: #7dffb3; border: 1px solid #2ecc71; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold; text-align: left;">
                ⚗️ [B] Botica
              </button>
              <button id="btn-toggle-skills" style="background: #28183c; color: #ffd700; border: 1px solid #b8860b; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold; text-align: left;">
                🌟 [H] Hab. (0)
              </button>
              <button id="btn-toggle-compendium" style="background: #2b1d3d; color: #ffd700; border: 1px solid #d4af37; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold; text-align: left;">
                📜 [N] Compendio
              </button>
            </div>
            <button id="btn-toggle-designs" style="background: #38184c; color: #f3c6ff; border: 1px solid #cc66ff; padding: 4.5px 6px; border-radius: 3px; font-family: 'Inter', sans-serif; font-size: 10px; cursor: pointer; font-weight: bold; text-align: center;">
              🎨 [V] GALERÍA DE ARTE CONCEPTUAL
            </button>
            <button id="btn-open-chronicle" style="background: #2f200e; color: #ffd700; border: 1px solid #d4af37; padding: 3.5px 6px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold; text-align: center;">
              🏆 [ESC] PAUSA, CONTROLES & HAZAÑAS
            </button>

            <div style="font-size: 6.8px; font-weight: bold; color: #c7a8e8; letter-spacing: 0.9px; border-bottom: 1px solid rgba(155,89,182,0.3); padding-bottom: 2px; margin-top: 1px;">
              ✦ COMBATE & CÁMARA
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
              <button id="btn-toggle-hero" style="background: #2b143d; color: #e6b8ff; border: 1px solid #8e44ad; padding: 3px 5px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                🔄 [TAB] HÉROE: THOMAS
              </button>
              <button id="btn-toggle-audio" style="background: #142a1f; color: #a3ffc7; border: 1px solid #27ae60; padding: 3px 5px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                🎵 [M] AUDIO: ACTIVO
              </button>
              <button id="btn-toggle-cam" style="background: #141f2a; color: #99ddff; border: 1px solid #336699; padding: 3px 5px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                🎥 [C] CÁMARA: 3ª PERS.
              </button>
              <button id="btn-toggle-lockon" style="background: #2b1a14; color: #ffd700; border: 1px solid #d4af37; padding: 3px 5px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; font-weight: bold; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                🎯 [R] LOCK-ON: LIBRE
              </button>
            </div>
            <div style="background: rgba(24, 14, 38, 0.72); border: 1px solid rgba(155, 89, 182, 0.35); border-radius: 3px; padding: 3px 6px;">
              <div id="p3d-soundscape-title" style="font-family: monospace; font-size: 6.5px; font-weight: bold; color: #ffd700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                🎼 Acto I · Alba de Niebla en Oakhaven
              </div>
              <div id="p3d-soundscape-atmos" style="font-family: Georgia, serif; font-size: 6.3px; font-style: italic; color: #bfb2d6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                Brisa matinal y laúd de San Jude
              </div>
            </div>

            <div style="font-size: 6.8px; font-weight: bold; color: #88ccff; letter-spacing: 0.9px; border-bottom: 1px solid rgba(59,107,153,0.35); padding-bottom: 2px; margin-top: 1px;">
              ✦ SANTUARIO & MODOS
            </div>
            <button id="btn-save-sanctuary" style="background: #1c2538; color: #99ddff; border: 1px solid #3b6b99; padding: 3.5px 6px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold; text-align: center;">
              💾 [G] GUARDAR EN SANTUARIO
            </button>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
              <button id="btn-export-save" style="background: #152238; color: #88ccff; border: 1px solid #2f5485; padding: 3px 5px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; font-weight: bold;">
                📤 EXPORTAR
              </button>
              <button id="btn-import-save" style="background: #231633; color: #d4b8ff; border: 1px solid #6b4394; padding: 3px 5px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; font-weight: bold;">
                📂 IMPORTAR
              </button>
              <input type="file" id="p3d-save-file-input" accept=".json" style="display: none;" />
            </div>
            <button id="btn-play-2d-direct" style="background: #143822; color: #a3ffc7; border: 1px solid #2ecc71; padding: 3.5px 6px; border-radius: 3px; font-family: 'Cinzel', serif; font-size: 7.2px; font-weight: bold; cursor: pointer; text-align: center;">
              🎮 JUGAR MODO 2D
            </button>
          </div>

          <!-- Collapsible Dev / Fast-Travel Act Shortcuts Drawer (Collapsed by Default!) -->
          <div id="p3d-dev-drawer" style="display: none; flex-direction: column; gap: 5px; width: 214px; background: rgba(10, 13, 20, 0.96); backdrop-filter: blur(8px); border: 1.2px solid #2ecc71; border-radius: 5px; padding: 7px 8px; box-shadow: 0 10px 30px rgba(0,0,0,0.92);">
            <div style="font-size: 6.8px; font-weight: bold; color: #ffd755; letter-spacing: 0.9px; border-bottom: 1px solid rgba(255,215,85,0.28); padding-bottom: 2px;">
              ✦ VIAJE RÁPIDO DE ACTOS (3D)
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
              <button id="btn-dbg-campanario" style="background: #2b1d0c; color: #ffaa55; border: 1px solid #e67e22; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold;">[9] ACT II</button>
              <button id="btn-dbg-puente" style="background: #2b260c; color: #ffd755; border: 1px solid #d4af37; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold;">[0] ACT III</button>
              <button id="btn-dbg-londinium" style="background: #1d0c2b; color: #d488ff; border: 1px solid #9b59b6; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold;">[P] ACT IV</button>
              <button id="btn-dbg-catedral" style="background: #2b0c1d; color: #ff88b8; border: 1px solid #e84393; padding: 3.5px 5px; border-radius: 3px; font-family: monospace; font-size: 7px; cursor: pointer; font-weight: bold;">[O] ACT V</button>
            </div>

            <div style="font-size: 6.8px; font-weight: bold; color: #a3ffc7; letter-spacing: 0.9px; border-bottom: 1px solid rgba(46,204,113,0.28); padding-bottom: 2px; margin-top: 1px;">
              ✦ EVENTOS & CRIPTAS (ACTO I)
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
              <button id="btn-dbg-colina" style="background: #1d331a; color: #b8ff99; border: 1px solid #44cc55; padding: 3px 4px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; font-weight: bold;">🌳 [Y] COLINA</button>
              <button id="btn-trigger-siege" style="background: #3b1218; color: #ffaa88; border: 1px solid #ff4422; padding: 3px 4px; border-radius: 3px; font-family: monospace; font-size: 6.8px; cursor: pointer; font-weight: bold;">⚔️ [F] ASEDIO</button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 3px;">
              <button id="btn-dbg-portal" title="[1] Abrir Verja del Cementerio" style="background: #1a162b; color: #a3ffc7; border: 1px solid #2ecc71; padding: 3px 2px; border-radius: 3px; font-family: monospace; font-size: 6.6px; cursor: pointer;">[1]</button>
              <button id="btn-dbg-criptas" title="[2] Entrar a Criptas" style="background: #1a162b; color: #a3ffc7; border: 1px solid #2ecc71; padding: 3px 2px; border-radius: 3px; font-family: monospace; font-size: 6.6px; cursor: pointer;">[2]</button>
              <button id="btn-dbg-sarcofago" title="[3] Sarcófago Botín" style="background: #1a162b; color: #a3ffc7; border: 1px solid #2ecc71; padding: 3px 2px; border-radius: 3px; font-family: monospace; font-size: 6.6px; cursor: pointer;">[3]</button>
              <button id="btn-dbg-inquisidor" title="[4] Jefe Inquisidor" style="background: #1a162b; color: #a3ffc7; border: 1px solid #2ecc71; padding: 3px 2px; border-radius: 3px; font-family: monospace; font-size: 6.6px; cursor: pointer;">[4]</button>
              <button id="btn-dbg-derrota" title="[5] Victoria Criptas" style="background: #1a162b; color: #a3ffc7; border: 1px solid #2ecc71; padding: 3px 2px; border-radius: 3px; font-family: monospace; font-size: 6.6px; cursor: pointer;">[5]</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Center: Enemy 1 Target HUD (Sabueso de Ceniza — Hidden until engaged or Locked-On!) -->
      <div id="p3d-enemy-hud" style="position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: rgba(20, 8, 8, 0.94); border: 1.2px solid #aa2222; border-radius: 4px; padding: 5px 12px; width: 210px; text-align: center; box-shadow: 0 4px 15px rgba(0,0,0,0.85); display: none;">
        <div style="font-size: 10px; font-weight: bold; color: #ffbbbb; margin-bottom: 3px;">
          ⚔ SABUESO DE CENIZA
        </div>
        <div style="width: 100%; height: 6px; background: #330b0b; border: 1px solid #881a1a; border-radius: 2px; overflow: hidden;">
          <div id="p3d-enemy-hp-fill" style="width: 100%; height: 100%; background: #dd2222; transition: width 0.1s ease;"></div>
        </div>
      </div>

      <!-- Center: Enemy 2 Target HUD (Cultista del Incensario — Hidden until engaged or Locked-On!) -->
      <div id="p3d-cultist-hud" style="position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: rgba(25, 12, 10, 0.94); border: 1.2px solid #e67e22; border-radius: 4px; padding: 5px 12px; width: 220px; text-align: center; box-shadow: 0 4px 15px rgba(230, 126, 34, 0.4); display: none;">
        <div style="font-size: 10px; font-weight: bold; color: #ffd9b3; margin-bottom: 3px;">
          ⚔ CULTISTA DEL INCENSARIO
        </div>
        <div style="width: 100%; height: 6px; background: #331508; border: 1px solid #a04000; border-radius: 2px; overflow: hidden;">
          <div id="p3d-cultist-hp-fill" style="width: 100%; height: 100%; background: #e67e22; transition: width 0.1s ease;"></div>
        </div>
      </div>

      <!-- Center: Enemy 3 Target HUD (Flagelante con Cadena — Hidden until engaged or Locked-On!) -->
      <div id="p3d-zealot-hud" style="position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: rgba(30, 10, 14, 0.94); border: 1.2px solid #c0392b; border-radius: 4px; padding: 5px 12px; width: 225px; text-align: center; box-shadow: 0 4px 15px rgba(192, 57, 43, 0.5); display: none;">
        <div style="font-size: 10px; font-weight: bold; color: #ffb3b3; margin-bottom: 3px;">
          ⚔ FLAGELANTE CON CADENA
        </div>
        <div style="width: 100%; height: 6px; background: #330b10; border: 1px solid #8b1824; border-radius: 2px; overflow: hidden;">
          <div id="p3d-zealot-hp-fill" style="width: 100%; height: 100%; background: #c0392b; transition: width 0.1s ease;"></div>
        </div>
      </div>

      <!-- Center: Enemy 4 Target HUD (Penitente de la Cripta — Hidden until engaged or Locked-On!) -->
      <div id="p3d-skeleton-hud" style="position: absolute; top: 10px; left: 50%; transform: translateX(-50%); background: rgba(10, 24, 28, 0.94); border: 1.2px solid #00e5ff; border-radius: 4px; padding: 5px 12px; width: 225px; text-align: center; box-shadow: 0 4px 15px rgba(0, 229, 255, 0.45); display: none;">
        <div style="font-size: 10px; font-weight: bold; color: #b8f9ff; margin-bottom: 3px;">
          ⚔ PENITENTE DE LA CRIPTA
        </div>
        <div style="width: 100%; height: 6px; background: #081d22; border: 1px solid #008899; border-radius: 2px; overflow: hidden;">
          <div id="p3d-skeleton-hp-fill" style="width: 100%; height: 100%; background: #00e5ff; transition: width 0.1s ease;"></div>
        </div>
      </div>

      <!-- Boss Morwenna 3D Target HUD (Top Center with Gothic Portrait Medallion) -->
      <div id="p3d-boss-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(20, 6, 12, 0.95); border: 1.3px solid #d4af37; border-radius: 5px; padding: 4px 10px; width: 286px; box-shadow: 0 4px 20px rgba(255, 0, 0, 0.45); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img id="p3d-boss-morwenna-portrait" src="/assets/characters/portrait_morwenna.png" alt="Morwenna" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #ffe0b2; margin-bottom: 3px; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              MADRE MORWENNA — VIGÍA DE LA PIRA
            </div>
            <div style="width: 100%; height: 6px; background: #3b0d14; border: 1px solid #8b1824; border-radius: 2px; overflow: hidden;">
              <div id="p3d-boss-hp-fill" style="width: 100%; height: 100%; background: #ff2233; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Sub-boss: Inquisidor de las Catacumbas 3D Target HUD -->
      <div id="p3d-inquisitor-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(18, 7, 24, 0.95); border: 1.3px solid #9b59b6; border-radius: 5px; padding: 4px 10px; width: 286px; box-shadow: 0 4px 20px rgba(155, 89, 182, 0.45); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="/assets/characters/portrait_inquisitor.png" alt="Inquisidor" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #eeddff; margin-bottom: 3px; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              EL INQUISIDOR HUECO DE SAN JUDE
            </div>
            <div style="width: 100%; height: 6px; background: #260c2b; border: 1px solid #6c2d7a; border-radius: 2px; overflow: hidden;">
              <div id="p3d-inquisitor-hp-fill" style="width: 100%; height: 100%; background: #9b59b6; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Beast: Acechador de Raíces 3D Target HUD -->
      <div id="p3d-root-prowler-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(16, 10, 28, 0.95); border: 1.3px solid #bb44ff; border-radius: 5px; padding: 4px 10px; width: 286px; box-shadow: 0 4px 20px rgba(187, 68, 255, 0.45); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="/assets/characters/portrait_root_prowler.png" alt="Acechador" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #eeddff; margin-bottom: 3px; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ACECHADOR DE RAÍCES DEL SAUCE
            </div>
            <div style="width: 100%; height: 6px; background: #231233; border: 1px solid #7722aa; border-radius: 2px; overflow: hidden;">
              <div id="p3d-root-prowler-hp-fill" style="width: 100%; height: 100%; background: #bb44ff; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Boss Act II: Guardián del Crisol 3D Target HUD -->
      <div id="p3d-crucible-guardian-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(24, 12, 8, 0.95); border: 1.3px solid #ff7722; border-radius: 5px; padding: 4px 10px; width: 286px; box-shadow: 0 4px 20px rgba(255, 119, 34, 0.45); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="/assets/characters/portrait_crucible_guardian.png" alt="Crisol" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #ffd2aa; margin-bottom: 3px; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              EL GUARDIÁN DEL CRISOL DE BRONCE
            </div>
            <div style="width: 100%; height: 6px; background: #331508; border: 1px solid #a04000; border-radius: 2px; overflow: hidden;">
              <div id="p3d-crucible-guardian-hp-fill" style="width: 100%; height: 100%; background: #ff7722; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Boss Act III: Capitán Áureo Vane 3D Target HUD -->
      <div id="p3d-captain-vane-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(26, 20, 8, 0.95); border: 1.3px solid #ffd700; border-radius: 5px; padding: 4px 10px; width: 286px; box-shadow: 0 4px 20px rgba(255, 215, 0, 0.45); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="/assets/characters/portrait_captain_vane.png" alt="Capitán Vane" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #fff3aa; margin-bottom: 3px; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              CAPITÁN ÁUREO VANE — ESCUDO SOLAR
            </div>
            <div style="width: 100%; height: 6px; background: #382c0a; border: 1px solid #b8860b; border-radius: 2px; overflow: hidden;">
              <div id="p3d-captain-vane-hp-fill" style="width: 100%; height: 100%; background: #ffd700; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Boss Act IV: Rex Malphas 3D Target HUD -->
      <div id="p3d-rex-malphas-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(24, 8, 28, 0.95); border: 1.3px solid #cc44ff; border-radius: 5px; padding: 4px 10px; width: 286px; box-shadow: 0 4px 20px rgba(204, 68, 255, 0.45); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="/assets/characters/portrait_malphas.png" alt="Rex Malphas" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #eeddff; margin-bottom: 3px; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              REX MALPHAS — EL DÉSPOTA ASTRAL
            </div>
            <div style="width: 100%; height: 6px; background: #260a2b; border: 1px solid #7c1d8c; border-radius: 2px; overflow: hidden;">
              <div id="p3d-rex-malphas-hp-fill" style="width: 100%; height: 100%; background: #cc44ff; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Boss Act V: Astaroth Titan 3D Target HUD -->
      <div id="p3d-astaroth-hud" style="position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(14, 5, 24, 0.96); border: 1.4px solid #ff2288; border-radius: 5px; padding: 4px 10px; width: 288px; box-shadow: 0 4px 24px rgba(255, 34, 136, 0.55); display: none;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="/assets/characters/portrait_astaroth.png" alt="Astaroth" style="width: 28px; height: 28px; border: 1px solid #d4af37; border-radius: 4px; background: #07030d; image-rendering: pixelated; flex-shrink: 0;" />
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 9px; font-weight: bold; color: #ffaacc; margin-bottom: 3px; letter-spacing: 0.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ASTAROTH — PADRE DE LAS CENIZAS
            </div>
            <div style="width: 100%; height: 6.5px; background: #2b0c1e; border: 1px solid #8c1d55; border-radius: 2px; overflow: hidden;">
              <div id="p3d-astaroth-hp-fill" style="width: 100%; height: 100%; background: #ff2288; transition: width 0.15s ease;"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Unified Act II, IV & V Secondary Enemy 3D Target HUD -->
      <div id="p3d-act-enemy-hud" style="position: absolute; top: 44px; left: 50%; transform: translateX(-50%); background: rgba(20, 10, 26, 0.92); border: 1.1px solid #cc66ff; border-radius: 4px; padding: 3px 10px; width: 200px; text-align: center; box-shadow: 0 4px 14px rgba(0,0,0,0.85); display: none;">
        <div id="p3d-act-enemy-title" style="font-size: 6.8px; font-weight: bold; color: #f0ccff; margin-bottom: 2px;">
          ⚔ CENTINELA ⚔
        </div>
        <div style="width: 100%; height: 4.5px; background: #26102e; border: 1px solid #7d2e99; border-radius: 2px; overflow: hidden;">
          <div id="p3d-act-enemy-hp-fill" style="width: 100%; height: 100%; background: #cc55ff; transition: width 0.12s ease;"></div>
        </div>
      </div>

      <!-- 3D Cinematic Camera Director Letterbox Bars & Caption -->
      <div id="p3d-cinematic-top" style="position: absolute; top: 0; left: 0; width: 100%; height: 0px; background: #050208; border-bottom: 1px solid rgba(212,175,55,0.55); transition: height 0.45s ease; pointer-events: none; z-index: 65;"></div>
      <div id="p3d-cinematic-bottom" style="position: absolute; bottom: 0; left: 0; width: 100%; height: 0px; background: #050208; border-top: 1px solid rgba(212,175,55,0.55); transition: height 0.45s ease; pointer-events: none; z-index: 65; display: flex; align-items: center; justify-content: center;">
        <div id="p3d-cinematic-caption" style="font-family: 'Cinzel', Georgia, serif; font-size: 8.5px; font-weight: bold; color: #ffd700; letter-spacing: 1px; opacity: 0; transition: opacity 0.4s ease; text-shadow: 0 2px 6px #000;"></div>
      </div>

      <!-- Floating Proximity Action Pill (Interactive [E]) -->
      <div id="p3d-proximity-badge" style="position: absolute; bottom: 100px; left: 50%; transform: translateX(-50%); background: rgba(18, 9, 32, 0.95); backdrop-filter: blur(4px); border: 1.4px solid #ffd700; border-radius: 4px; padding: 4px 12px; font-family: monospace; font-size: 8px; font-weight: bold; color: #ffd700; display: none; box-shadow: 0 4px 18px rgba(0,0,0,0.85); z-index: 50; cursor: pointer; pointer-events: auto; text-align: center; letter-spacing: 0.4px; transition: bottom 0.3s ease;">
        [E] INTERACTUAR
      </div>

      <!-- Gothic 3D Dialogue Modal (with optional Branching Lore Choices) -->
      <div id="p3d-dialogue-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(14, 8, 24, 0.98); border: 2px solid #d4af37; border-radius: 6px; padding: 14px 18px; max-width: 495px; width: 90%; box-shadow: 0 10px 40px rgba(0,0,0,0.95); display: none; z-index: 100; pointer-events: auto; text-align: center;">
        <div id="p3d-modal-header" style="font-size: 9.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.8px; margin-bottom: 6px; border-bottom: 1px solid #482f5e; padding-bottom: 5px;"></div>
        <div id="p3d-modal-text" style="font-family: serif; font-size: 10px; color: #ede6f5; font-style: italic; line-height: 1.48; margin-bottom: 10px;"></div>
        <div id="p3d-modal-choices" style="display: none; flex-direction: column; gap: 5px; margin-bottom: 10px;"></div>
        <div id="p3d-modal-reward" style="font-family: monospace; font-size: 8px; color: #88ffaa; margin-bottom: 10px; font-weight: bold;"></div>
        <button id="p3d-modal-close" style="background: #2a1440; color: #ffd700; border: 1px solid #d4af37; padding: 4px 14px; border-radius: 3px; font-family: monospace; font-size: 8px; cursor: pointer; font-weight: bold;">[E / ESPACIO / CLIC] CONTINUAR</button>
      </div>

      <!-- Gothic 3D Inventory Modal -->
      <div id="p3d-inventory-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(16, 9, 26, 0.98); border: 2px solid #ffd700; border-radius: 6px; padding: 12px 16px; max-width: 520px; width: 90%; box-shadow: 0 12px 45px rgba(0,0,0,0.98); display: none; z-index: 120; pointer-events: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #482f5e; padding-bottom: 6px; margin-bottom: 8px;">
          <div style="font-size: 9.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.8px;">
            🎒 BOLSA DEL ACÓLITO & RELIQUIAS 🎒
          </div>
          <button id="p3d-inv-close" style="background: #2a1440; color: #ffaaaa; border: 1px solid #7a2222; border-radius: 3px; padding: 2px 7px; font-size: 8px; cursor: pointer; font-weight: bold;">[X] CERRAR</button>
        </div>
        <div id="p3d-inv-status" style="font-family: monospace; font-size: 7.5px; color: #dcd0ea; margin-bottom: 8px; background: rgba(30, 16, 45, 0.6); padding: 4px 8px; border-radius: 3px; border: 1px solid #5a3d78;">
          ✦ Ranuras de Reliquia: 1/2 Equipadas | Bono de Parry: +70ms | Reducción Fatiga: 0%
        </div>
        <div id="p3d-inv-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; max-height: 240px; overflow-y: auto;">
          <!-- Dynamically filled by renderInventoryItems() -->
        </div>
      </div>

      <!-- Gothic 3D Skills & Progression Modal -->
      <div id="p3d-skills-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(14, 8, 26, 0.98); border: 2px solid #ffd700; border-radius: 6px; padding: 12px 16px; max-width: 580px; width: 92%; box-shadow: 0 12px 50px rgba(0,0,0,0.98); display: none; z-index: 120; pointer-events: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #482f5e; padding-bottom: 6px; margin-bottom: 8px;">
          <div style="font-size: 9.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.8px;">
            🌟 CÓDICE DEL ALMA: ÁRBOL DE HABILIDADES & EXP 🌟
          </div>
          <button id="p3d-skills-close" style="background: #2a1440; color: #ffaaaa; border: 1px solid #7a2222; border-radius: 3px; padding: 2px 7px; font-size: 8px; cursor: pointer; font-weight: bold;">[X] CERRAR</button>
        </div>
        <div id="p3d-skills-status" style="font-family: monospace; font-size: 7.5px; color: #dcd0ea; margin-bottom: 8px; background: rgba(30, 16, 45, 0.6); padding: 4px 8px; border-radius: 3px; border: 1px solid #5a3d78;">
          ✦ EXP Disponible: 0 EXP
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; max-height: 250px; overflow-y: auto;">
          <div>
            <div style="font-size: 8px; font-weight: bold; color: #ffd700; border-bottom: 1px solid #d4af37; padding-bottom: 2px; margin-bottom: 6px;">
              ⚔ THOMAS (DEFENSA & FILO SANTO)
            </div>
            <div id="p3d-skills-thomas-grid" style="display: flex; flex-direction: column; gap: 6px;"></div>
          </div>
          <div>
            <div style="font-size: 8px; font-weight: bold; color: #e6b8ff; border-bottom: 1px solid #8e44ad; padding-bottom: 2px; margin-bottom: 6px;">
              🏹 KHATERINE (ARCO ABISAL & SOMBRAS)
            </div>
            <div id="p3d-skills-khaterine-grid" style="display: flex; flex-direction: column; gap: 6px;"></div>
          </div>
        </div>
      </div>

      <!-- Gothic 3D Alchemy & Apothecary Modal -->
      <div id="p3d-alchemy-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(10, 20, 15, 0.98); border: 2px solid #2ecc71; border-radius: 6px; padding: 12px 16px; max-width: 580px; width: 92%; box-shadow: 0 12px 50px rgba(0,40,20,0.95); display: none; z-index: 120; pointer-events: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #1e4d30; padding-bottom: 6px; margin-bottom: 8px;">
          <div style="font-size: 9.5px; font-weight: bold; color: #7dffb3; letter-spacing: 0.8px;">
            ⚗️ BOTICA DE ELOWEN: CALDERO DE ALQUIMIA & ELIXIRES ⚗️
          </div>
          <button id="p3d-alchemy-close" style="background: #14331e; color: #a3ffc7; border: 1px solid #2ecc71; border-radius: 3px; padding: 2px 7px; font-size: 8px; cursor: pointer; font-weight: bold;">[X] CERRAR</button>
        </div>
        <div id="p3d-alchemy-status" style="font-family: monospace; font-size: 7.5px; color: #d0e6d6; margin-bottom: 8px; background: rgba(16, 36, 25, 0.6); padding: 4px 8px; border-radius: 3px; border: 1px solid #2e6642;">
          ✦ EXP Disponible: 0 EXP | ⚗️ Fuego del Caldero: VIVO
        </div>
        <div id="p3d-alchemy-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; max-height: 200px; overflow-y: auto; margin-bottom: 8px;">
          <!-- Dynamically filled by renderAlchemyModal() -->
        </div>
        <div style="border-top: 1px solid #1e4d30; padding-top: 6px;">
          <div style="font-size: 7.5px; font-weight: bold; color: #a3ffc7; margin-bottom: 4px;">
            🎒 MATERIALES EN TU BOLSA:
          </div>
          <div id="p3d-alchemy-materials" style="display: flex; flex-wrap: wrap; gap: 6px; max-height: 55px; overflow-y: auto;">
            <!-- Dynamically filled with current materials -->
          </div>
        </div>
      </div>

      <!-- Canonical 20-Chapter Compendium Modal -->
      <div id="p3d-compendium-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(12, 7, 22, 0.98); border: 2px solid #ffd700; border-radius: 6px; padding: 14px 18px; max-width: 680px; width: 94%; box-shadow: 0 14px 55px rgba(0,0,0,0.98); display: none; z-index: 130; pointer-events: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #d4af37; padding-bottom: 6px; margin-bottom: 8px;">
          <div>
            <div style="font-size: 10.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.8px;">
              📜 COMPENDIO CANÓNICO DE ALBION — 20 CAPÍTULOS 📜
            </div>
            <div id="p3d-compendium-progress" style="font-family: monospace; font-size: 7.5px; color: #a3ffc7; margin-top: 2px;">
              Progreso Canónico: 1 / 20 Capítulos (5%)
            </div>
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button id="btn-reset-campaign" style="background: #14331e; color: #a3ffc7; border: 1px solid #2ecc71; border-radius: 3px; padding: 2px 8px; font-size: 7.5px; cursor: pointer; font-weight: bold;">🔄 NUEVA CAMPAÑA</button>
            <button id="btn-replay-prologue" style="background: #33162b; color: #ffaa88; border: 1px solid #d46a47; border-radius: 3px; padding: 2px 8px; font-size: 7.5px; cursor: pointer; font-weight: bold;">🌒 VER PRÓLOGO</button>
            <button id="p3d-compendium-close" style="background: #2a1440; color: #ffaaaa; border: 1px solid #7a2222; border-radius: 3px; padding: 2px 8px; font-size: 8px; cursor: pointer; font-weight: bold;">[X] CERRAR</button>
          </div>
        </div>
        <!-- Act Tabs -->
        <div id="p3d-compendium-tabs" style="display: flex; gap: 4px; margin-bottom: 8px; overflow-x: auto; padding-bottom: 4px;">
          <button class="p3d-act-tab" data-act="1" style="background: #3b2812; color: #ffd7aa; border: 1px solid #d49a37; padding: 2.5px 6px; border-radius: 3px; font-size: 7px; cursor: pointer;">ACTO I: OAKHAVEN</button>
          <button class="p3d-act-tab" data-act="2" style="background: #1a162b; color: #dcd0ea; border: 1px solid #5a3d78; padding: 2.5px 6px; border-radius: 3px; font-size: 7px; cursor: pointer;">ACTO II: CAMPANARIO</button>
          <button class="p3d-act-tab" data-act="3" style="background: #1a162b; color: #dcd0ea; border: 1px solid #5a3d78; padding: 2.5px 6px; border-radius: 3px; font-size: 7px; cursor: pointer;">ACTO III: GRAN PUENTE</button>
          <button class="p3d-act-tab" data-act="4" style="background: #1a162b; color: #dcd0ea; border: 1px solid #5a3d78; padding: 2.5px 6px; border-radius: 3px; font-size: 7px; cursor: pointer;">ACTO IV: LONDINIUM</button>
          <button class="p3d-act-tab" data-act="5" style="background: #1a162b; color: #dcd0ea; border: 1px solid #5a3d78; padding: 2.5px 6px; border-radius: 3px; font-size: 7px; cursor: pointer;">ACTO V: CATEDRAL</button>
        </div>
        <!-- Chapter Cards List -->
        <div id="p3d-compendium-list" style="display: flex; flex-direction: column; gap: 7px; max-height: 250px; overflow-y: auto; padding-right: 4px;">
          <!-- Dynamically filled by renderCompendiumModal() -->
        </div>
      </div>

      <!-- Non-Blocking Cinematic Chapter Title Card -->
      <div id="p3d-chapter-banner" style="position: absolute; top: 78px; left: 50%; transform: translateX(-50%); background: linear-gradient(90deg, rgba(14,8,24,0) 0%, rgba(16,9,28,0.88) 18%, rgba(16,9,28,0.88) 82%, rgba(14,8,24,0) 100%); border-top: 1px solid rgba(212,175,55,0.6); border-bottom: 1px solid rgba(212,175,55,0.6); padding: 5px 28px; text-align: center; pointer-events: none; opacity: 0; transition: opacity 0.65s ease; z-index: 45; min-width: 240px;">
        <div id="p3d-chapter-banner-act" style="font-family: monospace; font-size: 7px; color: #d999ff; letter-spacing: 1.4px; margin-bottom: 2px;">✦ ACTO I · CAPÍTULO I ✦</div>
        <div id="p3d-chapter-banner-title" style="font-size: 11px; font-weight: bold; color: #ffd700; letter-spacing: 1.2px; text-shadow: 0 2px 8px #000;">EL MONAGUILLO DE LAS SOMBRAS</div>
        <div id="p3d-chapter-banner-sub" style="font-family: serif; font-size: 7.5px; color: #d8cee8; font-style: italic; margin-top: 1px;">📍 Parroquia de San Jude, Oakhaven</div>
      </div>

      <!-- Interactive Canonical Prologue Cutscene Modal (La Noche de la Luna Roja) -->
      <div id="p3d-prologue-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(10, 6, 18, 0.98); border: 2px solid #ff5544; border-radius: 6px; padding: 14px 18px; max-width: 540px; width: 92%; box-shadow: 0 14px 60px rgba(0,0,0,0.98); display: none; z-index: 150; pointer-events: auto; text-align: center;">
        <div id="p3d-prologue-header" style="font-size: 10px; font-weight: bold; color: #ff5544; letter-spacing: 1px; margin-bottom: 3px;">🌒 PRÓLOGO — LA NOCHE DE LA LUNA ROJA (1/3) 🌒</div>
        <div id="p3d-prologue-subtitle" style="font-family: monospace; font-size: 7.5px; color: #ffd7aa; margin-bottom: 8px;">La Herejía del Sauce Negro y el Juramento de las Nueve</div>
        <img id="p3d-prologue-img" src="/assets/loading/shalem-opening.png" alt="Prólogo" style="width: 100%; height: 140px; object-fit: cover; border-radius: 4px; border: 1px solid #5a3d78; margin-bottom: 9px; background: #08040e;" />
        <div id="p3d-prologue-body" style="font-family: serif; font-size: 9.5px; color: #efe8fa; font-style: italic; line-height: 1.5; margin-bottom: 11px;"></div>
        <div style="display: flex; justify-content: center; gap: 10px;">
          <button id="p3d-prologue-next" style="background: #36194a; color: #ffd700; border: 1.2px solid #d4af37; padding: 5px 14px; border-radius: 4px; font-family: monospace; font-size: 8px; font-weight: bold; cursor: pointer;">SIGUIENTE [E / ESPACIO] ▸</button>
          <button id="p3d-prologue-skip" style="background: #1d1429; color: #bfb2d6; border: 1px solid #5a4475; padding: 5px 11px; border-radius: 4px; font-family: monospace; font-size: 7.5px; cursor: pointer;">SALTAR [ESC]</button>
        </div>
      </div>

      <!-- Official 3D Visual Pack & 22 Turnaround Concept Sheets Modal -->
      <div id="p3d-designs-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(14, 9, 26, 0.98); border: 2px solid #cc66ff; border-radius: 6px; padding: 14px 18px; max-width: 720px; width: 95%; box-shadow: 0 14px 55px rgba(0,0,0,0.98); display: none; z-index: 135; pointer-events: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #9933cc; padding-bottom: 6px; margin-bottom: 8px;">
          <div>
            <div style="font-size: 10.5px; font-weight: bold; color: #f3c6ff; letter-spacing: 0.8px;">
              🎨 PAQUETE DE DISEÑOS OFICIALES — 22 LÁMINAS 3D & 87 SPRITES INTEGRADOS 🎨
            </div>
            <div style="font-family: monospace; font-size: 7.5px; color: #a3ffc7; margin-top: 2px;">
              Sprites animados, retratos, fondos panorámicos y láminas de referencia 3D activos en escena
            </div>
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button id="btn-toggle-visual-style" style="display: ${this.isDeveloperModeVisible ? 'inline-block' : 'none'}; background: #2a1440; color: #f3c6ff; border: 1px solid #cc66ff; border-radius: 3px; padding: 4px 8px; font-family: monospace; font-size: 9px; cursor: pointer; font-weight: bold;">✨ HÉROES SPRITES HD-2D: ACTIVO</button>
            <button id="p3d-designs-close" style="background: #2a1440; color: #ffaaaa; border: 1px solid #7a2222; border-radius: 3px; padding: 3px 10px; font-size: 9.5px; cursor: pointer; font-weight: bold;">[X] CERRAR</button>
          </div>
        </div>
        <!-- Camino B: Live GLB / GLTF 3D Model Loader (Developer Mode [F9] only — separated from Reference Concept Gallery!) -->
        <div id="p3d-glb-dev-bar" style="display: ${this.isDeveloperModeVisible ? 'flex' : 'none'}; justify-content: space-between; align-items: center; gap: 8px; background: rgba(24, 15, 38, 0.92); border: 1px solid #d4af37; border-radius: 4px; padding: 5px 9px; margin-bottom: 8px;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span style="font-family: monospace; font-size: 8.5px; color: #ffd700; font-weight: bold;">📦 DEV MODELO 3D (.GLB):</span>
            <select id="p3d-glb-slot-select" style="background: #12091c; color: #f3c6ff; border: 1px solid #8e44ad; border-radius: 3px; padding: 2px 6px; font-family: monospace; font-size: 8.5px;"></select>
            <button id="btn-upload-glb" style="background: #2b1d3d; color: #ffd700; border: 1px solid #d4af37; border-radius: 3px; padding: 2.5px 8px; font-family: monospace; font-size: 8.5px; font-weight: bold; cursor: pointer;">📂 CARGAR ARCHIVO .GLB</button>
            <input type="file" id="p3d-glb-file-input" accept=".glb,.gltf" style="display: none;" />
          </div>
          <div id="p3d-glb-status" style="font-family: monospace; font-size: 8px; color: #a3ffc7;">
            Auto-detecta public/assets/models/*.glb
          </div>
        </div>
        <div id="p3d-designs-grid" style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; max-height: 250px; overflow-y: auto; padding-right: 4px;">
          <!-- Dynamically filled by renderDesignsModal() -->
        </div>
      </div>

      <!-- Compact Tactical Parchment Compass & Sub-Sector Banner (Readable & Unified with Active Chapter) -->
      <div id="p3d-sector-compass" style="position: absolute; bottom: 68px; left: 50%; transform: translateX(-50%); max-width: 660px; background: rgba(14, 9, 24, 0.90); backdrop-filter: blur(5px); border: 1px solid rgba(212, 175, 55, 0.78); border-radius: 5px; padding: 4px 12px; display: flex; align-items: center; gap: 10px; box-shadow: 0 4px 14px rgba(0,0,0,0.82); pointer-events: none; z-index: 40; transition: bottom 0.3s ease, opacity 0.35s ease;">
        <div id="p3d-sector-name" style="font-size: 10.5px; font-weight: bold; color: #ffd700; letter-spacing: 0.4px; white-space: nowrap;">
          ❖ ATRIO DE SAN JUDE · CAPÍTULO I
        </div>
        <div style="width: 1px; height: 12px; background: #5a3d78; flex-shrink: 0;"></div>
        <div id="p3d-shalem-guide" style="font-family: 'Inter', system-ui, sans-serif; font-size: 10.5px; color: #a3ffc7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
          ✦ Auxilia a los enfermos junto al atrio o sigue los faroles del sendero oriental hacia el Viejo Roble
        </div>
      </div>

      <!-- Chapter XX Interactive Moral Dilemma Modal (Before Astaroth in Act V) -->
      <div id="p3d-moral-dilemma-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(12, 6, 22, 0.98); border: 2px solid #88eeff; border-radius: 6px; padding: 16px 20px; max-width: 580px; width: 92%; box-shadow: 0 14px 60px rgba(0,0,0,0.98); display: none; z-index: 160; pointer-events: auto; text-align: center;">
        <div style="font-size: 10.5px; font-weight: bold; color: #88eeff; letter-spacing: 1px; margin-bottom: 6px; border-bottom: 1px solid #3d5a78; padding-bottom: 6px;">
          🌌 CAPÍTULO XX: EL DILEMA DEL SOL NEGRO — ASTAROTH Y LA DOBLE SANGRE 🌌
        </div>
        <div style="font-family: serif; font-size: 9.5px; color: #ede6f5; font-style: italic; line-height: 1.48; margin-bottom: 10px;">
          «La voz de Astaroth retumba desde el Sol Negro: "Si me destruyes, hijo de mi sombra, tu propia sangre demoníaca morirá contigo. ¿Por qué defiendes un mundo que llamó bruja a Khaterine, que encerró a Elowen en sal y que os teme como a monstruos? Toma mi Trono de Ceniza y reina sobre ellos."»
        </div>
        <div style="font-family: monospace; font-size: 7.8px; color: #ffd700; margin-bottom: 12px;">
          ✦ Elige el destino final de Thomas, Khaterine, Elowen y Shalem en el Altar de la Comunión:
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <button id="btn-dilemma-canon" style="background: linear-gradient(90deg, #1b3848, #2b1d48); color: #88eeff; border: 1.5px solid #88eeff; border-radius: 4px; padding: 7px 12px; font-family: 'Cinzel', serif; font-size: 8.2px; font-weight: bold; cursor: pointer; text-align: left; line-height: 1.35;">
            🌅 OPCIÓN 1 (CANON): «¡Solo la Oscuridad que elija amar será la única Luz en las Tinieblas!»<br/>
            <span style="font-family: monospace; font-size: 7px; color: #a3ffc7; font-weight: normal;">→ Forja Alba Gris (+100% Daño Crítico), Shalem rompe su pacto como León de Brasas y desata el Primer Amanecer.</span>
          </button>
          <button id="btn-dilemma-eclipse" style="background: rgba(38, 12, 22, 0.95); color: #ff99bb; border: 1.2px solid #cc3366; border-radius: 4px; padding: 7px 12px; font-family: 'Cinzel', serif; font-size: 8.2px; font-weight: bold; cursor: pointer; text-align: left; line-height: 1.35;">
            🌑 OPCIÓN 2 (ALTERNATIVA): «Reclamar el Trono del Sol Negro — El Eclipse Perpetuo de Ceniza»<br/>
            <span style="font-family: monospace; font-size: 7px; color: #dcb4c5; font-weight: normal;">→ Contempla el desenlace alternativo oscuro y luego regresa al Altar de la Comunión cuando lo desees.</span>
          </button>
        </div>
      </div>

      <!-- Dialogue Toast (Bottom Center, Auto-Fading + Dismissible, Readable Typography) -->
      <div id="p3d-dialogue-toast-container" style="position: absolute; bottom: 26px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; background: rgba(12, 8, 22, 0.94); backdrop-filter: blur(5px); border: 1.2px solid #d4af37; border-radius: 5px; padding: 6px 12px; max-width: 600px; width: 84%; box-shadow: 0 6px 22px rgba(0,0,0,0.88); transition: opacity 0.35s ease, transform 0.35s ease; pointer-events: auto;">
        <img id="p3d-dialogue-portrait" src="/assets/characters/portrait_shalem.png" alt="Retrato Hablante" style="width: 36px; height: 36px; border: 1.2px solid #d4af37; border-radius: 4px; object-fit: cover; object-position: center; flex-shrink: 0; image-rendering: pixelated;" />
        <div id="p3d-dialogue-toast" style="font-family: 'Inter', Georgia, sans-serif; font-size: 11px; color: #efe6fc; line-height: 1.38; flex: 1;">
          <span style="color: #ffd700; font-weight: bold;">Shalem:</span> «Alba de niebla en Oakhaven. Auxilia a los enfermos junto al atrio <span style="color:#b8ff99;">[E]</span> y sigue los faroles del sendero oriental hacia el <span style="color:#ffe499;">Viejo Roble</span> para ver a Elowen.»
        </div>
        <button id="p3d-toast-close" title="Ocultar aviso" style="background: transparent; color: #c4b0dc; border: none; padding: 0 4px; font-size: 14px; cursor: pointer; flex-shrink: 0; line-height: 1;">×</button>
      </div>

      <!-- Dynamic Screen Post-FX Overlays -->
      <div id="p3d-damage-vignette" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; box-shadow: inset 0 0 85px 35px rgba(220, 20, 20, 0.85); opacity: 0; transition: opacity 0.08s ease; z-index: 210;"></div>
      <div id="p3d-slowmo-vignette" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; box-shadow: inset 0 0 95px 30px rgba(0, 220, 255, 0.52); background: radial-gradient(circle, transparent 52%, rgba(45, 18, 95, 0.34) 100%); opacity: 0; transition: opacity 0.14s ease; z-index: 215;"></div>
      <div id="p3d-holy-flash" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; background: radial-gradient(circle, rgba(255, 235, 130, 0.75) 0%, rgba(200, 240, 255, 0.4) 60%, transparent 100%); opacity: 0; transition: opacity 0.1s ease; z-index: 220;"></div>

      <!-- Subterranean Zone Transition Overlay -->
      <div id="p3d-zone-transition" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: #05040a; opacity: 0; pointer-events: none; transition: opacity 0.35s ease; z-index: 250; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;">
        <div id="p3d-zone-title" style="font-family: 'Cinzel', Georgia, serif; font-size: 18px; font-weight: bold; color: #ffd700; letter-spacing: 2px; margin-bottom: 8px; text-shadow: 0 0 15px rgba(255,215,0,0.6);"></div>
        <div id="p3d-zone-subtitle" style="font-family: Georgia, serif; font-size: 11px; font-style: italic; color: #c5b4db; letter-spacing: 1px;"></div>
      </div>

      <!-- Bottom Controls Bar -->
      <div id="p3d-controls-bar" style="position: absolute; bottom: 3px; left: 50%; transform: translateX(-50%); max-width: 96%; background: rgba(8, 4, 14, 0.88); border: 1px solid rgba(90, 61, 120, 0.58); border-radius: 4px; padding: 3px 10px; font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #d5c7eb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: opacity 0.35s ease;">
        WASD: Mover · J/K: Ataque/Pesado · L: Parry · Espacio: Esquiva · E: Interactuar · R: Fijar · TAB: Héroe · X: Menú · ESC: Pausa
      </div>

      <!-- Golden Non-Blocking Canonical Achievement Unlock Toast -->
      <div id="p3d-achievement-toast" style="position: absolute; top: 46px; right: 10px; max-width: 245px; background: linear-gradient(135deg, rgba(36, 22, 10, 0.96), rgba(18, 10, 28, 0.96)); border: 1.4px solid #ffd700; border-radius: 5px; padding: 7px 10px; box-shadow: 0 8px 26px rgba(0,0,0,0.92); pointer-events: none; opacity: 0; transform: translateY(-8px); transition: opacity 0.35s ease, transform 0.35s ease; z-index: 82;">
        <div style="font-family: monospace; font-size: 8.5px; color: #88ffaa; letter-spacing: 0.8px; margin-bottom: 2px;">✦ HAZAÑA CANÓNICA DESBLOQUEADA ✦</div>
        <div id="p3d-ach-title" style="font-size: 10.5px; font-weight: bold; color: #ffd700; margin-bottom: 2px;">🏆 HAZAÑA</div>
        <div id="p3d-ach-desc" style="font-family: 'Inter', sans-serif; font-size: 9.5px; color: #e8dcf5; line-height: 1.3;"></div>
      </div>

      <!-- Tactical Circular Mini-Radar + Symbol Legend (Bottom Right) -->
      <div id="p3d-minimap-wrap" title="Radar Táctico: Verde=Tú · Rombo Oro=Destino · Cian=Aliado · Rojo=Enemigo" style="position: absolute; bottom: 26px; right: 10px; display: flex; flex-direction: column; align-items: center; gap: 3px; pointer-events: none; z-index: 42; transition: opacity 0.35s ease;">
        <canvas id="p3d-minimap-canvas" width="76" height="76" style="width: 76px; height: 76px; display: block;"></canvas>
        <div style="background: rgba(10, 6, 18, 0.88); border: 1px solid rgba(212, 175, 55, 0.55); border-radius: 3px; padding: 1.5px 6px; font-family: 'JetBrains Mono', monospace; font-size: 8.5px; color: #e6dcf5; white-space: nowrap;">
          <span style="color:#44ff99;">▲</span>Tú <span style="color:#ffd700;">◆</span>Destino <span style="color:#ff5544;">●</span>Rival
        </div>
      </div>

      <!-- Gothic Pause Menu, Interactive Controls, Settings & Chronicle Achievements Modal ([ESC]) -->
      <div id="p3d-pause-modal" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(11, 7, 22, 0.98); backdrop-filter: blur(8px); border: 2px solid #d4af37; border-radius: 6px; padding: 12px 16px; max-width: 560px; width: 92%; box-shadow: 0 16px 60px rgba(0,0,0,0.98); display: none; z-index: 165; pointer-events: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #482f5e; padding-bottom: 6px; margin-bottom: 8px;">
          <div style="font-size: 10.5px; font-weight: bold; color: #ffd700; letter-spacing: 1px;">
            ⏸ PAUSA — THE LIGHT IN THE DARKNESS (3D)
          </div>
          <button id="p3d-pause-resume" style="background: #143822; color: #a3ffc7; border: 1.2px solid #2ecc71; border-radius: 3px; padding: 3px 10px; font-family: monospace; font-size: 7.5px; cursor: pointer; font-weight: bold;">▶ REANUDAR [ESC]</button>
        </div>

        <div style="display: flex; gap: 6px; margin-bottom: 8px;">
          <button id="p3d-pause-tab-controls" style="flex: 1; background: #3b2812; color: #ffd7aa; border: 1px solid #d49a37; border-radius: 4px; padding: 4px 8px; font-family: monospace; font-size: 7.4px; font-weight: bold; cursor: pointer;">⚔ CONTROLES & AJUSTES</button>
          <button id="p3d-pause-tab-chronicle" style="flex: 1; background: #1a162b; color: #dcd0ea; border: 1px solid #5a3d78; border-radius: 4px; padding: 4px 8px; font-family: monospace; font-size: 7.4px; font-weight: bold; cursor: pointer;">🏆 CRÓNICA & HAZAÑAS (0/10)</button>
        </div>

        <!-- Pane 1: Controls & Real-Time Settings -->
        <div id="p3d-pause-pane-controls">
          <div id="p3d-now-playing" style="background: rgba(34, 21, 52, 0.88); border: 1px solid #9e7b36; border-radius: 4px; padding: 4px 8px; margin-bottom: 6px; font-family: monospace; font-size: 7.1px; color: #ffe494; text-align: center;">
            ♪ Ahora suena: «Epic Walk on the Albion» — Kevin (BSO Real)
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 7px 10px; background: rgba(24, 15, 38, 0.78); border: 1px solid #4d356b; border-radius: 4px; padding: 7px 10px; margin-bottom: 8px;">
            <div>
              <div style="display:flex; justify-content:space-between; font-family:monospace; font-size:7px; color:#ffd700; margin-bottom:2px;">
                <span>🔊 VOLUMEN MAESTRO</span>
                <span id="p3d-volume-val">85%</span>
              </div>
              <input id="p3d-volume-slider" type="range" min="0" max="100" value="85" style="width:100%; accent-color:#d4af37; cursor:pointer;" />
            </div>
            <div>
              <div style="display:flex; justify-content:space-between; font-family:monospace; font-size:7px; color:#ffe082; margin-bottom:2px;">
                <span>♪ MÚSICA (OST)</span>
                <span id="p3d-music-val">80%</span>
              </div>
              <input id="p3d-music-slider" type="range" min="0" max="100" value="80" style="width:100%; accent-color:#e6b85c; cursor:pointer;" />
            </div>
            <div>
              <div style="display:flex; justify-content:space-between; font-family:monospace; font-size:7px; color:#d2bfff; margin-bottom:2px;">
                <span>⚔ EFECTOS (SFX)</span>
                <span id="p3d-sfx-val">90%</span>
              </div>
              <input id="p3d-sfx-slider" type="range" min="0" max="100" value="90" style="width:100%; accent-color:#9b6bff; cursor:pointer;" />
            </div>
            <div>
              <div style="display:flex; justify-content:space-between; font-family:monospace; font-size:7px; color:#99ddff; margin-bottom:2px;">
                <span>🌫 AMBIENTE · 🎥 CÁMARA</span>
                <span><span id="p3d-ambient-val">55%</span> · <span id="p3d-camsens-val">1.0x</span></span>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px;">
                <input id="p3d-ambient-slider" type="range" min="0" max="100" value="55" style="width:100%; accent-color:#5cc4d6; cursor:pointer;" />
                <input id="p3d-camsens-slider" type="range" min="50" max="200" value="100" style="width:100%; accent-color:#66ccff; cursor:pointer;" />
              </div>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 7px; font-family: monospace; font-size: 6.9px; color: #e2d8f0; margin-bottom: 10px;">
            <div style="background: rgba(20, 12, 32, 0.8); border: 1px solid #3d2852; border-radius: 4px; padding: 6px 8px; line-height: 1.5;">
              <div style="color:#ffd700; font-weight:bold; margin-bottom:3px;">⚔ COMBATE DE THOMAS & KHATERINE</div>
              • <b>[J] x3</b>: Combo 3 Golpes (x1.0 -> x1.18 -> x1.48)<br/>
              • <b>[K]</b>: Ataque Pesado (+15% tras Combo II/III)<br/>
              • <b>[L]</b>: Guardia / <b>Parry Perfecto</b> en el impacto<br/>
              • <b>[Espacio]</b>: <b>Esquiva Perfecta</b> (Cámara Lenta +50%)<br/>
              • <b>[E]</b>: Interactuar / Hablar / Remate Crítico
            </div>
            <div style="background: rgba(20, 12, 32, 0.8); border: 1px solid #3d2852; border-radius: 4px; padding: 6px 8px; line-height: 1.5;">
              <div style="color:#d999ff; font-weight:bold; margin-bottom:3px;">🏹 ARSENAL, CÁMARA & MENÚS</div>
              • <b>[TAB]</b>: Alternar Thomas / Khaterine<br/>
              • <b>[1 / 2 / 3]</b> (Khaterine): Abisal / Fuego / Plata<br/>
              • <b>[T]</b>: Lanzar Espada (traba Gran Crisol) · <b>[U]</b>: Eco<br/>
              • <b>[R] / Clic Der.</b>: Fijar Objetivo · <b>[C]</b>: Cámara<br/>
              • <b>[X]</b>: Menú Compacto · <b>[Z]</b>: HUD Mínimo · <b>[V]</b>: .GLB
            </div>
          </div>

          <div style="background: rgba(16, 26, 34, 0.85); border: 1px solid #2e6d8c; border-radius: 4px; padding: 5px 8px; margin-bottom: 8px; font-family: monospace; font-size: 6.7px; color: #b8eeff; line-height: 1.4;">
            <div id="p3d-gamepad-status" style="color: #88ffaa; font-weight: bold; margin-bottom: 2px;">🎮 MANDO USB / BLUETOOTH: Compatible (Conecta y pulsa cualquier botón)</div>
            Stick Izq: Mover 360° · Stick Der: Cámara · <b>X/□</b>: Combo · <b>Y/△</b>: Pesado · <b>B/○</b>: Esquivar · <b>A/✕</b>: Interactuar · <b>LB</b>: Parry · <b>RB</b>: Lanzar/Eco · <b>LT</b>: Bálsamo · <b>RT</b>: Héroe · <b>R3</b>: Fijar · <b>Start</b>: Pausa
          </div>

          <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;">
            <button id="p3d-pause-save" style="background: #1c2538; color: #99ddff; border: 1px solid #3b6b99; border-radius: 4px; padding: 5px 6px; font-family: monospace; font-size: 7px; font-weight: bold; cursor: pointer;">💾 GUARDAR SANTUARIO</button>
            <button id="p3d-pause-new-campaign" style="background: #2f200e; color: #ffd7aa; border: 1px solid #d49a37; border-radius: 4px; padding: 5px 6px; font-family: monospace; font-size: 7px; font-weight: bold; cursor: pointer;">🔄 NUEVA CAMPAÑA</button>
            <button id="p3d-pause-exit-2d" style="background: #331426; color: #ff99bb; border: 1px solid #aa3366; border-radius: 4px; padding: 5px 6px; font-family: monospace; font-size: 7px; font-weight: bold; cursor: pointer;">⮌ MENÚ PRINCIPAL 2D</button>
          </div>
          <button id="p3d-pause-lang" style="width: 100%; margin-top: 6px; background: #14243a; color: #9fd8ff; border: 1px solid #3f7fbf; border-radius: 4px; padding: 5px 6px; font-family: monospace; font-size: 7.4px; font-weight: bold; cursor: pointer;">🌐 IDIOMA: ESPAÑOL [CAMBIAR A ENGLISH]</button>

        </div>

        <!-- Pane 2: Canonical Chronicle & 10 Achievements -->
        <div id="p3d-pause-pane-chronicle" style="display: none;">
          <div id="p3d-chronicle-summary" style="background: rgba(34, 22, 12, 0.85); border: 1px solid #d4af37; border-radius: 4px; padding: 6px 9px; margin-bottom: 7px;"></div>
          <div id="p3d-chronicle-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px; max-height: 205px; overflow-y: auto; padding-right: 3px;"></div>
        </div>
      </div>
    `;

    // Rewrite all relative `/assets/...` DOM image paths against runtime Vite BASE_URL (itch.io / GH Pages / Desktop)
    this.uiOverlay.querySelectorAll('img').forEach(img => {
      const rawSrc = img.getAttribute('src');
      if (rawSrc && rawSrc.startsWith('/assets/')) {
        img.setAttribute('src', resolvePublicAssetUrl(rawSrc));
      }
    });

    this.container.appendChild(this.uiOverlay);

    // Live JSON i18n (ES ↔ EN) for every HUD, modal, dialogue, objective & floating text of the 3D overlay
    this.i18nDomTranslator?.dispose();
    this.i18nDomTranslator = new I18nDomTranslator(this.uiOverlay);
    this.i18nDomTranslator.start();
    const toggleLocale = (ev: Event) => {
      ev.stopPropagation();
      i18n.toggleLocale();
      this.audio.playSfx('menu_select');
    };
    this.uiOverlay.querySelector('#btn-toggle-lang')?.addEventListener('click', toggleLocale);
    this.uiOverlay.querySelector('#p3d-pause-lang')?.addEventListener('click', toggleLocale);

    // Button interactions
    const btnPlay2dDirect = this.uiOverlay.querySelector('#btn-play-2d-direct') as HTMLButtonElement | null;
    if (btnPlay2dDirect) {
      btnPlay2dDirect.addEventListener('click', () => {
        if ((window as any).exit3DPrototype) {
          (window as any).exit3DPrototype(true);
        } else {
          this.exit();
        }
      });
    }

    const btnReturn = this.uiOverlay.querySelector('#btn-return-2d') as HTMLButtonElement;
    btnReturn.addEventListener('click', () => this.exit());

    this.designsModalEl = this.uiOverlay.querySelector('#p3d-designs-modal') as HTMLDivElement;
    const btnToggleDesigns = this.uiOverlay.querySelector('#btn-toggle-designs') as HTMLButtonElement | null;
    if (btnToggleDesigns) {
      btnToggleDesigns.addEventListener('click', () => this.toggleDesignsModal());
    }
    const btnDesignsClose = this.uiOverlay.querySelector('#p3d-designs-close') as HTMLButtonElement | null;
    if (btnDesignsClose) {
      btnDesignsClose.addEventListener('click', () => this.toggleDesignsModal());
    }
    const btnToggleVisualStyle = this.uiOverlay.querySelector('#btn-toggle-visual-style') as HTMLButtonElement | null;
    if (btnToggleVisualStyle) {
      btnToggleVisualStyle.addEventListener('click', () => {
        const isRig3D = this.visualDesigns.toggleVisualStyle();
        btnToggleVisualStyle.innerText = isRig3D ? '🧊 HÉROES RIG 3D + DISEÑOS: ACTIVO' : '✨ HÉROES SPRITES HD-2D: ACTIVO';
        btnToggleVisualStyle.style.background = isRig3D ? '#143822' : '#2a1440';
        this.spawnFloatingText(
          this.playerGroup.position,
          isRig3D ? '🧊 Rig 3D Articulado Gótico + Vistas Oficiales' : '✨ Sprites HD-2D + Vistas Oficiales',
          '#f3c6ff'
        );
      });
    }

    this.moralDilemmaModalEl = this.uiOverlay.querySelector('#p3d-moral-dilemma-modal') as HTMLDivElement;
    const btnDilemmaCanon = this.uiOverlay.querySelector('#btn-dilemma-canon') as HTMLButtonElement | null;
    if (btnDilemmaCanon) {
      btnDilemmaCanon.addEventListener('click', () => this.resolveChapter20MoralDilemma('canon'));
    }
    const btnDilemmaEclipse = this.uiOverlay.querySelector('#btn-dilemma-eclipse') as HTMLButtonElement | null;
    if (btnDilemmaEclipse) {
      btnDilemmaEclipse.addEventListener('click', () => this.resolveChapter20MoralDilemma('eclipse'));
    }

    const btnHero = this.uiOverlay.querySelector('#btn-toggle-hero') as HTMLButtonElement;
    if (btnHero) {
      btnHero.addEventListener('click', () => this.toggleHero());
    }

    const btnAudio = this.uiOverlay.querySelector('#btn-toggle-audio') as HTMLButtonElement;
    if (btnAudio) {
      const initiallyMuted = this.audio.getIsMuted();
      btnAudio.innerText = initiallyMuted ? '🔇 [M] AUDIO: MUDO' : '🎵 [M] AUDIO: ACTIVO';
      btnAudio.style.background = initiallyMuted ? '#2b1010' : '#142a1f';
      btnAudio.style.color = initiallyMuted ? '#ff9999' : '#a3ffc7';
      btnAudio.style.borderColor = initiallyMuted ? '#c0392b' : '#27ae60';
      btnAudio.addEventListener('click', () => this.toggleAudio());
    }

    const btnInv = this.uiOverlay.querySelector('#btn-toggle-inventory') as HTMLButtonElement;
    if (btnInv) {
      btnInv.addEventListener('click', () => this.toggleInventoryModal());
    }

    const btnQuickBalm = this.uiOverlay.querySelector('#btn-quick-balm') as HTMLButtonElement;
    if (btnQuickBalm) {
      btnQuickBalm.addEventListener('click', () => this.useQuickConsumable());
    }

    const btnAlchemy = this.uiOverlay.querySelector('#btn-toggle-alchemy') as HTMLButtonElement;
    if (btnAlchemy) {
      btnAlchemy.addEventListener('click', () => this.toggleAlchemyModal());
    }

    const btnSkills = this.uiOverlay.querySelector('#btn-toggle-skills') as HTMLButtonElement;
    if (btnSkills) {
      btnSkills.addEventListener('click', () => this.toggleSkillTreeModal());
    }

    const btnSanctuary = this.uiOverlay.querySelector('#btn-save-sanctuary') as HTMLButtonElement;
    if (btnSanctuary) {
      btnSanctuary.addEventListener('click', () => this.executeSanctuarySave());
    }

    const btnCam = this.uiOverlay.querySelector('#btn-toggle-cam') as HTMLButtonElement;
    btnCam.addEventListener('click', () => {
      this.toggleCameraMode();
      btnCam.innerText = `🎥 [C] ${this.cameraMode === 'isometric' ? 'OBLICUA' : '3ª PERS.'}`;
    });

    const btnLockOn = this.uiOverlay.querySelector('#btn-toggle-lockon') as HTMLButtonElement | null;
    if (btnLockOn) {
      btnLockOn.addEventListener('click', () => this.toggleLockOn());
    }

    const btnDbgColina = this.uiOverlay.querySelector('#btn-dbg-colina') as HTMLButtonElement | null;
    if (btnDbgColina) {
      btnDbgColina.addEventListener('click', () => {
        this.hudCompactController.closeDrawers();
        this.syncCompactHudUI();
        if (this.astarothEncounter.isDefeated) {
          this.triggerFirstDawnPlayableEpilogue();
          return;
        }
        this.dungeonAreaManager.exitToSurface();
        this.setPlayerPosition(8.8, 2.2, 5.0);
        this.playerGroup.rotation.y = -Math.PI / 2;
        this.cameraYaw = -Math.PI / 2;
        this.targetCameraYaw = -Math.PI / 2;
        this.updateProximityInteractions();
      });
    }

    // Compact HUD & Collapsible Drawer Bindings
    this.hudTopLeftEl = this.uiOverlay.querySelector('#p3d-hud-top-left') as HTMLDivElement;
    this.hudTopRightEl = this.uiOverlay.querySelector('#p3d-hud-top-right') as HTMLDivElement;
    this.compactMenuDrawerEl = this.uiOverlay.querySelector('#p3d-compact-menu-drawer') as HTMLDivElement;
    this.devDrawerEl = this.uiOverlay.querySelector('#p3d-dev-drawer') as HTMLDivElement;
    this.controlsBarEl = this.uiOverlay.querySelector('#p3d-controls-bar') as HTMLDivElement;
    this.sectorCompassEl = this.uiOverlay.querySelector('#p3d-sector-compass') as HTMLDivElement;
    this.dialogueToastContainerEl = this.uiOverlay.querySelector('#p3d-dialogue-toast-container') as HTMLDivElement;
    this.soundscapeTitleEl = this.uiOverlay.querySelector('#p3d-soundscape-title') as HTMLDivElement;
    this.soundscapeAtmosEl = this.uiOverlay.querySelector('#p3d-soundscape-atmos') as HTMLDivElement;
    this.pauseModalEl = this.uiOverlay.querySelector('#p3d-pause-modal') as HTMLDivElement;
    this.achievementToastEl = this.uiOverlay.querySelector('#p3d-achievement-toast') as HTMLDivElement;
    this.minimapWrapEl = this.uiOverlay.querySelector('#p3d-minimap-wrap') as HTMLDivElement;
    this.minimapCanvasEl = this.uiOverlay.querySelector('#p3d-minimap-canvas') as HTMLCanvasElement;
    this.gamepadStatusEl = this.uiOverlay.querySelector('#p3d-gamepad-status') as HTMLDivElement;

    const btnOpenChronicle = this.uiOverlay.querySelector('#btn-open-chronicle') as HTMLButtonElement | null;
    if (btnOpenChronicle) {
      btnOpenChronicle.addEventListener('click', () => this.togglePauseModal('chronicle'));
    }
    const btnPauseResume = this.uiOverlay.querySelector('#p3d-pause-resume') as HTMLButtonElement | null;
    if (btnPauseResume) {
      btnPauseResume.addEventListener('click', () => this.togglePauseModal());
    }
    const btnPauseTabControls = this.uiOverlay.querySelector('#p3d-pause-tab-controls') as HTMLButtonElement | null;
    if (btnPauseTabControls) {
      btnPauseTabControls.addEventListener('click', () => {
        this.pauseActiveTab = 'controls';
        this.renderPauseModalState();
      });
    }
    const btnPauseTabChronicle = this.uiOverlay.querySelector('#p3d-pause-tab-chronicle') as HTMLButtonElement | null;
    if (btnPauseTabChronicle) {
      btnPauseTabChronicle.addEventListener('click', () => {
        this.pauseActiveTab = 'chronicle';
        this.renderPauseModalState();
      });
    }
    const volSlider = this.uiOverlay.querySelector('#p3d-volume-slider') as HTMLInputElement | null;
    const volVal = this.uiOverlay.querySelector('#p3d-volume-val') as HTMLSpanElement | null;
    if (volSlider) {
      volSlider.addEventListener('input', () => {
        const pct = parseInt(volSlider.value, 10);
        this.audio.setMasterVolume(pct / 100);
        if (volVal) volVal.innerText = `${pct}%`;
      });
    }
    const musSlider = this.uiOverlay.querySelector('#p3d-music-slider') as HTMLInputElement | null;
    const musVal = this.uiOverlay.querySelector('#p3d-music-val') as HTMLSpanElement | null;
    if (musSlider) {
      musSlider.addEventListener('input', () => {
        const pct = parseInt(musSlider.value, 10);
        this.audio.setMusicVolume(pct / 100);
        if (musVal) musVal.innerText = `${pct}%`;
      });
    }
    const sfxSlider = this.uiOverlay.querySelector('#p3d-sfx-slider') as HTMLInputElement | null;
    const sfxVal = this.uiOverlay.querySelector('#p3d-sfx-val') as HTMLSpanElement | null;
    if (sfxSlider) {
      sfxSlider.addEventListener('input', () => {
        const pct = parseInt(sfxSlider.value, 10);
        this.audio.setSfxVolume(pct / 100);
        if (sfxVal) sfxVal.innerText = `${pct}%`;
      });
    }
    const ambSlider = this.uiOverlay.querySelector('#p3d-ambient-slider') as HTMLInputElement | null;
    const ambVal = this.uiOverlay.querySelector('#p3d-ambient-val') as HTMLSpanElement | null;
    if (ambSlider) {
      ambSlider.addEventListener('input', () => {
        const pct = parseInt(ambSlider.value, 10);
        this.audio.setAmbientVolume(pct / 100);
        if (ambVal) ambVal.innerText = `${pct}%`;
      });
    }
    const sensSlider = this.uiOverlay.querySelector('#p3d-camsens-slider') as HTMLInputElement | null;
    const sensVal = this.uiOverlay.querySelector('#p3d-camsens-val') as HTMLSpanElement | null;
    if (sensSlider) {
      sensSlider.addEventListener('input', () => {
        const val = Math.max(50, Math.min(200, parseInt(sensSlider.value, 10))) / 100;
        this.cameraSensitivity = val;
        if (sensVal) sensVal.innerText = `${val.toFixed(1)}x`;
      });
    }
    const btnPauseSave = this.uiOverlay.querySelector('#p3d-pause-save') as HTMLButtonElement | null;
    if (btnPauseSave) {
      btnPauseSave.addEventListener('click', () => {
        this.togglePauseModal();
        this.executeSanctuarySave();
      });
    }
    const btnPauseNew = this.uiOverlay.querySelector('#p3d-pause-new-campaign') as HTMLButtonElement | null;
    if (btnPauseNew) {
      btnPauseNew.addEventListener('click', () => {
        this.togglePauseModal();
        this.resetAndStartNew3DCampaign();
      });
    }
    const btnPauseExit = this.uiOverlay.querySelector('#p3d-pause-exit-2d') as HTMLButtonElement | null;
    if (btnPauseExit) {
      btnPauseExit.addEventListener('click', () => this.exit());
    }

    const btnCompactMenu = this.uiOverlay.querySelector('#btn-toggle-compact-menu') as HTMLButtonElement | null;
    if (btnCompactMenu) {
      btnCompactMenu.addEventListener('click', () => {
        this.hudCompactController.toggleDrawer('menu');
        this.syncCompactHudUI();
        this.audio.playSfx('menu_select');
      });
    }
    const btnDevDrawer = this.uiOverlay.querySelector('#btn-toggle-dev-drawer') as HTMLButtonElement | null;
    if (btnDevDrawer) {
      btnDevDrawer.addEventListener('click', () => {
        this.hudCompactController.toggleDrawer('dev');
        this.syncCompactHudUI();
        this.audio.playSfx('menu_select');
      });
    }
    const btnMinimalHud = this.uiOverlay.querySelector('#btn-toggle-minimal-hud') as HTMLButtonElement | null;
    if (btnMinimalHud) {
      btnMinimalHud.addEventListener('click', () => {
        const isMinimal = this.hudCompactController.toggleMinimalHud();
        this.syncCompactHudUI();
        this.audio.playSfx('menu_select');
        this.spawnFloatingText(
          this.playerGroup.position,
          isMinimal ? '👁️ HUD MÍNIMO ACTIVO ([Z] PARA RESTAURAR)' : '👁️ HUD COMPLETO RESTAURADO',
          '#ffd700'
        );
      });
    }
    const btnQuestCollapse = this.uiOverlay.querySelector('#btn-toggle-quest-collapse') as HTMLButtonElement | null;
    if (btnQuestCollapse) {
      btnQuestCollapse.addEventListener('click', (ev: MouseEvent) => {
        ev.stopPropagation();
        this.hudCompactController.toggleQuestTrackerCollapsed();
        this.syncCompactHudUI();
      });
    }
    const btnToastClose = this.uiOverlay.querySelector('#p3d-toast-close') as HTMLButtonElement | null;
    if (btnToastClose) {
      btnToastClose.addEventListener('click', () => {
        this.hudCompactController.dismissDialogueToast();
        this.syncCompactHudUI();
      });
    }

    const questTracker = this.uiOverlay.querySelector('#p3d-quest-tracker') as HTMLDivElement | null;
    if (questTracker) {
      questTracker.addEventListener('click', () => this.toggleCompendiumModal());
    }

    this.chapterBannerEl = this.uiOverlay.querySelector('#p3d-chapter-banner') as HTMLDivElement;
    this.prologueModalEl = this.uiOverlay.querySelector('#p3d-prologue-modal') as HTMLDivElement;
    const btnPrologueNext = this.uiOverlay.querySelector('#p3d-prologue-next') as HTMLButtonElement | null;
    if (btnPrologueNext) {
      btnPrologueNext.addEventListener('click', () => this.advancePrologueSlide());
    }
    const btnPrologueSkip = this.uiOverlay.querySelector('#p3d-prologue-skip') as HTMLButtonElement | null;
    if (btnPrologueSkip) {
      btnPrologueSkip.addEventListener('click', () => this.closePrologueModal());
    }
    const btnReplayPrologue = this.uiOverlay.querySelector('#btn-replay-prologue') as HTMLButtonElement | null;
    if (btnReplayPrologue) {
      btnReplayPrologue.addEventListener('click', () => {
        if (this.isCompendiumOpen) this.toggleCompendiumModal();
        this.openPrologueModal(0);
      });
    }
    const btnResetCampaign = this.uiOverlay.querySelector('#btn-reset-campaign') as HTMLButtonElement | null;
    if (btnResetCampaign) {
      btnResetCampaign.addEventListener('click', () => {
        this.resetAndStartNew3DCampaign();
      });
    }

    // Camino B: Populate GLB Slot Select & Bind File Uploader
    const glbSelect = this.uiOverlay.querySelector('#p3d-glb-slot-select') as HTMLSelectElement | null;
    const btnUploadGlb = this.uiOverlay.querySelector('#btn-upload-glb') as HTMLButtonElement | null;
    const glbInput = this.uiOverlay.querySelector('#p3d-glb-file-input') as HTMLInputElement | null;
    const glbStatus = this.uiOverlay.querySelector('#p3d-glb-status') as HTMLDivElement | null;
    if (glbSelect) {
      Object.values(CANONICAL_GLB_SLOTS).forEach(slot => {
        const opt = document.createElement('option');
        opt.value = slot.id;
        opt.innerText = `${slot.label} (${slot.id}.glb)`;
        glbSelect.appendChild(opt);
      });
    }
    if (btnUploadGlb && glbInput) {
      btnUploadGlb.addEventListener('click', () => glbInput.click());
      glbInput.addEventListener('change', async () => {
        const file = glbInput.files?.[0];
        const slotId = (glbSelect?.value || 'thomas') as CanonicalGlbSlotId;
        if (!file) return;
        if (glbStatus) glbStatus.innerText = `Cargando ${file.name}...`;
        const ok = await this.modelLoader3D.loadSlotFromFile(slotId, file);
        if (glbStatus) {
          glbStatus.innerText = ok
            ? `✓ ${CANONICAL_GLB_SLOTS[slotId].label} actualizado con ${file.name}`
            : `✗ Error al leer ${file.name}`;
          glbStatus.style.color = ok ? '#88ffaa' : '#ff7777';
        }
        if (ok) {
          this.audio.playHolyFlash?.();
          this.spawnFloatingText(this.playerGroup.position, `📦 ¡MODELO 3D .GLB APLICADO A ${slotId.toUpperCase()}!`, '#ffd700');
        }
        glbInput.value = '';
      });
    }

    const btnTriggerSiege = this.uiOverlay.querySelector('#btn-trigger-siege') as HTMLButtonElement | null;
    if (btnTriggerSiege) {
      btnTriggerSiege.addEventListener('click', () => {
        this.triggerOakhavenMidnightSiege();
      });
    }

    // Crypts Inspection Debug Buttons
    const btnDbgPortal = this.uiOverlay.querySelector('#btn-dbg-portal') as HTMLButtonElement | null;
    if (btnDbgPortal) {
      btnDbgPortal.addEventListener('click', () => {
        this.openCemeteryGate();
        this.setPlayerPosition(0, 0, -44);
        this.updateProximityInteractions();
      });
    }

    const btnDbgCriptas = this.uiOverlay.querySelector('#btn-dbg-criptas') as HTMLButtonElement | null;
    if (btnDbgCriptas) {
      btnDbgCriptas.addEventListener('click', () => {
        this.transitionToArea('crypts_interior');
        setTimeout(() => {
          this.setPlayerPosition(-1.2, 0, -79);
          this.updateProximityInteractions();
        }, 450);
      });
    }

    const btnDbgSarcofago = this.uiOverlay.querySelector('#btn-dbg-sarcofago') as HTMLButtonElement | null;
    if (btnDbgSarcofago) {
      btnDbgSarcofago.addEventListener('click', () => {
        this.dungeonAreaManager.enterCrypts();
        this.setPlayerPosition(-3.8, 0, -84.2);
        this.interactWithLootSarcophagus();
        this.updateProximityInteractions();
      });
    }

    const btnDbgInquisidor = this.uiOverlay.querySelector('#btn-dbg-inquisidor') as HTMLButtonElement | null;
    if (btnDbgInquisidor) {
      btnDbgInquisidor.addEventListener('click', () => {
        this.dungeonAreaManager.enterCrypts();
        this.setPlayerPosition(0, 0, -99);
        this.updateProximityInteractions();
      });
    }

    const btnDbgDerrota = this.uiOverlay.querySelector('#btn-dbg-derrota') as HTMLButtonElement | null;
    if (btnDbgDerrota) {
      btnDbgDerrota.addEventListener('click', () => {
        this.handleInquisitorDefeat();
      });
    }

    // Act Fast Travel Shortcuts
    const btnDbgCampanario = this.uiOverlay.querySelector('#btn-dbg-campanario') as HTMLButtonElement | null;
    if (btnDbgCampanario) {
      btnDbgCampanario.addEventListener('click', () => {
        this.transitionToArea('belltower_summit');
      });
    }

    const btnDbgPuente = this.uiOverlay.querySelector('#btn-dbg-puente') as HTMLButtonElement | null;
    if (btnDbgPuente) {
      btnDbgPuente.addEventListener('click', () => {
        this.transitionToArea('great_stone_bridge');
      });
    }

    const btnDbgLondinium = this.uiOverlay.querySelector('#btn-dbg-londinium') as HTMLButtonElement | null;
    if (btnDbgLondinium) {
      btnDbgLondinium.addEventListener('click', () => {
        this.transitionToArea('londinium_citadel');
      });
    }

    const btnDbgCatedral = this.uiOverlay.querySelector('#btn-dbg-catedral') as HTMLButtonElement | null;
    if (btnDbgCatedral) {
      btnDbgCatedral.addEventListener('click', () => {
        this.transitionToArea('inverted_cathedral');
      });
    }

    this.enemyHpBarContainer = this.uiOverlay.querySelector('#p3d-enemy-hud') as HTMLDivElement;
    this.enemyHpBarFill = this.uiOverlay.querySelector('#p3d-enemy-hp-fill') as HTMLDivElement;

    this.cultistHpBarContainer = this.uiOverlay.querySelector('#p3d-cultist-hud') as HTMLDivElement;
    this.cultistHpBarFill = this.uiOverlay.querySelector('#p3d-cultist-hp-fill') as HTMLDivElement;

    this.zealotHpBarContainer = this.uiOverlay.querySelector('#p3d-zealot-hud') as HTMLDivElement;
    this.zealotHpBarFill = this.uiOverlay.querySelector('#p3d-zealot-hp-fill') as HTMLDivElement;

    this.skeletonHpBarContainer = this.uiOverlay.querySelector('#p3d-skeleton-hud') as HTMLDivElement;
    this.skeletonHpBarFill = this.uiOverlay.querySelector('#p3d-skeleton-hp-fill') as HTMLDivElement;

    this.inquisitorHpBarContainer = this.uiOverlay.querySelector('#p3d-inquisitor-hud') as HTMLDivElement;
    this.inquisitorHpBarFill = this.uiOverlay.querySelector('#p3d-inquisitor-hp-fill') as HTMLDivElement;
    this.rootProwlerHpBarContainer = this.uiOverlay.querySelector('#p3d-root-prowler-hud') as HTMLDivElement;
    this.rootProwlerHpBarFill = this.uiOverlay.querySelector('#p3d-root-prowler-hp-fill') as HTMLDivElement;

    this.crucibleHpBarContainer = this.uiOverlay.querySelector('#p3d-crucible-guardian-hud') as HTMLDivElement;
    this.crucibleHpBarFill = this.uiOverlay.querySelector('#p3d-crucible-guardian-hp-fill') as HTMLDivElement;
    this.vaneHpBarContainer = this.uiOverlay.querySelector('#p3d-captain-vane-hud') as HTMLDivElement;
    this.vaneHpBarFill = this.uiOverlay.querySelector('#p3d-captain-vane-hp-fill') as HTMLDivElement;
    this.malphasHpBarContainer = this.uiOverlay.querySelector('#p3d-rex-malphas-hud') as HTMLDivElement;
    this.malphasHpBarFill = this.uiOverlay.querySelector('#p3d-rex-malphas-hp-fill') as HTMLDivElement;
    this.astarothHpBarContainer = this.uiOverlay.querySelector('#p3d-astaroth-hud') as HTMLDivElement;
    this.astarothHpBarFill = this.uiOverlay.querySelector('#p3d-astaroth-hp-fill') as HTMLDivElement;
    this.actEnemyHpBarContainer = this.uiOverlay.querySelector('#p3d-act-enemy-hud') as HTMLDivElement;
    this.actEnemyHpBarTitle = this.uiOverlay.querySelector('#p3d-act-enemy-title') as HTMLDivElement;
    this.actEnemyHpBarFill = this.uiOverlay.querySelector('#p3d-act-enemy-hp-fill') as HTMLDivElement;
    this.cinematicTopBarEl = this.uiOverlay.querySelector('#p3d-cinematic-top') as HTMLDivElement;
    this.cinematicBottomBarEl = this.uiOverlay.querySelector('#p3d-cinematic-bottom') as HTMLDivElement;
    this.cinematicCaptionEl = this.uiOverlay.querySelector('#p3d-cinematic-caption') as HTMLDivElement;

    this.zoneTransitionOverlay = this.uiOverlay.querySelector('#p3d-zone-transition') as HTMLDivElement;
    this.zoneTitleEl = this.uiOverlay.querySelector('#p3d-zone-title') as HTMLDivElement;
    this.zoneSubtitleEl = this.uiOverlay.querySelector('#p3d-zone-subtitle') as HTMLDivElement;

    this.proximityBadgeEl = this.uiOverlay.querySelector('#p3d-proximity-badge') as HTMLDivElement;
    if (this.proximityBadgeEl) {
      this.proximityBadgeEl.addEventListener('click', () => this.handleContextInteraction());
    }

    this.dialogueModalEl = this.uiOverlay.querySelector('#p3d-dialogue-modal') as HTMLDivElement;
    const btnModalClose = this.uiOverlay.querySelector('#p3d-modal-close') as HTMLButtonElement;
    if (btnModalClose) {
      btnModalClose.addEventListener('click', () => this.closeDialogueModal());
    }

    this.inventoryModalEl = this.uiOverlay.querySelector('#p3d-inventory-modal') as HTMLDivElement;
    const btnInvClose = this.uiOverlay.querySelector('#p3d-inv-close') as HTMLButtonElement;
    if (btnInvClose) {
      btnInvClose.addEventListener('click', () => this.toggleInventoryModal());
    }

    this.skillTreeModalEl = this.uiOverlay.querySelector('#p3d-skills-modal') as HTMLDivElement;
    const btnSkillsClose = this.uiOverlay.querySelector('#p3d-skills-close') as HTMLButtonElement;
    if (btnSkillsClose) {
      btnSkillsClose.addEventListener('click', () => this.toggleSkillTreeModal());
    }

    this.alchemyModalEl = this.uiOverlay.querySelector('#p3d-alchemy-modal') as HTMLDivElement;
    const btnAlchemyClose = this.uiOverlay.querySelector('#p3d-alchemy-close') as HTMLButtonElement;
    if (btnAlchemyClose) {
      btnAlchemyClose.addEventListener('click', () => this.toggleAlchemyModal());
    }

    this.compendiumModalEl = this.uiOverlay.querySelector('#p3d-compendium-modal') as HTMLDivElement;
    const btnCompendium = this.uiOverlay.querySelector('#btn-toggle-compendium') as HTMLButtonElement;
    if (btnCompendium) {
      btnCompendium.addEventListener('click', () => this.toggleCompendiumModal());
    }
    const btnCompClose = this.uiOverlay.querySelector('#p3d-compendium-close') as HTMLButtonElement;
    if (btnCompClose) {
      btnCompClose.addEventListener('click', () => this.toggleCompendiumModal());
    }

    // Act tabs in Compendium Modal
    if (this.compendiumModalEl) {
      const tabs = this.compendiumModalEl.querySelectorAll('.p3d-act-tab') as NodeListOf<HTMLButtonElement>;
      tabs.forEach(tab => {
        tab.addEventListener('click', (e) => {
          const actNum = parseInt((e.currentTarget as HTMLButtonElement).getAttribute('data-act') || '1', 10);
          tabs.forEach(t => {
            t.style.background = '#1a162b';
            t.style.color = '#dcd0ea';
            t.style.borderColor = '#5a3d78';
          });
          tab.style.background = '#3b2812';
          tab.style.color = '#ffd7aa';
          tab.style.borderColor = '#d49a37';
          this.renderCompendiumModal(actNum);
        });
      });
    }

    this.morwennaHpBarContainer = this.uiOverlay.querySelector('#p3d-boss-hud') as HTMLDivElement;
    this.morwennaHpBarFill = this.uiOverlay.querySelector('#p3d-boss-hp-fill') as HTMLDivElement;

    this.damageVignetteEl = this.uiOverlay.querySelector('#p3d-damage-vignette') as HTMLDivElement;
    this.slowMoVignetteEl = this.uiOverlay.querySelector('#p3d-slowmo-vignette') as HTMLDivElement;
    this.holyFlashEl = this.uiOverlay.querySelector('#p3d-holy-flash') as HTMLDivElement;
    this.combatFlowBadgeEl = this.uiOverlay.querySelector('#p3d-combat-flow-badge') as HTMLDivElement;

    const weaponBadge = this.uiOverlay.querySelector('#p3d-weapon-badge') as HTMLDivElement;
    if (weaponBadge) {
      weaponBadge.addEventListener('click', () => {
        if (this.activeHero === 'khaterine') {
          this.cycleKhaterineArrow();
        }
      });
    }

    const btnExportSave = this.uiOverlay.querySelector('#btn-export-save') as HTMLButtonElement;
    if (btnExportSave) {
      btnExportSave.addEventListener('click', () => this.exportSaveFile());
    }

    const btnImportSave = this.uiOverlay.querySelector('#btn-import-save') as HTMLButtonElement;
    const inputSaveFile = this.uiOverlay.querySelector('#p3d-save-file-input') as HTMLInputElement;
    if (btnImportSave && inputSaveFile) {
      btnImportSave.addEventListener('click', () => inputSaveFile.click());
      inputSaveFile.addEventListener('change', (e: Event) => {
        const target = e.target as HTMLInputElement;
        if (target.files && target.files.length > 0) {
          this.importSaveFile(target.files[0]);
          target.value = '';
        }
      });
    }

    if (this.devDrawerEl) {
      this.devDrawerEl.addEventListener('click', (ev: MouseEvent) => {
        if ((ev.target as HTMLElement | null)?.closest('button')) {
          this.hudCompactController.closeDrawers();
          this.syncCompactHudUI();
        }
      });
    }

    this.syncCompactHudUI();
  }

  // =========================================================================
  // INPUT CONTEXT & HANDLERS (VICE CITY & OPENLARA ARCHITECTURE)
  // =========================================================================
  public getInputContext(): InputContext {
    if (this.isPlayerDefeated) return 'defeated';
    if (this.isPaused) return 'paused';
    if (this.isPrologueOpen) return 'prologue';
    if (this.isMoralDilemmaOpen) return 'moralDilemma';
    if (this.isDesignsModalOpen) return 'designs';
    if (this.isCompendiumOpen) return 'compendium';
    if (this.isDialogueOpen) return 'dialogue';
    if (this.isInventoryOpen) return 'inventory';
    if (this.isSkillTreeOpen) return 'skillTree';
    if (this.isAlchemyOpen) return 'alchemy';
    return 'gameplay';
  }

  public isGameplayActive(): boolean {
    return this.isRunning && this.getInputContext() === 'gameplay';
  }

  public releaseAllInputs(): void {
    this.keys = {};
    if (this.playerStats) {
      this.playerStats.isGuarding = false;
    }
    if (this.wardBarrierMesh) {
      this.wardBarrierMesh.visible = false;
    }
    if (this.proximityBadgeEl) {
      this.proximityBadgeEl.style.display = 'none';
    }
    this.hudCompactController.closeDrawers();
    this.syncCompactHudUI();
    this.isPointerDragging = false;
  }

  private bindInputs(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    if (this.renderer && this.renderer.domElement) {
      this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
      window.addEventListener('pointermove', this.handlePointerMove);
      window.addEventListener('pointerup', this.handlePointerUp);
      this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  private handleBlur = (): void => {
    this.releaseAllInputs();
  };

  private handleGamepadConnected = (e: GamepadEvent): void => {
    const label = (e.gamepad?.id || 'Mando USB').slice(0, 38);
    if (this.gamepadStatusEl) {
      this.gamepadStatusEl.innerText = `🎮 MANDO CONECTADO: ${label}`;
      this.gamepadStatusEl.style.color = '#88ffaa';
    }
    this.spawnFloatingText(this.playerGroup.position, `🎮 ¡MANDO CONECTADO! (${label})`, '#88eeff');
    this.audio.playSfx('menu_select');
  };

  private handleGamepadDisconnected = (): void => {
    this.gamepadAdapter.resetEdges();
    this.latestGamepadState = null;
    if (this.gamepadStatusEl) {
      this.gamepadStatusEl.innerText = '🎮 MANDO USB / BLUETOOTH: Desconectado (Teclado y Ratón activos)';
      this.gamepadStatusEl.style.color = '#ffd7aa';
    }
    this.spawnFloatingText(this.playerGroup.position, '🎮 Mando desconectado — Teclado activo', '#ffd7aa');
  };

  private pollAndDispatchGamepad(rawDelta: number): void {
    const gp = this.gamepadAdapter.poll();
    this.latestGamepadState = gp.connected ? gp : null;

    if (!gp.connected) return;

    if (this.gamepadStatusEl && !this.gamepadStatusEl.innerText.includes('CONECTADO')) {
      this.gamepadStatusEl.innerText = `🎮 MANDO CONECTADO: ${gp.padId.slice(0, 38)}`;
      this.gamepadStatusEl.style.color = '#88ffaa';
    }

    const anyAction =
      gp.lightAttackPressed ||
      gp.heavyAttackPressed ||
      gp.dodgeOrBackPressed ||
      gp.interactOrConfirmPressed ||
      gp.pausePressed ||
      gp.guardJustPressed;
    if (anyAction) {
      this.audio.unlockAndResumeIfNeeded();
    }

    const ctx = this.getInputContext();

    if (ctx === 'paused') {
      if (gp.pausePressed || gp.dodgeOrBackPressed) {
        this.togglePauseModal();
      }
      return;
    }
    if (ctx === 'prologue') {
      if (gp.interactOrConfirmPressed) this.advancePrologueSlide();
      else if (gp.dodgeOrBackPressed || gp.pausePressed) this.closePrologueModal();
      return;
    }
    if (ctx === 'dialogue') {
      if (gp.interactOrConfirmPressed || gp.dodgeOrBackPressed) this.closeDialogueModal();
      return;
    }
    if (ctx === 'moralDilemma') {
      if (gp.interactOrConfirmPressed) this.resolveChapter20MoralDilemma('canon');
      else if (gp.dodgeOrBackPressed) this.resolveChapter20MoralDilemma('eclipse');
      return;
    }
    if (ctx === 'inventory') {
      if (gp.dodgeOrBackPressed || gp.pausePressed) this.toggleInventoryModal();
      return;
    }
    if (ctx === 'skillTree') {
      if (gp.dodgeOrBackPressed || gp.pausePressed) this.toggleSkillTreeModal();
      return;
    }
    if (ctx === 'alchemy') {
      if (gp.dodgeOrBackPressed || gp.pausePressed) this.toggleAlchemyModal();
      return;
    }
    if (ctx === 'compendium') {
      if (gp.dodgeOrBackPressed || gp.pausePressed) this.toggleCompendiumModal();
      return;
    }
    if (ctx === 'designs') {
      if (gp.dodgeOrBackPressed || gp.pausePressed) this.toggleDesignsModal();
      return;
    }
    if (ctx !== 'gameplay') return;

    // Gameplay Controls via Standard Gamepad
    if (gp.pausePressed) {
      if (this.cinematicCam.active) {
        this.endCinematicCameraBeat();
      } else if (this.hudCompactController.state.activeDrawer !== 'none') {
        this.hudCompactController.closeDrawers();
        this.syncCompactHudUI();
      } else {
        this.togglePauseModal('controls');
      }
      return;
    }
    if (gp.toggleCompactMenuPressed) {
      this.hudCompactController.toggleDrawer('menu');
      this.syncCompactHudUI();
      this.audio.playSfx('menu_select');
    }
    if (Math.abs(gp.lookX) > 0 && this.cameraMode === 'third_person') {
      this.cameraYaw -= gp.lookX * 2.4 * this.cameraSensitivity * rawDelta;
      this.targetCameraYaw = this.cameraYaw;
      this.lastManualOrbitTime = performance.now();
    }
    if (gp.swapHeroPressed) this.toggleHero();
    if (gp.quickBalmPressed) this.useQuickConsumable();
    if (gp.lockOnPressed) this.toggleLockOn();
    if (gp.cameraModePressed) {
      this.toggleCameraMode();
      const btnCam = this.uiOverlay?.querySelector('#btn-toggle-cam') as HTMLButtonElement | null;
      if (btnCam) {
        btnCam.innerText = `🎥 [C] ${this.cameraMode === 'isometric' ? 'OBLICUA' : '3ª PERS.'}`;
      }
    }
    if (gp.cycleArrowLeftPressed || gp.cycleArrowRightPressed) {
      if (this.activeHero === 'khaterine') this.cycleKhaterineArrow();
    }
    if (gp.interactOrConfirmPressed) this.handleContextInteraction();
    if (gp.dodgeOrBackPressed) this.executeDodge();
    if (gp.lightAttackPressed) this.executeAttack(false);
    if (gp.heavyAttackPressed) this.executeAttack(true);
    if (gp.specialThrowOrEchoPressed) {
      if (this.activeHero === 'thomas') {
        this.executeThrowWeapon();
      } else {
        this.executeKhaterineEchoVortex();
      }
    }
    if (gp.guardJustPressed) {
      if (!this.playerStats.isGuarding) {
        this.lastGuardTime = performance.now();
      }
      this.playerStats.isGuarding = true;
      if (this.wardBarrierMesh) this.wardBarrierMesh.visible = true;
    } else if (gp.guardJustReleased) {
      this.playerStats.isGuarding = false;
      if (this.wardBarrierMesh) this.wardBarrierMesh.visible = false;
    }
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.releaseAllInputs();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlockAndResumeIfNeeded();
    if (e.target !== this.renderer?.domElement) return;
    if (e.button === 2) {
      this.toggleLockOn();
      return;
    }
    this.isPointerDragging = true;
    this.pointerDragStartX = e.clientX;
    this.lastManualOrbitTime = performance.now();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isPointerDragging || this.cameraMode !== 'third_person') return;
    const deltaX = e.clientX - this.pointerDragStartX;
    this.pointerDragStartX = e.clientX;
    this.cameraYaw -= deltaX * 0.005 * this.cameraSensitivity;
    this.targetCameraYaw = this.cameraYaw;
    this.lastManualOrbitTime = performance.now();
  };

  private handlePointerUp = (): void => {
    this.isPointerDragging = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    const context = this.getInputContext();

    // Universal: Audio toggle with [M] (single-pulse) & Hidden Developer Tools toggle with [F9]
    if (e.key === 'F9') {
      if (!e.repeat) {
        e.preventDefault();
        this.isDeveloperModeVisible = !this.isDeveloperModeVisible;
        const btnDev = this.uiOverlay?.querySelector('#btn-toggle-dev-drawer') as HTMLButtonElement | null;
        const glbBar = this.uiOverlay?.querySelector('#p3d-glb-dev-bar') as HTMLDivElement | null;
        const btnVis = this.uiOverlay?.querySelector('#btn-toggle-visual-style') as HTMLButtonElement | null;
        if (btnDev) btnDev.style.display = this.isDeveloperModeVisible ? 'inline-block' : 'none';
        if (glbBar) glbBar.style.display = this.isDeveloperModeVisible ? 'flex' : 'none';
        if (btnVis) btnVis.style.display = this.isDeveloperModeVisible ? 'inline-block' : 'none';
        if (!this.isDeveloperModeVisible && this.hudCompactController.state.activeDrawer === 'dev') {
          this.hudCompactController.closeDrawers();
          this.syncCompactHudUI();
        }
        this.spawnFloatingText(
          this.playerGroup.position,
          this.isDeveloperModeVisible ? '🛠 Modo Desarrollador [F9]: Visible' : '🛠 Modo Desarrollador [F9]: Oculto',
          '#a3ffc7'
        );
      }
      return;
    }
    if (key === 'm') {
      if (!e.repeat) this.toggleAudio();
      return;
    }
    this.audio.unlockAndResumeIfNeeded();

    // --- CONTEXT: PAUSED ---
    if (context === 'paused') {
      if (!e.repeat && e.key === 'Escape') {
        this.togglePauseModal();
      }
      return;
    }

    // --- CONTEXT: PROLOGUE CUTSCENE MODAL ---
    if (context === 'prologue') {
      if (!e.repeat && (e.code === 'Space' || key === 'e' || e.key === 'Enter')) {
        e.preventDefault();
        this.advancePrologueSlide();
      } else if (!e.repeat && e.key === 'Escape') {
        this.closePrologueModal();
      }
      return;
    }

    // --- CONTEXT: DIALOGUE MODAL ---
    if (context === 'dialogue') {
      if (!e.repeat && (e.key === 'Escape' || e.code === 'Space' || key === 'e' || e.key === 'Enter')) {
        this.closeDialogueModal();
      }
      return;
    }

    // --- CONTEXT: INVENTORY MODAL ---
    if (context === 'inventory') {
      if (!e.repeat && (e.key === 'Escape' || key === 'i')) {
        this.toggleInventoryModal();
      }
      return;
    }

    // --- CONTEXT: SKILL TREE MODAL ---
    if (context === 'skillTree') {
      if (!e.repeat && (e.key === 'Escape' || key === 'h')) {
        this.toggleSkillTreeModal();
      }
      return;
    }

    // --- CONTEXT: ALCHEMY MODAL ---
    if (context === 'alchemy') {
      if (!e.repeat && (e.key === 'Escape' || key === 'b')) {
        this.toggleAlchemyModal();
      }
      return;
    }

    // --- CONTEXT: COMPENDIUM MODAL ---
    if (context === 'compendium') {
      if (!e.repeat && (e.key === 'Escape' || key === 'n')) {
        this.toggleCompendiumModal();
      }
      return;
    }

    // --- CONTEXT: 3D DESIGNS GALLERY MODAL ---
    if (context === 'designs') {
      if (!e.repeat && (e.key === 'Escape' || key === 'v')) {
        this.toggleDesignsModal();
      }
      return;
    }

    // --- CONTEXT: CHAPTER XX MORAL DILEMMA MODAL ---
    if (context === 'moralDilemma') {
      if (!e.repeat && (key === '1' || e.key === 'Enter' || e.code === 'Space')) {
        this.resolveChapter20MoralDilemma('canon');
      } else if (!e.repeat && key === '2') {
        this.resolveChapter20MoralDilemma('eclipse');
      } else if (!e.repeat && e.key === 'Escape') {
        this.closeMoralDilemmaModal();
      }
      return;
    }

    // --- CONTEXT: DEFEATED ---
    if (context === 'defeated') {
      return;
    }

    // --- CONTEXT: GAMEPLAY ---
    // Allow skipping an active 3D cinematic camera beat immediately with [Escape]
    if (!e.repeat && e.key === 'Escape' && this.cinematicCam.active) {
      this.endCinematicCameraBeat();
      return;
    }
    // Close open compact menu / dev drawer with [Escape], or open Gothic Pause Menu
    if (!e.repeat && e.key === 'Escape') {
      if (this.hudCompactController.state.activeDrawer !== 'none') {
        this.hudCompactController.closeDrawers();
        this.syncCompactHudUI();
      } else {
        this.togglePauseModal('controls');
      }
      return;
    }
    // Toggle Compact Menu Drawer with [X]
    if (!e.repeat && key === 'x') {
      this.hudCompactController.toggleDrawer('menu');
      this.syncCompactHudUI();
      this.audio.playSfx('menu_select');
      return;
    }
    // Toggle Minimal / Immersive HUD with [Z]
    if (!e.repeat && key === 'z') {
      const isMinimal = this.hudCompactController.toggleMinimalHud();
      this.syncCompactHudUI();
      this.audio.playSfx('menu_select');
      this.spawnFloatingText(
        this.playerGroup.position,
        isMinimal ? '👁️ HUD MÍNIMO ACTIVO ([Z] PARA RESTAURAR)' : '👁️ HUD COMPLETO RESTAURADO',
        '#ffd700'
      );
      return;
    }

    // Toggle Hero with [TAB] (single-pulse only, ignores e.repeat)
    if (e.key === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.toggleHero();
      return;
    }

    // Khaterine: Arrow Cycling [1, 2, 3] | Thomas: Crypts Inspection Hotkeys (1, 2, 3, 4, 5)
    if (key === '1' && !e.repeat) {
      if (this.activeHero === 'khaterine') {
        this.selectKhaterineArrow('abyssal');
        return;
      }
      this.openCemeteryGate();
      this.setPlayerPosition(0, 0, -44);
      this.updateProximityInteractions();
      return;
    }
    if (key === '2' && !e.repeat) {
      if (this.activeHero === 'khaterine') {
        this.selectKhaterineArrow('fire');
        return;
      }
      this.transitionToArea('crypts_interior');
      setTimeout(() => {
        this.setPlayerPosition(-1.2, 0, -79);
        this.updateProximityInteractions();
      }, 450);
      return;
    }
    if (key === '3' && !e.repeat) {
      if (this.activeHero === 'khaterine') {
        this.selectKhaterineArrow('silver');
        return;
      }
      this.dungeonAreaManager.enterCrypts();
      this.setPlayerPosition(-3.8, 0, -84.2);
      this.interactWithLootSarcophagus();
      this.updateProximityInteractions();
      return;
    }
    if (key === '4' && !e.repeat) {
      this.dungeonAreaManager.enterCrypts();
      this.setPlayerPosition(0, 0, -99);
      this.updateProximityInteractions();
      return;
    }
    if (key === '5' && !e.repeat) {
      this.handleInquisitorDefeat();
      return;
    }
    if (key === '6' && !e.repeat) {
      this.transitionToArea('black_willow_forest');
      setTimeout(() => {
        this.setPlayerPosition(0, 0, -135);
        this.updateProximityInteractions();
      }, 450);
      return;
    }
    if (key === '7' && !e.repeat) {
      this.dungeonAreaManager.enterBlackWillowForest();
      this.setPlayerPosition(0, 0, -153);
      this.updateProximityInteractions();
      return;
    }
    if (key === '8' && !e.repeat) {
      this.handleRootProwlerDefeat();
      return;
    }
    if (key === '9' && !e.repeat) {
      this.transitionToArea('belltower_summit');
      return;
    }
    if (key === '0' && !e.repeat) {
      this.transitionToArea('great_stone_bridge');
      return;
    }
    if (key === 'p' && !e.repeat) {
      this.transitionToArea('londinium_citadel');
      return;
    }
    if (key === 'o' && !e.repeat) {
      this.transitionToArea('inverted_cathedral');
      return;
    }
    if (key === 'n' && !e.repeat) {
      this.toggleCompendiumModal();
      return;
    }
    if (key === 'v' && !e.repeat) {
      this.toggleDesignsModal();
      return;
    }
    if (key === 'r' && !e.repeat) {
      this.toggleLockOn();
      return;
    }
    if (key === 'y' && !e.repeat) {
      if (this.astarothEncounter.isDefeated) {
        this.triggerFirstDawnPlayableEpilogue();
        return;
      }
      this.dungeonAreaManager.exitToSurface();
      this.setPlayerPosition(8.8, 2.2, 5.0);
      this.playerGroup.rotation.y = -Math.PI / 2;
      this.cameraYaw = -Math.PI / 2;
      this.targetCameraYaw = -Math.PI / 2;
      this.updateProximityInteractions();
      return;
    }
    if (key === 'f' && !e.repeat) {
      this.triggerOakhavenMidnightSiege();
      return;
    }

    // Toggle Camera with [C] (single-pulse only)
    if (key === 'c') {
      if (!e.repeat) {
        this.toggleCameraMode();
        const btnCam = this.uiOverlay?.querySelector('#btn-toggle-cam') as HTMLButtonElement | null;
        if (btnCam) {
          btnCam.innerText = `🎥 [C] ${this.cameraMode === 'isometric' ? 'OBLICUA' : '3ª PERS.'}`;
        }
      }
      return;
    }

    // Toggle Inventory Modal with [I] (single-pulse)
    if (key === 'i') {
      if (!e.repeat) this.toggleInventoryModal();
      return;
    }

    // Toggle Skill Tree Modal with [H] (single-pulse)
    if (key === 'h') {
      if (!e.repeat) this.toggleSkillTreeModal();
      return;
    }

    // Toggle Alchemy / Apothecary Modal with [B] (single-pulse)
    if (key === 'b') {
      if (!e.repeat) this.toggleAlchemyModal();
      return;
    }

    // Save Game at Sanctuary with [G] (single-pulse)
    if (key === 'g') {
      if (!e.repeat) this.executeSanctuarySave();
      return;
    }

    // Quick Balm / Consumable with [Q] (single-pulse)
    if (key === 'q') {
      if (!e.repeat) this.useQuickConsumable();
      return;
    }

    // Context Interaction / Pick up / Talk / Finisher with [E] (single-pulse)
    if (key === 'e') {
      if (!e.repeat) this.handleContextInteraction();
      return;
    }

    // Light Attack with [J] (single-pulse)
    if (key === 'j') {
      if (!e.repeat) this.executeAttack(false);
      return;
    }

    // Heavy Attack with [K] (single-pulse)
    if (key === 'k') {
      if (!e.repeat) this.executeAttack(true);
      return;
    }

    // Dodge with [SPACE] (single-pulse)
    if (e.code === 'Space') {
      if (!e.repeat) this.executeDodge();
      return;
    }

    // Guard / Abyssal Ward with [L] (continuous hold)
    if (key === 'l') {
      if (!this.playerStats.isGuarding) {
        this.playerStats.isGuarding = true;
        this.lastGuardTime = performance.now();
        if (this.activeHero === 'khaterine' && this.wardBarrierMesh) {
          this.wardBarrierMesh.visible = true;
        }
        this.audio.playSfx('dodge');
      }
      return;
    }

    // Throw Weapon with [T] (single-pulse, Thomas only)
    if (key === 't') {
      if (!e.repeat) {
        if (this.activeHero === 'thomas') {
          this.executeThrowWeapon();
        } else {
          this.spawnFloatingText(this.playerGroup.position, '¡El arco abisal está imbuido a tu alma!', '#d999ff');
        }
      }
      return;
    }

    // Eco del Aquelarre with [U] (single-pulse, Khaterine only with Colmillo del Sauce Negro)
    if (key === 'u') {
      if (!e.repeat) {
        this.executeKhaterineEchoVortex();
      }
      return;
    }

    // Continuous movement keys (WASD / Arrows)
    this.keys[key] = true;
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    this.keys[key] = false;

    if (key === 'l') {
      this.playerStats.isGuarding = false;
      if (this.wardBarrierMesh) {
        this.wardBarrierMesh.visible = false;
      }
    }
  };

  private handleResize = (): void => {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  // =========================================================================
  // DUAL HERO SWITCHING (THOMAS <-> KHATERINE) - H01 RESOLVED
  // =========================================================================
  public updateHeroVisuals(): void {
    const isKhaterine = this.activeHero === 'khaterine';

    if (this.thomasModelGroup) this.thomasModelGroup.visible = !isKhaterine;
    if (this.khaterineModelGroup) this.khaterineModelGroup.visible = isKhaterine;
    if (this.khaterineGroup) this.khaterineGroup.visible = !isKhaterine;
    if (this.thomasNpcGroup) this.thomasNpcGroup.visible = isKhaterine;

    if (this.droppedSwordGroup) {
      if (isKhaterine) {
        this.droppedSwordGroup.visible = false;
      } else {
        // H01: Retain Thomas's actual armed state
        this.droppedSwordGroup.visible = !this.party.getHero('thomas').isArmed;
      }
    }

    const btnHero = this.uiOverlay?.querySelector('#btn-toggle-hero') as HTMLButtonElement | null;
    if (btnHero) {
      btnHero.innerText = `🔄 [TAB] HÉROE: ${isKhaterine ? 'KHATERINE' : 'THOMAS'}`;
      btnHero.style.color = isKhaterine ? '#e6b8ff' : '#ffd700';
    }

    const heroPortrait = this.uiOverlay?.querySelector('#p3d-hero-portrait') as HTMLImageElement | null;
    if (heroPortrait) {
      heroPortrait.src = resolvePublicAssetUrl(
        isKhaterine ? '/assets/characters/portrait_khaterine.png' : '/assets/characters/portrait_thomas.png'
      );
      heroPortrait.style.borderColor = isKhaterine ? '#8e44ad' : '#d4af37';
    }

    this.updateHUD();
  }

  private normalizePortraitUrl(url: string): string {
    const map: Record<string, string> = {
      '/assets/concepts/concept_thomas.png': '/assets/characters/portrait_thomas.png',
      '/assets/concepts/concept_khaterine.png': '/assets/characters/portrait_khaterine.png',
      '/assets/concepts/concept_shalem.png': '/assets/characters/portrait_shalem.png',
      '/assets/concepts/concept_elowen.png': '/assets/characters/portrait_elowen.png',
      '/assets/concepts/concept_cedric.png': '/assets/characters/portrait_cedric.png',
      '/assets/concepts/concept_morwenna.png': '/assets/characters/portrait_morwenna.png',
      '/assets/concepts/concept_morwenna_phase2.png': '/assets/characters/portrait_morwenna_phase2.png'
    };
    return map[url] || url;
  }

  public setDialogueToast(speaker: string, text: string, portrait: string, borderColor = '#d4af37'): void {
    const toast = this.uiOverlay?.querySelector('#p3d-dialogue-toast') as HTMLDivElement | null;
    const container = this.uiOverlay?.querySelector('#p3d-dialogue-toast-container') as HTMLDivElement | null;
    const img = this.uiOverlay?.querySelector('#p3d-dialogue-portrait') as HTMLImageElement | null;
    if (toast) {
      toast.innerHTML = `<span style="color: ${borderColor}; font-weight: bold;">${speaker}:</span> ${text}`;
    }
    if (container) {
      container.style.borderColor = borderColor;
    }
    if (img) {
      img.src = resolvePublicAssetUrl(this.normalizePortraitUrl(portrait));
      img.style.borderColor = borderColor;
    }
    this.hudCompactController.notifyDialogueToast(7.5);
    this.syncCompactHudUI();
  }

  public toggleHero(): void {
    const targetHero: HeroId = this.activeHero === 'thomas' ? 'khaterine' : 'thomas';
    const switched = this.party.switchHero(targetHero);
    if (!switched) {
      return;
    }

    this.updateHeroVisuals();

    if (this.activeHero === 'khaterine') {
      this.spawnFloatingText(this.playerGroup.position, '🏹 KHATERINE ACTIVADA (ARCO ABISAL)', '#d999ff');
    } else {
      this.spawnFloatingText(this.playerGroup.position, '⚔ THOMAS ACTIVADO (ESPADA CORTA)', '#ffd700');
    }
    this.audio.playSfx('menu_select');
  }

  public toggleAudio(): void {
    const isMuted = this.audio.toggleMute();
    const btnAudio = this.uiOverlay.querySelector('#btn-toggle-audio') as HTMLButtonElement;
    if (btnAudio) {
      btnAudio.innerText = isMuted ? '🔇 [M] AUDIO: MUDO' : '🎵 [M] AUDIO: ACTIVO';
      btnAudio.style.background = isMuted ? '#2b1010' : '#142a1f';
      btnAudio.style.color = isMuted ? '#ff9999' : '#a3ffc7';
      btnAudio.style.borderColor = isMuted ? '#c0392b' : '#27ae60';
    }
    this.spawnFloatingText(
      this.playerGroup.position,
      isMuted ? '🔇 AUDIO SILENCIADO' : '🎵 BGM CATEDRAL ACTIVA',
      isMuted ? '#ff8888' : '#88ffaa'
    );
  }

  // =========================================================================
  // COMBAT CALCULATIONS & EFFECTIVE MODIFIERS (H15 RESOLVED)
  // =========================================================================
  private calculateIncomingDamage(baseDmg: number, baseGuardDmg: number): number {
    let dmg = baseDmg;
    if (this.playerStats.isGuarding) {
      dmg = baseGuardDmg;
      if (this.activeHero === 'khaterine') {
        const wardMitigation = this.progression.getWardMitigationBonusPct();
        if (wardMitigation > 0) {
          dmg = Math.max(1, Math.round(dmg * (1 - wardMitigation / 100)));
        }
      }
    }
    if (dmg > 0) {
      this.triggerDamageVignette(dmg >= 25 ? 0.85 : 0.6);
    }
    return dmg;
  }

  private getStaggerMultiplier(): number {
    const bonus = this.progression.getStaggerBonusPct('thomas');
    return 1 + (bonus / 100);
  }

  // =========================================================================
  // COMBAT ACTIONS (ATTACK, DODGE, THROW, PARRY)
  // =========================================================================
  private executeAttack(isHeavy: boolean): void {
    if (this.playerStats.isDodging) return;
    if (this.isPlayerAttacking || this.attackCooldown > 0) {
      // Generous input buffering: any tap mid-swing smoothly chains into the next combo hit
      this.combatFlow.bufferAttack(isHeavy ? 'heavy' : 'light');
      return;
    }

    // If Khaterine is active, fire upgraded Elemental Abyssal Arrow projectiles!
    if (this.activeHero === 'khaterine') {
      this.shootAbyssalArrow(isHeavy);
      return;
    }

    // Thomas 3-Hit Escalating Melee Combo + Heavy Combo Synergy + Perfect Dodge Counter (+50%)
    const counterRes = this.combatFlow.consumeCounterAttack();
    let strikeDamageMult = counterRes.multiplier;
    let comboStep = 1;
    let lungeSpeed = isHeavy ? 3.2 : 2.3;
    let animMs = isHeavy ? 280 : 175;
    let arcColorHex = this.hasForgedAlbaGris ? 0x88eeff : 0xffd700;

    if (!isHeavy) {
      const stepSpec = this.combatFlow.advanceLightCombo();
      comboStep = stepSpec.step;
      this.currentComboStep3D = comboStep;
      strikeDamageMult *= stepSpec.damageMultiplier;
      lungeSpeed = stepSpec.forwardLungeSpeed;
      animMs = stepSpec.animDurationMs;
      this.attackCooldown = stepSpec.cooldownSec;
      arcColorHex = this.hasForgedAlbaGris ? 0x88eeff : stepSpec.arcColorHex;
      if (stepSpec.step === 3) {
        this.chronicle.recordComboFinisher();
        this.spawnFloatingText(this.playerGroup.position, '🔥 ¡COMBO III: REMATE DE FUEGO NEGRO!', '#ff7733');
      }
    } else {
      const heavyBonus = this.combatFlow.consumeHeavyFinisherBonus();
      this.currentComboStep3D = 0;
      strikeDamageMult *= heavyBonus.bonusMultiplier;
      this.attackCooldown = 0.42;
      if (heavyBonus.chainedFromCombo) {
        this.spawnFloatingText(this.playerGroup.position, '⚔ ¡REMATE ENCADENADO (+15%)!', '#ffd700');
      }
    }

    if (counterRes.triggered) {
      this.combatVfx?.spawnParryOrCritFlash(this.playerGroup.position, 'crit');
      this.spawnFloatingText(this.playerGroup.position, '⚡ ¡CONTRAATAQUE PERFECTO (+50%)!', '#00eeff');
    }

    this.isPlayerAttacking = true;
    this.audio.playCombatHit(isHeavy || comboStep === 3 || counterRes.triggered);
    this.syncCombatFlowUI();

    // Forward combat lunge + Luminous 3D Crescent Slash Arc + Official Billboard VFX
    const slashForward = new THREE.Vector3(0, 0, -1).applyEuler(this.playerGroup.rotation).normalize();
    this.playerVelocity.x += slashForward.x * lungeSpeed;
    this.playerVelocity.z += slashForward.z * lungeSpeed;

    this.combatVfx?.spawnSwordSlashArc3D(
      this.playerGroup.position,
      this.playerGroup.rotation.y,
      comboStep,
      isHeavy,
      counterRes.triggered ? 0x00eeff : arcColorHex
    );

    const slashPos = this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.15, 0)).add(slashForward.clone().multiplyScalar(1.1));
    const slashUrl = this.hasForgedAlbaGris
      ? '/assets/vfx/fx_alba_gris_bisect.png'
      : (isHeavy || comboStep >= 2 ? '/assets/vfx/fx_slash_gold.png' : '/assets/vfx/fx_slash_abyss.png');
    const slashFrames = this.hasForgedAlbaGris ? 8 : 4;
    this.visualDesigns.spawnVfxBillboard(
      this.scene,
      slashPos,
      this.hasForgedAlbaGris ? 2.6 : (isHeavy || comboStep === 3 ? 2.3 : 1.75),
      this.hasForgedAlbaGris ? 2.6 : (isHeavy || comboStep === 3 ? 2.3 : 1.75),
      slashUrl,
      slashFrames,
      18
    );

    // Visual Slash Animation on weapon tailored per 3-hit combo step
    if (this.playerStats.isArmed) {
      if (isHeavy) {
        this.playerSwordMesh.rotation.set(-1.25, 0.85, 0);
      } else if (comboStep === 2) {
        this.playerSwordMesh.rotation.set(-0.55, 1.1, 0.5);
      } else if (comboStep === 3) {
        this.playerSwordMesh.rotation.set(-1.5, -0.35, -0.4);
      } else {
        this.playerSwordMesh.rotation.set(-0.85, -0.65, 0);
      }
      setTimeout(() => {
        if (this.playerSwordMesh) this.playerSwordMesh.rotation.set(0.3, 0, -0.2);
        this.isPlayerAttacking = false;
      }, animMs);
    } else {
      // Unarmed rapid punch animation
      this.playerFistsGroup.position.z += 0.35;
      setTimeout(() => {
        if (this.playerFistsGroup) this.playerFistsGroup.position.z -= 0.35;
        this.isPlayerAttacking = false;
      }, 150);
    }

    const savedAttackBuffMult = this.attackBuffMultiplier;
    this.attackBuffMultiplier = savedAttackBuffMult * strikeDamageMult;
    const effectiveHeavy = isHeavy || comboStep === 3 || counterRes.triggered;
    if (effectiveHeavy && !isHeavy) {
      isHeavy = true;
    }

    const reach = this.playerStats.isArmed ? 2.4 : 1.6;

    // Destructible Props Hit Check with Sword Slash
    this.destructibles.forEach(prop => {
      if (!prop.isDestroyed) {
        const d = this.playerGroup.position.distanceTo(prop.position);
        if (d <= reach + prop.radius) {
          this.destroyProp(prop);
        }
      }
    });

    // Hit Detection against Hound Enemy
    const distToEnemy = this.playerGroup.position.distanceTo(this.enemyGroup.position);

    if (distToEnemy <= reach && this.enemyState !== 'DEAD') {
      const baseDmg = this.playerStats.isArmed ? (isHeavy ? 42 : 26) : (isHeavy ? 22 : 14);
      const dmg = Math.round(baseDmg * this.attackBuffMultiplier);
      this.enemyHealth = Math.max(0, this.enemyHealth - dmg);
      this.spawnFloatingText(this.enemyGroup.position, `-${dmg}`, isHeavy ? '#ffd700' : '#e699ff');

      // Stagger enemy on heavy hit
      if (isHeavy) {
        this.enemyState = 'STUNNED';
        this.enemyTimer = 0.8;
      }

      this.updateHUD();

      if (this.enemyHealth <= 0) {
        this.enemyState = 'DEAD';
        this.spawnFloatingText(this.enemyGroup.position, '¡PURIFICADO! (+40 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.enemyGroup.position.y = -0.3;
        this.awardEnemyKillRewards('hound', false);
      }
    }

    // Hit Detection against Cultist Enemy
    const distToCultist = this.playerGroup.position.distanceTo(this.cultistGroup.position);

    if (distToCultist <= reach && this.cultistState !== 'DEAD') {
      const baseDmg = this.playerStats.isArmed ? (isHeavy ? 36 : 24) : (isHeavy ? 18 : 12);
      const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
      const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
      this.cultistHealth = Math.max(0, this.cultistHealth - dmg);
      this.spawnFloatingText(this.cultistGroup.position, `-${dmg}`, isHeavy ? '#ffd700' : '#a3ffc7');

      if (isHeavy) {
        this.cultistState = 'STUNNED';
        this.cultistTimer = 0.9;
        this.spawnFloatingText(this.cultistGroup.position, '¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
      }

      this.updateHUD();

      if (this.cultistHealth <= 0) {
        this.cultistState = 'DEAD';
        this.spawnFloatingText(this.cultistGroup.position, '¡PORTADOR DE CENIZA PURIFICADO! (+60 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.cultistGroup.position.y = -0.3;
        this.cultistCenserLight.intensity = 0;
        this.awardEnemyKillRewards('cultist', false);
        this.updateHUD();
      }
    }

    // Hit Detection against Chain Zealot Enemy
    const distToZealot = this.playerGroup.position.distanceTo(this.zealotGroup.position);

    if (distToZealot <= reach && this.zealotState !== 'DEAD') {
      const baseDmg = this.playerStats.isArmed ? (isHeavy ? 44 : 28) : (isHeavy ? 24 : 14);
      const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
      const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
      this.zealotHealth = Math.max(0, this.zealotHealth - dmg);
      this.spawnFloatingText(this.zealotGroup.position, `-${dmg}`, isHeavy ? '#ffd700' : '#ff7788');

      if (isHeavy) {
        this.zealotState = 'STUNNED';
        this.zealotTimer = 1.0;
        this.spawnFloatingText(this.zealotGroup.position, '¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
      }

      this.updateHUD();

      if (this.zealotHealth <= 0) {
        this.zealotState = 'DEAD';
        this.spawnFloatingText(this.zealotGroup.position, '¡FLAGELANTE PURIFICADO! (+80 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.zealotGroup.position.y = -0.3;
        this.awardEnemyKillRewards('zealot', false);
        this.updateHUD();
      }
    }

    // Hit Detection against Crypt Skeleton Enemy
    const distToSkeleton = this.playerGroup.position.distanceTo(this.skeletonGroup.position);
    if (distToSkeleton <= reach && this.skeletonState !== 'DEAD') {
      const baseDmg = this.playerStats.isArmed ? (isHeavy ? 42 : 26) : (isHeavy ? 22 : 12);
      const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
      const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
      this.skeletonHealth = Math.max(0, this.skeletonHealth - dmg);
      this.spawnFloatingText(this.skeletonGroup.position, `-${dmg}`, isHeavy ? '#ffd700' : '#00e5ff');

      if (isHeavy) {
        this.skeletonState = 'STUNNED';
        this.skeletonTimer = 1.1;
        this.spawnFloatingText(this.skeletonGroup.position, '¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
      }

      this.updateHUD();

      if (this.skeletonHealth <= 0) {
        this.skeletonState = 'DEAD';
        this.spawnFloatingText(this.skeletonGroup.position, '¡PENITENTE PURIFICADO! (+100 EXP)', '#00e5ff');
        this.audio.playFinisherSound(true);
        this.skeletonGroup.position.y = -0.3;
        this.awardEnemyKillRewards('skeleton', false);
        this.updateHUD();
      }
    }

    // Hit Detection against Boss Morwenna
    const distToMorwenna = this.playerGroup.position.distanceTo(this.morwennaGroup.position);
    if (distToMorwenna <= reach && this.morwennaState !== 'DORMANT' && this.morwennaState !== 'DEAD' && this.morwennaState !== 'PHASE2_TRANSITION') {
      const baseDmg = this.playerStats.isArmed ? (isHeavy ? 38 : 22) : (isHeavy ? 18 : 12);
      const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
      const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
      const mResult = this.morwennaEncounter.takeDamage(dmg);
      this.morwennaHealth = mResult.currentHealth;
      this.spawnFloatingText(this.morwennaGroup.position, `-${dmg}`, isHeavy ? '#ffd700' : '#ff88aa');

      if (isHeavy && this.morwennaState !== 'STUNNED') {
        this.morwennaState = 'STUNNED';
        this.morwennaTimer = 1.2 * this.getStaggerMultiplier();
        this.spawnFloatingText(this.morwennaGroup.position, '¡ATURDIDA! [E] ¡REMATAR!', '#ffaa44');
      }

      this.updateHUD();

      if (mResult.transitionedToPhase2) {
        this.triggerMorwennaPhase2();
      } else if (mResult.defeated) {
        this.handleMorwennaDefeat();
      }
    }

    // Hit Detection against Catacomb Inquisitor
    if (this.dungeonAreaManager.currentArea === 'crypts_interior' && !this.inquisitorEncounter.isDefeated) {
      const distToInq = this.playerGroup.position.distanceTo(this.inquisitorGroup.position);
      if (distToInq <= reach + 0.6) {
        const baseDmg = this.playerStats.isArmed ? (isHeavy ? 45 : 28) : (isHeavy ? 24 : 14);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);

        const toInq = this.inquisitorGroup.position.clone().sub(this.playerGroup.position).normalize();
        const inqFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.inquisitorGroup.quaternion);
        const isFrontal = toInq.dot(inqFwd) < -0.2;

        const hitRes = this.inquisitorEncounter.takeDamage(dmg, isFrontal);
        if (hitRes.blocked) {
          this.spawnFloatingText(this.inquisitorGroup.position, `-${hitRes.actualDamage} (¡ESCUDO BLOQUEA 60%!)`, '#9b59b6');
          this.audio.playMaceImpact?.();
        } else {
          this.spawnFloatingText(this.inquisitorGroup.position, `-${hitRes.actualDamage}`, isHeavy ? '#ffd700' : '#ff4466');
          this.audio.playCombatHit(isHeavy);
        }

        if (this.inquisitorHpBarFill) {
          this.inquisitorHpBarFill.style.width = `${Math.max(0, (this.inquisitorEncounter.health / this.inquisitorEncounter.maxHealth) * 100)}%`;
        }

        if (hitRes.defeated) {
          this.handleInquisitorDefeat();
        }
      }
    }

    // Hit Detection against Crypt Ambush Skeleton
    if (this.dungeonAreaManager.currentArea === 'crypts_interior' && this.cryptAmbushAwakened && !this.cryptAmbushDead) {
      const distToAmbush = this.playerGroup.position.distanceTo(this.cryptAmbushSkeletonGroup.position);
      if (distToAmbush <= reach) {
        const baseDmg = this.playerStats.isArmed ? (isHeavy ? 40 : 25) : (isHeavy ? 20 : 12);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
        this.cryptAmbushHp = Math.max(0, this.cryptAmbushHp - dmg);
        this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, `-${dmg}`, isHeavy ? '#ffd700' : '#00e5ff');
        this.audio.playCombatHit(isHeavy);

        if (this.cryptAmbushHp <= 0) {
          this.cryptAmbushDead = true;
          this.cryptAmbushSkeletonGroup.position.y = -0.3;
          this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, '¡PENITENTE PURIFICADO! (+80 EXP)', '#00e5ff');
          this.awardEnemyKillRewards('crypt_ambush', false);
        }
      }
    }

    // Hit Detection against Root Prowler in Black Willow Forest
    if (this.dungeonAreaManager.currentArea === 'black_willow_forest' && !this.rootProwlerEncounter.isDefeated) {
      const distToProwler = this.playerGroup.position.distanceTo(this.rootProwlerGroup.position);
      if (distToProwler <= reach + 0.6) {
        const baseDmg = this.playerStats.isArmed ? (isHeavy ? 42 : 26) : (isHeavy ? 22 : 14);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);

        const hitRes = this.rootProwlerEncounter.takeDamage(dmg, false);
        this.spawnFloatingText(this.rootProwlerGroup.position, `-${hitRes.actualDamage}`, isHeavy ? '#ffd700' : '#bb44ff');
        this.audio.playCombatHit(isHeavy);

        if (isHeavy) {
          this.rootProwlerEncounter.setState('STUNNED');
          this.rootProwlerTimer = 1.3;
          this.spawnFloatingText(this.rootProwlerGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
        }

        if (this.rootProwlerHpBarFill) {
          this.rootProwlerHpBarFill.style.width = `${Math.max(0, (this.rootProwlerEncounter.health / this.rootProwlerEncounter.maxHealth) * 100)}%`;
        }

        if (hitRes.defeated) {
          this.handleRootProwlerDefeat();
        }
      }
    }

    // Hit Detection against Acts II, IV & V Secondary Patrol Enemies
    const currentAreaForMelee = this.dungeonAreaManager.currentArea;
    for (const actEnemy of this.actEnemies) {
      if (actEnemy.spec.area !== currentAreaForMelee || actEnemy.state === 'DEAD') continue;
      const distToActEnemy = this.playerGroup.position.distanceTo(actEnemy.group.position);
      if (distToActEnemy <= reach + 0.55) {
        const baseDmg = this.playerStats.isArmed ? (this.hasForgedAlbaGris ? (isHeavy ? 54 : 34) : (isHeavy ? 42 : 25)) : (isHeavy ? 22 : 13);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
        actEnemy.hp = Math.max(0, actEnemy.hp - dmg);
        this.spawnFloatingText(actEnemy.group.position, `-${dmg}`, isHeavy ? '#ffd700' : '#e699ff');
        this.audio.playCombatHit(isHeavy);

        if (isHeavy && actEnemy.hp > 0) {
          actEnemy.state = 'STUNNED';
          actEnemy.timer = 1.35 * this.getStaggerMultiplier();
          this.spawnFloatingText(actEnemy.group.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
        }
        if (actEnemy.hp <= 0) {
          actEnemy.state = 'DEAD';
          actEnemy.warningMesh.visible = false;
          this.progression.addExp(actEnemy.spec.expReward);
          this.inventory.addItem(CANONICAL_MATERIALS.ash_purified, 1);
          this.audio.playFinisherSound(true);
          this.spawnFloatingText(actEnemy.group.position, `⚔ ¡${actEnemy.spec.name.toUpperCase()} PURIFICADO! (+${actEnemy.spec.expReward} EXP)`, '#ffd700');
        }
        this.updateHUD();
      }
    }

    // Hit Detection against Act II Boss: Crucible Guardian
    if (this.dungeonAreaManager.currentArea === 'belltower_summit' && !this.crucibleGuardianEncounter.isDefeated) {
      const distToGuardian = this.playerGroup.position.distanceTo(this.crucibleGuardianGroup.position);
      if (distToGuardian <= reach + 0.8) {
        const baseDmg = this.playerStats.isArmed ? (this.hasForgedAlbaGris ? (isHeavy ? 58 : 38) : (isHeavy ? 44 : 28)) : (isHeavy ? 22 : 14);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
        const isVulnerable = this.crucibleGuardianEncounter.state === 'STUNNED';

        const hitRes = this.crucibleGuardianEncounter.takeDamage(dmg, isVulnerable);
        this.spawnFloatingText(
          this.crucibleGuardianGroup.position,
          isVulnerable ? `-${hitRes.actualDamage} (¡CRÍTICO +40%!)` : `-${hitRes.actualDamage}`,
          isVulnerable || isHeavy ? '#ffd700' : '#ff7722'
        );
        this.audio.playCombatHit(isHeavy || isVulnerable);
        if (isHeavy || isVulnerable) {
          this.combatVfx?.spawnParryOrCritFlash(this.crucibleGuardianGroup.position, 'crit');
        }

        if (isHeavy && this.crucibleGuardianEncounter.state !== 'STUNNED') {
          this.crucibleGuardianEncounter.setState('STUNNED');
          this.crucibleTimer = 1.3 * this.getStaggerMultiplier();
          this.spawnFloatingText(this.crucibleGuardianGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
        }

        this.updateHUD();
        if (hitRes.defeated) {
          this.handleCrucibleGuardianDefeat();
        }
      }
    }

    // Hit Detection against Act III Vanguard Bridge Guards (with Broken-Balustrade Abyss Knock-Off!)
    if (this.dungeonAreaManager.currentArea === 'great_stone_bridge') {
      for (const guard of this.bridgeGuards) {
        if (guard.isDead || guard.fallingToAbyss) continue;
        const distToGuard = this.playerGroup.position.distanceTo(guard.group.position);
        if (distToGuard <= reach + 0.5) {
          const baseDmg = this.playerStats.isArmed ? (isHeavy ? 44 : 26) : (isHeavy ? 22 : 14);
          const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
          const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);
          const pushDir = guard.group.position.clone().sub(this.playerGroup.position);
          const thrownOff = this.checkBridgeAbyssKnockoff(guard, pushDir, isHeavy);
          if (!thrownOff) {
            guard.hp = Math.max(0, guard.hp - dmg);
            this.spawnFloatingText(guard.group.position, `-${dmg}`, isHeavy ? '#ffd700' : '#ffdd88');
            this.audio.playCombatHit(isHeavy);
            if (guard.hp <= 0) {
              guard.isDead = true;
              guard.group.position.y = -0.35;
              this.progression.addExp(70);
              this.audio.playFinisherSound(true);
              this.spawnFloatingText(guard.group.position, '⚔ ¡GUARDIA DERROTADO! (+70 EXP)', '#ffd700');
            }
            this.updateHUD();
          }
        }
      }
    }

    // Hit Detection against Act III Boss: Captain Áureo Vane
    if (this.dungeonAreaManager.currentArea === 'great_stone_bridge' && !this.captainVaneEncounter.isDefeated) {
      const distToVane = this.playerGroup.position.distanceTo(this.captainVaneGroup.position);
      if (distToVane <= reach + 0.8) {
        const baseDmg = this.playerStats.isArmed ? (this.hasForgedAlbaGris ? (isHeavy ? 58 : 38) : (isHeavy ? 44 : 28)) : (isHeavy ? 22 : 14);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const flankBonus = (this.hasFreedRefugees && this.isLockOnActive) ? 1.25 : 1.0;
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus * flankBonus);

        const toVane = this.captainVaneGroup.position.clone().sub(this.playerGroup.position).normalize();
        const vaneFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.captainVaneGroup.quaternion);
        const isFrontal = toVane.dot(vaneFwd) < -0.2;
        const bypassShield =
          isHeavy ||
          this.hasForgedAlbaGris ||
          this.inventory.hasItem('relic_false_verdict') ||
          (this.hasFreedRefugees && this.isLockOnActive);

        if (isHeavy && this.captainVaneEncounter.shieldRaised) {
          this.captainVaneEncounter.breakShield();
          this.vaneTimer = 1.6 * this.getStaggerMultiplier();
          this.audio.playSfx('shield_break');
          this.combatVfx?.spawnParryOrCritFlash(this.captainVaneGroup.position, 'finisher');
          if (this.vaneShieldMesh) this.vaneShieldMesh.rotation.x = 1.1;
          this.spawnFloatingText(this.captainVaneGroup.position, '💥 ¡ESCUDO DE TORRE QUEBRADO! [E] ¡REMATAR!', '#ffd700');
        }

        const hitRes = this.captainVaneEncounter.takeDamage(dmg, isFrontal, bypassShield);
        if (hitRes.blocked) {
          this.spawnFloatingText(this.captainVaneGroup.position, `-${hitRes.actualDamage} (¡ESCUDO BLOQUEA 80%! USA [K] O FLANQUEA)`, '#ffd700');
          this.audio.playShieldCrush();
        } else {
          const flankLabel = (this.hasFreedRefugees && this.isLockOnActive) ? ' (¡FLANQUEO CRÍTICO!)' : '';
          this.spawnFloatingText(this.captainVaneGroup.position, `-${hitRes.actualDamage}${flankLabel}`, isHeavy ? '#ffd700' : '#ffee88');
          this.audio.playCombatHit(isHeavy);
        }

        this.updateHUD();
        if (hitRes.defeated) {
          this.handleCaptainVaneDefeat();
        }
      }
    }

    // Hit Detection against Act IV Boss: Rex Malphas (Alaric) — Amplified by Destroyed Narcotic Braziers!
    if (this.dungeonAreaManager.currentArea === 'londinium_citadel' && !this.rexMalphasEncounter.isDefeated) {
      const distToMalphas = this.playerGroup.position.distanceTo(this.rexMalphasGroup.position);
      if (distToMalphas <= reach + 0.8) {
        const baseDmg = this.playerStats.isArmed ? (this.hasForgedAlbaGris ? (isHeavy ? 60 : 40) : (isHeavy ? 46 : 30)) : (isHeavy ? 24 : 15);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const brazierMult = computeMalphasBrazierMultiplier(this.destroyedNarcoticBraziersCount);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus * brazierMult);

        const hitRes = this.rexMalphasEncounter.takeDamage(dmg);
        const debuffTag = this.destroyedNarcoticBraziersCount > 0 ? ` (+${this.destroyedNarcoticBraziersCount * 15}% SIN INCIENSO)` : '';
        this.spawnFloatingText(this.rexMalphasGroup.position, `-${hitRes.actualDamage}${debuffTag}`, isHeavy ? '#ffd700' : '#cc44ff');
        this.audio.playCombatHit(isHeavy);

        if (isHeavy && !hitRes.transitionedToPhase2 && this.rexMalphasEncounter.state !== 'STUNNED') {
          this.rexMalphasEncounter.setState('STUNNED');
          this.malphasTimer = 1.2 * this.getStaggerMultiplier();
          this.spawnFloatingText(this.rexMalphasGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
        }

        this.updateHUD();
        if (hitRes.transitionedToPhase2) {
          this.triggerRexMalphasPhase2();
        } else if (hitRes.defeated) {
          this.handleRexMalphasDefeat();
        }
      }
    }

    // Hit Detection against Act V Final Titan: Astaroth (Sol del Abismo)
    if (this.dungeonAreaManager.currentArea === 'inverted_cathedral' && !this.astarothEncounter.isDefeated) {
      const distHoriz = new THREE.Vector2(
        this.playerGroup.position.x - this.astarothGroup.position.x,
        this.playerGroup.position.z - this.astarothGroup.position.z
      ).length();
      if (distHoriz <= reach + 2.2) {
        const baseDmg = this.playerStats.isArmed ? (this.hasForgedAlbaGris ? (isHeavy ? 60 : 40) : (isHeavy ? 46 : 30)) : (isHeavy ? 24 : 15);
        const skillBonus = 1.0 + (this.progression.getDamageBonusPct(this.activeHero) / 100);
        const dmg = Math.round(baseDmg * this.attackBuffMultiplier * skillBonus);

        const hitRes = this.astarothEncounter.takeDamage(dmg, this.hasForgedAlbaGris);
        this.spawnFloatingText(
          this.astarothGroup.position,
          this.hasForgedAlbaGris ? `✨ -${hitRes.actualDamage} (¡CRÍTICO ALBA GRIS x2!)` : `-${hitRes.actualDamage}`,
          this.hasForgedAlbaGris ? '#88eeff' : '#ff2288'
        );
        this.audio.playCombatHit(isHeavy || this.hasForgedAlbaGris);
        if (isHeavy || this.hasForgedAlbaGris) {
          this.combatVfx?.spawnParryOrCritFlash(this.astarothGroup.position, 'crit');
        }

        if (isHeavy && this.astarothEncounter.state !== 'STUNNED') {
          this.astarothEncounter.setState('STUNNED');
          this.astarothTimer = 1.2 * this.getStaggerMultiplier();
          this.spawnFloatingText(this.astarothGroup.position, '⚡ ¡NÚCLEO EXPUESTO! [E] ¡REMATAR!', '#ffd700');
        }

        this.updateHUD();
        if (hitRes.defeated) {
          this.handleAstarothDefeat();
        }
      }
    }

    // Restore base buff multiplier after single-strike combo/counter scaling
    this.attackBuffMultiplier = savedAttackBuffMult;
  }

  // =========================================================================
  // ABYSSAL RANGED PROJECTILES & PROPS
  // =========================================================================
  private shootAbyssalArrow(isHeavy: boolean): void {
    const shot = this.arsenalManager.prepareArrowShot(this.inventory, isHeavy);
    const counterRes = this.combatFlow.consumeCounterAttack();
    this.isPlayerAttacking = true;
    this.attackCooldown = isHeavy ? 0.44 : 0.24;
    this.audio.playBowShot();

    if (counterRes.triggered) {
      this.combatVfx?.spawnParryOrCritFlash(this.playerGroup.position, 'crit');
      this.spawnFloatingText(this.playerGroup.position, '⚡ ¡FLECHA DE CONTRAATAQUE (+50%)!', '#00eeff');
    }
    this.syncCombatFlowUI();

    // Bow recoil animation
    if (this.khaterineBowMesh) {
      this.khaterineBowMesh.position.z -= 0.15;
      setTimeout(() => {
        if (this.khaterineBowMesh) this.khaterineBowMesh.position.z += 0.15;
        this.isPlayerAttacking = false;
      }, isHeavy ? 240 : 155);
    }

    const forward = new THREE.Vector3(0, 0, -1).applyEuler(this.playerGroup.rotation).normalize();
    const spawnPos = this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.25, 0)).add(forward.clone().multiplyScalar(0.7));

    // Enhanced 3-Arrow Elemental Mesh (Abyssal Violet Torus / Fire Ember Tip / Silver Astral Halo + Fletching)
    const arrowGroup = new THREE.Group();
    arrowGroup.position.copy(spawnPos);

    const arrowShaftMat = new THREE.MeshBasicMaterial({ color: counterRes.triggered ? 0x00eeff : shot.colorHex });
    const arrowHeadMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, isHeavy ? 1.05 : 0.78, 6), arrowShaftMat);
    shaft.rotation.x = Math.PI / 2;
    arrowGroup.add(shaft);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.26, 6), arrowHeadMat);
    tip.position.z = -0.44;
    tip.rotation.x = -Math.PI / 2;
    arrowGroup.add(tip);

    // Glowing Elemental Fletching Fins & Energy Ring
    const finMat = new THREE.MeshBasicMaterial({
      color: shot.arrowType === 'fire' ? 0xffaa22 : shot.arrowType === 'silver' ? 0x88ffff : 0xe056fd,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide
    });
    const finH = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), finMat);
    finH.position.z = 0.34;
    finH.rotation.x = Math.PI / 2;
    const finV = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), finMat);
    finV.position.z = 0.34;
    finV.rotation.y = Math.PI / 2;
    const energyRing = new THREE.Mesh(new THREE.TorusGeometry(isHeavy ? 0.15 : 0.1, 0.022, 6, 14), finMat);
    energyRing.position.z = -0.18;
    arrowGroup.add(finH, finV, energyRing);

    const light = new THREE.PointLight(shot.colorHex, isHeavy || counterRes.triggered ? 4.4 : 2.6, 6.5);
    arrowGroup.add(light);

    // Look in flying direction
    arrowGroup.lookAt(spawnPos.clone().add(forward));
    this.scene.add(arrowGroup);

    const speed = isHeavy ? 24 : 20;
    const arrowBonus = 1.0 + (this.progression.getArrowDamageBonusPct() / 100);
    const vel = forward.multiplyScalar(speed);
    // Subtle heroic bow trajectory lift
    vel.y = isHeavy ? 0.55 : 0.85;

    this.projectiles.push({
      mesh: arrowGroup,
      light,
      velocity: vel,
      life: 1.8,
      maxLife: 1.8,
      damage: Math.round(shot.baseDamage * this.attackBuffMultiplier * arrowBonus * counterRes.multiplier),
      isHeavy: isHeavy || counterRes.triggered,
      arrowType: shot.arrowType,
      trailTimer: 0,
      isCounterShot: counterRes.triggered
    });
    this.updateHUD();
  }

  private updateProjectiles(delta: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= delta;

      if (p.isThrownFlask) {
        p.velocity.y -= 14.0 * delta;
        p.mesh.rotation.x += 8.0 * delta;
        p.mesh.rotation.z += 6.0 * delta;
      } else {
        // Gentle ballistic bow arc + luminous elemental flight trail for Khaterine's 3 arrow types
        p.velocity.y -= 1.65 * delta;
        p.trailTimer = (p.trailTimer ?? 0) - delta;
        if (p.trailTimer <= 0) {
          p.trailTimer = 0.026;
          this.combatVfx?.spawnArrowTrailNode(p.mesh.position, p.arrowType || 'abyssal', p.isHeavy);
        }
      }

      p.mesh.position.addScaledVector(p.velocity, delta);
      if (!p.isThrownFlask) {
        p.mesh.lookAt(p.mesh.position.clone().add(p.velocity));
      }

      // Thrown flask floor impact
      if (p.isThrownFlask && p.mesh.position.y <= 0.2) {
        this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      let collided = false;

      // 1. Check hound enemy collision
      if (this.enemyState !== 'DEAD') {
        const dEnemy = p.mesh.position.distanceTo(this.enemyGroup.position.clone().add(new THREE.Vector3(0, 0.6, 0)));
        if (dEnemy <= 1.4) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            this.enemyHealth = Math.max(0, this.enemyHealth - p.damage);
            const label = p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : p.arrowType === 'silver' ? 'FLECHA DE PLATA' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.enemyGroup.position, `-${p.damage} (${label})`, p.isHeavy ? '#ffd700' : '#d999ff');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'hound', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
              this.spawnFloatingText(this.enemyGroup.position, '🔥 ¡QUEMADURA DE FUEGO FATUO!', '#ff7722');
            }

            if (p.isHeavy || p.arrowType === 'silver') {
              this.enemyState = 'STUNNED';
              this.enemyTimer = p.arrowType === 'silver' ? 1.5 : 1.0;
            }

            if (this.enemyHealth <= 0) {
              this.enemyState = 'DEAD';
              this.spawnFloatingText(this.enemyGroup.position, '¡PURIFICADO! (+40 EXP)', '#ffd700');
              this.audio.playFinisherSound(true);
              this.enemyGroup.position.y = -0.3;
              this.awardEnemyKillRewards('hound', false);
            }
            this.updateHUD();
          }
        }
      }

      // 2. Check cultist enemy collision
      if (!collided && this.cultistState !== 'DEAD') {
        const dCultist = p.mesh.position.distanceTo(this.cultistGroup.position.clone().add(new THREE.Vector3(0, 0.8, 0)));
        if (dCultist <= 1.5) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            this.cultistHealth = Math.max(0, this.cultistHealth - p.damage);
            const label = p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : p.arrowType === 'silver' ? 'FLECHA DE PLATA' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.cultistGroup.position, `-${p.damage} (${label})`, p.isHeavy ? '#ffd700' : '#a3ffc7');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'cultist', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
              this.spawnFloatingText(this.cultistGroup.position, '🔥 ¡QUEMADURA DE FUEGO FATUO!', '#ff7722');
            }

            if (p.isHeavy || p.arrowType === 'silver') {
              this.cultistState = 'STUNNED';
              this.cultistTimer = p.arrowType === 'silver' ? 1.6 : 1.0;
              this.spawnFloatingText(this.cultistGroup.position, '¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
            }

            if (this.cultistHealth <= 0) {
              this.cultistState = 'DEAD';
              this.spawnFloatingText(this.cultistGroup.position, '¡PORTADOR DE CENIZA PURIFICADO! (+60 EXP)', '#ffd700');
              this.audio.playFinisherSound(true);
              this.cultistGroup.position.y = -0.3;
              this.cultistCenserLight.intensity = 0;
              this.awardEnemyKillRewards('cultist', false);
            }
            this.updateHUD();
          }
        }
      }

      // 3. Check chain zealot enemy collision
      if (!collided && this.zealotState !== 'DEAD') {
        const dZealot = p.mesh.position.distanceTo(this.zealotGroup.position.clone().add(new THREE.Vector3(0, 0.9, 0)));
        if (dZealot <= 1.6) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            this.zealotHealth = Math.max(0, this.zealotHealth - p.damage);
            const label = p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : p.arrowType === 'silver' ? 'FLECHA DE PLATA' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.zealotGroup.position, `-${p.damage} (${label})`, p.isHeavy ? '#ffd700' : '#ff7788');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'zealot', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
              this.spawnFloatingText(this.zealotGroup.position, '🔥 ¡QUEMADURA DE FUEGO FATUO!', '#ff7722');
            }

            if (p.isHeavy || p.arrowType === 'silver') {
              this.zealotState = 'STUNNED';
              this.zealotTimer = p.arrowType === 'silver' ? 1.8 : 1.1;
              this.spawnFloatingText(this.zealotGroup.position, '¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
            }

            if (this.zealotHealth <= 0) {
              this.zealotState = 'DEAD';
              this.spawnFloatingText(this.zealotGroup.position, '¡FLAGELANTE PURIFICADO! (+80 EXP)', '#ffd700');
              this.audio.playFinisherSound(true);
              this.zealotGroup.position.y = -0.3;
              this.awardEnemyKillRewards('zealot', false);
            }
            this.updateHUD();
          }
        }
      }

      // 4. Check Crypt Skeleton collision
      if (!collided && this.skeletonState !== 'DEAD') {
        const dSkel = p.mesh.position.distanceTo(this.skeletonGroup.position.clone().add(new THREE.Vector3(0, 1.0, 0)));
        if (dSkel <= 1.5) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const finalDmg = p.arrowType === 'silver' ? Math.round(p.damage * 1.5) : p.damage;
            this.skeletonHealth = Math.max(0, this.skeletonHealth - finalDmg);
            const label = p.arrowType === 'silver' ? '¡CRÍTICO DE PLATA!' : p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.skeletonGroup.position, `-${finalDmg} (${label})`, p.isHeavy || p.arrowType === 'silver' ? '#ffd700' : '#00e5ff');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'skeleton', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
              this.spawnFloatingText(this.skeletonGroup.position, '🔥 ¡QUEMADURA DE FUEGO FATUO!', '#ff7722');
            }

            if (p.isHeavy || p.arrowType === 'silver') {
              this.skeletonState = 'STUNNED';
              this.skeletonTimer = p.arrowType === 'silver' ? 2.0 : 1.3;
              this.spawnFloatingText(this.skeletonGroup.position, '¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
            }

            if (this.skeletonHealth <= 0) {
              this.skeletonState = 'DEAD';
              this.spawnFloatingText(this.skeletonGroup.position, '¡PENITENTE PURIFICADO! (+100 EXP)', '#00e5ff');
              this.audio.playFinisherSound(true);
              this.skeletonGroup.position.y = -0.3;
              this.awardEnemyKillRewards('skeleton', false);
            }
            this.updateHUD();
          }
        }
      }

      // 5. Check Morwenna collision
      if (!collided && this.morwennaState !== 'DORMANT' && this.morwennaState !== 'DEAD' && this.morwennaState !== 'PHASE2_TRANSITION') {
        const dMorw = p.mesh.position.distanceTo(this.morwennaGroup.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
        if (dMorw <= 1.8) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const mResult = this.morwennaEncounter.takeDamage(p.damage);
            this.morwennaHealth = mResult.currentHealth;
            const label = p.arrowType === 'fire' ? 'FUEGO FATUO' : p.arrowType === 'silver' ? 'PLATA SAGRADA' : 'DISPARO ABISAL';
            this.spawnFloatingText(this.morwennaGroup.position, `-${p.damage} (${label})`, p.isHeavy ? '#ffd700' : '#ff88ee');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'morwenna', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
              this.spawnFloatingText(this.morwennaGroup.position, '🔥 ¡CRISOL EN LLAMAS!', '#ff7722');
            }

            if (p.isHeavy && this.morwennaState !== 'STUNNED') {
              this.morwennaState = 'STUNNED';
              this.morwennaTimer = 1.4 * this.getStaggerMultiplier();
              this.spawnFloatingText(this.morwennaGroup.position, '¡ATURDIDA! [E] ¡REMATAR!', '#ffaa44');
            }

            if (mResult.transitionedToPhase2) {
              this.triggerMorwennaPhase2();
            } else if (mResult.defeated) {
              this.handleMorwennaDefeat();
            }
            this.updateHUD();
          }
        }
      }

      // 6. Check Catacomb Inquisitor collision
      if (!collided && this.dungeonAreaManager.currentArea === 'crypts_interior' && !this.inquisitorEncounter.isDefeated) {
        const dInq = p.mesh.position.distanceTo(this.inquisitorGroup.position.clone().add(new THREE.Vector3(0, 1.3, 0)));
        if (dInq <= 1.8) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            // Silver arrows ignore frontal shield block
            const bypassShield = p.arrowType === 'silver';
            const hitRes = this.inquisitorEncounter.takeDamage(p.damage, bypassShield ? false : true);
            const label = bypassShield ? '¡PERFORA-ESCUDO (PLATA)!' : p.arrowType === 'fire' ? 'FUEGO FATUO' : 'DISPARO ABISAL';
            this.spawnFloatingText(this.inquisitorGroup.position, `-${hitRes.actualDamage} (${label})`, p.isHeavy || bypassShield ? '#ffd700' : '#ff4466');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'inquisitor', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
              this.spawnFloatingText(this.inquisitorGroup.position, '🔥 ¡INQUISIDOR EN LLAMAS!', '#ff7722');
            }

            if (this.inquisitorHpBarFill) {
              this.inquisitorHpBarFill.style.width = `${Math.max(0, (this.inquisitorEncounter.health / this.inquisitorEncounter.maxHealth) * 100)}%`;
            }
            if (hitRes.defeated) {
              this.handleInquisitorDefeat();
            }
            this.updateHUD();
          }
        }
      }

      // 7. Check Crypt Ambush Skeleton collision
      if (!collided && this.dungeonAreaManager.currentArea === 'crypts_interior' && this.cryptAmbushAwakened && !this.cryptAmbushDead) {
        const dAmbush = p.mesh.position.distanceTo(this.cryptAmbushSkeletonGroup.position.clone().add(new THREE.Vector3(0, 1.0, 0)));
        if (dAmbush <= 1.5) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const finalDmg = p.arrowType === 'silver' ? Math.round(p.damage * 1.5) : p.damage;
            this.cryptAmbushHp = Math.max(0, this.cryptAmbushHp - finalDmg);
            const label = p.arrowType === 'silver' ? '¡CRÍTICO DE PLATA!' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, `-${finalDmg} (${label})`, p.isHeavy || p.arrowType === 'silver' ? '#ffd700' : '#00e5ff');
            this.audio.playCombatHit(p.isHeavy);

            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'crypt_ambush', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
            }

            if (this.cryptAmbushHp <= 0) {
              this.cryptAmbushDead = true;
              this.cryptAmbushSkeletonGroup.position.y = -0.3;
              this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, '¡PENITENTE PURIFICADO! (+80 EXP)', '#00e5ff');
              this.awardEnemyKillRewards('crypt_ambush', false);
            }
            this.updateHUD();
          }
        }
      }

      // 8. Check Root Prowler (Acechador de Raíces) collision in Black Willow Forest
      if (!collided && this.dungeonAreaManager.currentArea === 'black_willow_forest' && !this.rootProwlerEncounter.isDefeated) {
        const dProwler = p.mesh.position.distanceTo(this.rootProwlerGroup.position.clone().add(new THREE.Vector3(0, 0.8, 0)));
        if (dProwler <= 1.8) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const isFire = p.arrowType === 'fire';
            const hitRes = this.rootProwlerEncounter.takeDamage(p.damage, isFire);
            const label = isFire ? '¡VULNERABILIDAD FUEGO (+50%)!' : p.arrowType === 'silver' ? 'FLECHA DE PLATA' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.rootProwlerGroup.position, `-${hitRes.actualDamage} (${label})`, isFire ? '#ff7722' : p.isHeavy ? '#ffd700' : '#bb44ff');
            this.audio.playCombatHit(p.isHeavy || isFire);

            if (isFire) {
              this.activeBurnEffects.push({ targetId: 'root_prowler', ticksLeft: 6, dmgPerTick: 6, timer: 0.5 });
              this.spawnFloatingText(this.rootProwlerGroup.position, '🔥 ¡RAÍCES EN LLAMAS!', '#ff7722');
            }

            if (p.isHeavy || isFire) {
              this.rootProwlerEncounter.setState('STUNNED');
              this.rootProwlerTimer = 1.4;
              this.spawnFloatingText(this.rootProwlerGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
            }

            if (this.rootProwlerHpBarFill) {
              this.rootProwlerHpBarFill.style.width = `${Math.max(0, (this.rootProwlerEncounter.health / this.rootProwlerEncounter.maxHealth) * 100)}%`;
            }

            if (hitRes.defeated) {
              this.handleRootProwlerDefeat();
            }
            this.updateHUD();
          }
        }
      }

      // 8b-0. Check Acts II, IV & V Secondary Enemies collision
      if (!collided) {
        const curArea = this.dungeonAreaManager.currentArea;
        for (const actEnemy of this.actEnemies) {
          if (actEnemy.spec.area !== curArea || actEnemy.state === 'DEAD') continue;
          const dAct = p.mesh.position.distanceTo(actEnemy.group.position.clone().add(new THREE.Vector3(0, 1.1, 0)));
          if (dAct <= 1.55) {
            collided = true;
            if (p.isThrownFlask) {
              this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
            } else {
              actEnemy.hp = Math.max(0, actEnemy.hp - p.damage);
              this.spawnFloatingText(actEnemy.group.position, `-${p.damage}`, p.isHeavy ? '#ffd700' : '#d999ff');
              this.audio.playCombatHit(p.isHeavy);
              if ((p.isHeavy || p.arrowType === 'silver') && actEnemy.hp > 0) {
                actEnemy.state = 'STUNNED';
                actEnemy.timer = 1.5;
                this.spawnFloatingText(actEnemy.group.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
              }
              if (actEnemy.hp <= 0) {
                actEnemy.state = 'DEAD';
                actEnemy.warningMesh.visible = false;
                this.progression.addExp(actEnemy.spec.expReward);
                this.inventory.addItem(CANONICAL_MATERIALS.ash_purified, 1);
                this.audio.playFinisherSound(true);
                this.spawnFloatingText(actEnemy.group.position, `⚔ ¡PURIFICADO! (+${actEnemy.spec.expReward} EXP)`, '#ffd700');
              }
              this.updateHUD();
            }
            break;
          }
        }
      }

      // 8b. Check Act II Boss: Crucible Guardian collision
      if (!collided && this.dungeonAreaManager.currentArea === 'belltower_summit' && !this.crucibleGuardianEncounter.isDefeated) {
        const dGuard = p.mesh.position.distanceTo(this.crucibleGuardianGroup.position.clone().add(new THREE.Vector3(0, 1.3, 0)));
        if (dGuard <= 1.9) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const isVulnerable = this.crucibleGuardianEncounter.state === 'STUNNED';
            const hitRes = this.crucibleGuardianEncounter.takeDamage(p.damage, isVulnerable);
            const label = p.arrowType === 'silver' ? 'FLECHA DE PLATA' : p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.crucibleGuardianGroup.position, `-${hitRes.actualDamage} (${label})`, p.isHeavy ? '#ffd700' : '#ff7722');
            this.audio.playCombatHit(p.isHeavy);
            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'crucible_guardian', ticksLeft: 6, dmgPerTick: 5, timer: 0.5 });
            }
            if (p.isHeavy || p.arrowType === 'silver') {
              this.crucibleGuardianEncounter.setState('STUNNED');
              this.crucibleTimer = 1.4;
              this.spawnFloatingText(this.crucibleGuardianGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffaa44');
            }
            if (hitRes.defeated) this.handleCrucibleGuardianDefeat();
            this.updateHUD();
          }
        }
      }

      // 8c-0. Check Act III Vanguard Bridge Guards collision (Silver/Heavy Arrows can knock off bridge!)
      if (!collided && this.dungeonAreaManager.currentArea === 'great_stone_bridge') {
        for (const guard of this.bridgeGuards) {
          if (guard.isDead || guard.fallingToAbyss) continue;
          const dGuard = p.mesh.position.distanceTo(guard.group.position.clone().add(new THREE.Vector3(0, 1.1, 0)));
          if (dGuard <= 1.55) {
            collided = true;
            if (p.isThrownFlask) {
              this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
            } else {
              const thrownOff = this.checkBridgeAbyssKnockoff(guard, p.velocity.clone(), p.isHeavy || p.arrowType === 'silver');
              if (!thrownOff) {
                guard.hp = Math.max(0, guard.hp - p.damage);
                this.spawnFloatingText(guard.group.position, `-${p.damage}`, p.isHeavy ? '#ffd700' : '#d999ff');
                this.audio.playCombatHit(p.isHeavy);
                if (guard.hp <= 0) {
                  guard.isDead = true;
                  guard.group.position.y = -0.35;
                  this.progression.addExp(70);
                  this.audio.playFinisherSound(true);
                  this.spawnFloatingText(guard.group.position, '⚔ ¡GUARDIA DERROTADO! (+70 EXP)', '#ffd700');
                }
                this.updateHUD();
              }
            }
            break;
          }
        }
      }

      // 8c. Check Act III Boss: Captain Áureo Vane collision
      if (!collided && this.dungeonAreaManager.currentArea === 'great_stone_bridge' && !this.captainVaneEncounter.isDefeated) {
        const dVane = p.mesh.position.distanceTo(this.captainVaneGroup.position.clone().add(new THREE.Vector3(0, 1.2, 0)));
        if (dVane <= 1.9) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const isSilver = p.arrowType === 'silver';
            const toVane = this.captainVaneGroup.position.clone().sub(p.mesh.position).normalize();
            const vaneFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.captainVaneGroup.quaternion);
            const isFrontal = toVane.dot(vaneFwd) < -0.2;

            if (isSilver && this.captainVaneEncounter.shieldRaised) {
              this.captainVaneEncounter.breakShield();
              this.vaneTimer = 1.8;
              this.audio.playSfx('shield_break');
              if (this.vaneShieldMesh) this.vaneShieldMesh.rotation.x = 1.1;
              this.spawnFloatingText(this.captainVaneGroup.position, '💥 ¡PLATA QUIEBRA EL ESCUDO DE TORRE!', '#66ccff');
            }

            const bypassByFlank = this.hasFreedRefugees && this.isLockOnActive;
            const hitRes = this.captainVaneEncounter.takeDamage(p.damage, isFrontal, isSilver || p.isHeavy || bypassByFlank);
            if (hitRes.blocked) {
              this.spawnFloatingText(this.captainVaneGroup.position, `-${hitRes.actualDamage} (¡BLOQUEADO! USA FLECHA DE PLATA)`, '#ffd700');
              this.audio.playShieldCrush();
            } else {
              const label = isSilver ? '¡ANTI-ESCUDO PLATA!' : bypassByFlank ? '¡FLANQUEO!' : p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : 'FLECHA ABISAL';
              this.spawnFloatingText(this.captainVaneGroup.position, `-${hitRes.actualDamage} (${label})`, isSilver ? '#66ccff' : '#ffd700');
              this.audio.playCombatHit(p.isHeavy || isSilver);
              if (p.arrowType === 'fire') {
                this.activeBurnEffects.push({ targetId: 'captain_vane', ticksLeft: 6, dmgPerTick: 5, timer: 0.5 });
              }
            }
            if (hitRes.defeated) this.handleCaptainVaneDefeat();
            this.updateHUD();
          }
        }
      }

      // 8d. Check Act IV Boss: Rex Malphas collision
      if (!collided && this.dungeonAreaManager.currentArea === 'londinium_citadel' && !this.rexMalphasEncounter.isDefeated) {
        const dMalphas = p.mesh.position.distanceTo(this.rexMalphasGroup.position.clone().add(new THREE.Vector3(0, 1.3, 0)));
        if (dMalphas <= 1.9) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const brazierMult = computeMalphasBrazierMultiplier(this.destroyedNarcoticBraziersCount);
            const hitRes = this.rexMalphasEncounter.takeDamage(Math.round(p.damage * brazierMult));
            const label = p.arrowType === 'silver' ? 'FLECHA DE PLATA' : p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.rexMalphasGroup.position, `-${hitRes.actualDamage} (${label})`, '#cc44ff');
            this.audio.playCombatHit(p.isHeavy);
            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'rex_malphas', ticksLeft: 6, dmgPerTick: 6, timer: 0.5 });
            }
            if (hitRes.transitionedToPhase2) {
              this.triggerRexMalphasPhase2();
            } else if (hitRes.defeated) {
              this.handleRexMalphasDefeat();
            }
            this.updateHUD();
          }
        }
      }

      // 8e. Check Act V Final Titan: Astaroth collision (horizontal cylinder hitbox under floating Black Sun)
      if (!collided && this.dungeonAreaManager.currentArea === 'inverted_cathedral' && !this.astarothEncounter.isDefeated) {
        const dAstarothHoriz = new THREE.Vector2(
          p.mesh.position.x - this.astarothGroup.position.x,
          p.mesh.position.z - this.astarothGroup.position.z
        ).length();
        if (dAstarothHoriz <= 3.0) {
          collided = true;
          if (p.isThrownFlask) {
            this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
          } else {
            const empower = this.hasForgedAlbaGris || p.arrowType === 'silver';
            const hitRes = this.astarothEncounter.takeDamage(p.damage, empower);
            const label = empower ? '¡CRÍTICO LUZ/PLATA x2!' : p.arrowType === 'fire' ? 'FLECHA DE FUEGO' : 'FLECHA ABISAL';
            this.spawnFloatingText(this.astarothGroup.position, `-${hitRes.actualDamage} (${label})`, empower ? '#88eeff' : '#ff2288');
            this.audio.playCombatHit(p.isHeavy || empower);
            if (p.arrowType === 'fire') {
              this.activeBurnEffects.push({ targetId: 'astaroth', ticksLeft: 6, dmgPerTick: 8, timer: 0.5 });
            }
            if (hitRes.defeated) this.handleAstarothDefeat();
            this.updateHUD();
          }
        }
      }

      // 9. Check Destructibles collision
      if (!collided) {
        for (const prop of this.destructibles) {
          if (!prop.isDestroyed) {
            const dProp = p.mesh.position.distanceTo(prop.position);
            if (dProp <= prop.radius + 0.3) {
              collided = true;
              if (p.isThrownFlask) {
                this.explodeHolyFireFlask(p.mesh.position.clone(), p.damage);
              } else {
                this.destroyProp(prop);
              }
              break;
            }
          }
        }
      }

      // Cleanup + Elemental Arrow Impact VFX Burst
      if (collided || p.life <= 0) {
        if (collided && !p.isThrownFlask) {
          this.combatVfx?.spawnArrowImpactBurst(p.mesh.position, p.arrowType || 'abyssal', p.isHeavy);
          if (p.isCounterShot) {
            this.combatVfx?.spawnParryOrCritFlash(p.mesh.position, 'crit');
          }
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private awardEnemyKillRewards(enemyType: 'hound' | 'cultist' | 'zealot' | 'skeleton' | 'inquisitor' | 'crypt_ambush', isFinisher: boolean = false): void {
    if (enemyType === 'hound') {
      const exp = isFinisher ? 75 : 40;
      this.progression.addExp(exp);
      this.inventory.addItem(CANONICAL_MATERIALS.blood_hound, 1);
      this.spawnFloatingText(this.playerGroup.position, '🔥 +1 Esencia de Fuego Fatuo obtenida', '#ffaa44');
    } else if (enemyType === 'cultist') {
      const exp = isFinisher ? 100 : 60;
      this.progression.addExp(exp);
      this.inventory.addItem(CANONICAL_MATERIALS.herb_silverleaf, 2);
      this.inventory.addItem(CANONICAL_MATERIALS.ash_purified, 1);
      this.spawnFloatingText(this.playerGroup.position, '🍃 +2 Hoja de Plata | ✨ +1 Ceniza Purificada', '#2ecc71');
    } else if (enemyType === 'zealot') {
      const exp = isFinisher ? 150 : 80;
      this.progression.addExp(exp);
      this.inventory.addItem(CANONICAL_MATERIALS.salve_base, 1);
      this.inventory.addItem(CANONICAL_MATERIALS.ash_purified, 2);
      this.spawnFloatingText(this.playerGroup.position, '🍯 +1 Ungüento Base | ✨ +2 Ceniza Purificada', '#ffd7aa');
    } else if (enemyType === 'skeleton') {
      const exp = isFinisher ? 180 : 100;
      this.progression.addExp(exp);
      this.inventory.addItem(CANONICAL_MATERIALS.water_blessed, 1);
      this.inventory.addItem(CANONICAL_MATERIALS.ash_purified, 1);
      this.spawnFloatingText(this.playerGroup.position, '💧 +1 Agua Bendita | ✨ +1 Ceniza Purificada', '#66ccff');
    } else if (enemyType === 'crypt_ambush') {
      const exp = isFinisher ? 140 : 80;
      this.progression.addExp(exp);
      this.inventory.addItem(CANONICAL_MATERIALS.water_blessed, 1);
      this.spawnFloatingText(this.playerGroup.position, '💧 +1 Agua Bendita obtenida', '#66ccff');
    } else if (enemyType === 'inquisitor') {
      this.spawnFloatingText(this.playerGroup.position, '👑 +2 Agua Bendita | +2 Ceniza Purificada | +Sello de Inquisición', '#ffd700');
    }
  }

  private destroyProp(prop: DestructibleProp3D): void {
    prop.isDestroyed = true;
    this.scene.remove(prop.mesh);
    this.audio.playWoodBreak();
    this.createDebrisExplosion(prop.position);
    this.visualDesigns.spawnVfxBillboard(
      this.scene,
      prop.position.clone().add(new THREE.Vector3(0, 0.7, 0)),
      1.9,
      1.9,
      '/assets/vfx/fx_bone_shatter.png',
      5,
      18
    );
    this.progression.addExp(15);
    this.spawnFloatingText(prop.position, `+15 EXP (${prop.name})`, '#ffd700');

    // 45% chance to drop crafting herb or salve base
    const roll = Math.random();
    if (roll < 0.45) {
      const mat = roll < 0.25 ? CANONICAL_MATERIALS.herb_silverleaf : CANONICAL_MATERIALS.salve_base;
      this.inventory.addItem(mat, 1);
      this.spawnFloatingText(prop.position.clone().add(new THREE.Vector3(0, 0.5, 0)), `🎒 +1 ${mat.name}`, '#2ecc71');
    }

    // Phase 2 Act IV: Destroying a Royal Narcotic Incense Brazier awakens its noble citizen & weakens Rex Malphas (+15% each)
    if (prop.id.startsWith('narcotic_brazier_')) {
      this.destroyedNarcoticBraziersCount = Math.min(3, this.destroyedNarcoticBraziersCount + 1);
      this.chronicle.recordBrazierDestroyed(this.destroyedNarcoticBraziersCount);
      const citizen = this.hypnotizedCitizens.find(c => c.id === prop.id);
      if (citizen && !citizen.awakened) {
        citizen.awakened = true;
        citizen.group.scale.y = 1.35; // Citizen stands up from kneeling trance
        citizen.hazeLight.color.setHex(0x88eeff);
        citizen.hazeLight.intensity = 1.2;
      }

      this.spawnFloatingText(
        prop.position.clone().add(new THREE.Vector3(0, 0.8, 0)),
        `🌿 ¡BRASERO NARCÓTICO DESTRUIDO! (CIUDADANO DESPIERTA & MALPHAS +${this.destroyedNarcoticBraziersCount * 15}% DAÑO)`,
        '#ffd700'
      );

      if (this.destroyedNarcoticBraziersCount === 1) {
        this.setDialogueToast(
          'Ciudadano Despierto (Londinium)',
          '«¡El humo dorado nos cegaba! ¡El rey Alaric nos hizo creer que el Sol del Abismo era la gracia del Cáliz!»',
          '/assets/characters/portrait_cedric.png',
          '#ffd700'
        );
      } else if (this.destroyedNarcoticBraziersCount === 2) {
        this.setDialogueToast(
          'Noble Liberada (Londinium)',
          '«¡Huid del Salón de los Espejos! ¡Quien cree sus reflejos entrega su voluntad a la Ley del Deseo!»',
          '/assets/characters/portrait_elowen.png',
          '#ffd700'
        );
      } else {
        this.setDialogueToast(
          'Erudito de Londinium',
          '«¡Todos los braseros han caído! ¡La armadura solar de Rex Malphas ha perdido su escudo narcótico!»',
          '/assets/characters/portrait_thomas.png',
          '#88eeff'
        );
      }
    }

    this.updateHUD();
  }

  private createDebrisExplosion(pos: THREE.Vector3): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3219, roughness: 0.9 });
    const count = 7;

    for (let i = 0; i < count; i++) {
      const geo = new THREE.BoxGeometry(0.12 + Math.random() * 0.08, 0.12 + Math.random() * 0.08, 0.12 + Math.random() * 0.08);
      const mesh = new THREE.Mesh(geo, woodMat);
      mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4));
      mesh.castShadow = true;
      this.scene.add(mesh);

      this.debrisParticles.push({
        mesh,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 3.5, 3.2 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5),
        rotSpeed: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 1.2,
        maxLife: 1.2
      });
    }
  }

  private updateDebris(delta: number): void {
    for (let i = this.debrisParticles.length - 1; i >= 0; i--) {
      const d = this.debrisParticles[i];
      d.life -= delta;
      d.velocity.y -= 13.0 * delta; // Gravity
      d.mesh.position.addScaledVector(d.velocity, delta);

      d.mesh.rotation.x += d.rotSpeed.x * delta;
      d.mesh.rotation.y += d.rotSpeed.y * delta;

      // Floor bounce
      if (d.mesh.position.y < 0.08) {
        d.mesh.position.y = 0.08;
        d.velocity.y *= -0.4;
        d.velocity.x *= 0.7;
        d.velocity.z *= 0.7;
      }

      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.debrisParticles.splice(i, 1);
      }
    }
  }

  private executeDodge(): void {
    if (this.playerStats.isDodging || this.dodgeTimer > 0) return;

    this.playerStats.isDodging = true;
    this.dodgeTimer = 0.55;
    this.audio.playSfx('dodge');

    // Propel player in forward direction (with Shadow Step boost if unlocked for Khaterine)
    const isShadowStep = this.activeHero === 'khaterine' && this.progression.isSkillUnlocked('khaterine_shadow_step');
    const speed = isShadowStep ? 9.5 * 1.3 : 9.5;

    const forward = new THREE.Vector3(0, 0, -1).applyEuler(this.playerGroup.rotation);
    this.playerVelocity.copy(forward.multiplyScalar(speed));

    if (this.dungeonAreaManager.currentArea === 'inverted_cathedral') {
      // Astral leap impulse across floating marble slabs over the cosmic abyss
      this.playerGroup.position.y += 0.65;
      this.spawnFloatingText(this.playerGroup.position, '✨ ¡IMPULSO ASTRAL!', '#88eeff');
    } else {
      this.spawnFloatingText(this.playerGroup.position, isShadowStep ? '¡PASO ESPECTRAL (+30%)!' : '¡ESQUIVADO!', '#88ffaa');
    }

    setTimeout(() => {
      this.playerStats.isDodging = false;
    }, 280);
  }

  private executeThrowWeapon(): void {
    if (this.activeHero === 'thomas') {
      const flaskRes = this.arsenalManager.throwHolyFireFlask(this.inventory);
      if (flaskRes.success) {
        this.throwHolyFireFlaskProjectile(flaskRes.damage);
        this.updateHUD();
        return;
      }
    }

    if (!this.playerStats.isArmed) return;

    this.playerStats.isArmed = false;
    this.playerSwordMesh.visible = false;
    this.playerFistsGroup.visible = true;
    this.audio.playSfx('dodge');

    // Create Dropped Sword in World (clamped to current zone bounds, aims at locked target if Lock-On is active)
    let forward = new THREE.Vector3(0, 0, -1).applyEuler(this.playerGroup.rotation);
    if (this.isLockOnActive && this.lockedTargetGroup) {
      const toTarget = this.lockedTargetGroup.position.clone().sub(this.playerGroup.position);
      toTarget.y = 0;
      if (toTarget.lengthSq() > 0.1) {
        forward = toTarget.normalize();
      }
    }
    const dropPos = this.playerGroup.position.clone().add(forward.multiplyScalar(4.5));
    const bounds = this.dungeonAreaManager.getBounds();
    const maxAllowedX = (this.dungeonAreaManager.currentArea === 'surface' && dropPos.z >= 0.5 && dropPos.z <= 9.5) ? 12.0 : bounds.maxX - 0.4;
    dropPos.x = THREE.MathUtils.clamp(dropPos.x, bounds.minX + 0.4, maxAllowedX);
    dropPos.z = THREE.MathUtils.clamp(dropPos.z, bounds.minZ + 0.5, bounds.maxZ - 0.5);
    dropPos.y = this.getTerrainHeightAt(dropPos.x, dropPos.z) + 0.45;

    // Canonical Chapter IX Tactical Interaction: Jamming the Great Bronze Crucible Gear with Thomas's thrown sword!
    if (
      this.dungeonAreaManager.currentArea === 'belltower_summit' &&
      !this.crucibleGuardianEncounter.isDefeated &&
      !this.hasTriggeredCrucibleGearJam &&
      (dropPos.distanceTo(new THREE.Vector3(0, 0, -214)) <= 6.5 || dropPos.distanceTo(this.crucibleGuardianGroup.position) <= 5.0)
    ) {
      this.hasTriggeredCrucibleGearJam = true;
      this.chronicle.unlock('crucible_saboteur');
      const res = this.crucibleGuardianEncounter.takeDamage(120, true);
      this.crucibleGuardianEncounter.setState('STUNNED');
      this.crucibleTimer = 3.0;
      this.triggerCinematicCameraBeat('crucible_jam', this.crucibleGuardianGroup.position);
      this.combatVfx?.spawnShockwaveRing(this.crucibleGuardianGroup.position, 0.6, 5.2, 0.6, 0xff7722, true);
      this.combatVfx?.spawnParticleBurst(this.crucibleGuardianGroup.position, 28, 'molten_bronze', {
        speed: 7.0,
        upwardBoost: 5.5,
        life: 0.9
      });
      this.audio.playFlaskExplosion?.();
      this.triggerScreenShake(0.65);
      this.visualDesigns.spawnVfxBillboard(
        this.scene,
        this.crucibleGuardianGroup.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
        2.8,
        2.0,
        '/assets/vfx/fx_slag_eruption.png',
        6,
        16
      );
      this.spawnFloatingText(this.crucibleGuardianGroup.position, `🔥 ¡CRISOL TRABADO! -${res.actualDamage} & ATURDIDO (3s)`, '#ff7722');
      this.setDialogueToast(
        'Capítulo IX — El Gran Crisol',
        '«¡Tu espada traba la cadena del Gran Crisol de Bronce! ¡El metal fundido se vuelca sobre el Guardián, agrietando su coraza!»',
        '/assets/characters/portrait_thomas.png',
        '#ff7722'
      );
      if (this.crucibleHpBarFill) {
        this.crucibleHpBarFill.style.width = `${Math.max(0, (this.crucibleGuardianEncounter.health / this.crucibleGuardianEncounter.maxHealth) * 100)}%`;
      }
      if (res.defeated) {
        this.handleCrucibleGuardianDefeat();
      }
    }

    this.droppedSwordGroup = new THREE.Group();
    this.droppedSwordGroup.position.copy(dropPos);

    // Stuck Sword geometry
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe6e0f8, metalness: 0.9, roughness: 0.2 });
    const swordModel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.04), bladeMat);
    swordModel.rotation.set(-0.35, 0.2, 0);
    this.droppedSwordGroup.add(swordModel);

    // Glowing beacon column
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.15, 3.5, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.45 })
    );
    beacon.position.y = 1.75;
    this.droppedSwordGroup.add(beacon);

    this.droppedSwordLight = new THREE.PointLight(0xffd700, 2.0, 5);
    this.droppedSwordLight.position.set(0, 1.2, 0);
    this.droppedSwordGroup.add(this.droppedSwordLight);

    this.scene.add(this.droppedSwordGroup);

    this.spawnFloatingText(this.playerGroup.position, '¡DESARMADO! [E] para recuperar', '#ffaa44');
    this.updateHUD();
  }

  private executeWeaponPickup(): void {
    if (this.playerStats.isArmed || !this.droppedSwordGroup) return;

    const dist = this.playerGroup.position.distanceTo(this.droppedSwordGroup.position);
    if (dist <= 2.8) {
      this.scene.remove(this.droppedSwordGroup);
      this.droppedSwordGroup = undefined;
      this.droppedSwordLight = undefined;

      this.playerStats.isArmed = true;
      this.playerSwordMesh.visible = true;
      this.playerFistsGroup.visible = false;
      this.audio.playSfx('menu_select');

      this.spawnFloatingText(this.playerGroup.position, '¡ESPADA RECUPERADA!', '#ffd700');
      this.updateHUD();
    }
  }

  public cycleKhaterineArrow(): void {
    if (this.activeHero !== 'khaterine') return;
    const newType = this.arsenalManager.cycleNextArrow();
    this.audio.playArrowSwitch?.();
    const nameMap: Record<ArrowType, string> = {
      abyssal: 'Flechas Abisales (Estándar)',
      fire: 'Flechas de Fuego Fatuo (Quemadura DoT)',
      silver: 'Flechas de Plata Consagrada (Aturdimiento & Anti-Escudo)'
    };
    this.spawnFloatingText(this.playerGroup.position, `🏹 ${nameMap[newType]}`, '#ffd700');
    this.updateHUD();
  }

  public selectKhaterineArrow(type: ArrowType): void {
    if (this.activeHero !== 'khaterine') return;
    this.arsenalManager.setSelectedArrowType(type);
    this.audio.playArrowSwitch?.();
    const nameMap: Record<ArrowType, string> = {
      abyssal: 'Flechas Abisales (Estándar)',
      fire: 'Flechas de Fuego Fatuo (Quemadura DoT)',
      silver: 'Flechas de Plata Consagrada (Aturdimiento & Anti-Escudo)'
    };
    this.spawnFloatingText(this.playerGroup.position, `🏹 ${nameMap[type]}`, '#ffd700');
    this.updateHUD();
  }

  private throwHolyFireFlaskProjectile(damage: number): void {
    this.audio.playSfx('dodge');
    this.spawnFloatingText(this.playerGroup.position, '🏺 ¡FRASCO DE FUEGO FATUO!', '#ff7722');

    const forward = new THREE.Vector3(0, 0, -1).applyEuler(this.playerGroup.rotation).normalize();
    const spawnPos = this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.3, 0)).add(forward.clone().multiplyScalar(0.5));

    const flaskGroup = new THREE.Group();
    flaskGroup.position.copy(spawnPos);

    // Flask bottle geometry
    const bottleGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.35, 8);
    const bottleMat = new THREE.MeshStandardMaterial({
      color: 0xff6600,
      emissive: 0xff3300,
      emissiveIntensity: 0.8,
      roughness: 0.2
    });
    const bottleMesh = new THREE.Mesh(bottleGeo, bottleMat);
    flaskGroup.add(bottleMesh);

    // Flask neck
    const neckGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.14, 8);
    const neckMat = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
    const neckMesh = new THREE.Mesh(neckGeo, neckMat);
    neckMesh.position.y = 0.22;
    flaskGroup.add(neckMesh);

    const flaskLight = new THREE.PointLight(0xff6600, 3.0, 6);
    flaskGroup.add(flaskLight);

    this.scene.add(flaskGroup);

    this.projectiles.push({
      mesh: flaskGroup,
      light: flaskLight,
      velocity: forward.clone().multiplyScalar(12.5).add(new THREE.Vector3(0, 5.0, 0)),
      life: 2.5,
      maxLife: 2.5,
      damage,
      isHeavy: true,
      isThrownFlask: true
    });
  }

  private explodeHolyFireFlask(pos: THREE.Vector3, dmg: number): void {
    // 1. Audio and Camera Post-FX
    this.audio.playFlaskExplosion?.();
    this.triggerScreenShake(0.65);
    this.triggerHolyFlash(0.45);

    // 2. Visual explosion mesh
    const explosionGeo = new THREE.SphereGeometry(1.4, 12, 12);
    const explosionMat = new THREE.MeshBasicMaterial({
      color: 0xff5500,
      transparent: true,
      opacity: 0.85
    });
    const explosionMesh = new THREE.Mesh(explosionGeo, explosionMat);
    explosionMesh.position.copy(pos);
    this.scene.add(explosionMesh);

    const shockLight = new THREE.PointLight(0xff7700, 6.0, 10);
    shockLight.position.copy(pos);
    this.scene.add(shockLight);

    // Expanding explosion animation
    let expTimer = 0;
    const animateExp = () => {
      expTimer += 0.04;
      const s = 1.0 + expTimer * 4.5;
      explosionMesh.scale.set(s, s, s);
      explosionMat.opacity = Math.max(0, 0.85 - expTimer * 2.2);
      shockLight.intensity = Math.max(0, 6.0 - expTimer * 14);

      if (expTimer < 0.4) {
        requestAnimationFrame(animateExp);
      } else {
        this.scene.remove(explosionMesh);
        this.scene.remove(shockLight);
      }
    };
    requestAnimationFrame(animateExp);

    this.spawnFloatingText(pos, '💥 ¡ESTALLIDO SAGRADO!', '#ffcc00');

    // 3. Radial Blast AoE (3.8m radius)
    const radius = 3.8;

    // Check hound
    if (this.enemyState !== 'DEAD' && pos.distanceTo(this.enemyGroup.position) <= radius) {
      this.enemyHealth = Math.max(0, this.enemyHealth - dmg);
      this.spawnFloatingText(this.enemyGroup.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'hound', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      this.enemyState = 'STUNNED';
      this.enemyTimer = 1.2;
      if (this.enemyHealth <= 0) {
        this.enemyState = 'DEAD';
        this.spawnFloatingText(this.enemyGroup.position, '¡PURIFICADO POR FUEGO! (+40 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.enemyGroup.position.y = -0.3;
        this.awardEnemyKillRewards('hound', false);
      }
    }

    // Check cultist
    if (this.cultistState !== 'DEAD' && pos.distanceTo(this.cultistGroup.position) <= radius) {
      this.cultistHealth = Math.max(0, this.cultistHealth - dmg);
      this.spawnFloatingText(this.cultistGroup.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'cultist', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      this.cultistState = 'STUNNED';
      this.cultistTimer = 1.2;
      if (this.cultistHealth <= 0) {
        this.cultistState = 'DEAD';
        this.spawnFloatingText(this.cultistGroup.position, '¡CULTISTA PURIFICADO! (+60 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.cultistGroup.position.y = -0.3;
        this.cultistCenserLight.intensity = 0;
        this.awardEnemyKillRewards('cultist', false);
      }
    }

    // Check zealot
    if (this.zealotState !== 'DEAD' && pos.distanceTo(this.zealotGroup.position) <= radius) {
      this.zealotHealth = Math.max(0, this.zealotHealth - dmg);
      this.spawnFloatingText(this.zealotGroup.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'zealot', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      this.zealotState = 'STUNNED';
      this.zealotTimer = 1.2;
      if (this.zealotHealth <= 0) {
        this.zealotState = 'DEAD';
        this.spawnFloatingText(this.zealotGroup.position, '¡FLAGELANTE PURIFICADO! (+80 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.zealotGroup.position.y = -0.3;
        this.awardEnemyKillRewards('zealot', false);
      }
    }

    // Check skeleton
    if (this.skeletonState !== 'DEAD' && pos.distanceTo(this.skeletonGroup.position) <= radius) {
      this.skeletonHealth = Math.max(0, this.skeletonHealth - dmg);
      this.spawnFloatingText(this.skeletonGroup.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'skeleton', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      this.skeletonState = 'STUNNED';
      this.skeletonTimer = 1.4;
      if (this.skeletonHealth <= 0) {
        this.skeletonState = 'DEAD';
        this.spawnFloatingText(this.skeletonGroup.position, '¡PENITENTE CALCINADO! (+100 EXP)', '#00e5ff');
        this.audio.playFinisherSound(true);
        this.skeletonGroup.position.y = -0.3;
        this.awardEnemyKillRewards('skeleton', false);
      }
    }

    // Check Morwenna
    if (this.morwennaState !== 'DORMANT' && this.morwennaState !== 'DEAD' && pos.distanceTo(this.morwennaGroup.position) <= radius) {
      const mResult = this.morwennaEncounter.takeDamage(dmg);
      this.morwennaHealth = mResult.currentHealth;
      this.spawnFloatingText(this.morwennaGroup.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'morwenna', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      if (mResult.transitionedToPhase2) {
        this.triggerMorwennaPhase2();
      } else if (mResult.defeated) {
        this.handleMorwennaDefeat();
      }
    }

    // Check Inquisitor
    if (this.dungeonAreaManager.currentArea === 'crypts_interior' && !this.inquisitorEncounter.isDefeated && pos.distanceTo(this.inquisitorGroup.position) <= radius) {
      const hitRes = this.inquisitorEncounter.takeDamage(dmg, false);
      this.spawnFloatingText(this.inquisitorGroup.position, `-${hitRes.actualDamage} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'inquisitor', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      if (this.inquisitorHpBarFill) {
        this.inquisitorHpBarFill.style.width = `${Math.max(0, (this.inquisitorEncounter.health / this.inquisitorEncounter.maxHealth) * 100)}%`;
      }
      if (hitRes.defeated) {
        this.handleInquisitorDefeat();
      }
    }

    // Check Crypt Ambush Skeleton
    if (this.dungeonAreaManager.currentArea === 'crypts_interior' && this.cryptAmbushAwakened && !this.cryptAmbushDead && pos.distanceTo(this.cryptAmbushSkeletonGroup.position) <= radius) {
      this.cryptAmbushHp = Math.max(0, this.cryptAmbushHp - dmg);
      this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'crypt_ambush', ticksLeft: 6, dmgPerTick: 4, timer: 0.5 });
      if (this.cryptAmbushHp <= 0) {
        this.cryptAmbushDead = true;
        this.cryptAmbushSkeletonGroup.position.y = -0.3;
        this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, '¡PENITENTE PURIFICADO! (+80 EXP)', '#00e5ff');
        this.awardEnemyKillRewards('crypt_ambush', false);
      }
    }

    // Check Root Prowler (Acechador de Raíces) in Black Willow Forest
    if (this.dungeonAreaManager.currentArea === 'black_willow_forest' && !this.rootProwlerEncounter.isDefeated && pos.distanceTo(this.rootProwlerGroup.position) <= radius) {
      const hitRes = this.rootProwlerEncounter.takeDamage(dmg, true); // Fire triggers 1.5x vulnerability
      this.spawnFloatingText(this.rootProwlerGroup.position, `-${hitRes.actualDamage} 🔥 ¡VULNERABLE AL FUEGO!`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'root_prowler', ticksLeft: 6, dmgPerTick: 6, timer: 0.5 });
      this.rootProwlerEncounter.setState('STUNNED');
      this.rootProwlerTimer = 1.5;
      if (this.rootProwlerHpBarFill) {
        this.rootProwlerHpBarFill.style.width = `${Math.max(0, (this.rootProwlerEncounter.health / this.rootProwlerEncounter.maxHealth) * 100)}%`;
      }
      if (hitRes.defeated) {
        this.handleRootProwlerDefeat();
      }
    }

    // Check Acts II, IV & V Secondary Enemies for Holy Fire Flask splash
    const curFlaskArea = this.dungeonAreaManager.currentArea;
    for (const actEnemy of this.actEnemies) {
      if (actEnemy.spec.area !== curFlaskArea || actEnemy.state === 'DEAD') continue;
      if (pos.distanceTo(actEnemy.group.position) <= radius + 0.5) {
        actEnemy.hp = Math.max(0, actEnemy.hp - dmg);
        this.spawnFloatingText(actEnemy.group.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
        if (actEnemy.hp > 0) {
          actEnemy.state = 'STUNNED';
          actEnemy.timer = 1.4;
        } else {
          actEnemy.state = 'DEAD';
          actEnemy.warningMesh.visible = false;
          this.progression.addExp(actEnemy.spec.expReward);
        }
      }
    }

    // Check Act II - V Canonical Bosses for Holy Fire Flask splash
    if (this.dungeonAreaManager.currentArea === 'belltower_summit' && !this.crucibleGuardianEncounter.isDefeated && pos.distanceTo(this.crucibleGuardianGroup.position) <= radius + 0.5) {
      const hitRes = this.crucibleGuardianEncounter.takeDamage(dmg, this.crucibleGuardianEncounter.state === 'STUNNED');
      this.spawnFloatingText(this.crucibleGuardianGroup.position, `-${hitRes.actualDamage} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'crucible_guardian', ticksLeft: 6, dmgPerTick: 5, timer: 0.5 });
      if (hitRes.defeated) this.handleCrucibleGuardianDefeat();
    }

    if (this.dungeonAreaManager.currentArea === 'great_stone_bridge') {
      for (const guard of this.bridgeGuards) {
        if (!guard.isDead && !guard.fallingToAbyss && pos.distanceTo(guard.group.position) <= radius + 0.5) {
          const pushDir = guard.group.position.clone().sub(pos);
          const thrownOff = this.checkBridgeAbyssKnockoff(guard, pushDir, true);
          if (!thrownOff) {
            guard.hp = Math.max(0, guard.hp - dmg);
            this.spawnFloatingText(guard.group.position, `-${dmg} (FRASCO FATUO)`, '#ff5500');
            if (guard.hp <= 0) {
              guard.isDead = true;
              guard.group.position.y = -0.35;
              this.progression.addExp(70);
            }
          }
        }
      }
    }

    if (this.dungeonAreaManager.currentArea === 'great_stone_bridge' && !this.captainVaneEncounter.isDefeated && pos.distanceTo(this.captainVaneGroup.position) <= radius + 0.5) {
      const hitRes = this.captainVaneEncounter.takeDamage(dmg, false, true);
      this.spawnFloatingText(this.captainVaneGroup.position, `-${hitRes.actualDamage} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'captain_vane', ticksLeft: 6, dmgPerTick: 5, timer: 0.5 });
      if (hitRes.defeated) this.handleCaptainVaneDefeat();
    }

    if (this.dungeonAreaManager.currentArea === 'londinium_citadel' && !this.rexMalphasEncounter.isDefeated && pos.distanceTo(this.rexMalphasGroup.position) <= radius + 0.5) {
      const brazierMult = computeMalphasBrazierMultiplier(this.destroyedNarcoticBraziersCount);
      const hitRes = this.rexMalphasEncounter.takeDamage(Math.round(dmg * brazierMult));
      this.spawnFloatingText(this.rexMalphasGroup.position, `-${hitRes.actualDamage} (FRASCO FATUO)`, '#ff5500');
      this.activeBurnEffects.push({ targetId: 'rex_malphas', ticksLeft: 6, dmgPerTick: 6, timer: 0.5 });
      if (hitRes.transitionedToPhase2) this.triggerRexMalphasPhase2();
      else if (hitRes.defeated) this.handleRexMalphasDefeat();
    }

    if (this.dungeonAreaManager.currentArea === 'inverted_cathedral' && !this.astarothEncounter.isDefeated) {
      const dHoriz = new THREE.Vector2(pos.x - this.astarothGroup.position.x, pos.z - this.astarothGroup.position.z).length();
      if (dHoriz <= radius + 1.8) {
        const hitRes = this.astarothEncounter.takeDamage(dmg, this.hasForgedAlbaGris);
        this.spawnFloatingText(this.astarothGroup.position, `-${hitRes.actualDamage} (FRASCO FATUO)`, '#ff5500');
        this.activeBurnEffects.push({ targetId: 'astaroth', ticksLeft: 6, dmgPerTick: 8, timer: 0.5 });
        if (hitRes.defeated) this.handleAstarothDefeat();
      }
    }

    // Check Destructibles
    for (const prop of this.destructibles) {
      if (!prop.isDestroyed && pos.distanceTo(prop.position) <= radius + 0.5) {
        this.destroyProp(prop);
      }
    }

    this.updateHUD();
  }

  // =========================================================================
  // 3D PROXIMITY INTERACTIONS & DIALOGUE SYSTEM
  // =========================================================================
  public handleContextInteraction(): void {
    if (this.isCompendiumOpen) return;
    if (this.isDialogueOpen) {
      this.closeDialogueModal();
      return;
    }

    if (!this.activeInteractTarget) return;

    switch (this.activeInteractTarget) {
      case 'finisher':
        this.executeFinisher3D();
        break;
      case 'sword':
        this.executeWeaponPickup();
        break;
      case 'cauldron':
        this.toggleAlchemyModal();
        break;
      case 'elowen':
        this.interactWithElowen();
        break;
      case 'cedric':
        this.interactWithCedric();
        break;
      case 'shalem':
        this.interactWithShalem();
        break;
      case 'khaterine':
        this.interactWithKhaterine();
        break;
      case 'thomas':
        this.interactWithThomas();
        break;
      case 'cemetery_gate':
        this.interactWithCemeteryGate();
        break;
      case 'crypt_entrance':
        this.transitionToArea('crypts_interior');
        break;
      case 'crypt_exit':
        this.transitionToArea('surface');
        break;
      case 'crypt_sarcophagus_loot':
        this.interactWithLootSarcophagus();
        break;
      case 'crypt_sarcophagus_ambush':
        this.interactWithAmbushSarcophagus();
        break;
      case 'crypt_to_forest':
        this.transitionToArea('black_willow_forest');
        break;
      case 'forest_to_crypt':
        this.transitionToArea('crypts_interior');
        break;
      case 'sister_altar':
        this.interactWithSisterAltar();
        break;
      case 'forest_to_belltower':
        this.transitionToArea('belltower_summit');
        break;
      case 'belltower_to_forest':
        this.transitionToArea('black_willow_forest');
        break;
      case 'elowen_cell':
        this.interactWithElowenCell();
        break;
      case 'burned_barn_slab':
        this.interactWithBurnedBarnSlab();
        break;
      case 'crucible_furnace':
        this.interactWithCrucibleFurnace();
        break;
      case 'belltower_to_bridge':
        this.transitionToArea('great_stone_bridge');
        break;
      case 'refugees_cart':
        this.interactWithRefugeesCart();
        break;
      case 'vane_gate':
        this.interactWithVaneGate();
        break;
      case 'mirror_gallery':
        this.interactWithMirrorGallery();
        break;
      case 'astral_throne':
        this.interactWithAstralThrone();
        break;
      case 'dawn_grey_altar':
        this.interactWithDawnGreyAltar();
        break;
      case 'black_sun_core':
        this.interactWithBlackSunCore();
        break;
      case 'villager_gedeon':
        this.interactWithVillagerGedeon();
        break;
      case 'villager_marta':
        this.interactWithVillagerMarta();
        break;
      case 'oak_hill_bench':
        this.interactWithElowen();
        break;
      case 'tri_hero_synergy':
        this.executeTriHeroSynergyAgainstMalphas();
        break;
      case 'act_companion':
        this.interactWithActCompanion();
        break;
    }
  }

  public interactWithVillagerGedeon(): void {
    this.audio.playSfx('menu_select');
    if (!this.hasHealedGedeon) {
      this.hasHealedGedeon = true;
      this.progression.addExp(25);
      this.canonChapterManager.unlockChapter(1);
      this.spawnFloatingText(this.villagerGedeonGroup.position, '🌿 +25 EXP • ALDEANO AUXILIADO (CAP. I)', '#a3ffc7');
      this.showDialogueModal(
        '🌿 GEDEÓN EL CANTERO — CAPÍTULO I: EL PESO DE LA CENIZA 🌿',
        '«Thomas extiende el ungüento de mirto sobre las llagas grises del viejo cantero sin apartar la mirada. Gedeón le sujeta la muñeca con lágrimas en los ojos: "Los demás acólitos nos arrojan el pan desde lejos por miedo a nuestra ceniza, hermano Thomas... Tú eres el único que nos toca como a hombres. Sube a la Colina del Viejo Roble al este; Elowen te espera junto a las raíces."»',
        '✦ RECOMPENSA: +25 EXP & BENDICIÓN DE LOS HUMILDES DE OAKHAVEN ✦'
      );
      this.updateHUD();
    } else {
      this.showDialogueModal(
        '🌿 GEDEÓN EL CANTERO 🌿',
        '«"El dolor ha amainado gracias a tus manos, hermano Thomas. Que San Jude te proteja de los tambores que suenan en el horizonte."»',
        '✦ CAPÍTULO I: EL PESO DE LA CENIZA ✦'
      );
    }
  }

  public interactWithVillagerMarta(): void {
    this.audio.playSfx('menu_select');
    if (!this.hasHealedMarta) {
      this.hasHealedMarta = true;
      this.progression.addExp(25);
      this.inventory.addItem(CANONICAL_MATERIALS.herb_silverleaf, 1);
      this.spawnFloatingText(this.villagerMartaGroup.position, '🌿 +25 EXP & +1 HOJA DE PLATA (CAP. I)', '#a3ffc7');
      this.showDialogueModal(
        '🕯️ MARTA DEL VALLE — CAPÍTULO I: EL PESO DE LA CENIZA 🕯️',
        '«Envuelves las manos temblorosas de Marta con lino limpio del atrio. Ella deposita una hoja de plata en tu palma: "La recogí al pie de la Colina del Viejo Roble antes de que bajara la niebla. Llévasela a Elowen allá arriba; ella sabe que tu corazón no pertenece a las tinieblas."»',
        '✦ RECOMPENSA: +25 EXP & +1 HOJA DE PLATA DE OAKHAVEN ✦'
      );
      this.updateHUD();
    } else {
      this.showDialogueModal(
        '🕯️ MARTA DEL VALLE 🕯️',
        '«"Ve hacia el sendero de piedra al este del atrio, hijo. El Viejo Roble aún guarda la luz de la mañana."»',
        '✦ CAPÍTULO I: EL PESO DE LA CENIZA ✦'
      );
    }
  }

  public triggerOakhavenMidnightSiege(): void {
    if (this.oakhavenNarrativePhase === 'MIDNIGHT_SIEGE') {
      this.spawnFloatingText(this.playerGroup.position, '🔥 El Asedio de las Antorchas Blancas ya está en curso', '#ff7722');
      return;
    }
    this.oakhavenNarrativePhase = 'MIDNIGHT_SIEGE';
    this.canonChapterManager.unlockChapter(2);
    this.unlockAndAdvanceCanonChapter(3);

    // 1. Dynamic Atmosphere Transition: Dawn Mist -> Midnight Ember Siege
    this.scene.background = new THREE.Color(0x161228);
    this.scene.fog = new THREE.FogExp2(0x18132c, 0.012);
    if (this.ambientLightRef) {
      this.ambientLightRef.color.setHex(0x524478);
      this.ambientLightRef.intensity = 2.5;
    }
    if (this.hemiLightRef) {
      this.hemiLightRef.color.setHex(0xa8c0f0);
      this.hemiLightRef.groundColor.setHex(0x483860);
    }
    if (this.moonLightRef) {
      this.moonLightRef.color.setHex(0xffb488);
      this.moonLightRef.intensity = 2.7;
    }
    if (this.pyreLightRef) {
      this.pyreLightRef.intensity = 7.5;
    }
    if (this.oakHillSunbeamMesh) {
      (this.oakHillSunbeamMesh.material as THREE.MeshBasicMaterial).color.setHex(0xff5522);
    }

    // 2. Move Elowen to her Apothecary Cauldron shelter to aid Thomas during the siege
    if (this.elowenGroup) {
      this.elowenGroup.position.set(-3.2, 0, -1.0);
      this.elowenGroup.rotation.y = Math.PI / 2;
    }

    // 3. Sound bronze horns and flash screen
    this.audio.playBellToll?.();
    this.audio.playSfx('warning');
    this.triggerScreenShake(0.55);
    this.spawnFloatingText(this.playerGroup.position, '📯 ¡CAPÍTULO III: LA MARCHA DE LAS ANTORCHAS BLANCAS!', '#ff4422');

    this.setDialogueToast(
      'Capítulo III — La Marcha de las Antorchas Blancas',
      '«¡Cuernos de bronce retumban en la noche! Madre Morwenna y la Orden de la Vigilia irrumpen en la Plaza de la Gran Pira exigiendo a Elowen. ¡Defiende Oakhaven!»',
      '/assets/characters/portrait_morwenna.png',
      '#ff3344'
    );
  }

  public executeTriHeroSynergyAgainstMalphas(): void {
    if (this.dungeonAreaManager.currentArea !== 'londinium_citadel' || this.rexMalphasEncounter.isDefeated) return;
    this.hasTriggeredTriHeroSynergy = true;
    const res = this.rexMalphasEncounter.takeDamage(135);
    this.rexMalphasEncounter.setState('STUNNED');
    this.malphasTimer = 3.2;
    this.audio.playHolyFlash?.();
    this.triggerHolyFlash(0.95);
    this.triggerScreenShake(0.7);
    this.visualDesigns.spawnVfxBillboard(
      this.scene,
      this.rexMalphasGroup.position.clone().add(new THREE.Vector3(0, 1.5, 0)),
      3.0,
      3.0,
      '/assets/vfx/fx_astral_time_warp.png',
      8,
      18
    );
    this.spawnFloatingText(this.rexMalphasGroup.position, `⚡ ¡SINERGIA TRI-HÉROE! -${res.actualDamage} & LEY QUEBRADA`, '#cc44ff');
    this.setDialogueToast(
      'Capítulo XVII — Sinergia de Sangre y Sauce',
      '«¡Khaterine traba las cuchillas solares con hilos del Sauce Negro, Shalem ciega el halo dorado con brasas carmesíes y Thomas hunde su filo en el pecho de Rex Malphas!»',
      '/assets/characters/portrait_khaterine.png',
      '#cc44ff'
    );
    if (this.malphasHpBarFill) {
      this.malphasHpBarFill.style.width = `${Math.max(0, (this.rexMalphasEncounter.health / this.rexMalphasEncounter.maxHealth) * 100)}%`;
    }
    if (res.transitionedToPhase2) this.triggerRexMalphasPhase2();
    else if (res.defeated) this.handleRexMalphasDefeat();
    this.updateHUD();
  }

  public openMoralDilemmaModal(): void {
    if (!this.moralDilemmaModalEl) return;
    this.releaseAllInputs();
    this.isMoralDilemmaOpen = true;
    this.moralDilemmaModalEl.style.display = 'block';
    this.audio.playCosmicChime?.();
  }

  public closeMoralDilemmaModal(): void {
    this.isMoralDilemmaOpen = false;
    if (this.moralDilemmaModalEl) {
      this.moralDilemmaModalEl.style.display = 'none';
    }
  }

  public resolveChapter20MoralDilemma(choice: 'canon' | 'eclipse'): void {
    this.closeMoralDilemmaModal();
    this.unlockAndAdvanceCanonChapter(19, false);
    this.unlockAndAdvanceCanonChapter(20);

    if (choice === 'canon') {
      if (!this.hasForgedAlbaGris) {
        this.forgeAlbaGrisSword();
      }
      // Transform the cathedral sky & lighting into the Golden Dawn of Alba Gris (Epilogue triggers once Astaroth falls)
      this.scene.background = new THREE.Color(0x3a2a4d);
      this.scene.fog = new THREE.FogExp2(0x463258, 0.009);
      if (this.ambientLightRef) {
        this.ambientLightRef.color.setHex(0xffd8a8);
        this.ambientLightRef.intensity = 3.1;
      }
      if (this.hemiLightRef) {
        this.hemiLightRef.color.setHex(0xffe6b8);
        this.hemiLightRef.groundColor.setHex(0x5c3e68);
      }
      if (this.moonLightRef) {
        this.moonLightRef.color.setHex(0xffdd88);
        this.moonLightRef.intensity = 3.2;
      }
      this.triggerHolyFlash(1.0);
      this.createOrActivateShalemLion();
      this.spawnFloatingText(this.playerGroup.position, '🌅 ¡ALBA GRIS FORJADA & SHALEM SE ALZA COMO LEÓN DE BRASAS!', '#ffd700');
      this.showDialogueModal(
        '🌅 CAPÍTULO XX (CANON): LA LUZ EN LAS TINIEBLAS & EL SACRIFICIO DE SHALEM 🌅',
        '«Thomas alza Alba Gris frente al Sol Negro: "¡Solo la Oscuridad que elija amar será la única Luz en las Tinieblas!" Shalem ruge adoptando su forma colosal de León de Brasas Carmesíes y quiebra su pacto milenario: "¡Yo renuncio a mi trono en el Abismo! ¡Vive como un simple gato a su lado, o arde conmigo, Astaroth!" La Gota de Luz y el Fuego Negro se funden en tu hoja (+100% Daño Crítico) mientras Shalem embiste al Sol Negro.»',
        '✦ CANON ELEGIDO: ALBA GRIS CONSAGRADA & SHALEM LEÓN ACTIVO • DERROTA A ASTAROTH PARA EL EPÍLOGO ✦'
      );
    } else {
      // Alternative Dark Ending: Eclipse of Ash (with immediate ability to rewind or continue)
      this.scene.background = new THREE.Color(0x0c0512);
      this.scene.fog = new THREE.FogExp2(0x11061a, 0.015);
      this.triggerDamageVignette(0.75);
      this.spawnFloatingText(this.playerGroup.position, '🌑 DESENLACE ALTERNATIVO: EL ECLIPSE DE CENIZA', '#ff6699');
      this.showDialogueModal(
        '🌑 DESENLACE ALTERNATIVO: EL TRONO DEL SOL NEGRO (ECLIPSE DE CENIZA) 🌑',
        '«Thomas toma la corona de brasas de Astaroth para silenciar a quienes persiguieron a Elowen y a Khaterine. El cielo de Albion queda suspendido en un crepúsculo perpetuo donde ningún inquisidor vuelve a alzar una pira, pero el calor del sol jamás regresa al Viejo Roble... (Puedes volver a interactuar con el Altar de la Comunión [E] para elegir el Canon del Primer Amanecer).»',
        '⏳ PULSA [E] EN EL ALTAR DE LA COMUNIÓN PARA REVIVIR LA ELECCIÓN CANÓNICA ⏳'
      );
    }
    this.updateHUD();
  }

  public interactWithElowenCell(): void {
    this.audio.playBellToll?.();
    if (!this.hasCollectedWillowBird) {
      this.hasCollectedWillowBird = true;
      if (this.willowBirdMesh) this.willowBirdMesh.visible = false;
      this.progression.addExp(50);
      this.unlockAndAdvanceCanonChapter(7);
      this.inventory.addItem({
        id: 'item_willow_bird',
        name: 'Pájaro de Madera de Sauce',
        description: 'Talla de madera de sauce dejada por Elowen con un mensaje en lino desde su celda de sal en el Campanario del Sur.',
        category: 'relic',
        icon: '🕊️',
        quantity: 1,
        maxQuantity: 1,
        effectType: 'relic_parry_window',
        effectValue: 30,
        isEquipped: false
      });
      this.spawnFloatingText(this.playerGroup.position, '🕊️ ¡PÁJARO DE SAUCE RECOGIDO! (+50 EXP)', '#ffd700');
      this.showDialogueModal(
        '🔔 CELDA DE SAL DE ELOWEN — CAPÍTULO VII 🔔',
        '«El suelo de la jaula circular está cubierto de sal gruesa y cristales de azufre que abrasaron los pies descalzos de Elowen. Entre los barrotes de hierro descubres su pájaro tallado en madera de sauce con una tira de lino atada a las alas: "Thomas, buscan extinguir la última gota de luz en el Gran Crisol. No temas a la oscuridad de tu sangre."»',
        '✦ RECOMPENSA: PÁJARO DE MADERA DE SAUCE & +50 EXP (CAPÍTULO VII DESBLOQUEADO) ✦'
      );
      this.updateHUD();
    } else {
      this.showDialogueModal(
        '🔔 CELDA DE SAL DEL CAMPANARIO 🔔',
        '«La celda de sal yace vacía bajo las vigas quemadas. El mensaje de Elowen sigue vivo en tu memoria.»',
        '✦ CAPÍTULO VII REGISTRADO EN EL COMPENDIO [N] ✦'
      );
    }
  }

  public interactWithCrucibleFurnace(): void {
    if (!this.crucibleGuardianEncounter.isDefeated) {
      this.audio.playSfx('warning');
      this.showDialogueModal(
        '🔥 EL GRAN CRISOL DE BRONCE 🔥',
        '«El horno de fundición ruge con escoria incandescente. El Guardián del Crisol vigila cada paso; derrótalo primero para abrir la marcha hacia el Gran Puente de Piedra.»',
        '⚠ DERROTA AL GUARDIÁN DEL CRISOL PARA ABRIR EL ACTO III ⚠'
      );
      return;
    }
    this.showDialogueModal(
      '🔥 EL GRAN CRISOL PURIFICADO 🔥',
      '«Las llamas profanas del crisol se extinguen tras la caída del Guardián. El camino desciende desde el Campanario del Sur hacia la calzada fluvial del Gran Puente de Piedra.»',
      '✦ ACTO III DESBLOQUEADO — AVANZA AL SUR DEL CRISOL O USA EL COMPENDIO [N] ✦'
    );
    this.canonChapterManager.unlockChapter(10);
  }

  public interactWithBurnedBarnSlab(): void {
    this.audio.playWillowWhisper?.();
    if (!this.hasInspectedBurnedBarn) {
      this.hasInspectedBurnedBarn = true;
      this.chronicle.unlock('burned_barn_truth');
      this.progression.addExp(60);
      this.unlockAndAdvanceCanonChapter(8);
      this.playerStats.posture = Math.min(this.playerStats.maxPosture, this.playerStats.posture + 25);
      this.spawnFloatingText(new THREE.Vector3(3.8, 0.8, -191.5), '🗡️ ¡MEMORIA DE LA LUNA ROJA! (+60 EXP)', '#d999ff');
      this.showDialogueModal(
        '🗡️ EL GRANERO DEL SUR QUEMADO — LA NOCHE DE LA LUNA ROJA (CAP. VIII) 🗡️',
        '«Bajo las vigas calcinadas del granero donde Khaterine ocultó su pasado, apartas la losa de piedra. Grabados en la roca yacen los nombres de las Nueve Hermanas del Sauce Negro. Khaterine aprieta los puños: "No fue una purga santa, Thomas. Alaric era nuestro aliado; él nos abrió las puertas en la Noche de la Luna Roja para robar el pacto de Malphas y coronarse rey de Londinium sobre las cenizas de mis hermanas."»',
        '✦ RECOMPENSA: +60 EXP • +25 POSTURA • MEMORIA DE LA LUNA ROJA REVELADA (CAPÍTULO VIII) ✦'
      );
      this.updateHUD();
    } else {
      this.showDialogueModal(
        '🗡️ LOSA DEL GRANERO QUEMADO 🗡️',
        '«Los nombres de las Nueve Hermanas del Sauce Negro permanecen grabados bajo la ceniza. Khaterine guarda silencio, decidida a ajustar cuentas con Alaric en Londinium.»',
        '✦ CAPÍTULO VIII REGISTRADO EN EL COMPENDIO [N] ✦'
      );
    }
  }

  public interactWithRefugeesCart(): void {
    this.audio.playCryptDoor?.();
    if (!this.hasFreedRefugees) {
      this.hasFreedRefugees = true;
      this.progression.addExp(75);
      this.inventory.addItem(CANONICAL_MATERIALS.ash_purified, 2);
      this.inventory.addItem(CANONICAL_MATERIALS.water_blessed, 2);
      this.unlockAndAdvanceCanonChapter(11);
      this.spawnFloatingText(this.playerGroup.position, '🗝️ ¡MARTÍN Y TOBÍAS SE UNEN AL COMBATE! (+75 EXP)', '#a3ffc7');
      this.showDialogueModal(
        '🗝️ CONVOY DE PRISIONEROS — MARTÍN Y TOBÍAS (CAPÍTULO XI) 🗝️',
        '«Rompes los cerrojos de hierro de la carreta enrejada. Martín el armero y Tobías el leñador empuñan lanzas de hierro y saltan a la calzada: "¡No huiremos, Thomas! ¡Te cubriremos los flancos contra el Capitán Áureo Vane! Mientras distraemos su escudo de torre, fija objetivo con [R] o asesta ataques pesados [K]!"»',
        '✦ ALIADOS ACTIVOS: MARTÍN Y TOBÍAS FLANQUEAN A VANE (-18 HP) • +75 EXP • +2 AGUA BENDITA • +2 CENIZA ✦'
      );
      this.updateHUD();
    } else {
      this.showDialogueModal(
        '🗝️ CARRETA DE PRISIONEROS LIBERADA 🗝️',
        '«Martín y Tobías ya luchan a tu lado sobre el Gran Puente de Piedra, manteniendo abierto el flanco del Capitán Áureo Vane.»',
        '✦ CAPÍTULO XI COMPLETADO — ALIADOS EN COMBATE ✦'
      );
    }
  }

  public interactWithVaneGate(): void {
    if (!this.captainVaneEncounter.isDefeated) {
      this.audio.playShieldCrush();
      this.spawnFloatingText(this.playerGroup.position, '🛡️ ¡El Capitán Vane bloquea el acceso a Londinium!', '#ffd700');
      return;
    }
    this.canonChapterManager.unlockChapter(14);
    this.transitionToArea('londinium_citadel');
  }

  public interactWithMirrorGallery(): void {
    this.audio.playGlassShatter?.();
    if (!this.hasClearedMirrorGallery) {
      this.shatteredGuiltMirrors = Math.min(3, this.shatteredGuiltMirrors + 1);
      this.chronicle.recordMirrorShattered(this.shatteredGuiltMirrors);
      const mirrorBurstPos = new THREE.Vector3(-7.0, 0.4, -320);
      this.combatVfx?.spawnShockwaveRing(mirrorBurstPos, 0.4, 4.4, 0.48, 0x88eeff, true);
      this.combatVfx?.spawnParticleBurst(mirrorBurstPos, 24, 'mirror_astral', {
        useShards: true,
        speed: 6.8,
        upwardBoost: 4.6,
        life: 0.85
      });
      this.triggerScreenShake(0.45);
      if (this.shatteredGuiltMirrors === 1) {
        this.progression.addExp(40);
        this.spawnFloatingText(this.playerGroup.position, '🪞 ¡ESPEJO DE CULPA 1/3 QUEBRADO! (+40 EXP)', '#d999ff');
        this.showDialogueModal(
          '🪞 SALÓN DE LOS ESPEJOS — REFLEJO 1 DE 3: LA NOCHE DE LA LUNA ROJA 🪞',
          '«El primer espejo muestra el granero ardiendo en la Noche de la Luna Roja y una voz susurra a Khaterine: "Tú sobreviviste mientras tus ocho hermanas ardían". Khaterine estrella una flecha abisal contra el cristal: "¡Yo soy su memoria, no su verdugo!"»',
          '✦ +40 EXP • QUEDAN 2 ESPEJOS DE CULPA (PULSA [E] DE NUEVO PARA ENFRENTAR EL SEGUNDO REFLEJO) ✦'
        );
      } else if (this.shatteredGuiltMirrors === 2) {
        this.progression.addExp(40);
        this.spawnFloatingText(this.playerGroup.position, '🪞 ¡ESPEJO DE CULPA 2/3 QUEBRADO! (+40 EXP)', '#cc66ff');
        this.showDialogueModal(
          '🪞 SALÓN DE LOS ESPEJOS — REFLEJO 2 DE 3: LA SANGRE DE ASTAROTH 🪞',
          '«El segundo espejo muestra a Thomas coronado de ceniza sobre Oakhaven en llamas: "Llevas la sangre de Astaroth en las venas". Thomas raja el azogue con su espada: "¡Mi sangre es mía, no de mi padre!"»',
          '✦ +40 EXP • QUEDA EL ESPEJO MAESTRO (PULSA [E] UNA VEZ MÁS PARA QUEBRAR LA ILUSIÓN) ✦'
        );
      } else {
        this.hasClearedMirrorGallery = true;
        this.progression.addExp(90);
        this.unlockAndAdvanceCanonChapter(15);
        this.triggerCinematicCameraBeat('master_mirror_shatter', new THREE.Vector3(-7.0, 0, -320));
        this.triggerHolyFlash(0.65);
        this.spawnFloatingText(this.playerGroup.position, '🪞 ¡ESPEJO MAESTRO QUEBRADO (3/3)! (+90 EXP)', '#ffd700');
        this.showDialogueModal(
          '🪞 EL SALÓN DE LOS ESPEJOS — ESPEJO MAESTRO QUEBRADO (CAPÍTULO XV) 🪞',
          '«El Espejo Maestro proyecta a Elowen desvaneciéndose en sal, pero Shalem salta sobre el marco dorado y Thomas lo parte en mil esquirlas luminosas. ¡Las ilusiones de Alaric se derrumban y la Ley del Deseo pierde su poder sobre vosotros!»',
          '✦ RECOMPENSA: +90 EXP & CAPÍTULO XV DESBLOQUEADO ✦'
        );
      }
      this.updateHUD();
    } else {
      this.showDialogueModal(
        '🪞 EL SALÓN DE LOS ESPEJOS 🪞',
        '«Los tres espejos venecianos hechos añicos ya no pueden ocultarte la verdad del linaje del Sauce Negro.»',
        '✦ CAPÍTULO XV COMPLETADO (3/3 ESPEJOS QUEBRADOS) ✦'
      );
    }
  }

  public interactWithAstralThrone(): void {
    if (!this.rexMalphasEncounter.isDefeated) {
      this.audio.playAstralDistortion?.();
      this.showDialogueModal(
        '👑 TRONO ASTRAL DE LONDINIUM 👑',
        '«La sombra del rey Alaric domina esta sala bajo una bóveda de astros falsos. Derrótalo para desgarrar el velo que conduce a la Catedral Invertida.»',
        '⚠ DERROTA A REX MALPHAS PARA ABRIR EL ACTO V ⚠'
      );
      return;
    }
    this.canonChapterManager.unlockChapter(18);
    this.transitionToArea('inverted_cathedral');
  }

  public interactWithDawnGreyAltar(): void {
    this.openMoralDilemmaModal();
  }

  public interactWithBlackSunCore(): void {
    this.audio.playCosmicChime?.();
    if (this.astarothEncounter.isDefeated) {
      this.triggerFirstDawnPlayableEpilogue();
    } else {
      this.showDialogueModal(
        '🌌 EL SOL DEL ABISMO 🌌',
        '«Astaroth, el Padre de las Cenizas, palpita sobre el vacío. Forja Alba Gris en el Altar Blanco antes de asestar el golpe definitivo.»',
        '⚠ DERROTA A ASTAROTH CON ALBA GRIS ⚠'
      );
    }
  }

  public interactWithCemeteryGate(): void {
    if (this.cemeteryGateOpen) {
      this.spawnFloatingText(this.playerGroup.position, 'La verja ya está abierta hacia las criptas.', '#00e5ff');
      return;
    }

    const key = this.inventory.getItem('oakhaven_crypt_key');
    if (key && key.quantity > 0) {
      this.openCemeteryGate();
    } else {
      this.audio.playSfx('warning');
      this.spawnFloatingText(this.playerGroup.position, '🔒 Requiere la Llave de las Criptas (Madre Morwenna)', '#ff6666');
      this.setDialogueToast(
        'Verja Sellada',
        '«El hierro negro está encadenado con los sellos del Crisol. Derrota a Madre Morwenna en la Gran Pira para obtener la Llave de las Criptas.»',
        '/assets/icons/icon_crypt_key.png',
        '#ff6666'
      );
    }
  }

  public openCemeteryGate(): void {
    if (this.cemeteryGateOpen) return;
    this.cemeteryGateOpen = true;
    this.dungeonAreaManager.setCemeteryGateOpen(true);
    this.audio.playSfx('parry');
    this.spawnFloatingText(new THREE.Vector3(0, 2.5, -23.5), '🚪 ¡VERJA DEL CEMENTERIO ABIERTA!', '#00e5ff');
  }

  public interactWithThomas(): void {
    this.hasTalkedToThomas3D = true;
    this.audio.playSfx('menu_select');
    this.playerStats.posture = this.playerStats.maxPosture;
    if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
      this.showDialogueModal(
        '🌅 HERMANO THOMAS — EPÍLOGO DEL PRIMER AMANECER 🌅',
        '«Khaterine... Gracias por sacarme de aquella pira en la Noche de la Luna Roja y creer que mi sangre podía elegir la piedad. Mira Oakhaven: por primera vez el humo ha desaparecido y las flores crecen sobre la ceniza.»',
        '👑 EPÍLOGO CANÓNICO — LA OSCURIDAD QUE ELIGIÓ AMAR 👑'
      );
      return;
    }
    this.spawnFloatingText(this.playerGroup.position, '+25 POSTURA • BENDICIÓN FRATERNAL', '#ffd700');
    this.updateHUD();

    this.showDialogueModal(
      '✦ HERMANO THOMAS — ACÓLITO DE LA ORDEN DE SAN JUDE ✦',
      '«Khaterine... Tu arco abisal y tus flechas nos cubren desde la penumbra. Con cada disparo de [J] y [K], la niebla retrocede ante la voluntad del Sauce Negro. No permitas que el fuego del Crisol te alcance: recuerda que tu barrera [L] puede dispersar las llamas de Morwenna si la despliegas a tiempo. Caminamos juntos en esta noche.»',
      '✦ VÍNCULO DE COMPAÑEROS: POSTURA AL MÁXIMO & BENDICIÓN CONTRA EL FUEGO ✦'
    );
  }

  public interactWithElowen(): void {
    this.hasTalkedToElowen3D = true;
    this.audio.playSfx('menu_select');
    this.playerStats.health = Math.min(this.playerStats.maxHealth, this.playerStats.health + 35);
    this.playerStats.posture = this.playerStats.maxPosture;

    if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
      this.showDialogueModal(
        '🌅 ELOWEN DE OAKHAVEN — BAJO EL VIEJO ROBLE EN PAZ 🌅',
        '«Thomas... ¿Recuerdas cuando subíamos a escondidas a esta colina a mirar las estrellas esperando una luz que no quemara? El Sol del Abismo se ha apagado y el pájaro de madera ya no conoce jaula alguna. Hoy comienza nuestra vida de verdad.»',
        '👑 EPÍLOGO CANÓNICO — 20/20 CAPÍTULOS COMPLETOS 👑'
      );
      this.updateHUD();
      return;
    }

    if (!this.hasDeliveredBirdOnOakHill) {
      this.hasDeliveredBirdOnOakHill = true;
      this.progression.addExp(50);
      const siegeAlreadyActive = this.oakhavenNarrativePhase === 'MIDNIGHT_SIEGE';
      this.canonChapterManager.unlockChapter(2);
      if (!siegeAlreadyActive) {
        this.unlockAndAdvanceCanonChapter(2, false);
      }
      this.spawnFloatingText(this.playerGroup.position, '🕊️ ¡PÁJARO DE SAUCE ENTREGADO A ELOWEN! (+50 EXP)', '#ffd700');

      if (!siegeAlreadyActive) {
        this.triggerOakhavenMidnightSiege();
        this.showDialogueModal(
          '🕊️ CAPÍTULO II: EL PÁJARO DE MADERA EN LA COLINA DEL VIEJO ROBLE 🕊️',
          '«Bajo las hojas doradas del Viejo Roble, entregas a Elowen el pequeño pájaro tallado en madera de sauce. Sus dedos rozan tu muñeca sin temor al Sello de Ceniza: "No tiene jaula, Thomas... como nosotros algún día." En ese instante, el cielo se oscurece: ¡cuernos de bronce retumban en el valle y cien antorchas blancas de Madre Morwenna irrumpen en la Plaza de la Gran Pira!»',
          '✦ CAPÍTULO II COMPLETADO (+50 EXP) • COMIENZA EL CAPÍTULO III: LA MARCHA DE LAS ANTORCHAS BLANCAS ✦'
        );
      } else {
        this.showDialogueModal(
          '🕊️ EL PÁJARO DE MADERA — PROMESA BAJO EL ASEDIO 🕊️',
          '«Entre el resplandor de las antorchas que ya cercan Oakhaven, entregas a Elowen el pequeño pájaro tallado en madera de sauce junto a su refugio. Sus dedos rozan tu muñeca con emoción: "Aun con las piras encendidas no olvidaste nuestra promesa del Viejo Roble, Thomas... Llévate mi bendición y detén el Crisol de Morwenna."»',
          '✦ RECUERDO DE ELOWEN GUARDADO (+50 EXP & +35 SALUD) • CONTINÚA LA DEFENSA DE OAKHAVEN ✦'
        );
      }
      this.updateHUD();
      return;
    }

    this.spawnFloatingText(this.playerGroup.position, '+35 SALUD RESTAURADA', '#88ffaa');
    this.updateHUD();

    this.showDialogueModal(
      '✦ ELOWEN DE OAKHAVEN — DONCELLA DE LA LUZ ARGÉNTEA & BOTICARIA ✦',
      '«Thomas... Las hojas de plata aún brotan en los jardines de Oakhaven a pesar de la ceniza abisal. He bendecido mi caldero de botica junto a mí: acércate a él [E] o presiona [B] para transmutar elixires, bálsamos de cura y rosarios consagrados con los materiales que recolectes de las sombras. Que la luz del Alba guíe tu espada.»',
      '✦ RECOMPENSA: +35 SALUD RESTAURADA & ACCESO AL CALDERO DE BOTICA [B] ✦'
    );
  }

  public interactWithCedric(): void {
    this.hasTalkedToCedric3D = true;
    this.audio.playSfx('menu_select');
    this.playerStats.posture = this.playerStats.maxPosture;
    if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
      this.showDialogueModal(
        '🌅 PADRE CEDRIC — BENDICIÓN DEL PRIMER AMANECER 🌅',
        '«Hijo mío... Sabía desde la primera vez que limpiaste las heridas de los leprosos que ningún fuego del Abismo podría corromper un corazón tan limpio. Que las campanas de San Jude solo vuelvan a repicar para celebrar la vida.»',
        '✞ EPÍLOGO CANÓNICO — PARROQUIA DE OAKHAVEN EN PAZ ✞'
      );
      return;
    }
    this.spawnFloatingText(this.playerGroup.position, '+30 EXP • BENDICIÓN SAGRADA', '#ffd700');
    this.updateHUD();

    this.showDialogueModal(
      '✞ PADRE CEDRIC — PÁRROCO DE LA PARROQUIA DE OAKHAVEN ✞',
      '«Hijo mío... Que la gracia de la Llama Sagrada preserve tu andar en esta noche aciaga. Morwenna se ha adueñado de la Gran Pira al final de la vía; su devoción se torció en rencor y ahora empuña el Crisol de Fuego Abisal. No la ataques a ciegas: cuando veas el destello rojo sobre ella, prepárate para rodar con [ESPACIO] o rechazar su fuego con [L]. Toma este rosario de madera bendito.»',
      '✞ BENDICIÓN PARROQUIAL: +30 EXPERIENCIA & CONOCIMIENTO TÁCTICO DE MORWENNA ✞'
    );
  }

  public interactWithShalem(): void {
    this.audio.playSfx('menu_select');
    this.playerStats.posture = this.playerStats.maxPosture;
    if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
      this.showDialogueModal(
        '🌅 SHALEM — EL MARQUÉS LIBERADO 🌅',
        '«¡Prrr...! Deja de mirarme así, monaguillo. Sí, renuncié a un trono de fuego eterno en el Abismo por quedarme hecho un ovillo al sol junto a vosotros... Y no pienso admitir jamás que este calor en la hierba es mejor que gobernar diez mil legiones. Ahora ráscame detrás de las orejas.»',
        '🐾 EPÍLOGO CANÓNICO — PACTO DE SHALEM QUEBRADO POR AMOR 🐾'
      );
      return;
    }
    this.spawnFloatingText(this.playerGroup.position, 'POSTURA AL MÁXIMO • RONRONEO FELINO', '#aaaaff');
    this.updateHUD();

    this.showDialogueModal(
      '🐾 SHALEM — GUÍA FELINO DE LAS SOMBRAS 🐾',
      '«¡Miau! Vaya, veo que sigues entero, acólito. Este pozo de piedra es el único rincón donde la niebla no huele a azufre. Recuerda: si arrojas tu espada con [T], no entres en pánico; tus puños son rápidos y siempre puedes correr a recogerla con [E]. Ahora ve a por esa inquisidora... antes de que me venza la siesta.»',
      '🐾 CONSEJO FELINO: POSTURA COMPLETA RESTAURADA & CALMA TÁCTICA 🐾'
    );
  }

  public interactWithKhaterine(): void {
    this.hasTalkedToKhaterine3D = true;
    this.audio.playSfx('menu_select');
    if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
      this.showDialogueModal(
        '🌅 KHATERINE — MEMORIA DEL SAUCE NEGRO EN PAZ 🌅',
        '«Mis ocho hermanas descansan al fin, Thomas. Alaric cayó bajo el peso de su propia codicia y Astaroth no volverá a devorar Albion. Ya no necesito esconderme bajo un velo prestado: el Sauce Negro vuelve a florecer en el bosque.»',
        '👑 EPÍLOGO CANÓNICO — EL JURAMENTO DE LAS NUEVE CUMPLIDO 👑'
      );
      return;
    }
    this.unlockAndAdvanceCanonChapter(3, false);
    this.spawnFloatingText(this.playerGroup.position, '+15% AGILIDAD • PACTO OSCURO', '#d999ff');

    this.showDialogueModal(
      '🏹 KHATERINE — LA CAZADORA DEL SAUCE NEGRO 🏹',
      '«Acólito... No todos los que vestimos ropajes oscuros servimos al Abismo. Observé cómo esquivaste los colmillos del sabueso: eres veloz, pero Morwenna no perdona un solo error de distancia. Guarda tu aliento para el contraataque justo tras su llamarada. Si logras desestabilizarla con un parry oportuno, pulsa [E] para asestar un remate devastador.»',
      '🏹 PACTO DEL SAUCE: BONIFICACIÓN DE AGILIDAD & REMATE CINEMÁTICO 3D 🏹'
    );
  }

  public executeFinisher3D(): void {
    // Check if enemy is stunned
    const distToEnemy = this.playerGroup.position.distanceTo(this.enemyGroup.position);
    if (this.enemyState === 'STUNNED' && distToEnemy <= 3.2) {
      this.enemyHealth = 0;
      this.enemyState = 'DEAD';
      this.audio.playFinisherSound(true);
      this.spawnFloatingText(this.enemyGroup.position, '⚡ ¡REMATADO! (+120 DAÑO & 75 EXP)', '#ffd700');
      this.enemyGroup.position.y = -0.3;
      this.awardEnemyKillRewards('hound', true);
      this.playerLight.intensity = 4.0;
      setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);
      this.updateHUD();
      return;
    }

    // Check if Cultist is stunned
    const distToCultist = this.playerGroup.position.distanceTo(this.cultistGroup.position);
    if (this.cultistState === 'STUNNED' && distToCultist <= 3.2) {
      this.cultistHealth = 0;
      this.cultistState = 'DEAD';
      this.cultistCenserLight.intensity = 0;
      this.cultistGroup.position.y = -0.3;
      this.audio.playFinisherSound(true);
      this.spawnFloatingText(this.cultistGroup.position, '⚡ ¡CULTISTA REMATADO! (+110 DAÑO & 100 EXP)', '#ffd700');
      this.awardEnemyKillRewards('cultist', true);
      this.playerLight.intensity = 4.0;
      setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);
      this.updateHUD();
      return;
    }

    // Check if Chain Zealot is stunned
    const distToZealot = this.playerGroup.position.distanceTo(this.zealotGroup.position);
    if (this.zealotState === 'STUNNED' && distToZealot <= 3.4) {
      this.zealotHealth = 0;
      this.zealotState = 'DEAD';
      this.zealotGroup.position.y = -0.3;
      this.audio.playFinisherSound(true);
      this.spawnFloatingText(this.zealotGroup.position, '⚡ ¡FLAGELANTE REMATADO! (+140 DAÑO & 150 EXP)', '#ffd700');
      this.awardEnemyKillRewards('zealot', true);
      this.playerLight.intensity = 4.0;
      setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);
      this.updateHUD();
      return;
    }

    // Check if Crypt Skeleton is stunned
    const distToSkeleton = this.playerGroup.position.distanceTo(this.skeletonGroup.position);
    if (this.skeletonState === 'STUNNED' && distToSkeleton <= 3.4) {
      this.skeletonHealth = 0;
      this.skeletonState = 'DEAD';
      this.audio.playFinisherSound(true);
      this.spawnFloatingText(this.skeletonGroup.position, '⚡ ¡PENITENTE REMATADO! (+180 EXP)', '#00e5ff');
      this.skeletonGroup.position.y = -0.3;
      this.awardEnemyKillRewards('skeleton', true);
      this.playerLight.intensity = 4.0;
      setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);
      this.updateHUD();
      return;
    }

    // Check if Morwenna is stunned
    const distToMorwenna = this.playerGroup.position.distanceTo(this.morwennaGroup.position);
    if (this.morwennaState === 'STUNNED' && distToMorwenna <= 3.6) {
      const finisherDmg = 90;
      const mResult = this.morwennaEncounter.takeDamage(finisherDmg);
      this.morwennaHealth = mResult.currentHealth;
      this.audio.playFinisherSound(true);
      this.spawnFloatingText(this.morwennaGroup.position, `⚡ ¡REMATADA! -${finisherDmg} DAÑO SAGRADO`, '#ffd700');
      this.progression.addExp(80);
      this.playerLight.intensity = 4.0;
      setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);

      if (mResult.transitionedToPhase2) {
        this.triggerMorwennaPhase2();
      } else if (mResult.defeated) {
        this.handleMorwennaDefeat();
      } else {
        this.morwennaState = 'RECOVERY';
        this.morwennaTimer = 0.8;
      }
      this.updateHUD();
      return;
    }

    // Check if Inquisitor is in recovery / vulnerable
    if (this.dungeonAreaManager.currentArea === 'crypts_interior' && !this.inquisitorEncounter.isDefeated) {
      const distToInq = this.playerGroup.position.distanceTo(this.inquisitorGroup.position);
      if ((this.inquisitorEncounter.state === 'RECOVERY' || !this.inquisitorEncounter.isBlocking) && distToInq <= 3.6) {
        const finisherDmg = 65;
        const inqResult = this.inquisitorEncounter.takeDamage(finisherDmg, false);
        this.audio.playFinisherSound(true);
        this.spawnFloatingText(this.inquisitorGroup.position, `⚡ ¡REMATADO! -${finisherDmg} DAÑO`, '#ffd700');
        this.progression.addExp(60);
        this.playerLight.intensity = 4.0;
        setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);

        if (this.inquisitorHpBarFill) {
          this.inquisitorHpBarFill.style.width = `${Math.max(0, (this.inquisitorEncounter.health / this.inquisitorEncounter.maxHealth) * 100)}%`;
        }

        if (inqResult.defeated) {
          this.handleInquisitorDefeat();
        }
        this.updateHUD();
        return;
      }
    }

    // Check if Root Prowler is stunned
    if (this.dungeonAreaManager.currentArea === 'black_willow_forest' && this.rootProwlerEncounter.state === 'STUNNED') {
      const distToProwler = this.playerGroup.position.distanceTo(this.rootProwlerGroup.position);
      if (distToProwler <= 3.5) {
        this.handleRootProwlerDefeat();
        this.playerLight.intensity = 4.0;
        setTimeout(() => { if (this.playerLight) this.playerLight.intensity = 1.4; }, 300);
        return;
      }
    }

    // Check if Crucible Guardian is stunned
    if (this.dungeonAreaManager.currentArea === 'belltower_summit' && this.crucibleGuardianEncounter.state === 'STUNNED') {
      if (this.playerGroup.position.distanceTo(this.crucibleGuardianGroup.position) <= 3.8) {
        const res = this.crucibleGuardianEncounter.takeDamage(85, true);
        this.audio.playFinisherSound(true);
        this.spawnFloatingText(this.crucibleGuardianGroup.position, `⚡ ¡REMATE DE CRISOL! -${res.actualDamage}`, '#ffd700');
        this.crucibleGuardianGroup.position.y = 0;
        if (res.defeated) this.handleCrucibleGuardianDefeat();
        else this.crucibleGuardianEncounter.setState('CHASE');
        this.updateHUD();
        return;
      }
    }

    // Check if Captain Vane is stunned
    if (this.dungeonAreaManager.currentArea === 'great_stone_bridge' && this.captainVaneEncounter.state === 'STUNNED') {
      if (this.playerGroup.position.distanceTo(this.captainVaneGroup.position) <= 3.8) {
        const res = this.captainVaneEncounter.takeDamage(95, false, true);
        this.audio.playFinisherSound(true);
        this.spawnFloatingText(this.captainVaneGroup.position, `⚡ ¡VEREDICTO QUEBRADO! -${res.actualDamage}`, '#ffd700');
        this.captainVaneGroup.position.y = 0;
        if (res.defeated) this.handleCaptainVaneDefeat();
        else this.captainVaneEncounter.setState('CHASE');
        this.updateHUD();
        return;
      }
    }

    // Check if Rex Malphas is stunned
    if (this.dungeonAreaManager.currentArea === 'londinium_citadel' && this.rexMalphasEncounter.state === 'STUNNED') {
      if (this.playerGroup.position.distanceTo(this.rexMalphasGroup.position) <= 3.8) {
        const res = this.rexMalphasEncounter.takeDamage(105);
        this.audio.playFinisherSound(true);
        this.spawnFloatingText(this.rexMalphasGroup.position, `⚡ ¡CORTE REGICIDA! -${res.actualDamage}`, '#cc44ff');
        this.rexMalphasGroup.position.y = 0;
        if (res.transitionedToPhase2) this.triggerRexMalphasPhase2();
        else if (res.defeated) this.handleRexMalphasDefeat();
        else this.rexMalphasEncounter.setState('CHASE');
        this.updateHUD();
        return;
      }
    }

    // Check if any Act II, IV & V secondary enemy is stunned
    const areaFin = this.dungeonAreaManager.currentArea;
    for (const actEnemy of this.actEnemies) {
      if (actEnemy.spec.area === areaFin && actEnemy.state === 'STUNNED' && this.playerGroup.position.distanceTo(actEnemy.group.position) <= 3.5) {
        actEnemy.hp = 0;
        actEnemy.state = 'DEAD';
        actEnemy.warningMesh.visible = false;
        this.audio.playFinisherSound(true);
        const bonusExp = actEnemy.spec.expReward + 45;
        this.progression.addExp(bonusExp);
        this.spawnFloatingText(actEnemy.group.position, `⚡ ¡${actEnemy.spec.name.toUpperCase()} REMATADO! (+${bonusExp} EXP)`, '#ffd700');
        this.updateHUD();
        return;
      }
    }

    // Check if Astaroth Titan is stunned
    if (this.dungeonAreaManager.currentArea === 'inverted_cathedral' && this.astarothEncounter.state === 'STUNNED') {
      const distHoriz = new THREE.Vector2(
        this.playerGroup.position.x - this.astarothGroup.position.x,
        this.playerGroup.position.z - this.astarothGroup.position.z
      ).length();
      if (distHoriz <= 4.8) {
        const res = this.astarothEncounter.takeDamage(110, this.hasForgedAlbaGris);
        this.audio.playFinisherSound(true);
        this.spawnFloatingText(
          this.astarothGroup.position,
          this.hasForgedAlbaGris ? `✨ ¡ESTALLIDO ALBA GRIS! -${res.actualDamage}` : `⚡ ¡REMATE CÓSMICO! -${res.actualDamage}`,
          '#88eeff'
        );
        if (res.defeated) this.handleAstarothDefeat();
        else this.astarothEncounter.setState('CHASE');
        this.updateHUD();
        return;
      }
    }
  }

  public showDialogueModal(
    header: string,
    text: string,
    rewardText?: string,
    branches?: readonly LoreChoiceBranch3D[]
  ): void {
    this.releaseAllInputs();
    this.isDialogueOpen = true;
    if (this.proximityBadgeEl) {
      this.proximityBadgeEl.style.display = 'none';
    }
    if (this.dialogueModalEl) {
      const headerEl = this.dialogueModalEl.querySelector('#p3d-modal-header') as HTMLDivElement;
      const textEl = this.dialogueModalEl.querySelector('#p3d-modal-text') as HTMLDivElement;
      const choicesEl = this.dialogueModalEl.querySelector('#p3d-modal-choices') as HTMLDivElement | null;
      const rewardEl = this.dialogueModalEl.querySelector('#p3d-modal-reward') as HTMLDivElement;

      if (headerEl) headerEl.innerText = header;
      if (textEl) textEl.innerText = text;
      if (rewardEl) {
        rewardEl.innerText = rewardText || '';
        rewardEl.style.display = rewardText ? 'block' : 'none';
      }
      if (choicesEl) {
        choicesEl.innerHTML = '';
        if (branches && branches.length > 0) {
          choicesEl.style.display = 'flex';
          branches.forEach(branch => {
            const btn = document.createElement('button');
            btn.innerText = branch.label;
            btn.style.cssText = `
              background: #231438;
              color: #e6ccff;
              border: 1px solid #9955cc;
              border-radius: 4px;
              padding: 5px 10px;
              font-family: monospace;
              font-size: 8px;
              font-weight: bold;
              cursor: pointer;
              text-align: left;
              transition: background 0.15s ease;
            `;
            btn.addEventListener('click', () => {
              this.audio.playSfx('menu_select');
              if (textEl) textEl.innerText = `${branch.speaker}: ${branch.response}`;
              if (rewardEl && branch.rewardNote) {
                rewardEl.innerText = branch.rewardNote;
                rewardEl.style.display = 'block';
              }
              btn.style.borderColor = '#ffd700';
              btn.style.color = '#ffd700';
            });
            choicesEl.appendChild(btn);
          });
        } else {
          choicesEl.style.display = 'none';
        }
      }
      this.dialogueModalEl.style.display = 'block';
    }
  }

  public closeDialogueModal(): void {
    this.isDialogueOpen = false;
    if (this.dialogueModalEl) {
      this.dialogueModalEl.style.display = 'none';
    }
  }

  public setPlayerPosition(x: number, y: number, z: number): void {
    if (this.playerGroup) {
      const prevPos = this.playerGroup.position.clone();
      this.playerGroup.position.set(x, y, z);
      this.currentCameraLook.set(x, y + 1.35, z);
      this.targetCameraLook.set(x, y + 1.35, z);

      // Snap camera immediately on long-distance zone teleports so it does not fly across empty void
      if (this.camera && prevPos.distanceTo(this.playerGroup.position) > 20) {
        if (this.cameraMode === 'isometric') {
          this.targetCameraPos.set(x * 0.5, y + 7.2, z + 8.8);
        } else {
          this.targetCameraPos.set(x, y + 2.4, z + 4.0);
        }
        this.camera.position.copy(this.targetCameraPos);
        this.camera.lookAt(this.currentCameraLook);
      }
    }
  }

  private updateProximityInteractions(): void {
    if (!this.isGameplayActive()) return;

    const pPos = this.playerGroup.position;
    let targetFound: typeof this.activeInteractTarget;
    let badgeText = '';
    let badgeColor = '#ffd700';

    // 1. Finisher priority
    const distToEnemy = pPos.distanceTo(this.enemyGroup.position);
    const distToCultist = pPos.distanceTo(this.cultistGroup.position);
    const distToZealot = pPos.distanceTo(this.zealotGroup.position);
    if (this.enemyState === 'STUNNED' && distToEnemy <= 3.0) {
      targetFound = 'finisher';
      badgeText = '⚡ [E] ¡REMATAR SABUESO ATURDIDO!';
      badgeColor = '#ffd700';
    } else if (this.cultistState === 'STUNNED' && distToCultist <= 3.0) {
      targetFound = 'finisher';
      badgeText = '⚡ [E] ¡REMATAR CULTISTA ATURDIDO!';
      badgeColor = '#ffd700';
    } else if (this.zealotState === 'STUNNED' && distToZealot <= 3.2) {
      targetFound = 'finisher';
      badgeText = '⚡ [E] ¡REMATAR FLAGELANTE ATURDIDO!';
      badgeColor = '#ff4444';
    } else if (this.skeletonState === 'STUNNED' && pPos.distanceTo(this.skeletonGroup.position) <= 3.2) {
      targetFound = 'finisher';
      badgeText = '⚡ [E] ¡REMATAR PENITENTE DE LA CRIPTA!';
      badgeColor = '#00e5ff';
    } else {
      const distToMorwenna = pPos.distanceTo(this.morwennaGroup.position);
      if (this.morwennaState === 'STUNNED' && distToMorwenna <= 3.5) {
        targetFound = 'finisher';
        badgeText = '⚡ [E] ¡REMATAR A MORWENNA ATURDIDA!';
        badgeColor = '#ff4455';
      }
    }

    // 2. Dropped Sword
    if (!targetFound && !this.playerStats.isArmed && this.droppedSwordGroup) {
      const dist = pPos.distanceTo(this.droppedSwordGroup.position);
      if (dist <= 2.8) {
        targetFound = 'sword';
        badgeText = '⚔ [E] RECOGER ESPADA CORTA';
        badgeColor = '#ffd700';
      }
    }

    // 3. Elowen's Cauldron (Alchemy & Apothecary)
    if (!targetFound) {
      const distCauldron = pPos.distanceTo(new THREE.Vector3(-2.4, 0, -0.7));
      if (distCauldron <= 2.6) {
        targetFound = 'cauldron';
        badgeText = '⚗️ [E] CALDERO DE ELOWEN: BOTICA & ALQUIMIA';
        badgeColor = '#2ecc71';
      }
    }

    // 4. Elowen & Old Oak Hill Bench
    if (!targetFound) {
      const dist = pPos.distanceTo(this.elowenGroup.position);
      if (dist <= 3.8) {
        targetFound = 'elowen';
        if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
          badgeText = '🌅 [E] CONVERSAR EN PAZ CON ELOWEN EN EL PRIMER AMANECER';
          badgeColor = '#ffd700';
        } else {
          badgeText = !this.hasDeliveredBirdOnOakHill
            ? '🕊️ [E] ENTREGAR PÁJARO DE MADERA DE SAUCE A ELOWEN (CAP. II)'
            : (this.hasTalkedToElowen3D ? '✦ [E] CONSULTAR A ELOWEN' : '✦ [E] HABLAR CON ELOWEN (DONCELLA)');
          badgeColor = !this.hasDeliveredBirdOnOakHill ? '#ffd700' : '#b5d4ff';
        }
      } else if (this.dungeonAreaManager.currentArea === 'surface' && pPos.distanceTo(new THREE.Vector3(9.8, 2.2, 5.0)) <= 3.2) {
        targetFound = 'oak_hill_bench';
        if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
          badgeText = '🌅 [E] CONTEMPLAR EL PRIMER AMANECER EN EL VIEJO ROBLE';
          badgeColor = '#ffe488';
        } else {
          badgeText = !this.hasDeliveredBirdOnOakHill
            ? '🕊️ [E] ENTREGAR PÁJARO DE SAUCE EN EL VIEJO ROBLE (CAP. II)'
            : '🌳 [E] CONTEMPLAR EL VIEJO ROBLE DE OAKHAVEN';
          badgeColor = '#b8ff99';
        }
      }
    }

    // 4b. Reactive Sick Villagers in Parish Atrium (Chapter I: El Peso de la Ceniza)
    if (!targetFound && this.dungeonAreaManager.currentArea === 'surface') {
      if (this.villagerGedeonGroup && pPos.distanceTo(this.villagerGedeonGroup.position) <= 2.4) {
        targetFound = 'villager_gedeon';
        badgeText = this.hasHealedGedeon
          ? '🌿 [E] CONVERSAR CON GEDEÓN EL CANTERO'
          : '🌿 [E] AUXILIAR A GEDEÓN EL CANTERO (CAP. I)';
        badgeColor = '#a3ffc7';
      } else if (this.villagerMartaGroup && pPos.distanceTo(this.villagerMartaGroup.position) <= 2.4) {
        targetFound = 'villager_marta';
        badgeText = this.hasHealedMarta
          ? '🕯️ [E] CONVERSAR CON MARTA DEL VALLE'
          : '🕯️ [E] AUXILIAR A MARTA DEL VALLE (CAP. I)';
        badgeColor = '#a3ffc7';
      }
    }

    // 4. Cedric
    if (!targetFound) {
      const dist = pPos.distanceTo(this.cedricGroup.position);
      if (dist <= 3.8) {
        targetFound = 'cedric';
        badgeText = this.hasTalkedToCedric3D ? '✞ [E] BENDECIRSE CON PADRE CEDRIC' : '✞ [E] HABLAR CON PADRE CEDRIC';
        badgeColor = '#ffd700';
      }
    }

    // 5. Shalem
    if (!targetFound) {
      const dist = pPos.distanceTo(this.shalemGroup.position);
      if (dist <= 3.8) {
        targetFound = 'shalem';
        badgeText = '🐾 [E] ACARICIAR A SHALEM (GATO GUÍA)';
        badgeColor = '#ffdd44';
      }
    }

    // 6. Khaterine (NPC when Thomas is active)
    if (!targetFound && this.activeHero === 'thomas') {
      const dist = pPos.distanceTo(this.khaterineGroup.position);
      if (dist <= 3.8) {
        targetFound = 'khaterine';
        badgeText = this.hasTalkedToKhaterine3D ? '🏹 [E] CONVERSAR CON KHATERINE' : '🏹 [E] HABLAR CON KHATERINE (CAZADORA)';
        badgeColor = '#d999ff';
      }
    }

    // 7. Thomas (NPC when Khaterine is active)
    if (!targetFound && this.activeHero === 'khaterine') {
      const dist = pPos.distanceTo(this.thomasNpcGroup.position);
      if (dist <= 3.8) {
        targetFound = 'thomas';
        badgeText = this.hasTalkedToThomas3D ? '✦ [E] CONSULTAR A THOMAS' : '✦ [E] HABLAR CON THOMAS (ACÓLITO)';
        badgeColor = '#ffd700';
      }
    }

    // 8. Cemetery Gate Interaction
    if (!targetFound && Math.abs(pPos.z - (-23.5)) < 2.5 && Math.abs(pPos.x) < 3.2) {
      targetFound = 'cemetery_gate';
      if (this.cemeteryGateOpen) {
        badgeText = '🚪 CEMENTERIO DE SAN JUDE (ACCESO ABIERTO)';
        badgeColor = '#00e5ff';
      } else {
        const hasKey = this.inventory.getItem('oakhaven_crypt_key');
        if (hasKey && hasKey.quantity > 0) {
          badgeText = '🗝️ [E] ABRIR VERJA DEL CEMENTERIO (LLAVE EN POSESIÓN)';
          badgeColor = '#ffd700';
        } else {
          badgeText = '🔒 [E] VERJA SELLADA (REQUIERE LLAVE DE MORWENNA)';
          badgeColor = '#ff6666';
        }
      }
    }

    // 9. Surface Crypt Mausoleum Entrance (when on surface)
    if (!targetFound && this.dungeonAreaManager.currentArea === 'surface') {
      if (this.cemeteryGateOpen && pPos.z <= -43.0 && pPos.z >= -46.5 && Math.abs(pPos.x) <= 2.6) {
        targetFound = 'crypt_entrance';
        badgeText = '🚪 [E] DESCENDER A LAS CRIPTAS DE SAN JUDE';
        badgeColor = '#00e5ff';
      }
    }

    // 10. Subterranean Crypt Interactions (when inside crypts)
    if (!targetFound && this.dungeonAreaManager.currentArea === 'crypts_interior') {
      // Exit staircase
      if (pPos.z >= -73.5 && pPos.z <= -69.5 && Math.abs(pPos.x) <= 2.8) {
        targetFound = 'crypt_exit';
        badgeText = '🚪 [E] SUBIR A LA SUPERFICIE DE OAKHAVEN';
        badgeColor = '#00e5ff';
      }
      // Sarcophagus 1 (Loot) at (-3.8, 0, -85)
      else if (pPos.distanceTo(new THREE.Vector3(-3.8, 0, -85)) <= 2.6) {
        targetFound = 'crypt_sarcophagus_loot';
        const isOpened = this.dungeonAreaManager.getSarcophagus('sarcophagus_loot')?.isOpened;
        badgeText = isOpened ? '🪦 SARCÓFAGO PROFANADO (VACÍO)' : '🪦 [E] ABRIR SARCÓFAGO PROFANADO';
        badgeColor = isOpened ? '#aaaaaa' : '#ffd700';
      }
      // Sarcophagus 2 (Ambush) at (3.8, 0, -97)
      else if (pPos.distanceTo(new THREE.Vector3(3.8, 0, -97)) <= 2.6) {
        targetFound = 'crypt_sarcophagus_ambush';
        badgeText = this.cryptAmbushAwakened ? '🪦 SARCÓFAGO ABIERTO' : '🪦 [E] REGISTRAR SARCÓFAGO SELLADO';
        badgeColor = this.cryptAmbushAwakened ? '#aaaaaa' : '#ff6666';
      }
      // Portal to Black Willow Forest at z = -110
      else if (pPos.z <= -108.0 && pPos.z >= -112.0 && Math.abs(pPos.x) <= 2.8) {
        if (!this.inquisitorEncounter.isDefeated) {
          targetFound = undefined;
          badgeText = '🔒 LAS CADENAS DEL INQUISIDOR SELLAN EL PORTAL AL SAUCE NEGRO';
          badgeColor = '#ff6666';
        } else {
          targetFound = 'crypt_to_forest';
          badgeText = '🌿 [E] ADENTRARSE EN EL BOSQUE DEL SAUCE NEGRO';
          badgeColor = '#cc66ff';
        }
      }
    }

    // 11. Black Willow Forest Interactions (when inside forest)
    if (!targetFound && this.dungeonAreaManager.currentArea === 'black_willow_forest') {
      // Exit gate back to crypts
      if (pPos.z >= -127.5 && pPos.z <= -124.5 && Math.abs(pPos.x) <= 3.0) {
        targetFound = 'forest_to_crypt';
        badgeText = '🚪 [E] REGRESAR A LAS CRIPTAS DE SAN JUDE';
        badgeColor = '#00e5ff';
      }
      // Altar of the Nine Sisters at (0, 0, -155)
      else if (pPos.distanceTo(new THREE.Vector3(0, 0, -155)) <= 3.2) {
        targetFound = 'sister_altar';
        if (this.inventory.hasWillowFang()) {
          badgeText = '🔮 ALTAR DE LAS NUEVE HERMANAS (CONSAGRADO)';
          badgeColor = '#aaaaaa';
        } else {
          badgeText = '🔮 [E] RECLAMAR EL COLMILLO DEL SAUCE NEGRO';
          badgeColor = '#cc66ff';
        }
      }
      // Stunned Root Prowler Finisher
      else if (this.rootProwlerEncounter.state === 'STUNNED' && pPos.distanceTo(this.rootProwlerGroup.position) <= 3.0) {
        targetFound = 'finisher';
        badgeText = '⚡ [E] ¡REMATAR AL ACECHADOR DE RAÍCES!';
        badgeColor = '#ffd700';
      }
      // North path from Black Willow Forest to Belltower Summit (Act II)
      else if (pPos.z <= -167.0 && Math.abs(pPos.x) <= 3.5) {
        targetFound = 'forest_to_belltower';
        badgeText = '🔔 [E] ASCENDER AL CAMPANARIO DEL SUR (ACTO II)';
        badgeColor = '#ffaa44';
      }
    }

    // 12. Act II: Belltower Summit Interactions
    if (!targetFound && this.dungeonAreaManager.currentArea === 'belltower_summit') {
      if (this.crucibleGuardianEncounter.state === 'STUNNED' && pPos.distanceTo(this.crucibleGuardianGroup.position) <= 3.8) {
        targetFound = 'finisher';
        badgeText = '⚡ [E] ¡REMATAR AL GUARDIÁN DEL CRISOL!';
        badgeColor = '#ffd700';
      } else if (pPos.distanceTo(new THREE.Vector3(3.8, 0, -191.5)) <= 2.8) {
        targetFound = 'burned_barn_slab';
        badgeText = this.hasInspectedBurnedBarn
          ? '🗡️ [E] LOSA DEL GRANERO QUEMADO (LUNA ROJA)'
          : '🗡️ [E] INSPECCIONAR LOSA DEL GRANERO QUEMADO (CAP. VIII)';
        badgeColor = '#d999ff';
      } else if (pPos.z >= -187.5 && Math.abs(pPos.x) <= 3.0) {
        targetFound = 'belltower_to_forest';
        badgeText = '🌿 [E] DESCENDER AL BOSQUE DEL SAUCE NEGRO';
        badgeColor = '#bb44ff';
      } else if (pPos.distanceTo(new THREE.Vector3(-5.0, 2.8, -202)) <= 3.6) {
        targetFound = 'elowen_cell';
        badgeText = this.hasCollectedWillowBird ? '🔔 [E] INSPECCIONAR CELDA DE SAL (+2.8m)' : '🕊️ [E] RECOGER PÁJARO DE SAUCE (CELDA ELEVADA DE ELOWEN)';
        badgeColor = '#ffd700';
      } else if (pPos.distanceTo(new THREE.Vector3(0, 0, -214)) <= 3.6) {
        if (this.crucibleGuardianEncounter.isDefeated && pPos.z <= -215.5) {
          targetFound = 'belltower_to_bridge';
          badgeText = '🌉 [E] MARCHAR AL GRAN PUENTE DE PIEDRA (ACTO III)';
          badgeColor = '#ffd700';
        } else {
          targetFound = 'crucible_furnace';
          badgeText = this.crucibleGuardianEncounter.isDefeated
            ? '🔥 [E] EXAMINAR EL GRAN CRISOL PURIFICADO (AVANZA AL NORTE PARA ACTO III)'
            : '🔥 [E] EXAMINAR EL GRAN CRISOL DE BRONCE';
          badgeColor = '#ff7722';
        }
      } else if (this.crucibleGuardianEncounter.isDefeated && pPos.z <= -216.0) {
        targetFound = 'belltower_to_bridge';
        badgeText = '🌉 [E] MARCHAR AL GRAN PUENTE DE PIEDRA (ACTO III)';
        badgeColor = '#ffd700';
      }
    }

    // 13. Act III: Great Stone Bridge Interactions
    if (!targetFound && this.dungeonAreaManager.currentArea === 'great_stone_bridge') {
      if (this.captainVaneEncounter.state === 'STUNNED' && pPos.distanceTo(this.captainVaneGroup.position) <= 3.8) {
        targetFound = 'finisher';
        badgeText = '⚡ [E] ¡REMATAR AL CAPITÁN ÁUREO VANE!';
        badgeColor = '#ffd700';
      } else if (pPos.distanceTo(new THREE.Vector3(-2.6, 0, -249)) <= 3.5) {
        targetFound = 'refugees_cart';
        badgeText = this.hasFreedRefugees ? '🗝️ [E] CARRETA DE MARTÍN Y TOBÍAS (EN COMBATE)' : '🗝️ [E] LIBERAR A MARTÍN Y TOBÍAS DEL CONVOY';
        badgeColor = '#ffd700';
      } else if (pPos.z <= -274.5 && Math.abs(pPos.x) <= 3.8) {
        targetFound = 'vane_gate';
        badgeText = this.captainVaneEncounter.isDefeated
          ? '🏛 [E] ENTRAR A LONDINIUM — LA CIUDADELA DORADA (ACTO IV)'
          : '🛡️ [E] PUERTA DE LONDINIUM (DERROTA AL CAPITÁN VANE)';
        badgeColor = this.captainVaneEncounter.isDefeated ? '#cc44ff' : '#ffd700';
      }
    }

    // 14. Act IV: Londinium Citadel Interactions
    if (!targetFound && this.dungeonAreaManager.currentArea === 'londinium_citadel') {
      if (this.rexMalphasEncounter.state === 'STUNNED' && pPos.distanceTo(this.rexMalphasGroup.position) <= 3.8) {
        targetFound = 'finisher';
        badgeText = '⚡ [E] ¡ASESTAR GOLPE REGICIDA A REX MALPHAS!';
        badgeColor = '#cc44ff';
      } else if (!this.rexMalphasEncounter.isDefeated && !this.hasTriggeredTriHeroSynergy && pPos.distanceTo(this.rexMalphasGroup.position) <= 4.4) {
        targetFound = 'tri_hero_synergy';
        badgeText = '⚡ [E] ¡DESATAR SINERGIA TRI-HÉROE CONTRA LA LEY DEL DESEO!';
        badgeColor = '#cc44ff';
      } else if (pPos.distanceTo(new THREE.Vector3(-7.0, 0, -320)) <= 3.8) {
        targetFound = 'mirror_gallery';
        badgeText = this.hasClearedMirrorGallery
          ? '🪞 [E] SALÓN DE LOS ESPEJOS (3/3 QUEBRADOS)'
          : `🪞 [E] QUEBRAR ESPEJO DE CULPA (${this.shatteredGuiltMirrors}/3 — SALÓN DE ESPEJOS)`;
        badgeColor = '#cc44ff';
      } else if (pPos.distanceTo(new THREE.Vector3(0, 0, -336)) <= 4.0) {
        targetFound = 'astral_throne';
        badgeText = this.rexMalphasEncounter.isDefeated
          ? '🌌 [E] DESCENDER A LA CATEDRAL INVERTIDA (ACTO V)'
          : '👑 [E] TRONO ASTRAL DE REX MALPHAS';
        badgeColor = this.rexMalphasEncounter.isDefeated ? '#ff2288' : '#cc44ff';
      }
    }

    // 15. Act V: Inverted Cathedral Interactions
    if (!targetFound && this.dungeonAreaManager.currentArea === 'inverted_cathedral') {
      const distAstarothHoriz = new THREE.Vector2(pPos.x - this.astarothGroup.position.x, pPos.z - this.astarothGroup.position.z).length();
      const altarPos = new THREE.Vector3(0, computeWorldTerrainHeight('inverted_cathedral', 0, -378), -378);
      if (this.astarothEncounter.state === 'STUNNED' && distAstarothHoriz <= 4.8) {
        targetFound = 'finisher';
        badgeText = '✨ [E] ¡ASESTAR GOLPE FINAL DE ALBA GRIS A ASTAROTH!';
        badgeColor = '#88eeff';
      } else if (pPos.distanceTo(altarPos) <= 3.8) {
        targetFound = 'dawn_grey_altar';
        badgeText = this.hasForgedAlbaGris
          ? '🌌 [E] ALTAR DE LA COMUNIÓN — DILEMA DEL SOL NEGRO (CAP. XX)'
          : '🌌 [E] RECIBIR LA GOTA DE LUZ & ELEGIR EL DESTINO (CAP. XX)';
        badgeColor = '#88eeff';
      } else if (distAstarothHoriz <= 5.2 && this.astarothEncounter.isDefeated) {
        targetFound = 'black_sun_core';
        badgeText = '🌅 [E] ABRIR EL EPÍLOGO DEL PRIMER AMANECER EN OAKHAVEN';
        badgeColor = '#ffd700';
      }
    }

    // 15b. Stunned Acts II, IV & V Secondary Enemies Finisher + Safe-Alcove Companion Lore Anchors
    if (!targetFound) {
      const curArea = this.dungeonAreaManager.currentArea;
      for (const actEnemy of this.actEnemies) {
        if (actEnemy.spec.area === curArea && actEnemy.state === 'STUNNED' && pPos.distanceTo(actEnemy.group.position) <= 3.5) {
          targetFound = 'finisher';
          badgeText = `⚡ [E] ¡REMATAR A ${actEnemy.spec.name.toUpperCase()}!`;
          badgeColor = '#ffd700';
          break;
        }
      }
    }

    if (!targetFound) {
      const curArea = this.dungeonAreaManager.currentArea;
      for (const comp of this.actCompanions) {
        if (comp.spec.area === curArea && pPos.distanceTo(comp.group.position) <= 3.2) {
          targetFound = 'act_companion';
          this.activeCompanionAnchor = comp.spec;
          badgeText = `💬 [E] CONVERSAR CON ${comp.spec.name.toUpperCase()} (LORE & CONSEJOS DEL ACTO)`;
          badgeColor = comp.spec.badgeColor;
          break;
        }
      }
    }

    this.activeInteractTarget = targetFound;
    if (this.proximityBadgeEl) {
      if (targetFound) {
        this.proximityBadgeEl.innerText = badgeText;
        this.proximityBadgeEl.style.color = badgeColor;
        this.proximityBadgeEl.style.borderColor = badgeColor;
        this.proximityBadgeEl.style.display = 'block';
      } else {
        this.proximityBadgeEl.style.display = 'none';
      }
    }
  }

  // =========================================================================
  // BOSS 3D: MOTHER MORWENNA LOGIC & COMBAT (PHASE 1 & PHASE 2 DESATADA)
  // =========================================================================
  private updateBossMorwenna(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'surface') {
      if (this.morwennaHpBarContainer) this.morwennaHpBarContainer.style.display = 'none';
      return;
    }
    if (!this.isGameplayActive()) return;
    if (this.morwennaState === 'DORMANT') {
      // Trigger awakening when player crosses z <= -8
      if (this.playerGroup.position.z <= -8) {
        this.morwennaState = 'CHASE';
        this.unlockAndAdvanceCanonChapter(5);
        this.triggerCinematicCameraBeat('morwenna_awaken', this.morwennaGroup.position);
        if (this.morwennaHpBarContainer) {
          this.morwennaHpBarContainer.style.display = 'block';
        }
        this.setDialogueToast(
          'Madre Morwenna',
          '«¡Nadie desafiará el Crisol de la Sagrada Vigilia! ¡Arded en la llama de Oakhaven!»',
          '/assets/concepts/concept_morwenna.png',
          '#ff3344'
        );
        this.audio.playSfx('warning');
        this.spawnFloatingText(this.morwennaGroup.position, '👑 ¡MADRE MORWENNA HA DESPERTADO!', '#ff3344');
      }
      return;
    }

    if (this.morwennaState === 'DEAD') {
      this.morwennaCrucibleLight.intensity = Math.max(0, this.morwennaCrucibleLight.intensity - delta * 3);
      this.morwennaGroup.position.y = -0.5;
      return;
    }

    // Phase 2 Cinematic Transition handling
    if (this.morwennaState === 'PHASE2_TRANSITION') {
      this.morwennaTimer -= delta;
      this.morwennaGroup.position.y = 1.35 + Math.sin(this.clock.elapsedTime * 12) * 0.15;
      this.morwennaCrucibleLight.intensity = 6.0 + Math.sin(this.clock.elapsedTime * 30) * 2.5;

      if (this.morwennaFlameWingsGroup) {
        this.morwennaFlameWingsGroup.rotation.y = Math.sin(this.clock.elapsedTime * 10) * 0.45;
      }
      if (this.morwennaThornHaloMesh) {
        this.morwennaThornHaloMesh.rotation.z += delta * 6;
      }

      if (this.morwennaTimer <= 0) {
        this.morwennaState = 'CHASE';
        this.spawnFloatingText(this.morwennaGroup.position, '⚔ ¡COMIENZA EL FRENESÍ!', '#ff4400');
      }
      return;
    }

    // Phase 2 continuous cosmetic animations (Wings & Thorn Halo)
    if (this.morwennaPhase === 2) {
      if (this.morwennaFlameWingsGroup) {
        this.morwennaFlameWingsGroup.rotation.y = Math.sin(this.clock.elapsedTime * 6) * 0.28;
      }
      if (this.morwennaThornHaloMesh) {
        this.morwennaThornHaloMesh.rotation.z += delta * 2.5;
      }
    }

    // Orient toward player
    const toPlayer = this.playerGroup.position.clone().sub(this.morwennaGroup.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    if (dist > 0.1) {
      const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
      this.morwennaGroup.rotation.y = THREE.MathUtils.lerp(this.morwennaGroup.rotation.y, targetAngle, 0.08);
    }

    // Floating levitation bobbing
    this.morwennaGroup.position.y = Math.sin(this.clock.elapsedTime * 3) * 0.12;

    if (this.morwennaState === 'CHASE') {
      this.morwennaWarningMesh.visible = false;
      this.morwennaCrucibleLight.intensity = this.morwennaPhase === 2 ? 5.5 : 3.2;

      const chaseSpeed = this.morwennaPhase === 2 ? 3.4 : 2.2;

      // In Phase 2: chance to cast Flame Geysers at range!
      if (this.morwennaPhase === 2 && dist > 4.5 && Math.random() < 0.015) {
        this.morwennaAttackPattern = 'FLAME_GEYSERS';
        this.morwennaState = 'WINDUP';
        this.morwennaTimer = 0.6;
        this.morwennaWarningMesh.visible = true;
        this.audio.playSfx('warning');
        return;
      }

      if (dist > 3.0) {
        toPlayer.normalize();
        this.morwennaGroup.position.add(toPlayer.multiplyScalar(chaseSpeed * delta));
        this.morwennaGroup.position.x = THREE.MathUtils.clamp(this.morwennaGroup.position.x, -5, 5);
        this.morwennaGroup.position.z = THREE.MathUtils.clamp(this.morwennaGroup.position.z, -23, -3);
      } else {
        // Choose attack pattern based on phase
        if (this.morwennaPhase === 1) {
          this.morwennaAttackPattern = 'CRUCIBLE_STRIKE';
        } else {
          const roll = Math.random();
          if (roll < 0.45) {
            this.morwennaAttackPattern = 'WHIRLWIND';
          } else if (roll < 0.75) {
            this.morwennaAttackPattern = 'LUNGE';
          } else {
            this.morwennaAttackPattern = 'CRUCIBLE_STRIKE';
          }
        }

        this.morwennaState = 'WINDUP';
        this.morwennaTimer = this.morwennaAttackPattern === 'WHIRLWIND' ? 0.75 : 0.6;
        this.morwennaWarningMesh.visible = true;
        this.combatVfx?.spawnGroundTelegraph(
          this.morwennaGroup.position,
          this.morwennaAttackPattern === 'WHIRLWIND' ? 4.4 : 3.2,
          this.morwennaTimer,
          'fire_crimson'
        );
        this.audio.playSfx('warning');
      }
    } else if (this.morwennaState === 'WINDUP') {
      this.morwennaTimer -= delta;
      this.morwennaWarningMesh.rotation.y += delta * 10;
      this.morwennaWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;
      this.morwennaCrucibleLight.intensity = 5.0 + Math.sin(this.clock.elapsedTime * 25) * 2.5;

      if (this.morwennaTimer <= 0) {
        this.morwennaState = 'ATTACK';
        this.morwennaWarningMesh.visible = false;
        this.executeMorwennaAttack();
      }
    } else if (this.morwennaState === 'RECOVERY') {
      this.morwennaTimer -= delta;
      this.morwennaCrucibleLight.intensity = 2.4;
      if (this.morwennaTimer <= 0) {
        this.morwennaState = 'CHASE';
      }
    } else if (this.morwennaState === 'STUNNED') {
      this.morwennaTimer -= delta;
      this.morwennaWarningMesh.visible = false;
      this.morwennaGroup.rotation.z = Math.sin(this.clock.elapsedTime * 25) * 0.15;
      this.morwennaCrucibleLight.intensity = 1.0;
      if (this.morwennaTimer <= 0) {
        this.morwennaGroup.rotation.z = 0;
        this.morwennaState = 'RECOVERY';
        this.morwennaTimer = 0.5;
      }
    }
  }

  private triggerMorwennaPhase2(): void {
    if (this.morwennaPhase === 2) return;
    this.morwennaPhase = 2;
    this.morwennaState = 'PHASE2_TRANSITION';
    this.morwennaTimer = 2.4;

    // Visual transformations
    if (this.morwennaFlameWingsGroup) this.morwennaFlameWingsGroup.visible = true;
    if (this.morwennaFlameSwordMesh) this.morwennaFlameSwordMesh.visible = true;
    if (this.morwennaThornHaloMesh) this.morwennaThornHaloMesh.visible = true;

    if (this.morwennaEyeL && this.morwennaEyeR) {
      (this.morwennaEyeL.material as THREE.MeshBasicMaterial).color.setHex(0xffffee);
      (this.morwennaEyeR.material as THREE.MeshBasicMaterial).color.setHex(0xffffee);
    }

    this.morwennaCrucibleLight.color.setHex(0xff2200);
    this.morwennaCrucibleLight.intensity = 7.0;
    this.morwennaCrucibleLight.distance = 18;

    // Repel player with flame burst shockwave
    const pushDir = this.playerGroup.position.clone().sub(this.morwennaGroup.position).normalize();
    pushDir.y = 0;
    this.playerVelocity.copy(pushDir.multiplyScalar(12));

    this.audio.playFinisherSound(true);
    this.audio.playSfx('warning');
    this.triggerScreenShake(0.75);
    this.combatVfx?.spawnShockwaveRing(this.morwennaGroup.position, 0.6, 6.2, 0.65, 0xff3300, true);
    this.combatVfx?.spawnParticleBurst(this.morwennaGroup.position, 26, 'fire_crimson', { speed: 7.2, upwardBoost: 5.0 });

    this.spawnFloatingText(this.morwennaGroup.position, '🔥 ¡FASE 2: PIRA DEL ABISMO DESATADA! 🔥', '#ff3300');
    this.spawnFloatingText(this.playerGroup.position, '⚠ ¡ONDA EXPANSIVA DE FUEGO!', '#ffaa44');

    this.setDialogueToast(
      'Madre Morwenna',
      '«¡Insolente! ¡El Crisol juzgará tu alma con el fuego sagrado de la Pira! ¡NO QUEDARÁ NI CENIZA DE TI!»',
      '/assets/concepts/concept_morwenna_phase2.png',
      '#ff3300'
    );

    if (this.morwennaHpBarContainer) {
      this.morwennaHpBarContainer.style.borderColor = '#ff3300';
      this.morwennaHpBarContainer.style.boxShadow = '0 0 25px rgba(255, 51, 0, 0.85)';
      const title = this.morwennaHpBarContainer.querySelector('div') as HTMLDivElement;
      if (title) {
        title.innerHTML = '🔥 MADRE MORWENNA — FASE 2: FRENESÍ DE LA PIRA 🔥';
        title.style.color = '#ffaa44';
      }
    }
  }

  private handleMorwennaDefeat(): void {
    if (this.morwennaState === 'DEAD') return;
    this.morwennaState = 'DEAD';
    this.triggerHolyFlash(1.0);
    this.triggerScreenShake(0.85);
    this.combatVfx?.spawnBossDefeatCataclysm(this.morwennaGroup.position, 'fire_crimson');
    this.spawnFloatingText(this.morwennaGroup.position, '👑 ¡MADRE MORWENNA PURIFICADA! (+350 EXP) 👑', '#ffd700');
    this.spawnFloatingText(this.playerGroup.position, '🗝️ ¡LLAVE DE LAS CRIPTAS OBTENIDA!', '#00e5ff');
    this.audio.playFinisherSound(true);

    // H04: Claim rewards through MorwennaEncounter idempotently
    this.morwennaEncounter.claimRewards(this.inventory, this.progression);
    this.chronicle.recordEnemyPurified(true);

    // Automatically open the cemetery gate
    this.openCemeteryGate();
    this.unlockAndAdvanceCanonChapter(6);

    if (this.morwennaHpBarContainer) {
      this.morwennaHpBarContainer.style.borderColor = '#ffd700';
      const title = this.morwennaHpBarContainer.querySelector('div') as HTMLDivElement;
      if (title) title.innerText = '👑 MADRE MORWENNA — ¡PURIFICADA! 👑';
    }

    this.setDialogueToast(
      'Padre Cedric',
      '«¡La luz ha vencido sobre el fuego de la Pira! La verja de hierro del cementerio antiguo al norte se ha abierto. Ten cuidado con los penitentes de las criptas.»',
      '/assets/concepts/concept_cedric.png',
      '#ffd700'
    );

    this.updateHUD();
  }

  private executeMorwennaAttack(): void {
    const dist = this.playerGroup.position.distanceTo(this.morwennaGroup.position);

    if (this.morwennaAttackPattern === 'WHIRLWIND') {
      // 360-degree Whirlwind Attack
      this.spawnFloatingText(this.morwennaGroup.position, '🌪️ ¡TORBELLINO DE LA PIRA!', '#ff3300');
      this.combatVfx?.spawnShockwaveRing(this.morwennaGroup.position, 0.5, 4.6, 0.45, 0xff3300, true);
      this.combatVfx?.spawnParticleBurst(this.morwennaGroup.position, 18, 'fire_crimson', { speed: 6.4, upwardBoost: 3.8 });
      this.triggerScreenShake(0.45);
      this.audio.playSfx('dodge');

      if (dist <= 4.4) {
        if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        } else {
          const dmg = this.calculateIncomingDamage(34, 14);
          this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
          this.audio.playCombatHit(true);
          this.spawnFloatingText(this.playerGroup.position, `-${dmg} (TORBELLINO ÍGNEO)`, '#ff3344');
          // Knockback player away from Morwenna
          const push = this.playerGroup.position.clone().sub(this.morwennaGroup.position).normalize();
          this.playerVelocity.copy(push.multiplyScalar(8));
          this.updateHUD();
        }
      }

      this.morwennaState = 'RECOVERY';
      this.morwennaTimer = 0.95;
      return;
    }

    if (this.morwennaAttackPattern === 'FLAME_GEYSERS') {
      // Spawn 3 Flame Geysers at Player's area
      this.spawnFloatingText(this.morwennaGroup.position, '🌋 ¡COLUMNAS DEL CRISOL!', '#ff5500');
      this.audio.playSfx('warning');

      const pPos = this.playerGroup.position;
      this.spawnFlameGeyser(pPos.clone());
      this.spawnFlameGeyser(pPos.clone().add(new THREE.Vector3(1.8, 0, 1.2)));
      this.spawnFlameGeyser(pPos.clone().add(new THREE.Vector3(-1.8, 0, -1.2)));

      this.morwennaState = 'RECOVERY';
      this.morwennaTimer = 1.0;
      return;
    }

    if (this.morwennaAttackPattern === 'LUNGE') {
      // Fiery Lunge Forward
      this.spawnFloatingText(this.morwennaGroup.position, '⚡ ¡EMBESTIDA INFERNAL!', '#ffaa22');
      const lungeDir = this.playerGroup.position.clone().sub(this.morwennaGroup.position).normalize();
      this.morwennaGroup.position.add(lungeDir.multiplyScalar(4.5));

      const newDist = this.playerGroup.position.distanceTo(this.morwennaGroup.position);
      if (newDist <= 3.2) {
        const parryWindow = 280 + this.inventory.getParryBonusMs();
        const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
        if (isParry) {
          this.audio.playSfx('parry');
          this.triggerHolyFlash(0.85);
          this.morwennaState = 'STUNNED';
          this.morwennaTimer = 2.6 * this.getStaggerMultiplier();
          this.spawnFloatingText(this.playerGroup.position, '¡PARRY DE EMBESTIDA!', '#66ccff');
          this.spawnFloatingText(this.morwennaGroup.position, '⚡ ¡ATURDIDA! [E] ¡REMATAR!', '#ffd700');
          return;
        }

        if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        } else {
          const dmg = this.calculateIncomingDamage(32, 10);
          this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
          this.audio.playCombatHit(true);
          this.spawnFloatingText(this.playerGroup.position, `-${dmg} (EMBESTIDA)`, '#ff3344');
          this.updateHUD();
        }
      }

      this.morwennaState = 'RECOVERY';
      this.morwennaTimer = 0.85;
      return;
    }

    // Default: CRUCIBLE_STRIKE
    if (dist <= 3.8) {
      // Check for Parry
      const parryWindow = 280 + this.inventory.getParryBonusMs();
      const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
      if (isParry) {
        this.audio.playSfx('parry');
        this.triggerHolyFlash(0.85);
        this.morwennaState = 'STUNNED';
        this.morwennaTimer = 2.4 * this.getStaggerMultiplier(); // Stunned window for Finisher
        const msg = this.inventory.getParryBonusMs() > 0 ? '¡PARRY DE CRISOL SAGRADO (+70ms)!' : '¡PARRY DE CRISOL!';
        this.spawnFloatingText(this.playerGroup.position, msg, '#66ccff');
        this.spawnFloatingText(this.morwennaGroup.position, '⚡ ¡ATURDIDA! [E] ¡REMATAR!', '#ffd700');
        return;
      }

      // Check for Dodge
      if (this.playerStats.isDodging) {
        this.triggerPerfectDodge();
        this.morwennaState = 'RECOVERY';
        this.morwennaTimer = 0.8;
        return;
      }

      // Impact damage
      const dmg = this.calculateIncomingDamage(28, 8);
      this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
      this.audio.playCombatHit(true);
      this.spawnFloatingText(this.playerGroup.position, `-${dmg} (FUEGO SAGRADO)`, '#ff3344');
      this.updateHUD();
    }

    this.morwennaState = 'RECOVERY';
    this.morwennaTimer = 0.8;
  }

  // =========================================================================
  // FLAME GEYSER HAZARDS (MORWENNA PHASE 2)
  // =========================================================================
  private updateFlameGeysers(delta: number): void {
    for (let i = this.flameGeysers.length - 1; i >= 0; i--) {
      const g = this.flameGeysers[i];
      g.timer -= delta;

      if (!g.hasErupted) {
        // Pulse warning marker on floor
        const pulse = 1.0 + Math.sin(this.clock.elapsedTime * 20) * 0.2;
        g.markerMesh.scale.set(pulse, pulse, 1);

        if (g.timer <= 0) {
          g.hasErupted = true;
          (g.pillarMesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
          this.audio.playCombatHit(true);

          // Check player collision
          const dPlayer = this.playerGroup.position.distanceTo(g.pos);
          if (dPlayer <= 1.4) {
            const dmg = this.calculateIncomingDamage(26, 8);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.audio.playCombatHit(true);
            this.spawnFloatingText(this.playerGroup.position, `-${dmg} (COLUMNA DE FUEGO)`, '#ff4400');
            this.updateHUD();
          }
        }
      } else {
        // Fade out erupted flame pillar
        const mat = g.pillarMesh.material as THREE.MeshBasicMaterial;
        mat.opacity -= delta * 2.5;
        g.pillarMesh.scale.y += delta * 2;
        if (mat.opacity <= 0) {
          this.scene.remove(g.markerMesh);
          this.scene.remove(g.pillarMesh);
          this.flameGeysers.splice(i, 1);
        }
      }
    }
  }

  private spawnFlameGeyser(pos: THREE.Vector3): void {
    const markerMat = new THREE.MeshBasicMaterial({ color: 0xff3300, side: THREE.DoubleSide });
    const markerGeo = new THREE.RingGeometry(0.3, 1.2, 16);
    const markerMesh = new THREE.Mesh(markerGeo, markerMat);
    markerMesh.rotation.x = -Math.PI / 2;
    markerMesh.position.set(pos.x, 0.03, pos.z);
    this.scene.add(markerMesh);

    const pillarMat = new THREE.MeshBasicMaterial({ color: 0xff4400, transparent: true, opacity: 0 });
    const pillarGeo = new THREE.CylinderGeometry(0.7, 0.9, 4.0, 8);
    const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
    pillarMesh.position.set(pos.x, 2.0, pos.z);
    this.scene.add(pillarMesh);

    this.flameGeysers.push({
      markerMesh,
      pillarMesh,
      pos: pos.clone(),
      timer: 0.85,
      hasErupted: false
    });
  }

  // =========================================================================
  // ENEMY 4: CRYPT PENITENT SKELETON PATROL & COMBAT
  // =========================================================================
  private updateSkeleton(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'surface') return;
    if (this.skeletonState === 'DEAD') {
      this.skeletonGroup.position.y = -0.3;
      return;
    }
    if (!this.isGameplayActive()) return;

    const toPlayer = this.playerGroup.position.clone().sub(this.skeletonGroup.position);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    // Orient towards movement or player
    if (this.skeletonState === 'CHASE' || this.skeletonState === 'WINDUP' || this.skeletonState === 'ATTACK') {
      const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
      this.skeletonGroup.rotation.y = THREE.MathUtils.lerp(this.skeletonGroup.rotation.y, targetAngle, 0.1);
    }

    // Floating idle breathing
    this.skeletonGroup.position.y = Math.sin(this.clock.elapsedTime * 2.8) * 0.06;

    if (this.skeletonState === 'PATROL') {
      this.skeletonWarningMesh.visible = false;
      const targetWp = this.skeletonWaypoints[this.skeletonCurrentWaypointIndex];
      const toWp = targetWp.clone().sub(this.skeletonGroup.position);
      toWp.y = 0;
      const distWp = toWp.length();

      if (distWp < 0.6) {
        this.skeletonCurrentWaypointIndex = (this.skeletonCurrentWaypointIndex + 1) % this.skeletonWaypoints.length;
      } else {
        toWp.normalize();
        this.skeletonGroup.position.add(toWp.multiplyScalar(1.4 * delta));
        const moveAngle = Math.atan2(toWp.x, toWp.z);
        this.skeletonGroup.rotation.y = THREE.MathUtils.lerp(this.skeletonGroup.rotation.y, moveAngle, 0.08);
      }

      // Detection: player must be past z <= -23 (in the cemetery) and within 8.5m
      if (this.playerGroup.position.z <= -23 && distToPlayer < 8.5) {
        this.skeletonState = 'ALERT';
        this.skeletonTimer = 0.55;
        this.audio.playSfx('warning');
        this.spawnFloatingText(this.skeletonGroup.position, '⚠️ ¡PENITENTE ALERTA!', '#00e5ff');
      }
    } else if (this.skeletonState === 'ALERT') {
      this.skeletonTimer -= delta;
      this.skeletonWarningMesh.visible = true;
      if (this.skeletonTimer <= 0) {
        this.skeletonState = 'CHASE';
        this.skeletonWarningMesh.visible = false;
      }
    } else if (this.skeletonState === 'CHASE') {
      this.skeletonWarningMesh.visible = false;

      // If player flees past z > -22, skeleton returns to patrol
      if (this.playerGroup.position.z > -22 || distToPlayer > 12.0) {
        this.skeletonState = 'PATROL';
        return;
      }

      if (distToPlayer > 2.5) {
        toPlayer.normalize();
        this.skeletonGroup.position.add(toPlayer.multiplyScalar(2.6 * delta));
      } else {
        // Start attack windup
        this.skeletonState = 'WINDUP';
        this.skeletonTimer = 0.6;
        this.skeletonWarningMesh.visible = true;
        this.audio.playSfx('warning');
      }
    } else if (this.skeletonState === 'WINDUP') {
      this.skeletonTimer -= delta;
      this.skeletonWarningMesh.rotation.y += delta * 8;
      this.skeletonWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;

      // Raise rusted claymore
      if (this.skeletonSwordMesh) {
        this.skeletonSwordMesh.rotation.x = -1.2;
      }

      if (this.skeletonTimer <= 0) {
        this.skeletonState = 'ATTACK';
        this.skeletonWarningMesh.visible = false;
        this.executeSkeletonAttack();
      }
    } else if (this.skeletonState === 'RECOVERY') {
      this.skeletonTimer -= delta;
      if (this.skeletonSwordMesh) {
        this.skeletonSwordMesh.rotation.x = THREE.MathUtils.lerp(this.skeletonSwordMesh.rotation.x, 0, 0.1);
      }
      if (this.skeletonTimer <= 0) {
        this.skeletonState = 'CHASE';
      }
    } else if (this.skeletonState === 'STUNNED') {
      this.skeletonTimer -= delta;
      this.skeletonWarningMesh.visible = false;
      this.skeletonGroup.rotation.z = Math.sin(this.clock.elapsedTime * 25) * 0.15;
      if (this.skeletonTimer <= 0) {
        this.skeletonGroup.rotation.z = 0;
        this.skeletonState = 'RECOVERY';
        this.skeletonTimer = 0.5;
      }
    }
  }

  private executeSkeletonAttack(): void {
    const dist = this.playerGroup.position.distanceTo(this.skeletonGroup.position);
    if (this.skeletonSwordMesh) {
      this.skeletonSwordMesh.rotation.x = 0.8;
    }

    if (dist <= 3.2) {
      const parryWindow = 280 + this.inventory.getParryBonusMs();
      const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
      if (isParry) {
        this.audio.playSfx('parry');
        this.triggerHolyFlash(0.85);
        this.skeletonState = 'STUNNED';
        this.skeletonTimer = 2.4 * this.getStaggerMultiplier();
        this.spawnFloatingText(this.playerGroup.position, '¡PARRY DE ESPADÓN (+70ms)!', '#66ccff');
        this.spawnFloatingText(this.skeletonGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
        return;
      }

      if (this.playerStats.isDodging) {
        this.spawnFloatingText(this.playerGroup.position, '¡ESQUIVA PERFECTA!', '#88ffaa');
        this.skeletonState = 'RECOVERY';
        this.skeletonTimer = 0.8;
        return;
      }

      const dmg = this.calculateIncomingDamage(24, 7);
      this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
      this.audio.playCombatHit(true);
      this.spawnFloatingText(this.playerGroup.position, `-${dmg} (CORTE OXIDADO)`, '#ff6666');
      this.updateHUD();

      // Revive if fallen (H16 central policy)
      if (this.playerStats.health <= 0) {
        this.handlePlayerDefeatAndRespawn();
      }
    }

    this.skeletonState = 'RECOVERY';
    this.skeletonTimer = 0.75;
  }

  // =========================================================================
  // SUBTERRANEAN CRYPTS LOGIC (SPIKE TRAPS, INQUISITOR & AMBUSH)
  // =========================================================================
  private updateSpikeTraps(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'crypts_interior') return;

    const pPos = this.playerGroup.position;
    for (let idx = 0; idx < this.spikeTraps.length; idx++) {
      const st = this.spikeTraps[idx];
      st.trap.update(delta);

      // Step on detection
      const res = st.trap.stepOn(pPos.x, pPos.z);
      if (res.triggered) {
        const dmg = this.calculateIncomingDamage(res.damage, 10);
        this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
        this.audio.playSpikeTrap?.();
        this.spawnFloatingText(this.playerGroup.position, `-${dmg} (¡TRAMPA DE ESPINAS!)`, '#ff2255');
        this.updateHUD();

        if (this.playerStats.health <= 0) {
          this.handlePlayerDefeatAndRespawn();
          return;
        }
      }

      // Animate 3D spikes & sync official `prop_spike_trap` billboard state (0 inactive / 2..3 deployed)
      const isUp = st.trap.state === 'TRIGGERED' || (st.trap.state === 'RESETTING' && st.trap.cooldownRemaining > 1.2);
      this.visualDesigns.setClip(`prop_spike_trap_3d_${idx}`, isUp ? 'deployed' : 'inactive');
      const targetY = isUp ? 0.45 : -0.35;
      for (const sm of st.spikeMeshes) {
        sm.position.y = THREE.MathUtils.lerp(sm.position.y, targetY, delta * 14.0);
      }
    }
  }

  private updateInquisitor(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'crypts_interior') return;
    if (this.inquisitorEncounter.isDefeated) {
      this.inquisitorGroup.position.y = -0.4;
      return;
    }
    if (!this.isGameplayActive()) return;

    if (this.inquisitorSpecialCooldown > 0) {
      this.inquisitorSpecialCooldown -= delta;
    }

    const toPlayer = this.playerGroup.position.clone().sub(this.inquisitorGroup.position);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    // Idle / Awake trigger
    if (this.inquisitorEncounter.state === 'DORMANT') {
      if (this.playerGroup.position.z <= -93) {
        this.inquisitorEncounter.awaken();
        this.inquisitorTimer = 0.65;
        this.inquisitorWarningMesh.visible = true;
        if (this.inquisitorHpBarContainer) {
          this.inquisitorHpBarContainer.style.display = 'block';
        }
        this.audio.playHolyCurse?.();
        this.spawnFloatingText(this.inquisitorGroup.position, '👑 ¡EL INQUISIDOR CAÍDO SE ALZA!', '#9b59b6');
        this.setDialogueToast(
          'El Inquisidor Caído',
          '«¿Quién osa profanar el reposo de los mártires? ¡Arrepentíos en la ceniza de San Jude!»',
          '/assets/icons/icon_crypt_key.png',
          '#9b59b6'
        );
      }
      return;
    }

    // Orient towards player
    if (this.inquisitorEncounter.state !== 'RECOVERY') {
      const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
      this.inquisitorGroup.rotation.y = THREE.MathUtils.lerp(this.inquisitorGroup.rotation.y, targetAngle, 0.1);
    }

    if (this.inquisitorEncounter.state === 'ALERT') {
      this.inquisitorTimer -= delta;
      this.inquisitorWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;
      if (this.inquisitorTimer <= 0) {
        this.inquisitorEncounter.setState('CHASE');
        this.inquisitorWarningMesh.visible = false;
      }
    } else if (this.inquisitorEncounter.state === 'CHASE') {
      this.inquisitorWarningMesh.visible = false;
      this.inquisitorGroup.position.y = Math.sin(this.clock.elapsedTime * 2.5) * 0.05;

      if (distToPlayer > 2.6) {
        toPlayer.normalize();
        this.inquisitorGroup.position.add(toPlayer.multiplyScalar(2.3 * delta));
      } else {
        // Choose attack
        if (this.inquisitorSpecialCooldown <= 0 || Math.random() < 0.4) {
          // Telegraph ground slam AoE
          this.inquisitorEncounter.setState('SLAM_TELEGRAPH');
          this.inquisitorTimer = 0.85;
          this.inquisitorSpecialCooldown = 5.5;
          this.inquisitorWarningMesh.visible = true;
          this.inquisitorSlamTelegraphMesh.position.set(this.inquisitorGroup.position.x, 0.05, this.inquisitorGroup.position.z);
          this.inquisitorSlamTelegraphMesh.visible = true;
          this.audio.playHolyCurse?.();
          this.spawnFloatingText(this.inquisitorGroup.position, '⚠️ ¡GOLPE DEVASTADOR DE INQUISICIÓN!', '#ff1144');
        } else {
          // Melee swing
          this.inquisitorEncounter.setState('MELEE_ATTACK');
          this.inquisitorTimer = 0.55;
          this.inquisitorWarningMesh.visible = true;
          this.audio.playSfx('warning');
        }
      }
    } else if (this.inquisitorEncounter.state === 'SLAM_TELEGRAPH') {
      this.inquisitorTimer -= delta;
      this.inquisitorWarningMesh.rotation.y += delta * 8;
      const mat = this.inquisitorSlamTelegraphMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.35 + Math.sin(this.clock.elapsedTime * 15) * 0.2;

      if (this.inquisitorTimer <= 0) {
        this.inquisitorEncounter.setState('SLAM_IMPACT');
        this.inquisitorWarningMesh.visible = false;
        this.inquisitorSlamTelegraphMesh.visible = false;
        this.audio.playMaceImpact?.();
        this.audio.playHolyCurse?.();

        this.camera.position.y += 0.25;

        // Evaluate hit
        const slamRes = this.inquisitorEncounter.evaluateSlam(distToPlayer, this.playerStats.isDodging);
        if (slamRes.hit) {
          const dmg = this.calculateIncomingDamage(slamRes.damage, 14);
          this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
          this.spawnFloatingText(this.playerGroup.position, `-${dmg} (¡SLAM DE INQUISICIÓN!)`, '#ff2255');
          const push = this.playerGroup.position.clone().sub(this.inquisitorGroup.position).normalize();
          this.playerVelocity.copy(push.multiplyScalar(8.5));
          this.updateHUD();

          if (this.playerStats.health <= 0) {
            this.handlePlayerDefeatAndRespawn();
            return;
          }
        } else if (this.playerStats.isDodging && distToPlayer <= CatacombInquisitor.SLAM_RADIUS) {
          this.triggerPerfectDodge();
        }

        this.inquisitorEncounter.setState('RECOVERY');
        this.inquisitorTimer = 1.3;
        this.inquisitorEncounter.isBlocking = false;
        this.spawnFloatingText(this.inquisitorGroup.position, '⚡ ¡DESPROTEGIDO! (+VULNERABLE)', '#ffd700');
      }
    } else if (this.inquisitorEncounter.state === 'MELEE_ATTACK') {
      this.inquisitorTimer -= delta;
      if (this.inquisitorTimer <= 0) {
        this.inquisitorWarningMesh.visible = false;
        if (distToPlayer <= 2.8) {
          if (this.playerStats.isDodging) {
            this.triggerPerfectDodge();
          } else {
            const parryWindow = 280 + this.inventory.getParryBonusMs();
            const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
            if (isParry) {
              this.audio.playSfx('parry');
              this.triggerHolyFlash(0.85);
              this.inquisitorEncounter.setState('RECOVERY');
              this.inquisitorTimer = 2.0;
              this.inquisitorEncounter.isBlocking = false;
              this.spawnFloatingText(this.playerGroup.position, '¡PARRY DE MAZO (+70ms)!', '#66ccff');
              this.spawnFloatingText(this.inquisitorGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
              return;
            }

            const dmg = this.calculateIncomingDamage(CatacombInquisitor.MELEE_DAMAGE, 7);
            this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
            this.audio.playMaceImpact?.();
            this.spawnFloatingText(this.playerGroup.position, `-${dmg} (MAZO ESPINADO)`, '#ff4444');
            this.updateHUD();

            if (this.playerStats.health <= 0) {
              this.handlePlayerDefeatAndRespawn();
              return;
            }
          }
        }

        this.inquisitorEncounter.setState('RECOVERY');
        this.inquisitorTimer = 0.8;
      }
    } else if (this.inquisitorEncounter.state === 'RECOVERY') {
      this.inquisitorTimer -= delta;
      if (this.inquisitorTimer <= 0) {
        this.inquisitorEncounter.isBlocking = true;
        this.inquisitorEncounter.setState('CHASE');
      }
    }
  }

  private updateCryptAmbush(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'crypts_interior') return;
    if (!this.cryptAmbushAwakened || this.cryptAmbushDead) return;
    if (!this.isGameplayActive()) return;

    const toPlayer = this.playerGroup.position.clone().sub(this.cryptAmbushSkeletonGroup.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
    this.cryptAmbushSkeletonGroup.rotation.y = THREE.MathUtils.lerp(this.cryptAmbushSkeletonGroup.rotation.y, targetAngle, 0.1);
    this.cryptAmbushSkeletonGroup.position.y = Math.sin(this.clock.elapsedTime * 2.8) * 0.05;

    if (dist > 2.2) {
      toPlayer.normalize();
      this.cryptAmbushSkeletonGroup.position.add(toPlayer.multiplyScalar(2.5 * delta));
    } else {
      if (this.cryptAmbushTimer > 0) {
        this.cryptAmbushTimer -= delta;
      } else {
        this.cryptAmbushTimer = 1.2;
        if (this.playerStats.isDodging) {
          this.triggerPerfectDodge();
        } else {
          const dmg = this.calculateIncomingDamage(18, 5);
          this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
          this.audio.playCombatHit(false);
          this.spawnFloatingText(this.playerGroup.position, `-${dmg} (CORTE DE SOMBRA)`, '#ff6666');
          this.updateHUD();

          if (this.playerStats.health <= 0) {
            this.handlePlayerDefeatAndRespawn();
          }
        }
      }
    }
  }

  private toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'isometric' ? 'third_person' : 'isometric';
    if (this.cameraMode === 'third_person') {
      this.cameraYaw = this.playerGroup.rotation.y;
      this.targetCameraYaw = this.playerGroup.rotation.y;
      this.currentCameraLook.copy(this.targetCameraLook);
    }
  }

  public toggleLockOn(): void {
    const btnLock = this.uiOverlay?.querySelector('#btn-toggle-lockon') as HTMLButtonElement | null;
    if (this.isLockOnActive) {
      this.isLockOnActive = false;
      this.lockedTargetGroup = undefined;
      // Preserve current camera orientation smoothly instead of snapping back to yaw 0!
      this.targetCameraYaw = this.cameraYaw;
      if (this.lockOnRingMesh) this.lockOnRingMesh.visible = false;
      if (btnLock) {
        btnLock.innerText = '🎯 [R] LOCK-ON: LIBRE';
        btnLock.style.borderColor = '#d4af37';
        btnLock.style.color = '#ffd700';
      }
      this.spawnFloatingText(this.playerGroup.position, '🎯 Cámara Libre Activada', '#cccccc');
      this.audio.playSfx('menu_select');
      return;
    }

    // Find closest active enemy or boss in current area
    const candidates: Array<{ group: THREE.Object3D; name: string }> = [];
    const area = this.dungeonAreaManager.currentArea;

    if (area === 'surface') {
      if (this.enemyState !== 'DEAD') candidates.push({ group: this.enemyGroup, name: 'Sabueso de Ceniza' });
      if (this.cultistState !== 'DEAD') candidates.push({ group: this.cultistGroup, name: 'Cultista del Incensario' });
      if (this.zealotState !== 'DEAD') candidates.push({ group: this.zealotGroup, name: 'Flagelante con Cadena' });
      if (this.morwennaState !== 'DEAD') candidates.push({ group: this.morwennaGroup, name: 'Madre Morwenna' });
      if (this.skeletonState !== 'DEAD') candidates.push({ group: this.skeletonGroup, name: 'Penitente de la Cripta' });
    } else if (area === 'crypts_interior') {
      if (!this.inquisitorEncounter.isDefeated) candidates.push({ group: this.inquisitorGroup, name: 'El Inquisidor Caído' });
      if (this.cryptAmbushAwakened && !this.cryptAmbushDead) candidates.push({ group: this.cryptAmbushSkeletonGroup, name: 'Penitente Emboscado' });
    } else if (area === 'black_willow_forest') {
      if (!this.rootProwlerEncounter.isDefeated) candidates.push({ group: this.rootProwlerGroup, name: 'Acechador de Raíces' });
    } else if (area === 'belltower_summit') {
      if (!this.crucibleGuardianEncounter.isDefeated) candidates.push({ group: this.crucibleGuardianGroup, name: 'Guardián del Crisol' });
    } else if (area === 'great_stone_bridge') {
      for (const guard of this.bridgeGuards) {
        if (!guard.isDead && !guard.fallingToAbyss) {
          candidates.push({ group: guard.group, name: 'Guardia del Puente' });
        }
      }
      if (!this.captainVaneEncounter.isDefeated) candidates.push({ group: this.captainVaneGroup, name: 'Capitán Áureo Vane' });
    } else if (area === 'londinium_citadel') {
      if (!this.rexMalphasEncounter.isDefeated) candidates.push({ group: this.rexMalphasGroup, name: 'Rex Malphas (Alaric)' });
    } else if (area === 'inverted_cathedral') {
      if (!this.astarothEncounter.isDefeated) candidates.push({ group: this.astarothGroup, name: 'Astaroth — Sol del Abismo' });
    }

    for (const actEnemy of this.actEnemies) {
      if (actEnemy.spec.area === area && actEnemy.state !== 'DEAD') {
        candidates.push({ group: actEnemy.group, name: actEnemy.spec.name });
      }
    }

    let best: { group: THREE.Object3D; name: string } | undefined;
    let bestDist = 28.0;
    for (const c of candidates) {
      const d = this.playerGroup.position.distanceTo(c.group.position);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }

    if (best) {
      this.isLockOnActive = true;
      this.lockedTargetGroup = best.group;
      if (this.lockOnRingMesh) {
        this.lockOnRingMesh.visible = true;
        this.lockOnRingMesh.position.set(best.group.position.x, best.group.position.y + 0.08, best.group.position.z);
      }
      if (btnLock) {
        btnLock.innerText = `🎯 [R] FIJADO: ${best.name.split(' ')[0].toUpperCase()}`;
        btnLock.style.borderColor = '#ff4444';
        btnLock.style.color = '#ffaaaa';
      }
      this.spawnFloatingText(best.group.position, `🎯 OBJETIVO FIJADO: ${best.name.toUpperCase()}`, '#ffd700');
      this.audio.playSfx('menu_select');
    } else {
      this.spawnFloatingText(this.playerGroup.position, '🎯 Ningún enemigo cercano para fijar', '#ffaa66');
    }
  }

  private updateLockOn(delta: number): void {
    if (!this.isLockOnActive || !this.lockedTargetGroup) {
      if (this.lockOnRingMesh) this.lockOnRingMesh.visible = false;
      return;
    }

    // Pulse and rotate targeting ring under the locked enemy/boss
    if (this.lockOnRingMesh) {
      this.lockOnRingMesh.visible = true;
      this.lockOnRingMesh.position.set(
        this.lockedTargetGroup.position.x,
        Math.max(0.06, this.lockedTargetGroup.position.y + 0.06),
        this.lockedTargetGroup.position.z
      );
      this.lockOnRingMesh.rotation.z += delta * 2.5;
      const pulse = 1.0 + Math.sin(this.clock.elapsedTime * 8) * 0.12;
      this.lockOnRingMesh.scale.set(pulse, pulse, 1);
    }

    // Disengage if player teleports to another zone (> 35m away)
    if (this.playerGroup.position.distanceTo(this.lockedTargetGroup.position) > 35) {
      this.toggleLockOn();
    }
  }

  private updateSectorCompassAndShalemGuide(delta: number): void {
    const area = this.dungeonAreaManager.currentArea;
    const pPos = this.playerGroup.position;
    const activeChapterBadge = this.activeCampaignObjective?.romanLabel || 'CAPÍTULO I';
    let placeName = 'ATRIO DE SAN JUDE';
    let guideLabel = '✦ Auxilia a los enfermos junto al atrio o sigue los faroles hacia el Viejo Roble';
    let shalemTargetPos: THREE.Vector3 | undefined;

    if (area === 'surface') {
      if (this.oakhavenNarrativePhase === 'FIRST_DAWN_EPILOGUE') {
        placeName = 'COLINA DEL VIEJO ROBLE · PRIMER AMANECER';
        guideLabel = '✦ Shalem descansa en paz bajo el Viejo Roble · 20/20 Capítulos Completos [N]';
        shalemTargetPos = new THREE.Vector3(9.5, 2.2, 4.5);
      } else if (pPos.x > 4.6 && pPos.z >= 0.4 && pPos.z <= 9.6) {
        placeName = 'COLINA DEL VIEJO ROBLE';
        guideLabel = !this.hasDeliveredBirdOnOakHill
          ? '✦ Acércate a Elowen [E] bajo las ramas del Viejo Roble'
          : '✦ Regresa por los peldaños de piedra hacia la Calle Mayor';
        shalemTargetPos = new THREE.Vector3(8.2, 2.15, 3.8);
      } else if (pPos.z >= 0.5) {
        placeName = 'ATRIO DE SAN JUDE';
        guideLabel = !this.hasDeliveredBirdOnOakHill
          ? '✦ Sigue la hilera de faroles al este del atrio para subir al Viejo Roble'
          : (!this.hasVisitedApothecary3D && this.oakhavenNarrativePhase === 'MIDNIGHT_SIEGE'
            ? '✦ Prepara un Bálsamo de la Doncella en el caldero de Elowen [B] junto al atrio'
            : '✦ Sigue las farolas de la Calle Mayor hacia la Plaza de la Gran Pira');
        shalemTargetPos = !this.hasDeliveredBirdOnOakHill
          ? new THREE.Vector3(4.2, 0.1, 4.8)
          : new THREE.Vector3(2.8, 0, 1.2);
      } else if (pPos.z > -23.5) {
        placeName = 'CALLE MAYOR Y PLAZA DE LA PIRA';
        guideLabel = this.morwennaState !== 'DEAD'
          ? '✦ Usa [R] para fijar objetivo y atento al destello rojo antes de esquivar [Espacio] o hacer Parry [L]'
          : '✦ Cruza la verja abierta del cementerio al fondo de la plaza';
        shalemTargetPos = new THREE.Vector3(3.2, 0, -6.5);
      } else {
        placeName = 'CEMENTERIO ANTIGUO DE OAKHAVEN';
        guideLabel = '✦ Sigue el sendero entre lápidas hasta la escalinata del Mausoleo [E]';
        shalemTargetPos = new THREE.Vector3(2.2, 0, -28.0);
      }
    } else if (area === 'crypts_interior') {
      placeName = 'CRIPTAS DE SAN JUDE';
      guideLabel = !this.inquisitorEncounter.isDefeated
        ? '✦ Avanza con cuidado sobre las losas de bronce y derrota al Inquisidor Caído'
        : '✦ Cruza el portal consagrado al fondo del altar hacia el Bosque del Sauce Negro [E]';
    } else if (area === 'black_willow_forest') {
      placeName = 'BOSQUE DEL SAUCE NEGRO';
      guideLabel = !this.rootProwlerEncounter.isDefeated
        ? '✦ El Acechador de Raíces teme al fuego; derrótalo y reclama el Colmillo en el altar [E]'
        : '✦ Asciende por el arco del sendero norte hacia el Campanario del Sur [E]';
    } else if (area === 'belltower_summit') {
      placeName = pPos.y > 0.4 ? 'TERRAZA DE LA CELDA DE SAL' : 'CAMPANARIO Y GRANERO QUEMADO';
      guideLabel = !this.hasInspectedBurnedBarn
        ? '✦ Examina la losa tiznada del granero [E] y luego sube por la escalera del muro oeste'
        : (!this.crucibleGuardianEncounter.isDefeated
          ? '✦ Lanza tu espada [T] al engranaje del Crisol para exponer al Guardián de Bronce'
          : '✦ Avanza tras el Gran Crisol para marchar hacia el Gran Puente de Piedra [E]');
    } else if (area === 'great_stone_bridge') {
      placeName = 'GRAN PUENTE DE PIEDRA';
      guideLabel = !this.hasFreedRefugees
        ? '✦ Empuja guardias por las barandillas rotas [K] y abre la carreta de Martín y Tobías [E]'
        : (!this.captainVaneEncounter.isDefeated
          ? '✦ Martín y Tobías distraen su frente; fija objetivo [R] y rompe su escudo con [K]'
          : '✦ Cruza el portón norte del viaducto hacia la Ciudadela de Londinium [E]');
    } else if (area === 'londinium_citadel') {
      placeName = `CIUDADELA DE LONDINIUM (${this.shatteredGuiltMirrors}/3 ESPEJOS)`;
      guideLabel = this.destroyedNarcoticBraziersCount < 3
        ? `✦ Rompe los braseros de incienso dorado [J/K] (${this.destroyedNarcoticBraziersCount}/3) para debilitar a Malphas`
        : (!this.hasClearedMirrorGallery
          ? `✦ Quiebra los Espejos de la Culpa [E] (${this.shatteredGuiltMirrors}/3) en la galería lateral`
          : (!this.rexMalphasEncounter.isDefeated
            ? '✦ Desata la Sinergia Tri-Héroe [E] frente al Trono Astral de Rex Malphas'
            : '✦ Acércate al Trono Astral [E] para descender a la Catedral Invertida'));
    } else if (area === 'inverted_cathedral') {
      placeName = 'LA CATEDRAL INVERTIDA';
      guideLabel = !this.hasForgedAlbaGris
        ? '✦ Salta por los peldaños suspendidos [Espacio] hasta el Altar de la Comunión [E]'
        : (!this.astarothEncounter.isDefeated
          ? '✦ Shalem León Abismal combate a tu lado · Asesta tajos con Alba Gris contra Astaroth'
          : '✦ Toca el Sol Purificado [E] para contemplar el Primer Amanecer en el Viejo Roble');
    }

    const sectorLabel = `❖ ${placeName} · ${activeChapterBadge}`;

    if (this.currentSubSectorLabel !== sectorLabel) {
      this.currentSubSectorLabel = sectorLabel;
      const nameEl = this.uiOverlay?.querySelector('#p3d-sector-name') as HTMLDivElement | null;
      if (nameEl) nameEl.innerText = sectorLabel;
    }
    const guideEl = this.uiOverlay?.querySelector('#p3d-shalem-guide') as HTMLDivElement | null;
    if (guideEl && guideEl.dataset.i18nRaw !== guideLabel) {
      guideEl.dataset.i18nRaw = guideLabel;
      guideEl.innerText = guideLabel;
    }

    // Diegetic Shalem Pathfinding on Surface: Shalem smoothly trots toward the active canonical guide point
    if (shalemTargetPos && this.shalemGroup && area === 'surface') {
      this.shalemGroup.position.lerp(shalemTargetPos, 1 - Math.exp(-2.2 * delta));
    }
  }

  // =========================================================================
  // MAIN LOOP & LOGIC
  // =========================================================================
  private animate = (): void => {
    if (!this.isRunning) return;

    const rawDelta = Math.min(this.clock.getDelta(), 0.1);
    this.pollAndDispatchGamepad(rawDelta);

    // Achievement unlock toast fade countdown (ticks even in calm moments)
    if (this.achievementToastTimer > 0) {
      this.achievementToastTimer = Math.max(0, this.achievementToastTimer - rawDelta);
      if (this.achievementToastTimer === 0 && this.achievementToastEl) {
        this.achievementToastEl.style.opacity = '0';
        this.achievementToastEl.style.transform = 'translateY(-8px)';
      }
    }

    // Freeze simulation cleanly while Gothic Pause Menu is open
    if (this.isPaused) {
      this.renderer.render(this.scene, this.camera);
      this.animationFrameId = requestAnimationFrame(this.animate);
      return;
    }

    this.chronicle.addPlayTime(rawDelta);
    const baseDelta = this.combatVfx ? this.combatVfx.consumeSimulationDelta(rawDelta) : rawDelta;
    const flowTick = this.combatFlow.tick(rawDelta);
    const playerDelta = baseDelta * flowTick.playerTimeScale;
    const delta = baseDelta * flowTick.worldTimeScale;

    this.updatePlayer(playerDelta);
    this.syncCombatFlowUI();
    this.updateMiniRadar();
    if (!this.isPlayerAttacking && this.attackCooldown <= 0 && !this.playerStats.isDodging && this.combatFlow.hasBufferedAttack) {
      const queued = this.combatFlow.popBufferedAttack();
      if (queued !== 'none') {
        this.executeAttack(queued === 'heavy');
      }
    }
    this.updateLockOn(delta);
    this.updateSectorCompassAndShalemGuide(delta);
    this.syncCampaignSequence(delta);
    this.syncDynamicSoundscape();
    if (this.hudCompactController.tick(delta)) {
      this.syncCompactHudUI();
    }
    this.updateEnemy(delta);
    this.updateCultist(delta);
    this.updateZealot(delta);
    this.updateSkeleton(delta);
    this.updateBossMorwenna(delta);
    this.updateFlameGeysers(delta);
    this.updateProjectiles(delta);
    this.updateDebris(delta);
    this.updateCauldron(delta);
    this.updateSpikeTraps(delta);
    this.updateInquisitor(delta);
    this.updateCryptAmbush(delta);
    this.updateRootProwler(delta);
    this.updateCrucibleGuardian(delta);
    this.updateBridgeGuardsAndAllies(delta);
    this.updateActSecondaryEnemies(delta);
    this.updateCaptainVane(delta);
    this.updateRexMalphas(delta);
    this.updateAstarothTitan(delta);
    this.updateProximityInteractions();
    this.updateCamera(delta);
    this.updateFlickeringLights(delta);
    this.updateEmbers(delta);
    this.updateFloatingTexts(delta);
    this.checkShalemProximity();
    this.updateBurnEffects(delta);
    this.combatVfx?.update(rawDelta);
    this.gothicArch.update(this.clock.elapsedTime, rawDelta);
    this.updateScreenPostFx(rawDelta);
    this.updateOfficial3DVisualStates();
    this.visualDesigns.update(delta, this.camera);
    this.modelLoader3D.update(delta);

    // Keep player ambient illumination light following the active hero across all 7 3D zones
    if (this.playerAmbientFollowLight) {
      this.playerAmbientFollowLight.position.set(
        this.playerGroup.position.x,
        this.playerGroup.position.y + 4.8,
        this.playerGroup.position.z + 1.5
      );
    }

    // Swing open cemetery gates smoothly if unlocked
    if (this.cemeteryGateOpen && this.cemeteryGateLeft && this.cemeteryGateRight) {
      this.cemeteryGateLeft.rotation.y = THREE.MathUtils.lerp(this.cemeteryGateLeft.rotation.y, -Math.PI * 0.45, 0.05);
      this.cemeteryGateRight.rotation.y = THREE.MathUtils.lerp(this.cemeteryGateRight.rotation.y, Math.PI * 0.45, 0.05);
    }

    if (this.wardBarrierMesh && this.wardBarrierMesh.visible) {
      this.wardBarrierMesh.rotation.y += delta * 2.5;
      this.wardBarrierMesh.rotation.x += delta * 1.5;
    }

    // Oscillate willow spores in Black Willow Forest
    if (this.willowSporesPoints && this.dungeonAreaManager.currentArea === 'black_willow_forest') {
      const posAttr = this.willowSporesPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const t = this.clock.elapsedTime;
      for (let i = 0; i < posAttr.count; i++) {
        const yOrig = posAttr.getY(i);
        posAttr.setY(i, yOrig + Math.sin(t * 1.5 + i) * 0.005);
      }
      posAttr.needsUpdate = true;
    }

    // Float & rotate willow relic over altar if still present
    if (this.willowRelicMeshGroup && this.willowRelicMeshGroup.visible) {
      this.willowRelicMeshGroup.rotation.y += delta * 1.2;
      this.willowRelicMeshGroup.position.y = 1.7 + Math.sin(this.clock.elapsedTime * 2.5) * 0.08;
    }

    // Acts II - V Atmospheric Props Animations
    if (this.willowBirdMesh && this.willowBirdMesh.visible && this.dungeonAreaManager.currentArea === 'belltower_summit') {
      this.willowBirdMesh.rotation.y += delta * 1.1;
      this.willowBirdMesh.position.y = 0.65 + Math.sin(this.clock.elapsedTime * 2.4) * 0.06;
    }
    if (this.crucibleSlagLight && !this.crucibleGuardianEncounter.isDefeated && this.dungeonAreaManager.currentArea === 'belltower_summit') {
      this.crucibleSlagLight.intensity = 3.8 + Math.sin(this.clock.elapsedTime * 7.5) * 0.6;
    }
    if (this.dawnGreyTearMesh && this.dawnGreyTearMesh.visible && this.dungeonAreaManager.currentArea === 'inverted_cathedral') {
      this.dawnGreyTearMesh.position.y = 1.4 + Math.sin(this.clock.elapsedTime * 3.0) * 0.12;
    }
    if (this.astarothCoronaMesh && this.dungeonAreaManager.currentArea === 'inverted_cathedral') {
      this.astarothCoronaMesh.rotation.z += delta * (this.astarothEncounter.isDefeated ? 0.2 : 1.4);
    }

    // Update Dagger Vortex if active
    if (this.isDaggerVortexActive && this.daggerVortexMeshGroup) {
      this.daggerVortexTimer -= delta;
      this.daggerVortexMeshGroup.visible = true;
      this.daggerVortexMeshGroup.position.copy(this.playerGroup.position);
      this.daggerVortexMeshGroup.rotation.y += delta * 18.0;

      if (this.daggerVortexTimer <= 0) {
        this.isDaggerVortexActive = false;
        this.daggerVortexMeshGroup.visible = false;
      }
    }

    // Dagger vortex cooldown tick
    if (this.daggerVortexCooldown > 0) {
      this.daggerVortexCooldown = Math.max(0, this.daggerVortexCooldown - delta);
    }

    this.renderer.render(this.scene, this.camera);
    this.animationFrameId = requestAnimationFrame(this.animate);
  };

  private updateBurnEffects(delta: number): void {
    if (this.activeBurnEffects.length === 0) return;

    for (let i = this.activeBurnEffects.length - 1; i >= 0; i--) {
      const burn = this.activeBurnEffects[i];
      burn.timer -= delta;
      if (burn.timer <= 0) {
        burn.timer = 0.5;
        burn.ticksLeft--;

        this.applyBurnTick(burn.targetId, burn.dmgPerTick);

        if (burn.ticksLeft <= 0) {
          this.activeBurnEffects.splice(i, 1);
        }
      }
    }
  }

  private applyBurnTick(targetId: string, dmg: number): void {
    if (targetId === 'hound' && this.enemyState !== 'DEAD') {
      this.enemyHealth = Math.max(0, this.enemyHealth - dmg);
      this.spawnFloatingText(this.enemyGroup.position, `🔥 -${dmg}`, '#ff7722');
      if (this.enemyHealth <= 0) {
        this.enemyState = 'DEAD';
        this.spawnFloatingText(this.enemyGroup.position, '¡PURIFICADO POR FUEGO! (+40 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.enemyGroup.position.y = -0.3;
        this.awardEnemyKillRewards('hound', false);
      }
      this.updateHUD();
    } else if (targetId === 'cultist' && this.cultistState !== 'DEAD') {
      this.cultistHealth = Math.max(0, this.cultistHealth - dmg);
      this.spawnFloatingText(this.cultistGroup.position, `🔥 -${dmg}`, '#ff7722');
      if (this.cultistHealth <= 0) {
        this.cultistState = 'DEAD';
        this.spawnFloatingText(this.cultistGroup.position, '¡CULTISTA CONSUMIDO! (+60 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.cultistGroup.position.y = -0.3;
        this.cultistCenserLight.intensity = 0;
        this.awardEnemyKillRewards('cultist', false);
      }
      this.updateHUD();
    } else if (targetId === 'zealot' && this.zealotState !== 'DEAD') {
      this.zealotHealth = Math.max(0, this.zealotHealth - dmg);
      this.spawnFloatingText(this.zealotGroup.position, `🔥 -${dmg}`, '#ff7722');
      if (this.zealotHealth <= 0) {
        this.zealotState = 'DEAD';
        this.spawnFloatingText(this.zealotGroup.position, '¡FLAGELANTE CONSUMIDO! (+80 EXP)', '#ffd700');
        this.audio.playFinisherSound(true);
        this.zealotGroup.position.y = -0.3;
        this.awardEnemyKillRewards('zealot', false);
      }
      this.updateHUD();
    } else if (targetId === 'skeleton' && this.skeletonState !== 'DEAD') {
      this.skeletonHealth = Math.max(0, this.skeletonHealth - dmg);
      this.spawnFloatingText(this.skeletonGroup.position, `🔥 -${dmg}`, '#ff7722');
      if (this.skeletonHealth <= 0) {
        this.skeletonState = 'DEAD';
        this.spawnFloatingText(this.skeletonGroup.position, '¡PENITENTE CALCINADO! (+100 EXP)', '#00e5ff');
        this.audio.playFinisherSound(true);
        this.skeletonGroup.position.y = -0.3;
        this.awardEnemyKillRewards('skeleton', false);
      }
      this.updateHUD();
    } else if (targetId === 'morwenna' && this.morwennaState !== 'DEAD' && this.morwennaState !== 'DORMANT') {
      const res = this.morwennaEncounter.takeDamage(dmg);
      this.morwennaHealth = res.currentHealth;
      this.spawnFloatingText(this.morwennaGroup.position, `🔥 -${dmg}`, '#ff7722');
      if (res.transitionedToPhase2) {
        this.triggerMorwennaPhase2();
      } else if (res.defeated) {
        this.handleMorwennaDefeat();
      }
      this.updateHUD();
    } else if (targetId === 'inquisitor' && !this.inquisitorEncounter.isDefeated) {
      const hitRes = this.inquisitorEncounter.takeDamage(dmg, false);
      this.spawnFloatingText(this.inquisitorGroup.position, `🔥 -${hitRes.actualDamage}`, '#ff7722');
      if (this.inquisitorHpBarFill) {
        this.inquisitorHpBarFill.style.width = `${Math.max(0, (this.inquisitorEncounter.health / this.inquisitorEncounter.maxHealth) * 100)}%`;
      }
      if (hitRes.defeated) {
        this.handleInquisitorDefeat();
      }
      this.updateHUD();
    } else if (targetId === 'crypt_ambush' && this.cryptAmbushAwakened && !this.cryptAmbushDead) {
      this.cryptAmbushHp = Math.max(0, this.cryptAmbushHp - dmg);
      this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, `🔥 -${dmg}`, '#ff7722');
      if (this.cryptAmbushHp <= 0) {
        this.cryptAmbushDead = true;
        this.cryptAmbushSkeletonGroup.position.y = -0.3;
        this.spawnFloatingText(this.cryptAmbushSkeletonGroup.position, '¡PENITENTE PURIFICADO! (+80 EXP)', '#00e5ff');
        this.awardEnemyKillRewards('crypt_ambush', false);
      }
      this.updateHUD();
    } else if (targetId === 'root_prowler' && !this.rootProwlerEncounter.isDefeated) {
      const hitRes = this.rootProwlerEncounter.takeDamage(dmg, true);
      this.spawnFloatingText(this.rootProwlerGroup.position, `🔥 -${hitRes.actualDamage} (FUEGO)`, '#ff7722');
      if (this.rootProwlerHpBarFill) {
        this.rootProwlerHpBarFill.style.width = `${Math.max(0, (this.rootProwlerEncounter.health / this.rootProwlerEncounter.maxHealth) * 100)}%`;
      }
      if (hitRes.defeated) {
        this.handleRootProwlerDefeat();
      }
      this.updateHUD();
    } else if (targetId === 'crucible_guardian' && !this.crucibleGuardianEncounter.isDefeated) {
      const hitRes = this.crucibleGuardianEncounter.takeDamage(dmg, false);
      this.spawnFloatingText(this.crucibleGuardianGroup.position, `🔥 -${hitRes.actualDamage}`, '#ff7722');
      if (hitRes.defeated) this.handleCrucibleGuardianDefeat();
      this.updateHUD();
    } else if (targetId === 'captain_vane' && !this.captainVaneEncounter.isDefeated) {
      const hitRes = this.captainVaneEncounter.takeDamage(dmg, false, true);
      this.spawnFloatingText(this.captainVaneGroup.position, `🔥 -${hitRes.actualDamage}`, '#ff7722');
      if (hitRes.defeated) this.handleCaptainVaneDefeat();
      this.updateHUD();
    } else if (targetId === 'rex_malphas' && !this.rexMalphasEncounter.isDefeated) {
      const hitRes = this.rexMalphasEncounter.takeDamage(dmg);
      this.spawnFloatingText(this.rexMalphasGroup.position, `🔥 -${hitRes.actualDamage}`, '#ff7722');
      if (hitRes.transitionedToPhase2) this.triggerRexMalphasPhase2();
      else if (hitRes.defeated) this.handleRexMalphasDefeat();
      this.updateHUD();
    } else if (targetId === 'astaroth' && !this.astarothEncounter.isDefeated) {
      const hitRes = this.astarothEncounter.takeDamage(dmg, false);
      this.spawnFloatingText(this.astarothGroup.position, `🔥 -${hitRes.actualDamage}`, '#ff7722');
      if (hitRes.defeated) this.handleAstarothDefeat();
      this.updateHUD();
    }
  }

  private updateScreenPostFx(delta: number): void {
    // 1. Damage vignette decay
    if (this.damageVignetteEl) {
      this.damageVignetteOpacity = Math.max(0, this.damageVignetteOpacity - delta * 1.8);
      this.damageVignetteEl.style.opacity = this.damageVignetteOpacity.toFixed(2);
    }

    // 2. Holy flash decay
    if (this.holyFlashEl) {
      this.holyFlashOpacity = Math.max(0, this.holyFlashOpacity - delta * 2.2);
      this.holyFlashEl.style.opacity = this.holyFlashOpacity.toFixed(2);
    }

    // 3. Low HP Agony Heartbeat (HP < 30%)
    if (this.playerStats.health > 0 && this.playerStats.health < this.playerStats.maxHealth * 0.3) {
      const now = performance.now() / 1000;
      if (now - this.lastHeartbeatTime > 1.1) {
        this.lastHeartbeatTime = now;
        this.audio.playHeartbeat?.();
        this.damageVignetteOpacity = Math.max(this.damageVignetteOpacity, 0.42);
      }
    }

    // 4. Camera Screen Trauma / Shake
    if (this.screenTrauma > 0) {
      this.screenTrauma = Math.max(0, this.screenTrauma - delta * 2.0);
      const shakeAmount = this.screenTrauma * this.screenTrauma * 0.16;
      this.camera.position.x += (Math.random() - 0.5) * shakeAmount;
      this.camera.position.y += (Math.random() - 0.5) * shakeAmount;
      this.camera.position.z += (Math.random() - 0.5) * shakeAmount;
    }
  }

  public triggerDamageVignette(severity = 0.8): void {
    this.damageVignetteOpacity = Math.max(this.damageVignetteOpacity, severity);
    this.triggerScreenShake(0.4);
  }

  public triggerHolyFlash(intensity = 0.9): void {
    this.holyFlashOpacity = Math.max(this.holyFlashOpacity, intensity);
    this.audio.playHolyFlash?.();
    if (this.playerGroup) {
      this.visualDesigns.spawnVfxBillboard(
        this.scene,
        this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.3, 0)),
        1.8,
        1.8,
        '/assets/vfx/fx_parry_spark.png',
        3,
        20
      );
    }
  }

  public triggerScreenShake(trauma = 0.5): void {
    this.screenTrauma = Math.min(1.0, this.screenTrauma + trauma);
  }

  private updatePlayer(delta: number): void {
    if (!this.isGameplayActive()) {
      this.playerVelocity.set(0, 0, 0);
      return;
    }

    // 1. Movement Inputs (WASD / Arrows + Analog USB/Bluetooth Gamepad Left Stick)
    let moveX = 0;
    let moveZ = 0;

    if (this.keys['w'] || this.keys['arrowup']) moveZ -= 1;
    if (this.keys['s'] || this.keys['arrowdown']) moveZ += 1;
    if (this.keys['a'] || this.keys['arrowleft']) moveX -= 1;
    if (this.keys['d'] || this.keys['arrowright']) moveX += 1;

    if (this.latestGamepadState && this.latestGamepadState.connected) {
      moveX = THREE.MathUtils.clamp(moveX + this.latestGamepadState.moveX, -1, 1);
      moveZ = THREE.MathUtils.clamp(moveZ + this.latestGamepadState.moveZ, -1, 1);
    }

    const inputDir = new THREE.Vector3(0, 0, 0);

    if (this.cameraMode === 'isometric') {
      inputDir.set(moveX, 0, moveZ);
    } else {
      // Third-person: movement is relative to horizontal camera orientation (preserves analog magnitude!)
      const camFwd = new THREE.Vector3(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
      const camRight = new THREE.Vector3(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
      if (Math.abs(moveZ) > 0.001) inputDir.addScaledVector(camFwd, -moveZ);
      if (Math.abs(moveX) > 0.001) inputDir.addScaledVector(camRight, moveX);
    }

    const inputMag = Math.min(1, inputDir.length());
    if (inputMag > 0.01 && !this.playerStats.isDodging) {
      inputDir.normalize();
      const speed = (this.playerStats.isArmed ? 4.8 : 5.6) * inputMag; // Smooth analog walk/run scaling
      this.playerVelocity.x = inputDir.x * speed;
      this.playerVelocity.z = inputDir.z * speed;

      // Target yaw with local forward = (0, 0, -1)
      let targetAngle = Math.atan2(-inputDir.x, -inputDir.z);
      if (this.isLockOnActive && this.lockedTargetGroup) {
        const toTarget = this.lockedTargetGroup.position.clone().sub(this.playerGroup.position);
        targetAngle = Math.atan2(-toTarget.x, -toTarget.z);
      }
      const currentAngle = this.playerGroup.rotation.y;
      // Shortest angular arc difference
      const angleDiff = Math.atan2(Math.sin(targetAngle - currentAngle), Math.cos(targetAngle - currentAngle));
      const turnAlpha = 1 - Math.exp(-14.0 * delta);
      this.playerGroup.rotation.y = currentAngle + angleDiff * turnAlpha;

      if (this.cameraMode === 'third_person' && !this.isLockOnActive) {
        this.targetCameraYaw = targetAngle;
      }

      // Running subtle body wobble
      this.playerBody.rotation.z = Math.sin(this.clock.elapsedTime * 12) * 0.08;
    } else if (!this.playerStats.isDodging) {
      // Frame-rate-independent deceleration
      const friction = Math.exp(-12.0 * delta);
      this.playerVelocity.x *= friction;
      this.playerVelocity.z *= friction;
      this.playerBody.rotation.z = 0;

      if (this.isLockOnActive && this.lockedTargetGroup) {
        const toTarget = this.lockedTargetGroup.position.clone().sub(this.playerGroup.position);
        const targetAngle = Math.atan2(-toTarget.x, -toTarget.z);
        const currentAngle = this.playerGroup.rotation.y;
        const angleDiff = Math.atan2(Math.sin(targetAngle - currentAngle), Math.cos(targetAngle - currentAngle));
        this.playerGroup.rotation.y = currentAngle + angleDiff * (1 - Math.exp(-14.0 * delta));
      }
    }

    // Apply movement & boundaries along the street (plus eastern expansion to Old Oak Hill on surface)
    this.playerGroup.position.x += this.playerVelocity.x * delta;
    this.playerGroup.position.z += this.playerVelocity.z * delta;

    const bounds = this.dungeonAreaManager.getBounds();
    const isOakHillCorridor =
      this.dungeonAreaManager.currentArea === 'surface' &&
      this.playerGroup.position.z >= 0.4 &&
      this.playerGroup.position.z <= 9.6;
    const effectiveMaxX = isOakHillCorridor ? 12.2 : bounds.maxX;
    this.playerGroup.position.x = THREE.MathUtils.clamp(this.playerGroup.position.x, bounds.minX, effectiveMaxX);
    this.playerGroup.position.z = THREE.MathUtils.clamp(this.playerGroup.position.z, bounds.minZ, bounds.maxZ);

    // Smooth Terrain Elevation (Colina del Viejo Roble +2.2m & steps)
    const targetGroundY = this.getTerrainHeightAt(this.playerGroup.position.x, this.playerGroup.position.z);
    this.playerGroup.position.y = THREE.MathUtils.lerp(
      this.playerGroup.position.y,
      targetGroundY,
      1 - Math.exp(-16.0 * delta)
    );

    // Auto-trigger Chapter III Midnight Siege only if marching far north toward the Great Pyre Plaza (z <= -11.5),
    // so exploring San Jude Atrium, Padre Cedric, and Elowen's Cauldron never triggers Chapter III prematurely!
    if (
      this.dungeonAreaManager.currentArea === 'surface' &&
      this.oakhavenNarrativePhase === 'DAWN_CALM' &&
      this.playerGroup.position.z <= -11.5
    ) {
      this.triggerOakhavenMidnightSiege();
    }

    // Update OpenLara Hierarchical Articulated 3D Rigs (Lower-Body Stride + Upper-Body Combat Layer)
    const planarSpeed = Math.hypot(this.playerVelocity.x, this.playerVelocity.z);
    const isMovingNow = planarSpeed > 0.25;
    const rigInput = {
      delta,
      elapsedTime: this.clock.elapsedTime,
      planarSpeed,
      isMoving: isMovingNow,
      isDodging: this.playerStats.isDodging,
      isGuarding: this.playerStats.isGuarding,
      isAttacking: this.isPlayerAttacking,
      isHeavyAttack: this.attackCooldown > 0.3,
      isArmed: this.playerStats.isArmed,
      isDefeated: this.isPlayerDefeated,
      windSway: this.dungeonAreaManager.currentArea === 'great_stone_bridge' ? 1.0 : 0,
      comboStep: this.currentComboStep3D || 1
    };
    if (this.thomasRig) this.thomasRig.update(rigInput);
    if (this.khaterineRig) this.khaterineRig.update(rigInput);

    // Timers
    if (this.dodgeTimer > 0) this.dodgeTimer -= delta;
    if (this.attackCooldown > 0) this.attackCooldown -= delta;
    if (this.attackBuffTimer > 0) {
      this.attackBuffTimer -= delta;
      if (this.attackBuffTimer <= 0) {
        this.attackBuffMultiplier = 1.0;
        this.spawnFloatingText(this.playerGroup.position, '⚔ Óleo Consagrado disipado', '#c5b4db');
      }
    }
  }

  // =========================================================================
  // ENEMY 1: ASH PROWLER AI (PATROL, ALERT, CHASE, COMBAT)
  // =========================================================================
  private updateEnemy(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'surface') return;
    if (this.enemyState === 'DEAD') return;
    if (!this.isGameplayActive()) return;

    const toPlayer = this.playerGroup.position.clone().sub(this.enemyGroup.position);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    // 1. PATROL STATE
    if (this.enemyState === 'PATROL') {
      this.enemyWarningMesh.visible = false;
      const targetWaypoint = this.enemyWaypoints[this.enemyCurrentWaypointIndex];
      const toWaypoint = targetWaypoint.clone().sub(this.enemyGroup.position);
      toWaypoint.y = 0;
      const distToWaypoint = toWaypoint.length();

      // Check player detection (Sight cone & proximity)
      // Sanctuary safe zone: player position z >= 2.0 is the peaceful shrine area
      if (distToPlayer <= 5.8 && this.playerGroup.position.z < 2.0) {
        this.enemyState = 'ALERT';
        this.enemyTimer = 0.55;
        this.enemyWarningMesh.visible = true;
        this.audio.playSfx('warning');
        this.spawnFloatingText(this.enemyGroup.position, '⚠️ ¡SABUESO EN ALERTA!', '#ff9933');
        return;
      }

      if (distToWaypoint <= 0.4) {
        this.enemyCurrentWaypointIndex = (this.enemyCurrentWaypointIndex + 1) % this.enemyWaypoints.length;
      } else {
        toWaypoint.normalize();
        this.enemyGroup.position.add(toWaypoint.multiplyScalar(1.5 * delta));
        const targetAngle = Math.atan2(toWaypoint.x, toWaypoint.z);
        this.enemyGroup.rotation.y = THREE.MathUtils.lerp(this.enemyGroup.rotation.y, targetAngle, 0.1);
      }
    } else if (this.enemyState === 'ALERT') {
      this.enemyTimer -= delta;
      this.enemyWarningMesh.rotation.y += delta * 6;
      if (distToPlayer > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        this.enemyGroup.rotation.y = THREE.MathUtils.lerp(this.enemyGroup.rotation.y, targetAngle, 0.15);
      }

      if (distToPlayer > 9.0) {
        this.enemyState = 'RETURNING';
        this.enemyWarningMesh.visible = false;
        return;
      }

      if (this.enemyTimer <= 0) {
        this.enemyState = 'CHASE';
        this.enemyWarningMesh.visible = false;
      }
    } else if (this.enemyState === 'CHASE') {
      this.enemyWarningMesh.visible = false;

      // Orient toward player
      if (distToPlayer > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        this.enemyGroup.rotation.y = THREE.MathUtils.lerp(this.enemyGroup.rotation.y, targetAngle, 0.12);
      }

      if (distToPlayer > 10.5 || this.playerGroup.position.z >= 2.0) {
        this.enemyState = 'RETURNING';
        return;
      }

      if (distToPlayer > 2.0) {
        toPlayer.normalize();
        this.enemyGroup.position.add(toPlayer.multiplyScalar(2.7 * delta));
        this.enemyGroup.position.z = THREE.MathUtils.clamp(this.enemyGroup.position.z, -12, 1.2);
      } else {
        // Start telegraphed wind-up before attacking!
        this.enemyState = 'WINDUP';
        this.enemyTimer = 0.48; // 480ms wind-up window
        this.enemyWarningMesh.visible = true;
        this.audio.playSfx('warning');
      }
    } else if (this.enemyState === 'RETURNING') {
      this.enemyWarningMesh.visible = false;
      const targetWaypoint = this.enemyWaypoints[this.enemyCurrentWaypointIndex];
      const toWaypoint = targetWaypoint.clone().sub(this.enemyGroup.position);
      toWaypoint.y = 0;
      const distToWaypoint = toWaypoint.length();

      if (distToPlayer <= 5.0) {
        this.enemyState = 'ALERT';
        this.enemyTimer = 0.4;
        this.enemyWarningMesh.visible = true;
        return;
      }

      if (distToWaypoint <= 0.6) {
        this.enemyState = 'PATROL';
      } else {
        toWaypoint.normalize();
        this.enemyGroup.position.add(toWaypoint.multiplyScalar(1.8 * delta));
        const targetAngle = Math.atan2(toWaypoint.x, toWaypoint.z);
        this.enemyGroup.rotation.y = THREE.MathUtils.lerp(this.enemyGroup.rotation.y, targetAngle, 0.1);
      }
    } else if (this.enemyState === 'WINDUP') {
      this.enemyTimer -= delta;
      this.enemyWarningMesh.rotation.y += delta * 6;
      this.enemyWarningMesh.visible = Math.floor(this.clock.elapsedTime * 16) % 2 === 0;

      if (this.enemyTimer <= 0) {
        this.enemyState = 'ATTACK';
        this.enemyWarningMesh.visible = false;
        this.executeEnemyHit();
      }
    } else if (this.enemyState === 'RECOVERY') {
      this.enemyTimer -= delta;
      if (this.enemyTimer <= 0) {
        this.enemyState = 'CHASE';
      }
    } else if (this.enemyState === 'STUNNED') {
      this.enemyTimer -= delta;
      this.enemyGroup.rotation.z = Math.sin(this.clock.elapsedTime * 20) * 0.15;
      if (this.enemyTimer <= 0) {
        this.enemyGroup.rotation.z = 0;
        this.enemyState = 'RECOVERY';
        this.enemyTimer = 0.4;
      }
    }
  }

  private executeEnemyHit(): void {
    const dist = this.playerGroup.position.distanceTo(this.enemyGroup.position);

    if (dist <= 2.6) {
      // Check for Perfect Parry with relic window bonus!
      const parryWindow = 280 + this.inventory.getParryBonusMs();
      const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
      if (isParry) {
        this.audio.playSfx('parry');
        this.triggerHolyFlash(0.85);
        this.enemyState = 'STUNNED';
        this.enemyTimer = 1.6;
        const msg = this.inventory.getParryBonusMs() > 0 ? '¡PARRY SAGRADO (+70ms)!' : '¡PARRY PERFECTO!';
        this.spawnFloatingText(this.playerGroup.position, msg, '#77aaff');
        return;
      }

      // Check for Player Dodge
      if (this.playerStats.isDodging) {
        this.spawnFloatingText(this.playerGroup.position, '¡ESQUIVADO!', '#88ffaa');
        this.enemyState = 'RECOVERY';
        this.enemyTimer = 0.5;
        return;
      }

      // Damage Player with ward mitigation
      const dmg = this.calculateIncomingDamage(18, 4);
      this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
      this.audio.playCombatHit(false);
      this.spawnFloatingText(this.playerGroup.position, `-${dmg}`, '#ff4444');
      this.updateHUD();

      // Revive if fallen (H16 central policy)
      if (this.playerStats.health <= 0) {
        this.handlePlayerDefeatAndRespawn();
      }
    }

    this.enemyState = 'RECOVERY';
    this.enemyTimer = 0.45;
  }

  // =========================================================================
  // ENEMY 2: CENSER BEARER CULTIST AI (PATROL, ALERT, CHASE, COMBAT)
  // =========================================================================
  private updateCultist(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'surface') return;
    if (this.cultistState === 'DEAD') return;
    if (!this.isGameplayActive()) return;

    // Swing censer animation and bobbing
    if (this.cultistCenserMesh) {
      this.cultistCenserMesh.rotation.z = Math.sin(this.clock.elapsedTime * 4.0) * 0.4;
      this.cultistCenserMesh.rotation.x = Math.cos(this.clock.elapsedTime * 3.2) * 0.2;
    }
    if (this.cultistCenserLight) {
      this.cultistCenserLight.intensity = 2.2 + Math.sin(this.clock.elapsedTime * 10) * 0.8;
    }

    const toPlayer = this.playerGroup.position.clone().sub(this.cultistGroup.position);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    if (this.cultistState === 'PATROL') {
      this.cultistWarningMesh.visible = false;
      const targetWaypoint = this.cultistWaypoints[this.cultistCurrentWaypointIndex];
      const toWaypoint = targetWaypoint.clone().sub(this.cultistGroup.position);
      toWaypoint.y = 0;
      const distToWaypoint = toWaypoint.length();

      // Check player detection
      if (distToPlayer <= 6.2) {
        this.cultistState = 'ALERT';
        this.cultistTimer = 0.6;
        this.cultistWarningMesh.visible = true;
        this.audio.playSfx('warning');
        this.spawnFloatingText(this.cultistGroup.position, '⚠️ ¡CULTISTA DEL INCENSARIO ALERTA!', '#ffd700');
        return;
      }

      if (distToWaypoint <= 0.4) {
        this.cultistCurrentWaypointIndex = (this.cultistCurrentWaypointIndex + 1) % this.cultistWaypoints.length;
      } else {
        toWaypoint.normalize();
        this.cultistGroup.position.add(toWaypoint.multiplyScalar(1.2 * delta));
        const targetAngle = Math.atan2(toWaypoint.x, toWaypoint.z);
        this.cultistGroup.rotation.y = THREE.MathUtils.lerp(this.cultistGroup.rotation.y, targetAngle, 0.08);
      }
    } else if (this.cultistState === 'ALERT') {
      this.cultistTimer -= delta;
      this.cultistWarningMesh.rotation.y += delta * 7;
      if (distToPlayer > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        this.cultistGroup.rotation.y = THREE.MathUtils.lerp(this.cultistGroup.rotation.y, targetAngle, 0.12);
      }

      if (distToPlayer > 10.0) {
        this.cultistState = 'RETURNING';
        this.cultistWarningMesh.visible = false;
        return;
      }

      if (this.cultistTimer <= 0) {
        this.cultistState = 'CHASE';
        this.cultistWarningMesh.visible = false;
      }
    } else if (this.cultistState === 'CHASE') {
      this.cultistWarningMesh.visible = false;

      if (distToPlayer > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        this.cultistGroup.rotation.y = THREE.MathUtils.lerp(this.cultistGroup.rotation.y, targetAngle, 0.1);
      }

      if (distToPlayer > 11.5) {
        this.cultistState = 'RETURNING';
        return;
      }

      if (distToPlayer > 2.4) {
        toPlayer.normalize();
        this.cultistGroup.position.add(toPlayer.multiplyScalar(2.2 * delta));
        this.cultistGroup.position.z = THREE.MathUtils.clamp(this.cultistGroup.position.z, -19, -4);
      } else {
        // Telegraph Censer swing strike!
        this.cultistState = 'WINDUP';
        this.cultistTimer = 0.52;
        this.cultistWarningMesh.visible = true;
        this.audio.playSfx('warning');
      }
    } else if (this.cultistState === 'RETURNING') {
      this.cultistWarningMesh.visible = false;
      const targetWaypoint = this.cultistWaypoints[this.cultistCurrentWaypointIndex];
      const toWaypoint = targetWaypoint.clone().sub(this.cultistGroup.position);
      toWaypoint.y = 0;
      const distToWaypoint = toWaypoint.length();

      if (distToPlayer <= 5.5) {
        this.cultistState = 'ALERT';
        this.cultistTimer = 0.45;
        this.cultistWarningMesh.visible = true;
        return;
      }

      if (distToWaypoint <= 0.6) {
        this.cultistState = 'PATROL';
      } else {
        toWaypoint.normalize();
        this.cultistGroup.position.add(toWaypoint.multiplyScalar(1.5 * delta));
        const targetAngle = Math.atan2(toWaypoint.x, toWaypoint.z);
        this.cultistGroup.rotation.y = THREE.MathUtils.lerp(this.cultistGroup.rotation.y, targetAngle, 0.08);
      }
    } else if (this.cultistState === 'WINDUP') {
      this.cultistTimer -= delta;
      this.cultistWarningMesh.rotation.y += delta * 8;
      this.cultistWarningMesh.visible = Math.floor(this.clock.elapsedTime * 18) % 2 === 0;

      if (this.cultistTimer <= 0) {
        this.cultistState = 'ATTACK';
        this.cultistWarningMesh.visible = false;
        this.executeCultistAttack();
      }
    } else if (this.cultistState === 'RECOVERY') {
      this.cultistTimer -= delta;
      if (this.cultistTimer <= 0) {
        this.cultistState = 'CHASE';
      }
    } else if (this.cultistState === 'STUNNED') {
      this.cultistTimer -= delta;
      this.cultistGroup.rotation.z = Math.sin(this.clock.elapsedTime * 22) * 0.12;
      if (this.cultistTimer <= 0) {
        this.cultistGroup.rotation.z = 0;
        this.cultistState = 'RECOVERY';
        this.cultistTimer = 0.4;
      }
    }
  }

  private executeCultistAttack(): void {
    const dist = this.playerGroup.position.distanceTo(this.cultistGroup.position);

    if (dist <= 2.8) {
      // Check Parry with relic window bonus!
      const parryWindow = 280 + this.inventory.getParryBonusMs();
      const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
      if (isParry) {
        this.audio.playSfx('parry');
        this.triggerHolyFlash(0.85);
        this.cultistState = 'STUNNED';
        this.cultistTimer = 1.8 * this.getStaggerMultiplier();
        const msg = this.inventory.getParryBonusMs() > 0 ? '¡PARRY SAGRADO (+70ms)!' : '¡PARRY PERFECTO!';
        this.spawnFloatingText(this.playerGroup.position, msg, '#77aaff');
        this.spawnFloatingText(this.cultistGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
        return;
      }

      // Check Dodge
      if (this.playerStats.isDodging) {
        this.spawnFloatingText(this.playerGroup.position, '¡ESQUIVADO!', '#88ffaa');
        this.cultistState = 'RECOVERY';
        this.cultistTimer = 0.5;
        return;
      }

      // Impact damage (Censer blunt hit + smoke)
      const dmg = this.calculateIncomingDamage(16, 4);
      this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
      this.audio.playCombatHit(false);
      this.spawnFloatingText(this.playerGroup.position, `-${dmg} (GOLPE DE INCENSARIO)`, '#ff9944');
      this.updateHUD();

      // Revive if fallen (H16 central policy)
      if (this.playerStats.health <= 0) {
        this.handlePlayerDefeatAndRespawn();
      }
    }

    this.cultistState = 'RECOVERY';
    this.cultistTimer = 0.55;
  }

  // =========================================================================
  // ENEMY 3: CHAIN ZEALOT FLAGELLANT AI (PATROL, ALERT, CHASE, FLAGELLUM COMBAT)
  // =========================================================================
  private updateZealot(delta: number): void {
    if (this.dungeonAreaManager.currentArea !== 'surface') return;
    if (this.zealotState === 'DEAD') return;
    if (!this.isGameplayActive()) return;

    // Chain & Flail ball swinging physics
    if (this.zealotChainGroup) {
      this.zealotChainGroup.rotation.z = Math.sin(this.clock.elapsedTime * 5.0) * 0.45;
      this.zealotChainGroup.rotation.x = Math.cos(this.clock.elapsedTime * 4.2) * 0.25;
    }

    const toPlayer = this.playerGroup.position.clone().sub(this.zealotGroup.position);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();

    if (this.zealotState === 'PATROL') {
      this.zealotWarningMesh.visible = false;
      const targetWaypoint = this.zealotWaypoints[this.zealotCurrentWaypointIndex];
      const toWaypoint = targetWaypoint.clone().sub(this.zealotGroup.position);
      toWaypoint.y = 0;
      const distToWaypoint = toWaypoint.length();

      // Check player detection within 6.5m
      if (distToPlayer <= 6.5) {
        this.zealotState = 'ALERT';
        this.zealotTimer = 0.55;
        this.zealotWarningMesh.visible = true;
        this.audio.playSfx('warning');
        this.spawnFloatingText(this.zealotGroup.position, '⚠️ ¡FLAGELANTE ALERTA! (LATIGAZO)', '#ff3344');
        return;
      }

      if (distToWaypoint <= 0.45) {
        this.zealotCurrentWaypointIndex = (this.zealotCurrentWaypointIndex + 1) % this.zealotWaypoints.length;
      } else {
        toWaypoint.normalize();
        this.zealotGroup.position.add(toWaypoint.multiplyScalar(1.3 * delta));
        const targetAngle = Math.atan2(toWaypoint.x, toWaypoint.z);
        this.zealotGroup.rotation.y = THREE.MathUtils.lerp(this.zealotGroup.rotation.y, targetAngle, 0.08);
      }
    } else if (this.zealotState === 'ALERT') {
      this.zealotTimer -= delta;
      this.zealotWarningMesh.rotation.y += delta * 8;
      if (distToPlayer > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        this.zealotGroup.rotation.y = THREE.MathUtils.lerp(this.zealotGroup.rotation.y, targetAngle, 0.14);
      }

      if (distToPlayer > 11.0) {
        this.zealotState = 'RETURNING';
        this.zealotWarningMesh.visible = false;
        return;
      }

      if (this.zealotTimer <= 0) {
        this.zealotState = 'CHASE';
        this.zealotWarningMesh.visible = false;
      }
    } else if (this.zealotState === 'CHASE') {
      this.zealotWarningMesh.visible = false;

      if (distToPlayer > 0.1) {
        const targetAngle = Math.atan2(toPlayer.x, toPlayer.z);
        this.zealotGroup.rotation.y = THREE.MathUtils.lerp(this.zealotGroup.rotation.y, targetAngle, 0.12);
      }

      if (distToPlayer > 12.0) {
        this.zealotState = 'RETURNING';
        return;
      }

      // Chain whip range is 3.8m!
      if (distToPlayer > 3.8) {
        toPlayer.normalize();
        this.zealotGroup.position.add(toPlayer.multiplyScalar(2.4 * delta));
        this.zealotGroup.position.z = THREE.MathUtils.clamp(this.zealotGroup.position.z, -22, -10);
      } else {
        // Prepare telegraphed chain sweep
        this.zealotState = 'WINDUP';
        this.zealotTimer = 0.58;
        this.zealotWarningMesh.visible = true;
        this.audio.playSfx('warning');
      }
    } else if (this.zealotState === 'RETURNING') {
      this.zealotWarningMesh.visible = false;
      const targetWaypoint = this.zealotWaypoints[this.zealotCurrentWaypointIndex];
      const toWaypoint = targetWaypoint.clone().sub(this.zealotGroup.position);
      toWaypoint.y = 0;
      const distToWaypoint = toWaypoint.length();

      if (distToPlayer <= 5.8) {
        this.zealotState = 'ALERT';
        this.zealotTimer = 0.45;
        this.zealotWarningMesh.visible = true;
        return;
      }

      if (distToWaypoint <= 0.6) {
        this.zealotState = 'PATROL';
      } else {
        toWaypoint.normalize();
        this.zealotGroup.position.add(toWaypoint.multiplyScalar(1.6 * delta));
        const targetAngle = Math.atan2(toWaypoint.x, toWaypoint.z);
        this.zealotGroup.rotation.y = THREE.MathUtils.lerp(this.zealotGroup.rotation.y, targetAngle, 0.08);
      }
    } else if (this.zealotState === 'WINDUP') {
      this.zealotTimer -= delta;
      this.zealotWarningMesh.rotation.y += delta * 9;
      this.zealotWarningMesh.visible = Math.floor(this.clock.elapsedTime * 20) % 2 === 0;

      // Spin chain above head
      if (this.zealotChainGroup) {
        this.zealotChainGroup.rotation.y += delta * 15;
      }

      if (this.zealotTimer <= 0) {
        this.zealotState = 'ATTACK';
        this.zealotWarningMesh.visible = false;
        this.executeZealotAttack();
      }
    } else if (this.zealotState === 'RECOVERY') {
      this.zealotTimer -= delta;
      if (this.zealotTimer <= 0) {
        this.zealotState = 'CHASE';
      }
    } else if (this.zealotState === 'STUNNED') {
      this.zealotTimer -= delta;
      this.zealotGroup.rotation.z = Math.sin(this.clock.elapsedTime * 24) * 0.15;
      if (this.zealotTimer <= 0) {
        this.zealotGroup.rotation.z = 0;
        this.zealotState = 'RECOVERY';
        this.zealotTimer = 0.45;
      }
    }
  }

  private executeZealotAttack(): void {
    const dist = this.playerGroup.position.distanceTo(this.zealotGroup.position);

    // Wide sweeping range: 4.2m!
    if (dist <= 4.2) {
      // Check Parry with relic bonus
      const parryWindow = 280 + this.inventory.getParryBonusMs();
      const isParry = this.playerStats.isGuarding && (performance.now() - this.lastGuardTime) <= parryWindow;
      if (isParry) {
        this.audio.playSfx('parry');
        this.triggerHolyFlash(0.85);
        this.zealotState = 'STUNNED';
        this.zealotTimer = 2.0 * this.getStaggerMultiplier(); // Stunned window for Finisher
        const msg = this.inventory.getParryBonusMs() > 0 ? '¡PARRY DE CADENA SAGRADO (+70ms)!' : '¡PARRY DE CADENA!';
        this.spawnFloatingText(this.playerGroup.position, msg, '#77aaff');
        this.spawnFloatingText(this.zealotGroup.position, '⚡ ¡ATURDIDO! [E] ¡REMATAR!', '#ffd700');
        return;
      }

      // Check Dodge
      if (this.playerStats.isDodging) {
        this.spawnFloatingText(this.playerGroup.position, '¡LATIGAZO ESQUIVADO!', '#88ffaa');
        this.zealotState = 'RECOVERY';
        this.zealotTimer = 0.6;
        return;
      }

      // Impact damage (Heavy chain swipe)
      const dmg = this.calculateIncomingDamage(20, 6);
      this.playerStats.health = Math.max(0, this.playerStats.health - dmg);
      this.audio.playCombatHit(true);
      this.spawnFloatingText(this.playerGroup.position, `-${dmg} (BARRIDO DE CADENA)`, '#ff3344');
      this.updateHUD();

      // Revive if fallen (H16 central policy)
      if (this.playerStats.health <= 0) {
        this.handlePlayerDefeatAndRespawn();
      }
    }

    this.zealotState = 'RECOVERY';
    this.zealotTimer = 0.65;
  }

  // =========================================================================
  // INVENTORY & RELICS MANAGEMENT
  // =========================================================================
  public toggleInventoryModal(): void {
    this.isInventoryOpen = !this.isInventoryOpen;
    if (!this.inventoryModalEl) return;

    if (this.isInventoryOpen) {
      this.releaseAllInputs();
      this.inventoryModalEl.style.display = 'block';
      this.renderInventoryItems();
      this.audio.playSfx('menu_select');
    } else {
      this.inventoryModalEl.style.display = 'none';
      this.audio.playSfx('menu_select');
    }
  }

  public useQuickConsumable(): void {
    const balm = this.inventory.getItem('maiden_balm') || this.inventory.getItem('balm_health');
    if (balm && balm.quantity > 0) {
      this.useInventoryItem(balm.id);
      return;
    }

    const rosary = this.inventory.getItem('saint_jude_rosary') || this.inventory.getItem('holy_water_posture');
    if (rosary && rosary.quantity > 0) {
      this.useInventoryItem(rosary.id);
      return;
    }

    const ash = this.inventory.getItem('consecrated_ash') || this.inventory.getItem('consecrated_oil_damage');
    if (ash && ash.quantity > 0) {
      this.useInventoryItem(ash.id);
      return;
    }

    this.spawnFloatingText(this.playerGroup.position, '¡No te quedan consumibles en la bolsa!', '#ff8888');
    this.audio.playSfx('warning');
  }

  public useInventoryItem(itemId: string): void {
    const item = this.inventory.getItem(itemId);
    if (!item || item.quantity <= 0) return;

    const result = this.inventory.useItem(itemId);
    if (result.success) {
      this.audio.playSfx('menu_select');
      if (result.effectType === 'heal_health') {
        const heal = result.effectValue || 35;
        this.playerStats.health = Math.min(this.playerStats.maxHealth, this.playerStats.health + heal);
        this.spawnFloatingText(this.playerGroup.position, `🌿 +${heal} SALUD RESTAURADA`, '#88ffaa');
      } else if (result.effectType === 'restore_posture') {
        this.playerStats.posture = this.playerStats.maxPosture;
        this.spawnFloatingText(this.playerGroup.position, `💧 POSTURA RESTAURADA AL 100%`, '#66ccff');
      } else if (result.effectType === 'buff_attack') {
        this.attackBuffMultiplier = 1.35;
        this.attackBuffTimer = result.durationSeconds || 15;
        this.spawnFloatingText(this.playerGroup.position, `⚔ DAÑO +35% (${this.attackBuffTimer}s) ⚔`, '#ffd700');
      }
      this.updateHUD();
      this.renderInventoryItems();
    } else {
      this.spawnFloatingText(this.playerGroup.position, result.message, '#ffaa66');
    }
  }

  public toggleRelic(relicId: string): void {
    const item = this.inventory.getItem(relicId);
    const result = this.inventory.toggleEquipRelic(relicId);
    this.audio.playSfx('menu_select');
    const relicName = item?.name || 'Reliquia';
    if (result.isEquipped) {
      this.spawnFloatingText(this.playerGroup.position, `✦ RELIQUIA EQUIPADA: ${relicName} ✦`, '#ffd700');
    } else {
      this.spawnFloatingText(this.playerGroup.position, `✦ Reliquia desequipada: ${relicName} ✦`, '#c5b4db');
    }
    this.renderInventoryItems();
  }

  private renderInventoryItems(): void {
    if (!this.inventoryModalEl) return;

    const statusEl = this.inventoryModalEl.querySelector('#p3d-inv-status') as HTMLDivElement;
    const gridEl = this.inventoryModalEl.querySelector('#p3d-inv-grid') as HTMLDivElement;

    if (statusEl) {
      const equippedCount = this.inventory.getEquippedRelicsCount();
      const maxSlots = this.inventory.getMaxRelicSlots();
      const parryMs = this.inventory.getParryBonusMs();
      const dodgeRedPct = Math.round(this.inventory.getDodgeCostReduction() * 100);
      statusEl.innerHTML = `✦ Ranuras de Reliquia: <span style="color:#ffd700; font-weight:bold;">${equippedCount}/${maxSlots}</span> | Bono de Parry: <span style="color:#66ccff; font-weight:bold;">+${parryMs}ms</span> | Reducción de Fatiga: <span style="color:#a3ffc7; font-weight:bold;">${dodgeRedPct}%</span>`;
    }

    if (gridEl) {
      gridEl.innerHTML = '';
      const items = this.inventory.getAllItems();

      items.forEach(item => {
        const card = document.createElement('div');
        const isRelic = item.category === 'relic';
        card.style.background = isRelic ? 'rgba(32, 22, 54, 0.85)' : 'rgba(20, 28, 24, 0.85)';
        card.style.border = `1px solid ${isRelic ? (item.isEquipped ? '#ffd700' : '#6a4c8a') : '#3d785a'}`;
        card.style.borderRadius = '4px';
        card.style.padding = '6px';
        card.style.display = 'flex';
        card.style.flexDirection = 'column';
        card.style.justifyContent = 'space-between';

        const topRow = document.createElement('div');
        topRow.style.display = 'flex';
        topRow.style.alignItems = 'center';
        topRow.style.gap = '6px';
        topRow.style.marginBottom = '4px';

        const iconEl = document.createElement('span');
        const iconMap: Record<string, string> = {
          maiden_balm: '/assets/icons/icon_maiden_balm.png',
          saint_jude_rosary: '/assets/icons/icon_jude_rosary.png',
          consecrated_ash: '/assets/icons/icon_consecrated_ash.png',
          dusk_balm: '/assets/icons/icon_dusk_balm.png',
          holy_water: '/assets/icons/icon_holy_water.png',
          holy_fire_flask: '/assets/icons/icon_holy_fire_flask.png',
          oakhaven_crypt_key: '/assets/icons/icon_crypt_key.png',
          relic_oakhaven_cross: '/assets/icons/icon_oakhaven_cross.png',
          relic_willow_feather: '/assets/icons/icon_black_willow_feather.png',
          relic_willow_fang: '/assets/icons/icon_willow_fang_daggers.png',
          item_willow_bird: '/assets/icons/icon_carved_willow_bird.png',
          willow_bird: '/assets/icons/icon_carved_willow_bird.png',
          relic_willow_bird: '/assets/icons/icon_carved_willow_bird.png',
          inquisition_seal: '/assets/icons/icon_inquisition_seal.png',
          prophecy_tablet: '/assets/icons/icon_prophecy_tablet.png',
          herb_silverleaf: '/assets/icons/icon_herb_silverleaf.png',
          essence_black_willow: '/assets/icons/icon_essence_willow_blood.png',
          arrow_fire: '/assets/icons/icon_arrow_fire.png',
          arrow_silver: '/assets/icons/icon_arrow_silver.png'
        };

        if (iconMap[item.id]) {
          iconEl.innerHTML = `<img src="${resolvePublicAssetUrl(iconMap[item.id])}" style="width: 20px; height: 20px; image-rendering: pixelated; vertical-align: middle; border-radius: 2px;" alt="${item.name}" />`;
        } else {
          iconEl.innerText = item.icon;
          iconEl.style.fontSize = '14px';
        }

        const nameEl = document.createElement('div');
        nameEl.style.fontSize = '8px';
        nameEl.style.fontWeight = 'bold';
        nameEl.style.color = isRelic ? '#ffd700' : '#a3ffc7';
        nameEl.innerText = isRelic ? item.name : `${item.name} (x${item.quantity})`;

        topRow.appendChild(iconEl);
        topRow.appendChild(nameEl);

        const descEl = document.createElement('div');
        descEl.style.fontSize = '7px';
        descEl.style.color = '#dcd0ea';
        descEl.style.lineHeight = '1.25';
        descEl.style.marginBottom = '6px';
        descEl.innerText = item.description;

        const actionBtn = document.createElement('button');
        actionBtn.style.width = '100%';
        actionBtn.style.padding = '3px 0';
        actionBtn.style.borderRadius = '3px';
        actionBtn.style.fontSize = '7.5px';
        actionBtn.style.fontWeight = 'bold';
        actionBtn.style.cursor = 'pointer';

        if (isRelic) {
          if (item.isEquipped) {
            actionBtn.innerText = '✦ EQUIPADA [DESEQUIPAR]';
            actionBtn.style.background = '#3d2e0a';
            actionBtn.style.color = '#ffd700';
            actionBtn.style.border = '1px solid #ffd700';
          } else {
            actionBtn.innerText = 'EQUIPAR RELIQUIA';
            actionBtn.style.background = '#281a38';
            actionBtn.style.color = '#d8c4eb';
            actionBtn.style.border = '1px solid #5a3d78';
          }
          actionBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.toggleRelic(item.id);
          });
        } else if (item.category === 'material') {
          actionBtn.innerText = '⚗️ IR AL CALDERO [B]';
          actionBtn.style.background = '#152b1e';
          actionBtn.style.color = '#7dffb3';
          actionBtn.style.border = '1px solid #2ecc71';
          actionBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.toggleInventoryModal();
            this.toggleAlchemyModal();
          });
        } else {
          actionBtn.innerText = item.quantity > 0 ? 'USAR CONSUMIBLE' : 'AGOTADO';
          actionBtn.style.background = item.quantity > 0 ? '#1b3b28' : '#2b1a1a';
          actionBtn.style.color = item.quantity > 0 ? '#a3ffc7' : '#888';
          actionBtn.style.border = `1px solid ${item.quantity > 0 ? '#27ae60' : '#444'}`;
          actionBtn.disabled = item.quantity <= 0;
          actionBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.useInventoryItem(item.id);
          });
        }

        card.appendChild(topRow);
        card.appendChild(descEl);
        card.appendChild(actionBtn);
        gridEl.appendChild(card);
      });
    }
  }

  // =========================================================================
  // PROGRESSION & SKILL TREE MANAGEMENT
  // =========================================================================
  public toggleSkillTreeModal(): void {
    this.isSkillTreeOpen = !this.isSkillTreeOpen;
    if (!this.skillTreeModalEl) return;

    if (this.isSkillTreeOpen) {
      this.releaseAllInputs();
      this.skillTreeModalEl.style.display = 'block';
      this.renderSkillTreeItems();
      this.audio.playSfx('menu_select');
    } else {
      this.skillTreeModalEl.style.display = 'none';
      this.audio.playSfx('menu_select');
    }
  }

  public unlockSkillFromTree(skillId: string): void {
    const result = this.progression.unlockSkill(skillId);
    if (result.success) {
      this.audio.playSfx('parry');
      this.spawnFloatingText(this.playerGroup.position, `🌟 ¡${result.skill?.name.toUpperCase()} CONSAGRADA!`, '#ffd700');

      // If Thomas unlocked Iron Will, increase Max Health
      if (skillId === 'thomas_iron_will') {
        const bonus = this.progression.getMaxHealthBonus('thomas');
        this.playerStats.maxHealth = 100 + bonus;
        this.playerStats.health = Math.min(this.playerStats.maxHealth, this.playerStats.health + bonus);
      }

      this.updateHUD();
      this.renderSkillTreeItems();
    } else {
      this.audio.playSfx('warning');
      this.spawnFloatingText(this.playerGroup.position, result.message, '#ff6666');
    }
  }

  private renderSkillTreeItems(): void {
    if (!this.skillTreeModalEl) return;

    const statusEl = this.skillTreeModalEl.querySelector('#p3d-skills-status') as HTMLDivElement;
    const thomasGrid = this.skillTreeModalEl.querySelector('#p3d-skills-thomas-grid') as HTMLDivElement;
    const khaterineGrid = this.skillTreeModalEl.querySelector('#p3d-skills-khaterine-grid') as HTMLDivElement;

    const allSkills = this.progression.getSkills();
    const unlockedCount = allSkills.filter(s => s.isUnlocked).length;
    const exp = this.progression.getExp();

    if (statusEl) {
      statusEl.innerHTML = `✦ EXP Disponible: <span style="color:#ffd700; font-weight:bold;">${exp} EXP</span> | Bendiciones Consagradas: <span style="color:#a3ffc7; font-weight:bold;">${unlockedCount}/${allSkills.length}</span> | EXP Total: <span style="color:#66ccff;">${this.progression.getTotalExpEarned()} EXP</span>`;
    }

    const renderCard = (skill: typeof allSkills[0]) => {
      const card = document.createElement('div');
      card.style.background = skill.isUnlocked ? 'rgba(32, 48, 30, 0.9)' : 'rgba(25, 18, 38, 0.85)';
      card.style.border = `1px solid ${skill.isUnlocked ? '#ffd700' : '#5a3d78'}`;
      card.style.borderRadius = '4px';
      card.style.padding = '6px';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '3px';

      const topRow = document.createElement('div');
      topRow.style.display = 'flex';
      topRow.style.justifyContent = 'space-between';
      topRow.style.alignItems = 'center';

      const title = document.createElement('div');
      title.style.fontSize = '8px';
      title.style.fontWeight = 'bold';
      title.style.color = skill.isUnlocked ? '#ffd700' : '#dcd0ea';
      title.style.display = 'flex';
      title.style.alignItems = 'center';
      title.style.gap = '5px';

      const skillIconMap: Record<string, string> = {
        thomas_shield_strike: '/assets/icons/icon_skill_shield_slam.png',
        thomas_blade_mastery: '/assets/icons/icon_skill_holy_edge.png',
        thomas_iron_will: '/assets/icons/icon_skill_unyielding.png',
        khaterine_piercing_arrow: '/assets/icons/icon_skill_piercing_arrow.png',
        khaterine_shadow_step: '/assets/icons/icon_skill_spectral_step.png',
        khaterine_abyssal_ward: '/assets/icons/icon_skill_willow_sanctuary.png'
      };

      if (skillIconMap[skill.id]) {
        title.innerHTML = `<img src="${resolvePublicAssetUrl(skillIconMap[skill.id])}" style="width: 16px; height: 16px; image-rendering: pixelated; border-radius: 2px;" alt="${skill.name}" /> <span>${skill.name}</span>`;
      } else {
        title.innerText = `${skill.icon} ${skill.name}`;
      }

      const costBadge = document.createElement('span');
      costBadge.style.fontSize = '7px';
      costBadge.style.fontFamily = 'monospace';
      costBadge.style.fontWeight = 'bold';
      costBadge.style.color = skill.isUnlocked ? '#88ffaa' : (exp >= skill.cost ? '#ffd700' : '#ff8888');
      costBadge.innerText = skill.isUnlocked ? '✦ CONSAGRADA' : `${skill.cost} EXP`;

      topRow.appendChild(title);
      topRow.appendChild(costBadge);

      const desc = document.createElement('div');
      desc.style.fontSize = '7px';
      desc.style.color = '#c5b4db';
      desc.style.lineHeight = '1.25';
      desc.innerText = skill.description;

      const btn = document.createElement('button');
      btn.style.width = '100%';
      btn.style.padding = '3px 0';
      btn.style.borderRadius = '3px';
      btn.style.fontSize = '7.5px';
      btn.style.fontWeight = 'bold';
      btn.style.marginTop = '2px';
      btn.style.cursor = skill.isUnlocked ? 'default' : 'pointer';

      if (skill.isUnlocked) {
        btn.innerText = '✓ ACTIVA';
        btn.style.background = '#27ae60';
        btn.style.color = '#fff';
        btn.style.border = '1px solid #2ecc71';
        btn.disabled = true;
      } else {
        const canAfford = exp >= skill.cost;
        const parentOk = !skill.requiredSkillId || this.progression.isSkillUnlocked(skill.requiredSkillId);
        if (!parentOk) {
          btn.innerText = '🔒 BLOQUEADA (Requiere previa)';
          btn.style.background = '#2a1a1a';
          btn.style.color = '#888';
          btn.style.border = '1px solid #444';
          btn.disabled = true;
        } else if (!canAfford) {
          btn.innerText = `EXP INSUFICIENTE (${skill.cost} EXP)`;
          btn.style.background = '#2a1420';
          btn.style.color = '#ff9999';
          btn.style.border = '1px solid #662233';
          btn.disabled = true;
        } else {
          btn.innerText = `⚡ CONSAGRAR (${skill.cost} EXP)`;
          btn.style.background = '#4a2d75';
          btn.style.color = '#ffd700';
          btn.style.border = '1px solid #ffd700';
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.unlockSkillFromTree(skill.id);
          });
        }
      }

      card.appendChild(topRow);
      card.appendChild(desc);
      card.appendChild(btn);
      return card;
    };

    if (thomasGrid) {
      thomasGrid.innerHTML = '';
      const thomasSkills = this.progression.getSkillsForHero('thomas');
      thomasSkills.forEach(s => thomasGrid.appendChild(renderCard(s)));
    }

    if (khaterineGrid) {
      khaterineGrid.innerHTML = '';
      const khaterineSkills = this.progression.getSkillsForHero('khaterine');
      khaterineSkills.forEach(s => khaterineGrid.appendChild(renderCard(s)));
    }
  }

  // =========================================================================
  // ALCHEMY & APOTHECARY MODAL & CRAFTING
  // =========================================================================
  public toggleAlchemyModal(): void {
    this.isAlchemyOpen = !this.isAlchemyOpen;
    if (!this.alchemyModalEl) return;

    if (this.isAlchemyOpen) {
      this.hasVisitedApothecary3D = true;
      this.unlockAndAdvanceCanonChapter(4);
      this.releaseAllInputs();
      this.alchemyModalEl.style.display = 'block';
      this.renderAlchemyModal();
      this.audio.playSfx('menu_select');
    } else {
      this.alchemyModalEl.style.display = 'none';
      this.audio.playSfx('menu_select');
    }
  }

  public renderAlchemyModal(): void {
    if (!this.alchemyModalEl) return;

    const statusEl = this.alchemyModalEl.querySelector('#p3d-alchemy-status') as HTMLDivElement;
    const gridEl = this.alchemyModalEl.querySelector('#p3d-alchemy-grid') as HTMLDivElement;
    const materialsEl = this.alchemyModalEl.querySelector('#p3d-alchemy-materials') as HTMLDivElement;

    if (statusEl) {
      const exp = this.progression.getExp();
      statusEl.innerHTML = `✦ EXP Disponible: <span style="color:#ffd700; font-weight:bold;">${exp} EXP</span> | ⚗️ Fuego del Caldero: <span style="color:#2ecc71; font-weight:bold;">VIVO</span> | Héroe: <span style="color:#e6b8ff; font-weight:bold;">${this.activeHero.toUpperCase()}</span>`;
    }

    // Render Recipes
    if (gridEl) {
      gridEl.innerHTML = '';
      const recipes = this.alchemyPot.getRecipes();

      recipes.forEach((recipe) => {
        const canCraftInfo = this.alchemyPot.canCraft(recipe.id, this.inventory);
        const card = document.createElement('div');
        card.style.cssText = `
          background: rgba(20, 32, 25, 0.85);
          border: 1px solid ${canCraftInfo.canCraft ? '#2ecc71' : '#3d4d42'};
          border-radius: 5px;
          padding: 8px 10px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 6px;
        `;

        // Ingredients summary HTML
        const ingredientsHtml = recipe.ingredients.map(ing => {
          const item = this.inventory.getItem(ing.itemId);
          const currentQty = item ? item.quantity : 0;
          const hasEnough = currentQty >= ing.quantity;
          const color = hasEnough ? '#2ecc71' : '#ff7777';
          const icon = hasEnough ? '✓' : '✗';
          return `<span style="color: ${color}; margin-right: 6px;">${ing.icon} ${ing.name}: ${currentQty}/${ing.quantity} ${icon}</span>`;
        }).join('');

        card.innerHTML = `
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
              <span style="font-size: 8.5px; font-weight: bold; color: #a3ffc7;">${recipe.outputItem.icon || '⚗️'} ${recipe.name}</span>
              <span style="font-family: monospace; font-size: 7px; color: #ffd700; font-weight: bold;">+${recipe.expReward} EXP</span>
            </div>
            <div style="font-size: 7.5px; color: #b8c9be; line-height: 1.35; margin-bottom: 4px;">
              ${recipe.description}
            </div>
            <div style="font-family: monospace; font-size: 7px; line-height: 1.3;">
              ${ingredientsHtml}
            </div>
          </div>
          <div style="display: flex; justify-content: flex-end; margin-top: 4px;">
            <button class="btn-synthesize" data-recipe-id="${recipe.id}" ${canCraftInfo.canCraft ? '' : 'disabled'} style="
              background: ${canCraftInfo.canCraft ? '#1b4d2e' : '#1a241d'};
              color: ${canCraftInfo.canCraft ? '#7dffb3' : '#66776c'};
              border: 1px solid ${canCraftInfo.canCraft ? '#2ecc71' : '#334438'};
              border-radius: 3px;
              padding: 3px 9px;
              font-family: monospace;
              font-size: 7.5px;
              font-weight: bold;
              cursor: ${canCraftInfo.canCraft ? 'pointer' : 'not-allowed'};
              transition: all 0.15s ease;
            ">
              ⚗️ SINTETIZAR
            </button>
          </div>
        `;

        gridEl.appendChild(card);
      });

      // Bind synthesize buttons
      const buttons = gridEl.querySelectorAll('.btn-synthesize');
      buttons.forEach(btn => {
        btn.addEventListener('click', (e) => {
          const recipeId = (e.currentTarget as HTMLElement).getAttribute('data-recipe-id');
          if (recipeId) {
            this.synthesizeAlchemyRecipe(recipeId);
          }
        });
      });
    }

    // Render Materials Drawer
    if (materialsEl) {
      const materials = this.inventory.getMaterials();
      if (materials.length === 0) {
        materialsEl.innerHTML = '<span style="color: #889988; font-style: italic;">No tienes materiales en la bolsa. Derrota enemigos o destruye barriles para recolectar ingredientes.</span>';
      } else {
        materialsEl.innerHTML = materials.map(m => `
          <div style="background: rgba(14, 24, 18, 0.7); border: 1px solid #2a4734; border-radius: 3px; padding: 2px 6px; display: inline-flex; align-items: center; gap: 4px;">
            <span style="font-size: 8px;">${m.icon}</span>
            <span style="font-size: 7px; color: #d0e6d6;">${m.name}</span>
            <span style="font-size: 7px; font-weight: bold; color: #ffd700;">x${m.quantity}</span>
          </div>
        `).join('');
      }
    }
  }

  public synthesizeAlchemyRecipe(recipeId: string): void {
    const result = this.alchemyPot.craft(recipeId, this.inventory);
    if (result.success && result.craftedItem) {
      this.audio.playSfx('menu_select');
      const exp = result.expGained || 15;
      this.progression.addExp(exp);

      this.spawnFloatingText(
        this.playerGroup.position,
        `⚗️ ¡${result.craftedItem.name.toUpperCase()} SINTETIZADO! (+${exp} EXP)`,
        '#2ecc71'
      );

      // Light flash on cauldron
      if (this.cauldronLight) {
        this.cauldronLight.intensity = 4.5;
        setTimeout(() => { if (this.cauldronLight) this.cauldronLight.intensity = 1.8; }, 350);
      }

      this.updateHUD();
      this.renderAlchemyModal();
      if (this.isInventoryOpen) {
        this.renderInventoryItems();
      }
    } else {
      this.audio.playSfx('warning');
      this.spawnFloatingText(this.playerGroup.position, result.message, '#ff6666');
    }
  }

  // =========================================================================
  // CANONICAL 20-CHAPTER COMPENDIUM & SCENARIO FAST TRAVEL
  // =========================================================================
  public toggleCompendiumModal(): void {
    this.isCompendiumOpen = !this.isCompendiumOpen;
    if (!this.compendiumModalEl) return;

    if (this.isCompendiumOpen) {
      this.releaseAllInputs();
      this.compendiumModalEl.style.display = 'block';
      const activeChapter = this.canonChapterManager.getChapter(this.currentCanonChapterId);
      const actToShow = activeChapter ? activeChapter.act : 1;

      const tabs = this.compendiumModalEl.querySelectorAll('.p3d-act-tab') as NodeListOf<HTMLButtonElement>;
      tabs.forEach(t => {
        const tAct = parseInt(t.getAttribute('data-act') || '1', 10);
        if (tAct === actToShow) {
          t.style.background = '#3b2812';
          t.style.color = '#ffd7aa';
          t.style.borderColor = '#d49a37';
        } else {
          t.style.background = '#1a162b';
          t.style.color = '#dcd0ea';
          t.style.borderColor = '#5a3d78';
        }
      });

      this.renderCompendiumModal(actToShow);
      this.audio.playSfx('menu_select');
    } else {
      this.compendiumModalEl.style.display = 'none';
      this.audio.playSfx('menu_select');
    }
  }

  public renderCompendiumModal(selectedAct: number = 1): void {
    if (!this.compendiumModalEl) return;

    const progressEl = this.compendiumModalEl.querySelector('#p3d-compendium-progress') as HTMLDivElement;
    const listEl = this.compendiumModalEl.querySelector('#p3d-compendium-list') as HTMLDivElement;

    if (progressEl) {
      const unlockedCount = this.canonChapterManager.getUnlockedCount();
      const pct = this.canonChapterManager.getProgressPercentage();
      const currentCap = this.canonChapterManager.getChapter(this.currentCanonChapterId);
      const currentLabel = currentCap ? `Cap. ${currentCap.romanNumber}` : 'Cap. I';
      progressEl.innerHTML = `✦ Progreso Canónico: <span style="color:#ffd700; font-weight:bold;">${unlockedCount} / 20 Capítulos (${pct}%)</span> | Capítulo Activo: <span style="color:#88eeff; font-weight:bold;">${currentLabel}</span> | Vista: <span style="color:#e6b8ff; font-weight:bold;">Acto ${selectedAct}</span>`;
    }

    if (listEl) {
      listEl.innerHTML = '';
      const chapters = this.canonChapterManager.getChaptersForAct(selectedAct);

      chapters.forEach(chapter => {
        const isUnlocked = this.canonChapterManager.isChapterUnlocked(chapter.id);
        const isCurrent = chapter.id === this.currentCanonChapterId;
        const card = document.createElement('div');
        card.style.cssText = `
          background: ${isCurrent ? 'rgba(34, 22, 54, 0.96)' : 'rgba(22, 14, 34, 0.92)'};
          border: 1.5px solid ${isCurrent ? '#88eeff' : isUnlocked ? '#d4af37' : '#4a3d5e'};
          border-radius: 5px;
          padding: 8px 12px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        `;

        const topRow = `
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 8.5px; font-weight: bold; color: ${isCurrent ? '#88eeff' : isUnlocked ? '#ffd700' : '#888'};">
              ${isCurrent ? '★' : '✦'} CAPÍTULO ${chapter.romanNumber}: ${chapter.title.toUpperCase()}
            </span>
            <span style="font-family: monospace; font-size: 7px; color: ${isCurrent ? '#88eeff' : isUnlocked ? '#a3ffc7' : '#ff8888'}; font-weight: bold;">
              ${isCurrent ? '★ ESCENARIO ACTUAL' : isUnlocked ? '✓ DESBLOQUEADO' : '🔒 POR DESCUBRIR'}
            </span>
          </div>
        `;

        const locationRow = `
          <div style="font-size: 7px; color: #ffaa55; font-family: monospace;">
            📍 ${chapter.location}
          </div>
        `;

        const summaryRow = `
          <div style="font-size: 7.5px; color: #dcd0ea; font-style: italic; line-height: 1.35;">
            «${chapter.summary}»
          </div>
        `;

        const charactersRow = `
          <div style="font-size: 7px; color: #b8a6cc; font-family: monospace;">
            👥 Personajes: ${chapter.keyCharacters.join(', ')}
            ${chapter.bossOrEncounter ? ` | ⚔️ Encuentro: <span style="color:#ff8888;">${chapter.bossOrEncounter}</span>` : ''}
            ${chapter.relicReward ? ` | 🎁 Recompensa: <span style="color:#ffd700;">${chapter.relicReward}</span>` : ''}
          </div>
        `;

        const travelBtn = `
          <div style="display: flex; justify-content: flex-end; margin-top: 3px;">
            <button class="btn-travel-canon" data-chapter-id="${chapter.id}" style="
              background: #2b1d3d;
              color: #ffd700;
              border: 1px solid #d4af37;
              border-radius: 3px;
              padding: 3px 9px;
              font-family: monospace;
              font-size: 7.5px;
              font-weight: bold;
              cursor: pointer;
              transition: all 0.15s ease;
            ">
              🚀 VIAJAR A ESTE ESCENARIO 3D
            </button>
          </div>
        `;

        card.innerHTML = topRow + locationRow + summaryRow + charactersRow + travelBtn;
        listEl.appendChild(card);
      });

      // Bind Fast Travel Buttons
      const travelBtns = listEl.querySelectorAll('.btn-travel-canon') as NodeListOf<HTMLButtonElement>;
      travelBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          const capId = parseInt((e.currentTarget as HTMLButtonElement).getAttribute('data-chapter-id') || '1', 10);
          this.fastTravelToChapter(capId);
        });
      });
    }
  }

  public fastTravelToChapter(chapterId: number): void {
    const chapter = this.canonChapterManager.getChapter(chapterId);
    if (!chapter) return;

    this.canonChapterManager.unlockChapter(chapterId);
    this.currentCanonChapterId = chapterId;
    if (this.isCompendiumOpen) {
      this.toggleCompendiumModal();
    }

    if (chapter.targetAreaKey === 'inverted_cathedral') {
      this.transitionToArea('inverted_cathedral');
    } else if (chapter.targetAreaKey === 'londinium_citadel') {
      this.transitionToArea('londinium_citadel');
    } else if (chapter.targetAreaKey === 'great_stone_bridge') {
      this.transitionToArea('great_stone_bridge');
    } else if (chapter.targetAreaKey === 'belltower_summit') {
      this.transitionToArea('belltower_summit');
    } else if (chapter.targetAreaKey === 'black_willow_forest') {
      this.transitionToArea('black_willow_forest');
    } else if (chapter.targetAreaKey === 'crypts_interior') {
      this.transitionToArea('crypts_interior');
    } else {
      this.transitionToArea('surface');
      setTimeout(() => {
        this.setPlayerPosition(0, 0, chapterId === 5 ? -7 : 4);
      }, 420);
    }

    setTimeout(() => {
      this.setDialogueToast(
        `Capítulo ${chapter.romanNumber}: ${chapter.title}`,
        `«${chapter.summary}»`,
        '/assets/icons/icon_black_willow_feather.png',
        '#ffd700'
      );
    }, 440);
  }

  // =========================================================================
  // PLAYER DEFEAT & RESPAWN (H16 CENTRALIZED POLICY)
  // =========================================================================
  private handlePlayerDefeatAndRespawn(): void {
    this.isPlayerDefeated = false;
    this.dungeonAreaManager.exitToSurface();
    [
      this.inquisitorHpBarContainer,
      this.rootProwlerHpBarContainer,
      this.crucibleHpBarContainer,
      this.vaneHpBarContainer,
      this.malphasHpBarContainer,
      this.astarothHpBarContainer
    ].forEach(hud => {
      if (hud) hud.style.display = 'none';
    });
    const activeId = this.party.getActiveHeroId();
    const bonusHp = this.progression && (activeId === 'thomas' || activeId === 'khaterine')
      ? this.progression.getMaxHealthBonus(activeId as HeroType)
      : 0;
    this.party.reviveHeroAtCheckpoint(activeId, bonusHp);
    this.playerGroup.position.set(0, 0, 4);
    this.playerVelocity.set(0, 0, 0);
    this.playerGroup.rotation.y = 0;
    this.cameraYaw = 0;
    this.targetCameraYaw = 0;
    this.currentCameraLook.set(0, 1.35, 4);
    if (this.cameraMode === 'isometric') {
      this.targetCameraPos.set(0, 7.2, 12.8);
    } else {
      this.targetCameraPos.set(0, 2.4, 8.0);
    }
    this.camera.position.copy(this.targetCameraPos);
    this.camera.lookAt(this.currentCameraLook);
    this.releaseAllInputs();
    this.spawnFloatingText(this.playerGroup.position, '✝ BENDICIÓN: RESUCITADO EN EL SANTUARIO ✝', '#ffd700');
    this.audio.playSfx('menu_select');
    this.updateHUD();
  }

  // =========================================================================
  // SANCTUARY SAVE & RESTORATION (H02 & H03 RESOLVED)
  // =========================================================================
  public executeSanctuarySave(): void {
    const distToCedric = this.playerGroup.position.distanceTo(this.cedricGroup.position);
    const isAtSanctuary = distToCedric < 6.5;

    if (isAtSanctuary) {
      // Full shrine restoration for the party
      this.party.restoreFullSanctuary((id) =>
        this.progression && (id === 'thomas' || id === 'khaterine')
          ? this.progression.getMaxHealthBonus(id as HeroType)
          : 0
      );

      // Pulse sanctuary cross light
      if (this.sanctuaryCrossLight) {
        this.sanctuaryCrossLight.intensity = 5.0;
        setTimeout(() => {
          if (this.sanctuaryCrossLight) this.sanctuaryCrossLight.intensity = 1.8;
        }, 1200);
      }

      this.audio.playSfx('parry');
      this.spawnFloatingText(this.playerGroup.position, '💾 ¡SANTUARIO CONSAGRADO! Partida Guardada & Salud Restaurada', '#ffd700');

      this.setDialogueToast(
        'Padre Cedric',
        '«Que la gracia de San Jude guarde tu alma, hijo mío. Tu devoción ha quedado consagrada en este altar sagrado.»',
        '/assets/concepts/concept_cedric.png',
        '#ffd700'
      );
    } else {
      this.audio.playSfx('menu_select');
      this.spawnFloatingText(this.playerGroup.position, '💾 Partida Guardada en Punto de Control', '#a3ffc7');
    }

    const activeId = (this.party.getActiveHeroId() === 'khaterine' ? 'khaterine' : 'thomas') as 'thomas' | 'khaterine';
    const heroesState = {
      thomas: {
        health: this.party.getHero('thomas').health,
        posture: this.party.getHero('thomas').posture,
        isArmed: this.party.getHero('thomas').isArmed,
        available: true
      },
      khaterine: {
        health: this.party.getHero('khaterine').health,
        posture: this.party.getHero('khaterine').posture,
        isArmed: this.party.getHero('khaterine').isArmed,
        available: true
      }
    };

    GameSaveManager.saveGame({
      activeHero: activeId,
      heroes: heroesState,
      health: this.playerStats.health,
      maxHealth: this.playerStats.maxHealth,
      posture: this.playerStats.posture,
      maxPosture: this.playerStats.maxPosture,
      inventory: this.inventory.toJSON(),
      progression: this.progression.toJSON(),
      sanctuaryVisited: isAtSanctuary,
      world: {
        morwennaDefeated: this.morwennaState === 'DEAD',
        morwennaPhase2: this.morwennaPhase === 2,
        cemeteryGateOpen: this.cemeteryGateOpen,
        checkpoint: { x: this.playerGroup.position.x, y: this.playerGroup.position.y, z: this.playerGroup.position.z },
        destroyedPropIds: this.destructibles.filter((p: DestructibleProp3D) => p.isDestroyed).map((p: DestructibleProp3D) => p.id),
        unlockedChapterIds: this.canonChapterManager
          .getAllChapters()
          .filter(c => this.canonChapterManager.isChapterUnlocked(c.id))
          .map(c => c.id),
        currentChapterId: this.currentCanonChapterId
      }
    });

    // Synchronize 3D progress seamlessly with 2D SessionStateStore & TitleScene Continue checkpoint
    const syncedWeapons = ['short_sword'];
    if (this.morwennaState === 'DEAD') syncedWeapons.push('lamento_oakhaven');
    if (this.hasForgedAlbaGris) syncedWeapons.push('alba_gris');
    CrossModeSaveBridge.syncProgressFrom3D({
      area: this.dungeonAreaManager.currentArea,
      narrativePhase: this.oakhavenNarrativePhase,
      leaderId: activeId,
      currentChapterId: this.currentCanonChapterId,
      unlockedWeaponIds: syncedWeapons,
      activeArrowType: this.arsenalManager.getSelectedArrowType()
    });

    this.updateHUD();
  }

  public getActiveCampaignObjective(): CampaignObjective3D | undefined {
    return this.activeCampaignObjective;
  }

  private loadSavedSanctuaryState(): void {
    const save = GameSaveManager.loadGame();
    if (!save) return;

    try {
      if (save.progression) {
        this.progression = Progression.fromJSON(save.progression);
      }
      if (save.inventory) {
        this.inventory = Inventory.fromJSON(save.inventory);
        // Ensure starter alchemy materials are present if legacy save had none
        if (this.inventory.getMaterials().length === 0) {
          this.inventory.addItem({ ...CANONICAL_MATERIALS.herb_silverleaf, quantity: 2 });
          this.inventory.addItem({ ...CANONICAL_MATERIALS.salve_base, quantity: 1 });
          this.inventory.addItem({ ...CANONICAL_MATERIALS.ash_purified, quantity: 1 });
        }
      }

      // Restore party state
      if (save.heroes) {
        this.party.deserialize({
          activeHeroId: save.activeHero,
          heroes: save.heroes as any
        });
      }

      this.updateHeroVisuals();

      // H03 FIX: Strict finite number validation accepting 0
      if (typeof save.health === 'number' && Number.isFinite(save.health)) {
        this.playerStats.health = save.health;
      }
      if (typeof save.posture === 'number' && Number.isFinite(save.posture)) {
        this.playerStats.posture = save.posture;
      }

      // H02 FIX: Restore world state
      if (save.world) {
        if (save.world.morwennaDefeated) {
          this.morwennaState = 'DEAD';
          this.morwennaEncounter.isDefeated = true;
          this.morwennaHealth = 0;
          this.morwennaGroup.visible = false;
          if (this.morwennaCrucibleLight) this.morwennaCrucibleLight.visible = false;
        }
        if (save.world.morwennaPhase2 && this.morwennaPhase === 1) {
          this.triggerMorwennaPhase2();
        }
        if (save.world.cemeteryGateOpen && !this.cemeteryGateOpen) {
          this.openCemeteryGate();
        }
        if (save.world.checkpoint) {
          const cz = save.world.checkpoint.z;
          if (cz <= -360) this.dungeonAreaManager.enterInvertedCathedral();
          else if (cz <= -295) this.dungeonAreaManager.enterLondiniumCitadel();
          else if (cz <= -235) this.dungeonAreaManager.enterGreatStoneBridge();
          else if (cz <= -180) this.dungeonAreaManager.enterBelltower();
          else if (cz <= -120) this.dungeonAreaManager.enterBlackWillowForest();
          else if (cz <= -65) this.dungeonAreaManager.enterCrypts();
          else this.dungeonAreaManager.exitToSurface();
          this.setPlayerPosition(save.world.checkpoint.x, save.world.checkpoint.y, save.world.checkpoint.z);
        }
        if (this.inventory.hasItem('weapon_dawn_grey') && !this.hasForgedAlbaGris) {
          this.hasForgedAlbaGris = true;
          this.applyAlbaGrisSwordVisual();
        }
        if (save.world.destroyedPropIds && Array.isArray(save.world.destroyedPropIds)) {
          for (const propId of save.world.destroyedPropIds) {
            const prop = this.destructibles.find((p: DestructibleProp3D) => p.id === propId);
            if (prop && !prop.isDestroyed) {
              prop.isDestroyed = true;
              prop.mesh.visible = false;
            }
          }
        }
        if (Array.isArray(save.world.unlockedChapterIds)) {
          for (const chId of save.world.unlockedChapterIds) {
            this.canonChapterManager.unlockChapter(chId);
          }
        }
        if (typeof save.world.currentChapterId === 'number' && Number.isFinite(save.world.currentChapterId)) {
          this.currentCanonChapterId = save.world.currentChapterId;
          this.canonChapterManager.unlockChapter(save.world.currentChapterId);
          this.canonChapterManager.selectChapter(save.world.currentChapterId);
        }
      }

      console.log('Sanctuary save loaded from:', save.dateStr);
    } catch (err) {
      console.warn('Error restoring sanctuary save data:', err);
    }
  }

  public exportSaveFile(): void {
    this.executeSanctuarySave();
    const jsonStr = GameSaveManager.exportSaveToJson();
    if (!jsonStr) {
      this.spawnFloatingText(this.playerGroup.position, 'No hay datos guardados para exportar', '#ff6666');
      return;
    }
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `the_light_in_the_darkness_save_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.audio.playSfx('menu_select');
    this.spawnFloatingText(this.playerGroup.position, '💾 Archivo JSON de Guardado Exportado', '#ffd700');
  }

  public async importSaveFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const success = GameSaveManager.importSaveFromJson(text);
      if (success) {
        this.loadSavedSanctuaryState();
        this.audio.playHolyFlash?.();
        this.triggerHolyFlash(0.85);
        this.spawnFloatingText(this.playerGroup.position, '📂 Partida Restaurada Exitosamente desde JSON', '#a3ffc7');
        this.updateHUD();
      } else {
        this.spawnFloatingText(this.playerGroup.position, 'Error: Formato de guardado inválido', '#ff4444');
      }
    } catch (_err) {
      this.spawnFloatingText(this.playerGroup.position, 'Error al leer el archivo JSON', '#ff4444');
    }
  }

  private updateCamera(delta: number): void {
    const safeDelta = Math.min(delta, 0.1);

    // 3D Cinematic Camera Director Override (smooth letterboxed dramatic sweep on boss/story beats)
    if (this.cinematicCam.active) {
      this.cinematicCam.elapsed += safeDelta;
      const t = THREE.MathUtils.clamp(this.cinematicCam.elapsed / Math.max(0.1, this.cinematicCam.duration), 0, 1);
      const orbitAngle = (t - 0.5) * 0.48;
      const cosA = Math.cos(orbitAngle);
      const sinA = Math.sin(orbitAngle);
      const offX = this.cinematicCam.cameraOffset.x * cosA - this.cinematicCam.cameraOffset.z * sinA;
      const offZ = this.cinematicCam.cameraOffset.x * sinA + this.cinematicCam.cameraOffset.z * cosA;

      this.targetCameraPos.set(
        this.cinematicCam.focusPos.x + offX,
        this.cinematicCam.focusPos.y + this.cinematicCam.cameraOffset.y,
        this.cinematicCam.focusPos.z + offZ
      );
      this.targetCameraLook.set(
        this.cinematicCam.focusPos.x,
        this.cinematicCam.focusPos.y + this.cinematicCam.lookOffsetY,
        this.cinematicCam.focusPos.z
      );

      const cineAlpha = 1 - Math.exp(-5.0 * safeDelta);
      this.camera.position.lerp(this.targetCameraPos, cineAlpha);
      this.currentCameraLook.lerp(this.targetCameraLook, cineAlpha);
      this.camera.lookAt(this.currentCameraLook);

      if (this.cinematicCam.elapsed >= this.cinematicCam.duration) {
        this.endCinematicCameraBeat();
      }
      return;
    }

    if (this.cameraMode === 'isometric') {
      this.targetCameraPos.set(
        this.playerGroup.position.x * 0.5,
        this.playerGroup.position.y + 7.2,
        this.playerGroup.position.z + 8.8
      );
      this.targetCameraLook.set(
        this.playerGroup.position.x,
        this.playerGroup.position.y + 1.2,
        this.playerGroup.position.z
      );
    } else {
      // Third Person Close Follow Camera (OpenLara & Vice City Architecture)
      // If Combat Lock-On is active, align targetCameraYaw toward the locked enemy/boss
      if (this.isLockOnActive && this.lockedTargetGroup) {
        const toTarget = this.lockedTargetGroup.position.clone().sub(this.playerGroup.position);
        if (toTarget.lengthSq() > 0.1) {
          this.targetCameraYaw = Math.atan2(-toTarget.x, -toTarget.z);
        }
      }

      // Smooth recentering towards targetCameraYaw if not actively orbiting with pointer
      const isOrbiting = this.isPointerDragging || (performance.now() - this.lastManualOrbitTime < 900);
      if (!isOrbiting || this.isLockOnActive) {
        const yawDiff = Math.atan2(
          Math.sin(this.targetCameraYaw - this.cameraYaw),
          Math.cos(this.targetCameraYaw - this.cameraYaw)
        );
        const recenterAlpha = 1 - Math.exp((this.isLockOnActive ? -7.5 : -3.5) * safeDelta);
        this.cameraYaw += yawDiff * recenterAlpha;
      }

      // Look target with forward anticipation (look-ahead) or Lock-On midpoint framing
      const lookAheadDist = 0.55;
      const lookAheadX = THREE.MathUtils.clamp(this.playerVelocity.x * 0.12, -lookAheadDist, lookAheadDist);
      const lookAheadZ = THREE.MathUtils.clamp(this.playerVelocity.z * 0.12, -lookAheadDist, lookAheadDist);
      if (this.isLockOnActive && this.lockedTargetGroup) {
        this.targetCameraLook.set(
          THREE.MathUtils.lerp(this.playerGroup.position.x, this.lockedTargetGroup.position.x, 0.28),
          this.playerGroup.position.y + 1.35,
          THREE.MathUtils.lerp(this.playerGroup.position.z, this.lockedTargetGroup.position.z, 0.28)
        );
      } else {
        this.targetCameraLook.set(
          this.playerGroup.position.x + lookAheadX,
          this.playerGroup.position.y + 1.35,
          this.playerGroup.position.z + lookAheadZ
        );
      }

      // Context-adaptive camera distance & height (~40% character screen height)
      const area = this.dungeonAreaManager.currentArea;
      const isOnOakHill = area === 'surface' && this.playerGroup.position.x > 4.6;
      const cameraDist = this.isLockOnActive ? 4.6 : area === 'crypts_interior' ? 3.35 : isOnOakHill ? 4.3 : 3.85;
      const cameraHeight = this.isLockOnActive ? 2.55 : area === 'crypts_interior' ? 2.0 : isOnOakHill ? 2.48 : 2.3;
      let camX = this.playerGroup.position.x + Math.sin(this.cameraYaw) * cameraDist;
      let camY = this.playerGroup.position.y + cameraHeight;
      let camZ = this.playerGroup.position.z + Math.cos(this.cameraYaw) * cameraDist;

      // Obstacle & Street/Crypt boundary resolution (traceClip pullback)
      const bounds = this.dungeonAreaManager.getBounds();
      const maxStreetX = isOnOakHill ? 12.6 : bounds.camMaxX;
      if (Math.abs(camX) > maxStreetX && !(isOnOakHill && camX > 0)) {
        const boundX = Math.sign(camX) * maxStreetX;
        if (Math.abs(this.targetCameraLook.x) < maxStreetX) {
          const t = THREE.MathUtils.clamp((boundX - this.targetCameraLook.x) / (camX - this.targetCameraLook.x), 0.15, 0.95);
          camX = THREE.MathUtils.lerp(this.targetCameraLook.x, camX, t);
          camZ = THREE.MathUtils.lerp(this.targetCameraLook.z, camZ, t);
          camY = THREE.MathUtils.lerp(this.targetCameraLook.y + 0.5, camY, t);
        } else {
          camX = boundX;
        }
      }

      // Z boundary pullback
      const minZLimit = bounds.camMinZ;
      const maxZLimit = bounds.camMaxZ;
      if (camZ > maxZLimit || camZ < minZLimit) {
        const boundZ = camZ > maxZLimit ? maxZLimit : minZLimit;
        if (this.targetCameraLook.z > minZLimit && this.targetCameraLook.z < maxZLimit) {
          const t = THREE.MathUtils.clamp((boundZ - this.targetCameraLook.z) / (camZ - this.targetCameraLook.z), 0.15, 0.95);
          camX = THREE.MathUtils.lerp(this.targetCameraLook.x, camX, t);
          camZ = THREE.MathUtils.lerp(this.targetCameraLook.z, camZ, t);
          camY = THREE.MathUtils.lerp(this.targetCameraLook.y + 0.5, camY, t);
        } else {
          camZ = boundZ;
        }
      }

      this.targetCameraPos.set(camX, camY, camZ);
    }

    // Raycast anti-occlusion: pull 3rd-person camera in front of thick walls & temporarily fade crosses/pillars/eaves!
    const ignoredCameraRoots: THREE.Object3D[] = [];
    if (this.shalemGroup) ignoredCameraRoots.push(this.shalemGroup);
    if (this.khaterineGroup) ignoredCameraRoots.push(this.khaterineGroup);
    if (this.thomasNpcGroup) ignoredCameraRoots.push(this.thomasNpcGroup);
    if (this.storyBeaconGroup) ignoredCameraRoots.push(this.storyBeaconGroup);
    const resolvedCam = this.cameraOcclusionResolver.resolve(
      this.scene,
      this.playerGroup,
      this.targetCameraPos,
      safeDelta,
      this.cameraMode === 'third_person',
      ignoredCameraRoots
    );
    this.targetCameraPos.copy(resolvedCam);

    // Frame-rate-independent exponential smoothing
    const posAlpha = 1 - Math.exp(-8.0 * safeDelta);
    this.camera.position.lerp(this.targetCameraPos, posAlpha);

    const lookAlpha = 1 - Math.exp(-9.0 * safeDelta);
    this.currentCameraLook.lerp(this.targetCameraLook, lookAlpha);
    this.camera.lookAt(this.currentCameraLook);
  }

  private updateFlickeringLights(_delta: number): void {
    const time = this.clock.elapsedTime;
    this.streetLamps.forEach((lamp, idx) => {
      const flicker = Math.sin(time * 8 + idx * 2.3) * 0.35 + Math.cos(time * 14 + idx) * 0.15;
      lamp.light.intensity = lamp.baseIntensity + flicker;
    });

    if (this.droppedSwordLight) {
      this.droppedSwordLight.intensity = 2.0 + Math.sin(time * 6) * 0.6;
    }

    // Shalem tail animation
    if (this.shalemTail) {
      this.shalemTail.rotation.z = Math.sin(time * 3.5) * 0.25;
    }
  }

  private updateEmbers(delta: number): void {
    const pos = this.embersParticles.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;

    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += delta * 0.8;
      arr[i] += Math.sin(this.clock.elapsedTime + i) * delta * 0.2;
      if (arr[i + 1] > 6) {
        arr[i + 1] = 0.2;
      }
    }
    pos.needsUpdate = true;
  }

  private updateFloatingTexts(delta: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const item = this.floatingTexts[i];
      item.life -= delta;
      item.pos.y += delta * 1.2;

      // Project 3D coordinate to 2D screen coordinate
      const screenPos = item.pos.clone().project(this.camera);
      const x = (screenPos.x * 0.5 + 0.5) * this.container.clientWidth;
      const y = (-(screenPos.y * 0.5) + 0.5) * this.container.clientHeight;

      item.el.style.left = `${x}px`;
      item.el.style.top = `${y}px`;
      item.el.style.opacity = `${item.life / item.maxLife}`;

      if (item.life <= 0) {
        item.el.remove();
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private spawnFloatingText(pos: THREE.Vector3, text: string, color: string): void {
    const el = document.createElement('div');
    el.innerText = text;
    el.style.position = 'absolute';
    el.style.transform = 'translate(-50%, -50%)';
    el.style.color = color;
    el.style.fontSize = '12px';
    el.style.fontWeight = 'bold';
    el.style.fontFamily = "'Cinzel', monospace";
    el.style.textShadow = '0 0 4px #000, 0 0 8px #000';
    el.style.pointerEvents = 'none';
    this.uiOverlay.appendChild(el);

    this.floatingTexts.push({
      el,
      pos: pos.clone().add(new THREE.Vector3(0, 1.8, 0)),
      life: 0.85,
      maxLife: 0.85
    });
  }

  private checkShalemProximity(): void {
    const dist = this.playerGroup.position.distanceTo(this.shalemGroup.position);
    if (dist < 3.2 && !this.shalemSpoke) {
      this.shalemSpoke = true;
      this.setDialogueToast(
        'Shalem',
        '«Aquí en 3D la espada se clava donde la arrojes y las sombras son reales. ¡Esquiva los colmillos del sabueso con <span style="color:#ffd700;">ESPACIO</span>!»',
        '/assets/concepts/concept_shalem.png',
        '#ffd700'
      );
    }
  }

  private updateHUD(): void {
    const heroTitle = this.uiOverlay.querySelector('#p3d-hero-title') as HTMLDivElement;
    const hpBar = this.uiOverlay.querySelector('#p3d-hp') as HTMLDivElement;
    const hpText = this.uiOverlay.querySelector('#p3d-hp-text') as HTMLSpanElement;
    const postureBar = this.uiOverlay.querySelector('#p3d-posture') as HTMLDivElement;
    const weaponBadge = this.uiOverlay.querySelector('#p3d-weapon-badge') as HTMLDivElement;

    if (heroTitle) {
      if (this.activeHero === 'thomas') {
        heroTitle.innerText = '✦ THOMAS — OAKHAVEN 3D ✦';
        heroTitle.style.color = '#ffd700';
      } else {
        heroTitle.innerText = '🏹 KHATERINE — CAZADORA DEL SAUCE 3D 🏹';
        heroTitle.style.color = '#e6b8ff';
      }
    }

    if (hpBar) {
      const pct = Math.max(0, (this.playerStats.health / this.playerStats.maxHealth) * 100);
      hpBar.style.width = `${pct}%`;
    }
    if (hpText) {
      hpText.innerText = `${this.playerStats.health}/${this.playerStats.maxHealth}`;
    }
    if (postureBar) {
      const pPct = Math.max(0, (this.playerStats.posture / this.playerStats.maxPosture) * 100);
      postureBar.style.width = `${pPct}%`;
    }
    if (weaponBadge) {
      if (this.activeHero === 'khaterine') {
        const fireStock = this.arsenalManager.getArrowStock(this.inventory, 'fire');
        const silverStock = this.arsenalManager.getArrowStock(this.inventory, 'silver');
        const selected = this.arsenalManager.getSelectedArrowType();
        const arrowIconUrl = resolvePublicAssetUrl(
          selected === 'fire'
            ? '/assets/icons/icon_arrow_fire.png'
            : selected === 'silver'
              ? '/assets/icons/icon_arrow_silver.png'
              : '/assets/icons/icon_arrow_abyssal.png'
        );
        const typeLabel = selected === 'abyssal' ? 'Abisal (∞)' : selected === 'fire' ? `Fuego Fatuo (${fireStock})` : `Plata (${silverStock})`;
        weaponBadge.innerHTML = `<img src="${arrowIconUrl}" alt="" style="width:13px;height:13px;image-rendering:pixelated;vertical-align:-2px;margin-right:4px;" />MUNICIÓN: <span style="color:#ffd700;font-weight:bold;">${typeLabel}</span> <span style="font-size:8.5px;color:#a3f7ff;">[R / Clic]</span>`;
        weaponBadge.style.cursor = 'pointer';
        weaponBadge.style.color = '#e6b8ff';
      } else {
        const flaskStock = this.arsenalManager.getFlaskStock(this.inventory);
        const flaskIconUrl = resolvePublicAssetUrl('/assets/icons/icon_holy_fire_flask.png');
        const flaskHtml =
          flaskStock > 0
            ? ` · <img src="${flaskIconUrl}" alt="" style="width:12px;height:12px;image-rendering:pixelated;vertical-align:-2px;" /> (${flaskStock}) [T]`
            : ' · [T] Lanzar';
        const swordIconUrl = resolvePublicAssetUrl(
          this.hasForgedAlbaGris
            ? '/assets/icons/icon_dawn_grey_sword.png'
            : '/assets/icons/icon_weapon_short_sword.png'
        );
        const swordName = this.hasForgedAlbaGris ? 'Alba Gris' : 'Espada Corta';
        weaponBadge.innerHTML = this.playerStats.isArmed
          ? `<img src="${swordIconUrl}" alt="" style="width:13px;height:13px;image-rendering:pixelated;vertical-align:-2px;margin-right:4px;" />${swordName}${flaskHtml}`
          : `DESARMADO (Puños)${flaskHtml}`;
        weaponBadge.style.cursor = 'default';
        weaponBadge.style.color = this.playerStats.isArmed ? (this.hasForgedAlbaGris ? '#88eeff' : '#e2d4f0') : '#ffaa55';
      }
    }

    const morwennaPortraitEl = this.uiOverlay.querySelector('#p3d-boss-morwenna-portrait') as HTMLImageElement | null;
    if (morwennaPortraitEl) {
      const targetMorwennaRaw =
        this.morwennaPhase === 2
          ? '/assets/characters/portrait_morwenna_phase2.png'
          : '/assets/characters/portrait_morwenna.png';
      const targetMorwennaSrc = resolvePublicAssetUrl(targetMorwennaRaw);
      if (!morwennaPortraitEl.src.endsWith(targetMorwennaRaw.replace(/^\//, ''))) {
        morwennaPortraitEl.src = targetMorwennaSrc;
      }
    }

    const isOnSurface = this.dungeonAreaManager.currentArea === 'surface';
    const bossHudVisible = this.morwennaState !== 'DORMANT' && this.morwennaState !== 'DEAD';

    // Show AT MOST ONE relevant non-boss threat bar (Locked-On target, active attacker/chaser, or damaged enemy — NEVER idle patrols!)
    const surfaceThreats: Array<{
      container?: HTMLDivElement;
      fill?: HTMLDivElement;
      group: THREE.Object3D;
      hp: number;
      maxHp: number;
      state: string;
    }> = [
      {
        container: this.enemyHpBarContainer,
        fill: this.enemyHpBarFill,
        group: this.enemyGroup,
        hp: this.enemyHealth,
        maxHp: this.enemyMaxHealth,
        state: this.enemyState
      },
      {
        container: this.cultistHpBarContainer,
        fill: this.cultistHpBarFill,
        group: this.cultistGroup,
        hp: this.cultistHealth,
        maxHp: this.cultistMaxHealth,
        state: this.cultistState
      },
      {
        container: this.zealotHpBarContainer,
        fill: this.zealotHpBarFill,
        group: this.zealotGroup,
        hp: this.zealotHealth,
        maxHp: this.zealotMaxHealth,
        state: this.zealotState
      },
      {
        container: this.skeletonHpBarContainer,
        fill: this.skeletonHpBarFill,
        group: this.skeletonGroup,
        hp: this.skeletonHealth,
        maxHp: this.skeletonMaxHealth,
        state: this.skeletonState
      }
    ];

    let chosenThreatContainer: HTMLDivElement | undefined;
    let bestThreatScore = -1;

    for (const t of surfaceThreats) {
      if (t.fill) {
        const pct = Math.max(0, (t.hp / Math.max(1, t.maxHp)) * 100);
        t.fill.style.width = `${pct}%`;
      }
      if (!isOnSurface || bossHudVisible || t.hp <= 0 || !t.container) continue;

      const dist = this.playerGroup.position.distanceTo(t.group.position);
      const isLocked = this.isLockOnActive && this.lockedTargetGroup === t.group;
      const isEngaged = t.state !== 'PATROL' && dist < 11.5;
      const isDamagedNearby = t.hp < t.maxHp && dist < 12.5;

      if (isLocked || isEngaged || isDamagedNearby) {
        const score = (isLocked ? 1000 : 0) + (isEngaged ? 200 : 0) + Math.max(0, 30 - dist);
        if (score > bestThreatScore) {
          bestThreatScore = score;
          chosenThreatContainer = t.container;
        }
      }
    }

    for (const t of surfaceThreats) {
      if (t.container) {
        t.container.style.display = t.container === chosenThreatContainer ? 'block' : 'none';
      }
    }

    if (this.morwennaHpBarFill) {
      const mPct = Math.max(0, (this.morwennaHealth / this.morwennaMaxHealth) * 100);
      this.morwennaHpBarFill.style.width = `${mPct}%`;
      if (this.morwennaHealth <= 0) {
        this.morwennaHpBarFill.style.background = '#ffd700';
      }
    }

    if (this.crucibleHpBarFill) {
      const pct = Math.max(0, (this.crucibleGuardianEncounter.health / this.crucibleGuardianEncounter.maxHealth) * 100);
      this.crucibleHpBarFill.style.width = `${pct}%`;
      if (this.crucibleGuardianEncounter.isDefeated) this.crucibleHpBarFill.style.background = '#ffd700';
    }

    if (this.vaneHpBarFill) {
      const pct = Math.max(0, (this.captainVaneEncounter.health / this.captainVaneEncounter.maxHealth) * 100);
      this.vaneHpBarFill.style.width = `${pct}%`;
      if (this.captainVaneEncounter.isDefeated) this.vaneHpBarFill.style.background = '#ffd700';
    }

    if (this.malphasHpBarFill) {
      const pct = Math.max(0, (this.rexMalphasEncounter.health / this.rexMalphasEncounter.maxHealth) * 100);
      this.malphasHpBarFill.style.width = `${pct}%`;
      if (this.rexMalphasEncounter.isDefeated) this.malphasHpBarFill.style.background = '#ffd700';
    }

    if (this.astarothHpBarFill) {
      const pct = Math.max(0, (this.astarothEncounter.health / this.astarothEncounter.maxHealth) * 100);
      this.astarothHpBarFill.style.width = `${pct}%`;
      if (this.astarothEncounter.isDefeated) this.astarothHpBarFill.style.background = '#ffd700';
    }

    const btnQuickBalm = this.uiOverlay.querySelector('#btn-quick-balm') as HTMLButtonElement;
    if (btnQuickBalm) {
      const balm = this.inventory.getItem('maiden_balm') || this.inventory.getItem('balm_health');
      const count = balm ? balm.quantity : 0;
      btnQuickBalm.innerText = `🌿 [Q] (${count})`;
    }

    const btnSkills = this.uiOverlay.querySelector('#btn-toggle-skills') as HTMLButtonElement;
    if (btnSkills) {
      btnSkills.innerText = `🌟 [H] Hab. (${this.progression.getExp()})`;
    }

    if (this.attackBuffTimer > 0 && weaponBadge) {
      weaponBadge.innerText += ` | ⚔ ÓLEO (+35%): ${Math.ceil(this.attackBuffTimer)}s`;
    }
  }

  // =========================================================================
  // OFFICIAL VISUAL PACK INTEGRATION IN 3D (87 SPRITE SHEETS & 22 3D SHEETS)
  // =========================================================================
  private setupOfficial3DVisualDesigns(): void {
    // 1. Create illuminated panoramic horizon art vistas across the 3D zones
    this.visualDesigns.createPanoramicVistas(this.scene);

    // Tag all warning meshes so hideProceduralChildren keeps telegraphed windup indicators intact
    [
      this.enemyWarningMesh,
      this.cultistWarningMesh,
      this.zealotWarningMesh,
      this.skeletonWarningMesh,
      this.morwennaWarningMesh,
      this.inquisitorWarningMesh,
      this.rootProwlerWarningMesh,
      this.crucibleWarningMesh,
      this.vaneWarningMesh,
      this.malphasWarningMesh,
      this.astarothWarningMesh
    ].forEach(w => {
      if (w) w.name = 'WarningMesh';
    });

    // 2. Attach animated official sprite sheets to Thomas (Playable Hero — exact verified frame counts!)
    if (this.thomasModelGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'hero_thomas',
        this.thomasModelGroup,
        1.9,
        1.9,
        1.05,
        'idle',
        {
          idle: { url: '/assets/characters/thomas_idle.png', frames: 6, fps: 8, loop: true },
          walk: { url: '/assets/characters/thomas_walk.png', frames: 8, fps: 12, loop: true },
          run: { url: '/assets/characters/thomas_run.png', frames: 8, fps: 14, loop: true },
          slash_light: { url: '/assets/characters/thomas_slash_light.png', frames: 5, fps: 16, loop: false },
          combo_slash_2: { url: '/assets/characters/thomas_combo_slash_2.png', frames: 5, fps: 15, loop: false },
          slash_heavy: { url: '/assets/characters/thomas_slash_heavy.png', frames: 7, fps: 14, loop: false },
          alba_gris_idle: { url: '/assets/characters/thomas_alba_gris_idle.png', frames: 6, fps: 8, loop: true },
          alba_gris_slash: { url: '/assets/characters/thomas_alba_gris_slash.png', frames: 8, fps: 16, loop: false },
          guard: { url: '/assets/characters/thomas_guard.png', frames: 3, fps: 8, loop: true },
          parry: { url: '/assets/characters/thomas_parry.png', frames: 4, fps: 16, loop: false },
          dodge: { url: '/assets/characters/thomas_dodge.png', frames: 6, fps: 16, loop: false },
          cast_heal: { url: '/assets/characters/thomas_throw_flask.png', frames: 6, fps: 14, loop: false },
          hurt: { url: '/assets/characters/thomas_hurt.png', frames: 3, fps: 12, loop: false },
          death: { url: '/assets/characters/thomas_death.png', frames: 8, fps: 8, loop: false },
          unarmed_idle: { url: '/assets/characters/thomas_unarmed_idle.png', frames: 4, fps: 8, loop: true },
          unarmed_walk: { url: '/assets/characters/thomas_walk.png', frames: 8, fps: 12, loop: true },
          unarmed_punch: { url: '/assets/characters/thomas_punch_light.png', frames: 4, fps: 16, loop: false },
          throw_sword: { url: '/assets/characters/thomas_throw_sword.png', frames: 5, fps: 14, loop: false }
        },
        true
      );
    }

    // 3. Attach animated official sprite sheets to Khaterine (Playable Hero — exact verified frame counts!)
    if (this.khaterineModelGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'hero_khaterine',
        this.khaterineModelGroup,
        1.9,
        1.9,
        1.05,
        'idle',
        {
          idle: { url: '/assets/characters/khaterine_idle.png', frames: 6, fps: 8, loop: true },
          walk: { url: '/assets/characters/khaterine_walk.png', frames: 6, fps: 12, loop: true },
          run: { url: '/assets/characters/khaterine_run.png', frames: 8, fps: 14, loop: true },
          shoot_light: { url: '/assets/characters/khaterine_shoot_light.png', frames: 4, fps: 16, loop: false },
          shoot_heavy: { url: '/assets/characters/khaterine_shoot_heavy.png', frames: 6, fps: 14, loop: false },
          shoot_fire: { url: '/assets/characters/khaterine_shoot_fire.png', frames: 6, fps: 14, loop: false },
          shoot_silver: { url: '/assets/characters/khaterine_shoot_silver.png', frames: 6, fps: 14, loop: false },
          echo_vortex: { url: '/assets/characters/khaterine_echo_vortex.png', frames: 8, fps: 16, loop: false },
          dodge: { url: '/assets/characters/khaterine_dodge.png', frames: 5, fps: 16, loop: false },
          ward: { url: '/assets/characters/khaterine_ward.png', frames: 5, fps: 10, loop: true },
          cast_heal: { url: '/assets/characters/khaterine_ward.png', frames: 5, fps: 10, loop: false },
          hurt: { url: '/assets/characters/khaterine_hurt.png', frames: 3, fps: 12, loop: false },
          death: { url: '/assets/characters/khaterine_death.png', frames: 6, fps: 8, loop: false }
        },
        true
      );
    }

    // 4. Attach animated sprites to NPCs (Thomas NPC, Khaterine NPC, Shalem, Elowen, Cedric, Villagers)
    if (this.thomasNpcGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_thomas',
        this.thomasNpcGroup,
        1.85,
        1.85,
        1.05,
        'idle',
        {
          idle: { url: '/assets/characters/thomas_idle.png', frames: 6, fps: 8, loop: true }
        },
        true
      );
    }

    if (this.khaterineGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_khaterine',
        this.khaterineGroup,
        1.85,
        1.85,
        1.05,
        'idle',
        {
          idle: { url: '/assets/characters/khaterine_idle.png', frames: 6, fps: 8, loop: true }
        },
        true
      );
    }

    if (this.shalemGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_shalem',
        this.shalemGroup,
        0.95,
        0.95,
        0.52,
        'sit_idle',
        {
          sit_idle: { url: '/assets/characters/shalem_sit_idle.png', frames: 4, fps: 6, loop: true },
          walk: { url: '/assets/characters/shalem_walk.png', frames: 6, fps: 10, loop: true },
          jump: { url: '/assets/characters/shalem_stretch.png', frames: 5, fps: 10, loop: false },
          alert: { url: '/assets/characters/shalem_lick_paw.png', frames: 6, fps: 8, loop: true }
        },
        true
      );
    }

    if (this.elowenGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_elowen',
        this.elowenGroup,
        1.65,
        1.65,
        0.95,
        'idle',
        {
          idle: { url: '/assets/characters/elowen_idle.png', frames: 4, fps: 6, loop: true },
          brew: { url: '/assets/characters/elowen_pray.png', frames: 6, fps: 8, loop: true },
          give: { url: '/assets/characters/elowen_speak.png', frames: 4, fps: 8, loop: false }
        },
        true
      );
    }

    if (this.cedricGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_cedric',
        this.cedricGroup,
        1.65,
        1.65,
        0.95,
        'idle',
        {
          idle: { url: '/assets/characters/cedric_idle.png', frames: 4, fps: 6, loop: true },
          bless: { url: '/assets/characters/cedric_bless.png', frames: 6, fps: 8, loop: true }
        },
        true
      );
    }

    if (this.villagerGedeonGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_villager_gedeon',
        this.villagerGedeonGroup,
        1.35,
        1.35,
        0.78,
        'idle',
        {
          idle: { url: '/assets/characters/cedric_idle.png', frames: 4, fps: 5, loop: true }
        },
        true
      );
    }

    if (this.villagerMartaGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'npc_villager_marta',
        this.villagerMartaGroup,
        1.3,
        1.3,
        0.75,
        'idle',
        {
          idle: { url: '/assets/characters/elowen_idle.png', frames: 4, fps: 5, loop: true }
        },
        true
      );
    }

    // 5. Attach animated sprites to Enemies (Hound, Cultist, Zealot, Skeleton, Ambush Skeleton)
    if (this.enemyGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'enemy_hound',
        this.enemyGroup,
        1.85,
        1.4,
        0.8,
        'patrol',
        {
          patrol: { url: '/assets/enemies/hound_patrol.png', frames: 6, fps: 10, loop: true },
          alert: { url: '/assets/enemies/hound_alert.png', frames: 3, fps: 10, loop: false },
          run: { url: '/assets/enemies/hound_patrol.png', frames: 6, fps: 14, loop: true },
          pounce: { url: '/assets/enemies/hound_bite.png', frames: 4, fps: 14, loop: false },
          stun: { url: '/assets/enemies/hound_stagger.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/hound_death.png', frames: 6, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.cultistGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'enemy_cultist',
        this.cultistGroup,
        1.7,
        1.7,
        0.95,
        'patrol',
        {
          patrol: { url: '/assets/enemies/cultist_patrol.png', frames: 6, fps: 8, loop: true },
          alert: { url: '/assets/enemies/cultist_alert.png', frames: 3, fps: 8, loop: false },
          swing: { url: '/assets/enemies/cultist_swing.png', frames: 5, fps: 12, loop: false },
          stun: { url: '/assets/enemies/cultist_stagger.png', frames: 3, fps: 8, loop: true },
          death: { url: '/assets/enemies/cultist_death.png', frames: 6, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.zealotGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'enemy_zealot',
        this.zealotGroup,
        1.95,
        1.95,
        1.05,
        'patrol',
        {
          patrol: { url: '/assets/enemies/zealot_patrol.png', frames: 6, fps: 8, loop: true },
          windup: { url: '/assets/enemies/zealot_alert.png', frames: 4, fps: 10, loop: true },
          whip: { url: '/assets/enemies/zealot_chain_whip.png', frames: 6, fps: 14, loop: false },
          stun: { url: '/assets/enemies/zealot_alert.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/zealot_death.png', frames: 6, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.skeletonGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'enemy_skeleton',
        this.skeletonGroup,
        2.0,
        2.0,
        1.08,
        'patrol',
        {
          patrol: { url: '/assets/enemies/skeleton_patrol.png', frames: 6, fps: 8, loop: true },
          windup: { url: '/assets/enemies/skeleton_alert.png', frames: 4, fps: 10, loop: true },
          cleave: { url: '/assets/enemies/skeleton_claymore_slash.png', frames: 6, fps: 14, loop: false },
          stun: { url: '/assets/enemies/skeleton_parried.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/skeleton_finisher_shatter.png', frames: 8, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.cryptAmbushSkeletonGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'enemy_ambush_skeleton',
        this.cryptAmbushSkeletonGroup,
        1.9,
        1.9,
        1.0,
        'patrol',
        {
          patrol: { url: '/assets/enemies/skeleton_patrol.png', frames: 6, fps: 8, loop: true },
          cleave: { url: '/assets/enemies/skeleton_claymore_slash.png', frames: 6, fps: 14, loop: false },
          death: { url: '/assets/enemies/skeleton_finisher_shatter.png', frames: 8, fps: 10, loop: false }
        },
        true
      );
    }

    // 6. Attach animated sprites to Bosses across Acts I - V
    if (this.morwennaGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_morwenna',
        this.morwennaGroup,
        2.8,
        2.8,
        1.45,
        'p1_idle',
        {
          p1_idle: { url: '/assets/enemies/morwenna_levitate_idle.png', frames: 6, fps: 8, loop: true },
          p1_cast: { url: '/assets/enemies/morwenna_cast_flame.png', frames: 8, fps: 12, loop: false },
          p1_stun: { url: '/assets/enemies/morwenna_stunned.png', frames: 4, fps: 8, loop: true },
          transform: { url: '/assets/enemies/morwenna_phase2_shockwave.png', frames: 8, fps: 10, loop: false },
          p2_idle: { url: '/assets/enemies/morwenna_phase2_idle.png', frames: 6, fps: 10, loop: true },
          p2_whirlwind: { url: '/assets/enemies/morwenna_phase2_whirlwind.png', frames: 8, fps: 16, loop: true },
          p2_lunge: { url: '/assets/enemies/morwenna_phase2_lunge.png', frames: 6, fps: 14, loop: false },
          p2_geyser: { url: '/assets/enemies/morwenna_phase2_geysers_cast.png', frames: 8, fps: 12, loop: false },
          p2_stun: { url: '/assets/enemies/morwenna_stunned.png', frames: 4, fps: 8, loop: true },
          p2_death: { url: '/assets/enemies/morwenna_purified.png', frames: 10, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.inquisitorGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_inquisitor',
        this.inquisitorGroup,
        2.5,
        2.5,
        1.28,
        'patrol',
        {
          idle: { url: '/assets/enemies/inquisitor_idle.png', frames: 6, fps: 8, loop: true },
          patrol: { url: '/assets/enemies/inquisitor_walk.png', frames: 6, fps: 8, loop: true },
          windup: { url: '/assets/enemies/inquisitor_shield_block.png', frames: 4, fps: 12, loop: false },
          mace_swing: { url: '/assets/enemies/inquisitor_mace_swing.png', frames: 6, fps: 14, loop: false },
          holy_slam: { url: '/assets/enemies/inquisitor_holy_slam.png', frames: 8, fps: 12, loop: false },
          stun: { url: '/assets/enemies/inquisitor_stun_death.png', frames: 6, startFrame: 0, endFrame: 1, fps: 10, loop: false },
          death: { url: '/assets/enemies/inquisitor_stun_death.png', frames: 6, startFrame: 2, endFrame: 5, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.rootProwlerGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_root_prowler',
        this.rootProwlerGroup,
        2.55,
        1.7,
        0.92,
        'patrol',
        {
          patrol: { url: '/assets/enemies/root_prowler_patrol.png', frames: 6, fps: 10, loop: true },
          alert: { url: '/assets/enemies/root_prowler_alert.png', frames: 4, fps: 10, loop: false },
          run: { url: '/assets/enemies/root_prowler_run.png', frames: 6, fps: 14, loop: true },
          pounce: { url: '/assets/enemies/root_prowler_pounce.png', frames: 6, fps: 14, loop: false },
          stun: { url: '/assets/enemies/root_prowler_stun.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/root_prowler_death.png', frames: 6, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.crucibleGuardianGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_crucible',
        this.crucibleGuardianGroup,
        2.9,
        2.9,
        1.48,
        'idle',
        {
          idle: { url: '/assets/enemies/crucible_guardian_idle.png', frames: 6, fps: 8, loop: true },
          walk: { url: '/assets/enemies/crucible_guardian_walk.png', frames: 6, fps: 8, loop: true },
          hammer_slam: { url: '/assets/enemies/crucible_guardian_hammer_slam.png', frames: 7, fps: 12, loop: false },
          slag_burst: { url: '/assets/enemies/crucible_guardian_slag_burst.png', frames: 8, fps: 12, loop: false },
          stun: { url: '/assets/enemies/crucible_guardian_stun.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/crucible_guardian_death.png', frames: 8, fps: 10, loop: false }
        },
        true
      );
    }

    if (this.captainVaneGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_vane',
        this.captainVaneGroup,
        2.65,
        2.65,
        1.35,
        'idle',
        {
          idle: { url: '/assets/enemies/captain_vane_guard_idle.png', frames: 6, fps: 8, loop: true },
          march: { url: '/assets/enemies/captain_vane_march.png', frames: 6, fps: 10, loop: true },
          shield_bash: { url: '/assets/enemies/captain_vane_shield_bash.png', frames: 6, fps: 14, loop: false },
          verdict_slash: { url: '/assets/enemies/captain_vane_verdict_slash.png', frames: 7, fps: 14, loop: false },
          stun: { url: '/assets/enemies/captain_vane_shield_break_stun.png', frames: 5, fps: 10, loop: false },
          death: { url: '/assets/enemies/captain_vane_death.png', frames: 6, fps: 8, loop: false }
        },
        true
      );
    }

    if (this.rexMalphasGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_malphas',
        this.rexMalphasGroup,
        2.9,
        2.9,
        1.48,
        'idle',
        {
          idle: { url: '/assets/enemies/malphas_astral_idle.png', frames: 6, fps: 8, loop: true },
          solar_combo: { url: '/assets/enemies/malphas_solar_combo.png', frames: 8, fps: 14, loop: false },
          phase2_transform: { url: '/assets/enemies/malphas_phase2_transform.png', frames: 8, fps: 12, loop: false },
          ley_del_deseo: { url: '/assets/enemies/malphas_ley_del_deseo_warp.png', frames: 8, fps: 16, loop: false },
          stun: { url: '/assets/enemies/malphas_stun.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/malphas_death.png', frames: 8, fps: 8, loop: false }
        },
        true
      );
    }

    if (this.astarothGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'boss_astaroth',
        this.astarothGroup,
        3.8,
        3.8,
        1.92,
        'idle',
        {
          idle: { url: '/assets/enemies/astaroth_cosmic_idle.png', frames: 6, fps: 8, loop: true },
          meteor_storm: { url: '/assets/enemies/astaroth_meteor_storm.png', frames: 8, fps: 12, loop: false },
          black_sun_burst: { url: '/assets/enemies/astaroth_black_sun_burst.png', frames: 8, fps: 14, loop: false },
          stun: { url: '/assets/enemies/astaroth_core_exposed_stun.png', frames: 4, fps: 8, loop: true },
          death: { url: '/assets/enemies/astaroth_purified_collapse.png', frames: 8, fps: 10, loop: false },
          dawn_birth: { url: '/assets/enemies/astaroth_dawn_birth.png', frames: 6, fps: 8, loop: false }
        },
        true
      );
    }

    if (this.martinAllyGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'ally_martin',
        this.martinAllyGroup,
        1.8,
        1.8,
        0.96,
        'prisoner',
        {
          prisoner: { url: '/assets/characters/npc_martin_prisoner.png', frames: 4, fps: 8, loop: true },
          attack: { url: '/assets/characters/npc_martin_attack.png', frames: 5, fps: 12, loop: true }
        },
        true
      );
    }

    if (this.tobiasAllyGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'ally_tobias',
        this.tobiasAllyGroup,
        1.65,
        1.65,
        0.9,
        'idle',
        {
          idle: { url: '/assets/characters/npc_tobias_acolyte.png', frames: 4, fps: 8, loop: true }
        },
        true
      );
    }

    if (this.shalemLionGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'ally_shalem_lion',
        this.shalemLionGroup,
        2.5,
        2.5,
        1.25,
        'idle',
        {
          idle: { url: '/assets/characters/shalem_lion_idle.png', frames: 6, fps: 10, loop: true },
          pounce: { url: '/assets/characters/shalem_lion_pounce.png', frames: 6, fps: 14, loop: false },
          roar: { url: '/assets/characters/shalem_lion_roar.png', frames: 6, fps: 12, loop: false }
        },
        true
      );
    }

    // 7. Attach the 11 Official Animated Prop Sprite Sheets to 3D Destructibles & Landmarks
    this.destructibles.forEach(prop => {
      if (prop.id.startsWith('barrel')) {
        this.visualDesigns.attachAnimatedBillboard(
          `prop_${prop.id}`,
          prop.mesh,
          1.15,
          1.55,
          0.35,
          'idle',
          { idle: { url: '/assets/props/prop_barrel.png', frames: 4, fps: 6, loop: false } },
          false
        );
      } else if (prop.id.startsWith('crate')) {
        this.visualDesigns.attachAnimatedBillboard(
          `prop_${prop.id}`,
          prop.mesh,
          1.1,
          1.1,
          0.25,
          'idle',
          { idle: { url: '/assets/props/prop_parish_crate.png', frames: 4, fps: 6, loop: false } },
          false
        );
      } else if (prop.id.startsWith('grave')) {
        this.visualDesigns.attachAnimatedBillboard(
          `prop_${prop.id}`,
          prop.mesh,
          1.15,
          1.55,
          0.35,
          'idle',
          { idle: { url: '/assets/props/prop_celtic_gravestone.png', frames: 3, fps: 6, loop: false } },
          false
        );
      } else if (prop.id.startsWith('sarcophagus')) {
        this.visualDesigns.attachAnimatedBillboard(
          `prop_${prop.id}`,
          prop.mesh,
          1.9,
          1.9,
          0.55,
          'idle',
          { idle: { url: '/assets/props/prop_monumental_sarcophagus.png', frames: 3, fps: 6, loop: false } },
          false
        );
      } else if (prop.id.startsWith('narcotic_brazier_')) {
        this.visualDesigns.attachAnimatedBillboard(
          `prop_${prop.id}`,
          prop.mesh,
          1.25,
          1.75,
          0.55,
          'idle',
          {
            idle: { url: '/assets/props/prop_narcotic_brazier_gold.png', frames: 4, startFrame: 0, endFrame: 2, fps: 10, loop: true },
            destroyed: { url: '/assets/props/prop_narcotic_brazier_gold.png', frames: 4, startFrame: 3, endFrame: 3, fps: 1, loop: false }
          },
          false
        );
      }
    });

    // Attach Block D animated prop billboards to Elowen's Cauldron, Sister Altar, Spike Traps & Canonical Landmarks
    if (this.cauldronGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'prop_elowen_cauldron_3d',
        this.cauldronGroup,
        1.45,
        1.45,
        0.72,
        'idle',
        { idle: { url: '/assets/props/prop_elowen_cauldron.png', frames: 6, fps: 8, loop: true } },
        false
      );
    }
    if (this.sisterAltarGroup) {
      this.visualDesigns.attachAnimatedBillboard(
        'prop_sister_altar_3d',
        this.sisterAltarGroup,
        2.6,
        2.6,
        1.35,
        'idle',
        { idle: { url: '/assets/props/prop_sister_altar.png', frames: 6, fps: 8, loop: true } },
        false
      );
    }
    this.spikeTraps.forEach((st, idx) => {
      this.visualDesigns.attachAnimatedBillboard(
        `prop_spike_trap_3d_${idx}`,
        st.meshGroup,
        1.8,
        0.9,
        0.42,
        'inactive',
        {
          inactive: { url: '/assets/props/prop_spike_trap.png', frames: 4, startFrame: 0, endFrame: 0, fps: 1, loop: false },
          warning: { url: '/assets/props/prop_spike_trap.png', frames: 4, startFrame: 1, endFrame: 1, fps: 1, loop: false },
          deployed: { url: '/assets/props/prop_spike_trap.png', frames: 4, startFrame: 2, endFrame: 3, fps: 12, loop: false }
        },
        false
      );
    });

    // Attach animated prop billboards to key 3D landmarks across Acts I - V (including Block D canonical landmarks)
    const landmarkProps = [
      { id: 'landmark_cross', x: -4.2, y: 1.5, z: 5.5, w: 1.6, h: 2.6, url: '/assets/props/prop_sanctuary_cross.png', frames: 4, fps: 6, loop: true },
      { id: 'landmark_altar', x: -2.4, y: 1.0, z: 5.8, w: 1.8, h: 1.35, url: '/assets/props/prop_sanctuary_altar.png', frames: 4, fps: 6, loop: true },
      { id: 'landmark_great_pyre', x: 0, y: 2.28, z: -22, w: 4.5, h: 4.5, url: '/assets/props/prop_great_pyre.png', frames: 6, fps: 10, loop: true },
      { id: 'landmark_brazier_l', x: -2.5, y: 1.35, z: -31, w: 1.35, h: 2.0, url: '/assets/props/prop_soul_brazier.png', frames: 4, fps: 8, loop: true },
      { id: 'landmark_brazier_r', x: 2.5, y: 1.35, z: -31, w: 1.35, h: 2.0, url: '/assets/props/prop_soul_brazier.png', frames: 4, fps: 8, loop: true },
      { id: 'landmark_mausoleum', x: 0, y: 2.6, z: -43.6, w: 3.8, h: 4.8, url: '/assets/props/prop_mausoleum_facade.png', frames: 4, fps: 6, loop: true },
      { id: 'landmark_great_black_willow', x: 0, y: 4.8, z: -150, w: 7.2, h: 8.6, url: '/assets/props/prop_great_black_willow.png', frames: 4, fps: 6, loop: true },
      { id: 'landmark_salt_cage', x: -5.0, y: 4.2, z: -202, w: 2.3, h: 2.75, url: '/assets/props/prop_salt_cage_elowen.png', frames: 4, fps: 6, loop: true },
      { id: 'landmark_bronze_bell', x: 0, y: 6.4, z: -202, w: 3.2, h: 3.2, url: '/assets/props/prop_bronze_bell.png', frames: 6, fps: 8, loop: true },
      { id: 'landmark_crucible_furnace', x: 0, y: 2.2, z: -214, w: 4.2, h: 4.2, url: '/assets/props/prop_crucible_furnace.png', frames: 6, fps: 8, loop: true },
      { id: 'landmark_prisoner_wagon', x: -4.2, y: 1.4, z: -260, w: 3.6, h: 2.25, url: '/assets/props/prop_prisoner_wagon.png', frames: 4, fps: 6, loop: true },
      { id: 'landmark_astral_throne', x: 0, y: 2.85, z: -336, w: 4.2, h: 4.2, url: '/assets/props/prop_astral_throne.png', frames: 6, fps: 8, loop: true },
      {
        id: 'landmark_communion_altar',
        x: 0,
        y: computeWorldTerrainHeight('inverted_cathedral', 0, -378) + 1.55,
        z: -378,
        w: 2.8,
        h: 2.8,
        url: '/assets/props/prop_communion_altar_dawn.png',
        frames: 6,
        fps: 8,
        loop: true
      }
    ];

    landmarkProps.forEach(lp => {
      const anchor = new THREE.Group();
      anchor.position.set(lp.x, 0, lp.z);
      this.scene.add(anchor);
      this.visualDesigns.attachAnimatedBillboard(
        lp.id,
        anchor,
        lp.w,
        lp.h,
        lp.y,
        'idle',
        { idle: { url: lp.url, frames: lp.frames, fps: lp.fps, loop: lp.loop } },
        false
      );
    });

    // 8. Camino B: Register all 3D character, companion, ally, enemy & boss groups with GothicModelLoader3D
    if (this.thomasModelGroup) this.modelLoader3D.registerSlotTarget('thomas', this.thomasModelGroup);
    if (this.khaterineModelGroup) this.modelLoader3D.registerSlotTarget('khaterine', this.khaterineModelGroup);
    if (this.shalemGroup) this.modelLoader3D.registerSlotTarget('shalem', this.shalemGroup);
    if (this.elowenGroup) this.modelLoader3D.registerSlotTarget('elowen', this.elowenGroup);
    if (this.cedricGroup) this.modelLoader3D.registerSlotTarget('cedric', this.cedricGroup);
    if (this.martinAllyGroup) this.modelLoader3D.registerSlotTarget('martin_ally', this.martinAllyGroup);
    if (this.tobiasAllyGroup) this.modelLoader3D.registerSlotTarget('tobias_ally', this.tobiasAllyGroup);
    if (this.enemyGroup) this.modelLoader3D.registerSlotTarget('hound', this.enemyGroup);
    if (this.cultistGroup) this.modelLoader3D.registerSlotTarget('cultist', this.cultistGroup);
    if (this.zealotGroup) this.modelLoader3D.registerSlotTarget('zealot', this.zealotGroup);
    if (this.skeletonGroup) this.modelLoader3D.registerSlotTarget('skeleton', this.skeletonGroup);
    if (this.morwennaGroup) this.modelLoader3D.registerSlotTarget('morwenna', this.morwennaGroup);
    if (this.inquisitorGroup) this.modelLoader3D.registerSlotTarget('inquisitor', this.inquisitorGroup);
    if (this.rootProwlerGroup) this.modelLoader3D.registerSlotTarget('root_prowler', this.rootProwlerGroup);
    if (this.crucibleGuardianGroup) this.modelLoader3D.registerSlotTarget('crucible_guardian', this.crucibleGuardianGroup);
    if (this.captainVaneGroup) this.modelLoader3D.registerSlotTarget('captain_vane', this.captainVaneGroup);
    if (this.rexMalphasGroup) this.modelLoader3D.registerSlotTarget('rex_malphas', this.rexMalphasGroup);
    if (this.astarothGroup) this.modelLoader3D.registerSlotTarget('astaroth', this.astarothGroup);

    void this.modelLoader3D.autoLoadFromManifest();
  }

  private updateOfficial3DVisualStates(): void {
    if (!this.visualDesigns.isEnabled) return;

    // 1. Active Hero Clip Sync
    const isMoving = this.playerVelocity.lengthSq() > 0.25;
    if (this.activeHero === 'thomas') {
      const armed = this.playerStats.isArmed;
      const usingAlbaGris = armed && this.hasForgedAlbaGris;
      let clip = armed ? (usingAlbaGris ? 'alba_gris_idle' : 'idle') : 'unarmed_idle';
      if (this.playerStats.isDodging) {
        clip = 'dodge';
      } else if (this.isPlayerAttacking) {
        if (!armed) {
          clip = 'unarmed_punch';
        } else if (usingAlbaGris) {
          clip = 'alba_gris_slash';
        } else if (this.currentComboStep3D === 2) {
          clip = 'combo_slash_2';
        } else {
          clip = this.attackCooldown > 0.3 ? 'slash_heavy' : 'slash_light';
        }
      } else if (this.playerStats.isGuarding) {
        clip = 'guard';
      } else if (isMoving) {
        clip = armed ? 'run' : 'unarmed_walk';
      }
      this.visualDesigns.setClip('hero_thomas', clip);
    } else {
      const activeArrow = this.arsenalManager.getSelectedArrow();
      let clip = 'idle';
      if (this.isDaggerVortexActive) {
        clip = 'echo_vortex';
      } else if (this.playerStats.isDodging) {
        clip = 'dodge';
      } else if (this.isPlayerAttacking) {
        if (activeArrow === 'fire') {
          clip = 'shoot_fire';
        } else if (activeArrow === 'silver') {
          clip = 'shoot_silver';
        } else {
          clip = this.attackCooldown > 0.35 ? 'shoot_heavy' : 'shoot_light';
        }
      } else if (this.playerStats.isGuarding) {
        clip = 'ward';
      } else if (isMoving) {
        clip = 'run';
      }
      this.visualDesigns.setClip('hero_khaterine', clip);
    }

    // 2. Standard Enemies Clip Sync
    const houndClip =
      this.enemyState === 'DEAD' ? 'death' :
      this.enemyState === 'STUNNED' ? 'stun' :
      this.enemyState === 'ATTACK' || this.enemyState === 'WINDUP' ? 'pounce' :
      this.enemyState === 'ALERT' ? 'alert' :
      this.enemyState === 'CHASE' ? 'run' : 'patrol';
    this.visualDesigns.setClip('enemy_hound', houndClip);

    const cultistClip =
      this.cultistState === 'DEAD' ? 'death' :
      this.cultistState === 'STUNNED' ? 'stun' :
      this.cultistState === 'ATTACK' || this.cultistState === 'WINDUP' ? 'swing' :
      this.cultistState === 'ALERT' ? 'alert' : 'patrol';
    this.visualDesigns.setClip('enemy_cultist', cultistClip);

    const zealotClip =
      this.zealotState === 'DEAD' ? 'death' :
      this.zealotState === 'STUNNED' ? 'stun' :
      this.zealotState === 'ATTACK' ? 'whip' :
      this.zealotState === 'WINDUP' ? 'windup' : 'patrol';
    this.visualDesigns.setClip('enemy_zealot', zealotClip);

    const skelClip =
      this.skeletonState === 'DEAD' ? 'death' :
      this.skeletonState === 'STUNNED' ? 'stun' :
      this.skeletonState === 'ATTACK' ? 'cleave' :
      this.skeletonState === 'WINDUP' ? 'windup' : 'patrol';
    this.visualDesigns.setClip('enemy_skeleton', skelClip);

    // 3. Morwenna Boss Clip Sync
    let morwennaClip = this.morwennaPhase === 2 ? 'p2_idle' : 'p1_idle';
    if (this.morwennaState === 'DEAD') {
      morwennaClip = 'p2_death';
    } else if (this.morwennaState === 'PHASE2_TRANSITION') {
      morwennaClip = 'transform';
    } else if (this.morwennaState === 'STUNNED') {
      morwennaClip = this.morwennaPhase === 2 ? 'p2_stun' : 'p1_stun';
    } else if (this.morwennaState === 'WINDUP' || this.morwennaState === 'ATTACK') {
      if (this.morwennaPhase === 1) {
        morwennaClip = 'p1_cast';
      } else if (this.morwennaAttackPattern === 'WHIRLWIND') {
        morwennaClip = 'p2_whirlwind';
      } else if (this.morwennaAttackPattern === 'FLAME_GEYSERS') {
        morwennaClip = 'p2_geyser';
      } else {
        morwennaClip = 'p2_lunge';
      }
    }
    this.visualDesigns.setClip('boss_morwenna', morwennaClip);

    // 4. Other Bosses & Allies Clip Sync
    const inqClip =
      this.inquisitorEncounter.isDefeated ? 'death' :
      this.inquisitorEncounter.state === 'RECOVERY' ? 'stun' :
      this.inquisitorEncounter.state === 'SLAM_TELEGRAPH' ? 'windup' :
      this.inquisitorEncounter.state === 'SLAM_IMPACT' ? 'holy_slam' :
      this.inquisitorEncounter.state === 'MELEE_ATTACK' ? 'mace_swing' : 'patrol';
    this.visualDesigns.setClip('boss_inquisitor', inqClip);

    const prowlerClip =
      this.rootProwlerEncounter.isDefeated ? 'death' :
      this.rootProwlerEncounter.state === 'STUNNED' ? 'stun' :
      this.rootProwlerEncounter.state === 'ATTACK' || this.rootProwlerEncounter.state === 'WINDUP' ? 'pounce' :
      this.rootProwlerEncounter.state === 'ALERT' ? 'alert' :
      this.rootProwlerEncounter.state === 'CHASE' ? 'run' : 'patrol';
    this.visualDesigns.setClip('boss_root_prowler', prowlerClip);

    const crucibleClip =
      this.crucibleGuardianEncounter.isDefeated ? 'death' :
      this.crucibleGuardianEncounter.state === 'STUNNED' ? 'stun' :
      this.crucibleGuardianEncounter.state === 'SLAG_BURST' ? 'slag_burst' :
      this.crucibleGuardianEncounter.state === 'HAMMER_SLAM' ? 'hammer_slam' :
      this.crucibleGuardianEncounter.state === 'CHASE' ? 'walk' : 'idle';
    this.visualDesigns.setClip('boss_crucible', crucibleClip);

    const vaneClip =
      this.captainVaneEncounter.isDefeated ? 'death' :
      this.captainVaneEncounter.state === 'STUNNED' ? 'stun' :
      this.captainVaneEncounter.state === 'BASH' ? 'shield_bash' :
      this.captainVaneEncounter.state === 'GREAT_SLASH' ? 'verdict_slash' :
      this.captainVaneEncounter.state === 'CHASE' ? 'march' : 'idle';
    this.visualDesigns.setClip('boss_vane', vaneClip);

    const malphasClip =
      this.rexMalphasEncounter.isDefeated ? 'death' :
      this.rexMalphasEncounter.state === 'STUNNED' ? 'stun' :
      this.rexMalphasEncounter.state === 'LEY_DEL_DESEO' ? 'ley_del_deseo' :
      this.rexMalphasEncounter.state === 'SOLAR_COMBO' ? 'solar_combo' : 'idle';
    this.visualDesigns.setClip('boss_malphas', malphasClip);

    const astarothClip =
      this.astarothEncounter.isDefeated ? 'death' :
      this.astarothEncounter.state === 'STUNNED' ? 'stun' :
      this.astarothEncounter.state === 'METEOR_STORM' ? 'meteor_storm' :
      this.astarothEncounter.state === 'BLACK_SUN_BURST' ? 'black_sun_burst' : 'idle';
    this.visualDesigns.setClip('boss_astaroth', astarothClip);

    if (this.isShalemLionActive) {
      this.visualDesigns.setClip('ally_shalem_lion', this.shalemLionAttackTimer < 0.45 ? 'pounce' : 'idle');
    }
    if (this.martinAllyGroup?.visible) {
      this.visualDesigns.setClip('ally_martin', !this.captainVaneEncounter.isDefeated && this.hasFreedRefugees ? 'attack' : 'prisoner');
    }

    // 5. Camino B: Sync any loaded .GLB / .GLTF 3D model animation clips
    const heroGlbState: 'idle' | 'walk' | 'run' | 'attack' | 'dodge' | 'guard' | 'death' =
      this.isPlayerDefeated ? 'death' :
      this.playerStats.isDodging ? 'dodge' :
      this.isPlayerAttacking ? 'attack' :
      this.playerStats.isGuarding ? 'guard' :
      isMoving ? 'run' : 'idle';
    const isCrucibleAtk = crucibleClip === 'hammer_slam' || crucibleClip === 'slag_burst';
    const isVaneAtk = vaneClip === 'shield_bash' || vaneClip === 'verdict_slash';
    const isMalphasAtk = malphasClip === 'solar_combo' || malphasClip === 'ley_del_deseo';
    const isAstarothAtk = astarothClip === 'meteor_storm' || astarothClip === 'black_sun_burst';
    this.modelLoader3D.setClipState(this.activeHero === 'khaterine' ? 'khaterine' : 'thomas', heroGlbState);
    this.modelLoader3D.setClipState('crucible_guardian', this.crucibleGuardianEncounter.isDefeated ? 'death' : isCrucibleAtk ? 'attack' : 'idle');
    this.modelLoader3D.setClipState('captain_vane', this.captainVaneEncounter.isDefeated ? 'death' : isVaneAtk ? 'attack' : 'idle');
    this.modelLoader3D.setClipState('rex_malphas', this.rexMalphasEncounter.isDefeated ? 'death' : isMalphasAtk ? 'attack' : 'idle');
    this.modelLoader3D.setClipState('astaroth', this.astarothEncounter.isDefeated ? 'death' : isAstarothAtk ? 'attack' : 'idle');
  }

  public toggleDesignsModal(): void {
    if (!this.designsModalEl) return;
    this.isDesignsModalOpen = !this.isDesignsModalOpen;
    if (this.isDesignsModalOpen) {
      this.releaseAllInputs();
      this.designsModalEl.style.display = 'block';
      this.renderDesignsModal();
      this.audio.playSfx('menu_select');
    } else {
      this.designsModalEl.style.display = 'none';
      this.audio.playSfx('menu_select');
    }
  }

  private renderDesignsModal(): void {
    if (!this.designsModalEl) return;
    const grid = this.designsModalEl.querySelector('#p3d-designs-grid') as HTMLDivElement | null;
    if (!grid || grid.children.length > 0) return;

    VISUAL_PACK_3D_CONCEPTS.forEach(concept => {
      const card = document.createElement('div');
      card.style.cssText = `
        background: rgba(24, 15, 38, 0.94);
        border: 1px solid #9944cc;
        border-radius: 5px;
        padding: 6px;
        display: flex;
        flex-direction: column;
        gap: 4px;
      `;
      card.innerHTML = `
        <img src="${resolvePublicAssetUrl(concept.url)}" alt="${concept.title}" style="width: 100%; height: 105px; object-fit: contain; background: #0d0914; border-radius: 3px; border: 1px solid #4a2c66;" />
        <div style="font-size: 7.5px; font-weight: bold; color: #ffd700; text-align: center;">${concept.title}</div>
      `;
      grid.appendChild(card);
    });
  }

  public exit(): void {
    this.destroy();
    if (this.onExitCallback) {
      this.onExitCallback();
    }
  }

  public destroy(): void {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }

    this.cameraOcclusionResolver.dispose();
    this.i18nDomTranslator?.dispose();
    this.i18nDomTranslator = null;
    this.visualDesigns.dispose();
    this.combatVfx?.dispose();
    this.audio.stopBgm(true);

    this.releaseAllInputs();

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    if (this.renderer && this.renderer.domElement) {
      this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
      window.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
    }

    this.floatingTexts.forEach(t => t.el.remove());
    this.floatingTexts = [];

    if (this.uiOverlay) {
      this.uiOverlay.remove();
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}
