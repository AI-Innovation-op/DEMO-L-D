import Phaser from 'phaser';
import { ShalemUseCases } from '../../application/usecases/ShalemUseCases';
import { Character } from '../../domain/character/Character';
import { ShalemCompanion, ShalemMinigameState } from '../../domain/companion/ShalemCompanion';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import { resolveWeaponIconKey2D } from '../assets/VisualPackCatalog';
import { configureHDSceneCamera, drawGothicOrnamentFrame } from '../ui/CrispTextPipeline';

export class ShalemMinigameScene extends Phaser.Scene {
  private player!: Character;
  private shalem!: ShalemCompanion;
  private audio!: WebAudioSoundAdapter;
  private minigame!: ShalemMinigameState;
  private feedbackText?: Phaser.GameObjects.Text;
  private isRewardShown: boolean = false;
  private onWeaponUnlocked?: (weaponId: string) => void;

  constructor() {
    super('ShalemMinigameScene');
  }

  public init(data: {
    player: Character;
    shalem: ShalemCompanion;
    audio: WebAudioSoundAdapter;
    onWeaponUnlocked?: (weaponId: string) => void;
  }): void {
    this.player = data.player;
    this.shalem = data.shalem;
    this.audio = data.audio;
    this.onWeaponUnlocked = data.onWeaponUnlocked;
    this.isRewardShown = false;
    this.feedbackText = undefined;
    this.minigame = ShalemUseCases.getActiveMinigame(this.player, this.shalem);
  }

  public create(): void {
    configureHDSceneCamera(this);

    // Semi-transparent obsidian modal overlay
    this.add.rectangle(320, 180, 640, 360, 0x07050d, 0.92).setDepth(0);

    // Ornate Gothic Modal Box
    drawGothicOrnamentFrame(this, 50, 26, 540, 308, 1, {
      bgColor: 0x140d22,
      bgAlpha: 0.98,
      outerStroke: 0xd4af37
    });

    // Header Title
    this.add.text(320, 46, `✦ ${this.minigame.title.toUpperCase()} ✦`, {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '13px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2.5,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(3);

    this.add.rectangle(320, 60, 490, 1, 0x6b4c8f, 0.85).setDepth(2);

    // Shalem Portrait Medallion + Animated Cat Sprite
    this.add.rectangle(98, 96, 54, 54, 0x0a0612, 0.98)
      .setStrokeStyle(1.5, 0xd4af37)
      .setDepth(3);
    if (this.textures.exists('portrait_shalem')) {
      this.add.image(98, 96, 'portrait_shalem').setDisplaySize(48, 48).setDepth(4);
    }

    const shalemKey = this.textures.exists('shalem_sit_idle') ? 'shalem_sit_idle' : 'shalem_cat';
    const shalemAvatar = this.add.sprite(142, 108, shalemKey, 0)
      .setOrigin(0.5, 0.95)
      .setDisplaySize(38, 38)
      .setDepth(4);
    if (this.anims.exists('shalem_sit_idle')) {
      shalemAvatar.play('shalem_sit_idle');
    }

    // Shalem Dialogue Header
    this.add.text(170, 74, 'SHALEM — GRAN MARQUÉS DE LAS BRASAS', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setDepth(3);

    this.add.text(
      170,
      88,
      '«Tu experiencia ha despertado un destello del Abismo, mortal. Responde con sabiduría mi acertijo y forjaré para ti un acero digno de nuestra rebelión.»',
      {
        fontFamily: 'serif',
        fontSize: '9px',
        color: '#dfd3f2',
        fontStyle: 'italic',
        lineSpacing: 2,
        wordWrap: { width: 392 }
      }
    ).setDepth(3);

    // Question / Riddle Box
    let questionText = '';
    let options: string[] = [];

    if (this.minigame.type === 'TRIVIA' || this.minigame.type === 'RUNE_PUZZLE') {
      const trivia = this.minigame.data as { question: string; options: string[] };
      questionText = trivia.question;
      options = trivia.options;
    } else {
      questionText = 'Secuencia mística de runas: Selecciona el orden sagrado de la Profecía Original.';
      options = ['Pira → Abismo → Rayo → Alba', 'Alba → Pira → Rayo → Abismo'];
    }

    this.add.rectangle(320, 148, 492, 34, 0x1d1330, 0.95)
      .setStrokeStyle(1, 0x6f5194)
      .setDepth(2);

    this.add.text(320, 148, questionText, {
      fontFamily: 'serif',
      fontSize: '10.5px',
      color: '#ffffff',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: 472 }
    }).setOrigin(0.5).setDepth(3);

    // Option Buttons
    const startY = 184;
    options.forEach((opt, idx) => {
      const btnY = startY + idx * 27;
      const btn = this.add.rectangle(320, btnY, 476, 23, 0x261a38, 0.96)
        .setStrokeStyle(1, 0x5c447a)
        .setDepth(3)
        .setInteractive({ useHandCursor: true });

      const optText = this.add.text(320, btnY, `[${idx + 1}]  ${opt}`, {
        fontFamily: 'sans-serif',
        fontSize: '9.5px',
        color: '#ebe2f7'
      }).setOrigin(0.5).setDepth(4);

      btn.on('pointerover', () => {
        if (this.isRewardShown) return;
        btn.setFillStyle(0x412b61, 0.98).setStrokeStyle(1.5, 0xffd700);
        optText.setColor('#ffd700');
      });

      btn.on('pointerout', () => {
        btn.setFillStyle(0x261a38, 0.96).setStrokeStyle(1, 0x5c447a);
        optText.setColor('#ebe2f7');
      });

      btn.on('pointerdown', () => {
        if (!this.isRewardShown) {
          this.handleChoice(idx);
        }
      });
    });

    // Close button / instruction
    const closeBtn = this.add.text(320, 316, '[ESC] o Clic aquí para volver al combate', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#a99bc2'
    }).setOrigin(0.5).setDepth(4).setInteractive({ useHandCursor: true });

    closeBtn.on('pointerover', () => closeBtn.setColor('#ffd700'));
    closeBtn.on('pointerout', () => closeBtn.setColor('#a99bc2'));
    closeBtn.on('pointerdown', () => this.closeMinigame());

    this.input.keyboard?.on('keydown-ESC', () => this.closeMinigame());
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (this.isRewardShown) this.closeMinigame();
    });
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (this.isRewardShown) this.closeMinigame();
    });
    this.input.keyboard?.on('keydown-ONE', () => {
      if (!this.isRewardShown) this.handleChoice(0);
    });
    this.input.keyboard?.on('keydown-TWO', () => {
      if (!this.isRewardShown) this.handleChoice(1);
    });
    this.input.keyboard?.on('keydown-THREE', () => {
      if (!this.isRewardShown) this.handleChoice(2);
    });
    this.input.keyboard?.on('keydown-FOUR', () => {
      if (!this.isRewardShown) this.handleChoice(3);
    });
  }

  private handleChoice(index: number): void {
    const result = ShalemUseCases.solveMinigame(this.player, this.shalem, index);

    if (result.isCorrect) {
      this.isRewardShown = true;
      this.audio.playFinisherSound(true);
      this.cameras.main.flash(320, 255, 215, 0);

      const currentWeapon = this.player.disarmManager.getCurrentWeapon();
      this.onWeaponUnlocked?.(currentWeapon.id);

      // Dim backdrop over riddle options
      this.add.rectangle(320, 180, 640, 360, 0x05030a, 0.78).setDepth(18);

      // Ornate Reward Reliquary Modal
      drawGothicOrnamentFrame(this, 78, 66, 484, 228, 20, {
        bgColor: 0x150d26,
        bgAlpha: 0.99,
        outerStroke: 0xffd700
      });

      this.add.text(320, 92, '✦ ¡PACTO DEL MARQUÉS CUMPLIDO! ✦', {
        fontFamily: 'Cinzel, Georgia, serif',
        fontSize: '13.5px',
        color: '#ffd700',
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 2.5
      }).setOrigin(0.5).setDepth(22);

      // Weapon Icon Showcase Pedestal
      const iconKey = resolveWeaponIconKey2D(currentWeapon.id);
      this.add.rectangle(320, 138, 48, 48, 0x0b0714, 0.98)
        .setStrokeStyle(1.5, 0xffd700)
        .setDepth(22);

      if (this.textures.exists('fx_light_glow_soft')) {
        this.add.image(320, 138, 'fx_light_glow_soft')
          .setDisplaySize(76, 76)
          .setTint(0xffd700)
          .setAlpha(0.35)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(21.5);
      }

      if (this.textures.exists(iconKey)) {
        this.add.image(320, 138, iconKey).setDisplaySize(36, 36).setDepth(23);
      }

      this.add.text(320, 194, result.message, {
        fontFamily: 'serif',
        fontSize: '10px',
        color: '#f5edff',
        align: 'center',
        lineSpacing: 3,
        wordWrap: { width: 432 }
      }).setOrigin(0.5).setDepth(22);

      const resumeBtn = this.add.text(320, 260, '★ EMPUÑAR RECOMPENSA [ENTER / CLIC] ★', {
        fontFamily: 'Cinzel, monospace',
        fontSize: '9.5px',
        color: '#ffd700',
        backgroundColor: '#361f54',
        padding: { x: 12, y: 5 }
      }).setOrigin(0.5).setDepth(23).setInteractive({ useHandCursor: true });

      resumeBtn.on('pointerover', () => resumeBtn.setColor('#ffffff'));
      resumeBtn.on('pointerout', () => resumeBtn.setColor('#ffd700'));
      resumeBtn.on('pointerdown', () => this.closeMinigame());
    } else {
      this.audio.playCombatHit(true);
      this.cameras.main.shake(180, 0.014);
      if (this.feedbackText) {
        this.feedbackText.destroy();
      }
      this.feedbackText = this.add.text(320, 294, `✗ ${result.message}`, {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ff9ea8',
        backgroundColor: '#3a0e18',
        padding: { x: 8, y: 3 }
      }).setOrigin(0.5).setDepth(10);
    }
  }

  private closeMinigame(): void {
    this.scene.stop('ShalemMinigameScene');
    this.scene.resume('GameScene');
  }
}
