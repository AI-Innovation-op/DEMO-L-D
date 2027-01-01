import Phaser from 'phaser';
import { Character } from '../../domain/character/Character';
import { CharacterId, CharacterState } from '../../domain/character/CharacterEnums';
import { Enemy } from '../../domain/enemy/Enemy';
import { Boss, BossPhaseType } from '../../domain/boss/Boss';
import { ShalemCompanion } from '../../domain/companion/ShalemCompanion';
import { Vector2 } from '../../domain/shared/Vector2';
import { CombatUseCases } from '../../application/usecases/CombatUseCases';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import { DialogueRepository } from '../../infrastructure/dialogue/DialogueRepository';
import { HUDScene } from './HUDScene';
import { StoryProgress } from '../../domain/story/StoryProgress';
import { ProphecyRepository } from '../../domain/mission/Mission';
import { Weapon } from '../../domain/weapon/Weapon';
import { SessionStateStore } from '../../domain/save/SessionStateStore';
import { CrossModeSaveBridge } from '../../domain/save/CrossModeSaveBridge';
import { EventBus } from '../../domain/shared/DomainEvent';
import { FinisherStyle, FinisherTriggeredEvent } from '../../domain/combat/CombatTypes';
import {
  getVisualPackAnimOrigin,
  registerVisualPackAnimations,
  resolveWeaponIconKey2D
} from '../assets/VisualPackCatalog';
import { GamepadInputAdapter3D } from '../../infrastructure/input/GamepadInputAdapter3D';
import {
  WORLD_2D,
  computeFacingFlipX,
  computeDepthScale2D,
  clampWorldX2D,
  clampWorldY2D,
  resolveActEnemyClearInfo
} from './SpriteOrientation2D';
import {
  ACT4_GUILT_MIRRORS_2D,
  CanonEvents2DTracker,
  GuiltMirrorSpec2D
} from '../../domain/combat/CanonEvents2DState';
import {
  ARROW_SPECS_2D,
  ArrowType2D,
  ComboChain2D,
  ComboStepSpec2D,
  PerfectDodgeTracker2D,
  cycleArrowType2D,
  resolveDestructibleDrop2D
} from '../../domain/combat/Combat2DFluidity';
import {
  HD_ZOOM_2D,
  configureHDSceneCamera,
  vpX2D,
  vpY2D
} from '../ui/CrispTextPipeline';
import { Boss2DMechanicsController } from '../../domain/combat/Boss2DMechanics';

export class GameScene extends Phaser.Scene {
  // Dual Characters (Thomas & Khaterine)
  public player!: Character;
  public allyChar!: Character;
  private shalem!: ShalemCompanion;
  private audio!: WebAudioSoundAdapter;
  private dialogues!: DialogueRepository;
  public storyProgress: StoryProgress = new StoryProgress();
  private isInvulnerable: boolean = false;

  // Visual Sprites & Ground Shadows
  private bgImage!: Phaser.GameObjects.Image;
  private currentSectorCompassLabel: string = '📍 ATRIO DE SAN JUDE (CAP. I) · 🐈‍⬛ Habla con Padre Cedric [E] o sube al Roble';
  private gamepadAdapter: GamepadInputAdapter3D = new GamepadInputAdapter3D();
  private playerSprite!: Phaser.GameObjects.Sprite;
  private playerShadow!: Phaser.GameObjects.Ellipse;
  private allySprite!: Phaser.GameObjects.Sprite;
  private allyShadow!: Phaser.GameObjects.Ellipse;
  private shalemSprite!: Phaser.GameObjects.Sprite;
  private shalemShadow!: Phaser.GameObjects.Ellipse;

  // Particle Systems & 2.5D Parallax / Dynamic Weather
  private emberParticles!: Phaser.GameObjects.Particles.ParticleEmitter;
  private weatherEmitter2D?: Phaser.GameObjects.Particles.ParticleEmitter;
  private parallaxElements2D: Phaser.GameObjects.GameObject[] = [];

  // Active Entities
  private enemies: Enemy[] = [];
  private enemySprites: Map<string, Phaser.GameObjects.Sprite> = new Map();
  private enemyShadows: Map<string, Phaser.GameObjects.Ellipse> = new Map();
  private enemyHpBars: Map<string, { bg: Phaser.GameObjects.Rectangle; hpFill: Phaser.GameObjects.Rectangle; postureFill: Phaser.GameObjects.Rectangle }> = new Map();
  private droppedWeaponSprites: Map<string, Phaser.GameObjects.Container> = new Map();
  private scenarioProps: Phaser.GameObjects.GameObject[] = [];

  // Tactical Healing Flasks (Bálsamos de la Doncella [H] / LT), Alchemy Cauldron & Act I Optional Sub-Incursions
  private maidenBalmsCount: number = 3;
  private maxMaidenBalms: number = 3;
  private cauldronCooldownUntilMs2D: number = 0;
  public activeSubZone2D: 'none' | 'san_jude_crypts' | 'black_willow_forest' = 'none';
  private act1MorwennaClearedBeforeSubZone2D: boolean = false;
  private hasClearedCryptIncursion2D: boolean = false;
  private hasClearedWillowIncursion2D: boolean = false;
  private isSubZoneCleared2D: boolean = false;
  private returnFromSubZoneX2D?: number;
  private postHitInvulnTimer: number = 0;

  // Boss
  private currentBoss?: Boss;
  private bossSprite?: Phaser.GameObjects.Sprite;
  private bossShadow?: Phaser.GameObjects.Ellipse;
  private bossMarker?: Phaser.GameObjects.Text;
  private bossMarkerTween?: Phaser.Tweens.Tween;

  // NPC: Elowen de Oakhaven
  private elowenSprite?: Phaser.GameObjects.Sprite;
  private elowenShadow?: Phaser.GameObjects.Ellipse;
  private elowenBadge?: Phaser.GameObjects.Text;
  private hasTalkedToElowen: boolean = false;

  // NPC: Padre Cedric
  private cedricSprite?: Phaser.GameObjects.Sprite;
  private cedricShadow?: Phaser.GameObjects.Ellipse;
  private hasTalkedToCedric: boolean = false;
  private hasRosarioCedric: boolean = false;

  // Dropped Censer (Lamento de Oakhaven)
  private droppedCenserSprite?: Phaser.GameObjects.Image;
  private droppedCenserShadow?: Phaser.GameObjects.Ellipse;
  private droppedCenserMarker?: Phaser.GameObjects.Text;
  private droppedCenserTween?: Phaser.Tweens.Tween;

  // Inventory & Prophecy State
  public prophecy: ProphecyRepository = new ProphecyRepository();
  public unlockedWeaponIds: string[] = ['short_sword'];

  // Combat Mastery: Perfect Parry & Alba Gris
  private lastGuardPressTime: number = 0;
  private hasAlbaGrisAwakened: boolean = false;

  // Opción B: Deep 2D Combat Fluidity (3-Hit Combos, 3 Elemental Arrows, Perfect Dodge & Destructibles)
  public comboChain2D: ComboChain2D = new ComboChain2D(950);
  public activeArrowType2D: ArrowType2D = 'abyssal';
  public perfectDodge2D: PerfectDodgeTracker2D = new PerfectDodgeTracker2D();
  private destructibleProps2D: Array<{
    sprite: Phaser.GameObjects.Sprite;
    shadow: Phaser.GameObjects.Ellipse;
    x: number;
    y: number;
    kind: 'wood' | 'stone';
    broken: boolean;
  }> = [];
  private keyR!: Phaser.Input.Keyboard.Key;

  // Phase 2 & 3 2.5D Mechanics (Acts II - V) + Opción A Canonical Events & Epilogue
  public canonEvents2D: CanonEvents2DTracker = new CanonEvents2DTracker();
  private barnSlabSprite2D?: Phaser.GameObjects.Sprite;
  private barnSlabLabel2D?: Phaser.GameObjects.Text;
  private guiltMirrors2D: Array<{
    spec: GuiltMirrorSpec2D;
    sprite: Phaser.GameObjects.Sprite;
    label: Phaser.GameObjects.Text;
    shattered: boolean;
  }> = [];
  private activeMirrorIndex2D?: 1 | 2 | 3;
  private spikeTraps2D: Array<{
    sprite: Phaser.GameObjects.Sprite;
    x: number;
    y: number;
    state: 'inactive' | 'warning' | 'deployed' | 'cooldown';
    timerMs: number;
    hitThisCycle: boolean;
  }> = [];
  private isDilemmaModalOpen2D: boolean = false;
  private isEclipseEndingView2D: boolean = false;
  private dilemmaModalContainer?: Phaser.GameObjects.Container;
  private dilemmaFocusIndex2D: number = 0;
  private martinSprite?: Phaser.GameObjects.Sprite;
  private tobiasSprite?: Phaser.GameObjects.Sprite;
  private bridgeAlliesAttackTimer2D: number = 0;
  private martinAttackAnimLockMs2D: number = 0;
  private narcoticBraziers2D: Array<{ sprite: Phaser.GameObjects.Sprite; x: number; y: number; destroyed: boolean }> = [];
  private destroyedBraziers2DCount: number = 0;
  private isShalemLion2DActive: boolean = false;
  private shalemLion2DTimer: number = 0;
  private shalemLionActionLockMs2D: number = 0;
  private bossSpecialAnimLockMs2D: number = 0;
  private bossAlternateStrikeToggle2D: boolean = false;
  private khaterineEchoCooldownMs2D: number = 0;
  private heroActionAnimLockMs2D: number = 0;
  private dawnBirthSprite2D?: Phaser.GameObjects.Sprite;
  private firstDawnOverlay2D?: Phaser.GameObjects.Rectangle;
  public bossMechanics2D: Boss2DMechanicsController = new Boss2DMechanicsController();
  private activeSlagPools2D: Array<{
    ring: Phaser.GameObjects.Ellipse;
    core: Phaser.GameObjects.Ellipse;
    x: number;
    y: number;
    remainingMs: number;
    tickTimerMs: number;
  }> = [];
  private activeMalphasDecoys2D: Array<{
    clone: Phaser.GameObjects.Sprite;
    ring: Phaser.GameObjects.Arc;
    x: number;
    y: number;
    timerMs: number;
  }> = [];

  // Game Over Modal State
  private isGameOverModalOpen: boolean = false;
  private gameOverContainer?: Phaser.GameObjects.Container;
  private gameOverFocusIndex: number = 0;
  private gameOverButtons: { bg: Phaser.GameObjects.Rectangle; text: Phaser.GameObjects.Text; action: () => void }[] = [];

  // Proximity Interaction
  private activeInteractionTarget?: string;
  private activeInteractionType?:
    | 'finisher'
    | 'elowen'
    | 'cedric'
    | 'cauldron'
    | 'crypt_incursion'
    | 'subzone_return'
    | 'subzone_advance'
    | 'censer'
    | 'shalem'
    | 'ally'
    | 'weapon'
    | 'barn_slab'
    | 'guilt_mirror'
    | 'epilogue_credits';
  private floatingPromptBadge?: Phaser.GameObjects.Text;

  // Finisher & Hit-Stop Mechanics
  private isFinisherActive: boolean = false;
  private finisherTarget?: { isBoss: boolean; enemy?: Enemy; boss?: Boss; sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image };
  private isHitStopped: boolean = false;
  private hitStopTimer: number = 0;
  private hitStopTargetSprite?: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
  private hitStopOriginalX: number = 0;

  // Environment & Scenarios
  private currentScenario: number = 1;
  private initialScenario: number = 1;

  // Floating text / Shalem dialogue balloon
  private shalemBalloonText!: Phaser.GameObjects.Text;
  private shalemBalloonBg!: Phaser.GameObjects.Rectangle;
  private shalemBalloonTimer: number = 0;

  // Input Keys
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private keyJ!: Phaser.Input.Keyboard.Key; // Light Attack
  private keyK!: Phaser.Input.Keyboard.Key; // Heavy Attack
  private keyL!: Phaser.Input.Keyboard.Key; // Guard
  private keySpace!: Phaser.Input.Keyboard.Key; // Dodge
  private keyTab!: Phaser.Input.Keyboard.Key; // Swap Thomas/Khaterine
  private keyT!: Phaser.Input.Keyboard.Key; // Throw Weapon
  private keyQ!: Phaser.Input.Keyboard.Key; // Throw Weapon alias
  private keyE!: Phaser.Input.Keyboard.Key; // Interact / Talk / Pick up
  private keyH!: Phaser.Input.Keyboard.Key; // Quick Heal (Bálsamo de la Doncella)
  private keyM!: Phaser.Input.Keyboard.Key; // Shalem Minigame
  private keyP!: Phaser.Input.Keyboard.Key; // Menu Modal
  private keyI!: Phaser.Input.Keyboard.Key; // Inventory & Prophecy
  private keyC!: Phaser.Input.Keyboard.Key; // Character Dialogue
  private keyN!: Phaser.Input.Keyboard.Key; // Mute Audio
  private key1!: Phaser.Input.Keyboard.Key;
  private key2!: Phaser.Input.Keyboard.Key;
  private key3!: Phaser.Input.Keyboard.Key;
  private key4!: Phaser.Input.Keyboard.Key;
  private key5!: Phaser.Input.Keyboard.Key;
  private key6!: Phaser.Input.Keyboard.Key;
  private keyEnter!: Phaser.Input.Keyboard.Key;

  // Act Transition and Exit Portal state
  private isActCleared: boolean = false;
  private isTransitioningAct: boolean = false;
  private exitPortalMarker?: Phaser.GameObjects.Text;
  private exitPortalZone?: Phaser.GameObjects.Ellipse;
  private exitPortalTween?: Phaser.Tweens.Tween;
  private victoryBannerBg?: Phaser.GameObjects.Rectangle;
  private victoryBannerTitle?: Phaser.GameObjects.Text;
  private victoryBannerPrompt?: Phaser.GameObjects.Text;

  // Combat Timers
  private attackCooldown: number = 0;
  private bossAttackTimer: number = 0;
  private timeSinceLastHit: number = 0;

  // Combat Depth & Telegraph Indicators (Segunda Entrega)
  private targetFocusMarker?: Phaser.GameObjects.Text;
  private enemyWarningBadges: Map<string, Phaser.GameObjects.Text> = new Map();
  private bossWarningBadge?: Phaser.GameObjects.Text;
  private bossShieldAura?: Phaser.GameObjects.Arc;
  private activeFlamePillars: Array<{ warningCircle: Phaser.GameObjects.Arc; timer: number; x: number; y: number; hasExploded: boolean }> = [];
  private pillarSpawnTimer: number = 0;
  private kitingTimer: number = 0;
  private rangedHitsOnBoss: number = 0;

  // Training Trial (Safe Zone with Shalem)
  private isTutorialActive: boolean = false;
  private tutorialStep: number = 0;
  private tutorialDummy?: Phaser.GameObjects.Sprite;
  private tutorialDummyShadow?: Phaser.GameObjects.Ellipse;
  private tutorialTargetRing?: Phaser.GameObjects.Ellipse;
  private tutorialBannerBg?: Phaser.GameObjects.Rectangle;
  private tutorialBannerText?: Phaser.GameObjects.Text;
  private tutorialSkipPrompt?: Phaser.GameObjects.Text;
  private tutorialHits: number = 0;
  private shouldPlayOakhavenTraining: boolean = false;
  private keyEsc!: Phaser.Input.Keyboard.Key;

  constructor() {
    super('GameScene');
  }

  public init(data: {
    characterId?: CharacterId;
    scenarioIndex?: number;
    subZone2D?: 'none' | 'san_jude_crypts' | 'black_willow_forest';
    act1MorwennaCleared?: boolean;
    cryptCleared?: boolean;
    willowCleared?: boolean;
    returnX2D?: number;
    maxBalms2D?: number;
  }): void {
    const session = SessionStateStore.getInstance();
    const charId = data.characterId || session.leaderId || 'thomas';
    this.initialScenario = data.scenarioIndex || session.currentAct || 1;
    this.activeSubZone2D = data.subZone2D || 'none';
    this.act1MorwennaClearedBeforeSubZone2D = data.act1MorwennaCleared ?? false;
    this.hasClearedCryptIncursion2D = data.cryptCleared ?? false;
    this.hasClearedWillowIncursion2D = data.willowCleared ?? false;
    this.returnFromSubZoneX2D = data.returnX2D;
    this.maxMaidenBalms = data.maxBalms2D ?? (this.hasClearedWillowIncursion2D ? 4 : 3);
    this.isSubZoneCleared2D = false;
    this.cauldronCooldownUntilMs2D = 0;

    if (charId === 'thomas') {
      this.player = Character.createThomas();
      this.allyChar = Character.createKhaterine();
    } else {
      this.player = Character.createKhaterine();
      this.allyChar = Character.createThomas();
    }

    // Hydrate characters from persistent session so level, EXP and weapons are preserved across acts!
    session.hydrateCharacter(this.player, true);
    session.hydrateCharacter(this.allyChar, true);

    this.shalem = new ShalemCompanion();
    this.audio = WebAudioSoundAdapter.getInstance();
    this.dialogues = new DialogueRepository();

    // Reset scene lifecycle and transition state flags so new acts are fully playable!
    this.isTransitioningAct = false;
    this.isActCleared = false;
    this.isInvulnerable = false;
    this.attackCooldown = 0;
    this.bossAttackTimer = 0;
    this.timeSinceLastHit = 0;
    this.enemies = [];
    this.enemySprites.clear();
    this.enemyShadows.clear();
    this.enemyHpBars.clear();
    this.maidenBalmsCount = this.maxMaidenBalms;
    this.postHitInvulnTimer = 0;
    this.droppedWeaponSprites.clear();
    this.currentBoss = undefined;
    this.bossSprite = undefined;
    this.bossShadow = undefined;
    this.bossMarker = undefined;
    this.bossMarkerTween = undefined;
    this.exitPortalZone = undefined;
    this.exitPortalMarker = undefined;
    this.exitPortalTween = undefined;
    this.victoryBannerBg = undefined;
    this.victoryBannerTitle = undefined;
    this.victoryBannerPrompt = undefined;
    this.floatingPromptBadge = undefined;
    this.isGameOverModalOpen = false;
    this.gameOverContainer = undefined;
    this.isDilemmaModalOpen2D = false;
    this.isEclipseEndingView2D = false;
    this.dilemmaModalContainer = undefined;
    this.guiltMirrors2D = [];
    this.barnSlabSprite2D = undefined;
    this.barnSlabLabel2D = undefined;
    this.spikeTraps2D = [];
    this.activeMirrorIndex2D = undefined;
    this.comboChain2D.reset();
    this.perfectDodge2D.reset();
    this.destructibleProps2D = [];
    this.weatherEmitter2D?.destroy();
    this.weatherEmitter2D = undefined;
    this.parallaxElements2D.forEach(el => el.destroy());
    this.parallaxElements2D = [];
    if (this.initialScenario === 1 && this.activeSubZone2D === 'none' && !this.returnFromSubZoneX2D) {
      this.canonEvents2D.resetAll();
    }
    this.lastGuardPressTime = 0;
    this.hasAlbaGrisAwakened = false;
    this.targetFocusMarker = undefined;
    this.enemyWarningBadges.clear();
    this.bossWarningBadge = undefined;
    this.bossShieldAura = undefined;
    this.activeFlamePillars = [];
    this.pillarSpawnTimer = 0;
    this.kitingTimer = 0;
    this.rangedHitsOnBoss = 0;
    this.isTutorialActive = false;
    this.tutorialStep = 0;
    this.tutorialDummy = undefined;
    this.tutorialDummyShadow = undefined;
    this.tutorialTargetRing = undefined;
    this.tutorialBannerBg = undefined;
    this.tutorialBannerText = undefined;
    this.tutorialSkipPrompt = undefined;
    this.tutorialHits = 0;
  }

  public create(): void {
    // 0. Configure 1280x720 HD 2x world camera & reset FX
    configureHDSceneCamera(this, 'world2d');
    this.cameras.main.resetFX();
    this.cameras.main.fadeIn(300, 0, 0, 0);
    this.isTransitioningAct = false;
    this.isActCleared = false;

    // 1. Seamless Panoramic 2.5D Multi-Sector Background (1180x360 across 4 connected canonical sub-sectors)
    this.bgImage = this.add.image(0, 0, 'bg_oakhaven')
      .setOrigin(0, 0)
      .setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT)
      .setDepth(0);

    // 2. Atmospheric Fog Particles
    this.add.particles(320, 270, 'particle_fog', {
      speedX: { min: -15, max: 15 },
      speedY: { min: -5, max: 5 },
      scale: { start: 1, end: 1.8 },
      alpha: { start: 0.28, end: 0 },
      lifespan: 4000,
      frequency: 650
    }).setDepth(5);

    // 3. Floating Ember Particles from Bonfires
    this.emberParticles = this.add.particles(555, 224, 'particle_ember', {
      speedX: { min: -25, max: 35 },
      speedY: { min: -40, max: -90 },
      scale: { start: 1.1, end: 0.2 },
      alpha: { start: 0.85, end: 0 },
      lifespan: 1600,
      frequency: 180
    }).setDepth(6);

    // 4. Setup audio BGM
    this.audio.playBgm('bgm_oakhaven_night');

    // 4.1 Atmospheric Vignette (Fixed to camera viewport)
    this.add.image(vpX2D(320), vpY2D(180), 'fx_vignette').setDisplaySize(640, 360).setDepth(350).setAlpha(0.55).setScrollFactor(0);

    // 4.2 Register All Multi-Frame Animations from the Visual Pack
    registerVisualPackAnimations(this);

    // 5. Player & Shadows (2.5D Depth Arena — standardized positive scale + setFlipX)
    const initX = 110;
    const initY = 260;
    this.player.position = new Vector2(initX, initY);
    const initScale = computeDepthScale2D(initY);

    this.playerShadow = this.add.ellipse(initX, initY, 26, 8, 0x000000, 0.45).setDepth(initY - 1).setScale(initScale);
    const playerTex = this.player.id === 'thomas' ? 'thomas_idle' : 'khaterine_idle';
    const playerOriginY = 0.9375;
    this.playerSprite = this.normalizeSprite(
      this.add.sprite(initX, initY, playerTex, 0),
      64,
      64,
      0.5,
      playerOriginY
    ).setDepth(initY);
    this.playerSprite.setScale(initScale);
    this.playerSprite.setFlipX(this.player.facingDirection < 0);
    this.playAnimSafe(this.playerSprite, playerTex);

    // Configure 2.5D Scrolling Camera Follow across the 1180x360 multi-sector world
    this.cameras.main.setBounds(0, 0, WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
    this.cameras.main.startFollow(this.playerSprite, true, 0.12, 0.12);

    // 6. Ally Companion (Walking alongside in 2.5D)
    const allyInitX = 65;
    const allyInitY = 252;
    this.allyChar.position = new Vector2(allyInitX, allyInitY);
    const allyScale = computeDepthScale2D(allyInitY);
    this.allyShadow = this.add.ellipse(allyInitX, allyInitY, 24, 7, 0x000000, 0.4).setDepth(allyInitY - 1).setScale(allyScale);
    const allyTex = this.allyChar.id === 'thomas' ? 'thomas_idle' : 'khaterine_idle';
    const allyOriginY = 0.9375;
    this.allySprite = this.normalizeSprite(
      this.add.sprite(allyInitX, allyInitY, allyTex, 0),
      64,
      64,
      0.5,
      allyOriginY
    ).setAlpha(0.95).setDepth(allyInitY);
    this.allySprite.setScale(allyScale);
    this.playAnimSafe(this.allySprite, allyTex);

    // 7. Shalem Sprite (Animated Cat Companion in 2.5D)
    const catInitX = 85;
    const catInitY = 268;
    const catScale = computeDepthScale2D(catInitY);
    this.shalemShadow = this.add.ellipse(catInitX, catInitY, 20, 6, 0x000000, 0.45).setDepth(catInitY - 1).setScale(catScale);
    const shalemKey = this.textures.exists('shalem_sit_idle') ? 'shalem_sit_idle' : 'shalem_cat';
    this.shalemSprite = this.normalizeSprite(
      this.add.sprite(catInitX, catInitY, shalemKey, 0),
      36,
      36,
      0.5,
      0.92
    ).setDepth(catInitY);
    this.playAnimSafe(this.shalemSprite, 'shalem_sit_idle');

    // 8. Minimal Floating Target Marker (detailed [E] prompt sits cleanly in HUDScene to avoid duplicate text!)
    this.floatingPromptBadge = this.add.text(0, 0, '▼', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2
    }).setOrigin(0.5).setDepth(340).setVisible(false);

    // 9. Shalem Dialogue Balloon (Fixed to camera viewport, auto-wrapped in Cormorant Garamond HD!)
    this.shalemBalloonBg = this.add.rectangle(vpX2D(320), vpY2D(292), 556, 32, 0x0d0818, 0.95)
      .setStrokeStyle(1.4, 0xd4af37)
      .setDepth(345)
      .setScrollFactor(0)
      .setVisible(false);

    this.shalemBalloonText = this.add.text(vpX2D(320), vpY2D(292), '', {
      fontFamily: 'Cormorant Garamond, Georgia, serif',
      fontSize: '10.5px',
      color: '#ffe89e',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: 530 }
    }).setOrigin(0.5).setDepth(346).setScrollFactor(0).setVisible(false);

    // 10. Setup Inputs
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.keyA = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);
      this.keyW = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      this.keyS = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S);
      this.keyJ = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.J);
      this.keyK = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.K);
      this.keyL = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L);
      this.keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.keyTab = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TAB);
      this.keyT = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.T);
      this.keyQ = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
      this.keyR = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
      this.keyE = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
      this.keyH = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.H);
      this.keyM = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.M);
      this.keyP = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P);
      this.keyI = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.I);
      this.keyC = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.C);
      this.keyN = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.N);
      this.key1 = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ONE);
      this.key2 = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.TWO);
      this.key3 = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.THREE);
      this.key4 = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR);
      this.key5 = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.FIVE);
      this.key6 = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SIX);
      this.keyEnter = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
      this.keyEsc = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    }

    // 10.1 Ground Target & Depth Alignment Focus Marker
    this.targetFocusMarker = this.add.text(0, 0, '▼ [EN LA MIRA] ▼', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(350).setVisible(false);

    // 11. Launch HUDScene if not already running & reset stuck keys on scene resume
    if (!this.scene.isActive('HUDScene')) {
      this.scene.launch('HUDScene');
    } else {
      this.scene.setVisible(true, 'HUDScene');
    }
    this.events.off('resume');
    this.events.on('resume', () => {
      this.input.keyboard?.resetKeys();
      if (this.scene.isActive('HUDScene')) {
        this.scene.setVisible(true, 'HUDScene');
      }
    });

    // Load Initial Scenario (Oakhaven, Londinium or Catedral Invertida)
    this.loadScenario(this.initialScenario);
  }

  public update(_time: number, delta: number): void {
    // 1. Arcade Hit-Stop Processing (Crunchy physical impact pause)
    if (this.isHitStopped) {
      this.hitStopTimer -= delta;
      if (this.hitStopTargetSprite && this.hitStopTargetSprite.active) {
        this.hitStopTargetSprite.x = this.hitStopOriginalX + (Math.random() * 4 - 2);
      }
      if (this.hitStopTimer <= 0) {
        this.isHitStopped = false;
        this.clearHitStopJitter();
      }
      return;
    }

    // 2. Cinematic Finisher lock
    if (this.isFinisherActive) {
      return;
    }

    // 2.5 Chapter XX Moral Dilemma Modal lock (Act V Altar of Communion)
    if (this.isDilemmaModalOpen2D) {
      this.handleDilemmaModalInput();
      return;
    }

    if (this.isTransitioningAct) {
      return;
    }

    if (this.player.state === CharacterState.DEAD) {
      if (!this.isGameOverModalOpen) {
        this.triggerGameOver();
      } else {
        this.handleGameOverInput();
      }
      return;
    }

    this.timeSinceLastHit += delta;
    if (this.postHitInvulnTimer > 0) {
      this.postHitInvulnTimer = Math.max(0, this.postHitInvulnTimer - delta);
    }
    // Posture (Guardia / Escudo) regenerates smoothly if not hit for 2.2 seconds!
    if (this.timeSinceLastHit >= 2200 && this.player.stats.posture < this.player.stats.maxPosture) {
      this.player.stats.restorePosture(22 * (delta / 1000));
    }

    this.perfectDodge2D.update(delta);
    const enemyDelta = delta * this.perfectDodge2D.getEnemyDeltaScale();

    this.handleInput(delta);
    if (this.isTutorialActive) {
      this.updateTraining(delta);
    }
    this.updateShalemAndAlly(delta);
    this.updateEnemies(enemyDelta);
    this.updateBoss(enemyDelta);
    this.updateSpikeTraps2D(delta);
    this.updateDroppedWeapons();
    this.updateProximityInteractions();

    // Proximity next-level auto-transition when walking into the eastern exit portal of a cleared act or sub-zone!
    const exitTriggerX = this.exitPortalZone ? this.exitPortalZone.x - 22 : WORLD_2D.MAX_X - 35;
    if (this.activeSubZone2D !== 'none') {
      if (this.isSubZoneCleared2D && !this.isTransitioningAct && this.exitPortalZone && this.player.position.x >= exitTriggerX) {
        this.advanceFromClearedSubZone2D();
        return;
      }
    } else if (this.isActCleared && !this.isTransitioningAct && this.player.position.x >= exitTriggerX) {
      if (this.currentScenario === 6) {
        this.launchFinalCreditsFromEpilogue();
        return;
      }
      const nextAct = this.currentScenario < 5 ? (this.currentScenario + 1) : 6;
      this.clearActExit();
      this.transitionToActWithLoading(nextAct);
      return;
    }

    // Sync HUD with active character, dynamic interaction target, bottom sector compass, balms & 2D combat mastery
    const hud = this.scene.get('HUDScene') as HUDScene;
    if (hud && this.scene.isActive('HUDScene')) {
      hud.updateHUD(
        this.player,
        this.currentBoss,
        this.storyProgress,
        this.activeInteractionTarget,
        this.allyChar.name,
        this.currentSectorCompassLabel,
        this.maidenBalmsCount,
        this.activeArrowType2D,
        this.perfectDodge2D.isCounterReady(),
        this.comboChain2D.getCurrentStep()
      );
    }
  }

  private handleInput(delta: number): void {
    if (this.attackCooldown > 0) {
      this.attackCooldown -= delta;
    }

    const gp = this.gamepadAdapter.poll();

    // Quick Next-Level actions when Sub-Zone or Act is cleared
    if (this.activeSubZone2D !== 'none' && this.isSubZoneCleared2D && !this.isTransitioningAct) {
      if (
        (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
        (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace))
      ) {
        this.advanceFromClearedSubZone2D();
        return;
      }
    } else if (this.isActCleared && !this.isTransitioningAct) {
      if (
        (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
        (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace) && this.currentScenario !== 6)
      ) {
        if (this.currentScenario === 6) {
          this.launchFinalCreditsFromEpilogue();
          return;
        }
        const nextAct = this.currentScenario < 5 ? (this.currentScenario + 1) : 6;
        this.clearActExit();
        this.transitionToActWithLoading(nextAct);
        return;
      }
      const nearExit = this.exitPortalZone ? Math.abs(this.player.position.x - this.exitPortalZone.x) < 75 : this.player.position.x > WORLD_2D.MAX_X - 100;
      if (((this.keyE && Phaser.Input.Keyboard.JustDown(this.keyE)) || gp.interactOrConfirmPressed) && nearExit) {
        if (this.currentScenario === 6) {
          this.launchFinalCreditsFromEpilogue();
          return;
        }
        const nextAct = this.currentScenario < 5 ? (this.currentScenario + 1) : 6;
        this.clearActExit();
        this.transitionToActWithLoading(nextAct);
        return;
      }
    }

    // Switch Scenario keys (now route cleanly through transitionToActWithLoading!)
    if (Phaser.Input.Keyboard.JustDown(this.key1)) {
      this.clearActExit();
      this.transitionToActWithLoading(1);
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.key2)) {
      this.clearActExit();
      this.transitionToActWithLoading(2);
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.key3)) {
      this.clearActExit();
      this.transitionToActWithLoading(3);
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.key4)) {
      this.clearActExit();
      this.transitionToActWithLoading(4);
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.key5)) {
      this.clearActExit();
      this.transitionToActWithLoading(5);
      return;
    }
    if (this.key6 && Phaser.Input.Keyboard.JustDown(this.key6)) {
      this.clearActExit();
      this.transitionToActWithLoading(6);
      return;
    }

    // Swap Character with [TAB] or Gamepad RT
    if (Phaser.Input.Keyboard.JustDown(this.keyTab) || gp.swapHeroPressed) {
      this.swapActiveCharacter();
      return;
    }

    // Open Menu Modal with [P] or Gamepad Start
    if (Phaser.Input.Keyboard.JustDown(this.keyP) || gp.pausePressed) {
      this.scene.pause('GameScene');
      this.scene.launch('MenuModalScene', { player: this.player, audio: this.audio });
      return;
    }

    // Open Arsenal & Prophecy with [I]
    if (this.keyI && Phaser.Input.Keyboard.JustDown(this.keyI)) {
      this.openInventoryScene();
      return;
    }

    // Interactive Character Dialogue with [C]
    if (Phaser.Input.Keyboard.JustDown(this.keyC)) {
      this.scene.pause('GameScene');
      this.scene.launch('CharacterDialogueScene', {
        player: this.player,
        scenarioIndex: this.currentScenario,
        audio: this.audio
      });
      return;
    }

    // Toggle Audio Mute with [N]
    if (Phaser.Input.Keyboard.JustDown(this.keyN)) {
      this.audio.toggleMute();
    }

    // Shalem Minigame [M]
    if (Phaser.Input.Keyboard.JustDown(this.keyM)) {
      if (this.player.levelUp.isMinigameReady) {
        this.scene.pause('GameScene');
        this.scene.launch('ShalemMinigameScene', {
          player: this.player,
          shalem: this.shalem,
          audio: this.audio,
          onWeaponUnlocked: (weaponId: string) => {
            if (!this.unlockedWeaponIds.includes(weaponId)) {
              this.unlockedWeaponIds.push(weaponId);
            }
          }
        });
        return;
      } else {
        this.triggerShalemBalloon("Shalem bosteza: «Aún no has llenado la barra de Level Up, monaguillo. ¡Sigue combatiendo!»");
      }
    }

    // Cycle Khaterine's 3 Elemental Arrows with [R] or Gamepad D-Pad Left / Right
    if ((this.keyR && Phaser.Input.Keyboard.JustDown(this.keyR)) || gp.cycleArrowRightPressed) {
      this.cycleKhaterineArrow2D(1);
    } else if (gp.cycleArrowLeftPressed) {
      this.cycleKhaterineArrow2D(-1);
    }

    // Dodge [SPACE] / Gamepad B — actual forward dash + Perfect Dodge Slow-Mo & +50% Counter-Attack!
    if (Phaser.Input.Keyboard.JustDown(this.keySpace) || gp.dodgeOrBackPressed) {
      if (this.player.startDodge()) {
        this.audio.playSfx('dodge');
        const dashDir = this.player.facingDirection;

        // Check if any nearby enemy or boss is currently telegraphing a WINDUP strike!
        const px = this.playerSprite.x;
        const py = this.playerSprite.y;
        const enemyInWindup = this.enemies.some(
          e => e.isAlive() && e.state === 'WINDUP' && Math.hypot(e.position.x - px, e.position.y - py) < 110
        );
        const bossInWindup = Boolean(
          this.currentBoss &&
          this.currentBoss.health > 0 &&
          this.currentBoss.state === 'WINDUP' &&
          Math.hypot(this.currentBoss.position.x - px, this.currentBoss.position.y - py) < 140
        );
        const isPerfectDodge = this.perfectDodge2D.tryTriggerPerfectDodge(enemyInWindup || bossInWindup);

        if (isPerfectDodge) {
          this.audio.playCosmicChime();
          this.cameras.main.flash(140, 110, 240, 255);
          this.player.stats.restorePosture(this.perfectDodge2D.postureRestoreAmount);
          this.spawnDamageNumber(px, py - 56, '⚡ ¡ESQUIVA PERFECTA! (+50% CONTRAATAQUE)', true, '#7ef5ff');
        }

        // Play Dodge animation from Visual Pack
        const dodgeAnim = this.player.id === 'thomas' ? 'thomas_dodge' : 'khaterine_dodge';
        this.playAnimSafe(this.playerSprite, dodgeAnim, true);

        // Spawn afterimage ghost using positive scale + flipX
        const ghost = this.add.sprite(this.playerSprite.x, this.playerSprite.y, this.playerSprite.texture.key, this.playerSprite.frame?.name ?? 0)
          .setOrigin(0.5, this.playerSprite.originY)
          .setAlpha(isPerfectDodge ? 0.8 : 0.6)
          .setScale(Math.abs(this.playerSprite.scaleX), Math.abs(this.playerSprite.scaleY))
          .setFlipX(this.playerSprite.flipX)
          .setTint(isPerfectDodge ? 0x55f2ff : 0x9933ff)
          .setDepth(this.playerSprite.depth - 1);

        this.tweens.add({
          targets: ghost,
          alpha: 0,
          scaleX: ghost.scaleX * 1.2,
          duration: isPerfectDodge ? 340 : 240,
          onComplete: () => ghost.destroy()
        });

        const targetX = clampWorldX2D(this.playerSprite.x + dashDir * (isPerfectDodge ? 78 : 68));
        this.tweens.add({
          targets: this.playerSprite,
          x: targetX,
          duration: 210,
          ease: 'Cubic.easeOut',
          onUpdate: () => {
            this.player.position = new Vector2(this.playerSprite.x, this.playerSprite.y);
            this.playerShadow.setPosition(this.playerSprite.x, this.playerSprite.y);
          },
          onComplete: () => {
            this.player.position = new Vector2(this.playerSprite.x, this.playerSprite.y);
            this.playerShadow.setPosition(this.playerSprite.x, this.playerSprite.y);
            this.player.finishDodge();
            this.playAnimSafe(this.playerSprite, this.resolveActiveHeroIdleAnim2D());
            if (this.isTutorialActive && this.tutorialStep === 4) {
              this.time.delayedCall(300, () => this.finishTrainingAndSpawnRealEnemies());
            }
          }
        });
        this.tweens.add({
          targets: this.playerSprite,
          alpha: 0.45,
          duration: 105,
          yoyo: true
        });
      }
    }

    // Block [L] / Gamepad LB (Held + Perfect Parry on justPressed)
    const guardHeld = this.keyL.isDown || gp.guardHeld;
    if (guardHeld) {
      if (Phaser.Input.Keyboard.JustDown(this.keyL) || gp.guardJustPressed) {
        this.lastGuardPressTime = this.time.now;
        const guardAnim = this.player.id === 'thomas' ? 'thomas_guard' : 'khaterine_ward';
        this.playAnimSafe(this.playerSprite, guardAnim, true);
      }
      this.player.startBlock();
      this.playerSprite.setTint(0x77aaff);
    } else if (this.player.state === CharacterState.BLOCKING) {
      this.player.stopBlock();
      this.playerSprite.clearTint();
      this.playAnimSafe(this.playerSprite, this.resolveActiveHeroIdleAnim2D());
    }

    if (this.khaterineEchoCooldownMs2D > 0) {
      this.khaterineEchoCooldownMs2D = Math.max(0, this.khaterineEchoCooldownMs2D - delta);
    }
    if (this.heroActionAnimLockMs2D > 0) {
      this.heroActionAnimLockMs2D = Math.max(0, this.heroActionAnimLockMs2D - delta);
    }

    // Light [J] / Heavy [K] Attacks with 3-Hit Combo Chain & Input Buffering!
    const lightJustPressed = Phaser.Input.Keyboard.JustDown(this.keyJ) || gp.lightAttackPressed;
    const heavyJustPressed = Phaser.Input.Keyboard.JustDown(this.keyK) || gp.heavyAttackPressed;

    if (this.attackCooldown <= 0) {
      const buffered = this.comboChain2D.consumeBufferedAttack();
      if (heavyJustPressed || buffered === 'heavy') {
        this.comboChain2D.reset();
        this.executeAttack(true);
        this.attackCooldown = 400;
      } else if (lightJustPressed || buffered === 'light') {
        if (this.player.id === 'thomas' && !this.player.disarmManager.isPlayerDisarmed()) {
          const stepSpec = this.comboChain2D.advanceLightCombo(this.time.now);
          this.executeAttack(false, stepSpec);
          this.attackCooldown = stepSpec.cooldownMs;
        } else {
          this.executeAttack(false);
          this.attackCooldown = 230;
        }
      }
    } else {
      if (heavyJustPressed) {
        this.comboChain2D.bufferAttack('heavy');
      } else if (lightJustPressed) {
        this.comboChain2D.bufferAttack('light');
      }
    }

    // Voluntary Weapon Throw (Thomas) or Coven Echo Vortex (Khaterine) [T] / [Q] / Gamepad RB
    if (Phaser.Input.Keyboard.JustDown(this.keyT) || Phaser.Input.Keyboard.JustDown(this.keyQ) || gp.specialThrowOrEchoPressed) {
      if (this.player.id === 'khaterine') {
        this.executeKhaterineEchoVortex2D();
      } else {
        this.executeWeaponThrow();
      }
      if (this.isTutorialActive && this.tutorialStep === 4) {
        this.time.delayedCall(300, () => this.finishTrainingAndSpawnRealEnemies());
      }
    }

    // Proximity Interaction / Pick Up [E] / Gamepad A
    if (Phaser.Input.Keyboard.JustDown(this.keyE) || gp.interactOrConfirmPressed) {
      this.executeContextInteraction();
    }

    // Quick Heal Flask: Bálsamo de la Doncella [H] / Gamepad LT (+45 HP)
    if ((this.keyH && Phaser.Input.Keyboard.JustDown(this.keyH)) || gp.quickBalmPressed) {
      this.useMaidenBalm2D();
    }

    // 2.5D Movement (WASD / Arrows / Gamepad Left Stick) across 1180x360 Panoramic World
    let moveX = 0;
    let moveY = 0;

    if (this.keyA.isDown || this.cursors.left.isDown) moveX -= 1;
    if (this.keyD.isDown || this.cursors.right.isDown) moveX += 1;
    if (this.keyW.isDown || this.cursors.up.isDown) moveY -= 1;
    if (this.keyS.isDown || this.cursors.down.isDown) moveY += 1;
    if (moveX === 0 && moveY === 0 && (Math.abs(gp.moveX) > 0.1 || Math.abs(gp.moveZ) > 0.1)) {
      moveX = gp.moveX;
      moveY = gp.moveZ;
    }

    if ((Math.abs(moveX) > 0.05 || Math.abs(moveY) > 0.05) &&
        this.player.state !== CharacterState.BLOCKING &&
        this.player.state !== CharacterState.ATTACKING &&
        this.player.state !== CharacterState.DODGING) {

      const mag = Math.hypot(moveX, moveY);
      const normX = moveX / mag;
      const normY = moveY / mag;

      const baseSpeed = this.player.stats.speed;
      const vx = normX * baseSpeed * 1.05 * (delta / 1000);
      const vy = normY * baseSpeed * 0.72 * (delta / 1000);

      const nextX = clampWorldX2D(this.playerSprite.x + vx);
      // Allow climbing elevated terraces: Act I & Epilogue Old Oak Hill (x: 225..425) & Act II Elevated Salt Cell (x: 170..290)
      const isOnElevatedTerrace =
        ((this.currentScenario === 1 || this.currentScenario === 6) && nextX >= 225 && nextX <= 425) ||
        (this.currentScenario === 2 && nextX >= 170 && nextX <= 290);
      const nextY = clampWorldY2D(this.playerSprite.y + vy, isOnElevatedTerrace);

      this.playerSprite.setPosition(nextX, nextY);
      this.player.position = new Vector2(nextX, nextY);

      if (Math.abs(moveX) > 0.08) {
        this.player.facingDirection = moveX > 0 ? 1 : -1;
      }
      this.player.move(moveX, moveY);

      // Play run/walk animation for active hero
      const moveAnim = this.player.id === 'thomas' ? 'thomas_run' : 'khaterine_run';
      this.playAnimSafe(this.playerSprite, moveAnim);

      // 2.5D Perspective Scaling + Unified setFlipX (never negative scaleX!)
      const scale = computeDepthScale2D(nextY);
      this.playerSprite.setScale(scale, scale);
      this.playerSprite.setFlipX(this.player.facingDirection < 0);

      // Depth sorting
      this.playerSprite.setDepth(nextY);
      this.playerShadow.setPosition(nextX, nextY).setDepth(nextY - 1).setScale(scale);
    } else {
      this.player.move(0, 0);
      if (this.player.state !== CharacterState.ATTACKING &&
          this.player.state !== CharacterState.DODGING &&
          this.player.state !== CharacterState.BLOCKING &&
          this.heroActionAnimLockMs2D <= 0) {
        this.playAnimSafe(this.playerSprite, this.resolveActiveHeroIdleAnim2D());
      }
    }

    this.update2DSectorCompass();
  }

  private update2DSectorCompass(): void {
    const px = this.playerSprite.x;
    const py = this.playerSprite.y;
    let label = '';

    if (this.activeSubZone2D === 'san_jude_crypts') {
      label = this.isSubZoneCleared2D
        ? '📍 CRIPTAS DE SAN JUDAS · ✦ Inquisidor purificado · Avanza al este al Bosque del Sauce [E / ENTER]'
        : '📍 CRIPTAS DE SAN JUDAS (CAPS. IV–V) · ⚔ Derrota al Inquisidor Hueco o sube al oeste [E]';
    } else if (this.activeSubZone2D === 'black_willow_forest') {
      label = this.isSubZoneCleared2D
        ? '📍 BOSQUE DEL SAUCE NEGRO · ✦ Bendición del Sauce obtenida · Regresa a Oakhaven al este [E / ENTER]'
        : '📍 BOSQUE DEL SAUCE NEGRO (CAP. VI) · 🌿 Vence al Acechador de Raíces junto al Gran Sauce';
    } else if (this.currentScenario === 1) {
      if (px < 225) {
        label = '📍 ATRIO DE SAN JUDE (CAP. I) · 🐈‍⬛ Habla con Padre Cedric o destila en el Caldero [E]';
      } else if (px <= 425 && py < 215) {
        label = '📍 COLINA DEL VIEJO ROBLE (CAP. II) · 🐈‍⬛ Entrega el Pájaro de Sauce a Elowen [E]';
      } else if (px <= 740) {
        label = '📍 PLAZA DE LA GRAN PIRA (CAP. III) · 🐈‍⬛ Derrota a Madre Morwenna y sus cohortes';
      } else {
        label = '📍 CEMENTERIO Y MAUSOLEO DE SAN JUDAS (CAPS. IV–VI) · 🗝 Desciende a las Criptas [E]';
      }
    } else if (this.currentScenario === 2) {
      if (px < 180 && !this.canonEvents2D.hasOpenedBarnSlab) {
        label = '📍 GRANERO QUEMADO (CAP. VIII) · 🗡 Levanta la losa oculta [E] para el Colmillo del Sauce';
      } else if (px < 380) {
        label = '📍 CELDA DE SAL DE ELOWEN (CAP. VII) · 🐈‍⬛ Habla con Elowen [E] para el Pájaro de Sauce';
      } else {
        label = '📍 GRAN CRISOL DEL CAMPANARIO (CAP. VIII–IX) · 🐈‍⬛ Lanza tu espada [T] o vence al Guardián';
      }
    } else if (this.currentScenario === 3) {
      label = px < 350
        ? '📍 CONVOY EN EL GRAN PUENTE (CAP. X–XI) · 🐈‍⬛ Protege a Elowen y los refugiados'
        : '📍 ARCO CENTRAL DEL PUENTE (CAP. XII–XIII) · 🐈‍⬛ Rompe el escudo del Capitán Vane [K]';
    } else if (this.currentScenario === 4) {
      const mCount = this.canonEvents2D.getShatteredMirrorCount();
      label = px < 470
        ? `📍 SALÓN DE LOS ESPEJOS (CAP. XV) · 🪞 Espejos: ${mCount}/3 · 🌿 Braseros: ${this.destroyedBraziers2DCount}/3`
        : '📍 TRONO ASTRAL DE REX MALPHAS (CAP. XVI–XVII) · 🐈‍⬛ Derrota al Rey Demonio Alaric';
    } else if (this.currentScenario === 6) {
      label = px < 720
        ? '🌅 EPÍLOGO · COLINA DEL VIEJO ROBLE (16 FLORES DEL ALBA) · Habla con Elowen y Cedric [E]'
        : '🌅 SENDERO DEL PRIMER AMANECER · Avanza al Arco Dorado o pulsa [ENTER] para los créditos';
    } else {
      label = px < 340
        ? '📍 ALTAR DE LA COMUNIÓN (CAP. XX) · ✦ Habla con Elowen [E] para elegir el destino de Albion'
        : '📍 EL SOL DEL ABISMO (CAP. XX) · 🐈‍⬛ Derrota a Astaroth para traer el Primer Amanecer';
    }

    this.currentSectorCompassLabel = label;
  }

  private swapActiveCharacter(): void {
    this.audio.playSfx('dodge');
    this.cameras.main.flash(200, 160, 80, 240);

    if (this.playerSprite.anims.isPlaying) {
      this.playerSprite.stop();
    }
    if (this.allySprite.anims.isPlaying) {
      this.allySprite.stop();
    }

    // Swap characters & preserve facing direction cleanly
    const activeFacing = this.player.facingDirection;
    const temp = this.player;
    this.player = this.allyChar;
    this.allyChar = temp;
    this.player.facingDirection = activeFacing;

    // Swap positions
    const oldPlayerX = this.playerSprite.x;
    const oldPlayerY = this.playerSprite.y;
    this.playerSprite.setPosition(this.allySprite.x, this.allySprite.y);
    this.allySprite.setPosition(oldPlayerX, oldPlayerY);

    this.player.position = new Vector2(this.playerSprite.x, this.playerSprite.y);
    this.allyChar.position = new Vector2(this.allySprite.x, this.allySprite.y);

    // Swap textures and play idle animations
    const isPlayerDisarmed = this.player.id === 'thomas' && this.player.disarmManager.isPlayerDisarmed();
    const isAllyDisarmed = this.allyChar.id === 'thomas' && this.allyChar.disarmManager.isPlayerDisarmed();
    const playerTex = this.player.id === 'thomas' ? (isPlayerDisarmed ? 'thomas_unarmed_idle' : 'thomas_idle') : 'khaterine_idle';
    const allyTex = this.allyChar.id === 'thomas' ? (isAllyDisarmed ? 'thomas_unarmed_idle' : 'thomas_idle') : 'khaterine_idle';

    this.playAnimSafe(this.playerSprite, playerTex, true);
    this.playAnimSafe(this.allySprite, allyTex, true);

    this.normalizeSprite(this.playerSprite, 64, 64, 0.5, 0.9);
    this.normalizeSprite(this.allySprite, 64, 64, 0.5, 0.9);
    const pScale = computeDepthScale2D(this.playerSprite.y);
    const aScale = computeDepthScale2D(this.allySprite.y);
    this.playerSprite.setScale(pScale, pScale).setFlipX(this.player.facingDirection < 0).setDepth(this.playerSprite.y);
    this.allySprite.setScale(aScale, aScale).setFlipX(this.player.facingDirection < 0).setDepth(this.allySprite.y);
    this.playerShadow.setPosition(this.playerSprite.x, this.playerSprite.y).setDepth(this.playerSprite.y - 1).setScale(pScale);
    this.allyShadow.setPosition(this.allySprite.x, this.allySprite.y).setDepth(this.allySprite.y - 1).setScale(aScale);

    this.triggerShalemBalloon(
      `Shalem: «¡Ahora juegas como ${this.player.name}! ${this.player.id === 'khaterine' ? '¡Purifica las sombras con tu arco abisal!' : '¡Avanza con tu espada y tus puños!' }»`,
      3500
    );
  }

  private openInventoryScene(): void {
    this.audio.playSfx('menu_select');
    this.scene.pause('GameScene');
    this.scene.launch('InventoryScene', {
      player: this.player,
      allyChar: this.allyChar,
      prophecy: this.prophecy,
      unlockedWeaponIds: this.unlockedWeaponIds,
      hasRosarioCedric: this.hasRosarioCedric,
      activeArrowType: this.activeArrowType2D,
      balmsCount: this.maidenBalmsCount,
      maxBalms: this.maxMaidenBalms,
      onSelectArrowType: (arrow: ArrowType2D) => {
        this.activeArrowType2D = arrow;
      }
    });
  }

  private executeContextInteraction(): void {
    if (this.activeInteractionType === 'finisher') {
      this.executeFinisherSequence();
    } else if (this.activeInteractionType === 'cauldron') {
      this.interactWithElowenCauldron2D();
    } else if (this.activeInteractionType === 'crypt_incursion') {
      this.enterAct1SubZone2D('san_jude_crypts');
    } else if (this.activeInteractionType === 'subzone_return') {
      this.returnFromSubZoneToOakhaven2D();
    } else if (this.activeInteractionType === 'subzone_advance') {
      this.advanceFromClearedSubZone2D();
    } else if (this.activeInteractionType === 'barn_slab') {
      this.interactWithBarnSlab2D();
    } else if (this.activeInteractionType === 'guilt_mirror' && this.activeMirrorIndex2D) {
      this.shatterGuiltMirror2D(this.activeMirrorIndex2D);
    } else if (this.activeInteractionType === 'epilogue_credits') {
      this.launchFinalCreditsFromEpilogue();
    } else if (this.activeInteractionType === 'elowen') {
      this.interactWithElowen();
    } else if (this.activeInteractionType === 'cedric') {
      this.interactWithCedric();
    } else if (this.activeInteractionType === 'censer') {
      this.pickupLamentoOakhaven();
    } else if (this.activeInteractionType === 'weapon') {
      this.executeWeaponPickup();
    } else if (this.activeInteractionType === 'shalem') {
      if (this.currentScenario === 6) {
        this.canonEvents2D.recordEpilogueConversation('shalem');
        this.storyProgress.completeMilestone('epilogue_companions');
        this.triggerShalemBalloon('Shalem ronronea al sol: «Tres mil años en tinieblas... y resulta que una colina soleada y tu compañía bastaban, monaguillo.»', 5500);
      } else if (this.player.levelUp.isMinigameReady) {
        this.scene.pause('GameScene');
        this.scene.launch('ShalemMinigameScene', {
          player: this.player,
          shalem: this.shalem,
          audio: this.audio,
          onWeaponUnlocked: (weaponId: string) => {
            if (!this.unlockedWeaponIds.includes(weaponId)) {
              this.unlockedWeaponIds.push(weaponId);
            }
          }
        });
      } else {
        this.triggerShalemBalloon(`Shalem: «${this.dialogues.getShalemSarcasm()}»`, 4000);
      }
    } else if (this.activeInteractionType === 'ally') {
      if (this.currentScenario === 6) {
        this.canonEvents2D.recordEpilogueConversation('ally');
        this.storyProgress.completeMilestone('epilogue_companions');
      }
      this.scene.pause('GameScene');
      this.scene.launch('CharacterDialogueScene', {
        player: this.player,
        scenarioIndex: this.currentScenario,
        audio: this.audio
      });
    } else {
      // Fallback: check weapon pickup
      this.executeWeaponPickup();
    }
  }

  private interactWithElowenCauldron2D(): void {
    const now = this.time.now;
    const isAlreadyFull =
      this.maidenBalmsCount >= this.maxMaidenBalms &&
      this.player.stats.health >= this.player.stats.maxHealth &&
      this.allyChar.stats.health >= this.allyChar.stats.maxHealth;

    if (isAlreadyFull || now < this.cauldronCooldownUntilMs2D) {
      this.audio.playSfx('menu_select');
      this.triggerShalemBalloon(
        `Shalem olfatea el vapor esmeralda: «Tus viales ya están llenos (${this.maidenBalmsCount}/${this.maxMaidenBalms}) y tu sangre intacta. No desperdicies las hojas de plata de Elowen.»`,
        3800
      );
      return;
    }

    this.cauldronCooldownUntilMs2D = now + 4500;
    this.maidenBalmsCount = this.maxMaidenBalms;
    this.player.heal(45);
    this.allyChar.heal(45);
    this.player.stats.restorePosture(this.player.stats.maxPosture);
    this.allyChar.stats.restorePosture(this.allyChar.stats.maxPosture);
    this.audio.playHealingEmber();
    this.spawnAnimatedVfx(202, 198, 'fx_parry_spark', 1.15, false);
    this.playerSprite.setTint(0x88ffbb);
    this.time.delayedCall(220, () => this.playerSprite?.clearTint());
    this.spawnDamageNumber(
      202,
      168,
      `⚗ ¡BÁLSAMOS DESTILADOS (${this.maidenBalmsCount}/${this.maxMaidenBalms})!`,
      true,
      '#7ef5b5'
    );
    this.triggerShalemBalloon(
      'Shalem: «Infusión de hoja de plata y sabia del Sauce... sabe a demonios, pero tus Bálsamos de la Doncella [H] y tu vigor han quedado restaurados.»',
      4800
    );
  }

  private enterAct1SubZone2D(subZone: 'san_jude_crypts' | 'black_willow_forest'): void {
    if (this.isTransitioningAct) return;
    this.isTransitioningAct = true;
    const preserveMorwennaCleared =
      this.activeSubZone2D === 'none' ? this.isActCleared : this.act1MorwennaClearedBeforeSubZone2D;
    this.clearActExit();

    SessionStateStore.getInstance().saveSession(this.player, this.allyChar, 1, this.storyProgress);
    this.audio.playSfx('menu_select');
    this.cameras.main.fade(280, 0, 0, 0);

    const isCrypt = subZone === 'san_jude_crypts';
    this.time.delayedCall(300, () => {
      if (this.scene.isActive('HUDScene')) {
        this.scene.stop('HUDScene');
      }
      this.scene.start('LoadingScene', {
        targetScene: 'GameScene',
        targetData: {
          characterId: this.player.id,
          scenarioIndex: 1,
          subZone2D: subZone,
          act1MorwennaCleared: preserveMorwennaCleared,
          cryptCleared: this.hasClearedCryptIncursion2D,
          willowCleared: this.hasClearedWillowIncursion2D,
          maxBalms2D: this.maxMaidenBalms
        },
        imageKey: isCrypt ? 'loading_san_jude_crypts' : 'loading_black_willow_forest',
        chapterTitle: isCrypt
          ? 'CAPÍTULOS IV–V — LAS CRIPTAS DE SAN JUDAS'
          : 'CAPÍTULO VI — EL BOSQUE DEL SAUCE NEGRO',
        storyText: isCrypt
          ? '«Bajo el mausoleo oriental de Oakhaven descienden las bóvedas húmedas de San Judas. Entre trampas de hierro y fuegos fatuos aguarda el Inquisidor Hueco, guardián de los secretos sepultados por el Santo Oficio.»'
          : '«Más allá de las catacumbas se abre el claro prohibido del Gran Sauce Negro, donde dieciocho años atrás las hermanas de Lyra dieron su último aliento de amor. Las raíces corruptas aún custodian su altar.»',
        tipText: isCrypt
          ? '«Consejo de Shalem: Vigila las chispas del suelo antes de que broten las estacas y quiebra la guardia del Inquisidor con [K] o Parry [L].»'
          : '«Khaterine: El Acechador de Raíces es veloz, pero las Flechas Ígneas [R] abrasan su corteza corrupta.»',
        minDurationMs: 1850
      });
    });
  }

  private returnFromSubZoneToOakhaven2D(): void {
    if (this.isTransitioningAct) return;
    this.isTransitioningAct = true;
    this.clearActExit();
    SessionStateStore.getInstance().saveSession(this.player, this.allyChar, 1, this.storyProgress);
    this.audio.playSfx('menu_select');
    this.cameras.main.fade(260, 0, 0, 0);

    this.time.delayedCall(280, () => {
      if (this.scene.isActive('HUDScene')) {
        this.scene.stop('HUDScene');
      }
      this.scene.start('LoadingScene', {
        targetScene: 'GameScene',
        targetData: {
          characterId: this.player.id,
          scenarioIndex: 1,
          subZone2D: 'none',
          act1MorwennaCleared: this.act1MorwennaClearedBeforeSubZone2D,
          cryptCleared: this.hasClearedCryptIncursion2D,
          willowCleared: this.hasClearedWillowIncursion2D,
          returnX2D: 915,
          maxBalms2D: this.maxMaidenBalms
        },
        imageKey: 'loading_pyre_remains',
        chapterTitle: 'ACTO I — REGRESO AL CEMENTERIO DE OAKHAVEN',
        storyText: '«Emerges del mausoleo oriental de San Judas de regreso a la noche de Oakhaven, portando las bendiciones ancestrales arrebatadas a la cripta y al Sauce Negro.»',
        tipText: '«Shalem: Si aún no has derrotado a Madre Morwenna en la Gran Pira, dirígete al oeste; si ya cayó, el camino al Campanario aguarda al este.»',
        minDurationMs: 1500
      });
    });
  }

  private advanceFromClearedSubZone2D(): void {
    if (this.activeSubZone2D === 'san_jude_crypts') {
      this.enterAct1SubZone2D('black_willow_forest');
    } else {
      this.returnFromSubZoneToOakhaven2D();
    }
  }

  private setupAct1SubZoneScenario2D(subZone: 'san_jude_crypts' | 'black_willow_forest'): void {
    this.isSubZoneCleared2D = false;
    this.currentBoss = undefined;
    this.emberParticles.stop();

    // Place party near the western archway
    this.playerSprite.setPosition(135, 254);
    this.player.position = new Vector2(135, 254);
    this.playerShadow.setPosition(135, 254);
    this.allySprite.setPosition(96, 260);
    this.allyChar.position = new Vector2(96, 260);
    this.allyShadow.setPosition(96, 260);
    this.shalemSprite.setPosition(114, 266);
    this.shalemShadow.setPosition(114, 266);

    // Western Return Marker
    const backZone = this.add.ellipse(85, 252, 42, 14, 0x4fc3f7, 0.36).setDepth(215);
    const backLabel = this.add.text(85, 198, '⮌ OAKHAVEN [E]', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '7.5px',
      color: '#bfefff',
      backgroundColor: 'rgba(10, 18, 30, 0.86)',
      padding: { x: 5, y: 2 }
    }).setOrigin(0.5).setDepth(225);
    this.scenarioProps.push(backZone, backLabel);

    if (subZone === 'san_jude_crypts') {
      const cryptBg = this.textures.exists('bg_cathedral') ? 'bg_cathedral' : 'bg_oakhaven';
      this.bgImage.setTexture(cryptBg).setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT).setTint(0x7d9bbd);
      this.audio.playBgm('bgm_crypts_san_jude');

      const s1 = new Enemy('skeleton_crypt_1', 'Penitente de la Cripta', 'fanatic_monk', 135, 135, 20, 76, new Vector2(415, 250), 68);
      const s2 = new Enemy('skeleton_crypt_2', 'Guardián Osario de San Jude', 'fanatic_monk', 145, 145, 21, 78, new Vector2(605, 278), 72);
      const inq = Enemy.createHollowInquisitor('inquisitor_crypt_subboss', new Vector2(785, 258));
      this.enemies.push(s1, s2, inq);

      [s1, s2].forEach(sk => {
        const sc = computeDepthScale2D(sk.position.y);
        const sh = this.add.ellipse(sk.position.x, sk.position.y, 26, 7, 0x000000, 0.48).setDepth(sk.position.y - 1).setScale(sc);
        this.enemyShadows.set(sk.id, sh);
        const sp = this.normalizeSprite(
          this.add.sprite(sk.position.x, sk.position.y, 'skeleton_patrol', 0),
          64,
          64,
          0.5,
          0.92
        ).setDepth(sk.position.y).setScale(sc, sc).setFlipX(true);
        this.playAnimSafe(sp, 'skeleton_patrol');
        this.enemySprites.set(sk.id, sp);
      });

      const scInq = computeDepthScale2D(inq.position.y);
      const shInq = this.add.ellipse(inq.position.x, inq.position.y, 34, 9, 0x000000, 0.52).setDepth(inq.position.y - 1).setScale(scInq);
      this.enemyShadows.set(inq.id, shInq);
      const inqTex = this.textures.exists('inquisitor_walk') ? 'inquisitor_walk' : 'skeleton_patrol';
      const spInq = this.normalizeSprite(
        this.add.sprite(inq.position.x, inq.position.y, inqTex, 0),
        96,
        96,
        0.5,
        0.958333
      ).setDepth(inq.position.y).setScale(scInq, scInq).setFlipX(true);
      this.playAnimSafe(spInq, inqTex);
      this.enemySprites.set(inq.id, spInq);

      this.triggerShalemBalloon(
        'Shalem: «Las Criptas de San Judas... Cuidado con las rejas de estacas del suelo. ¡Purifica al Inquisidor Hueco para abrir el pasadizo al Sauce Negro!»',
        5200
      );
    } else {
      this.bgImage.setTexture('bg_oakhaven').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT).setTint(0x7ca3b8);
      this.audio.playBgm('bgm_black_willow');

      const h1 = Enemy.createAshProwler('ash_willow_1', new Vector2(410, 248));
      const h2 = Enemy.createAshProwler('ash_willow_2', new Vector2(560, 282));
      const prowler = Enemy.createRootProwler('root_prowler_willow_subboss', new Vector2(760, 258));
      this.enemies.push(h1, h2, prowler);

      [h1, h2].forEach(hd => {
        const sc = computeDepthScale2D(hd.position.y);
        const sh = this.add.ellipse(hd.position.x, hd.position.y, 26, 8, 0x000000, 0.46).setDepth(hd.position.y - 1).setScale(sc);
        this.enemyShadows.set(hd.id, sh);
        const sp = this.normalizeSprite(
          this.add.sprite(hd.position.x, hd.position.y, 'hound_patrol', 0),
          64,
          48,
          0.5,
          0.9
        ).setDepth(hd.position.y).setScale(sc, sc).setFlipX(true);
        this.playAnimSafe(sp, 'hound_patrol');
        this.enemySprites.set(hd.id, sp);
      });

      const scPr = computeDepthScale2D(prowler.position.y);
      const shPr = this.add.ellipse(prowler.position.x, prowler.position.y, 36, 9, 0x000000, 0.52).setDepth(prowler.position.y - 1).setScale(scPr);
      this.enemyShadows.set(prowler.id, shPr);
      const prowlerTex = this.textures.exists('root_prowler_patrol') ? 'root_prowler_patrol' : 'hound_patrol';
      const spPr = this.normalizeSprite(
        this.add.sprite(prowler.position.x, prowler.position.y, prowlerTex, 0),
        96,
        64,
        0.5,
        0.9375
      ).setDepth(prowler.position.y).setScale(scPr, scPr).setFlipX(true);
      this.playAnimSafe(spPr, prowlerTex);
      this.enemySprites.set(prowler.id, spPr);

      this.triggerShalemBalloon(
        'Khaterine contempla el Gran Sauce Negro: «Aquí cayó Lyra en la Noche de la Luna Roja... Liberemos sus raíces del Acechador corrupto.»',
        5200
      );
    }
  }

  private completeAct1SubZone2D(): void {
    if (this.isSubZoneCleared2D) return;
    this.isSubZoneCleared2D = true;
    this.audio.playFinisherSound(true);
    this.cameras.main.flash(360, 140, 235, 255);

    if (this.activeSubZone2D === 'san_jude_crypts') {
      if (!this.hasClearedCryptIncursion2D) {
        this.hasClearedCryptIncursion2D = true;
        this.player.stats.maxHealth += 15;
        this.allyChar.stats.maxHealth += 15;
        this.player.stats.attackPower += 2;
        this.allyChar.stats.attackPower += 2;
      }
      this.player.heal(this.player.stats.maxHealth);
      this.allyChar.heal(this.allyChar.stats.maxHealth);
      this.maidenBalmsCount = this.maxMaidenBalms;
      this.player.gainExperience(75);
      this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 54, '✦ ¡BENDICIÓN DE SAN JUDAS (+15 HP MÁX, +2 ATQ)!', true, '#8ceeff');
      this.triggerShalemBalloon(
        'Shalem: «¡El Inquisidor Hueco ha sido purificado! El arco oriental conduce ahora al claro secreto del Bosque del Sauce Negro.»',
        6000
      );

      this.exitPortalZone = this.add.ellipse(1045, 250, 50, 16, 0x5ce1e6, 0.52).setDepth(220);
      this.exitPortalMarker = this.add.text(1045, 202, '🌿 AL BOSQUE DEL SAUCE NEGRO ▶\n[E / ENTER] o Avanza al portal', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#b8fff0',
        backgroundColor: '#0e2229',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);
    } else {
      if (!this.hasClearedWillowIncursion2D) {
        this.hasClearedWillowIncursion2D = true;
        this.maxMaidenBalms = Math.max(4, this.maxMaidenBalms);
        this.player.stats.maxPosture += 20;
        this.allyChar.stats.maxPosture += 20;
      }
      this.maidenBalmsCount = this.maxMaidenBalms;
      this.player.heal(this.player.stats.maxHealth);
      this.allyChar.heal(this.allyChar.stats.maxHealth);
      this.player.stats.restorePosture(this.player.stats.maxPosture);
      this.player.gainExperience(90);
      this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 54, '🌿 ¡DON DEL SAUCE NEGRO (+1 VIAL MÁX 4/4, +20 GUARDIA)!', true, '#98f5c4');
      this.triggerShalemBalloon(
        'Khaterine inclina la frente ante el Sauce: «Gracias, hermanas... Vuestra memoria nos protegerá hasta derribar el trono de Alaric.»',
        6200
      );

      this.exitPortalZone = this.add.ellipse(1045, 250, 50, 16, 0xffd700, 0.52).setDepth(220);
      this.exitPortalMarker = this.add.text(1045, 202, '✦ REGRESAR A OAKHAVEN ▶\n[E / ENTER] o Avanza al sendero', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#ffd700',
        backgroundColor: '#1a102b',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);
    }
  }

  private interactWithBarnSlab2D(): void {
    const res = this.canonEvents2D.openBarnSlab();
    if (!res.openedNow) return;

    this.audio.playWillowWhisper();
    this.audio.playDaggerVortex();
    this.spawnAnimatedVfx(145, 266, 'fx_stone_debris', 1.1, false);
    this.spawnAnimatedVfx(145, 256, 'fx_slash_abyss', 1.0, false);

    if (this.barnSlabSprite2D?.active) {
      // Frame 1: losa desplazada revelando el chal gris y las dagas Colmillo del Sauce
      this.barnSlabSprite2D.stop();
      this.barnSlabSprite2D.setFrame(1);
      this.time.delayedCall(650, () => {
        if (this.barnSlabSprite2D?.active) {
          // Frame 2: hueco abierto tras recoger la reliquia
          this.barnSlabSprite2D.setFrame(2);
        }
      });
    }
    if (this.barnSlabLabel2D?.active) {
      this.barnSlabLabel2D.setText('✓ RELIQUIA DE LYRA RECUPERADA').setColor('#ffd700');
    }

    if (!this.unlockedWeaponIds.includes('colmillo_sauce')) {
      this.unlockedWeaponIds.push('colmillo_sauce');
    }

    // Equip Colmillo del Sauce Negro on Thomas & empower Khaterine with Lyra's Coven Echo (+3 ATK)
    const thomasChar = this.player.id === 'thomas' ? this.player : this.allyChar;
    const khaterineChar = this.player.id === 'khaterine' ? this.player : this.allyChar;
    thomasChar.disarmManager.setEquippedPrimary(Weapon.createColmilloSauce());
    khaterineChar.stats.attackPower += res.khaterineAtkBonus;

    this.prophecy.unlockFragment(2);
    this.player.gainExperience(res.expReward);
    this.maidenBalmsCount = Math.min(this.maxMaidenBalms, this.maidenBalmsCount + 1);
    this.storyProgress.addProgress(20);
    this.spawnDamageNumber(145, 232, '🗡 ¡COLMILLO DEL SAUCE NEGRO!', true, '#ffd700');

    this.scene.pause('GameScene');
    this.scene.launch('CharacterDialogueScene', {
      player: this.player,
      scenarioIndex: 2,
      audio: this.audio,
      dialogueType: 'barn_slab'
    });
  }

  private shatterGuiltMirror2D(index: 1 | 2 | 3): void {
    const res = this.canonEvents2D.shatterMirror(index);
    if (!res.shatteredNow) return;

    const entry = this.guiltMirrors2D.find(m => m.spec.index === index);
    if (entry) {
      entry.shattered = true;
      if (entry.sprite.active) {
        if (this.anims.exists('illusion_mirror_break')) {
          this.playAnimSafe(entry.sprite, 'illusion_mirror_break', true);
          entry.sprite.once('animationcomplete', () => {
            if (entry.sprite.active) entry.sprite.setFrame(5);
          });
        } else {
          entry.sprite.stop();
          entry.sprite.setFrame(5);
        }
      }
      if (entry.label.active) {
        entry.label.setText(`✦ ESPEJO ${index} ROTO`).setColor('#b89fd4');
      }
      this.spawnAnimatedVfx(entry.spec.x, entry.spec.y - 42, 'fx_stone_debris', 1.15, false);
      this.spawnAnimatedVfx(entry.spec.x, entry.spec.y - 52, 'fx_parry_spark', 1.1, false);
    }

    this.audio.playSfx('glass_shatter');
    this.audio.playAstralDistortion();
    this.cameras.main.shake(180, 0.014);
    this.player.gainExperience(35);
    this.storyProgress.addProgress(12);
    this.spawnDamageNumber(res.spec.x, res.spec.y - 62, `🪞 ESPEJO ${res.shatteredCount}/3 ROTO`, true, '#e6b8ff');

    if (res.allShattered) {
      this.storyProgress.completeMilestone('act4_prophecy');
      this.prophecy.unlockFragment(3);
      if (this.currentBoss && this.currentBoss.health > 0) {
        this.currentBoss.posture = Math.max(0, this.currentBoss.posture - 80);
        this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 68, '✨ ¡ESPEJISMOS DE ALARIC ROTOS!', true, '#ffd700');
      }
    }

    this.triggerShalemBalloon(`${res.spec.reflectionQuote} — ${res.spec.shalemOrHeroReply}`, 5600);
  }

  private openChapterXXDilemmaModal2D(): void {
    if (this.isDilemmaModalOpen2D) return;
    this.isDilemmaModalOpen2D = true;
    this.isEclipseEndingView2D = false;
    this.dilemmaFocusIndex2D = 0;
    if (this.scene.isActive('HUDScene')) {
      this.scene.setVisible(false, 'HUDScene');
    }
    this.audio.playCosmicChime();
    this.renderChapterXXDilemmaView();
  }

  private renderChapterXXDilemmaView(): void {
    this.dilemmaModalContainer?.destroy();
    const container = this.add.container(vpX2D(320), vpY2D(180)).setDepth(460).setScrollFactor(0);
    this.dilemmaModalContainer = container;

    const backdrop = this.add.rectangle(0, 0, 640, 360, this.isEclipseEndingView2D ? 0x0a0308 : 0x06030d, 0.90)
      .setScrollFactor(0)
      .setInteractive();
    backdrop.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    const panel = this.add.rectangle(0, 0, 520, 248, this.isEclipseEndingView2D ? 0x1a0812 : 0x120a21, 0.98)
      .setStrokeStyle(2, this.isEclipseEndingView2D ? 0xc93b5b : 0xffd700);
    const inner = this.add.rectangle(0, 0, 510, 238, 0x000000, 0)
      .setStrokeStyle(1, this.isEclipseEndingView2D ? 0x6e1e32 : 0x6a498f);

    if (!this.isEclipseEndingView2D) {
      const title = this.add.text(0, -94, '✦ CAPÍTULO XX · ENCRUCIJADA DEL SOL DEL ABISMO ✦', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '12px',
        color: '#ffd700',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const lore = this.add.text(
        0,
        -50,
        '«Astaroth te ofrece el Trono Invertido para silenciar todo dolor bajo un cielo de ceniza eterna.\nFrente a ti, Elowen extiende su última Gota de Luz Divina para unirla a tu fuego negro.»',
        {
          fontFamily: 'serif',
          fontSize: '9.5px',
          color: '#e8dcf7',
          align: 'center',
          lineSpacing: 4,
          wordWrap: { width: 470 }
        }
      ).setOrigin(0.5);

      const isCanonFocus = this.dilemmaFocusIndex2D === 0;
      const btnCanonBg = this.add.rectangle(0, 14, 464, 36, isCanonFocus ? 0x2e1b4a : 0x191029, 0.98)
        .setStrokeStyle(isCanonFocus ? 1.8 : 1, isCanonFocus ? 0xffd700 : 0x705296)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const btnCanonTxt = this.add.text(
        0,
        14,
        '⚔ [1] UNIR FUEGO Y LUZ (CANON): FORJAR ALBA GRIS & DESPERTAR A SHALEM LEÓN',
        {
          fontFamily: 'Cinzel, monospace',
          fontSize: '8.5px',
          color: isCanonFocus ? '#fff6c2' : '#d6c6eb',
          fontStyle: 'bold'
        }
      ).setOrigin(0.5);

      const btnDarkBg = this.add.rectangle(0, 62, 464, 34, !isCanonFocus ? 0x3b1020 : 0x1a0b14, 0.96)
        .setStrokeStyle(!isCanonFocus ? 1.8 : 1, !isCanonFocus ? 0xff6688 : 0x66293d)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const btnDarkTxt = this.add.text(
        0,
        62,
        '🌑 [2] TOMAR EL TRONO ABISAL (ALTERNATIVO): EL ECLIPSE DE CENIZA',
        {
          fontFamily: 'Cinzel, monospace',
          fontSize: '8.5px',
          color: !isCanonFocus ? '#ffd6de' : '#c99aa8',
          fontStyle: 'bold'
        }
      ).setOrigin(0.5);

      const hint = this.add.text(0, 102, 'Pulsa [1] / [2], [W/S + ENTER] o haz clic para decidir el destino de Albion', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#a995c4'
      }).setOrigin(0.5);

      btnCanonBg.on('pointerover', () => {
        this.dilemmaFocusIndex2D = 0;
        this.renderChapterXXDilemmaView();
      });
      btnDarkBg.on('pointerover', () => {
        this.dilemmaFocusIndex2D = 1;
        this.renderChapterXXDilemmaView();
      });
      btnCanonBg.on('pointerdown', () => this.chooseCanonAlbaGris2D());
      btnDarkBg.on('pointerdown', () => this.chooseEclipseDeCeniza2D());

      container.add([backdrop, panel, inner, title, lore, btnCanonBg, btnCanonTxt, btnDarkBg, btnDarkTxt, hint]);
    } else {
      const title = this.add.text(0, -92, '🌑 FINAL ALTERNATIVO · EL ECLIPSE DE CENIZA 🌑', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '12.5px',
        color: '#ff6e88',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const body = this.add.text(
        0,
        -28,
        '«Thomas acepta la corona hueca del Sol Negro para impedir que nadie vuelva a sufrir.\nLas hogueras se apagan, pero también toda calidez humana: sobre Oakhaven cae una nieve gris perpetua,\nShalem enmudece en piedra y el Viejo Roble jamás conoce la primavera...»',
        {
          fontFamily: 'serif',
          fontSize: '9.5px',
          color: '#f0d5dc',
          align: 'center',
          lineSpacing: 4,
          wordWrap: { width: 470 }
        }
      ).setOrigin(0.5);

      const btnRewindBg = this.add.rectangle(0, 48, 430, 34, 0x2f1b4d, 0.98)
        .setStrokeStyle(1.8, 0xffd700)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const btnRewindTxt = this.add.text(0, 48, '↺ [E / ENTER] REBOBINAR AL ALTAR Y ELEGIR EL VERDADERO AMANECER', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8.5px',
        color: '#fff5bf',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const btnTitleBg = this.add.rectangle(0, 90, 260, 24, 0x170b14, 0.95)
        .setStrokeStyle(1, 0x703449)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const btnTitleTxt = this.add.text(0, 90, '⮌ [ESC] VOLVER AL TÍTULO', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#d4aab8'
      }).setOrigin(0.5);

      btnRewindBg.on('pointerdown', () => {
        this.audio.playSfx('menu_select');
        this.canonEvents2D.rewindEclipseToAltar();
        this.isEclipseEndingView2D = false;
        this.dilemmaFocusIndex2D = 0;
        this.renderChapterXXDilemmaView();
      });

      btnTitleBg.on('pointerdown', () => {
        this.closeChapterXXDilemmaModal2D();
        if (this.scene.isActive('HUDScene')) {
          this.scene.stop('HUDScene');
        }
        this.scene.start('TitleScene');
      });

      const eclipseArtNodes: Phaser.GameObjects.GameObject[] = [backdrop];
      if (this.textures.exists('loading_eclipse_ash')) {
        const eclipseBg = this.add.image(0, 0, 'loading_eclipse_ash')
          .setDisplaySize(640, 360)
          .setAlpha(0.56)
          .setScrollFactor(0);
        eclipseArtNodes.push(eclipseBg);
      }
      panel.setFillStyle(0x160711, 0.86);
      eclipseArtNodes.push(panel, inner, title, body, btnRewindBg, btnRewindTxt, btnTitleBg, btnTitleTxt);
      container.add(eclipseArtNodes);
    }
  }

  private chooseCanonAlbaGris2D(): void {
    this.canonEvents2D.selectChapterXXChoice('CANON_ALBA_GRIS');
    this.closeChapterXXDilemmaModal2D();
    this.hasTalkedToElowen = true;
    this.player.heal(this.player.stats.maxHealth);
    this.maidenBalmsCount = this.maxMaidenBalms;
    this.player.stats.restorePosture(this.player.stats.maxPosture);
    this.storyProgress.completeMilestone('act5_weapon');
    this.awakenAlbaGris();
    this.scene.pause('GameScene');
    this.scene.launch('CharacterDialogueScene', {
      player: this.player,
      scenarioIndex: 5,
      audio: this.audio,
      dialogueType: 'elowen_cathedral'
    });
  }

  private chooseEclipseDeCeniza2D(): void {
    this.audio.playHolyCurse();
    this.canonEvents2D.selectChapterXXChoice('ECLIPSE_DE_CENIZA');
    this.isEclipseEndingView2D = true;
    this.renderChapterXXDilemmaView();
  }

  private closeChapterXXDilemmaModal2D(): void {
    this.dilemmaModalContainer?.destroy();
    this.dilemmaModalContainer = undefined;
    this.isDilemmaModalOpen2D = false;
    this.isEclipseEndingView2D = false;
    if (this.scene.isActive('HUDScene')) {
      this.scene.setVisible(true, 'HUDScene');
    }
  }

  private handleDilemmaModalInput(): void {
    const gp = this.gamepadAdapter.poll();
    if (!this.isEclipseEndingView2D) {
      if (Phaser.Input.Keyboard.JustDown(this.key1)) {
        this.chooseCanonAlbaGris2D();
        return;
      }
      if (Phaser.Input.Keyboard.JustDown(this.key2)) {
        this.chooseEclipseDeCeniza2D();
        return;
      }
      if (Phaser.Input.Keyboard.JustDown(this.keyW) || (this.cursors && Phaser.Input.Keyboard.JustDown(this.cursors.up))) {
        this.dilemmaFocusIndex2D = 0;
        this.audio.playSfx('menu_select');
        this.renderChapterXXDilemmaView();
      } else if (Phaser.Input.Keyboard.JustDown(this.keyS) || (this.cursors && Phaser.Input.Keyboard.JustDown(this.cursors.down))) {
        this.dilemmaFocusIndex2D = 1;
        this.audio.playSfx('menu_select');
        this.renderChapterXXDilemmaView();
      } else if (
        Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
        Phaser.Input.Keyboard.JustDown(this.keySpace) ||
        gp.interactOrConfirmPressed
      ) {
        if (this.dilemmaFocusIndex2D === 0) {
          this.chooseCanonAlbaGris2D();
        } else {
          this.chooseEclipseDeCeniza2D();
        }
      }
    } else {
      if (
        Phaser.Input.Keyboard.JustDown(this.keyE) ||
        Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
        Phaser.Input.Keyboard.JustDown(this.keySpace) ||
        gp.interactOrConfirmPressed
      ) {
        this.audio.playSfx('menu_select');
        this.canonEvents2D.rewindEclipseToAltar();
        this.isEclipseEndingView2D = false;
        this.dilemmaFocusIndex2D = 0;
        this.renderChapterXXDilemmaView();
      } else if (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
        this.closeChapterXXDilemmaModal2D();
        if (this.scene.isActive('HUDScene')) {
          this.scene.stop('HUDScene');
        }
        this.scene.start('TitleScene');
      }
    }
  }

  private launchFinalCreditsFromEpilogue(): void {
    if (this.isTransitioningAct) return;
    this.isTransitioningAct = true;
    this.clearActExit();
    if (this.scene.isActive('HUDScene')) {
      this.scene.stop('HUDScene');
    }
    this.scene.start('CinematicScene', {
      actTransition: 5,
      targetAct: 1,
      characterId: this.player.id
    });
  }

  private interactWithElowen(): void {
    this.audio.playSfx('menu_select');

    // Act V Chapter XX Moral Dilemma Modal before forging Alba Gris!
    if (this.currentScenario === 5 && this.canonEvents2D.chapterXXChoice !== 'CANON_ALBA_GRIS') {
      this.openChapterXXDilemmaModal2D();
      return;
    }

    // Playable First Dawn Epilogue (Scenario 6)
    if (this.currentScenario === 6) {
      this.canonEvents2D.recordEpilogueConversation('elowen');
      this.storyProgress.completeMilestone('epilogue_elowen');
      this.player.heal(this.player.stats.maxHealth);
      this.scene.pause('GameScene');
      this.scene.launch('CharacterDialogueScene', {
        player: this.player,
        scenarioIndex: 6,
        audio: this.audio,
        dialogueType: 'epilogue_elowen'
      });
      return;
    }

    if (!this.hasTalkedToElowen) {
      this.hasTalkedToElowen = true;
      this.player.heal(45);
      this.maidenBalmsCount = Math.min(this.maxMaidenBalms, this.maidenBalmsCount + 1);
      this.player.stats.restorePosture(this.player.stats.maxPosture);
      this.storyProgress.addProgress(15);
      this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, 45, false, '#88ff88');

      if (this.currentScenario === 1) {
        this.storyProgress.completeMilestone('act1_dialogue');
        // Pause GameScene and open canonical Elowen dialogue overlay
        this.scene.pause('GameScene');
        this.scene.launch('CharacterDialogueScene', {
          player: this.player,
          scenarioIndex: 1,
          audio: this.audio,
          dialogueType: 'elowen'
        });
      } else if (this.currentScenario === 2) {
        this.storyProgress.completeMilestone('act2_elowen');
        this.scene.pause('GameScene');
        this.scene.launch('CharacterDialogueScene', {
          player: this.player,
          scenarioIndex: 2,
          audio: this.audio,
          dialogueType: 'elowen_belltower'
        });
      } else if (this.currentScenario === 3) {
        this.storyProgress.completeMilestone('act3_refugees');
        this.spawnBridgeAllies2D();
        this.scene.pause('GameScene');
        this.scene.launch('CharacterDialogueScene', {
          player: this.player,
          scenarioIndex: 3,
          audio: this.audio,
          dialogueType: 'elowen_bridge'
        });
      } else if (this.currentScenario === 4) {
        this.storyProgress.completeMilestone('act4_prophecy');
        this.scene.pause('GameScene');
        this.scene.launch('CharacterDialogueScene', {
          player: this.player,
          scenarioIndex: 4,
          audio: this.audio,
          dialogueType: 'elowen_londinium'
        });
      } else {
        this.storyProgress.completeMilestone('act5_weapon');
        this.awakenAlbaGris();
        this.scene.pause('GameScene');
        this.scene.launch('CharacterDialogueScene', {
          player: this.player,
          scenarioIndex: 5,
          audio: this.audio,
          dialogueType: 'elowen_cathedral'
        });
      }
    } else {
      // Repeat dialogue varies by scenario
      if (this.currentScenario === 1) {
        this.triggerShalemBalloon("Elowen: «Que la verdadera luz guarde tus pasos, Thomas...»", 5000);
      } else if (this.currentScenario === 2) {
        this.triggerShalemBalloon("Elowen: «Guarda el pájaro de madera... El lino y carbón revelarán la verdad en Londinium.»", 5000);
      } else if (this.currentScenario === 3) {
        this.triggerShalemBalloon("Elowen: «Los refugiados están a salvo... ¡Ahora crucemos las puertas de la capital!»", 5000);
      } else if (this.currentScenario === 4) {
        this.triggerShalemBalloon("Elowen: «No desperdicies tiempo conmigo... Derrota al rey y libera a Albion.»", 5000);
      } else {
        this.triggerShalemBalloon("Elowen: «Mi luz ya está en tu espada, Thomas. Termina lo que empezamos juntos...»", 5000);
      }
    }
  }

  private interactWithCedric(): void {
    this.audio.playSfx('menu_select');

    if (this.currentScenario === 6) {
      this.canonEvents2D.recordEpilogueConversation('cedric');
      this.storyProgress.completeMilestone('epilogue_companions');
      this.scene.pause('GameScene');
      this.scene.launch('CharacterDialogueScene', {
        player: this.player,
        scenarioIndex: 6,
        audio: this.audio,
        dialogueType: 'epilogue_cedric'
      });
      return;
    }

    if (!this.hasTalkedToCedric) {
      this.hasTalkedToCedric = true;
      this.hasRosarioCedric = true;
      this.maidenBalmsCount = Math.min(this.maxMaidenBalms, this.maidenBalmsCount + 1);
      this.prophecy.unlockFragment(1);
      this.player.gainExperience(35);
      this.player.stats.restorePosture(this.player.stats.maxPosture);
      this.storyProgress.addProgress(15);
      this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, 20, false, '#ffd700');

      this.scene.pause('GameScene');
      this.scene.launch('CharacterDialogueScene', {
        player: this.player,
        scenarioIndex: 1,
        audio: this.audio,
        dialogueType: 'cedric'
      });
    } else {
      this.triggerShalemBalloon("Padre Cedric: «Que la verdadera bondad guarde tu espada, Thomas...»", 4500);
    }
  }

  private pickupLamentoOakhaven(): void {
    if (this.droppedCenserSprite) {
      this.audio.playCenserSwing();
      if (!this.unlockedWeaponIds.includes('lamento_oakhaven')) {
        this.unlockedWeaponIds.push('lamento_oakhaven');
      }
      this.player.disarmManager.setEquippedPrimary(Weapon.createLamentoOakhaven());

      this.droppedCenserSprite.destroy();
      this.droppedCenserSprite = undefined;
      this.droppedCenserShadow?.destroy();
      this.droppedCenserShadow = undefined;
      this.droppedCenserMarker?.destroy();
      this.droppedCenserMarker = undefined;
      this.droppedCenserTween?.stop();
      this.droppedCenserTween = undefined;

      this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, 50, true, '#88ff88');
      this.triggerShalemBalloon(
        "★ ¡HAS OBTENIDO EL LAMENTO DE OAKHAVEN! ★ (Incensario equipado · «Cosecha de Culpa» cura +5 HP en combos)",
        7000
      );
    }
  }

  private updateProximityInteractions(): void {
    const px = this.playerSprite.x;
    const py = this.playerSprite.y;

    let closestDist = Infinity;
    let targetType:
      | 'finisher'
      | 'elowen'
      | 'cedric'
      | 'cauldron'
      | 'crypt_incursion'
      | 'subzone_return'
      | 'subzone_advance'
      | 'censer'
      | 'shalem'
      | 'ally'
      | 'weapon'
      | 'barn_slab'
      | 'guilt_mirror'
      | 'epilogue_credits'
      | undefined = undefined;
    let targetLabel: string | undefined = undefined;
    let targetX = 0;
    let targetY = 0;
    this.activeMirrorIndex2D = undefined;

    // 0. PRIORITY 1: Stunned / Broken Posture Enemies or Boss for Finisher [E]
    this.finisherTarget = undefined;
    if (!this.isActCleared && !this.isTransitioningAct && !this.isFinisherActive) {
      // Check current Boss first
      if (this.currentBoss && this.bossSprite && this.currentBoss.health > 0) {
        const isVulnerable = this.currentBoss.posture <= 0 || this.currentBoss.state === 'STUNNED';
        if (isVulnerable) {
          const dist = Math.hypot(px - this.bossSprite.x, py - this.bossSprite.y);
          if (dist < 80 && dist < closestDist) {
            closestDist = dist;
            targetType = 'finisher';
            targetLabel = `¡REMATAR A ${this.currentBoss.name.toUpperCase()}!`;
            targetX = this.bossSprite.x;
            targetY = this.bossSprite.y - 55;
            this.finisherTarget = { isBoss: true, boss: this.currentBoss, sprite: this.bossSprite };
          }
        }
      }

      // Check standard enemies
      for (const enemy of this.enemies) {
        if (!enemy.isAlive()) continue;
        const sprite = this.enemySprites.get(enemy.id);
        if (!sprite) continue;
        const isVulnerable = enemy.posture <= 0 || enemy.state === 'STUNNED';
        if (isVulnerable) {
          const dist = Math.hypot(px - sprite.x, py - sprite.y);
          if (dist < 75 && dist < closestDist) {
            closestDist = dist;
            targetType = 'finisher';
            targetLabel = `¡REMATAR A ${enemy.name.toUpperCase()}!`;
            targetX = sprite.x;
            targetY = sprite.y - 45;
            this.finisherTarget = { isBoss: false, enemy: enemy, sprite: sprite };
          }
        }
      }
    }

    // 0. Check Dropped Censer (Lamento de Oakhaven)
    if (this.droppedCenserSprite) {
      const dist = Math.hypot(px - this.droppedCenserSprite.x, py - this.droppedCenserSprite.y);
      if (dist < 46 && dist < closestDist) {
        closestDist = dist;
        targetType = 'censer';
        targetLabel = 'Lamento de Oakhaven (Incensario)';
        targetX = this.droppedCenserSprite.x;
        targetY = this.droppedCenserSprite.y - 35;
      }
    }

    // 0.35. Interactive Alchemy Cauldron of Elowen (Act I surface & Scenario 6 Epilogue)
    if ((this.currentScenario === 1 && this.activeSubZone2D === 'none') || this.currentScenario === 6) {
      const distCauldron = Math.hypot(px - 202, py - 222);
      if (distCauldron < 46 && distCauldron < closestDist) {
        closestDist = distCauldron;
        targetType = 'cauldron';
        targetLabel = 'Caldero Alquímico de Elowen (Destilar Bálsamos)';
        targetX = 202;
        targetY = 178;
      }
    }

    // 0.37. Act I Cemetery Mausoleum Descent -> Criptas de San Judas & Bosque del Sauce Negro
    if (this.currentScenario === 1 && this.activeSubZone2D === 'none' && !this.isTutorialActive) {
      const distCrypt = Math.hypot(px - 965, py - 226);
      if (distCrypt < 54 && distCrypt < closestDist) {
        closestDist = distCrypt;
        targetType = 'crypt_incursion';
        targetLabel = this.hasClearedWillowIncursion2D
          ? 'Revisitar las Criptas de San Judas (Incursión Purificada)'
          : 'Descender a las Criptas de San Judas (Incursión Canónica)';
        targetX = 965;
        targetY = 186;
      }
    }

    // 0.38. Sub-Zone Western Return Arch & Eastern Progression Arch
    if (this.activeSubZone2D !== 'none') {
      const distBack = Math.hypot(px - 85, py - 248);
      if (distBack < 56 && distBack < closestDist) {
        closestDist = distBack;
        targetType = 'subzone_return';
        targetLabel = 'Subir al Cementerio de Oakhaven';
        targetX = 85;
        targetY = 198;
      }
      if (this.isSubZoneCleared2D && this.exitPortalZone) {
        const distNext = Math.hypot(px - this.exitPortalZone.x, py - this.exitPortalZone.y);
        if (distNext < 66 && distNext < closestDist) {
          closestDist = distNext;
          targetType = 'subzone_advance';
          targetLabel = this.activeSubZone2D === 'san_jude_crypts'
            ? 'Adentrarse en el Bosque del Sauce Negro'
            : 'Regresar Victorioso a Oakhaven';
          targetX = this.exitPortalZone.x;
          targetY = this.exitPortalZone.y - 44;
        }
      }
    }

    // 0.4. Act II Burned Barn Hidden Slab (Cap. VIII — Colmillo del Sauce Negro)
    if (this.currentScenario === 2 && !this.canonEvents2D.hasOpenedBarnSlab) {
      const distSlab = Math.hypot(px - 145, py - 272);
      if (distSlab < 50 && distSlab < closestDist) {
        closestDist = distSlab;
        targetType = 'barn_slab';
        targetLabel = 'Levantar Losa del Granero (Cap. VIII)';
        targetX = 145;
        targetY = 242;
      }
    }

    // 0.45. Act IV Shatterable Venetian Guilt Mirrors (Cap. XV)
    if (this.currentScenario === 4 && this.guiltMirrors2D.length > 0) {
      for (const mirror of this.guiltMirrors2D) {
        if (mirror.shattered) continue;
        const distMirror = Math.hypot(px - mirror.spec.x, py - mirror.spec.y);
        if (distMirror < 54 && distMirror < closestDist) {
          closestDist = distMirror;
          targetType = 'guilt_mirror';
          targetLabel = `Quebrar ${mirror.spec.title}`;
          targetX = mirror.spec.x;
          targetY = mirror.spec.y - 68;
          this.activeMirrorIndex2D = mirror.spec.index;
        }
      }
    }

    // 0.48. Scenario 6 Epilogue Golden Credits Arch
    if (this.currentScenario === 6 && this.exitPortalZone) {
      const distCredits = Math.hypot(px - this.exitPortalZone.x, py - this.exitPortalZone.y);
      if (distCredits < 64 && distCredits < closestDist) {
        closestDist = distCredits;
        targetType = 'epilogue_credits';
        targetLabel = 'Culminar El Primer Amanecer (Créditos Finales)';
        targetX = this.exitPortalZone.x;
        targetY = this.exitPortalZone.y - 46;
      }
    }

    // 0.5. Check Padre Cedric (Scenario 1 & Scenario 6 Epilogue)
    if ((this.currentScenario === 1 || this.currentScenario === 6) && this.cedricSprite) {
      const dist = Math.hypot(px - this.cedricSprite.x, py - this.cedricSprite.y);
      if (dist < 48 && dist < closestDist) {
        closestDist = dist;
        targetType = 'cedric';
        targetLabel = this.currentScenario === 6 ? 'Padre Cedric (Memoria de San Jude)' : 'Padre Cedric (Anciano Devoto)';
        targetX = this.cedricSprite.x;
        targetY = this.cedricSprite.y - 55;
      }
    }

    // 1. Check Elowen (all scenarios)
    if (this.elowenSprite) {
      const dist = Math.hypot(px - this.elowenSprite.x, py - this.elowenSprite.y);
      if (dist < 48 && dist < closestDist) {
        closestDist = dist;
        targetType = 'elowen';
        targetLabel = 'Elowen de Oakhaven';
        targetX = this.elowenSprite.x;
        targetY = this.elowenSprite.y - 55;
      }
    }

    // 2. Check Dropped Weapons
    for (const [, container] of this.droppedWeaponSprites.entries()) {
      const dist = Math.hypot(px - container.x, py - container.y);
      if (dist < 42 && dist < closestDist) {
        closestDist = dist;
        targetType = 'weapon';
        targetLabel = 'Recoger Arma';
        targetX = container.x;
        targetY = container.y - 25;
      }
    }

    // 3. Check Shalem & Ally ONLY if no world objective/NPC/prop/weapon is in range
    // (or if Shalem's Level-Up Minigame is ready!)
    if (!targetType || this.player.levelUp.isMinigameReady) {
      const distShalem = Math.hypot(px - this.shalemSprite.x, py - this.shalemSprite.y);
      if (distShalem < 42 && (!targetType || distShalem < closestDist)) {
        closestDist = distShalem;
        targetType = 'shalem';
        targetLabel = this.player.levelUp.isMinigameReady ? 'Shalem el Marqués (¡Desafio Listo!)' : 'Shalem el Gato';
        targetX = this.shalemSprite.x;
        targetY = this.shalemSprite.y - 30;
      }
    }

    // 4. Check Ally (only if no world objective/NPC/prop/weapon claimed [E])
    if (!targetType) {
      const distAlly = Math.hypot(px - this.allySprite.x, py - this.allySprite.y);
      if (distAlly < 45 && distAlly < closestDist) {
        closestDist = distAlly;
        targetType = 'ally';
        targetLabel = `${this.allyChar.name} (Compañero/a)`;
        targetX = this.allySprite.x;
        targetY = this.allySprite.y - 55;
      }
    }

    this.activeInteractionType = targetType;
    this.activeInteractionTarget = targetLabel;

    if (targetType && targetLabel && this.floatingPromptBadge) {
      if (targetType === 'finisher') {
        this.floatingPromptBadge
          .setPosition(targetX, targetY)
          .setText('⚡ ¡REMATAR!')
          .setColor('#ffd700')
          .setBackgroundColor('rgba(65, 12, 38, 0.94)')
          .setFontSize('9.5px')
          .setStroke('#000000', 3)
          .setVisible(true);
      } else {
        // Minimal clean chevron above NPC/item (detailed [E] prompt is rendered once in HUDScene)
        this.floatingPromptBadge
          .setPosition(targetX, targetY)
          .setText('▼')
          .setColor('#ffd700')
          .setBackgroundColor('')
          .setFontSize('10px')
          .setStroke('#000000', 3)
          .setVisible(true);
      }
    } else if (this.floatingPromptBadge) {
      this.floatingPromptBadge.setVisible(false);
    }
  }

  private cycleKhaterineArrow2D(direction: 1 | -1): void {
    this.activeArrowType2D = cycleArrowType2D(this.activeArrowType2D, direction);
    this.audio.playArrowSwitch();
    const spec = ARROW_SPECS_2D[this.activeArrowType2D];
    this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 50, `🏹 ${spec.shortName.toUpperCase()}`, false, spec.popupColor);
  }

  private breakDestructibleProp2D(prop: {
    sprite: Phaser.GameObjects.Sprite;
    shadow: Phaser.GameObjects.Ellipse;
    x: number;
    y: number;
    kind: 'wood' | 'stone';
    broken: boolean;
  }): void {
    if (prop.broken) return;
    prop.broken = true;
    this.audio.playCombatHit(false);
    if (prop.sprite.active) {
      prop.sprite.stop();
      prop.sprite.setFrame(2);
      prop.sprite.setAlpha(0.76);
    }
    this.spawnAnimatedVfx(prop.x, prop.y - 16, prop.kind === 'wood' ? 'fx_wood_splinters' : 'fx_stone_debris', 1.05, false);

    const drop = resolveDestructibleDrop2D(Math.random(), this.maidenBalmsCount, this.maxMaidenBalms);
    if (drop.balmGranted > 0) {
      this.maidenBalmsCount = Math.min(this.maxMaidenBalms, this.maidenBalmsCount + drop.balmGranted);
      this.audio.playHealingEmber();
    }
    if (drop.healAmount > 0) {
      this.player.heal(drop.healAmount);
      this.audio.playHealingEmber();
    }
    if (drop.expAmount > 0) {
      this.player.gainExperience(drop.expAmount);
    }
    this.spawnDamageNumber(prop.x, prop.y - 34, drop.label, true, drop.color);
  }

  private applyFireArrowBurn2D(targetEnemy?: Enemy, isBoss: boolean = false): void {
    const spec = ARROW_SPECS_2D.fire;
    for (let tick = 1; tick <= spec.burnTicks; tick++) {
      this.time.delayedCall(tick * 600, () => {
        if (!this.scene.isActive() || this.isActCleared) return;
        if (isBoss && this.currentBoss && this.currentBoss.health > 0 && this.bossSprite) {
          this.currentBoss.takeDamage(spec.burnTickDamage);
          this.spawnDamageNumber(this.currentBoss.position.x + 12, this.currentBoss.position.y - 58, `🔥 -${spec.burnTickDamage}`, false, '#ff8833');
          if (this.currentBoss.health <= 0) {
            this.handleBossDefeated();
          }
        } else if (targetEnemy && targetEnemy.isAlive()) {
          targetEnemy.takeDamage(spec.burnTickDamage);
          this.spawnDamageNumber(targetEnemy.position.x + 8, targetEnemy.position.y - 42, `🔥 -${spec.burnTickDamage}`, false, '#ff8833');
          if (!targetEnemy.isAlive()) {
            const spr = this.enemySprites.get(targetEnemy.id);
            if (spr) {
              this.playAnimSafe(spr, this.getEnemyAnimKey(targetEnemy.id, 'death'), true);
              this.tweens.add({
                targets: spr,
                alpha: 0,
                delay: 220,
                duration: 240,
                onComplete: () => {
                  spr.destroy();
                  this.enemyShadows.get(targetEnemy.id)?.destroy();
                  this.enemyShadows.delete(targetEnemy.id);
                }
              });
            }
          }
        }
      });
    }
  }

  private executeAttack(isHeavy: boolean, comboStep?: ComboStepSpec2D): void {
    const isDisarmed = this.player.disarmManager.isPlayerDisarmed();

    // Khaterine: Ranged Abyssal / Elemental Bow Shot
    if (this.player.id === 'khaterine' && !isDisarmed) {
      this.castKhaterineSpell(isHeavy);
      return;
    }

    const isFinisherCombo = Boolean(comboStep?.isFinisherStep);
    const equippedWeapon = this.player.disarmManager.getCurrentWeapon();
    const isAlbaGrisEquipped = !isDisarmed && (equippedWeapon.id === 'alba_gris' || this.hasAlbaGrisAwakened);
    let attackAnim: string;
    if (isDisarmed) {
      attackAnim = isHeavy ? 'thomas_punch_heavy' : 'thomas_punch_light';
    } else if (isAlbaGrisEquipped && this.anims.exists('thomas_alba_gris_slash')) {
      attackAnim = 'thomas_alba_gris_slash';
    } else if (!isHeavy && comboStep?.step === 2 && this.anims.exists('thomas_combo_slash_2')) {
      attackAnim = 'thomas_combo_slash_2';
    } else {
      attackAnim = (isHeavy || isFinisherCombo) ? 'thomas_slash_heavy' : 'thomas_slash_light';
    }

    this.playAnimSafe(this.playerSprite, attackAnim, true);
    this.audio.playCombatHit(isHeavy || isFinisherCombo);

    if (isHeavy || isFinisherCombo) {
      this.cameras.main.shake(180, isFinisherCombo ? 0.016 : 0.014);
    }

    const playerX = this.playerSprite.x;
    const playerY = this.playerSprite.y;
    const facing = this.player.facingDirection;
    const attackRange = this.player.disarmManager.getCurrentWeapon().range;

    // Fluid forward micro-step during attack (escalates across the 3-hit combo chain!)
    const stepDist = isHeavy ? 10 : (comboStep ? comboStep.stepForwardPx : 6);
    const nextPlayerX = clampWorldX2D(playerX + facing * stepDist);
    this.tweens.add({
      targets: [this.playerSprite, this.playerShadow],
      x: nextPlayerX,
      duration: 90,
      ease: 'Quad.easeOut'
    });
    this.player.position = new Vector2(nextPlayerX, this.player.position.y);

    // Visual Slash Arc Effect using Official VFX Sprite Sheets (fx_slash_gold / fx_slash_abyss)
    if (!isDisarmed) {
      const curWpn = this.player.disarmManager.getCurrentWeapon();
      const isAlbaGris = curWpn.id === 'alba_gris' || this.hasAlbaGrisAwakened;
      const useGoldSlash = isAlbaGris || isHeavy || (comboStep !== undefined && comboStep.step >= 2);
      const vfxKey = useGoldSlash ? 'fx_slash_gold' : 'fx_slash_abyss';
      const vfxScale = isFinisherCombo ? 1.35 : (isHeavy ? 1.25 : (comboStep?.step === 2 ? 1.12 : 1.0));
      this.spawnAnimatedVfx(
        playerX + facing * (isHeavy || isFinisherCombo ? 32 : 26),
        playerY - 26,
        vfxKey,
        vfxScale,
        facing < 0
      );

      if (isFinisherCombo) {
        this.spawnDamageNumber(playerX + facing * 24, playerY - 52, '⚡ ¡COMBO x3!', true, '#ffd700');
      }

      if (isAlbaGris) {
        this.castAlbaGrisWave(playerX, playerY, facing, isHeavy || isFinisherCombo);
      }
    }

    const reachX = attackRange + (isHeavy || isFinisherCombo ? 65 : 45);
    const reachY = isHeavy || isFinisherCombo ? 35 : 26;

    // Opción B: Smash nearby Destructible Props (barrels, crates, Celtic gravestones)
    for (const prop of this.destructibleProps2D) {
      if (prop.broken) continue;
      const pdx = (prop.x - playerX) * facing;
      const pdy = Math.abs(prop.y - playerY);
      if (pdx > -14 && pdx <= reachX + 18 && pdy <= reachY + 22) {
        this.breakDestructibleProp2D(prop);
      }
    }

    // Phase 2 Act IV: Check hit against 3 Destructible Golden Narcotic Braziers & 3 Venetian Guilt Mirrors
    if (this.currentScenario === 4) {
      for (const mirror of this.guiltMirrors2D) {
        if (mirror.shattered) continue;
        const mdx = (mirror.spec.x - playerX) * facing;
        const mdy = Math.abs(mirror.spec.y - playerY);
        if (mdx > -20 && mdx <= reachX + 24 && mdy <= reachY + 34) {
          this.shatterGuiltMirror2D(mirror.spec.index);
        }
      }
      for (const brazier of this.narcoticBraziers2D) {
        if (brazier.destroyed) continue;
        const bdx = (brazier.x - playerX) * facing;
        const bdy = Math.abs(brazier.y - playerY);
        if (bdx > -16 && bdx <= reachX + 20 && bdy <= reachY + 20) {
          this.destroyNarcoticBrazier2D(brazier, true);
        }
      }
    }

    // Check hit against active enemies in 2.5D
    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;
      const dx = (enemy.position.x - playerX) * facing;
      const dy = Math.abs(enemy.position.y - playerY);

      if (dx > 0 && dx <= reachX && dy <= reachY) {
        const counter = this.perfectDodge2D.consumeCounterAttack();
        const comboMult = comboStep?.damageMultiplier ?? 1.0;
        const totalExtraMult = comboMult * counter.damageMultiplier;
        const res = CombatUseCases.executeAttackOnEnemy(this.player, enemy, isHeavy);
        let totalShownDmg = res.damageDealt;

        if (totalExtraMult > 1.01 && enemy.isAlive()) {
          const bonusDmg = Math.max(1, Math.round(res.damageDealt * (totalExtraMult - 1.0)));
          enemy.takeDamage(bonusDmg);
          totalShownDmg += bonusDmg;
        }
        const extraPosture = (comboStep?.bonusPostureDamage ?? 0) + counter.bonusPosture;
        if (extraPosture > 0 && enemy.isAlive()) {
          enemy.damagePosture(extraPosture);
        }

        const curWpn = this.player.disarmManager.getCurrentWeapon();
        if (curWpn.specialEffect === 'ECO_AQUELARRE' && (isHeavy || isFinisherCombo || counter.triggered) && enemy.isAlive()) {
          enemy.takeDamage(12);
          totalShownDmg += 12;
          const echoVfx = this.textures.exists('fx_dagger_vortex_echo') ? 'fx_dagger_vortex_echo' : 'fx_slash_abyss';
          this.spawnAnimatedVfx(enemy.position.x, enemy.position.y - 26, echoVfx, 0.95, facing < 0);
          this.spawnDamageNumber(enemy.position.x, enemy.position.y - 54, '🌙 ECO DE LYRA +12', true, '#d999ff');
        }

        if (counter.triggered) {
          this.audio.playFinisherSound(false);
          this.spawnAnimatedVfx(enemy.position.x, enemy.position.y - 24, 'fx_slash_gold', 1.3, facing < 0);
          this.spawnDamageNumber(enemy.position.x, enemy.position.y - 56, '⚡ ¡CONTRAATAQUE!', true, '#7ef5ff');
        }

        const enemyKilledNow = res.targetKilled || !enemy.isAlive();
        this.cameras.main.shake(isHeavy || isFinisherCombo || counter.triggered ? 160 : 100, isHeavy || isFinisherCombo ? 0.012 : 0.006);
        this.spawnDamageNumber(enemy.position.x, enemy.position.y - 35, totalShownDmg, isHeavy || isFinisherCombo || counter.triggered);

        // Passive Effect: Cosecha de Culpa (Lamento de Oakhaven heals on strike)
        if (curWpn.specialEffect === 'COSECHA_CULPA') {
          this.player.heal(5);
          this.audio.playHealingEmber();
          this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, 5, false, '#88ffaa');
        }

        const sprite = this.enemySprites.get(enemy.id);
        if (sprite) {
          if (isHeavy || isFinisherCombo || counter.triggered) {
            this.triggerHitStop(counter.triggered ? 85 : 65, sprite);
          }
          sprite.setTint(0xff3333);
          this.time.delayedCall(120, () => sprite.clearTint());

          // Phase 2 Act III: Heavy attacks on the Great Stone Bridge push enemies toward the broken parapet -> river abyss!
          if (!enemyKilledNow && this.currentScenario === 3 && (isHeavy || isFinisherCombo)) {
            const pushedY = enemy.position.y - 35;
            enemy.position = new Vector2(enemy.position.x, pushedY);
            if (pushedY <= 208) {
              enemy.health = 0;
              enemy.state = 'DEAD';
              this.audio.playFinisherSound(true);
              this.spawnDamageNumber(enemy.position.x, enemy.position.y - 25, '🌊 ¡AL ABISMO!', true, '#66ccff');
              this.tweens.add({
                targets: sprite,
                y: 165,
                scale: 0.3,
                alpha: 0,
                duration: 450,
                ease: 'Cubic.easeIn',
                onComplete: () => {
                  sprite.destroy();
                  this.enemyShadows.get(enemy.id)?.destroy();
                  this.enemyShadows.delete(enemy.id);
                }
              });
              this.storyProgress.addProgress(25);
              break;
            } else {
              this.tweens.add({ targets: sprite, y: pushedY, duration: 130, ease: 'Cubic.easeOut' });
            }
          }

          if (enemyKilledNow) {
            const deathAnim = this.getEnemyAnimKey(enemy.id, 'death');
            this.playAnimSafe(sprite, deathAnim, true);
            this.spawnAnimatedVfx(enemy.position.x, enemy.position.y - 24, 'fx_bone_shatter', 1.0, false);

            this.tweens.add({
              targets: sprite,
              alpha: 0,
              y: sprite.y - 10,
              delay: 260,
              duration: 280,
              onComplete: () => {
                sprite.destroy();
                this.enemyShadows.get(enemy.id)?.destroy();
                this.enemyShadows.delete(enemy.id);
              }
            });

            const remainingEnemies = this.enemies.filter(e => e.isAlive());
            if (remainingEnemies.length === 0) {
              const clearInfo = resolveActEnemyClearInfo(this.currentScenario);
              clearInfo.milestoneIds.forEach(id => this.storyProgress.completeMilestone(id));
              this.storyProgress.addProgress(25);
              this.triggerShalemBalloon(clearInfo.shalemCallout, 5000);
            } else {
              this.storyProgress.addProgress(15);
            }
          } else {
            // Play stagger animation & fluid knockback across full 1180px world
            const staggerAnim = this.getEnemyAnimKey(enemy.id, 'stagger');
            this.playAnimSafe(sprite, staggerAnim, true);
            const knockDist = isHeavy ? 14 : 8;
            const knockX = clampWorldX2D(enemy.position.x + facing * knockDist);
            enemy.position = new Vector2(knockX, enemy.position.y);
            this.tweens.add({
              targets: sprite,
              x: knockX,
              duration: 110,
              ease: 'Cubic.easeOut'
            });
            const shadow = this.enemyShadows.get(enemy.id);
            if (shadow) {
              this.tweens.add({
                targets: shadow,
                x: knockX,
                duration: 110,
                ease: 'Cubic.easeOut'
              });
            }
          }
        }
        break;
      }
    }

    // Check hit against Training Dummy in Step 2 of Tutorial
    if (this.isTutorialActive && this.tutorialStep === 2 && this.tutorialDummy) {
      const tdx = (this.tutorialDummy.x - playerX) * facing;
      const tdy = Math.abs(this.tutorialDummy.y - playerY);
      if (tdx > 0 && tdx <= reachX + 15 && tdy <= reachY + 12) {
        this.tutorialHits++;
        this.cameras.main.shake(isHeavy ? 140 : 80, isHeavy ? 0.01 : 0.005);
        this.spawnDamageNumber(this.tutorialDummy.x, this.tutorialDummy.y - 45, isHeavy ? 56 : 35, isHeavy);
        this.tutorialDummy.setTint(0xffffff);
        this.time.delayedCall(100, () => this.tutorialDummy?.clearTint());
        if (this.tutorialHits >= 2) {
          this.advanceTrainingStep(3);
        }
      }
    }

    // Check hit against Boss in 2.5D
    if (this.currentBoss && this.bossSprite && this.currentBoss.health > 0) {
      const bdx = (this.currentBoss.position.x - playerX) * facing;
      const bdy = Math.abs(this.currentBoss.position.y - playerY);
      const effectiveReachX = reachX + 25;
      const effectiveReachY = reachY + 16;

      if (bdx > 0 && bdx <= effectiveReachX && bdy <= effectiveReachY) {
        // If boss has active flame shield and attack is heavy -> SHATTER!
        if (this.currentBoss.isFlameShieldActive && isHeavy) {
          this.destroyBossShieldAura();
          this.audio.playSfx('shield_break');
          if (this.textures.exists('fx_shield_shatter_gold')) {
            this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 38, 'fx_shield_shatter_gold', 1.1, false);
          }
          this.triggerHitStop(110, this.bossSprite);
          this.cameras.main.shake(220, 0.02);
          this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 65, '¡ESCUDO ROTO!', true, '#ffd700');
          this.currentBoss.interruptAttack(1400);
          if (this.currentBoss.id === 'madre_morwenna') {
            this.playAnimSafe(this.bossSprite, 'morwenna_stunned', true);
          }
          this.triggerShalemBalloon("Shalem: «¡Eso es, muchacho! ¡El escudo se hizo añicos! ¡Remátala!»", 3200);
        }

        const counter = this.perfectDodge2D.consumeCounterAttack();
        const comboMult = comboStep?.damageMultiplier ?? 1.0;
        const totalExtraMult = comboMult * counter.damageMultiplier;
        const prevPhase = this.currentBoss.phase;
        const res = CombatUseCases.executeAttackOnBoss(this.player, this.currentBoss, isHeavy, false);
        let shownBossDmg = res.damageDealt;

        if (totalExtraMult > 1.01 && this.currentBoss.health > 0) {
          const bonusBossDmg = Math.max(1, Math.round(res.damageDealt * (totalExtraMult - 1.0)));
          this.currentBoss.takeDamage(bonusBossDmg);
          shownBossDmg += bonusBossDmg;
        }
        const extraBossPosture = (comboStep?.bonusPostureDamage ?? 0) + counter.bonusPosture;
        if (extraBossPosture > 0 && this.currentBoss.health > 0) {
          this.currentBoss.posture = Math.max(0, this.currentBoss.posture - extraBossPosture);
        }
        if (counter.triggered) {
          this.audio.playFinisherSound(false);
          this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 32, 'fx_slash_gold', 1.35, facing < 0);
          this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 72, '⚡ ¡CONTRAATAQUE! (+50%)', true, '#7ef5ff');
        }

        const bossMod = this.bossMechanics2D.resolveHitOnBoss({
          bossId: this.currentBoss.id,
          baseDamage: shownBossDmg,
          isHeavy,
          isComboFinisher: isFinisherCombo,
          weaponId: this.player.disarmManager.getCurrentWeapon().id,
          shatteredMirrorsCount: this.canonEvents2D.getShatteredMirrorCount()
        });
        if (bossMod.finalDamage !== shownBossDmg && this.currentBoss.health > 0) {
          const diff = bossMod.finalDamage - shownBossDmg;
          if (diff > 0) {
            this.currentBoss.takeDamage(diff);
          } else if (diff < 0) {
            this.currentBoss.health = Math.min(this.currentBoss.maxHealth, this.currentBoss.health - diff);
          }
          shownBossDmg = bossMod.finalDamage;
        }
        if (bossMod.shieldBlocked) {
          this.audio.playSfx('block');
        } else if (bossMod.shieldShatteredNow) {
          this.audio.playSfx('shield_break');
          if (this.textures.exists('fx_shield_shatter_gold')) {
            this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 38, 'fx_shield_shatter_gold', 1.15, false);
          }
          this.currentBoss.interruptAttack(1600);
          this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(this.currentBoss.id, 'stun'), true);
        }
        if (bossMod.bonusCallout) {
          this.spawnDamageNumber(
            this.currentBoss.position.x,
            this.currentBoss.position.y - 68,
            bossMod.bonusCallout,
            !bossMod.shieldBlocked,
            bossMod.calloutColor || '#ffd700'
          );
        }

        // Phase 2 Act IV: Extra +15% damage per destroyed narcotic brazier against Rex Malphas
        if (this.currentScenario === 4 && this.destroyedBraziers2DCount > 0 && this.currentBoss.health > 0) {
          const extraDmg = Math.round(shownBossDmg * (this.destroyedBraziers2DCount * 0.15));
          if (extraDmg > 0) {
            this.currentBoss.takeDamage(extraDmg);
            this.spawnDamageNumber(this.currentBoss.position.x + 18, this.currentBoss.position.y - 65, `+${extraDmg} SIN INCIENSO`, true, '#ffd700');
          }
        }
        if (prevPhase === BossPhaseType.PHASE_1 && this.currentBoss.phase === BossPhaseType.PHASE_2) {
          if (this.currentBoss.id === 'madre_morwenna') {
            this.bossSpecialAnimLockMs2D = 720;
            this.playAnimSafe(this.bossSprite, 'morwenna_phase2_shockwave', true);
            this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 35, 'fx_pyre_explosion', 1.1, false);
          } else if (this.currentBoss.id === 'rex_malphas' && this.anims.exists('malphas_phase2_transform')) {
            this.bossSpecialAnimLockMs2D = 720;
            this.playAnimSafe(this.bossSprite, 'malphas_phase2_transform', true);
            this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 35, 'fx_slash_gold', 1.35, false);
          }
        }

        if (isHeavy || isFinisherCombo || counter.triggered) {
          this.triggerHitStop(counter.triggered ? 90 : 70, this.bossSprite);
        }

        this.cameras.main.shake(isHeavy || isFinisherCombo ? 200 : 140, isHeavy || isFinisherCombo ? 0.016 : 0.01);
        this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 50, shownBossDmg, true);

        // Passive Effect: Cosecha de Culpa
        const curWpn = this.player.disarmManager.getCurrentWeapon();
        if (curWpn.specialEffect === 'COSECHA_CULPA') {
          this.player.heal(5);
          this.audio.playHealingEmber();
          this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, 5, false, '#88ffaa');
        }

        this.bossSprite.setTint(0xff5555);
        this.time.delayedCall(120, () => this.bossSprite?.clearTint());

        if (res.targetKilled || this.currentBoss.health <= 0) {
          this.handleBossDefeated();
        }
      } else if (bdx > effectiveReachX && this.enemies.filter(e => e.isAlive()).length === 0) {
        this.triggerShalemBalloon(`Shalem: «¡Estás demasiado lejos! ¡Acércate más a ${this.currentBoss.name} para alcanzarle con tu arma!»`, 2800);
      }
    }

    // Reset to idle animation after attack completes
    const attackRecoveryMs = isAlbaGrisEquipped ? 440 : (isHeavy ? 340 : 250);
    this.time.delayedCall(attackRecoveryMs, () => {
      if (this.heroActionAnimLockMs2D <= 0) {
        this.playAnimSafe(this.playerSprite, this.resolveActiveHeroIdleAnim2D());
      }
      this.player.finishAttack();
    });
  }

  private resolveActiveHeroIdleAnim2D(): string {
    const isDisarmed = this.player.disarmManager.isPlayerDisarmed();
    if (this.player.id === 'thomas') {
      if (isDisarmed) return 'thomas_unarmed_idle';
      const curWpn = this.player.disarmManager.getCurrentWeapon();
      if ((curWpn.id === 'alba_gris' || this.hasAlbaGrisAwakened) && this.anims.exists('thomas_alba_gris_idle')) {
        return 'thomas_alba_gris_idle';
      }
      return 'thomas_idle';
    }
    return 'khaterine_idle';
  }

  /**
   * Khaterine [T] / [Q] — *Eco del Aquelarre* (360° spinning Coven dagger vortex with Lyra's spectral silhouette).
   */
  private executeKhaterineEchoVortex2D(): void {
    if (this.player.state === CharacterState.DEAD || this.isTransitioningAct) return;
    if (this.khaterineEchoCooldownMs2D > 0) return;

    this.khaterineEchoCooldownMs2D = 1600;
    this.heroActionAnimLockMs2D = 520;
    const animKey = this.anims.exists('khaterine_echo_vortex') ? 'khaterine_echo_vortex' : 'khaterine_dodge';
    this.playAnimSafe(this.playerSprite, animKey, true);
    this.audio.playDaggerVortex();
    this.cameras.main.shake(170, 0.013);

    const px = this.playerSprite.x;
    const py = this.playerSprite.y;
    const vortexRadiusX = 82;
    const vortexRadiusY = 42;

    const echoVortexVfx = this.textures.exists('fx_dagger_vortex_echo') ? 'fx_dagger_vortex_echo' : 'fx_slash_abyss';
    this.spawnAnimatedVfx(px, py - 28, echoVortexVfx, 1.05, false);
    this.spawnDamageNumber(px, py - 58, '✦ ¡ECO DEL AQUELARRE!', true, '#e0a3ff');

    for (const prop of this.destructibleProps2D) {
      if (!prop.broken && Math.abs(prop.x - px) <= vortexRadiusX && Math.abs(prop.y - py) <= vortexRadiusY) {
        this.breakDestructibleProp2D(prop);
      }
    }

    if (this.currentScenario === 4) {
      for (const mirror of this.guiltMirrors2D) {
        if (!mirror.shattered && Math.abs(mirror.spec.x - px) <= vortexRadiusX && Math.abs(mirror.spec.y - py) <= vortexRadiusY + 12) {
          this.shatterGuiltMirror2D(mirror.spec.index);
        }
      }
      for (const brazier of this.narcoticBraziers2D) {
        if (!brazier.destroyed && Math.abs(brazier.x - px) <= vortexRadiusX && Math.abs(brazier.y - py) <= vortexRadiusY) {
          this.destroyNarcoticBrazier2D(brazier, false);
        }
      }
    }

    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;
      if (Math.abs(enemy.position.x - px) <= vortexRadiusX && Math.abs(enemy.position.y - py) <= vortexRadiusY) {
        const res = CombatUseCases.executeAttackOnEnemy(this.player, enemy, true);
        enemy.damagePosture(28);
        this.spawnDamageNumber(enemy.position.x, enemy.position.y - 36, res.damageDealt, true, '#e0a3ff');
        const spr = this.enemySprites.get(enemy.id);
        if (spr) {
          if (!enemy.isAlive()) {
            this.playAnimSafe(spr, this.getEnemyAnimKey(enemy.id, 'death', enemy.type), true);
            this.tweens.add({
              targets: spr,
              alpha: 0,
              delay: 320,
              duration: 260,
              onComplete: () => {
                spr.destroy();
                this.enemyShadows.get(enemy.id)?.destroy();
                this.enemyShadows.delete(enemy.id);
              }
            });
          } else {
            this.playAnimSafe(spr, this.getEnemyAnimKey(enemy.id, 'stagger', enemy.type), true);
          }
        }
      }
    }

    if (this.currentBoss && this.bossSprite && this.currentBoss.health > 0) {
      if (Math.abs(this.currentBoss.position.x - px) <= vortexRadiusX + 14 && Math.abs(this.currentBoss.position.y - py) <= vortexRadiusY + 12) {
        const res = CombatUseCases.executeAttackOnBoss(this.player, this.currentBoss, true, false);
        this.currentBoss.posture = Math.max(0, this.currentBoss.posture - 26);
        this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 52, res.damageDealt, true, '#e0a3ff');
        if (this.currentBoss.health <= 0) {
          this.handleBossDefeated();
        }
      }
    }

    this.time.delayedCall(510, () => {
      if (this.player.id === 'khaterine' && this.player.state !== CharacterState.DEAD) {
        this.playAnimSafe(this.playerSprite, this.resolveActiveHeroIdleAnim2D());
      }
    });
  }

  /** Khaterine shoots a ranged Abyssal Arrow / Energy Bolt using khaterine_shoot_light/heavy/fire/silver and fx_arrow_abyssal. */
  private castKhaterineSpell(isHeavy: boolean): void {
    let shootAnim = isHeavy ? 'khaterine_shoot_heavy' : 'khaterine_shoot_light';
    if (this.activeArrowType2D === 'fire' && this.anims.exists('khaterine_shoot_fire')) {
      shootAnim = 'khaterine_shoot_fire';
    } else if (this.activeArrowType2D === 'silver' && this.anims.exists('khaterine_shoot_silver')) {
      shootAnim = 'khaterine_shoot_silver';
    }
    this.playAnimSafe(this.playerSprite, shootAnim, true);
    this.audio.playSfx('dodge');

    const px = this.playerSprite.x;
    const py = this.playerSprite.y;
    const facing = this.player.facingDirection;

    // Fluid forward micro-step during cast (full 1180px panoramic world)
    const stepDist = isHeavy ? 8 : 4;
    const nextPlayerX = clampWorldX2D(px + facing * stepDist);
    this.tweens.add({
      targets: [this.playerSprite, this.playerShadow],
      x: nextPlayerX,
      duration: 90,
      ease: 'Quad.easeOut'
    });
    this.player.position = new Vector2(nextPlayerX, py);

    // Official Animated Elemental/Abyssal Arrow Projectile (fx_arrow_fire_trail / fx_arrow_silver_trail / fx_arrow_abyssal)
    const arrowSpec = ARROW_SPECS_2D[this.activeArrowType2D];
    const projTexKey =
      this.activeArrowType2D === 'fire' && this.textures.exists('fx_arrow_fire_trail')
        ? 'fx_arrow_fire_trail'
        : this.activeArrowType2D === 'silver' && this.textures.exists('fx_arrow_silver_trail')
          ? 'fx_arrow_silver_trail'
          : 'fx_arrow_abyssal';
    const projectile = this.add.sprite(px + facing * 22, py - 28, projTexKey, 0)
      .setFlipX(facing < 0)
      .setScale(isHeavy ? 1.2 : 1.0)
      .setDepth(py + 3);
    if (projTexKey === 'fx_arrow_abyssal') {
      projectile.setTint(arrowSpec.tint);
    }
    this.playAnimSafe(projectile, projTexKey);

    const travelDist = isHeavy ? 320 : 250;
    const targetX = clampWorldX2D(px + facing * travelDist, 20);
    const speed = 440; // px/sec
    const duration = Math.abs(targetX - px) / speed * 1000;

    let hasHit = false;

    this.tweens.add({
      targets: [projectile],
      x: targetX,
      duration,
      ease: 'Linear',
      onUpdate: () => {
        if (hasHit) return;

        const currentX = projectile.x;
        const currentY = projectile.y;

        // Check collision with training dummy during tutorial
        if (this.isTutorialActive && this.tutorialStep === 2 && this.tutorialDummy) {
          const ddist = Math.hypot(this.tutorialDummy.x - currentX, this.tutorialDummy.y - currentY);
          if (ddist < 35) {
            hasHit = true;
            this.tutorialHits++;
            this.explodeAbyssalOrb(currentX, currentY, isHeavy);
            this.tutorialDummy.setTint(0xffffff);
            this.time.delayedCall(100, () => this.tutorialDummy?.clearTint());
            projectile.destroy();
            if (this.tutorialHits >= 2) {
              this.advanceTrainingStep(3);
            }
            return;
          }
        }

        // Check collision with Act IV Venetian Guilt Mirrors & Golden Narcotic Braziers
        if (this.currentScenario === 4) {
          for (const mirror of this.guiltMirrors2D) {
            if (!mirror.shattered && Math.hypot(mirror.spec.x - currentX, mirror.spec.y - (currentY + 18)) < 42) {
              hasHit = true;
              this.shatterGuiltMirror2D(mirror.spec.index);
              projectile.destroy();
              return;
            }
          }
          for (const brazier of this.narcoticBraziers2D) {
            if (!brazier.destroyed && Math.hypot(brazier.x - currentX, brazier.y - (currentY + 18)) < 36) {
              hasHit = true;
              this.destroyNarcoticBrazier2D(brazier, false);
              projectile.destroy();
              return;
            }
          }
        }

        // Check collision with Destructible Props (barrels, crates, gravestones)
        for (const prop of this.destructibleProps2D) {
          if (!prop.broken && Math.hypot(prop.x - currentX, prop.y - (currentY + 18)) < 32) {
            hasHit = true;
            this.breakDestructibleProp2D(prop);
            projectile.destroy();
            return;
          }
        }

        // Check collision with alive enemies
        for (const enemy of this.enemies) {
          if (!enemy.isAlive()) continue;
          const edist = Math.hypot(enemy.position.x - currentX, enemy.position.y - currentY);
          if (edist < 35) {
            hasHit = true;
            this.explodeAbyssalOrb(currentX, currentY, isHeavy, enemy);
            projectile.destroy();
            return;
          }
        }

        // Check collision with boss
        if (this.currentBoss && this.currentBoss.health > 0 && this.bossSprite) {
          const bdist = Math.hypot(this.currentBoss.position.x - currentX, this.currentBoss.position.y - currentY);
          if (bdist < 45) {
            hasHit = true;
            this.rangedHitsOnBoss++;
            if (this.currentBoss.id === 'madre_morwenna' && !this.currentBoss.isFlameShieldActive && this.rangedHitsOnBoss >= 2) {
              this.currentBoss.activateFlameShield(80);
              this.createBossShieldAura();
              this.triggerShalemBalloon("Shalem: «¡Madre Morwenna levantó el Escudo Ígneo! ¡Cambia a Thomas con [TAB] y destrózalo con un golpe fuerte [K]!»", 4000);
            }
            this.explodeAbyssalOrb(currentX, currentY, isHeavy, undefined, true);
            projectile.destroy();
            return;
          }
        }
      },
      onComplete: () => {
        if (!hasHit) {
          projectile.destroy();
        }
      }
    });

    // Reset to khaterine_idle animation after casting
    this.time.delayedCall(isHeavy ? 320 : 220, () => {
      this.playAnimSafe(this.playerSprite, 'khaterine_idle');
      this.player.finishAttack();
    });
  }

  private explodeAbyssalOrb(x: number, y: number, isHeavy: boolean, targetEnemy?: Enemy, isBoss: boolean = false): void {
    const arrowSpec = ARROW_SPECS_2D[this.activeArrowType2D];
    const counter = this.perfectDodge2D.consumeCounterAttack();
    this.audio.playCombatHit(isHeavy || counter.triggered);
    this.cameras.main.shake(isHeavy || counter.triggered ? 160 : 90, isHeavy ? 0.012 : 0.006);

    // Elemental Impact VFX per Arrow Type
    if (arrowSpec.id === 'fire') {
      this.spawnAnimatedVfx(x, y, 'fx_pyre_explosion', isHeavy ? 0.85 : 0.65, false);
    } else if (arrowSpec.id === 'silver') {
      this.spawnAnimatedVfx(x, y, 'fx_parry_spark', isHeavy ? 1.25 : 1.0, false);
    } else {
      this.spawnAnimatedVfx(x, y, 'fx_slash_abyss', isHeavy ? 1.25 : 0.95, false);
    }

    if (isBoss && this.currentBoss && this.bossSprite) {
      const prevPhase = this.currentBoss.phase;
      const res = CombatUseCases.executeAttackOnBoss(this.player, this.currentBoss, isHeavy, true);
      let shownBossDmg = res.damageDealt;

      // Silver Arrow pierces Flame Shield & deals heavy bonus posture break!
      if (arrowSpec.piercesFlameShield && this.currentBoss.isFlameShieldActive && this.currentBoss.health > 0) {
        const pierceBonus = isHeavy ? 22 : 16;
        this.currentBoss.takeDamage(pierceBonus);
        shownBossDmg += pierceBonus;
        this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 68, `🥈 PERFORA ESCUDO +${pierceBonus}`, true, '#8cf4ff');
      }
      if (counter.triggered && this.currentBoss.health > 0) {
        const counterBonus = Math.max(1, Math.round(shownBossDmg * 0.5));
        this.currentBoss.takeDamage(counterBonus);
        shownBossDmg += counterBonus;
        this.audio.playFinisherSound(false);
        this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 74, '⚡ ¡CONTRAATAQUE!', true, '#7ef5ff');
      }
      const totalBossPosture = arrowSpec.bonusPosture + counter.bonusPosture;
      if (totalBossPosture > 0 && this.currentBoss.health > 0) {
        this.currentBoss.posture = Math.max(0, this.currentBoss.posture - totalBossPosture);
      }
      if (arrowSpec.burnTicks > 0 && this.currentBoss.health > 0) {
        this.applyFireArrowBurn2D(undefined, true);
      }

      const rangedBossMod = this.bossMechanics2D.resolveHitOnBoss({
        bossId: this.currentBoss.id,
        baseDamage: shownBossDmg,
        isHeavy,
        isSilverArrow: arrowSpec.id === 'silver',
        shatteredMirrorsCount: this.canonEvents2D.getShatteredMirrorCount()
      });
      if (rangedBossMod.finalDamage !== shownBossDmg && this.currentBoss.health > 0) {
        const diff = rangedBossMod.finalDamage - shownBossDmg;
        if (diff > 0) {
          this.currentBoss.takeDamage(diff);
        } else if (diff < 0) {
          this.currentBoss.health = Math.min(this.currentBoss.maxHealth, this.currentBoss.health - diff);
        }
        shownBossDmg = rangedBossMod.finalDamage;
      }
      if (rangedBossMod.shieldBlocked) {
        this.audio.playSfx('block');
      } else if (rangedBossMod.shieldShatteredNow) {
        this.audio.playSfx('shield_break');
        if (this.textures.exists('fx_shield_shatter_gold')) {
          this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 38, 'fx_shield_shatter_gold', 1.15, false);
        }
        this.currentBoss.interruptAttack(1600);
        this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(this.currentBoss.id, 'stun'), true);
      }
      if (rangedBossMod.bonusCallout) {
        this.spawnDamageNumber(
          this.currentBoss.position.x,
          this.currentBoss.position.y - 78,
          rangedBossMod.bonusCallout,
          !rangedBossMod.shieldBlocked,
          rangedBossMod.calloutColor || '#ffd700'
        );
      }

      if (prevPhase === BossPhaseType.PHASE_1 && this.currentBoss.phase === BossPhaseType.PHASE_2) {
        if (this.currentBoss.id === 'madre_morwenna') {
          this.bossSpecialAnimLockMs2D = 720;
          this.playAnimSafe(this.bossSprite, 'morwenna_phase2_shockwave', true);
          this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 35, 'fx_pyre_explosion', 1.1, false);
        } else if (this.currentBoss.id === 'rex_malphas' && this.anims.exists('malphas_phase2_transform')) {
          this.bossSpecialAnimLockMs2D = 720;
          this.playAnimSafe(this.bossSprite, 'malphas_phase2_transform', true);
          this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 35, 'fx_slash_gold', 1.35, false);
        }
      }
      const damageCol = this.currentBoss.isFlameShieldActive && !arrowSpec.piercesFlameShield ? '#ffaa44' : arrowSpec.popupColor;
      const label = this.currentBoss.isFlameShieldActive && !arrowSpec.piercesFlameShield ? `${shownBossDmg} [ESCUDO]` : shownBossDmg;
      this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 50, label, isHeavy || counter.triggered, damageCol);
      this.bossSprite.setTint(arrowSpec.tint);
      this.time.delayedCall(120, () => this.bossSprite?.clearTint());
      if (res.targetKilled || this.currentBoss.health <= 0) {
        this.handleBossDefeated();
      }
    } else if (targetEnemy) {
      const res = CombatUseCases.executeAttackOnEnemy(this.player, targetEnemy, isHeavy);
      let shownEnemyDmg = res.damageDealt;

      if (counter.triggered && targetEnemy.isAlive()) {
        const counterBonus = Math.max(1, Math.round(shownEnemyDmg * 0.5));
        targetEnemy.takeDamage(counterBonus);
        shownEnemyDmg += counterBonus;
        this.audio.playFinisherSound(false);
        this.spawnDamageNumber(targetEnemy.position.x, targetEnemy.position.y - 54, '⚡ ¡CONTRAATAQUE!', true, '#7ef5ff');
      }
      const totalPosture = arrowSpec.bonusPosture + counter.bonusPosture;
      if (totalPosture > 0 && targetEnemy.isAlive()) {
        targetEnemy.damagePosture(totalPosture);
      }
      if (arrowSpec.burnTicks > 0 && targetEnemy.isAlive()) {
        this.applyFireArrowBurn2D(targetEnemy, false);
      }

      // Abyssal Arrow AoE Splash to nearby enemies!
      if (arrowSpec.splashRadiusPx > 0) {
        for (const other of this.enemies) {
          if (other.id === targetEnemy.id || !other.isAlive()) continue;
          if (Math.hypot(other.position.x - x, other.position.y - y) <= arrowSpec.splashRadiusPx) {
            const splashDmg = Math.max(6, Math.round(shownEnemyDmg * 0.55));
            other.takeDamage(splashDmg);
            this.spawnDamageNumber(other.position.x, other.position.y - 32, splashDmg, false, '#d477ff');
          }
        }
      }

      this.spawnDamageNumber(targetEnemy.position.x, targetEnemy.position.y - 35, shownEnemyDmg, isHeavy || counter.triggered, arrowSpec.popupColor);
      const sprite = this.enemySprites.get(targetEnemy.id);
      if (sprite) {
        sprite.setTint(arrowSpec.tint);
        this.time.delayedCall(120, () => sprite.clearTint());

        if (res.targetKilled || targetEnemy.health <= 0) {
          const deathAnim = this.getEnemyAnimKey(targetEnemy.id, 'death');
          this.playAnimSafe(sprite, deathAnim, true);
          this.tweens.add({
            targets: sprite,
            alpha: 0,
            y: sprite.y - 10,
            delay: 240,
            duration: 250,
            onComplete: () => {
              sprite.destroy();
              this.enemyShadows.get(targetEnemy.id)?.destroy();
              this.enemyShadows.delete(targetEnemy.id);
            }
          });
          const remainingEnemies = this.enemies.filter(e => e.isAlive());
          if (remainingEnemies.length === 0) {
            const clearInfo = resolveActEnemyClearInfo(this.currentScenario);
            clearInfo.milestoneIds.forEach(id => this.storyProgress.completeMilestone(id));
            this.storyProgress.addProgress(25);
            this.triggerShalemBalloon(clearInfo.shalemCallout, 5000);
          }
        } else {
          const staggerAnim = this.getEnemyAnimKey(targetEnemy.id, 'stagger');
          this.playAnimSafe(sprite, staggerAnim, true);
          // Knockback scaled by Arrow Type across full 1180px world
          const facing = this.player.facingDirection;
          const baseKnock = arrowSpec.knockbackPx + (isHeavy ? 6 : 0);
          const knockX = clampWorldX2D(targetEnemy.position.x + facing * baseKnock);
          targetEnemy.position = new Vector2(knockX, targetEnemy.position.y);
          this.tweens.add({ targets: sprite, x: knockX, duration: 110, ease: 'Cubic.easeOut' });
          const shadow = this.enemyShadows.get(targetEnemy.id);
          if (shadow) {
            this.tweens.add({ targets: shadow, x: knockX, duration: 110, ease: 'Cubic.easeOut' });
          }
        }
      }
    }
  }

  /** Thomas swings Alba Gris with a piercing wave of holy and dark light (`fx_alba_gris_bisect`). */
  private castAlbaGrisWave(px: number, py: number, facing: number, isHeavy: boolean): void {
    this.audio.playHealingEmber();

    if (this.textures.exists('fx_alba_gris_bisect')) {
      this.spawnAnimatedVfx(px + facing * 42, py - 32, 'fx_alba_gris_bisect', isHeavy ? 1.1 : 0.92, facing < 0);
    }

    // Sacred Wave of Light and Shadow
    const waveTex = this.textures.exists('fx_alba_gris_bisect') ? 'fx_alba_gris_bisect' : 'particle_slash_heavy';
    const wave = this.add.sprite(px + facing * 25, py - 28, waveTex, 0)
      .setScale(isHeavy ? 1.1 : 0.9)
      .setFlipX(facing < 0)
      .setAlpha(0.95)
      .setDepth(py + 3);
    if (waveTex === 'fx_alba_gris_bisect') {
      this.playAnimSafe(wave, 'fx_alba_gris_bisect', true);
    } else {
      wave.setTint(0xfff8d6);
    }

    const targetX = clampWorldX2D(px + facing * 260, 20);
    this.tweens.add({
      targets: wave,
      x: targetX,
      alpha: 0,
      scaleY: 1.8,
      duration: 320,
      ease: 'Quad.easeOut',
      onComplete: () => wave.destroy()
    });

    // Pierces all enemies in path (balanced late-game bonus wave)
    const bonusHolyDmg = isHeavy ? 26 : 16;
    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) continue;
      const dx = (enemy.position.x - px) * facing;
      const dy = Math.abs(enemy.position.y - py);
      if (dx > 0 && dx <= 260 && dy <= 45) {
        enemy.health = Math.max(0, enemy.health - bonusHolyDmg);
        this.spawnDamageNumber(enemy.position.x, enemy.position.y - 35, bonusHolyDmg, true, '#fff59d');
        const sprite = this.enemySprites.get(enemy.id);
        if (sprite) {
          sprite.setTint(0xfff0aa);
          this.time.delayedCall(120, () => sprite.clearTint());
        }
      }
    }

    if (this.currentBoss && this.currentBoss.health > 0 && this.bossSprite) {
      const bdx = (this.currentBoss.position.x - px) * facing;
      const bdy = Math.abs(this.currentBoss.position.y - py);
      if (bdx > 0 && bdx <= 270 && bdy <= 55) {
        const extraBossDmg = isHeavy ? 34 : 22;
        this.currentBoss.health = Math.max(0, this.currentBoss.health - extraBossDmg);
        this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 50, extraBossDmg, true, '#fff59d');
        this.bossSprite.setTint(0xfff0aa);
        this.time.delayedCall(120, () => this.bossSprite?.clearTint());
        if (this.currentBoss.health <= 0) {
          this.handleBossDefeated();
        }
      }
    }
  }

  /** Forges and equips Alba Gris in Act III after speaking with Elowen. */
  private awakenAlbaGris(): void {
    this.hasAlbaGrisAwakened = true;
    if (!this.unlockedWeaponIds.includes('alba_gris')) {
      this.unlockedWeaponIds.push('alba_gris');
    }
    const albaGris = Weapon.createAlbaGris();
    const thomasChar = this.player.id === 'thomas' ? this.player : this.allyChar;
    thomasChar.disarmManager.setEquippedPrimary(albaGris);
    this.audio.playHealingEmber();

    const banner = this.add.text(vpX2D(320), vpY2D(95), '✦ ¡ESPADA SAGRADA ALBA GRIS FORJADA! ✦\n«Fuego Negro y Gota de Luz Divina Unidos»', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11px',
      color: '#ffd700',
      backgroundColor: '#1b0e2b',
      padding: { x: 8, y: 5 },
      stroke: '#000000',
      strokeThickness: 2,
      align: 'center',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(450).setScrollFactor(0);

    // Phase 3 Act V: Transform Shalem into his True Form — Abyssal Obsidian & Gold Lion (`shalem_lion_*` 96x96)
    if (this.currentScenario === 5 && this.shalemSprite) {
      this.isShalemLion2DActive = true;
      this.shalemLion2DTimer = 1.5;
      this.shalemLionActionLockMs2D = 550;
      const lionTex = this.textures.exists('shalem_lion_roar')
        ? 'shalem_lion_roar'
        : (this.textures.exists('shalem_lion_idle') ? 'shalem_lion_idle' : 'shalem_lion_2d');
      if (this.textures.exists(lionTex)) {
        this.shalemSprite.clearTint();
        this.shalemSprite.setTexture(lionTex, 0);
        this.shalemSprite.setScale(1);
        this.normalizeSprite(this.shalemSprite, 96, 96, 0.5, 0.958333);
        const roarOrIdle = this.anims.exists('shalem_lion_roar')
          ? 'shalem_lion_roar'
          : (this.anims.exists('shalem_lion_idle') ? 'shalem_lion_idle' : 'shalem_lion_2d_idle');
        this.playAnimSafe(this.shalemSprite, roarOrIdle, true);
      }
      this.spawnAnimatedVfx(this.shalemSprite.x, this.shalemSprite.y - 24, 'fx_pyre_explosion', 1.15, false);
      this.spawnDamageNumber(this.shalemSprite.x, this.shalemSprite.y - 60, '✦ ¡SHALEM: LEÓN ABISMAL!', true, '#ffd700');
      this.triggerShalemBalloon('✦ ¡SHALEM ROMPE SU PACTO: LEÓN ABISMAL! ¡Desgarrará a Astaroth cada 3s (-45 HP)!', 4800);
    }

    if (this.player.id === 'thomas' && this.anims.exists('thomas_alba_gris_idle')) {
      this.playAnimSafe(this.playerSprite, 'thomas_alba_gris_idle', true);
    }

    this.tweens.add({
      targets: banner,
      y: vpY2D(75),
      alpha: 0,
      duration: 3500,
      ease: 'Sine.easeOut',
      onComplete: () => banner.destroy()
    });
  }

  /** Phase 2 Act III: Spawns Martín el Armero & Tobías el Acólito using their dedicated Block B pixel-art sheets. */
  private spawnBridgeAllies2D(): void {
    if (this.martinSprite || this.tobiasSprite) return;
    const martinKey = this.textures.exists('npc_martin_prisoner') ? 'npc_martin_prisoner' : 'thomas_idle';
    const tobiasKey = this.textures.exists('npc_tobias_acolyte') ? 'npc_tobias_acolyte' : 'thomas_idle';

    this.martinSprite = this.normalizeSprite(this.add.sprite(220, 232, martinKey, 0), 64, 64, 0.5, 0.916667)
      .setDepth(232);
    if (!this.textures.exists('npc_martin_prisoner')) {
      this.martinSprite.setTint(0xa3ffc7);
    }
    this.playAnimSafe(this.martinSprite, martinKey);

    this.tobiasSprite = this.normalizeSprite(this.add.sprite(245, 276, tobiasKey, 0), 48, 48, 0.5, 0.916667)
      .setDepth(276);
    if (!this.textures.exists('npc_tobias_acolyte')) {
      this.tobiasSprite.setTint(0x88ddff);
    }
    this.playAnimSafe(this.tobiasSprite, tobiasKey);

    this.bridgeAlliesAttackTimer2D = 1.2;
    this.martinAttackAnimLockMs2D = 0;
    this.spawnDamageNumber(235, 200, '⚔ ¡MARTÍN Y TOBÍAS SE UNEN AL COMBATE!', true, '#a3ffc7');
  }

  /** Triggers a Perfect Parry when blocking within 280ms of an incoming attack. */
  private triggerPerfectParry(sourceX: number, sourceY: number, isBoss: boolean, enemy?: Enemy): void {
    this.audio.playSfx('block');
    this.audio.playFinisherSound(false);
    this.triggerHitStop(110);

    // Play Official Parry Animation & Spark VFX
    if (this.player.id === 'thomas') {
      this.playAnimSafe(this.playerSprite, 'thomas_parry', true);
    } else {
      this.playAnimSafe(this.playerSprite, 'khaterine_ward', true);
    }
    this.spawnAnimatedVfx(this.playerSprite.x + this.player.facingDirection * 18, this.playerSprite.y - 26, 'fx_parry_spark', 1.15, false);

    // Screen Flash & Camera Shake
    this.cameras.main.flash(200, 255, 240, 160);
    this.cameras.main.shake(140, 0.015);

    // Floating Golden Banner
    const parryBanner = this.add.text(this.playerSprite.x, this.playerSprite.y - 60, '★ ¡PARRY PERFECTO! ★', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 3,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(400);

    this.tweens.add({
      targets: parryBanner,
      y: parryBanner.y - 25,
      alpha: 0,
      duration: 750,
      ease: 'Cubic.easeOut',
      onComplete: () => parryBanner.destroy()
    });

    // Ripple shockwave
    const ripple = this.add.circle(this.playerSprite.x, this.playerSprite.y - 25, 10, 0xffd700, 0.8)
      .setDepth(this.playerSprite.y + 1);
    this.tweens.add({
      targets: ripple,
      radius: 50,
      alpha: 0,
      duration: 250,
      ease: 'Quad.easeOut',
      onComplete: () => ripple.destroy()
    });

    // Deal heavy posture break (opening [E] Finishers!) and balanced counter-damage
    const counterDamage = isBoss ? 42 : 32;
    const facing = this.player.facingDirection;

    if (isBoss && this.currentBoss && this.bossSprite) {
      if (this.currentBoss.id === 'capitan_aureo') {
        const brokeNow = this.bossMechanics2D.breakVaneTowerShield(4800);
        if (brokeNow) {
          this.audio.playSfx('shield_break');
          this.spawnDamageNumber(sourceX, sourceY - 66, '✦ ¡ESCUDO DE TORRE QUEBRADO!', true, '#ffd700');
        }
      } else if (this.currentBoss.id === 'guardian_crisol') {
        this.bossMechanics2D.exposeCrucibleValve(3000);
      }
      this.currentBoss.posture = Math.max(0, this.currentBoss.posture - 65);
      if (this.currentBoss.posture === 0) {
        this.currentBoss.interruptAttack(2200);
        if (this.currentBoss.id === 'madre_morwenna') {
          this.playAnimSafe(this.bossSprite, 'morwenna_stunned', true);
        }
      }
      this.currentBoss.health = Math.max(0, this.currentBoss.health - counterDamage);
      this.spawnDamageNumber(sourceX, sourceY - 45, counterDamage, true, '#ffd700');
      this.bossSprite.setTint(0xffeedd);
      this.time.delayedCall(160, () => this.bossSprite?.clearTint());
      if (this.currentBoss.health <= 0) {
        this.handleBossDefeated();
      }
    } else if (enemy) {
      enemy.posture = Math.max(0, enemy.posture - 55);
      if (enemy.posture === 0) {
        enemy.interruptAttack(2200);
      }
      enemy.health = Math.max(0, enemy.health - counterDamage);
      this.spawnDamageNumber(sourceX, sourceY - 45, counterDamage, true, '#ffd700');
      const sprite = this.enemySprites.get(enemy.id);
      if (sprite) {
        const staggerAnim = this.getEnemyAnimKey(enemy.id, 'stagger');
        this.playAnimSafe(sprite, staggerAnim, true);
        sprite.setTint(0xffeedd);
        this.time.delayedCall(160, () => sprite.clearTint());
        const knockX = clampWorldX2D(enemy.position.x + facing * 25);
        enemy.position = new Vector2(knockX, enemy.position.y);
        this.tweens.add({ targets: sprite, x: knockX, duration: 120, ease: 'Cubic.easeOut' });
        const shadow = this.enemyShadows.get(enemy.id);
        if (shadow) {
          this.tweens.add({ targets: shadow, x: knockX, duration: 120, ease: 'Cubic.easeOut' });
        }
      }
    }
  }

  // ==========================================
  // FINISHER & HIT-STOP SYSTEM
  // ==========================================
  private triggerHitStop(durationMs: number, targetSprite?: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): void {
    this.isHitStopped = true;
    this.hitStopTimer = durationMs;
    this.hitStopTargetSprite = targetSprite;
    if (targetSprite) {
      this.hitStopOriginalX = targetSprite.x;
    }
  }

  private clearHitStopJitter(): void {
    if (this.hitStopTargetSprite && this.hitStopTargetSprite.active) {
      this.hitStopTargetSprite.x = this.hitStopOriginalX;
    }
    this.hitStopTargetSprite = undefined;
  }

  private spawnFinisherSlash(x: number, y: number, _angleDeg: number, _tintColor: number, scaleMultiplier: number = 1.3): void {
    this.spawnAnimatedVfx(x, y, scaleMultiplier >= 1.5 ? 'fx_slash_gold' : 'fx_slash_abyss', scaleMultiplier, false);
  }

  private spawnAshExplosion(x: number, y: number): void {
    this.spawnAnimatedVfx(x, y, 'fx_pyre_explosion', 1.15, false);

    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 + (Math.random() * 0.4 - 0.2);
      const speed = Phaser.Math.Between(45, 110);
      const isGold = Math.random() > 0.45;
      const col = isGold ? 0xffd700 : 0x241133;
      const r = Phaser.Math.Between(3, 5);

      const p = this.add.circle(x, y, r, col, 0.9).setDepth(y + 11);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(angle) * speed,
        y: y + Math.sin(angle) * speed * 0.7,
        alpha: 0,
        scale: 0.3,
        duration: Phaser.Math.Between(260, 420),
        ease: 'Cubic.easeOut',
        onComplete: () => p.destroy()
      });
    }
  }

  private executeFinisherSequence(): void {
    if (!this.finisherTarget || this.isFinisherActive) return;
    this.isFinisherActive = true;
    this.isInvulnerable = true;

    const target = this.finisherTarget;
    const isBoss = target.isBoss;
    const targetSprite = target.sprite;
    const targetObj = isBoss ? target.boss! : target.enemy!;
    if (!targetObj || (isBoss ? target.boss!.health <= 0 : !target.enemy!.isAlive())) {
      this.isFinisherActive = false;
      this.isInvulnerable = false;
      return;
    }

    // 1. Lock player state and face target + play Finisher animation (positive scale + setFlipX)
    this.player.state = CharacterState.ATTACKING;
    this.player.move(0, 0);
    const facing = targetSprite.x >= this.playerSprite.x ? 1 : -1;
    this.player.facingDirection = facing;
    const absScale = Math.abs(this.playerSprite.scaleY);
    this.playerSprite.setScale(absScale, absScale).setFlipX(facing < 0);
    this.playAnimSafe(this.playerSprite, this.player.id === 'thomas' ? 'thomas_finisher' : 'khaterine_shoot_heavy', true);

    // 2. Play Finisher Audio
    this.audio.playFinisherSound(true);

    // 3. Cinematic Camera Zoom & Dramatic Flash
    this.cameras.main.zoomTo(HD_ZOOM_2D * 1.22, 140, 'Quad.easeOut');
    this.cameras.main.flash(180, 255, 230, 100);

    // 4. Notify HUD via Domain Event
    EventBus.getInstance().publish(
      new FinisherTriggeredEvent(
        isBoss ? target.boss!.id : target.enemy!.id,
        FinisherStyle.CINEMATIC_COMBO,
        isBoss ? 95 : target.enemy!.health
      )
    );

    // 5. Dash step right in front of target (across full 1180px panoramic world)
    const strikeTargetX = clampWorldX2D(targetSprite.x - facing * 28);
    const strikeTargetY = targetSprite.y;
    this.tweens.add({
      targets: [this.playerSprite, this.playerShadow],
      x: strikeTargetX,
      y: strikeTargetY,
      duration: 80,
      ease: 'Cubic.easeOut'
    });
    this.player.position = new Vector2(strikeTargetX, strikeTargetY);

    // Strike 1 (t = 90ms): Crimson Abyssal Slash
    this.time.delayedCall(90, () => {
      if (!this.scene.isActive()) return;
      this.audio.playCombatHit(true);
      this.cameras.main.shake(120, 0.012);
      this.spawnFinisherSlash(targetSprite.x, targetSprite.y - 20, 40, 0xff3355, 1.3);
      this.spawnDamageNumber(targetSprite.x, targetSprite.y - 45, '⚡ TINTA NEGRA', true, '#ff5577');
      targetSprite.setTint(0xff5555);
      this.time.delayedCall(70, () => targetSprite.clearTint());
    });

    // Strike 2 (t = 210ms): Rising Abyssal Purple Slash
    this.time.delayedCall(210, () => {
      if (!this.scene.isActive()) return;
      this.audio.playCombatHit(true);
      this.cameras.main.shake(160, 0.016);
      this.spawnFinisherSlash(targetSprite.x, targetSprite.y - 25, -45, 0xbb33ff, 1.4);
      this.spawnDamageNumber(targetSprite.x, targetSprite.y - 50, '⚡ FILO DEL ABISMO', true, '#ddaaff');
      targetSprite.setTint(0xdd55ff);
      this.time.delayedCall(70, () => targetSprite.clearTint());
    });

    // Strike 3 (t = 340ms): Climax Finisher Impact
    this.time.delayedCall(340, () => {
      if (!this.scene.isActive()) return;
      this.audio.playFinisherSound(false);
      this.cameras.main.shake(300, 0.025);
      this.cameras.main.flash(200, 255, 255, 255);
      this.spawnFinisherSlash(targetSprite.x, targetSprite.y - 20, 0, 0xffd700, 2.0);
      this.spawnAshExplosion(targetSprite.x, targetSprite.y - 25);

      if (isBoss && target.boss) {
        const bossDmg = 115;
        target.boss.health = Math.max(0, target.boss.health - bossDmg);
        target.boss.recoverPosture();
        this.spawnDamageNumber(targetSprite.x, targetSprite.y - 55, bossDmg, true, '#ffd700');

        const knockX = clampWorldX2D(targetSprite.x + facing * 40, 40);
        target.boss.position = new Vector2(knockX, target.boss.position.y);
        this.tweens.add({ targets: targetSprite, x: knockX, duration: 200, ease: 'Quad.easeOut' });
        if (this.bossShadow) {
          this.tweens.add({ targets: this.bossShadow, x: knockX, duration: 200, ease: 'Quad.easeOut' });
        }

        if (target.boss.health <= 0) {
          this.handleBossDefeated();
        }
      } else if (target.enemy) {
        target.enemy.health = 0;
        target.enemy.state = 'DEAD';
        this.spawnDamageNumber(targetSprite.x, targetSprite.y - 55, '💀 ¡REMATADO!', true, '#ff3344');

        this.tweens.add({
          targets: targetSprite,
          alpha: 0,
          scaleX: targetSprite.scaleX * 1.35,
          scaleY: targetSprite.scaleY * 0.65,
          duration: 320,
          ease: 'Cubic.easeOut',
          onComplete: () => {
            targetSprite.destroy();
            this.enemyShadows.get(target.enemy!.id)?.destroy();
            this.enemyShadows.delete(target.enemy!.id);
            this.clearEnemyWarning(target.enemy!.id);
          }
        });

        const remainingEnemies = this.enemies.filter(e => e.isAlive());
        if (remainingEnemies.length === 0) {
          const clearInfo = resolveActEnemyClearInfo(this.currentScenario);
          clearInfo.milestoneIds.forEach(id => this.storyProgress.completeMilestone(id));
          this.storyProgress.addProgress(25);
          this.triggerShalemBalloon(clearInfo.shalemCallout, 5000);
        }
      }

      // Rewards
      this.player.heal(20);
      this.player.stats.restorePosture(this.player.stats.maxPosture);
      this.player.gainExperience(30);
      this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, '+20 HP', false, '#77ff77');

      const banner = this.add.text(vpX2D(320), vpY2D(110), '★ ¡EJECUCIÓN PERFECTA! ★', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '13px',
        color: '#ffd700',
        stroke: '#000000',
        strokeThickness: 4,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(450).setScrollFactor(0);

      this.tweens.add({
        targets: banner,
        y: vpY2D(85),
        alpha: 0,
        duration: 1800,
        ease: 'Cubic.easeOut',
        onComplete: () => banner.destroy()
      });

      this.triggerShalemBalloon("Shalem: «¡Brutal, monaguillo! ¡Ese es el verdadero filo de las sombras!»", 3200);

      // Return camera and player state
      this.cameras.main.zoomTo(HD_ZOOM_2D, 300, 'Quad.easeInOut');
      this.time.delayedCall(300, () => {
        this.player.state = CharacterState.IDLE;
        this.isInvulnerable = false;
        this.isFinisherActive = false;
        this.finisherTarget = undefined;
      });
    });
  }

  /**
   * Normalizes sprite dimensions to prevent oversized external textures
   * (e.g. 1254x1254 raw illustrations) from covering the screen or breaking depth.
   */
  private normalizeSprite<T extends Phaser.GameObjects.Sprite | Phaser.GameObjects.Image>(
    sprite: T,
    maxW: number,
    maxH: number,
    originX = 0.5,
    originY = 0.9
  ): T {
    sprite.setOrigin(originX, originY);
    const nativeW = sprite.width;
    const nativeH = sprite.height;
    if (nativeW > maxW || nativeH > maxH) {
      const scale = Math.min(maxW / nativeW, maxH / nativeH);
      sprite.setScale(scale);
    }
    return sprite;
  }

  private playAnimSafe(sprite: Phaser.GameObjects.Sprite | undefined, animKey: string, forceRestart: boolean = false): void {
    if (!sprite || !sprite.active) return;
    const origin = getVisualPackAnimOrigin(animKey);
    if (origin) {
      sprite.setOrigin(origin[0], origin[1]);
    }
    if (this.anims.exists(animKey)) {
      if (forceRestart || !sprite.anims.isPlaying || sprite.anims.currentAnim?.key !== animKey) {
        sprite.play(animKey, !forceRestart);
      }
    } else if (this.textures.exists(animKey)) {
      sprite.setTexture(animKey);
    }
  }

  private spawnAnimatedVfx(
    x: number,
    y: number,
    vfxKey: string,
    scale: number = 1.0,
    flipX: boolean = false
  ): void {
    if (!this.textures.exists(vfxKey)) return;
    const fx = this.add.sprite(x, y, vfxKey, 0)
      .setScale(scale)
      .setFlipX(flipX)
      .setDepth(y + 15);
    if (this.anims.exists(vfxKey)) {
      fx.play(vfxKey);
      fx.once('animationcomplete', () => fx.destroy());
      this.time.delayedCall(650, () => {
        if (fx.active) fx.destroy();
      });
    } else {
      this.tweens.add({
        targets: fx,
        alpha: 0,
        scale: scale * 1.3,
        duration: 240,
        onComplete: () => fx.destroy()
      });
    }
  }

  private getEnemyAnimKey(
    enemyId: string,
    action: 'patrol' | 'windup' | 'attack' | 'stagger' | 'death',
    enemyType?: string
  ): string {
    if (enemyType === 'root_prowler' || enemyId.startsWith('root_prowler')) {
      const map = {
        patrol: this.anims.exists('root_prowler_patrol') ? 'root_prowler_patrol' : 'hound_patrol',
        windup: this.anims.exists('root_prowler_alert') ? 'root_prowler_alert' : 'hound_windup',
        attack: this.anims.exists('root_prowler_pounce') ? 'root_prowler_pounce' : 'hound_bite',
        stagger: this.anims.exists('root_prowler_stun') ? 'root_prowler_stun' : 'hound_stagger',
        death: this.anims.exists('root_prowler_death') ? 'root_prowler_death' : 'hound_death'
      };
      return map[action];
    }
    if (
      enemyType === 'pyre_inquisitor' ||
      enemyId.startsWith('inquisitor') ||
      enemyId.startsWith('shield_knight')
    ) {
      const map = {
        patrol: this.anims.exists('inquisitor_walk') ? 'inquisitor_walk' : 'skeleton_patrol',
        windup: this.anims.exists('inquisitor_shield_block') ? 'inquisitor_shield_block' : 'skeleton_alert',
        attack: this.anims.exists('inquisitor_mace_swing') ? 'inquisitor_mace_swing' : 'skeleton_claymore_slash',
        stagger: this.anims.exists('inquisitor_stun') ? 'inquisitor_stun' : 'skeleton_parried',
        death: this.anims.exists('inquisitor_death') ? 'inquisitor_death' : 'skeleton_finisher_shatter'
      };
      return map[action];
    }
    if (enemyType === 'golden_guard' || enemyId.startsWith('guard')) {
      const map = {
        patrol: this.anims.exists('sun_paladin_patrol') ? 'sun_paladin_patrol' : 'zealot_patrol',
        windup: this.anims.exists('sun_paladin_patrol') ? 'sun_paladin_patrol' : 'zealot_alert',
        attack: this.anims.exists('sun_paladin_slash') ? 'sun_paladin_slash' : 'zealot_chain_whip',
        stagger: this.anims.exists('sun_paladin_patrol') ? 'sun_paladin_patrol' : 'zealot_alert',
        death: 'zealot_death'
      };
      return map[action];
    }
    if (enemyId.startsWith('ash')) {
      const map = {
        patrol: 'hound_patrol',
        windup: 'hound_windup',
        attack: 'hound_bite',
        stagger: 'hound_stagger',
        death: 'hound_death'
      };
      return map[action];
    }
    if (enemyId.startsWith('monk') || enemyId.startsWith('corista')) {
      const map = {
        patrol: 'cultist_patrol',
        windup: 'cultist_alert',
        attack: 'cultist_swing',
        stagger: 'cultist_stagger',
        death: 'cultist_death'
      };
      return map[action];
    }
    if (enemyId.startsWith('zealot')) {
      const map = {
        patrol: 'zealot_patrol',
        windup: 'zealot_alert',
        attack: 'zealot_chain_whip',
        stagger: 'zealot_alert',
        death: 'zealot_death'
      };
      return map[action];
    }
    const map = {
      patrol: 'skeleton_patrol',
      windup: 'skeleton_alert',
      attack: 'skeleton_claymore_slash',
      stagger: 'skeleton_parried',
      death: 'skeleton_finisher_shatter'
    };
    return map[action];
  }

  private spawnDamageNumber(x: number, y: number, amount: number | string, isCritical: boolean, customColor?: string): void {
    const color = customColor || (isCritical ? '#ffd700' : '#e699ff');
    const rawStr = typeof amount === 'number' ? `${customColor ? '+' : '-'}${amount}` : String(amount);
    const displayText = rawStr
      .replace(/📍|🌅|🌸/g, '❖')
      .replace(/🪞|🌿|🗡|🔔|⚔|🏹|🌑|🔥|🥈|⚡|🦁|💀|🌊|✨|🌙/g, '✦')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const text = this.add.text(x, y, displayText, {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: isCritical ? '14px' : '11px',
      color: color,
      stroke: '#000000',
      strokeThickness: 3,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(330);

    this.tweens.add({
      targets: text,
      y: y - 25,
      alpha: 0,
      scaleX: 1.2,
      scaleY: 1.2,
      duration: 600,
      ease: 'Cubic.easeOut',
      onComplete: () => text.destroy()
    });
  }

  private handleBossDefeated(): void {
    if (!this.currentBoss) return;
    this.clearUniqueBossHazards2D();

    this.audio.playFinisherSound(true);
    this.cameras.main.flash(600, 255, 215, 0);
    this.cameras.main.shake(400, 0.02);

    if (this.bossMarker) {
      this.bossMarker.destroy();
      this.bossMarker = undefined;
    }
    if (this.bossMarkerTween) {
      this.bossMarkerTween.stop();
      this.bossMarkerTween = undefined;
    }

    const defeatedBossId = this.currentBoss.id;
    const deathXForDawn = this.bossSprite ? clampWorldX2D(this.bossSprite.x, 80) : 545;
    const deathYForDawn = this.bossSprite ? clampWorldY2D(this.bossSprite.y) : 260;

    if (this.bossSprite) {
      this.bossSprite.clearTint();
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(defeatedBossId, 'death'), true);
      const deathVfx =
        defeatedBossId === 'astaroth' && this.textures.exists('fx_black_sun_collapse')
          ? 'fx_black_sun_collapse'
          : 'fx_pyre_explosion';
      this.spawnAnimatedVfx(this.bossSprite.x, this.bossSprite.y - 38, deathVfx, 1.25, false);

      // Act V Astaroth: after `astaroth_purified_collapse` (0..7), manifest `astaroth_dawn_birth` (0..5 once -> 4..5 pulse)!
      if (defeatedBossId === 'astaroth' && this.textures.exists('astaroth_dawn_birth')) {
        this.time.delayedCall(760, () => {
          if (!this.scene.isActive() || this.currentScenario !== 5) return;
          this.dawnBirthSprite2D?.destroy();
          this.dawnBirthSprite2D = this.normalizeSprite(
            this.add.sprite(deathXForDawn, deathYForDawn, 'astaroth_dawn_birth', 0),
            160,
            160,
            0.5,
            0.925
          ).setDepth(deathYForDawn + 1);
          this.playAnimSafe(this.dawnBirthSprite2D, 'astaroth_dawn_birth', true);
          this.dawnBirthSprite2D.once('animationcomplete', () => {
            if (this.dawnBirthSprite2D?.active && this.anims.exists('astaroth_dawn_pulse')) {
              this.playAnimSafe(this.dawnBirthSprite2D, 'astaroth_dawn_pulse', true);
            }
          });
        });
      }

      this.tweens.add({
        targets: this.bossSprite,
        alpha: 0,
        y: this.bossSprite.y + 8,
        delay: 780,
        duration: 520,
        onComplete: () => {
          this.bossSprite?.destroy();
          this.bossSprite = undefined;
          this.bossShadow?.destroy();
          this.bossShadow = undefined;
        }
      });
    }

    // Advance story progress to 100%, grant player invulnerability and enable Next-Level transition
    this.isActCleared = true;
    this.isInvulnerable = true;
    this.storyProgress.completeAllActMilestones(this.currentScenario);

    // Destroy and pacify all remaining minions so player cannot take damage during victory!
    for (const enemy of this.enemies) {
      enemy.health = 0;
      enemy.state = 'DEAD';
      const sprite = this.enemySprites.get(enemy.id);
      if (sprite) {
        this.tweens.add({
          targets: sprite,
          alpha: 0,
          y: sprite.y - 15,
          duration: 350,
          onComplete: () => sprite.destroy()
        });
      }
      this.enemyShadows.get(enemy.id)?.destroy();
      this.destroyEnemyHealthBar(enemy.id);
    }
    this.enemies = [];
    this.enemySprites.clear();
    this.enemyShadows.clear();
    this.enemyHpBars.clear();

    // Phase 3 Act V: Golden-Rose First Dawn Atmosphere upon defeating Astaroth
    if (this.currentScenario === 5) {
      this.isShalemLion2DActive = false;
      if (!this.firstDawnOverlay2D) {
        this.firstDawnOverlay2D = this.add.rectangle(590, 180, 1220, 380, 0xffcc88, 0.22).setDepth(320);
      }
      if (this.shalemSprite) {
        this.shalemSprite.clearTint();
        this.normalizeSprite(this.shalemSprite, 32, 32, 0.5, 0.95);
        this.shalemSprite.setTint(0xffe899);
      }
      this.triggerShalemBalloon(
        "🌅 EPÍLOGO — EL PRIMER AMANECER: «Por fin el sol cálido baña Albion. Ya no somos hijos del temor, sino la oscuridad que eligió amar.»",
        7000
      );
    }

    const bossDeathX = this.bossSprite ? clampWorldX2D(this.bossSprite.x, 80) : 540;
    const bossDeathY = this.bossSprite ? clampWorldY2D(this.bossSprite.y) : 260;
    const portalX = this.currentScenario === 1
      ? WORLD_2D.MAX_X - 45
      : Math.min(WORLD_2D.MAX_X - 45, Math.max(bossDeathX + 140, this.playerSprite.x + 160));

    if (this.currentScenario === 1) {

      // Spawn dropped Lamento de Oakhaven item right where Morwenna fell (crisp 32x32 icon_oakhaven_lament)
      const censerTex = this.textures.exists('icon_oakhaven_lament') ? 'icon_oakhaven_lament' : 'lamento_oakhaven';
      this.droppedCenserShadow = this.add.ellipse(bossDeathX, bossDeathY, 24, 6, 0x000000, 0.5).setDepth(bossDeathY - 1);
      this.droppedCenserSprite = this.normalizeSprite(
        this.add.image(bossDeathX, bossDeathY, censerTex),
        32,
        32,
        0.5,
        1
      ).setDepth(bossDeathY);

      this.droppedCenserMarker = this.add.text(bossDeathX, bossDeathY - 38, '▼ [E] RECOGER LAMENTO DE OAKHAVEN ▼', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#88ffaa',
        backgroundColor: '#0a2012',
        padding: { x: 5, y: 2 }
      }).setOrigin(0.5).setDepth(bossDeathY + 2);

      this.droppedCenserTween = this.tweens.add({
        targets: [this.droppedCenserSprite, this.droppedCenserMarker],
        y: '-=5',
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      this.triggerShalemBalloon(
        "Shalem: «¡Madre Morwenna ha caído! ¡Recoge el Lamento de Oakhaven y viaja hacia el Campanario por el sendero derecho!»",
        7000
      );

      // Interactive Exit Portal / Road to Belltower
      this.exitPortalZone = this.add.ellipse(portalX, 250, 48, 16, 0xb8923b, 0.55).setDepth(220);
      this.exitPortalMarker = this.add.text(portalX, 205, '▶ AL CAMPANARIO ▶\n[E] o Avanza para partir', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#ffd700',
        backgroundColor: '#160b26',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);

      this.exitPortalTween = this.tweens.add({
        targets: [this.exitPortalMarker, this.exitPortalZone],
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      // Grand Victory Banner in Center (pinned to viewport!)
      this.victoryBannerBg = this.add.rectangle(vpX2D(320), vpY2D(160), 440, 78, 0x11081f, 0.95)
        .setStrokeStyle(2, 0xffd700)
        .setDepth(360)
        .setScrollFactor(0);

      this.victoryBannerTitle = this.add.text(vpX2D(320), vpY2D(142), '★ ¡ACTO I: OAKHAVEN COMPLETADO! ★', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '13px',
        color: '#ffd700',
        stroke: '#000',
        strokeThickness: 3,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0);

      this.victoryBannerPrompt = this.add.text(vpX2D(320), vpY2D(172), 'PULSA [ENTER], [E] O CAMINA AL PORTAL DERECHO ▶', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ffffff',
        backgroundColor: '#3d1f5e',
        padding: { x: 8, y: 4 },
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0).setInteractive({ useHandCursor: true });

      this.victoryBannerPrompt.on('pointerdown', () => {
        this.clearActExit();
        this.transitionToActWithLoading(2);
      });
    } else if (this.currentScenario === 2) {
      this.storyProgress.completeMilestone('act2_boss');
      this.storyProgress.scenarioProgress = 100;

      this.triggerShalemBalloon(
        "Shalem: «¡El Inquisidor Mayor ha caído y el crisol se ha quebrado! ¡Avanza hacia el Gran Puente de Piedra!»",
        7000
      );

      this.exitPortalZone = this.add.ellipse(portalX, 250, 48, 16, 0x5a7ca8, 0.65).setDepth(220);
      this.exitPortalMarker = this.add.text(portalX, 205, '▶ AL GRAN PUENTE ▶\n[E] o Avanza para partir', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#b0d4ff',
        backgroundColor: '#101626',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);

      this.exitPortalTween = this.tweens.add({
        targets: [this.exitPortalMarker, this.exitPortalZone],
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      this.victoryBannerBg = this.add.rectangle(vpX2D(320), vpY2D(160), 440, 78, 0x11081f, 0.95)
        .setStrokeStyle(2, 0xffd700)
        .setDepth(360)
        .setScrollFactor(0);

      this.victoryBannerTitle = this.add.text(vpX2D(320), vpY2D(142), '★ ¡ACTO II: EL CAMPANARIO COMPLETADO! ★', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '13px',
        color: '#ffd700',
        stroke: '#000',
        strokeThickness: 3,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0);

      this.victoryBannerPrompt = this.add.text(vpX2D(320), vpY2D(172), 'PULSA [ENTER], [E] O CAMINA AL PORTAL DERECHO ▶', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ffffff',
        backgroundColor: '#203254',
        padding: { x: 8, y: 4 },
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0).setInteractive({ useHandCursor: true });

      this.victoryBannerPrompt.on('pointerdown', () => {
        this.clearActExit();
        this.transitionToActWithLoading(3);
      });
    } else if (this.currentScenario === 3) {
      this.storyProgress.completeMilestone('act3_boss');
      this.storyProgress.scenarioProgress = 100;

      this.triggerShalemBalloon(
        "Shalem: «¡El Capitán Vane ha caído! ¡Los carros de refugiados están a salvo! ¡Entremos a Londinium!»",
        7000
      );

      this.exitPortalZone = this.add.ellipse(portalX, 250, 48, 16, 0xd4af37, 0.65).setDepth(220);
      this.exitPortalMarker = this.add.text(portalX, 205, '▶ A LONDINIUM ▶\n[E] o Avanza para entrar', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#ffd700',
        backgroundColor: '#261b0c',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);

      this.exitPortalTween = this.tweens.add({
        targets: [this.exitPortalMarker, this.exitPortalZone],
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      this.victoryBannerBg = this.add.rectangle(vpX2D(320), vpY2D(160), 440, 78, 0x11081f, 0.95)
        .setStrokeStyle(2, 0xffd700)
        .setDepth(360)
        .setScrollFactor(0);

      this.victoryBannerTitle = this.add.text(vpX2D(320), vpY2D(142), '★ ¡ACTO III: EL GRAN PUENTE COMPLETADO! ★', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '13px',
        color: '#ffd700',
        stroke: '#000',
        strokeThickness: 3,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0);

      this.victoryBannerPrompt = this.add.text(vpX2D(320), vpY2D(172), 'PULSA [ENTER], [E] O CAMINA AL PORTAL DERECHO ▶', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ffffff',
        backgroundColor: '#4a3713',
        padding: { x: 8, y: 4 },
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0).setInteractive({ useHandCursor: true });

      this.victoryBannerPrompt.on('pointerdown', () => {
        this.clearActExit();
        this.transitionToActWithLoading(4);
      });
    } else if (this.currentScenario === 4) {
      this.storyProgress.completeMilestone('act4_boss');
      this.storyProgress.scenarioProgress = 100;

      this.triggerShalemBalloon(
        "Shalem: «¡El Rex Malphas ha sido quebrado! ¡Avanza a la sima derecha o pulsa [ENTER] para descender a la Catedral Invertida!»",
        7000
      );

      // Interactive Abyssal Descent Portal
      this.exitPortalZone = this.add.ellipse(portalX, 250, 48, 16, 0x8a2be2, 0.65).setDepth(220);
      this.exitPortalMarker = this.add.text(portalX, 205, '▼ CATEDRAL INVERTIDA ▼\n[E] o Avanza para descender', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#e699ff',
        backgroundColor: '#18082a',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);

      this.exitPortalTween = this.tweens.add({
        targets: [this.exitPortalMarker, this.exitPortalZone],
        scaleX: 1.05,
        scaleY: 1.05,
        duration: 800,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      // Victory Banner for Act IV
      this.victoryBannerBg = this.add.rectangle(vpX2D(320), vpY2D(160), 440, 78, 0x11081f, 0.95)
        .setStrokeStyle(2, 0xffd700)
        .setDepth(360)
        .setScrollFactor(0);

      this.victoryBannerTitle = this.add.text(vpX2D(320), vpY2D(142), '★ ¡ACTO IV: LONDINIUM COMPLETADO! ★', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '13px',
        color: '#ffd700',
        stroke: '#000',
        strokeThickness: 3,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0);

      this.victoryBannerPrompt = this.add.text(vpX2D(320), vpY2D(172), 'PULSA [ENTER], [E] O CAMINA AL PORTAL DERECHO ▶', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ffffff',
        backgroundColor: '#3d1f5e',
        padding: { x: 8, y: 4 },
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0).setInteractive({ useHandCursor: true });

      this.victoryBannerPrompt.on('pointerdown', () => {
        this.clearActExit();
        this.transitionToActWithLoading(5);
      });
    } else {
      this.storyProgress.completeMilestone('act5_astaroth');
      this.storyProgress.scenarioProgress = 100;

      this.triggerShalemBalloon(
        "Shalem: «¡Astaroth ha caído! Regresemos a Oakhaven para contemplar juntos El Primer Amanecer sobre la Colina del Viejo Roble.»",
        10000
      );

      this.exitPortalZone = this.add.ellipse(portalX, 250, 52, 18, 0xffd770, 0.72).setDepth(220);
      this.exitPortalMarker = this.add.text(portalX, 204, '✦ AL PRIMER AMANECER ▶\n[E] o Avanza a Oakhaven', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#fff4bd',
        backgroundColor: '#261808',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);

      this.exitPortalTween = this.tweens.add({
        targets: [this.exitPortalMarker, this.exitPortalZone],
        scaleX: 1.06,
        scaleY: 1.06,
        duration: 820,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      // Victory Banner for Finale -> Playable First Dawn Epilogue (Scenario 6)
      this.victoryBannerBg = this.add.rectangle(vpX2D(320), vpY2D(160), 480, 84, 0x11081f, 0.96)
        .setStrokeStyle(2, 0xffd700)
        .setDepth(360)
        .setScrollFactor(0);

      this.victoryBannerTitle = this.add.text(vpX2D(320), vpY2D(140), '★ ¡ALBION REDIMIDO: EL SOL NEGRO HA CAÍDO! ★', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '12.5px',
        color: '#ffd700',
        stroke: '#000',
        strokeThickness: 3,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0);

      this.victoryBannerPrompt = this.add.text(vpX2D(320), vpY2D(172), 'PULSA [ENTER], [E] O AVANZA AL EPÍLOGO JUGABLE: EL PRIMER AMANECER ▶', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ffffff',
        backgroundColor: '#3d1f5e',
        padding: { x: 8, y: 4 },
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(361).setScrollFactor(0).setInteractive({ useHandCursor: true });

      this.victoryBannerPrompt.on('pointerdown', () => {
        this.clearActExit();
        this.transitionToActWithLoading(6);
      });
    }
  }

  private triggerGameOver(): void {
    if (this.isGameOverModalOpen) return;
    this.isGameOverModalOpen = true;

    if (this.scene.isActive('HUDScene')) {
      this.scene.setVisible(false, 'HUDScene');
    }

    this.audio.playSfx('glass_shatter');
    this.cameras.main.flash(450, 160, 20, 20);
    this.cameras.main.shake(300, 0.02);

    this.playerSprite.setTint(0x3a1a1a);
    if (this.playerSprite.anims.isPlaying) {
      this.playerSprite.stop();
    }

    this.gameOverContainer = this.add.container(vpX2D(320), vpY2D(180)).setDepth(450).setScrollFactor(0);

    const dimBg = this.add.rectangle(0, 0, 640, 360, 0x05020a, 0.88)
      .setScrollFactor(0)
      .setInteractive();
    dimBg.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    const frameW = 440;
    const frameH = 220;
    const winBg = this.add.rectangle(0, 0, frameW, frameH, 0x0e0614, 0.97)
      .setStrokeStyle(2, 0xd4af37);
    const winInner = this.add.rectangle(0, 0, frameW - 8, frameH - 8)
      .setStrokeStyle(1, 0x6e2222);

    const titleText = this.add.text(0, -68, '☠ HAS SUCUMBIDO A LA OSCURIDAD ☠', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '14px',
      color: '#ff4444',
      stroke: '#000000',
      strokeThickness: 3,
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const subtitle = this.add.text(0, -38, `«La sangre de ${this.player.name} se apaga en las cenizas de Albion...\nPero la profecía de la Luna Roja aún aguarda tu regreso.»`, {
      fontFamily: 'serif',
      fontSize: '9.5px',
      color: '#d4c2e6',
      align: 'center',
      fontStyle: 'italic',
      lineSpacing: 3
    }).setOrigin(0.5);

    const sep = this.add.rectangle(0, -12, 340, 1, 0xd4af37, 0.6);

    this.gameOverButtons = [];
    this.gameOverFocusIndex = 0;

    const btnRetryBg = this.add.rectangle(0, 18, 260, 28, 0x3a1448, 0.98)
      .setStrokeStyle(1.5, 0xffd700)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    const btnRetryText = this.add.text(0, 18, '⚔ REINTENTAR ESCENARIO ⚔', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '10px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const btnMenuBg = this.add.rectangle(0, 56, 260, 28, 0x140a1c, 0.92)
      .setStrokeStyle(1, 0x5a2d6b)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    const btnMenuText = this.add.text(0, 56, '⮌ VOLVER AL MENÚ PRINCIPAL', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '10px',
      color: '#cbb6de'
    }).setOrigin(0.5);

    const restoreFallenParty = () => {
      this.player.heal(this.player.stats.maxHealth);
      this.player.stats.restorePosture(this.player.stats.maxPosture);
      this.allyChar.heal(this.allyChar.stats.maxHealth);
      this.allyChar.stats.restorePosture(this.allyChar.stats.maxPosture);
    };

    const retryAction = () => {
      restoreFallenParty();
      this.closeGameOverModal();
      this.saveCheckpoint();
      this.transitionToActWithLoading(this.currentScenario, true);
    };

    const menuAction = () => {
      restoreFallenParty();
      this.isTransitioningAct = true;
      this.closeGameOverModal();
      this.saveCheckpoint();
      if (this.scene.isActive('HUDScene')) {
        this.scene.stop('HUDScene');
      }
      this.cameras.main.fade(300, 0, 0, 0);
      this.time.delayedCall(320, () => {
        this.scene.start('TitleScene');
      });
    };

    btnRetryBg.on('pointerdown', retryAction);
    btnMenuBg.on('pointerdown', menuAction);

    btnRetryBg.on('pointerover', () => this.setGameOverFocus(0));
    btnMenuBg.on('pointerover', () => this.setGameOverFocus(1));

    this.gameOverButtons.push(
      { bg: btnRetryBg, text: btnRetryText, action: retryAction },
      { bg: btnMenuBg, text: btnMenuText, action: menuAction }
    );

    const helperText = this.add.text(0, 90, 'Usa [W] / [S] o Flechas para elegir · [ENTER] o [ESPACIO] para confirmar', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#8e79a8'
    }).setOrigin(0.5);

    this.gameOverContainer.add([dimBg, winBg, winInner, titleText, subtitle, sep, btnRetryBg, btnRetryText, btnMenuBg, btnMenuText, helperText]);
  }

  private handleGameOverInput(): void {
    const gp = this.gamepadAdapter.poll();
    if (
      (this.keyW && Phaser.Input.Keyboard.JustDown(this.keyW)) ||
      (this.cursors && Phaser.Input.Keyboard.JustDown(this.cursors.up))
    ) {
      this.setGameOverFocus(0);
    }
    if (
      (this.keyS && Phaser.Input.Keyboard.JustDown(this.keyS)) ||
      (this.cursors && Phaser.Input.Keyboard.JustDown(this.cursors.down))
    ) {
      this.setGameOverFocus(1);
    }
    if (
      (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter)) ||
      (this.keySpace && Phaser.Input.Keyboard.JustDown(this.keySpace)) ||
      gp.interactOrConfirmPressed
    ) {
      if (this.gameOverButtons[this.gameOverFocusIndex]) {
        this.gameOverButtons[this.gameOverFocusIndex].action();
      }
    }
  }

  private setGameOverFocus(idx: number): void {
    this.gameOverFocusIndex = idx;
    this.audio.playSfx('menu_select');
    this.gameOverButtons.forEach((btn, i) => {
      if (i === idx) {
        btn.bg.setFillStyle(0x3a1448, 0.98);
        btn.bg.setStrokeStyle(1.5, 0xffd700);
        btn.text.setColor('#ffffff');
      } else {
        btn.bg.setFillStyle(0x140a1c, 0.92);
        btn.bg.setStrokeStyle(1, 0x5a2d6b);
        btn.text.setColor('#cbb6de');
      }
    });
  }

  private closeGameOverModal(): void {
    if (this.gameOverContainer) {
      this.gameOverContainer.destroy();
      this.gameOverContainer = undefined;
    }
    this.isGameOverModalOpen = false;
    if (!this.isTransitioningAct && this.scene.isActive('HUDScene')) {
      this.scene.setVisible(true, 'HUDScene');
    }
  }

  /** Persist full session (level, EXP, weapons, relics) and unified 2D ↔ 3D checkpoint to localStorage. */
  private saveCheckpoint(): void {
    try {
      SessionStateStore.getInstance().saveSession(this.player, this.allyChar, this.currentScenario, this.storyProgress);
      CrossModeSaveBridge.syncProgressFrom2D({
        scenarioIndex: this.currentScenario,
        leaderId: this.player.id,
        unlockedWeaponIds: this.unlockedWeaponIds,
        activeArrowType: this.activeArrowType2D
      });
    } catch { /* quota / private browsing – silently ignore */ }
  }

  private clearActExit(): void {
    if (this.exitPortalTween) {
      this.exitPortalTween.stop();
      this.exitPortalTween = undefined;
    }
    if (this.exitPortalZone) {
      this.exitPortalZone.destroy();
      this.exitPortalZone = undefined;
    }
    if (this.exitPortalMarker) {
      this.exitPortalMarker.destroy();
      this.exitPortalMarker = undefined;
    }
    if (this.victoryBannerBg) {
      this.victoryBannerBg.destroy();
      this.victoryBannerBg = undefined;
    }
    if (this.victoryBannerTitle) {
      this.victoryBannerTitle.destroy();
      this.victoryBannerTitle = undefined;
    }
    if (this.victoryBannerPrompt) {
      this.victoryBannerPrompt.destroy();
      this.victoryBannerPrompt = undefined;
    }
    this.isActCleared = false;
  }

  private transitionToActWithLoading(targetAct: number, forceDirect: boolean = false): void {
    if (this.isTransitioningAct) return;
    this.isTransitioningAct = true;
    this.clearActExit();

    // Preserve level, EXP, improved stats and weapons into SessionStateStore before transitioning!
    SessionStateStore.getInstance().saveSession(this.player, this.allyChar, targetAct, this.storyProgress);
    this.saveCheckpoint();

    // If moving between acts naturally, trigger the illustrated CinematicScene!
    if (!forceDirect && this.currentScenario === 1 && targetAct === 2) {
      this.cameras.main.fade(320, 0, 0, 0);
      this.time.delayedCall(340, () => {
        if (this.scene.isActive('HUDScene')) {
          this.scene.stop('HUDScene');
        }
        this.scene.start('CinematicScene', {
          actTransition: 1,
          targetAct: 2,
          characterId: this.player.id
        });
      });
      return;
    }

    if (!forceDirect && this.currentScenario === 2 && targetAct === 3) {
      this.cameras.main.fade(320, 0, 0, 0);
      this.time.delayedCall(340, () => {
        if (this.scene.isActive('HUDScene')) {
          this.scene.stop('HUDScene');
        }
        this.scene.start('CinematicScene', {
          actTransition: 2,
          targetAct: 3,
          characterId: this.player.id
        });
      });
      return;
    }

    if (!forceDirect && this.currentScenario === 3 && targetAct === 4) {
      this.cameras.main.fade(320, 0, 0, 0);
      this.time.delayedCall(340, () => {
        if (this.scene.isActive('HUDScene')) {
          this.scene.stop('HUDScene');
        }
        this.scene.start('CinematicScene', {
          actTransition: 3,
          targetAct: 4,
          characterId: this.player.id
        });
      });
      return;
    }

    if (!forceDirect && this.currentScenario === 4 && targetAct === 5) {
      this.cameras.main.fade(320, 0, 0, 0);
      this.time.delayedCall(340, () => {
        if (this.scene.isActive('HUDScene')) {
          this.scene.stop('HUDScene');
        }
        this.scene.start('CinematicScene', {
          actTransition: 4,
          targetAct: 5,
          characterId: this.player.id
        });
      });
      return;
    }

    const configs: Record<number, { image: string; title: string; story: string; tip: string }> = {
      1: {
        image: 'loading_pyre_remains',
        title: 'ACTO I — OAKHAVEN: LAS HOGUERAS DE LA INQUISICIÓN',
        story: '«Al cumplir dieciocho años, la Inquisición marchó sobre la aldea de Oakhaven para arrebatar a Elowen creyéndola el fruto maldito. Thomas despertó el fuego negro en su espada para salvarla, amparado por el Padre Cedric y Khaterine frente a la Abadesa Morwenna.»',
        tip: '«Consejo de Shalem: El Padre Cedric te entregará el Rosario de Madera y la Tablilla I de la profecía si hablas con él con [E].»'
      },
      2: {
        image: 'loading_belltower_crucible',
        title: 'ACTO II — EL CAMPANARIO Y EL GRANERO DEL SUR',
        story: '«Elowen resiste el tormento de la sal gruesa en lo alto del campanario. Khaterine recupera las hojas curvas del Colmillo del Sauce Negro bajo la losa del granero. Ha llegado el momento de quebrar el asedio de la torre.»',
        tip: '«Consejo de Shalem: Habla con Elowen en su celda con [E]. Su pájaro de madera contiene el mensaje de la rebelión.»'
      },
      3: {
        image: 'loading_bridge_journey',
        title: 'ACTO III — EL GRAN PUENTE: EL CAMINO DE LOS HEREJES',
        story: '«Huyendo de Oakhaven con el convoy de campesinos desterrados, el camino a Londinium cruza un monumental puente de piedra bajo la niebla fluvial, custodiado por la vanguardia de la Inquisición.»',
        tip: '«Táctica de Combate: El Capitán Vane bloquea con escudo de torre. ¡Usa el ataque pesado [K] o un Parry con [L] para quebrar su guardia!»'
      },
      4: {
        image: 'loading_londinium_gate',
        title: 'ACTO IV — LONDINIUM: LA CIUDADELA DORADA',
        story: '«Las puertas ciclópeas de Londinium se abren. En el salón de los espejos aguarda Rex Malphas, el soberano que vendió a su aquelarre por una corona marchita y el poder de distorsionar la realidad.»',
        tip: '«Consejo de Shalem: El Decreto Real de Malphas parece invencible... ¡Resiste sus embates hasta quebrar sus reflejos!»'
      },
      5: {
        image: 'loading_inverted_cathedral',
        title: 'ACTO V — LA CATEDRAL INVERTIDA: EL SOL DEL ABISMO',
        story: '«El Rex Malphas ha sido derribado y las leyes del mundo colapsan. Ante ellos se abre la sima cósmica hacia la Catedral Invertida: el templo sacrílego donde el demonio primordial Astaroth aguarda su manifestación definitiva.»',
        tip: '«Shalem: Acércate al Altar con [E] para elegir tu destino y forjar Alba Gris.»'
      },
      6: {
        image: 'loading_first_dawn_oakhaven',
        title: 'EPÍLOGO — EL PRIMER AMANECER EN LA COLINA DEL VIEJO ROBLE',
        story: '«El Sol Negro se ha extinguido para siempre. Sobre los tejados de Oakhaven se alza el primer amanecer cálido en dieciocho inviernos, y dieciséis flores blancas brotan al pie del Viejo Roble.»',
        tip: '«Camina en paz por Oakhaven, conversa con Elowen, Cedric, Khaterine y Shalem con [E], o avanza al Arco Dorado para ver los créditos.»'
      }
    };

    const cfg = configs[targetAct] || configs[1];

    this.cameras.main.fade(300, 0, 0, 0);
    this.time.delayedCall(320, () => {
      if (this.scene.isActive('HUDScene')) {
        this.scene.stop('HUDScene');
      }
      this.scene.start('LoadingScene', {
        targetScene: 'GameScene',
        targetData: {
          characterId: this.player.id,
          scenarioIndex: targetAct
        },
        imageKey: cfg.image,
        chapterTitle: cfg.title,
        storyText: cfg.story,
        tipText: cfg.tip,
        minDurationMs: 2000
      });
    });
  }

  private executeWeaponThrow(): void {
    const success = CombatUseCases.throwEquippedWeapon(this.player);
    if (!success) {
      this.triggerShalemBalloon("Shalem suspira: «¡No puedes lanzar tus propios puños, genio!»");
      return;
    }

    this.audio.playWeaponThrowSound();
    this.audio.playDisarmSound();

    if (this.player.id === 'thomas') {
      this.playAnimSafe(this.playerSprite, 'thomas_throw_sword', true);
      this.time.delayedCall(320, () => {
        if (this.player.id === 'thomas' && this.player.disarmManager.isPlayerDisarmed()) {
          this.playAnimSafe(this.playerSprite, 'thomas_unarmed_idle');
        }
      });
    }

    const thrownX = this.playerSprite.x;
    const thrownY = this.playerSprite.y - 15;
    const dir = this.player.facingDirection;
    const impactX = clampWorldX2D(thrownX + dir * 180, 45);

    // Clamp dropped weapon landing position inside walkable 1180px arena so it is ALWAYS recoverable!
    const droppedList = this.player.disarmManager.getDroppedWeapons();
    const latestDrop = droppedList[droppedList.length - 1];
    if (latestDrop) {
      latestDrop.position = new Vector2(impactX, clampWorldY2D(this.playerSprite.y));
    }

    const thrownWpnId = latestDrop ? latestDrop.weapon.id : 'short_sword';
    const preferredThrownIcon = resolveWeaponIconKey2D(thrownWpnId);
    const thrownIconKey = this.textures.exists(preferredThrownIcon) ? preferredThrownIcon : 'icon_thrown_sword';
    const proj = this.add.image(thrownX, thrownY, thrownIconKey).setDisplaySize(22, 22).setDepth(thrownY);
    proj.setFlipX(dir < 0);

    this.tweens.add({
      targets: proj,
      x: impactX,
      rotation: dir * Math.PI * 3,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        proj.destroy();

        // Stun enemies in impact area in 2.5D
        for (const enemy of this.enemies) {
          if (Math.abs(enemy.position.x - impactX) < 55 && Math.abs(enemy.position.y - this.playerSprite.y) < 35) {
            enemy.takeDamage(30);
            enemy.damagePosture(45);
            this.audio.playCombatHit(true);
            this.spawnDamageNumber(enemy.position.x, enemy.position.y - 35, 30, true);

            const sprite = this.enemySprites.get(enemy.id);
            if (sprite) {
              this.playAnimSafe(sprite, this.getEnemyAnimKey(enemy.id, 'stagger'), true);
              sprite.setTint(0xffff55);
              this.time.delayedCall(400, () => sprite.clearTint());
            }
          }
        }

        // Phase 2 Act II: Jamming the Great Bronze Crucible gears with a thrown sword!
        if (this.currentScenario === 2 && this.currentBoss && this.currentBoss.health > 0) {
          if (Math.abs(this.currentBoss.position.x - impactX) < 110) {
            this.currentBoss.takeDamage(110);
            this.currentBoss.posture = 0;
            this.currentBoss.state = 'STUNNED';
            this.currentBoss.interruptAttack(2200);
            if (this.bossSprite) {
              this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(this.currentBoss.id, 'stun'), true);
            }
            this.audio.playCombatHit(true);
            this.cameras.main.shake(260, 0.02);
            this.spawnAnimatedVfx(this.currentBoss.position.x, this.currentBoss.position.y - 30, 'fx_pyre_explosion', 1.25, false);
            this.spawnDamageNumber(this.currentBoss.position.x, this.currentBoss.position.y - 58, '🔥 ¡CRISOL TRABADO! -110 HP', true, '#ff7722');
            if (this.currentBoss.health <= 0) {
              this.handleBossDefeated();
            }
          }
        }
      }
    });

    this.triggerShalemBalloon("Shalem grita: «¡Lanzaste tu arma! ¡Ahora estás a puños, corre a recogerla con [E]!»");
  }

  private executeWeaponPickup(): void {
    const pickedUp = CombatUseCases.pickupNearbyWeapon(this.player);
    if (pickedUp) {
      this.audio.playSfx('dodge');
      const idleAnim = this.player.id === 'thomas' ? 'thomas_idle' : 'khaterine_idle';
      this.playAnimSafe(this.playerSprite, idleAnim, true);
      this.triggerShalemBalloon("Shalem asiente: «¡Espada recuperada! Ahora demuestra lo que puedes hacer.»");
    } else {
      this.triggerShalemBalloon("Shalem mira alrededor: «No hay armas en el suelo cerca de ti. Acércate más a una.»");
    }
  }

  private updateShalemAndAlly(_delta: number): void {
    const px = this.playerSprite.x;
    const py = this.playerSprite.y;
    const facing = this.player.facingDirection;

    // Ally follows smoothly in 2.5D, facing movement direction while catching up
    const hasTerrace = this.currentScenario === 1 || this.currentScenario === 2 || this.currentScenario === 6;
    const allyTargetX = clampWorldX2D(px - 45 * facing);
    const allyTargetY = clampWorldY2D(py - 4, hasTerrace);
    const allyDx = allyTargetX - this.allySprite.x;
    const allyDist = Math.hypot(allyDx, allyTargetY - this.allySprite.y);
    this.allySprite.x = Phaser.Math.Linear(this.allySprite.x, allyTargetX, 0.08);
    this.allySprite.y = Phaser.Math.Linear(this.allySprite.y, allyTargetY, 0.08);
    const allyScale = computeDepthScale2D(this.allySprite.y);
    this.allySprite.setScale(allyScale, allyScale);
    if (allyDist > 6) {
      this.allySprite.setFlipX(computeFacingFlipX(allyDx, this.allySprite.flipX, 3));
    } else {
      this.allySprite.setFlipX(facing < 0);
    }
    this.allySprite.setDepth(this.allySprite.y);
    this.allyShadow.setPosition(this.allySprite.x, this.allySprite.y).setDepth(this.allySprite.y - 1).setScale(allyScale);

    const allyWalkAnim = this.allyChar.id === 'thomas' ? 'thomas_walk' : 'khaterine_walk';
    const allyIdleAnim = this.allyChar.id === 'thomas' ? 'thomas_idle' : 'khaterine_idle';
    if (allyDist > 3.5) {
      this.playAnimSafe(this.allySprite, allyWalkAnim);
    } else {
      this.playAnimSafe(this.allySprite, allyIdleAnim);
    }

    // Shalem Cat follows smoothly in 2.5D, facing actual movement direction
    const catTargetX = clampWorldX2D(px - 22 * facing);
    const catTargetY = clampWorldY2D(py + 6, hasTerrace);
    const catDx = catTargetX - this.shalemSprite.x;
    const catDist = Math.hypot(catDx, catTargetY - this.shalemSprite.y);
    this.shalemSprite.x = Phaser.Math.Linear(this.shalemSprite.x, catTargetX, 0.1);
    this.shalemSprite.y = Phaser.Math.Linear(this.shalemSprite.y, catTargetY, 0.1);
    if (catDist > 5) {
      this.shalemSprite.setFlipX(computeFacingFlipX(catDx, this.shalemSprite.flipX, 2));
    } else {
      this.shalemSprite.setFlipX(facing < 0);
    }
    this.shalemSprite.setDepth(this.shalemSprite.y);
    this.shalemShadow.setPosition(this.shalemSprite.x, this.shalemSprite.y).setDepth(this.shalemSprite.y - 1);
    if (this.shalemLionActionLockMs2D > 0) {
      this.shalemLionActionLockMs2D = Math.max(0, this.shalemLionActionLockMs2D - _delta);
    }
    if (this.isShalemLion2DActive) {
      if (this.shalemLionActionLockMs2D <= 0) {
        const lionIdle = this.anims.exists('shalem_lion_idle') ? 'shalem_lion_idle' : 'shalem_lion_2d_idle';
        this.playAnimSafe(this.shalemSprite, lionIdle);
      }
    } else if (catDist > 2.5) {
      this.playAnimSafe(this.shalemSprite, 'shalem_walk');
    } else {
      this.playAnimSafe(this.shalemSprite, 'shalem_sit_idle');
    }

    // Friendly NPCs gently turn to look at the player when nearby
    if (this.elowenSprite && Math.hypot(px - this.elowenSprite.x, py - this.elowenSprite.y) < 160) {
      this.elowenSprite.setFlipX(computeFacingFlipX(px - this.elowenSprite.x, this.elowenSprite.flipX, 8));
    }
    if (this.cedricSprite && Math.hypot(px - this.cedricSprite.x, py - this.cedricSprite.y) < 160) {
      this.cedricSprite.setFlipX(computeFacingFlipX(px - this.cedricSprite.x, this.cedricSprite.flipX, 8));
    }

    // Balloon timer
    if (this.shalemBalloonTimer > 0) {
      this.shalemBalloonTimer -= _delta;
      if (this.shalemBalloonTimer <= 0) {
        this.shalemBalloonBg.setVisible(false);
        this.shalemBalloonText.setVisible(false);
      }
    }
  }

  private triggerShalemBalloon(text: string, durationMs: number = 3200): void {
    const cleanText = text
      .replace(/📍|🌅|🌸/g, '❖')
      .replace(/🐈‍⬛|🪞|🌿|🗡|🔔|⚔|🏹|🌑|🔥|🥈|⚡|🦁/g, '✦')
      .replace(/\s{2,}/g, ' ')
      .trim();
    this.shalemBalloonText.setText(cleanText);
    this.shalemBalloonBg.setVisible(true);
    this.shalemBalloonText.setVisible(true);
    this.shalemBalloonTimer = durationMs;
  }

  private useMaidenBalm2D(): void {
    if (this.player.state === CharacterState.DEAD || this.isTransitioningAct) return;
    if (this.maidenBalmsCount <= 0) {
      this.audio.playSfx('warning');
      this.triggerShalemBalloon('Shalem: «Sin Bálsamos de la Doncella. Habla con Elowen o ejecuta un Remate [E] para sanar.»', 2800);
      return;
    }
    if (this.player.stats.health >= this.player.stats.maxHealth) {
      this.triggerShalemBalloon('Shalem: «Tu salud ya está intacta. Guarda ese bálsamo para la pira.»', 2400);
      return;
    }
    this.maidenBalmsCount -= 1;
    const healAmt = 45;
    this.player.heal(healAmt);
    this.player.stats.restorePosture(25);
    this.audio.playHealingEmber();
    if (this.player.id === 'thomas' && this.anims.exists('thomas_throw_flask')) {
      this.heroActionAnimLockMs2D = 430;
      this.playAnimSafe(this.playerSprite, 'thomas_throw_flask', true);
    }
    this.playerSprite.setTint(0x88ffaa);
    this.time.delayedCall(200, () => this.playerSprite?.clearTint());
    this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 48, healAmt, false, '#7ef5a6');
  }

  private syncEnemyHealthBar(enemy: Enemy, sprite: Phaser.GameObjects.Sprite): void {
    let bar = this.enemyHpBars.get(enemy.id);
    const barW = 36;
    const headOffset =
      enemy.type === 'pyre_inquisitor'
        ? 86
        : enemy.type === 'golden_guard'
          ? 62
          : enemy.type === 'root_prowler'
            ? 56
            : enemy.type === 'ash_prowler'
              ? 40
              : 54;
    const bx = sprite.x;
    let by = sprite.y - headOffset;

    // Stagger floating health bars vertically when multiple enemies cluster horizontally
    for (const other of this.enemies) {
      if (other.id === enemy.id) break;
      if (!other.isAlive()) continue;
      const otherSpr = this.enemySprites.get(other.id);
      if (otherSpr && Math.abs(otherSpr.x - bx) < 40 && Math.abs(otherSpr.y - sprite.y) < 26) {
        by -= 11;
      }
    }

    if (!bar) {
      const bg = this.add.rectangle(bx, by, barW + 2, 8, 0x0b0612, 0.88)
        .setStrokeStyle(1, 0x4b2b5e)
        .setDepth(334);
      const hpFill = this.add.rectangle(bx - barW / 2, by - 1, barW, 4, 0xd9303e)
        .setOrigin(0, 0.5)
        .setDepth(335);
      const postureFill = this.add.rectangle(bx - barW / 2, by + 2.5, barW, 2, 0xe8ba46)
        .setOrigin(0, 0.5)
        .setDepth(335);
      bar = { bg, hpFill, postureFill };
      this.enemyHpBars.set(enemy.id, bar);
    }

    const hpPct = Math.max(0, Math.min(1, enemy.health / Math.max(1, enemy.maxHealth)));
    const posPct = Math.max(0, Math.min(1, enemy.posture / Math.max(1, enemy.maxPosture)));
    const isStaggered = enemy.posture <= 0 || enemy.state === 'STUNNED';

    bar.bg.setPosition(bx, by).setStrokeStyle(1, isStaggered ? 0xffd700 : 0x4b2b5e);
    bar.hpFill.setPosition(bx - barW / 2, by - 1).setSize(Math.max(1, barW * hpPct), 4);
    bar.postureFill
      .setPosition(bx - barW / 2, by + 2.5)
      .setSize(Math.max(0, barW * posPct), 2)
      .setFillStyle(isStaggered ? 0xffffff : 0xe8ba46);
  }

  private destroyEnemyHealthBar(enemyId: string): void {
    const bar = this.enemyHpBars.get(enemyId);
    if (!bar) return;
    bar.bg.destroy();
    bar.hpFill.destroy();
    bar.postureFill.destroy();
    this.enemyHpBars.delete(enemyId);
  }

  private updateEnemies(delta: number): void {
    if (this.isActCleared || this.isInvulnerable || this.isTransitioningAct) return;

    let closestAlignedEnemy: Enemy | null = null;
    let closestAlignedDist = Infinity;
    const playerX = this.playerSprite.x;
    const playerY = this.playerSprite.y;
    const facing = this.player.facingDirection;
    const reachY = 26;

    for (const enemy of this.enemies) {
      if (!enemy.isAlive()) {
        this.clearEnemyWarning(enemy.id);
        this.destroyEnemyHealthBar(enemy.id);
        continue;
      }

      const sprite = this.enemySprites.get(enemy.id);
      const shadow = this.enemyShadows.get(enemy.id);
      if (!sprite) continue;
      this.syncEnemyHealthBar(enemy, sprite);

      // 2.5D Depth Alignment check (Pilar 2)
      const isDepthAligned = Math.abs(enemy.position.y - playerY) <= reachY;
      const dxToPlayer = (enemy.position.x - playerX) * facing;

      if (shadow) {
        if (isDepthAligned) {
          // Visual cue: Golden/Amber shadow ring when aligned on the same attack plane!
          shadow.setFillStyle(0xffaa22, 0.65);
        } else {
          // Neutral shadow when unaligned
          shadow.setFillStyle(0x000000, 0.45);
        }
      }

      // Track closest depth-aligned enemy in front of player for targeting reticle
      if (isDepthAligned && dxToPlayer > 0 && dxToPlayer < closestAlignedDist) {
        closestAlignedDist = dxToPlayer;
        closestAlignedEnemy = enemy;
      }

      // Update combat wind-up & recovery timers (Pilar 1)
      const { shouldStrike, recoveryEnded, stunEnded } = enemy.updateCombatTimers(delta);

      if (stunEnded) {
        sprite.clearTint();
      }

      if (recoveryEnded) {
        sprite.clearTint();
      }

      const dx = playerX - enemy.position.x;
      const dy = playerY - enemy.position.y;
      const dist = Math.hypot(dx, dy);
      // All visual-pack enemy sheets natively face RIGHT (+1):
      // Moving/facing RIGHT (dx > 0) => flipX = false; LEFT (dx < 0) => flipX = true!
      const nextFlipX = computeFacingFlipX(dx, sprite.flipX, 4);
      sprite.setFlipX(nextFlipX);
      enemy.facingDirection = nextFlipX ? -1 : 1;

      // Handle Telegraphed Strike completion
      if (shouldStrike) {
        this.clearEnemyWarning(enemy.id);
        let strikeAnim = this.getEnemyAnimKey(enemy.id, 'attack', enemy.type);
        if (
          (enemy.type === 'pyre_inquisitor' || enemy.id.startsWith('inquisitor') || enemy.id.startsWith('shield_knight')) &&
          this.anims.exists('inquisitor_holy_slam') &&
          Math.random() < 0.45
        ) {
          strikeAnim = 'inquisitor_holy_slam';
        }
        this.playAnimSafe(sprite, strikeAnim, true);

        if (dist <= 48) {
          // Check for Perfect Parry!
          const isParry = this.player.state === CharacterState.BLOCKING && (this.time.now - this.lastGuardPressTime) <= 280;
          if (isParry) {
            this.triggerPerfectParry(enemy.position.x, enemy.position.y, false, enemy);
            enemy.interruptAttack(1200);
            sprite.setTint(0x77aaff);
            continue;
          }

          // Check for Player Invulnerable Dodge or Post-Hit I-Frames
          if (this.isInvulnerable || this.postHitInvulnTimer > 0 || this.player.state === CharacterState.DODGING) {
            if (this.player.state === CharacterState.DODGING) {
              this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, '¡ESQUIVADO!', false, '#88ffaa');
            }
            enemy.startRecovery(380);
            sprite.setTint(0x666666);
            continue;
          }

          const hitRes = CombatUseCases.executeEnemyAttack(enemy, this.player, false);
          this.timeSinceLastHit = 0;

          if (hitRes.damageToHealth > 0) {
            this.postHitInvulnTimer = 450;
            this.audio.playCombatHit(false);
            this.playAnimSafe(this.playerSprite, this.player.id === 'thomas' ? 'thomas_hurt' : 'khaterine_hurt', true);
            this.playerSprite.setTint(0xff5555);
            this.time.delayedCall(150, () => this.playerSprite.clearTint());
            this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, hitRes.damageToHealth, false, '#ff4444');
          } else if (hitRes.absorbedByGuard > 0) {
            this.audio.playSfx('block');
            this.playerSprite.setTint(0x55aaff);
            this.time.delayedCall(120, () => this.playerSprite.clearTint());
            this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, hitRes.absorbedByGuard, false, '#55aaff');
          }

          enemy.startRecovery(380);
          sprite.setTint(0x666666);
        } else {
          // Attack whiffed / player moved away
          enemy.startRecovery(250);
          sprite.setTint(0x666666);
        }
        continue;
      }

      // During Windup: enemy stays still, flashes warning and telegraph badge is kept overhead
      if (enemy.state === 'WINDUP') {
        const warn = this.enemyWarningBadges.get(enemy.id);
        if (warn) {
          warn.setPosition(sprite.x, sprite.y - 42);
        }
        continue;
      }

      // During Recovery or Stunned: enemy cannot move
      if (enemy.state === 'RECOVERY' || enemy.state === 'STUNNED') {
        continue;
      }

      // Normal movement toward player in 2.5D (clamped within 1180px panoramic arena + perspective scaling)
      if (dist > 38) {
        const speedX = enemy.speed * (delta / 1000);
        const speedY = (enemy.speed * 0.65) * (delta / 1000);

        const newX = clampWorldX2D(enemy.position.x + (dx / dist) * speedX);
        const newY = clampWorldY2D(enemy.position.y + (dy / dist) * speedY);

        enemy.position = new Vector2(newX, newY);
        const enemyScale = computeDepthScale2D(newY);
        sprite.setPosition(newX, newY).setDepth(newY).setScale(enemyScale, enemyScale);
        const patrolAnim =
          (enemy.type === 'root_prowler' || enemy.id.startsWith('root_prowler')) && dist < 185 && this.anims.exists('root_prowler_run')
            ? 'root_prowler_run'
            : this.getEnemyAnimKey(enemy.id, 'patrol', enemy.type);
        this.playAnimSafe(sprite, patrolAnim);
        if (shadow) shadow.setPosition(newX, newY).setDepth(newY - 1).setScale(enemyScale);
      } else if (dist <= 38 && enemy.attackCooldown <= 0 && (enemy.state === 'IDLE' || enemy.state === 'MOVING')) {
        // Start Telegraphed Attack Wind-up (Pilar 1: 450ms reaction window!)
        enemy.startWindup(450);
        sprite.setTint(0xff2222);
        this.audio.playSfx('warning');
        this.showEnemyWarning(enemy.id, sprite.x, sprite.y - 42);
        this.playAnimSafe(sprite, this.getEnemyAnimKey(enemy.id, 'windup', enemy.type), true);
      }
    }

    // Update Target Focus Reticle
    if (this.targetFocusMarker) {
      if (closestAlignedEnemy) {
        const focusOff = closestAlignedEnemy.type === 'pyre_inquisitor' ? 76 : 50;
        this.targetFocusMarker.setPosition(closestAlignedEnemy.position.x, closestAlignedEnemy.position.y - focusOff).setVisible(true);
      } else if (this.currentBoss && this.bossSprite && this.currentBoss.health > 0) {
        const isBossAligned = Math.abs(this.bossSprite.y - playerY) <= 32;
        const bdxToPlayer = (this.currentBoss.position.x - playerX) * facing;
        if (isBossAligned && bdxToPlayer > 0 && bdxToPlayer <= 160) {
          const bossFocusOff =
            this.currentBoss.id === 'astaroth'
              ? 130
              : this.currentBoss.id === 'rex_malphas'
                ? 98
                : 82;
          this.targetFocusMarker.setPosition(this.bossSprite.x, this.bossSprite.y - bossFocusOff).setVisible(true);
        } else {
          this.targetFocusMarker.setVisible(false);
        }
      } else {
        this.targetFocusMarker.setVisible(false);
      }
    }

    if (
      this.activeSubZone2D !== 'none' &&
      !this.isSubZoneCleared2D &&
      this.enemies.length > 0 &&
      this.enemies.every(e => !e.isAlive())
    ) {
      this.completeAct1SubZone2D();
    }
  }

  private updateBoss(delta: number): void {
    if (this.isActCleared || this.isInvulnerable || !this.currentBoss || !this.bossSprite || this.currentBoss.health <= 0) {
      this.clearBossWarning();
      this.destroyBossShieldAura();
      return;
    }

    if (this.bossMarker) {
      this.bossMarker.x = clampWorldX2D(this.bossSprite.x, 88);
    }

    // 2.5D Depth Alignment on Boss Shadow (Pilar 2)
    const isBossAligned = Math.abs(this.bossSprite.y - this.playerSprite.y) <= 32;
    if (this.bossShadow) {
      this.bossShadow.setFillStyle(isBossAligned ? 0xff4444 : 0x000000, isBossAligned ? 0.65 : 0.5);
    }

    // Update Boss Combat Timers (Pilar 1 & 3)
    const { shouldStrike, recoveryEnded, stunEnded } = this.currentBoss.updateBossCombatTimers(delta);

    if (stunEnded) {
      this.bossSprite.clearTint();
    }

    if (recoveryEnded) {
      this.bossSprite.clearTint();
    }

    const dx = this.playerSprite.x - this.bossSprite.x;
    const dy = this.playerSprite.y - this.bossSprite.y;
    const dist = Math.hypot(dx, dy);
    const aliveEnemies = this.enemies.filter(e => e.isAlive()).length;

    // Boss ALWAYS faces toward the player cleanly (even before vanguard minions fall)
    if (this.currentBoss.state !== 'STUNNED') {
      this.bossSprite.setFlipX(computeFacingFlipX(dx, this.bossSprite.flipX, 6));
    }

    // Boss Flame Shield Aura Sync (Pilar 3)
    if (this.currentBoss.isFlameShieldActive && this.bossShieldAura) {
      this.bossShieldAura.setPosition(this.bossSprite.x, this.bossSprite.y - 35).setDepth(this.bossSprite.y + 1);
    } else if (!this.currentBoss.isFlameShieldActive && this.bossShieldAura) {
      this.destroyBossShieldAura();
    }

    // Anti-Kiting / Flame Step (Pilar 3: Prevents sitting in the distance shooting Morwenna)
    if (this.currentBoss.id === 'madre_morwenna' && dist > 150 && this.currentBoss.state !== 'STUNNED') {
      this.kitingTimer += delta;
      if (this.kitingTimer >= 2200 && this.currentBoss.teleportCooldown <= 0) {
        this.executeBossFlameStep();
        this.kitingTimer = 0;
      }
    } else {
      this.kitingTimer = 0;
    }

    // Phase 2 Ground Flame Pillars (Pilar 3) & Unique Act II-V Boss Mechanics
    this.updateFlamePillars(delta);
    this.updateUniqueBossMechanics2D(delta, aliveEnemies);

    if (this.bossSpecialAnimLockMs2D > 0) {
      this.bossSpecialAnimLockMs2D = Math.max(0, this.bossSpecialAnimLockMs2D - delta);
    }

    // Phase 2 Act III: Active Combat Allies Martín & Tobías flank Captain Áureo Vane (-18 HP every 2.8s)
    if (this.currentScenario === 3 && this.martinSprite && this.tobiasSprite && this.currentBoss.health > 0) {
      if (this.martinAttackAnimLockMs2D > 0) {
        this.martinAttackAnimLockMs2D = Math.max(0, this.martinAttackAnimLockMs2D - delta);
      }
      const targetMartinX = this.bossSprite.x - 44;
      const targetMartinY = Phaser.Math.Clamp(this.bossSprite.y - 16, 208, 310);
      const targetTobiasX = this.bossSprite.x - 54;
      const targetTobiasY = Phaser.Math.Clamp(this.bossSprite.y + 18, 208, 310);
      this.martinSprite.x = Phaser.Math.Linear(this.martinSprite.x, targetMartinX, 0.05);
      this.martinSprite.y = Phaser.Math.Linear(this.martinSprite.y, targetMartinY, 0.05);
      this.martinSprite.setFlipX(computeFacingFlipX(this.bossSprite.x - this.martinSprite.x, this.martinSprite.flipX, 4));
      this.martinSprite.setDepth(this.martinSprite.y);
      if (this.martinAttackAnimLockMs2D <= 0) {
        const martinIdleKey = this.anims.exists('npc_martin_prisoner') ? 'npc_martin_prisoner' : 'thomas_walk';
        this.playAnimSafe(this.martinSprite, martinIdleKey);
      }
      this.tobiasSprite.x = Phaser.Math.Linear(this.tobiasSprite.x, targetTobiasX, 0.05);
      this.tobiasSprite.y = Phaser.Math.Linear(this.tobiasSprite.y, targetTobiasY, 0.05);
      this.tobiasSprite.setFlipX(computeFacingFlipX(this.bossSprite.x - this.tobiasSprite.x, this.tobiasSprite.flipX, 4));
      this.tobiasSprite.setDepth(this.tobiasSprite.y);
      const tobiasIdleKey = this.anims.exists('npc_tobias_acolyte') ? 'npc_tobias_acolyte' : 'thomas_walk';
      this.playAnimSafe(this.tobiasSprite, tobiasIdleKey);

      this.bridgeAlliesAttackTimer2D += delta / 1000;
      if (this.bridgeAlliesAttackTimer2D >= 2.8) {
        this.bridgeAlliesAttackTimer2D = 0;
        if (this.anims.exists('npc_martin_attack')) {
          this.martinAttackAnimLockMs2D = 440;
          this.playAnimSafe(this.martinSprite, 'npc_martin_attack', true);
        }
        this.currentBoss.takeDamage(18);
        this.audio.playCombatHit(false);
        this.spawnDamageNumber(this.bossSprite.x, this.bossSprite.y - 62, '⚔ ¡MARTÍN Y TOBÍAS! -18', true, '#a3ffc7');
        if (this.currentBoss.health <= 0) {
          this.handleBossDefeated();
          return;
        }
      }
    }

    // Phase 3 Act V: Abyssal Lion Shalem strikes Astaroth every 3.0s (-45 HP) with real `shalem_lion_pounce`
    if (this.currentScenario === 5 && this.isShalemLion2DActive && this.currentBoss.health > 0) {
      this.shalemLion2DTimer += delta / 1000;
      if (this.shalemLion2DTimer >= 3.0) {
        this.shalemLion2DTimer = 0;
        if (this.shalemSprite) {
          this.shalemLionActionLockMs2D = 460;
          const lionAttack = this.anims.exists('shalem_lion_pounce') ? 'shalem_lion_pounce' : 'shalem_lion_2d_attack';
          this.playAnimSafe(this.shalemSprite, lionAttack, true);
        }
        this.currentBoss.takeDamage(45);
        this.audio.playCombatHit(true);
        this.spawnAnimatedVfx(this.bossSprite.x, this.bossSprite.y - 32, 'fx_slash_gold', 1.3, false);
        this.spawnDamageNumber(this.bossSprite.x, this.bossSprite.y - 72, '✦ ¡SHALEM LEÓN ABISMAL! -45', true, '#ffd700');
        if (this.currentBoss.health <= 0) {
          this.handleBossDefeated();
          return;
        }
      }
    }

    // Handle Telegraphed Boss Strike completion
    if (shouldStrike) {
      this.clearBossWarning();
      this.bossAlternateStrikeToggle2D = !this.bossAlternateStrikeToggle2D;
      let bossAttackAnim = this.resolveBoss2DAnimKey(this.currentBoss.id, 'attack');
      if (this.currentBoss.id === 'capitan_aureo' && this.bossAlternateStrikeToggle2D && this.anims.exists('captain_vane_shield_bash')) {
        bossAttackAnim = 'captain_vane_shield_bash';
      } else if (this.currentBoss.id === 'astaroth' && this.bossAlternateStrikeToggle2D && this.anims.exists('astaroth_meteor_storm')) {
        bossAttackAnim = 'astaroth_meteor_storm';
      }
      this.playAnimSafe(this.bossSprite, bossAttackAnim, true);

      if (dist < 85) {
        // Check for Perfect Parry against Boss!
        const isParry = this.player.state === CharacterState.BLOCKING && (this.time.now - this.lastGuardPressTime) <= 280;
        if (isParry) {
          this.triggerPerfectParry(this.bossSprite.x, this.bossSprite.y, true);
          this.currentBoss.interruptAttack(1400);
          this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(this.currentBoss.id, 'stun'), true);
          this.bossSprite.setTint(0x77aaff);
          return;
        }

        // Check for Player Invulnerable Dodge or Post-Hit I-Frames
        if (this.isInvulnerable || this.postHitInvulnTimer > 0 || this.player.state === CharacterState.DODGING) {
          if (this.player.state === CharacterState.DODGING) {
            this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 50, '¡ESQUIVADO!', true, '#88ffaa');
          }
          this.currentBoss.startRecovery(500);
          this.bossSprite.setTint(0x666666);
          return;
        }

        const hitRes = CombatUseCases.executeEnemyAttack(
          { attackPower: this.currentBoss.attackPower, isAlive: () => true } as unknown as Enemy,
          this.player,
          true
        );
        this.timeSinceLastHit = 0;

        if (hitRes.damageToHealth > 0) {
          this.postHitInvulnTimer = 450;
          this.audio.playCombatHit(true);
          this.playAnimSafe(this.playerSprite, this.player.id === 'thomas' ? 'thomas_hurt' : 'khaterine_hurt', true);
          this.playerSprite.setTint(0xff4444);
          this.time.delayedCall(150, () => this.playerSprite.clearTint());
          this.cameras.main.shake(250, 0.015);
          this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 50, hitRes.damageToHealth, true, '#ff3333');
        } else if (hitRes.absorbedByGuard > 0) {
          this.audio.playSfx('block');
          this.playerSprite.setTint(0x55aaff);
          this.time.delayedCall(120, () => this.playerSprite.clearTint());
          this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 50, hitRes.absorbedByGuard, false, '#55aaff');
        }

        this.currentBoss.startRecovery(500);
        this.bossSprite.setTint(0x666666);
      } else {
        // Whiffed
        this.currentBoss.startRecovery(350);
        this.bossSprite.setTint(0x666666);
      }
      return;
    }

    // During Boss Windup: boss stays still and keeps warning badge positioned
    if (this.currentBoss.state === 'WINDUP') {
      if (this.bossWarningBadge) {
        this.bossWarningBadge.setPosition(this.bossSprite.x, this.bossSprite.y - 70);
      }
      return;
    }

    // During Recovery or Stunned: boss cannot move (play stun animation while stunned)
    if (this.currentBoss.state === 'STUNNED') {
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(this.currentBoss.id, 'stun'));
      return;
    }
    if (this.currentBoss.state === 'RECOVERY') {
      return;
    }

    const isBossAdvancing = (aliveEnemies === 0 || this.currentBoss.phase === BossPhaseType.PHASE_2) && dist > 65;

    // Keep ALL 5 Act bosses playing walk/march while advancing or idle while holding position
    if (this.bossSpecialAnimLockMs2D <= 0) {
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey(this.currentBoss.id, isBossAdvancing ? 'walk' : 'idle'));
    }

    // When minions are defeated or boss engages: advance in 2.5D!
    if (isBossAdvancing) {
      const speedX = (this.currentBoss.phase === BossPhaseType.PHASE_2 ? 55 : 40) * (delta / 1000);
      const speedY = (this.currentBoss.phase === BossPhaseType.PHASE_2 ? 35 : 26) * (delta / 1000);

      this.bossSprite.x = clampWorldX2D(this.bossSprite.x + (dx / dist) * speedX, 45);
      this.bossSprite.y = clampWorldY2D(this.bossSprite.y + (dy / dist) * speedY);
      this.currentBoss.position = new Vector2(this.bossSprite.x, this.bossSprite.y);

      this.bossSprite.setFlipX(computeFacingFlipX(dx, this.bossSprite.flipX, 6));
      this.bossSprite.setDepth(this.bossSprite.y);
      if (this.bossShadow) {
        this.bossShadow.setPosition(this.bossSprite.x, this.bossSprite.y).setDepth(this.bossSprite.y - 1);
      }
    }

    // Start Telegraphed Boss Strike
    if (dist < 80 && (this.currentBoss.state === 'IDLE' || this.currentBoss.state === 'MOVING')) {
      this.bossAttackTimer += delta;
      const attackThreshold = this.currentBoss.phase === BossPhaseType.PHASE_2 ? 1400 : 1900;

      if (this.bossAttackTimer >= attackThreshold) {
        this.bossAttackTimer = 0;
        this.currentBoss.startWindup(580);
        this.bossSprite.setTint(0xff5500);
        if (this.currentBoss.id === 'madre_morwenna') {
          const castAnim = this.currentBoss.phase === BossPhaseType.PHASE_2 ? 'morwenna_phase2_lunge' : 'morwenna_cast_flame';
          this.playAnimSafe(this.bossSprite, castAnim, true);
        }
        this.audio.playSfx('warning');
        this.showBossWarning('⚠️ ¡GOLPE DE CRISOL! ⚠️', this.bossSprite.x, this.bossSprite.y - 70);
      }
    }
  }

  private showEnemyWarning(enemyId: string, x: number, y: number): void {
    if (this.enemyWarningBadges.has(enemyId)) {
      this.enemyWarningBadges.get(enemyId)!.setPosition(x, y);
      return;
    }
    const txt = this.add.text(x, y, '⚠️', {
      fontSize: '12px'
    }).setOrigin(0.5).setDepth(340);
    this.tweens.add({
      targets: txt,
      scaleX: 1.35,
      scaleY: 1.35,
      duration: 200,
      yoyo: true,
      repeat: -1
    });
    this.enemyWarningBadges.set(enemyId, txt);
  }

  private clearEnemyWarning(enemyId: string): void {
    const badge = this.enemyWarningBadges.get(enemyId);
    if (badge) {
      badge.destroy();
      this.enemyWarningBadges.delete(enemyId);
    }
  }

  private showBossWarning(text: string, x: number, y: number): void {
    if (!this.bossWarningBadge) {
      this.bossWarningBadge = this.add.text(x, y, text, {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '8.5px',
        color: '#ff4400',
        stroke: '#000000',
        strokeThickness: 3,
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(345);
      this.tweens.add({
        targets: this.bossWarningBadge,
        scaleX: 1.15,
        scaleY: 1.15,
        duration: 180,
        yoyo: true,
        repeat: -1
      });
    } else {
      this.bossWarningBadge.setText(text).setPosition(x, y).setVisible(true);
    }
  }

  private clearBossWarning(): void {
    if (this.bossWarningBadge) {
      this.bossWarningBadge.destroy();
      this.bossWarningBadge = undefined;
    }
  }

  private executeBossFlameStep(): void {
    if (!this.currentBoss || !this.bossSprite) return;
    this.currentBoss.teleportCooldown = 4500;
    const targetX = clampWorldX2D(this.playerSprite.x + (this.player.facingDirection > 0 ? 60 : -60), 60);
    const targetY = clampWorldY2D(this.playerSprite.y);

    this.cameras.main.shake(120, 0.008);
    this.audio.playSfx('dodge');
    this.spawnDamageNumber(this.bossSprite.x, this.bossSprite.y - 65, '¡PASO PIROCLÁSTICO!', false, '#ff7733');

    this.bossSprite.setPosition(targetX, targetY).setDepth(targetY);
    if (this.bossShadow) this.bossShadow.setPosition(targetX, targetY).setDepth(targetY - 1);
    this.currentBoss.position = new Vector2(targetX, targetY);
  }

  private createBossShieldAura(): void {
    if (this.bossShieldAura) this.destroyBossShieldAura();
    if (!this.bossSprite) return;

    this.bossShieldAura = this.add.circle(this.bossSprite.x, this.bossSprite.y - 35, 36, 0xff5500, 0.35)
      .setStrokeStyle(2, 0xffaa00)
      .setDepth(330);

    this.tweens.add({
      targets: this.bossShieldAura,
      scaleX: 1.12,
      scaleY: 1.12,
      alpha: 0.65,
      duration: 500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    this.spawnDamageNumber(this.bossSprite.x, this.bossSprite.y - 60, '¡ESCUDO ÍGNEO!', true, '#ffaa00');
  }

  private destroyBossShieldAura(): void {
    if (this.bossShieldAura) {
      this.bossShieldAura.destroy();
      this.bossShieldAura = undefined;
    }
  }

  private triggerPhase2FirePillars(): void {
    if (!this.currentBoss || this.currentBoss.phase !== BossPhaseType.PHASE_2 || this.currentBoss.health <= 0) return;
    const px = clampWorldX2D(this.playerSprite.x + (Math.random() - 0.5) * 60, 60);
    const py = clampWorldY2D(this.playerSprite.y + (Math.random() - 0.5) * 30);

    const warningCircle = this.add.circle(px, py, 24, 0xff0000, 0.4)
      .setStrokeStyle(1.5, 0xff5500)
      .setDepth(210);

    this.tweens.add({
      targets: warningCircle,
      scaleX: 1.25,
      scaleY: 1.25,
      alpha: 0.8,
      duration: 650,
      ease: 'Quad.easeIn'
    });

    this.activeFlamePillars.push({
      warningCircle,
      timer: 700,
      x: px,
      y: py,
      hasExploded: false
    });
  }

  private updateFlamePillars(delta: number): void {
    if (this.currentBoss && this.currentBoss.phase === BossPhaseType.PHASE_2 && this.currentBoss.health > 0) {
      this.pillarSpawnTimer += delta;
      if (this.pillarSpawnTimer >= 4200) {
        this.pillarSpawnTimer = 0;
        this.triggerPhase2FirePillars();
      }
    }

    for (let i = this.activeFlamePillars.length - 1; i >= 0; i--) {
      const p = this.activeFlamePillars[i];
      p.timer -= delta;
      if (p.timer <= 0 && !p.hasExploded) {
        p.hasExploded = true;
        p.warningCircle.destroy();

        this.spawnAnimatedVfx(p.x, p.y - 10, 'fx_flame_geyser_ground', 1.0, false);
        this.spawnAnimatedVfx(p.x, p.y - 45, 'fx_flame_pillar', 1.0, false);
        this.audio.playCombatHit(true);
        this.cameras.main.shake(140, 0.01);

        const distToPlayer = Math.hypot(this.playerSprite.x - p.x, this.playerSprite.y - p.y);
        if (distToPlayer < 32 && !this.isInvulnerable && this.player.state !== CharacterState.DODGING) {
          this.player.takeHit(18, true);
          this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 45, 18, true, '#ff2200');
          this.playerSprite.setTint(0xff2200);
          this.time.delayedCall(120, () => this.playerSprite.clearTint());
        }

        this.activeFlamePillars.splice(i, 1);
      }
    }
  }

  private startOakhavenTraining(): void {
    this.isTutorialActive = true;
    this.tutorialStep = 1;
    this.tutorialHits = 0;

    const dummyX = 350;
    const dummyY = 260;
    this.tutorialDummyShadow = this.add.ellipse(dummyX, dummyY, 26, 8, 0x000000, 0.45).setDepth(dummyY - 1);
    this.tutorialDummy = this.add.sprite(dummyX, dummyY, 'dummy_training').setOrigin(0.5, 1).setDepth(dummyY);

    this.tutorialTargetRing = this.add.ellipse(220, 260, 36, 14, 0xffd700, 0.4)
      .setStrokeStyle(1.5, 0xffea00)
      .setDepth(200);

    this.tweens.add({
      targets: this.tutorialTargetRing,
      scaleX: 1.15,
      scaleY: 1.15,
      alpha: 0.75,
      duration: 600,
      yoyo: true,
      repeat: -1
    });

    this.tutorialBannerBg = this.add.rectangle(vpX2D(320), vpY2D(22), 530, 24, 0x12081f, 0.92)
      .setStrokeStyle(1.5, 0xffd700)
      .setDepth(340)
      .setScrollFactor(0);
    this.tutorialBannerText = this.add.text(vpX2D(320), vpY2D(22), 'ENTRENAMIENTO (PASO 1/4): Usa [WASD] para moverte en profundidad hacia el círculo dorado', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(341).setScrollFactor(0);

    this.tutorialSkipPrompt = this.add.text(vpX2D(320), vpY2D(40), '[ESC] o [ENTER]: Saltar Entrenamiento y combatir de inmediato', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#bbaacc'
    }).setOrigin(0.5).setDepth(341).setScrollFactor(0);

    this.triggerShalemBalloon("Shalem: «¡No tan rápido, muchacho! Antes de que Morwenna arrase Oakhaven, asegúrate de recordar cómo moverte en 2.5D.»", 5000);
  }

  private updateTraining(_delta: number): void {
    if (!this.isTutorialActive) return;

    if ((this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) ||
        (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter))) {
      this.finishTrainingAndSpawnRealEnemies();
      return;
    }

    if (this.tutorialStep === 1) {
      const dist = Math.hypot(this.playerSprite.x - 220, this.playerSprite.y - 260);
      if (dist < 22) {
        this.advanceTrainingStep(2);
      }
    }
  }

  private advanceTrainingStep(step: number): void {
    this.tutorialStep = step;
    this.audio.playSfx('menu_select');

    if (step === 2) {
      if (this.tutorialTargetRing) this.tutorialTargetRing.setVisible(false);
      this.tutorialBannerText?.setText('ENTRENAMIENTO (PASO 2/4): Golpea el muñeco con Ataque Ligero [J] y Fuerte [K] (x1.6)');
      this.triggerShalemBalloon("Shalem: «¡Bien! Ahora dale un par de tajos al muñeco de paja con [J] y un remate pesado con [K].»", 4500);
    } else if (step === 3) {
      this.tutorialBannerText?.setText('ENTRENAMIENTO (PASO 3/4): Cuando el muñeco destelle en rojo ⚠️, pulsa [L] para hacer PARRY');
      this.triggerShalemBalloon("Shalem: «¡Atento! El muñeco cargará un golpe telegrafiado. Pulsa [L] justo al ver el destello ⚠️ para hacer Parry Perfecto.»", 5000);

      this.time.delayedCall(1200, () => {
        if (!this.isTutorialActive || this.tutorialStep !== 3 || !this.tutorialDummy) return;
        this.tutorialDummy.setTint(0xff2222);
        this.audio.playSfx('warning');
        const warn = this.add.text(this.tutorialDummy.x, this.tutorialDummy.y - 48, '⚠️', { fontSize: '14px' }).setOrigin(0.5).setDepth(340);
        this.time.delayedCall(450, () => {
          warn.destroy();
          if (!this.isTutorialActive || this.tutorialStep !== 3) return;
          this.tutorialDummy?.clearTint();
          if (this.player.state === CharacterState.BLOCKING) {
            this.triggerPerfectParry(this.tutorialDummy!.x, this.tutorialDummy!.y, false);
            this.advanceTrainingStep(4);
          } else {
            this.triggerShalemBalloon("Shalem: «¡Casi! Tienes que pulsar [L] justo al ver el aviso rojo. ¡Intentémoslo de nuevo!»", 3000);
            this.time.delayedCall(2000, () => this.advanceTrainingStep(3));
          }
        });
      });
    } else if (step === 4) {
      this.tutorialBannerText?.setText('ENTRENAMIENTO (PASO 4/4): Esquiva con [ESPACIO] o lanza tu arma con [T] y recógela con [E]');
      this.triggerShalemBalloon("Shalem: «¡Ese fue un Parry impecable! Ahora prueba tu esquiva con [ESPACIO] o lanza tu espada con [T].»", 4500);
      this.time.delayedCall(3000, () => {
        this.finishTrainingAndSpawnRealEnemies();
      });
    }
  }

  private finishTrainingAndSpawnRealEnemies(): void {
    this.isTutorialActive = false;
    this.shouldPlayOakhavenTraining = false;

    this.tutorialDummy?.destroy();
    this.tutorialDummy = undefined;
    this.tutorialDummyShadow?.destroy();
    this.tutorialDummyShadow = undefined;
    this.tutorialTargetRing?.destroy();
    this.tutorialTargetRing = undefined;
    this.tutorialBannerBg?.destroy();
    this.tutorialBannerBg = undefined;
    this.tutorialBannerText?.destroy();
    this.tutorialBannerText = undefined;
    this.tutorialSkipPrompt?.destroy();
    this.tutorialSkipPrompt = undefined;

    this.spawnAct1RealEnemies();
    this.triggerShalemBalloon("Shalem: «¡Suficiente práctica! ¡Las antorchas de Morwenna ya están aquí! ¡A la batalla!»", 5000);
  }

  private spawnAct1RealEnemies(): void {
    const e1 = Enemy.createAshProwler('ash_1', new Vector2(360, 248));
    const e2 = Enemy.createFanaticMonk('monk_1', new Vector2(440, 280));
    const e3 = Enemy.createFanaticMonk('zealot_1', new Vector2(485, 240));
    this.enemies.push(e1, e2, e3);

    const sc1 = computeDepthScale2D(248);
    const sc2 = computeDepthScale2D(280);
    const sc3 = computeDepthScale2D(240);
    const s1 = this.add.ellipse(360, 248, 26, 8, 0x000000, 0.45).setDepth(247).setScale(sc1);
    const s2 = this.add.ellipse(440, 280, 24, 7, 0x000000, 0.45).setDepth(279).setScale(sc2);
    const s3 = this.add.ellipse(485, 240, 24, 7, 0x000000, 0.45).setDepth(239).setScale(sc3);
    this.enemyShadows.set(e1.id, s1);
    this.enemyShadows.set(e2.id, s2);
    this.enemyShadows.set(e3.id, s3);

    // Enemies spawn to the right of the player, so initialize flipX = true (facing LEFT toward player!)
    const sp1 = this.normalizeSprite(this.add.sprite(e1.position.x, e1.position.y, 'hound_patrol', 0), 64, 48, 0.5, 0.9)
      .setDepth(248).setScale(sc1, sc1).setFlipX(true);
    this.playAnimSafe(sp1, 'hound_patrol');
    this.enemySprites.set(e1.id, sp1);

    const sp2 = this.normalizeSprite(this.add.sprite(e2.position.x, e2.position.y, 'cultist_patrol', 0), 48, 48, 0.5, 0.9)
      .setDepth(280).setScale(sc2, sc2).setFlipX(true);
    this.playAnimSafe(sp2, 'cultist_patrol');
    this.enemySprites.set(e2.id, sp2);

    const sp3 = this.normalizeSprite(this.add.sprite(e3.position.x, e3.position.y, 'zealot_patrol', 0), 64, 64, 0.5, 0.9)
      .setDepth(240).setScale(sc3, sc3).setFlipX(true);
    this.playAnimSafe(sp3, 'zealot_patrol');
    this.enemySprites.set(e3.id, sp3);

    this.currentBoss = Boss.createMadreMorwenna();
    this.currentBoss.position = new Vector2(545, 260);
    this.bossShadow = this.add.ellipse(545, 260, 34, 10, 0x000000, 0.55).setDepth(259);
    this.bossSprite = this.normalizeSprite(this.add.sprite(545, 260, 'morwenna_levitate_idle', 0), 96, 96, 0.5, 0.9)
      .setDepth(260).setFlipX(true);
    this.playAnimSafe(this.bossSprite, 'morwenna_levitate_idle');
    this.createBossMarker('Madre Morwenna', 545, 260);
  }

  private spawnScenarioProps(scenarioIndex: number): void {
    this.scenarioProps.forEach(p => p.destroy());
    this.scenarioProps = [];
    this.destructibleProps2D = [];

    const spawnAdditiveHalo = (
      hx: number,
      hy: number,
      w: number,
      h: number,
      tint: number,
      alphaMin: number,
      alphaMax: number,
      depth: number,
      flickerMs: number = 900
    ) => {
      if (!this.textures.exists('fx_light_glow_soft')) return;
      const halo = this.add.image(hx, hy, 'fx_light_glow_soft')
        .setDisplaySize(w, h)
        .setTint(tint)
        .setAlpha(alphaMin)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(depth);
      this.tweens.add({
        targets: halo,
        alpha: alphaMax,
        scaleX: halo.scaleX * 1.07,
        scaleY: halo.scaleY * 1.07,
        duration: flickerMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
      this.scenarioProps.push(halo);
    };

    const addProp = (key: string, x: number, y: number, maxW: number, maxH: number, animate: boolean = true) => {
      if (!this.textures.exists(key)) return;
      // Subtle grounded contact shadow so no prop ever appears floating above cobblestones
      const shadow = this.add.ellipse(x, y, Math.min(62, Math.max(20, maxW * 0.62)), 7, 0x000000, 0.42).setDepth(y - 3);
      const spr = this.normalizeSprite(this.add.sprite(x, y, key, 0), maxW, maxH, 0.5, 0.95).setDepth(y - 2);
      const isDestructible =
        scenarioIndex !== 6 &&
        (key === 'prop_barrel' || key === 'prop_parish_crate' || key === 'prop_celtic_gravestone');

      if (!isDestructible && animate && this.anims.exists(key)) {
        spr.play(key);
      } else if (isDestructible) {
        spr.setFrame(0);
        this.destructibleProps2D.push({
          sprite: spr,
          shadow,
          x,
          y,
          kind: key === 'prop_celtic_gravestone' ? 'stone' : 'wood',
          broken: false
        });
      }
      this.scenarioProps.push(shadow, spr);

      // Dynamic 2D Additive Point-Light Halos & Ground Light Pools
      if (key === 'prop_street_lamp') {
        spawnAdditiveHalo(x, y - 66, 98, 98, 0xffb347, 0.28, 0.44, y + 6, 820);
        spawnAdditiveHalo(x, y, 78, 24, 0xffaa44, 0.12, 0.20, y - 2.5, 820);
      } else if (key === 'prop_great_pyre') {
        spawnAdditiveHalo(x, y - 42, 175, 155, 0xff6e28, 0.36, 0.56, y + 8, 460);
        spawnAdditiveHalo(x, y + 2, 130, 36, 0xff8833, 0.16, 0.28, y - 2.5, 460);
      } else if (key === 'prop_soul_brazier') {
        spawnAdditiveHalo(x, y - 30, 88, 88, 0x33e8ff, 0.24, 0.40, y + 5, 680);
      } else if (key === 'prop_sanctuary_altar' || key === 'prop_sanctuary_cross') {
        spawnAdditiveHalo(x, y - 26, 82, 68, 0xffd87c, 0.20, 0.34, y + 4, 980);
      } else if (key === 'prop_mausoleum_facade') {
        spawnAdditiveHalo(x, y - 46, 108, 108, 0x38d9e8, 0.20, 0.34, y + 4, 1100);
      } else if (key === 'prop_crucible_furnace') {
        spawnAdditiveHalo(x, y - 48, 185, 165, 0xff5a1f, 0.32, 0.52, y + 7, 520);
        spawnAdditiveHalo(x, y, 130, 32, 0xff8833, 0.14, 0.24, y - 2.5, 520);
      } else if (key === 'prop_heretic_cross_brazier') {
        spawnAdditiveHalo(x, y - 24, 96, 86, 0xff8a30, 0.24, 0.42, y + 5, 620);
      } else if (key === 'prop_elowen_cauldron') {
        spawnAdditiveHalo(x, y - 26, 88, 76, 0x2ecc71, 0.22, 0.38, y + 5, 760);
      } else if (key === 'prop_communion_altar_dawn' || key === 'prop_golden_dawn_arch') {
        spawnAdditiveHalo(x, y - 54, 145, 135, 0xffe082, 0.26, 0.42, y + 6, 920);
      } else if (key === 'prop_astral_throne' || key === 'prop_sister_altar') {
        spawnAdditiveHalo(x, y - 48, 135, 125, 0xbb55ff, 0.24, 0.40, y + 6, 860);
      } else if (key === 'prop_salt_cage_elowen') {
        spawnAdditiveHalo(x, y - 40, 96, 96, 0xc8e4ff, 0.18, 0.32, y + 5, 1050);
      }
    };

    const addSpikeTrap2D = (tx: number, ty: number) => {
      if (!this.textures.exists('prop_spike_trap')) return;
      const trapSpr = this.normalizeSprite(
        this.add.sprite(tx, ty, 'prop_spike_trap', 0),
        64,
        32,
        0.5,
        0.875
      ).setDepth(ty - 4);
      trapSpr.setFrame(0);
      this.spikeTraps2D.push({
        sprite: trapSpr,
        x: tx,
        y: ty,
        state: 'inactive',
        timerMs: 0,
        hitThisCycle: false
      });
      this.scenarioProps.push(trapSpr);
    };

    this.spikeTraps2D = [];

    if (scenarioIndex === 1 && this.activeSubZone2D === 'san_jude_crypts') {
      const cryptBanner = this.add.text(490, 128, '❖ CATACUMBAS DE SAN JUDAS · CÁMARA DEL INQUISIDOR HUECO ❖', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: '#9eeeff',
        backgroundColor: 'rgba(8, 16, 26, 0.85)',
        padding: { x: 5, y: 1.5 }
      }).setOrigin(0.5).setDepth(185);
      this.scenarioProps.push(cryptBanner);

      addProp('prop_soul_brazier', 180, 218, 32, 46, true);
      addProp('prop_celtic_gravestone', 265, 222, 30, 46, false);
      addProp('prop_soul_brazier', 465, 218, 32, 46, true);
      addProp('prop_celtic_gravestone', 540, 222, 30, 46, false);
      addProp('prop_soul_brazier', 725, 218, 32, 46, true);
      addProp('prop_sister_altar', 925, 222, 80, 80, true);
      addProp('prop_soul_brazier', 1010, 218, 32, 46, true);
      addSpikeTrap2D(335, 262);
      addSpikeTrap2D(520, 250);
      addSpikeTrap2D(685, 268);
    } else if (scenarioIndex === 1 && this.activeSubZone2D === 'black_willow_forest') {
      const forestBanner = this.add.text(605, 92, '❖ CLARO SAGRADO DEL GRAN SAUCE NEGRO (MEMORIA DE LYRA) ❖', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: '#b8ffd8',
        backgroundColor: 'rgba(10, 22, 18, 0.85)',
        padding: { x: 5, y: 1.5 }
      }).setOrigin(0.5).setDepth(185);
      this.scenarioProps.push(forestBanner);

      addProp('prop_soul_brazier', 210, 220, 32, 46, true);
      addProp('prop_celtic_gravestone', 330, 222, 30, 46, false);
      addProp('prop_great_black_willow', 605, 224, 160, 160, true);
      addProp('prop_sister_altar', 855, 224, 84, 84, true);
      addProp('prop_dawn_white_flowers', 855, 240, 64, 32, false);
      addProp('prop_soul_brazier', 980, 220, 32, 46, true);
      spawnAdditiveHalo(605, 168, 175, 150, 0x7b52ff, 0.18, 0.32, 195, 1100);
    } else if (scenarioIndex === 1) {
      // Act I: Oakhaven Panorama (bg_oakhaven.png ya ilustra Parroquia, Roble, Verja y Mausoleo al fondo)
      const hillLabel = this.add.text(335, 136, '❖ COLINA DEL VIEJO ROBLE ❖', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: '#c8ffaa',
        backgroundColor: 'rgba(12, 22, 16, 0.78)',
        padding: { x: 4, y: 1 }
      }).setOrigin(0.5).setDepth(185);
      this.scenarioProps.push(hillLabel);

      addProp('prop_street_lamp', 75, 212, 32, 92, true);
      addProp('prop_sanctuary_cross', 128, 216, 46, 76, true);
      addProp('prop_elowen_cauldron', 202, 218, 64, 64, true);
      addProp('prop_barrel', 238, 224, 30, 44, false);
      addProp('prop_parish_crate', 260, 226, 28, 28, false);
      addProp('prop_barrel', 310, 266, 30, 44, false);
      addProp('prop_parish_crate', 498, 274, 28, 28, false);
      addProp('prop_street_lamp', 445, 212, 32, 92, true);
      addProp('prop_great_pyre', 565, 226, 92, 92, true);
      addProp('prop_celtic_gravestone', 805, 220, 30, 46, false);
      addProp('prop_celtic_gravestone', 905, 218, 30, 46, false);
      addProp('prop_soul_brazier', 985, 220, 32, 46, true);
      // Trampas de estacas (frame 0 inactivas por defecto) en la aproximación al cementerio/criptas
      addSpikeTrap2D(848, 266);
      addSpikeTrap2D(956, 248);
      // Halo cian ambiental + emblema de descenso en el Mausoleo de San Judas
      spawnAdditiveHalo(965, 198, 96, 90, 0x38d9e8, 0.20, 0.34, 190, 980);
      spawnAdditiveHalo(1110, 178, 120, 105, 0x38d9e8, 0.18, 0.30, 190, 1100);

      const cryptTagText = this.hasClearedWillowIncursion2D
        ? '✓ CRIPTAS Y SAUCE NEGRO PURIFICADOS [E]'
        : '❖ CRIPTAS DE SAN JUDAS · INCURSIÓN [E] ❖';
      const cryptPortalLabel = this.add.text(965, 152, cryptTagText, {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: this.hasClearedWillowIncursion2D ? '#98f5c4' : '#8ceeff',
        backgroundColor: 'rgba(10, 18, 28, 0.85)',
        padding: { x: 4, y: 1.5 }
      }).setOrigin(0.5).setDepth(210);

      const cauldronLabel = this.add.text(202, 162, '⚗ CALDERO DE ELOWEN [E]', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7px',
        color: '#98f5c4',
        backgroundColor: 'rgba(10, 24, 18, 0.82)',
        padding: { x: 4, y: 1 }
      }).setOrigin(0.5).setDepth(210);
      this.scenarioProps.push(cryptPortalLabel, cauldronLabel);
    } else if (scenarioIndex === 2) {
      // Act II: Granero Quemado + Celda de Sal sobre balaustrada ilustrada + Campana y Horno del Crisol
      const slabOpened = this.canonEvents2D.hasOpenedBarnSlab;
      const slabSprite = this.normalizeSprite(
        this.add.sprite(145, 272, 'prop_burned_barn_slab', slabOpened ? 2 : 0),
        64,
        48,
        0.5,
        0.916667
      ).setDepth(204);
      slabSprite.setFrame(slabOpened ? 2 : 0);
      const barnLabel = this.add.text(
        145,
        242,
        slabOpened ? '✦ RELIQUIA DE LYRA RECUPERADA' : '✦ [E] LOSA DEL GRANERO (CAP. VIII)',
        {
          fontFamily: 'Cinzel, monospace',
          fontSize: '7px',
          color: slabOpened ? '#ffd700' : '#d999ff',
          backgroundColor: 'rgba(18, 10, 28, 0.85)',
          padding: { x: 3, y: 1 }
        }
      ).setOrigin(0.5).setDepth(205);
      this.barnSlabSprite2D = slabSprite;
      this.barnSlabLabel2D = barnLabel;

      const saltLabel = this.add.text(220, 114, '❖ CELDA DE SAL (CAP. VII) ❖', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: '#ffd700',
        backgroundColor: 'rgba(18, 12, 24, 0.82)',
        padding: { x: 4, y: 1 }
      }).setOrigin(0.5).setDepth(205);
      this.scenarioProps.push(slabSprite, barnLabel, saltLabel);

      // Celda de Sal animada con círculo de sal y Pájaro de Madera sobre la terraza de piedra de bg_belltower.png
      addProp('prop_salt_cage_elowen', 252, 198, 80, 96, true);
      // Campana de bronce oscilando en lo alto del arco central (sin sombra de piso)
      if (this.textures.exists('prop_bronze_bell')) {
        const bellSpr = this.normalizeSprite(
          this.add.sprite(642, 134, 'prop_bronze_bell', 0),
          96,
          96,
          0.5,
          0.958333
        ).setDepth(182);
        if (this.anims.exists('prop_bronze_bell')) bellSpr.play('prop_bronze_bell');
        this.scenarioProps.push(bellSpr);
      }
      // Horno del Crisol de Bronce animado
      addProp('prop_crucible_furnace', 855, 214, 128, 128, true);

      addProp('prop_barrel', 90, 224, 30, 44, false);
      addProp('prop_parish_crate', 295, 266, 28, 28, false);
      addProp('prop_barrel', 488, 272, 30, 44, false);
      addProp('prop_soul_brazier', 360, 216, 32, 46, true);
      addProp('prop_soul_brazier', 550, 216, 32, 46, true);
      addSpikeTrap2D(675, 268);
    } else if (scenarioIndex === 3) {
      // Act III: Gran Puente de Piedra (bg_bridge.png ya ilustra pretiles, gárgolas y murallas de Londinium)
      addProp('prop_prisoner_wagon', 165, 224, 128, 80, true);
      addProp('prop_heretic_cross_brazier', 330, 214, 64, 96, true);
      addProp('prop_heretic_cross_brazier', 665, 214, 64, 96, true);
      addProp('prop_heretic_cross_brazier', 920, 214, 64, 96, true);
      addProp('prop_parish_crate', 248, 236, 28, 28, false);
      addProp('prop_barrel', 355, 268, 30, 44, false);
      addProp('prop_parish_crate', 485, 272, 28, 28, false);
      addProp('prop_street_lamp', 510, 212, 32, 92, true);
    } else if (scenarioIndex === 4) {
      // Act IV: Salón de los Espejos de Londinium + 3 Espejos Venecianos + 3 Pebeteros Narcóticos + Trono Astral
      this.guiltMirrors2D = [];
      this.canonEvents2D.resetAct4Mirrors();
      for (const spec of ACT4_GUILT_MIRRORS_2D) {
        const mShadow = this.add.ellipse(spec.x, spec.y, 44, 8, 0x000000, 0.45).setDepth(spec.y - 3);
        const mirrorSpr = this.normalizeSprite(
          this.add.sprite(spec.x, spec.y, 'prop_illusion_mirror', 0),
          64,
          112,
          0.5,
          0.964286
        ).setDepth(spec.y - 1);
        if (this.anims.exists('illusion_mirror_idle')) {
          mirrorSpr.play('illusion_mirror_idle');
        }
        const label = this.add.text(spec.x, spec.y - 110, `✦ ESPEJO ${spec.index}/3`, {
          fontFamily: 'Cinzel, monospace',
          fontSize: '7px',
          color: '#f3d9ff',
          backgroundColor: 'rgba(18, 10, 28, 0.85)',
          padding: { x: 3, y: 1 }
        }).setOrigin(0.5).setDepth(spec.y + 1);
        this.guiltMirrors2D.push({ spec, sprite: mirrorSpr, label, shattered: false });
        this.scenarioProps.push(mShadow, mirrorSpr, label);
      }

      this.narcoticBraziers2D = [];
      this.destroyedBraziers2DCount = 0;
      const brazierCoords = [
        { x: 230, y: 234 },
        { x: 375, y: 274 },
        { x: 495, y: 234 }
      ];
      brazierCoords.forEach(bc => {
        const brazierKey = this.textures.exists('prop_narcotic_brazier_gold')
          ? 'prop_narcotic_brazier_gold'
          : 'prop_soul_brazier';
        if (this.textures.exists(brazierKey)) {
          const bShadow = this.add.ellipse(bc.x, bc.y, 26, 6, 0x000000, 0.45).setDepth(bc.y - 2);
          const bSpr = this.normalizeSprite(this.add.sprite(bc.x, bc.y, brazierKey, 0), 40, 56, 0.5, 0.928571)
            .setDepth(bc.y - 1);
          if (this.anims.exists('narcotic_brazier_idle')) {
            bSpr.play('narcotic_brazier_idle');
          } else if (this.anims.exists(brazierKey)) {
            bSpr.play(brazierKey);
          }
          spawnAdditiveHalo(bc.x, bc.y - 34, 72, 68, 0xffcc44, 0.16, 0.28, bc.y + 3, 740);
          this.narcoticBraziers2D.push({ sprite: bSpr, x: bc.x, y: bc.y, destroyed: false });
          this.scenarioProps.push(bShadow, bSpr);
        }
      });

      // Trono Astral de Rex Malphas sobre el estrado imperial derecho de bg_londinium.png
      addProp('prop_astral_throne', 1055, 214, 128, 128, true);
      addProp('prop_parish_crate', 210, 270, 28, 28, false);
      addProp('prop_barrel', 540, 274, 30, 44, false);
      addProp('prop_soul_brazier', 715, 218, 32, 46, true);
    } else if (scenarioIndex === 6) {
      // Epílogo Jugable (Cap. XX): Oakhaven al Primer Amanecer + Flores Blancas del Alba + Arco Dorado
      const dawnHillLabel = this.add.text(335, 134, '❖ COLINA DEL VIEJO ROBLE · EL PRIMER AMANECER ❖', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: '#fff4bd',
        backgroundColor: 'rgba(38, 28, 18, 0.80)',
        padding: { x: 5, y: 1 }
      }).setOrigin(0.5).setDepth(186);
      this.scenarioProps.push(dawnHillLabel);

      // Racimos animados de flores blancas del alba (`prop_dawn_white_flowers`) rodeando la Colina del Viejo Roble
      const flowerSpots = [
        { x: 245, y: 196 },
        { x: 286, y: 192 },
        { x: 332, y: 189 },
        { x: 378, y: 193 },
        { x: 416, y: 198 },
        { x: 268, y: 207 },
        { x: 318, y: 210 },
        { x: 368, y: 208 }
      ];
      flowerSpots.forEach((fs, idx) => {
        if (this.textures.exists('prop_dawn_white_flowers')) {
          const fl = this.normalizeSprite(
            this.add.sprite(fs.x, fs.y, 'prop_dawn_white_flowers', idx % 4),
            48,
            32,
            0.5,
            0.875
          ).setDepth(fs.y - 2);
          if (this.anims.exists('prop_dawn_white_flowers')) {
            fl.play('prop_dawn_white_flowers');
          }
          this.scenarioProps.push(fl);
        }
      });

      addProp('prop_street_lamp', 75, 212, 32, 92, true);
      addProp('prop_sanctuary_cross', 128, 216, 46, 76, true);
      addProp('prop_elowen_cauldron', 202, 218, 64, 64, true);
      addProp('prop_street_lamp', 455, 212, 32, 92, true);
      addProp('prop_street_lamp', 760, 212, 32, 92, true);
      // Arco gótico dorado con hiedra y luz solar en el portal de créditos finales
      addProp('prop_golden_dawn_arch', 1015, 246, 96, 128, true);
    } else {
      // Act V: Catedral Invertida — Altar de la Comunión (Alba Gris) + Altar de las Hermanas
      addProp('prop_communion_altar_dawn', 160, 222, 96, 96, true);
      addProp('prop_celtic_gravestone', 285, 264, 30, 46, false);
      addProp('prop_celtic_gravestone', 465, 274, 30, 46, false);
      addProp('prop_soul_brazier', 320, 218, 32, 46, true);
      addProp('prop_soul_brazier', 495, 218, 32, 46, true);
      addProp('prop_soul_brazier', 885, 218, 32, 46, true);
      addProp('prop_sister_altar', 1045, 222, 96, 96, true);
    }
  }

  /**
   * Transitions an Act IV Golden Narcotic Brazier into its persistent `destroyed` state (frame 3)
   * without popping it out of existence, while granting +15% damage bonus against Rex Malphas.
   */
  private destroyNarcoticBrazier2D(
    brazier: { sprite: Phaser.GameObjects.Sprite; x: number; y: number; destroyed: boolean },
    announceBalloon: boolean
  ): void {
    if (brazier.destroyed) return;
    brazier.destroyed = true;
    this.destroyedBraziers2DCount = Math.min(3, this.destroyedBraziers2DCount + 1);
    this.spawnAnimatedVfx(brazier.x, brazier.y - 24, 'fx_pyre_explosion', 0.9, false);
    this.audio.playCombatHit(true);
    if (brazier.sprite.active) {
      brazier.sprite.stop();
      if (brazier.sprite.texture.key === 'prop_narcotic_brazier_gold') {
        brazier.sprite.setFrame(3);
      } else {
        brazier.sprite.destroy();
      }
    }
    this.spawnDamageNumber(brazier.x, brazier.y - 42, `🌿 BRASERO ${this.destroyedBraziers2DCount}/3`, true, '#ffd700');
    if (announceBalloon) {
      this.triggerShalemBalloon(
        `Ciudadano Despierto: «¡El humo dorado se disipa! ¡Rex Malphas recibe +${this.destroyedBraziers2DCount * 15}% daño!»`,
        3800
      );
    }
  }

  /**
   * Updates 2D Crypt/Belltower Spike Traps (`prop_spike_trap`):
   * - Frame 0 (`inactive` / `cooldown`): safe, ZERO damage.
   * - Frame 1 (`warning`): 420ms telegraph spark before deployment.
   * - Frames 2..3 (`deployed`): deals 12 damage once if player stands over spikes without dodging/invulnerability.
   */
  private updateSpikeTraps2D(delta: number): void {
    if (this.spikeTraps2D.length === 0 || this.isTransitioningAct) return;
    const px = this.playerSprite.x;
    const py = this.playerSprite.y;

    for (const trap of this.spikeTraps2D) {
      if (!trap.sprite.active) continue;
      const dist = Math.hypot(px - trap.x, (py - trap.y) * 1.45);

      if (trap.state === 'inactive') {
        if (dist <= 32 && !this.isActCleared) {
          trap.state = 'warning';
          trap.timerMs = 420;
          trap.hitThisCycle = false;
          trap.sprite.stop();
          trap.sprite.setFrame(1);
          this.audio.playSfx('warning');
        }
      } else if (trap.state === 'warning') {
        trap.timerMs -= delta;
        if (trap.timerMs <= 0) {
          trap.state = 'deployed';
          trap.timerMs = 560;
          if (this.anims.exists('prop_spike_trap')) {
            trap.sprite.play('prop_spike_trap');
          } else {
            trap.sprite.setFrame(3);
          }
          this.audio.playSpikeTrap?.();
        }
      } else if (trap.state === 'deployed') {
        trap.timerMs -= delta;
        if (
          !trap.hitThisCycle &&
          dist <= 30 &&
          !this.isInvulnerable &&
          this.postHitInvulnTimer <= 0 &&
          this.player.state !== CharacterState.DODGING &&
          !this.isActCleared
        ) {
          trap.hitThisCycle = true;
          this.postHitInvulnTimer = 450;
          this.player.takeHit(12, true);
          this.audio.playCombatHit(false);
          this.spawnDamageNumber(px, py - 44, '✦ -12 ESTACAS', false, '#ff5566');
        }
        if (trap.timerMs <= 0) {
          trap.state = 'cooldown';
          trap.timerMs = 2200;
          trap.sprite.stop();
          trap.sprite.setFrame(0);
        }
      } else if (trap.state === 'cooldown') {
        trap.timerMs -= delta;
        if (trap.timerMs <= 0) {
          trap.state = 'inactive';
          trap.timerMs = 0;
          trap.sprite.setFrame(0);
        }
      }
    }
  }

  private createBossMarker(bossName: string, x: number, y: number): void {
    if (this.bossMarker) {
      this.bossMarker.destroy();
      this.bossMarker = undefined;
    }
    if (this.bossMarkerTween) {
      this.bossMarkerTween.stop();
      this.bossMarkerTween = undefined;
    }

    const markerHeadOff =
      bossName === 'Astaroth'
        ? 144
        : bossName === 'Rex Malphas'
          ? 110
          : 95;
    const clampedX = clampWorldX2D(x, 88);
    this.bossMarker = this.add.text(clampedX, y - markerHeadOff, `▼ JEFE: ${bossName.toUpperCase()} ▼`, {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ff5555',
      stroke: '#000000',
      strokeThickness: 3,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(340);

    this.bossMarkerTween = this.tweens.add({
      targets: this.bossMarker,
      y: y - (markerHeadOff + 7),
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  private updateDroppedWeapons(): void {
    const dropped = this.player.disarmManager.getDroppedWeapons();

    // Clean up collected items
    for (const [id, container] of this.droppedWeaponSprites.entries()) {
      if (!dropped.some(d => d.id === id)) {
        container.destroy();
        this.droppedWeaponSprites.delete(id);
      }
    }

    // Add new dropped items at exact domain coordinates
    for (const item of dropped) {
      if (!this.droppedWeaponSprites.has(item.id)) {
        const dropX = clampWorldX2D(item.position.x, 45);
        const dropY = clampWorldY2D(item.position.y);
        item.position = new Vector2(dropX, dropY);
        const c = this.add.container(dropX, dropY).setDepth(dropY);
        const preferredDropIcon = resolveWeaponIconKey2D(item.weapon.id);
        const dropIconKey = this.textures.exists(preferredDropIcon) ? preferredDropIcon : 'icon_sword';
        const icon = this.add.image(0, 0, dropIconKey).setDisplaySize(22, 22);
        let labelOffsetY = -18;
        for (const [, existingContainer] of this.droppedWeaponSprites.entries()) {
          if (Math.abs(existingContainer.x - dropX) < 44 && Math.abs(existingContainer.y - dropY) < 22) {
            labelOffsetY -= 12;
          }
        }
        const text = this.add.text(0, labelOffsetY, '[E] RECOGER', {
          fontFamily: 'monospace',
          fontSize: '9px',
          color: '#ffd700',
          backgroundColor: 'rgba(0,0,0,0.85)',
          padding: { x: 3, y: 1 }
        }).setOrigin(0.5);

        c.add([icon, text]);
        this.droppedWeaponSprites.set(item.id, c);
      }
    }
  }

  public loadScenario(scenarioIndex: number): void {
    this.clearActExit();
    this.currentScenario = scenarioIndex;
    this.storyProgress.setAct(scenarioIndex);
    this.hasTalkedToElowen = false; // Reset per-scenario Elowen interaction
    this.saveCheckpoint();

    // Clear existing enemies, shadows, health bars & boss; refill healing balms per Act
    this.maidenBalmsCount = this.maxMaidenBalms;
    this.postHitInvulnTimer = 0;
    this.enemies.forEach(e => {
      this.enemySprites.get(e.id)?.destroy();
      this.enemyShadows.get(e.id)?.destroy();
      this.destroyEnemyHealthBar(e.id);
    });
    this.enemies = [];
    this.enemySprites.clear();
    this.enemyShadows.clear();
    this.enemyHpBars.clear();

    this.bossSprite?.destroy();
    this.bossSprite = undefined;
    this.bossShadow?.destroy();
    this.bossShadow = undefined;

    if (this.bossMarker) {
      this.bossMarker.destroy();
      this.bossMarker = undefined;
    }
    if (this.bossMarkerTween) {
      this.bossMarkerTween.stop();
      this.bossMarkerTween = undefined;
    }

    // Clear Elowen if moving to another scenario
    if (this.elowenSprite) {
      this.elowenSprite.destroy();
      this.elowenSprite = undefined;
      this.elowenShadow?.destroy();
      this.elowenShadow = undefined;
      this.elowenBadge?.destroy();
      this.elowenBadge = undefined;
    }

    // Clear Padre Cedric
    if (this.cedricSprite) {
      this.cedricSprite.destroy();
      this.cedricSprite = undefined;
      this.cedricShadow?.destroy();
      this.cedricShadow = undefined;
    }

    // Clear Dropped Censer
    if (this.droppedCenserSprite) {
      this.droppedCenserSprite.destroy();
      this.droppedCenserSprite = undefined;
      this.droppedCenserShadow?.destroy();
      this.droppedCenserShadow = undefined;
      this.droppedCenserMarker?.destroy();
      this.droppedCenserMarker = undefined;
      this.droppedCenserTween?.stop();
      this.droppedCenserTween = undefined;
    }

    this.closeGameOverModal();
    this.isGameOverModalOpen = false;
    this.gameOverContainer = undefined;
    this.isDilemmaModalOpen2D = false;
    this.isEclipseEndingView2D = false;
    this.dilemmaModalContainer = undefined;
    this.guiltMirrors2D = [];
    this.barnSlabSprite2D = undefined;
    this.barnSlabLabel2D = undefined;
    this.spikeTraps2D = [];
    this.activeMirrorIndex2D = undefined;
    this.comboChain2D.reset();
    this.perfectDodge2D.reset();
    this.destructibleProps2D = [];
    this.weatherEmitter2D?.destroy();
    this.weatherEmitter2D = undefined;
    this.parallaxElements2D.forEach(el => el.destroy());
    this.parallaxElements2D = [];
    if (this.initialScenario === 1 && this.activeSubZone2D === 'none' && !this.returnFromSubZoneX2D) {
      this.canonEvents2D.resetAll();
    }
    this.lastGuardPressTime = 0;
    this.bgImage?.clearTint();

    // Clear Phase 2 & 3 dynamic 2D allies, narcotic braziers, Shalem Lion & First Dawn overlay
    this.martinSprite?.destroy();
    this.martinSprite = undefined;
    this.tobiasSprite?.destroy();
    this.tobiasSprite = undefined;
    this.bridgeAlliesAttackTimer2D = 0;
    this.martinAttackAnimLockMs2D = 0;
    this.narcoticBraziers2D = [];
    this.destroyedBraziers2DCount = 0;
    this.isShalemLion2DActive = false;
    this.shalemLion2DTimer = 0;
    this.shalemLionActionLockMs2D = 0;
    this.bossSpecialAnimLockMs2D = 0;
    this.bossAlternateStrikeToggle2D = false;
    this.khaterineEchoCooldownMs2D = 0;
    this.heroActionAnimLockMs2D = 0;
    this.dawnBirthSprite2D?.destroy();
    this.dawnBirthSprite2D = undefined;
    this.firstDawnOverlay2D?.destroy();
    this.firstDawnOverlay2D = undefined;
    this.bossMechanics2D.resetForAct(scenarioIndex);
    this.clearUniqueBossHazards2D();
    if (this.shalemSprite) {
      this.shalemSprite.clearTint();
      if (this.textures.exists('shalem_sit_idle')) {
        this.shalemSprite.setTexture('shalem_sit_idle', 0);
      }
      this.normalizeSprite(this.shalemSprite, 32, 32, 0.5, 0.95);
    }
    this.hasAlbaGrisAwakened = false;

    // Populate official visual pack props + dynamic additive lighting halos for this scenario
    this.spawnScenarioProps(scenarioIndex);
    this.configureParallaxAndWeather2D(scenarioIndex);

    const introLines = this.dialogues.getScenarioIntro(this.currentScenario);

    if (scenarioIndex === 1 && this.activeSubZone2D !== 'none') {
      this.setupAct1SubZoneScenario2D(this.activeSubZone2D);
    } else if (scenarioIndex === 1) {
      // Oakhaven (4 Sub-Sectors: Atrio -> Colina del Viejo Roble -> Gran Pira -> Cementerio y Criptas)
      this.bgImage.setTexture('bg_oakhaven').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
      this.audio.playBgm('bgm_oakhaven_night');
      this.emberParticles.setPosition(565, 224);
      this.emberParticles.start();

      // Spawn Elowen NPC atop the elevated Colina del Viejo Roble (Chapter II: El Pájaro de Madera)
      this.elowenShadow = this.add.ellipse(325, 196, 24, 7, 0x000000, 0.45).setDepth(195);
      this.elowenSprite = this.normalizeSprite(this.add.sprite(325, 196, 'elowen_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(196).setFlipX(true);
      this.playAnimSafe(this.elowenSprite, 'elowen_idle');

      // Spawn Padre Cedric NPC holding lantern in the Parish Atrium (Chapter I: El Peso de la Ceniza)
      this.cedricShadow = this.add.ellipse(160, 224, 24, 7, 0x000000, 0.45).setDepth(223);
      this.cedricSprite = this.normalizeSprite(this.add.sprite(160, 224, 'cedric_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(224).setFlipX(true);
      this.playAnimSafe(this.cedricSprite, 'cedric_idle');

      if (this.returnFromSubZoneX2D !== undefined) {
        const rx = clampWorldX2D(this.returnFromSubZoneX2D);
        const ry = 246;
        this.playerSprite.setPosition(rx, ry);
        this.player.position = new Vector2(rx, ry);
        this.playerShadow.setPosition(rx, ry);
        this.allySprite.setPosition(clampWorldX2D(rx - 36), 252);
        this.allyChar.position = new Vector2(clampWorldX2D(rx - 36), 252);
        this.allyShadow.setPosition(clampWorldX2D(rx - 36), 252);
        this.shalemSprite.setPosition(clampWorldX2D(rx - 18), 258);
        this.shalemShadow.setPosition(clampWorldX2D(rx - 18), 258);
        this.returnFromSubZoneX2D = undefined;

        if (this.act1MorwennaClearedBeforeSubZone2D) {
          this.isActCleared = true;
          const portalX = WORLD_2D.MAX_X - 45;
          this.exitPortalZone = this.add.ellipse(portalX, 250, 48, 16, 0xb8923b, 0.55).setDepth(220);
          this.exitPortalMarker = this.add.text(portalX, 205, '▶ AL CAMPANARIO ▶\n[E] o Avanza para partir', {
            fontFamily: 'Cinzel, monospace',
            fontSize: '8px',
            color: '#ffd700',
            backgroundColor: '#160b26',
            padding: { x: 6, y: 4 },
            align: 'center',
            fontStyle: 'bold'
          }).setOrigin(0.5).setDepth(340);
          this.triggerShalemBalloon('Shalem: «De vuelta en el cementerio de Oakhaven con las bendiciones del Sauce. El camino al Campanario aguarda al este.»', 4500);
        } else {
          this.spawnAct1RealEnemies();
          this.triggerShalemBalloon('Shalem: «De vuelta en Oakhaven... y con acero purificado. Ahora ajustemos cuentas con Madre Morwenna.»', 4500);
        }
      } else if (this.shouldPlayOakhavenTraining) {
        this.startOakhavenTraining();
      } else {
        this.spawnAct1RealEnemies();
        const introText = introLines[0] ? `${introLines[0].speaker}: ${introLines[0].text}` : "Shalem: «Acto I: Oakhaven»";
        this.triggerShalemBalloon(introText, 4500);
      }
    } else if (scenarioIndex === 2) {
      // El Campanario y Granero del Sur (Caps VII-IX)
      this.bgImage.setTexture('bg_belltower').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
      this.audio.playBgm('bgm_belltower_crucible');
      this.emberParticles.stop();

      // Spawn Elowen NPC in Belltower Salt Cell terrace
      this.elowenShadow = this.add.ellipse(220, 196, 24, 7, 0x000000, 0.45).setDepth(195);
      this.elowenSprite = this.normalizeSprite(this.add.sprite(220, 196, 'elowen_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(196).setFlipX(true);
      this.playAnimSafe(this.elowenSprite, 'elowen_pray');

      // Spawn Inquisitor Torre (Cultist) & Acechador de Raíces del Sauce Negro (Root Prowler 96x64) facing LEFT
      const e1 = Enemy.createInquisitorTorre('corista_1', new Vector2(390, 255));
      const e2 = Enemy.createRootProwler('root_prowler_1', new Vector2(465, 282));
      this.enemies.push(e1, e2);

      const sc1 = computeDepthScale2D(255);
      const sc2 = computeDepthScale2D(282);
      const s1 = this.add.ellipse(390, 255, 24, 7, 0x000000, 0.45).setDepth(254).setScale(sc1);
      const s2 = this.add.ellipse(465, 282, 34, 9, 0x000000, 0.48).setDepth(281).setScale(sc2);
      this.enemyShadows.set(e1.id, s1);
      this.enemyShadows.set(e2.id, s2);

      const sp1 = this.normalizeSprite(this.add.sprite(e1.position.x, e1.position.y, 'cultist_patrol', 0), 52, 52, 0.5, 0.9)
        .setDepth(255).setScale(sc1, sc1).setFlipX(true);
      this.playAnimSafe(sp1, 'cultist_patrol');
      this.enemySprites.set(e1.id, sp1);

      const prowlerTex = this.textures.exists('root_prowler_patrol') ? 'root_prowler_patrol' : 'hound_patrol';
      const sp2 = this.normalizeSprite(this.add.sprite(e2.position.x, e2.position.y, prowlerTex, 0), 96, 64, 0.5, 0.9375)
        .setDepth(282).setScale(sc2, sc2).setFlipX(true);
      this.playAnimSafe(sp2, prowlerTex);
      this.enemySprites.set(e2.id, sp2);

      // Boss Guardián del Crisol (native 112x112 bronze foundry colossus pixel-art sheet)
      this.currentBoss = Boss.createGuardianCrisol();
      this.currentBoss.position = new Vector2(535, 260);
      this.bossShadow = this.add.ellipse(535, 260, 42, 11, 0x000000, 0.55).setDepth(259);
      const crucibleTex = this.textures.exists('crucible_guardian_idle') ? 'crucible_guardian_idle' : 'crucible_guardian_2d';
      this.bossSprite = this.normalizeSprite(this.add.sprite(535, 260, crucibleTex, 0), 112, 112, 0.5, 0.946429)
        .setDepth(260).setFlipX(true);
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey('guardian_crisol', 'idle'));
      this.createBossMarker('Guardián del Crisol', 535, 260);

      const introText = introLines[0] ? `${introLines[0].speaker}: ${introLines[0].text}` : "Shalem: «Acto II: El Campanario y Granero»";
      this.triggerShalemBalloon(introText, 4500);
    } else if (scenarioIndex === 3) {
      // El Gran Puente de Piedra y Camino de los Herejes (Caps X-XIII)
      this.bgImage.setTexture('bg_bridge').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
      this.audio.playBgm('bgm_great_stone_bridge');
      this.emberParticles.stop();

      // Spawn Elowen NPC escorting refugees
      this.elowenShadow = this.add.ellipse(170, 255, 24, 7, 0x000000, 0.45).setDepth(254);
      this.elowenSprite = this.normalizeSprite(this.add.sprite(170, 255, 'elowen_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(255).setFlipX(true);
      this.playAnimSafe(this.elowenSprite, 'elowen_idle');

      // Spawn Sun Paladin (64x64) & Hollow Inquisitor (96x96)
      const g1 = Enemy.createGoldenGuard('guard_bridge_1', new Vector2(380, 255));
      const k1 = Enemy.createHollowInquisitor('inquisitor_bridge_1', new Vector2(450, 280));
      this.enemies.push(g1, k1);

      const sc1 = computeDepthScale2D(255);
      const sc2 = computeDepthScale2D(280);
      const s1 = this.add.ellipse(380, 255, 26, 7, 0x000000, 0.45).setDepth(254).setScale(sc1);
      const s2 = this.add.ellipse(450, 280, 32, 9, 0x000000, 0.48).setDepth(279).setScale(sc2);
      this.enemyShadows.set(g1.id, s1);
      this.enemyShadows.set(k1.id, s2);

      const paladinTex = this.textures.exists('sun_paladin_patrol') ? 'sun_paladin_patrol' : 'zealot_patrol';
      const sp1 = this.normalizeSprite(this.add.sprite(g1.position.x, g1.position.y, paladinTex, 0), 64, 64, 0.5, 0.9375)
        .setDepth(255).setScale(sc1, sc1).setFlipX(true);
      this.playAnimSafe(sp1, paladinTex);
      this.enemySprites.set(g1.id, sp1);

      const inquisitorTex = this.textures.exists('inquisitor_walk') ? 'inquisitor_walk' : 'skeleton_patrol';
      const sp2 = this.normalizeSprite(this.add.sprite(k1.position.x, k1.position.y, inquisitorTex, 0), 96, 96, 0.5, 0.958333)
        .setDepth(280).setScale(sc2, sc2).setFlipX(true);
      this.playAnimSafe(sp2, inquisitorTex);
      this.enemySprites.set(k1.id, sp2);

      // Boss Capitán Áureo Vane (native 96x96 golden paladin & tower-shield pixel-art sheet)
      this.currentBoss = Boss.createCapitanAureo();
      this.currentBoss.position = new Vector2(535, 260);
      this.bossShadow = this.add.ellipse(535, 260, 38, 10, 0x000000, 0.55).setDepth(259);
      const vaneTex = this.textures.exists('captain_vane_guard_idle') ? 'captain_vane_guard_idle' : 'captain_vane_2d';
      this.bossSprite = this.normalizeSprite(this.add.sprite(535, 260, vaneTex, 0), 96, 96, 0.5, 0.947917)
        .setDepth(260).setFlipX(true);
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey('capitan_aureo', 'idle'));
      this.createBossMarker('Capitán Áureo Vane', 535, 260);

      const introText = introLines[0] ? `${introLines[0].speaker}: ${introLines[0].text}` : "Shalem: «Acto III: El Gran Puente de Piedra»";
      this.triggerShalemBalloon(introText, 4500);
    } else if (scenarioIndex === 4) {
      // Londinium — La Ciudadela Dorada (Caps XIV-XVII)
      this.bgImage.setTexture('bg_londinium').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
      this.audio.playBgm('bgm_londinium_city');
      this.emberParticles.stop();

      // Spawn Golden Sun Paladin Guards in 2.5D
      const g1 = Enemy.createGoldenGuard('guard_1', new Vector2(400, 255));
      this.enemies.push(g1);
      const sc1 = computeDepthScale2D(255);
      const s1 = this.add.ellipse(400, 255, 26, 7, 0x000000, 0.45).setDepth(254).setScale(sc1);
      this.enemyShadows.set(g1.id, s1);
      const paladinTex4 = this.textures.exists('sun_paladin_patrol') ? 'sun_paladin_patrol' : 'zealot_patrol';
      const sp1 = this.normalizeSprite(this.add.sprite(g1.position.x, g1.position.y, paladinTex4, 0), 64, 64, 0.5, 0.9375)
        .setDepth(255).setScale(sc1, sc1).setFlipX(true);
      this.playAnimSafe(sp1, paladinTex4);
      this.enemySprites.set(g1.id, sp1);

      // Boss Rex Malphas (native 112x112 King Alaric + rotating Astral Clock Halo)
      this.currentBoss = Boss.createRexMalphas();
      this.currentBoss.position = new Vector2(545, 260);
      this.bossShadow = this.add.ellipse(545, 260, 40, 10, 0x000000, 0.55).setDepth(259);
      const malphasTex = this.textures.exists('malphas_astral_idle') ? 'malphas_astral_idle' : 'rex_malphas_2d';
      this.bossSprite = this.normalizeSprite(this.add.sprite(545, 260, malphasTex, 0), 112, 112, 0.5, 0.928571)
        .setDepth(260).setFlipX(true);
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey('rex_malphas', 'idle'));
      this.createBossMarker('Rex Malphas', 545, 260);

      const introText = introLines[0] ? `${introLines[0].speaker}: ${introLines[0].text}` : "Shalem: «Acto IV: Londinium»";
      this.triggerShalemBalloon(introText, 4500);

      // Spawn Elowen NPC — imprisoned near the dungeon gate in Londinium
      this.elowenShadow = this.add.ellipse(185, 268, 22, 6, 0x000000, 0.4).setDepth(267);
      this.elowenSprite = this.normalizeSprite(this.add.sprite(185, 268, 'elowen_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(268).setFlipX(true).setTint(0xc8b8e8);
      this.playAnimSafe(this.elowenSprite, 'elowen_pray');
    } else if (scenarioIndex === 6) {
      // Epílogo Jugable: El Primer Amanecer sobre Oakhaven y la Colina del Viejo Roble (Cap. XX)
      this.canonEvents2D.enterFirstDawnEpilogue();
      this.bgImage.setTexture('bg_oakhaven_dawn').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
      this.audio.playBgm('bgm_first_dawn_epilogue');
      this.audio.playCosmicChime();
      this.emberParticles.stop();
      this.currentBoss = undefined;
      this.isActCleared = true;
      this.isInvulnerable = true;

      // Full restoration in the dawn light
      this.player.heal(this.player.stats.maxHealth);
      this.allyChar.heal(this.allyChar.stats.maxHealth);
      this.player.stats.restorePosture(this.player.stats.maxPosture);

      // Position party near San Jude atrium looking toward Old Oak Hill
      this.playerSprite.setPosition(135, 248);
      this.player.position = new Vector2(135, 248);
      this.allySprite.setPosition(98, 254);
      this.allyChar.position = new Vector2(98, 254);
      this.shalemSprite.setPosition(118, 260).setTint(0xffeaa8);

      // Elowen in radiant morning dress (`elowen_dawn_idle` 48x48) atop Colina del Viejo Roble surrounded by 16 white dawn flowers
      const elowenDawnTex = this.textures.exists('elowen_dawn_idle') ? 'elowen_dawn_idle' : 'elowen_idle';
      this.elowenShadow = this.add.ellipse(325, 196, 24, 7, 0x000000, 0.35).setDepth(195);
      this.elowenSprite = this.normalizeSprite(this.add.sprite(325, 196, elowenDawnTex, 0), 54, 54, 0.5, 0.916667)
        .setDepth(196).setFlipX(true);
      this.playAnimSafe(this.elowenSprite, elowenDawnTex);

      // Padre Cedric's warm presence at San Jude's sunlit cross
      this.cedricShadow = this.add.ellipse(172, 224, 24, 7, 0x000000, 0.35).setDepth(223);
      this.cedricSprite = this.normalizeSprite(this.add.sprite(172, 224, 'cedric_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(224).setFlipX(true);
      this.playAnimSafe(this.cedricSprite, 'cedric_bless');

      // Radiant Golden Credits Arch in the eastern meadow (framed by prop_golden_dawn_arch)
      this.exitPortalZone = this.add.ellipse(1015, 248, 56, 18, 0xffdf7a, 0.52).setDepth(220);
      this.exitPortalMarker = this.add.text(1015, 112, '✦ CRÉDITOS FINALES ▶\n[E] o [ENTER] para culminar', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '8px',
        color: '#fff8cc',
        backgroundColor: 'rgba(42, 28, 12, 0.88)',
        padding: { x: 6, y: 4 },
        align: 'center',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(340);

      this.exitPortalTween = this.tweens.add({
        targets: [this.exitPortalMarker, this.exitPortalZone],
        scaleX: 1.06,
        scaleY: 1.06,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      this.triggerShalemBalloon(
        '🌅 EPÍLOGO JUGABLE — EL PRIMER AMANECER: «Sube a la Colina del Viejo Roble para hablar con Elowen [E] o pulsa [ENTER] cuando desees ver los créditos.»',
        7500
      );
    } else {
      // Catedral Invertida — El Sol del Abismo (Caps XVIII-XX)
      this.bgImage.setTexture('bg_cathedral').setDisplaySize(WORLD_2D.WIDTH, WORLD_2D.HEIGHT);
      this.audio.playBgm('bgm_cathedral_abyss');
      this.emberParticles.setPosition(755, 224);
      this.emberParticles.start();

      // Spawn Abyssal Shadow / Penitent Guardian
      const sh1 = Enemy.createAbyssalShadow('shadow_1', new Vector2(390, 255));
      this.enemies.push(sh1);
      const sc1 = computeDepthScale2D(255);
      const s1 = this.add.ellipse(390, 255, 24, 7, 0x000000, 0.45).setDepth(254).setScale(sc1);
      this.enemyShadows.set(sh1.id, s1);
      const sp1 = this.normalizeSprite(this.add.sprite(sh1.position.x, sh1.position.y, 'skeleton_patrol', 0), 64, 64, 0.5, 0.9)
        .setDepth(255).setScale(sc1, sc1).setFlipX(true);
      this.playAnimSafe(sp1, 'skeleton_patrol');
      this.enemySprites.set(sh1.id, sp1);

      // Boss Astaroth (native 160x160 6-Winged Obsidian Seraph with Eclipsed Black Sun Core)
      this.currentBoss = Boss.createAstaroth();
      this.currentBoss.position = new Vector2(545, 260);
      this.bossShadow = this.add.ellipse(545, 260, 56, 13, 0x000000, 0.62).setDepth(259);
      const astarothTex = this.textures.exists('astaroth_cosmic_idle') ? 'astaroth_cosmic_idle' : 'astaroth_titan_2d';
      this.bossSprite = this.normalizeSprite(this.add.sprite(545, 260, astarothTex, 0), 160, 160, 0.5, 0.925)
        .setDepth(260).setFlipX(true);
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey('astaroth', 'idle'));
      this.createBossMarker('Astaroth', 545, 260);

      this.tweens.add({
        targets: this.bossSprite,
        scaleX: 1.03,
        scaleY: 1.03,
        duration: 1600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });

      const introText = introLines[0] ? `${introLines[0].speaker}: ${introLines[0].text}` : "Shalem: «Acto V: La Catedral Invertida»";
      this.triggerShalemBalloon(introText, 4500);

      // Spawn Elowen NPC — offering her Gota de Luz Divina to forge Alba Gris
      this.elowenShadow = this.add.ellipse(150, 265, 22, 6, 0x000000, 0.35).setDepth(264);
      this.elowenSprite = this.normalizeSprite(this.add.sprite(150, 265, 'elowen_idle', 0), 54, 54, 0.5, 0.9)
        .setDepth(265).setFlipX(true).setAlpha(0.95);
      this.playAnimSafe(this.elowenSprite, 'elowen_speak');
    }
    this.update2DSectorCompass();
  }

  /**
   * Spawns multi-plane 2.5D parallax mist/sky layers & Act-specific weather particles
   * (night rain, furnace embers, river storm, golden Londinium incense, abyssal void flames, dawn blossom petals).
   */
  private configureParallaxAndWeather2D(scenarioIndex: number): void {
    this.weatherEmitter2D?.destroy();
    this.weatherEmitter2D = undefined;
    this.parallaxElements2D.forEach(el => el.destroy());
    this.parallaxElements2D = [];

    const isDawn = scenarioIndex === 6;

    // 1. Mid-Sky Drifting Parallax Mist Ribbon (scrollFactor 0.58 -> slower than world architecture)
    for (let i = 0; i < 6; i++) {
      const mx = 110 + i * 195;
      const my = 48 + (i % 3) * 24;
      const cloud = this.add.image(mx, my, 'particle_fog')
        .setDisplaySize(190, 44)
        .setTint(isDawn ? 0xffe6b3 : (scenarioIndex === 4 ? 0xd4a8ff : 0x8ea4cc))
        .setAlpha(isDawn ? 0.16 : 0.22)
        .setScrollFactor(0.58, 1)
        .setDepth(2);
      this.parallaxElements2D.push(cloud);
    }

    // 2. Foreground Parallax Ground Mist & Silhouette Framing Piers (scrollFactor 1.24 -> faster than player!)
    for (let i = 0; i < 5; i++) {
      const fx = 140 + i * 260;
      const fgMist = this.add.image(fx, 322, 'particle_fog')
        .setDisplaySize(240, 48)
        .setTint(isDawn ? 0xffdfa0 : (scenarioIndex === 5 ? 0x6b2899 : 0x4b5878))
        .setAlpha(isDawn ? 0.12 : 0.20)
        .setScrollFactor(1.24, 1)
        .setDepth(318);
      this.parallaxElements2D.push(fgMist);
    }

    // Subtle Elowen sacred halo in Act V & Playable Dawn Epilogue
    if ((scenarioIndex === 5 || scenarioIndex === 6) && this.textures.exists('fx_light_glow_soft')) {
      const ex = scenarioIndex === 6 ? 325 : 150;
      const ey = scenarioIndex === 6 ? 176 : 242;
      const eHalo = this.add.image(ex, ey, 'fx_light_glow_soft')
        .setDisplaySize(110, 110)
        .setTint(scenarioIndex === 6 ? 0xfff0b0 : 0xbbe8ff)
        .setAlpha(0.32)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(ey + 25);
      this.parallaxElements2D.push(eHalo);
    }

    // 3. Act-Specific Weather Particle Emitter spanning full 1180px panoramic width
    if ((scenarioIndex === 1 || scenarioIndex === 3) && this.textures.exists('particle_rain_streak')) {
      const isStorm = scenarioIndex === 3;
      this.weatherEmitter2D = this.add.particles(0, 0, 'particle_rain_streak', {
        x: { min: 0, max: WORLD_2D.WIDTH + 120 },
        y: -12,
        speedX: isStorm ? { min: -95, max: -65 } : { min: -48, max: -28 },
        speedY: isStorm ? { min: 250, max: 320 } : { min: 200, max: 260 },
        alpha: { start: isStorm ? 0.42 : 0.30, end: 0.05 },
        scale: { start: 1.0, end: 0.85 },
        lifespan: 1350,
        frequency: isStorm ? 28 : 45
      }).setDepth(316);
    } else if (scenarioIndex === 2) {
      this.weatherEmitter2D = this.add.particles(0, 0, 'particle_ember', {
        x: { min: 40, max: WORLD_2D.WIDTH - 40 },
        y: { min: 210, max: 320 },
        speedX: { min: -18, max: 22 },
        speedY: { min: -28, max: -62 },
        alpha: { start: 0.72, end: 0 },
        scale: { start: 0.9, end: 0.2 },
        lifespan: 2200,
        frequency: 95
      }).setDepth(316);
    } else if (scenarioIndex === 4 && this.textures.exists('particle_dawn_petal')) {
      this.weatherEmitter2D = this.add.particles(0, 0, 'particle_dawn_petal', {
        x: { min: 30, max: WORLD_2D.WIDTH - 30 },
        y: { min: 50, max: 300 },
        speedX: { min: -12, max: 16 },
        speedY: { min: -18, max: -6 },
        tint: 0xffd45e,
        alpha: { start: 0.65, end: 0 },
        scale: { start: 0.85, end: 0.25 },
        lifespan: 3000,
        frequency: 110
      }).setDepth(316);
    } else if (scenarioIndex === 5 && this.textures.exists('particle_dark_flame')) {
      this.weatherEmitter2D = this.add.particles(0, 0, 'particle_dark_flame', {
        x: { min: 30, max: WORLD_2D.WIDTH - 30 },
        y: { min: 220, max: 335 },
        speedX: { min: -14, max: 14 },
        speedY: { min: -35, max: -75 },
        alpha: { start: 0.68, end: 0 },
        scale: { start: 0.95, end: 0.2 },
        lifespan: 2400,
        frequency: 85
      }).setDepth(316);
    } else if (scenarioIndex === 6 && this.textures.exists('particle_dawn_petal')) {
      this.weatherEmitter2D = this.add.particles(0, 0, 'particle_dawn_petal', {
        x: { min: 0, max: WORLD_2D.WIDTH },
        y: { min: 15, max: 185 },
        speedX: { min: 18, max: 42 },
        speedY: { min: 16, max: 36 },
        alpha: { start: 0.9, end: 0.1 },
        scale: { start: 1.0, end: 0.45 },
        rotate: { min: 0, max: 180 },
        lifespan: 3600,
        frequency: 95
      }).setDepth(316);
    }
  }

  /**
   * Resolves the full set of animations (idle, walk, attack, special, stun, death) for all 5 Act bosses,
   * using the 36 Block A multi-frame PNG sheets with procedural fallback if absent.
   */
  private resolveBoss2DAnimKey(
    bossId: string,
    kind: 'idle' | 'walk' | 'attack' | 'special' | 'stun' | 'death'
  ): string {
    if (bossId === 'madre_morwenna') {
      const isP2 = this.currentBoss?.phase === BossPhaseType.PHASE_2;
      if (kind === 'death') return 'morwenna_purified';
      if (kind === 'stun') return 'morwenna_stunned';
      if (kind === 'special') return isP2 ? 'morwenna_phase2_geysers_cast' : 'morwenna_cast_flame';
      if (kind === 'attack') return isP2 ? 'morwenna_phase2_whirlwind' : 'morwenna_swing_crucible';
      return isP2 ? 'morwenna_phase2_idle' : 'morwenna_levitate_idle';
    }
    if (bossId === 'guardian_crisol') {
      if (kind === 'death') {
        return this.anims.exists('crucible_guardian_death') ? 'crucible_guardian_death' : 'crucible_guardian_2d_idle';
      }
      if (kind === 'stun') {
        return this.anims.exists('crucible_guardian_stun') ? 'crucible_guardian_stun' : 'crucible_guardian_2d_idle';
      }
      if (kind === 'special') {
        return this.anims.exists('crucible_guardian_slag_burst') ? 'crucible_guardian_slag_burst' : 'crucible_guardian_2d_attack';
      }
      if (kind === 'attack') {
        return this.anims.exists('crucible_guardian_hammer_slam') ? 'crucible_guardian_hammer_slam' : 'crucible_guardian_2d_attack';
      }
      if (kind === 'walk') {
        return this.anims.exists('crucible_guardian_walk') ? 'crucible_guardian_walk' : 'crucible_guardian_2d_idle';
      }
      return this.anims.exists('crucible_guardian_idle') ? 'crucible_guardian_idle' : 'crucible_guardian_2d_idle';
    }
    if (bossId === 'capitan_aureo') {
      if (kind === 'death') {
        return this.anims.exists('captain_vane_death') ? 'captain_vane_death' : 'captain_vane_2d_idle';
      }
      if (kind === 'stun') {
        return this.anims.exists('captain_vane_shield_break_stun') ? 'captain_vane_shield_break_stun' : 'captain_vane_2d_idle';
      }
      if (kind === 'special') {
        return this.anims.exists('captain_vane_shield_bash') ? 'captain_vane_shield_bash' : 'captain_vane_2d_attack';
      }
      if (kind === 'attack') {
        return this.anims.exists('captain_vane_verdict_slash') ? 'captain_vane_verdict_slash' : 'captain_vane_2d_attack';
      }
      if (kind === 'walk') {
        return this.anims.exists('captain_vane_march') ? 'captain_vane_march' : 'captain_vane_2d_idle';
      }
      return this.anims.exists('captain_vane_guard_idle') ? 'captain_vane_guard_idle' : 'captain_vane_2d_idle';
    }
    if (bossId === 'rex_malphas') {
      if (kind === 'death') {
        return this.anims.exists('malphas_death') ? 'malphas_death' : 'rex_malphas_2d_idle';
      }
      if (kind === 'stun') {
        return this.anims.exists('malphas_stun') ? 'malphas_stun' : 'rex_malphas_2d_idle';
      }
      if (kind === 'special') {
        return this.anims.exists('malphas_ley_del_deseo_warp') ? 'malphas_ley_del_deseo_warp' : 'rex_malphas_2d_attack';
      }
      if (kind === 'attack') {
        return this.anims.exists('malphas_solar_combo') ? 'malphas_solar_combo' : 'rex_malphas_2d_attack';
      }
      return this.anims.exists('malphas_astral_idle') ? 'malphas_astral_idle' : 'rex_malphas_2d_idle';
    }
    if (kind === 'death') {
      return this.anims.exists('astaroth_purified_collapse') ? 'astaroth_purified_collapse' : 'astaroth_titan_2d_idle';
    }
    if (kind === 'stun') {
      return this.anims.exists('astaroth_core_exposed_stun') ? 'astaroth_core_exposed_stun' : 'astaroth_titan_2d_idle';
    }
    if (kind === 'special') {
      return this.anims.exists('astaroth_meteor_storm') ? 'astaroth_meteor_storm' : 'astaroth_titan_2d_attack';
    }
    if (kind === 'attack') {
      return this.anims.exists('astaroth_black_sun_burst') ? 'astaroth_black_sun_burst' : 'astaroth_titan_2d_attack';
    }
    return this.anims.exists('astaroth_cosmic_idle') ? 'astaroth_cosmic_idle' : 'astaroth_titan_2d_idle';
  }

  private clearUniqueBossHazards2D(): void {
    for (const pool of this.activeSlagPools2D) {
      pool.ring.destroy();
      pool.core.destroy();
    }
    this.activeSlagPools2D = [];

    for (const decoy of this.activeMalphasDecoys2D) {
      decoy.clone.destroy();
      decoy.ring.destroy();
    }
    this.activeMalphasDecoys2D = [];
  }

  /**
   * Drives the 4 unique canonical 2D Boss Combat Mechanics for Acts II–V.
   */
  private updateUniqueBossMechanics2D(delta: number, aliveEnemies: number): void {
    if (!this.currentBoss || !this.bossSprite || this.currentBoss.health <= 0) return;

    const engaged = aliveEnemies === 0 || Math.hypot(this.playerSprite.x - this.bossSprite.x, this.playerSprite.y - this.bossSprite.y) < 190;
    const step = engaged
      ? this.bossMechanics2D.update(delta, this.currentBoss.id, true)
      : { triggerCrucibleSlagEruption: false, triggerMalphasAstralDecoy: false, vaneShieldRestoredNow: false };

    if (step.vaneShieldRestoredNow) {
      this.audio.playSfx('block');
      this.spawnDamageNumber(this.bossSprite.x, this.bossSprite.y - 68, '▸ ESCUDO DE TORRE ALZADO', false, '#ffd700');
    }

    // 1. Act II (`guardian_crisol`): Molten Bronze Slag Eruption + Exposed Chest Valve (`crucible_guardian_slag_burst`)
    if (step.triggerCrucibleSlagEruption && this.currentBoss.state !== 'STUNNED') {
      this.bossSpecialAnimLockMs2D = 700;
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey('guardian_crisol', 'special'), true);
      this.cameras.main.shake(160, 0.012);
      this.spawnDamageNumber(this.bossSprite.x, this.bossSprite.y - 70, '✦ ¡ESCORIA FUNDIDA · VÁLVULA ABIERTA!', true, '#ff8833');
      for (let i = 0; i < 2; i++) {
        const px = clampWorldX2D(this.playerSprite.x + (i === 0 ? -24 : 34), 48);
        const py = clampWorldY2D(this.playerSprite.y + (i === 0 ? -6 : 10), true);
        if (this.textures.exists('fx_slag_eruption')) {
          this.spawnAnimatedVfx(px, py, 'fx_slag_eruption', 1.0, false);
        }
        const ring = this.add.ellipse(px, py, 48, 16, 0x5c1a08, 0.75).setStrokeStyle(1.5, 0xff6611).setDepth(203);
        const core = this.add.ellipse(px, py, 30, 10, 0xff8822, 0.85).setDepth(203.5);
        this.activeSlagPools2D.push({ ring, core, x: px, y: py, remainingMs: 2800, tickTimerMs: 320 });
      }
    }

    for (let i = this.activeSlagPools2D.length - 1; i >= 0; i--) {
      const pool = this.activeSlagPools2D[i];
      pool.remainingMs -= delta;
      pool.tickTimerMs -= delta;
      if (pool.tickTimerMs <= 0) {
        pool.tickTimerMs = 650;
        const dist = Math.hypot(this.playerSprite.x - pool.x, this.playerSprite.y - pool.y);
        if (dist <= 26 && !this.isInvulnerable && this.player.state !== CharacterState.DODGING) {
          this.player.takeHit(8, true);
          this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 44, 8, false, '#ff6622');
        }
      }
      if (pool.remainingMs <= 0) {
        pool.ring.destroy();
        pool.core.destroy();
        this.activeSlagPools2D.splice(i, 1);
      }
    }

    // 2. Act IV (`rex_malphas`): Astral *Ley del Deseo* Warp (`malphas_ley_del_deseo_warp`) & Exploding Decoy Mirage
    if (step.triggerMalphasAstralDecoy && this.currentBoss.state !== 'STUNNED') {
      const oldX = this.bossSprite.x;
      const oldY = this.bossSprite.y;
      const newX = clampWorldX2D(this.playerSprite.x + (this.player.facingDirection > 0 ? 74 : -74), 60);
      const newY = clampWorldY2D(this.playerSprite.y);
      const warpTex = this.textures.exists('malphas_ley_del_deseo_warp') ? 'malphas_ley_del_deseo_warp' : this.bossSprite.texture.key;

      const clone = this.normalizeSprite(
        this.add.sprite(oldX, oldY, warpTex, 0),
        112,
        112,
        0.5,
        0.928571
      )
        .setAlpha(0.65)
        .setTint(0xdd88ff)
        .setFlipX(this.bossSprite.flipX)
        .setDepth(oldY);
      this.playAnimSafe(clone, this.resolveBoss2DAnimKey('rex_malphas', 'special'), true);
      const ring = this.add.circle(oldX, oldY - 12, 34, 0x9b30ff, 0.22)
        .setStrokeStyle(1.5, 0xffd700)
        .setDepth(oldY - 1);

      this.activeMalphasDecoys2D.push({ clone, ring, x: oldX, y: oldY, timerMs: 950 });

      this.bossSprite.setPosition(newX, newY).setDepth(newY);
      if (this.bossShadow) this.bossShadow.setPosition(newX, newY).setDepth(newY - 1);
      this.currentBoss.position = new Vector2(newX, newY);
      this.bossSpecialAnimLockMs2D = 540;
      this.playAnimSafe(this.bossSprite, this.resolveBoss2DAnimKey('rex_malphas', 'special'), true);
      if (this.textures.exists('fx_astral_time_warp')) {
        this.spawnAnimatedVfx(newX, newY - 36, 'fx_astral_time_warp', 0.95, false);
      }
      this.audio.playSfx('dodge');
      this.spawnDamageNumber(newX, newY - 68, '✦ ¡LEY DEL DESEO!', false, '#e099ff');
    }

    for (let i = this.activeMalphasDecoys2D.length - 1; i >= 0; i--) {
      const decoy = this.activeMalphasDecoys2D[i];
      decoy.timerMs -= delta;
      if (decoy.timerMs <= 0) {
        const shattered = this.canonEvents2D.getShatteredMirrorCount();
        const dmg = this.bossMechanics2D.computeMalphasDecoyDamage(shattered, 18);
        if (dmg <= 0) {
          this.spawnDamageNumber(decoy.x, decoy.y - 46, '✦ ¡ESPEJISMO DISIPADO!', false, '#a8ffda');
        } else {
          const warpBurstVfx = this.textures.exists('fx_astral_time_warp') ? 'fx_astral_time_warp' : 'fx_slash_abyss';
          this.spawnAnimatedVfx(decoy.x, decoy.y - 32, warpBurstVfx, 1.0, false);
          this.cameras.main.shake(120, 0.01);
          const d = Math.hypot(this.playerSprite.x - decoy.x, this.playerSprite.y - decoy.y);
          if (d <= 46 && !this.isInvulnerable && this.player.state !== CharacterState.DODGING) {
            this.player.takeHit(dmg, true);
            this.spawnDamageNumber(this.playerSprite.x, this.playerSprite.y - 48, dmg, true, '#d966ff');
          }
        }
        decoy.clone.destroy();
        decoy.ring.destroy();
        this.activeMalphasDecoys2D.splice(i, 1);
      }
    }

    // 3. Act V (`astaroth`): Eclipsed Black Sun Inward Gravitational Pull during Windup / Phase 2
    if (this.currentBoss.id === 'astaroth' && this.player.state !== CharacterState.DODGING) {
      const shouldPull =
        this.currentBoss.state === 'WINDUP' ||
        (this.currentBoss.phase === BossPhaseType.PHASE_2 && engaged);
      const pull = this.bossMechanics2D.computeAstarothGravityPull(
        this.playerSprite.x,
        this.playerSprite.y,
        this.bossSprite.x,
        this.bossSprite.y,
        delta,
        shouldPull
      );
      if (Math.abs(pull.pullDx) > 0.01 || Math.abs(pull.pullDy) > 0.01) {
        const nx = clampWorldX2D(this.playerSprite.x + pull.pullDx * (this.currentBoss.state === 'WINDUP' ? 1.0 : 0.45));
        const ny = clampWorldY2D(this.playerSprite.y + pull.pullDy * (this.currentBoss.state === 'WINDUP' ? 1.0 : 0.45));
        this.playerSprite.setPosition(nx, ny).setDepth(ny);
        this.playerShadow.setPosition(nx, ny).setDepth(ny - 1);
        this.player.position = new Vector2(nx, ny);
      }
    }
  }
}
