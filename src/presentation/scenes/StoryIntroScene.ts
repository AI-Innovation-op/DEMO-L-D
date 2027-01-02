import Phaser from 'phaser';
import { CharacterId } from '../../domain/character/CharacterEnums';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import { configureHDSceneCamera, drawGothicOrnamentFrame } from '../ui/CrispTextPipeline';
import { i18n } from '../../domain/i18n/I18nService';

interface IntroSlideSpec {
  title: string;
  bgKey: string;
  relicIconKey: string;
  text: string;
}

export class StoryIntroScene extends Phaser.Scene {
  private characterId: CharacterId = 'thomas';
  private audio!: WebAudioSoundAdapter;

  private currentSlideIndex: number = 0;
  private bgBackdrop!: Phaser.GameObjects.Image;
  private relicIconImg?: Phaser.GameObjects.Image;
  private dialogText!: Phaser.GameObjects.Text;
  private slideIndicator!: Phaser.GameObjects.Text;

  private fullTextToType: string = '';
  private currentTypedLength: number = 0;
  private typewriterTimer?: Phaser.Time.TimerEvent;
  private isTyping: boolean = false;
  private isSkipping: boolean = false;
  private keyEsc?: Phaser.Input.Keyboard.Key;

  private readonly slides: readonly IntroSlideSpec[] = [
    {
      title: 'I. EL MARQUÉS Y EL REINO DE ALBION',
      bgKey: 'bg_oakhaven',
      relicIconKey: 'icon_inquisition_seal',
      text: '«Permíteme ilustrarte, ingenuo mortal. Mi nombre es Shalem, antiguo Gran Marqués de las Brasas Susurrantes... reducido por azares del destino a convivir como un gato negro con monaguillos incapaces de abrir una lata de sardinas. Pero escucha con atención, pues la noche perpetua de Albion oculta verdades atroces tras el Cáliz Solar.»'
    },
    {
      title: 'II. LA NOCHE DE LA LUNA ROJA',
      bgKey: 'loading_black_willow_forest',
      relicIconKey: 'icon_willow_fang_daggers',
      text: '«Hace dieciocho años, en el Bosque del Sauce Negro, el brujo Alaric traicionó a su propio aquelarre por un trono de oro y pactó con el demonio Astaroth. Las brujas fueron sacrificadas y del ritual nació un niño: Thomas. Pero con su último aliento de amor, las hechiceras le otorgaron al recién nacido algo imprevisto: Libre Albedrío.»'
    },
    {
      title: 'III. LA CESTA DE MIMBRE Y EL SELLO DE CENIZA',
      bgKey: 'loading_belltower_crucible',
      relicIconKey: 'icon_carved_willow_bird',
      text: '«Khaterine rescató a Thomas y a la pequeña Elowen, hija de su difunta amiga Lyra. Para proteger al niño de la Inquisición, Khaterine grabó el Sello de Ceniza en su pecho... pero la energía residual impregnó las mantas de Elowen, condenando a la niña a dieciocho años de crueles penitencias sobre sal gruesa como la falsa elegida.»'
    },
    {
      title: 'IV. EL ORÁCULO DEL ABISMO',
      bgKey: 'loading_inverted_cathedral',
      relicIconKey: 'icon_prophecy_tablet',
      text: '«"De las cenizas del Abismo brotará una semilla de dos sangres... Pues cuando el trono de oro se pudra y el cielo llore ceniza, solo la Oscuridad que elija amar será la única Luz en las Tinieblas". ¡Despierta, Thomas! Tu sangre no decide quién eres... ¡ha llegado la hora de elegir tu destino!»'
    }
  ];

  constructor() {
    super('StoryIntroScene');
  }

  public init(data: { characterId?: CharacterId }): void {
    this.characterId = data.characterId || 'thomas';
    this.audio = WebAudioSoundAdapter.getInstance();
    this.currentSlideIndex = 0;
    this.isSkipping = false;
  }

  public create(): void {
    configureHDSceneCamera(this);
    this.cameras.main.resetFX();
    this.cameras.main.fadeIn(350, 0, 0, 0);

    // 1. Dynamic Atmospheric Gothic Backdrop (transitions smoothly per slide!)
    const initialBg = this.resolveBackdropKey(this.slides[0].bgKey);
    this.bgBackdrop = this.add.image(320, 180, initialBg)
      .setDisplaySize(640, 360)
      .setAlpha(0.5)
      .setDepth(0);

    this.add.image(320, 180, 'fx_vignette').setDisplaySize(640, 360).setAlpha(0.82).setDepth(1);

    // Ambient floating embers
    this.add.particles(320, 235, 'particle_ember', {
      speedX: { min: -22, max: 22 },
      speedY: { min: -30, max: -68 },
      scale: { start: 0.95, end: 0.2 },
      alpha: { start: 0.78, end: 0 },
      lifespan: 2500,
      frequency: 240
    }).setDepth(2);

    // 2. Top Chronicle Header & Skip Button
    drawGothicOrnamentFrame(this, 24, 10, 440, 24, 5, {
      bgColor: 0x110b1f,
      bgAlpha: 0.92,
      outerStroke: 0xb8923b
    });
    this.add.text(244, 22, '✦ PRÓLOGO CANÓNICO  ·  CRÓNICA DE LA LUNA ROJA ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '9px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(7);

    const skipBtnBg = this.add.rectangle(546, 22, 140, 22, 0x1a0f2c, 0.95)
      .setStrokeStyle(1, 0xb8923b)
      .setDepth(7.5)
      .setInteractive({ useHandCursor: true });
    const skipBtn = this.add.text(546, 22, 'SALTAR INTRO [ESC] >>', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8px',
      color: '#e0d2f5',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(8);

    skipBtnBg.on('pointerover', () => {
      skipBtnBg.setFillStyle(0x2f1b4d, 1).setStrokeStyle(1.4, 0xffd700);
      skipBtn.setColor('#ffd700');
    });
    skipBtnBg.on('pointerout', () => {
      skipBtnBg.setFillStyle(0x1a0f2c, 0.95).setStrokeStyle(1, 0xb8923b);
      skipBtn.setColor('#e0d2f5');
    });
    skipBtnBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.startGameplay();
    });

    // 3. Center Stage: Shalem on Ancient Gothic Pedestal + Slide Relic Emblem
    drawGothicOrnamentFrame(this, 248, 146, 144, 40, 4, {
      bgColor: 0x171029,
      bgAlpha: 0.92,
      outerStroke: 0xb8923b
    });

    if (this.textures.exists('fx_light_glow_soft')) {
      this.add.image(320, 124, 'fx_light_glow_soft')
        .setDisplaySize(130, 86)
        .setTint(0xd49b37)
        .setAlpha(0.24)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(3.5);
    }

    const shalemKey = this.textures.exists('shalem_sit_idle') ? 'shalem_sit_idle' : 'shalem_cat';
    const shalemSprite = this.add.sprite(320, 149, shalemKey, 0)
      .setOrigin(0.5, 1)
      .setScale(2.15)
      .setDepth(6);
    if (this.anims.exists('shalem_sit_idle')) {
      shalemSprite.play('shalem_sit_idle');
    }

    this.tweens.add({
      targets: shalemSprite,
      scaleY: 2.28,
      y: 146,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    if (this.textures.exists(this.slides[0].relicIconKey)) {
      this.relicIconImg = this.add.image(270, 166, this.slides[0].relicIconKey)
        .setDisplaySize(20, 20)
        .setDepth(6);
    }

    this.add.text(330, 166, '✦ SHALEM EL MARQUÉS ✦', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(6);

    // 4. Ornate Story Dialogue Box (Bottom: x=24..616, y=206..346)
    drawGothicOrnamentFrame(this, 24, 206, 592, 140, 6, {
      bgColor: 0x100a1c,
      bgAlpha: 0.96,
      outerStroke: 0xd4af37
    });

    // Shalem Portrait Medallion inside Ornate Frame
    this.add.rectangle(68, 276, 68, 68, 0x080510, 0.98)
      .setStrokeStyle(1.5, 0xd4af37)
      .setDepth(8);
    if (this.textures.exists('portrait_shalem')) {
      this.add.image(68, 276, 'portrait_shalem').setDisplaySize(62, 62).setDepth(9);
    }

    // Speaker Name Banner
    this.add.text(112, 222, 'SHALEM — GRAN MARQUÉS DE LAS BRASAS', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '10px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setDepth(8);

    // Slide Title Indicator
    this.slideIndicator = this.add.text(600, 222, '1 / 4', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8.5px',
      color: '#d8c4f5',
      fontStyle: 'bold'
    }).setOrigin(1, 0).setDepth(8);

    this.add.rectangle(356, 238, 488, 1, 0x5c3f80, 0.85).setDepth(8);

    // Dialogue Body Text
    this.dialogText = this.add.text(112, 246, '', {
      fontFamily: 'serif',
      fontSize: '10.5px',
      color: '#f2e8ff',
      wordWrap: { width: 486 },
      lineSpacing: 3.5
    }).setDepth(8);

    // Advance Button
    const nextBtn = this.add.text(600, 330, 'CONTINUAR [ESPACIO / ENTER / CLIC] ▶', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8.5px',
      color: '#ffd700',
      backgroundColor: '#2d1a45',
      padding: { x: 8, y: 3 }
    }).setOrigin(1, 0.5).setDepth(9).setInteractive({ useHandCursor: true });

    nextBtn.on('pointerover', () => nextBtn.setColor('#ffffff'));
    nextBtn.on('pointerout', () => nextBtn.setColor('#ffd700'));
    nextBtn.on('pointerdown', () => this.handleAdvance());

    // 5. Input Controls
    this.keyEsc = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.input.keyboard?.on('keydown-SPACE', () => this.handleAdvance());
    this.input.keyboard?.on('keydown-ENTER', () => this.handleAdvance());
    this.input.keyboard?.on('keydown-ESC', () => this.startGameplay());
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.worldY > 195) {
        this.handleAdvance();
      }
    });

    this.audio.playBgm('bgm_oakhaven_night');
    this.showSlide(0);
  }

  private resolveBackdropKey(preferredKey: string): string {
    if (this.textures.exists(preferredKey)) return preferredKey;
    return 'bg_oakhaven';
  }

  private showSlide(index: number): void {
    if (index >= this.slides.length) {
      this.startGameplay();
      return;
    }

    this.currentSlideIndex = index;
    const slide = this.slides[index];

    // Crossfade background illustration to match the chapter's lore
    const targetBg = this.resolveBackdropKey(slide.bgKey);
    if (this.bgBackdrop && this.bgBackdrop.texture.key !== targetBg) {
      this.tweens.add({
        targets: this.bgBackdrop,
        alpha: 0.14,
        duration: 160,
        onComplete: () => {
          if (!this.bgBackdrop?.active) return;
          this.bgBackdrop.setTexture(targetBg).setDisplaySize(640, 360);
          this.tweens.add({
            targets: this.bgBackdrop,
            alpha: 0.52,
            duration: 240
          });
        }
      });
    }

    if (this.relicIconImg && this.textures.exists(slide.relicIconKey)) {
      this.relicIconImg.setTexture(slide.relicIconKey).setDisplaySize(20, 20);
    }

    this.slideIndicator.setText(`${index + 1} / ${this.slides.length}  ·  ${i18n.tr(slide.title)}`);
    this.fullTextToType = i18n.tr(slide.text);
    this.currentTypedLength = 0;
    this.dialogText.setText('');
    this.isTyping = true;

    if (this.typewriterTimer) {
      this.typewriterTimer.remove();
    }

    this.audio.playSfx('dodge');

    this.typewriterTimer = this.time.addEvent({
      delay: 22,
      repeat: this.fullTextToType.length - 1,
      callback: () => {
        this.currentTypedLength++;
        this.dialogText.setText(this.fullTextToType.substring(0, this.currentTypedLength));
        if (this.currentTypedLength >= this.fullTextToType.length) {
          this.isTyping = false;
        }
      }
    });
  }

  private handleAdvance(): void {
    if (this.isTyping) {
      if (this.typewriterTimer) this.typewriterTimer.remove();
      this.dialogText.setText(this.fullTextToType);
      this.isTyping = false;
    } else {
      this.showSlide(this.currentSlideIndex + 1);
    }
  }

  public update(): void {
    if (!this.isSkipping && this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      this.startGameplay();
    }
  }

  private startGameplay(): void {
    if (this.isSkipping) return;
    this.isSkipping = true;
    this.audio.playFinisherSound(false);
    this.cameras.main.fade(300, 0, 0, 0);
    this.time.delayedCall(320, () => {
      this.scene.start('LoadingScene', {
        targetScene: 'GameScene',
        targetData: { characterId: this.characterId, scenarioIndex: 1 },
        imageKey: 'loading_pyre_remains',
        chapterTitle: 'ACTO I — OAKHAVEN: LAS HOGUERAS DE LA INQUISICIÓN',
        storyText: '«Al cumplir dieciocho años, la Inquisición marchó sobre la aldea de Oakhaven para arrebatar a Elowen creyéndola el fruto maldito. Thomas despertó el fuego negro en su espada para salvarla, amparado por el Padre Cedric y Khaterine frente a la Abadesa Morwenna.»',
        tipText: '«Khaterine: No te apartes del camino empedrado. Los acechadores vigilan la niebla y el Caldero de Elowen destila bálsamos.»',
        minDurationMs: 2000
      });
    });
  }
}
