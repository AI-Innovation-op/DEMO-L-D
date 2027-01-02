import Phaser from 'phaser';
import { CharacterId } from '../../domain/character/CharacterEnums';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import { SessionStateStore } from '../../domain/save/SessionStateStore';
import { CrossModeSaveBridge } from '../../domain/save/CrossModeSaveBridge';
import { configureHDSceneCamera } from '../ui/CrispTextPipeline';
import { i18n } from '../../domain/i18n/I18nService';

export class TitleScene extends Phaser.Scene {
  private selectedCharacter: CharacterId = 'thomas';
  private audio!: WebAudioSoundAdapter;

  // State
  private isMenuOpen: boolean = false;
  private currentMenuIndex: number = 0; // 0 = Nueva Partida, 1 = Opciones, 2 = Instrucciones, 3 = Créditos

  // Display Containers
  private startPromptContainer!: Phaser.GameObjects.Container;
  private promptTween?: Phaser.Tweens.Tween;
  private menuContainer!: Phaser.GameObjects.Container;
  private activeModalContainer?: Phaser.GameObjects.Container;

  // Menu Button References
  private menuButtons: {
    bg: Phaser.GameObjects.Rectangle;
    text: Phaser.GameObjects.Text;
    action: () => void;
  }[] = [];

  private shouldOpenCharacterSelect: boolean = false;

  constructor() {
    super('TitleScene');
  }

  public init(data?: { openCharacterSelect?: boolean }): void {
    this.audio = WebAudioSoundAdapter.getInstance();
    this.isMenuOpen = false;
    this.currentMenuIndex = 0;
    this.menuButtons = [];
    this.activeModalContainer = undefined;
    this.shouldOpenCharacterSelect = data?.openCharacterSelect || false;
  }

  public create(): void {
    configureHDSceneCamera(this);
    this.cameras.main.resetFX();
    this.cameras.main.fadeIn(300, 0, 0, 0);

    // 1. Full Cover Artwork (640x360 16:9)
    const coverKey = this.textures.exists('title_cover') ? 'title_cover' : 'bg_oakhaven';
    this.add.image(320, 180, coverKey).setDisplaySize(640, 360).setOrigin(0.5).setDepth(0);

    // Subtle atmospheric vignette overlay
    this.add.image(320, 180, 'fx_vignette').setDisplaySize(640, 360).setAlpha(0.45).setDepth(1);

    // Ambient floating embers
    this.add.particles(480, 240, 'particle_ember', {
      speedX: { min: -15, max: 20 },
      speedY: { min: -25, max: -60 },
      scale: { start: 1, end: 0.2 },
      alpha: { start: 0.7, end: 0 },
      lifespan: 2200,
      frequency: 300
    }).setDepth(2);

    // 1.5 Original Soundtrack Auto-Play & Now-Playing Pill ("Epic Walk on the Albion" — Kevin)
    this.audio.playBgm('bgm_oakhaven_dawn');
    this.createNowPlayingPill();
    this.createLanguagePill();

    // 2. Initial Start Prompt Button (Visible until player clicks or presses Enter/Space)
    this.startPromptContainer = this.add.container(495, 275).setDepth(15);

    const promptBg = this.add.rectangle(0, 0, 240, 28, 0x0d0818, 0.94)
      .setStrokeStyle(1.5, 0xd4af37)
      .setInteractive({ useHandCursor: true });

    const promptText = this.add.text(0, 0, '⚔ PULSA ENTER O HAZ CLIC ⚔', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '9.5px',
      color: '#ffd700',
      fontStyle: 'bold',
      stroke: '#000000',
      strokeThickness: 2
    }).setOrigin(0.5);

    this.startPromptContainer.add([promptBg, promptText]);

    // Breathing pulse animation on prompt
    this.promptTween = this.tweens.add({
      targets: this.startPromptContainer,
      alpha: 0.55,
      scaleX: 0.97,
      scaleY: 0.97,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    // 3. Right-Side Gothic Menu Panel (Exactly as Reference Image!)
    this.createMenuPanel();

    if (this.shouldOpenCharacterSelect) {
      this.startPromptContainer.setVisible(false);
      this.time.delayedCall(80, () => {
        this.openMenu();
        this.showCharacterSelectModal();
      });
    } else {
      // Automatically open the main menu so buttons are immediately visible and playable
      this.time.delayedCall(150, () => {
        this.openMenu();
      });
    }

    // 4. Input Handlers
    this.input.on('pointerdown', () => {
      if (!this.isMenuOpen) {
        this.openMenu();
      }
    });

    this.input.keyboard?.on('keydown-ENTER', () => {
      if (!this.isMenuOpen) {
        this.openMenu();
      } else if (!this.activeModalContainer) {
        this.menuButtons[this.currentMenuIndex]?.action();
      } else {
        this.startDirect2DGame(this.selectedCharacter);
      }
    });

    this.input.keyboard?.on('keydown-SPACE', () => {
      if (!this.isMenuOpen) {
        this.openMenu();
      } else if (!this.activeModalContainer) {
        this.menuButtons[this.currentMenuIndex]?.action();
      } else {
        this.startDirect2DGame(this.selectedCharacter);
      }
    });

    this.input.keyboard?.on('keydown-LEFT', () => {
      if (this.activeModalContainer) {
        this.selectedCharacter = 'thomas';
        this.audio.playSfx('menu_select');
      }
    });

    this.input.keyboard?.on('keydown-RIGHT', () => {
      if (this.activeModalContainer) {
        this.selectedCharacter = 'khaterine';
        this.audio.playSfx('menu_select');
      }
    });

    this.input.keyboard?.on('keydown-UP', () => {
      if (this.isMenuOpen && !this.activeModalContainer) {
        this.navigateMenu(-1);
      }
    });

    this.input.keyboard?.on('keydown-W', () => {
      if (this.isMenuOpen && !this.activeModalContainer) {
        this.navigateMenu(-1);
      }
    });

    this.input.keyboard?.on('keydown-DOWN', () => {
      if (this.isMenuOpen && !this.activeModalContainer) {
        this.navigateMenu(1);
      }
    });

    this.input.keyboard?.on('keydown-S', () => {
      if (this.isMenuOpen && !this.activeModalContainer) {
        this.navigateMenu(1);
      }
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      if (this.activeModalContainer) {
        this.closeModal();
      }
    });
  }

  private openMenu(): void {
    if (this.isMenuOpen) return;
    this.isMenuOpen = true;

    this.audio.playSfx('menu_select');

    if (this.promptTween) {
      this.promptTween.stop();
    }

    // Fade out start prompt and fade in menu
    this.tweens.add({
      targets: this.startPromptContainer,
      alpha: 0,
      duration: 180,
      onComplete: () => {
        this.startPromptContainer.setVisible(false);
      }
    });

    this.menuContainer.setVisible(true);
    this.tweens.add({
      targets: this.menuContainer,
      alpha: 1,
      x: 505,
      duration: 320,
      ease: 'Cubic.easeOut'
    });
  }

  private createMenuPanel(): void {
    const boxW = 190;
    const boxH = 265;
    const boxX = 515;
    const boxY = 195;

    this.menuContainer = this.add.container(boxX, boxY).setDepth(20).setVisible(false).setAlpha(0);

    // Outer Obsidian Box
    const bgOuter = this.add.rectangle(0, 0, boxW, boxH, 0x090614, 0.94)
      .setStrokeStyle(1.5, 0xb8923b);

    // Inner Fillet
    const bgInner = this.add.rectangle(0, 0, boxW - 8, boxH - 8)
      .setStrokeStyle(1, 0x3d2754);

    // Header Title: "ALBION TE ESPERA"
    const titleText = this.add.text(0, -108, 'ALBION TE ESPERA', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2,
      fontStyle: 'bold',
      letterSpacing: 1
    }).setOrigin(0.5);

    // Header Divider Line
    const divider = this.add.rectangle(0, -94, boxW - 24, 1, 0x735591);

    this.menuContainer.add([bgOuter, bgInner, titleText, divider]);

    // 1. Button "Continuar partida" — opens scenario selector allowing player to pick any act
    const checkpoint = this.loadCheckpoint();
    const hasSave = !!checkpoint;

    const btnContinueBg = this.add.rectangle(0, -70, boxW - 20, 24, 0x1a1030, 0.95)
      .setStrokeStyle(1.5, 0xd4af37)
      .setInteractive({ useHandCursor: true });

    const actNames: Record<number, string> = {
      1: 'I · Oakhaven',
      2: 'II · Campanario',
      3: 'III · Gran Puente',
      4: 'IV · Londinium',
      5: 'V · Catedral Invertida',
      6: 'Epílogo · Primer Amanecer'
    };
    const continueLabel = hasSave
      ? `Continuar · ${actNames[checkpoint!.scenarioIndex] || 'Acto ' + checkpoint!.scenarioIndex}`
      : 'Continuar partida · Elegir Acto';

    const btnContinueText = this.add.text(0, -70, continueLabel, {
      fontFamily: 'Cinzel, sans-serif',
      fontSize: '7.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    btnContinueBg.on('pointerover', () => {
      btnContinueBg.setFillStyle(0x351952, 0.98);
      btnContinueBg.setStrokeStyle(1.5, 0xffe680);
      btnContinueText.setColor('#ffffff');
    });
    btnContinueBg.on('pointerout', () => {
      btnContinueBg.setFillStyle(0x1a1030, 0.95);
      btnContinueBg.setStrokeStyle(1.5, 0xd4af37);
      btnContinueText.setColor('#ffd700');
    });
    btnContinueBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      if (!this.activeModalContainer) {
        this.audio.playSfx('menu_select');
        this.showScenarioSelectModal(checkpoint || undefined);
      }
    });

    this.menuContainer.add([btnContinueBg, btnContinueText]);

    // Menu Interactive Items Configuration
    const items = [
      {
        label: '⚔ Nueva partida (Modo 2D)',
        action: () => {
          this.audio.playSfx('menu_select');
          this.showCharacterSelectModal();
        }
      },
      {
        label: '🏛️ Prototipo 3D (Oakhaven)',
        action: () => {
          this.audio.playSfx('menu_select');
          (window as unknown as { launch3DPrototype?: () => void }).launch3DPrototype?.();
        }
      },
      {
        label: 'Opciones',
        action: () => this.showOptionsModal()
      },
      {
        label: 'Instrucciones',
        action: () => this.showInstructionsModal()
      },
      {
        label: 'Créditos',
        action: () => this.showCreditsModal()
      }
    ];

    let startY = -40;
    const spacingY = 28;

    items.forEach((item, index) => {
      const y = startY + index * spacingY;
      const isFirst = index === 0;

      const btnBg = this.add.rectangle(0, y, boxW - 20, 24, isFirst ? 0x2a1440 : 0x140e21, 0.92)
        .setStrokeStyle(1, isFirst ? 0xd4af37 : 0x47315e)
        .setInteractive({ useHandCursor: true });

      const btnText = this.add.text(0, y, item.label, {
        fontFamily: 'Cinzel, sans-serif',
        fontSize: '9.5px',
        color: isFirst ? '#ffffff' : '#d2c5e3',
        fontStyle: isFirst ? 'bold' : 'normal'
      }).setOrigin(0.5);

      btnBg.on('pointerover', () => {
        if (!this.activeModalContainer) {
          this.setMenuFocus(index);
        }
      });

      btnBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (!this.activeModalContainer) {
          item.action();
        }
      });

      this.menuContainer.add([btnBg, btnText]);
      this.menuButtons.push({ bg: btnBg, text: btnText, action: item.action });
    });

    // Footer Version Text
    const footerText = this.add.text(0, 114, 'EDICIÓN COMPLETA 2D & 3D · v1.0.0', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#a892c4'
    }).setOrigin(0.5);

    this.menuContainer.add(footerText);
  }

  private navigateMenu(delta: number): void {
    const newIdx = (this.currentMenuIndex + delta + this.menuButtons.length) % this.menuButtons.length;
    this.setMenuFocus(newIdx);
  }

  private setMenuFocus(idx: number): void {
    if (this.currentMenuIndex === idx && this.menuButtons[idx].bg.fillColor === 0x3d1d5e) return;
    this.currentMenuIndex = idx;
    this.audio.playSfx('menu_select');

    this.menuButtons.forEach((btn, i) => {
      if (i === idx) {
        btn.bg.setFillStyle(0x3d1d5e, 0.98);
        btn.bg.setStrokeStyle(1.5, 0xffd700);
        btn.text.setColor('#ffffff');
        btn.text.setFontStyle('bold');
      } else {
        btn.bg.setFillStyle(0x140e21, 0.9);
        btn.bg.setStrokeStyle(1, 0x47315e);
        btn.text.setColor('#d2c5e3');
        btn.text.setFontStyle('normal');
      }
    });
  }

  // ==========================================
  // MODAL 1: SELECCIÓN DE PERSONAJE
  // ==========================================
  private showCharacterSelectModal(): void {
    this.closeModal();
    this.selectedCharacter = 'thomas';

    this.activeModalContainer = this.add.container(320, 180).setDepth(50);

    // Dim background
    const dimBg = this.add.rectangle(0, 0, 640, 360, 0x040208, 0.8).setInteractive();
    dimBg.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    // Window Frame
    const frameW = 460;
    const frameH = 260;
    const winBg = this.add.rectangle(0, 0, frameW, frameH, 0x0c0817, 0.97)
      .setStrokeStyle(2, 0xd4af37);

    const winInner = this.add.rectangle(0, 0, frameW - 8, frameH - 8)
      .setStrokeStyle(1, 0x4d3263);

    const title = this.add.text(0, -105, '✦ ¿QUIÉN LIDERA EL VIAJE? ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '12.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const sub = this.add.text(0, -88, 'Alterna el control entre Thomas y Khaterine en cualquier momento con [TAB]', {
      fontFamily: 'serif',
      fontSize: '9px',
      color: '#c5b4db',
      fontStyle: 'italic'
    }).setOrigin(0.5);

    this.activeModalContainer.add([dimBg, winBg, winInner, title, sub]);

    // Card 1: Thomas
    const c1 = this.createCharCard(-105, 5, 'thomas', 'THOMAS', 'Monaguillo · Híbrido Oscuro', 'Combate con espada, ágil, lanza armas con [T] y pelea a puños.', 'thomas_idle');
    // Card 2: Khaterine
    const c2 = this.createCharCard(105, 5, 'khaterine', 'KHATERINE', 'Hechicera del Abismo', 'Magia rúnica a distancia, arco del Sauce Negro y barrera.', 'khaterine_idle');

    // Direct Combat, Prologue & Close buttons
    const quickBtn = this.add.text(-115, 105, '⚔ JUGAR 2D AHORA [ENTER]', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8px',
      color: '#ffd700',
      backgroundColor: '#1b3618',
      padding: { x: 8, y: 4 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    quickBtn.on('pointerover', () => quickBtn.setColor('#ffffff'));
    quickBtn.on('pointerout', () => quickBtn.setColor('#ffd700'));
    quickBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.startDirect2DGame(this.selectedCharacter);
    });

    const prologueBtn = this.add.text(20, 105, '📜 VER PRÓLOGO', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8px',
      color: '#e0c8ff',
      backgroundColor: '#261838',
      padding: { x: 8, y: 4 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    prologueBtn.on('pointerover', () => prologueBtn.setColor('#ffd700'));
    prologueBtn.on('pointerout', () => prologueBtn.setColor('#e0c8ff'));
    prologueBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.startGame();
    });

    const closeBtn = this.add.text(135, 105, '[ CERRAR ]', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#bba8d4',
      backgroundColor: '#1b1226',
      padding: { x: 8, y: 4 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    closeBtn.on('pointerover', () => closeBtn.setColor('#ffd700'));
    closeBtn.on('pointerout', () => closeBtn.setColor('#bba8d4'));
    closeBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.closeModal();
    });

    this.activeModalContainer.add([c1, c2, quickBtn, prologueBtn, closeBtn]);
  }

  private startDirect2DGame(charId: CharacterId = 'thomas'): void {
    SessionStateStore.getInstance().resetToDefaults(charId, 1);
    this.audio.playSfx('dodge');
    this.cameras.main.fade(220, 0, 0, 0);
    this.time.delayedCall(240, () => {
      this.scene.start('GameScene', {
        characterId: charId,
        scenarioIndex: 1
      });
    });
  }

  private createCharCard(
    x: number,
    y: number,
    charId: CharacterId,
    name: string,
    role: string,
    desc: string,
    spriteKey: string
  ): Phaser.GameObjects.Container {
    const card = this.add.container(x, y);

    const bg = this.add.rectangle(0, 0, 185, 145, 0x140e21, 0.92)
      .setStrokeStyle(1.5, 0x6e4b8a)
      .setInteractive({ useHandCursor: true });

    // Render animated 64x64 sprite sheet from the visual pack
    const spr = this.add.sprite(0, -32, spriteKey, 0).setDisplaySize(64, 64);
    if (this.anims.exists(spriteKey)) {
      spr.play(spriteKey);
    }

    const nameTxt = this.add.text(0, 14, name, {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const roleTxt = this.add.text(0, 28, role, {
      fontFamily: 'sans-serif',
      fontSize: '8px',
      color: '#cca8f0'
    }).setOrigin(0.5);

    const descTxt = this.add.text(0, 47, desc, {
      fontFamily: 'sans-serif',
      fontSize: '7.5px',
      color: '#9e91b3',
      align: 'center',
      wordWrap: { width: 170 }
    }).setOrigin(0.5);

    const playPill = this.add.text(0, 64, '▶ CLIC PARA JUGAR 2D', {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: '#88ffaa',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    bg.on('pointerover', () => {
      bg.setFillStyle(0x2d1747, 0.98);
      bg.setStrokeStyle(2, 0xffd700);
      nameTxt.setColor('#ffffff');
    });

    bg.on('pointerout', () => {
      bg.setFillStyle(0x140e21, 0.92);
      bg.setStrokeStyle(1.5, 0x6e4b8a);
      nameTxt.setColor('#ffd700');
    });

    bg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.selectedCharacter = charId;
      this.startDirect2DGame(charId);
    });

    card.add([bg, spr, nameTxt, roleTxt, descTxt, playPill]);
    return card;
  }

  /** Top-right 🌐 ES | EN language switcher backed by src/domain/i18n/translations.json. */
  private createLanguagePill(): void {
    const pillBg = this.add.rectangle(552, 16, 160, 19, 0x0b0716, 0.94)
      .setStrokeStyle(1.1, 0x3f7fbf)
      .setDepth(30)
      .setInteractive({ useHandCursor: true });

    const pillText = this.add.text(552, 16, '🌐 IDIOMA: ESPAÑOL [EN]', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#9fd8ff',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(31);

    pillBg.on('pointerover', () => {
      pillBg.setFillStyle(0x16304d, 0.98).setStrokeStyle(1.4, 0xffd700);
      pillText.setColor('#ffffff');
    });
    pillBg.on('pointerout', () => {
      pillBg.setFillStyle(0x0b0716, 0.94).setStrokeStyle(1.1, 0x3f7fbf);
      pillText.setColor('#9fd8ff');
    });
    pillBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.audio.playSfx('menu_select');
      i18n.toggleLocale();
    });
  }

  private createNowPlayingPill(): void {
    const info = this.audio.getNowPlayingInfo();
    const isMuted = this.audio.getIsMuted();
    const pillBg = this.add.rectangle(136, 342, 248, 20, 0x0b0716, 0.9)
      .setStrokeStyle(1, 0xb8923b)
      .setDepth(25)
      .setInteractive({ useHandCursor: true });

    const formatLabel = (muted: boolean): string =>
      muted
        ? `🔇 OST Silenciada · ${info.title}`
        : `♪ ${info.title} — ${info.composer}`;

    const pillText = this.add.text(136, 342, formatLabel(isMuted), {
      fontFamily: 'Cinzel, monospace',
      fontSize: '7.5px',
      color: isMuted ? '#ff9999' : '#ffe494',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(26);

    pillBg.on('pointerover', () => {
      pillBg.setFillStyle(0x211338, 0.96).setStrokeStyle(1.3, 0xffd700);
    });
    pillBg.on('pointerout', () => {
      pillBg.setFillStyle(0x0b0716, 0.9).setStrokeStyle(1, 0xb8923b);
    });
    pillBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      const mutedNow = this.audio.toggleMute();
      pillText.setText(formatLabel(mutedNow)).setColor(mutedNow ? '#ff9999' : '#ffe494');
    });
  }

  // ==========================================
  // MODAL 2: OPCIONES & MEZCLADOR DE AUDIO HÍBRIDO
  // ==========================================
  private showOptionsModal(): void {
    this.closeModal();

    this.activeModalContainer = this.add.container(320, 180).setDepth(50);

    const dimBg = this.add.rectangle(0, 0, 640, 360, 0x040208, 0.84).setInteractive();
    dimBg.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    const frameW = 468;
    const frameH = 330;
    const winBg = this.add.rectangle(0, 0, frameW, frameH, 0x0c0817, 0.98)
      .setStrokeStyle(2, 0xd4af37);
    const winInner = this.add.rectangle(0, 0, frameW - 8, frameH - 8)
      .setStrokeStyle(1, 0x472e5a);

    const title = this.add.text(0, -142, '✦ OPCIONES, AUDIO & GUARDADO CRUZADO ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const nowInfo = this.audio.getNowPlayingInfo();
    const ostSubtitle = this.add.text(
      0,
      -124,
      `♪ BSO Activa: «${nowInfo.title}» — ${nowInfo.composer}`,
      {
        fontFamily: 'serif',
        fontSize: '8.2px',
        color: '#ffe8a3',
        fontStyle: 'italic'
      }
    ).setOrigin(0.5);

    this.activeModalContainer.add([dimBg, winBg, winInner, title, ostSubtitle]);

    // Audio Mute Toggle
    const isMuted = this.audio.getIsMuted();
    const audioBtn = this.add.rectangle(-138, -97, 128, 22, 0x181126, 0.95)
      .setStrokeStyle(1.3, 0x6e4b8a)
      .setInteractive({ useHandCursor: true });

    const audioTxt = this.add.text(-138, -97, isMuted ? 'SONIDO: [ 🔇 SILENCIADO ]' : 'SONIDO: [ 🔊 ACTIVADO ]', {
      fontFamily: 'monospace',
      fontSize: '7.2px',
      color: isMuted ? '#ff7777' : '#aaffaa',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    audioBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      const muted = this.audio.toggleMute();
      audioTxt.setText(muted ? 'SONIDO: [ 🔇 SILENCIADO ]' : 'SONIDO: [ 🔊 ACTIVADO ]');
      audioTxt.setColor(muted ? '#ff7777' : '#aaffaa');
    });

    // Language Toggle (Español ↔ English)
    const langOptBtn = this.add.rectangle(0, -97, 134, 22, 0x14243a, 0.96)
      .setStrokeStyle(1.3, 0x3f7fbf)
      .setInteractive({ useHandCursor: true });
    const langOptTxt = this.add.text(0, -97, '🌐 IDIOMA: ESPAÑOL [EN]', {
      fontFamily: 'monospace',
      fontSize: '7.2px',
      color: '#9fd8ff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    langOptBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.audio.playSfx('menu_select');
      i18n.toggleLocale();
    });

    // Fullscreen Toggle
    const fsBtn = this.add.rectangle(138, -97, 128, 22, 0x181126, 0.95)
      .setStrokeStyle(1.3, 0x6e4b8a)
      .setInteractive({ useHandCursor: true });

    const fsTxt = this.add.text(138, -97, 'PANTALLA COMPLETA [ALTERNAR]', {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    fsBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      if (this.scale.isFullscreen) {
        this.scale.stopFullscreen();
      } else {
        this.scale.startFullscreen();
      }
    });

    this.activeModalContainer.add([audioBtn, audioTxt, langOptBtn, langOptTxt, fsBtn, fsTxt]);

    // 4 Independent Mixer Channels: Master / Música (OST) / Efectos (SFX) / Ambiente
    const channels: Array<{
      label: string;
      color: number;
      get: () => number;
      set: (v: number) => number;
      previewSfx?: boolean;
    }> = [
      {
        label: '🔊 MAESTRO',
        color: 0xd4af37,
        get: () => this.audio.getMasterVolume(),
        set: v => this.audio.setMasterVolume(v)
      },
      {
        label: '♪ MÚSICA (OST)',
        color: 0xe6b85c,
        get: () => this.audio.getMusicVolume(),
        set: v => this.audio.setMusicVolume(v)
      },
      {
        label: '⚔ EFECTOS (SFX)',
        color: 0x9b6bff,
        get: () => this.audio.getSfxVolume(),
        set: v => this.audio.setSfxVolume(v),
        previewSfx: true
      },
      {
        label: '🌫 AMBIENTE',
        color: 0x5cc4d6,
        get: () => this.audio.getAmbientVolume(),
        set: v => this.audio.setAmbientVolume(v)
      }
    ];

    channels.forEach((ch, idx) => {
      const cy = -62 + idx * 30;
      const rowBg = this.add.rectangle(0, cy, 404, 24, 0x150e24, 0.94)
        .setStrokeStyle(1, 0x45305e);

      const lbl = this.add.text(-190, cy, ch.label, {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.8px',
        color: '#ebe0fa',
        fontStyle: 'bold'
      }).setOrigin(0, 0.5);

      const barW = 154;
      const barX = -22;
      const barBg = this.add.rectangle(barX, cy, barW, 8, 0x090512, 0.98)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, 0x5a407a);
      const barFill = this.add.rectangle(barX + 1, cy, Math.max(2, (barW - 2) * ch.get()), 6, ch.color, 0.95)
        .setOrigin(0, 0.5);

      const pctText = this.add.text(192, cy, `${Math.round(ch.get() * 100)}%`, {
        fontFamily: 'monospace',
        fontSize: '7.8px',
        color: '#ffd700',
        fontStyle: 'bold'
      }).setOrigin(1, 0.5);

      const syncChannel = (nextVal: number) => {
        const applied = ch.set(Math.round(nextVal * 10) / 10);
        barFill.setSize(Math.max(1, (barW - 2) * applied), 6);
        pctText.setText(`${Math.round(applied * 100)}%`);
        if (ch.previewSfx) {
          this.audio.playSfx('menu_select');
        }
      };

      const minusBtn = this.add.rectangle(-42, cy, 20, 17, 0x26183b, 0.96)
        .setStrokeStyle(1, 0x7a599e)
        .setInteractive({ useHandCursor: true });
      const minusTxt = this.add.text(-42, cy, '−', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#ffd700',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const plusBtn = this.add.rectangle(148, cy, 20, 17, 0x26183b, 0.96)
        .setStrokeStyle(1, 0x7a599e)
        .setInteractive({ useHandCursor: true });
      const plusTxt = this.add.text(148, cy, '+', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#ffd700',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      minusBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        syncChannel(ch.get() - 0.1);
      });
      plusBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event.stopPropagation();
        syncChannel(ch.get() + 0.1);
      });

      this.activeModalContainer?.add([rowBg, lbl, barBg, barFill, pctText, minusBtn, minusTxt, plusBtn, plusTxt]);
    });

    // Cross-Mode 2D ↔ 3D Unified Save Status + JSON Export Backup
    const crossSnap = CrossModeSaveBridge.readSnapshot();
    const syncLabel = crossSnap
      ? `💾 Progreso Cruzado (2D ↔ 3D): Acto ${crossSnap.scenarioIndex} · ${crossSnap.leaderId.toUpperCase()} (${crossSnap.lastMode.toUpperCase()})`
      : '💾 Progreso Cruzado (2D ↔ 3D): Listo para sincronizar al guardar';
    const syncStatusTxt = this.add.text(0, 62, syncLabel, {
      fontFamily: 'monospace',
      fontSize: '7.4px',
      color: '#a3f7c7'
    }).setOrigin(0.5);

    const exportBtnBg = this.add.rectangle(-98, 90, 188, 22, 0x1a263b, 0.96)
      .setStrokeStyle(1, 0x4e85bd)
      .setInteractive({ useHandCursor: true });
    const exportBtnTxt = this.add.text(-98, 90, '⬇ EXPORTAR RESPALDO (.JSON)', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#b8e6ff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    exportBtnBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.audio.playSfx('menu_select');
      try {
        const json = CrossModeSaveBridge.exportUnifiedBackupJson();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'the-light-in-the-darkness-save.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        syncStatusTxt.setText('✓ Respaldo descargado: the-light-in-the-darkness-save.json').setColor('#ffd700');
      } catch {
        syncStatusTxt.setText('⚠ No se pudo descargar el respaldo JSON').setColor('#ff9999');
      }
    });

    let confirmClearArmed = false;
    const clearBtnBg = this.add.rectangle(98, 90, 188, 22, 0x2b121c, 0.96)
      .setStrokeStyle(1, 0x993d54)
      .setInteractive({ useHandCursor: true });
    const clearBtnTxt = this.add.text(98, 90, '↺ REINICIAR PROGRESO GUARDADO', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#ffb3bf',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    clearBtnBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      if (!confirmClearArmed) {
        confirmClearArmed = true;
        clearBtnTxt.setText('⚠ CLIC DE NUEVO PARA CONFIRMAR').setColor('#ffd700');
        return;
      }
      this.audio.playSfx('menu_select');
      CrossModeSaveBridge.clearAllProgress();
      confirmClearArmed = false;
      clearBtnTxt.setText('✓ PROGRESO REINICIADO').setColor('#98f5c4');
      syncStatusTxt.setText('💾 Progreso 2D y 3D reiniciado limpiamente').setColor('#ffd700');
    });

    // Close button (generous interactive rectangle)
    const closeBtnBg = this.add.rectangle(0, 134, 176, 23, 0x1b1226, 0.96)
      .setStrokeStyle(1.2, 0x6c4c8c)
      .setInteractive({ useHandCursor: true });
    const closeBtn = this.add.text(0, 134, '[ VOLVER AL MENÚ ]', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#bba8d4'
    }).setOrigin(0.5);

    closeBtnBg.on('pointerover', () => {
      closeBtnBg.setFillStyle(0x311d4a, 0.98).setStrokeStyle(1.5, 0xffd700);
      closeBtn.setColor('#ffd700');
    });
    closeBtnBg.on('pointerout', () => {
      closeBtnBg.setFillStyle(0x1b1226, 0.96).setStrokeStyle(1.2, 0x6c4c8c);
      closeBtn.setColor('#bba8d4');
    });
    closeBtnBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.closeModal();
    });

    this.activeModalContainer.add([
      syncStatusTxt,
      exportBtnBg, exportBtnTxt,
      clearBtnBg, clearBtnTxt,
      closeBtnBg, closeBtn
    ]);
  }

  // ==========================================
  // ==========================================
  // MODAL 3: INSTRUCCIONES Y CÓDICE DE COMBATE
  // ==========================================
  private showInstructionsModal(): void {
    this.closeModal();

    this.activeModalContainer = this.add.container(320, 180).setDepth(50);

    // Dim background covering entire canvas
    const dimBg = this.add.rectangle(0, 0, 640, 360, 0x040208, 0.85).setInteractive();
    dimBg.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    // Window frame
    const frameW = 568;
    const frameH = 324;
    const winBg = this.add.rectangle(0, 0, frameW, frameH, 0x090614, 0.98)
      .setStrokeStyle(2, 0xd4af37);

    const winInner = this.add.rectangle(0, 0, frameW - 8, frameH - 8)
      .setStrokeStyle(1, 0x472e5a);

    const title = this.add.text(0, -138, '✦ CÓDICE DE COMBATE, MANDOS Y CONTROLES ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11.5px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2,
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const sub = this.add.text(0, -122, 'Domina a Thomas y Khaterine en la lucha por Albion contra la oscuridad', {
      fontFamily: 'serif',
      fontSize: '8.5px',
      color: '#c5b4db',
      fontStyle: 'italic'
    }).setOrigin(0.5);

    const dividerTop = this.add.rectangle(0, -110, frameW - 32, 1, 0x735591);

    // IMPORTANT: Add backgrounds and header FIRST so they stay behind all text!
    this.activeModalContainer.add([dimBg, winBg, winInner, title, sub, dividerTop]);

    // Columna 1: Combate & Movimiento 2.5D (X = -264)
    const col1X = -264;
    const headerCol1 = this.add.text(col1X, -101, '⚔ MOVIMIENTO Y COMBATE 2.5D', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    });
    this.activeModalContainer.add(headerCol1);

    const col1Items = [
      { key: '[W, A, S, D] / Flechas', desc: 'Movimiento fluido en 8 direcciones y profundidad 2.5D.' },
      { key: '[J]', desc: 'Ataque Ligero: Combo rápido de espada o flechas del Sauce.' },
      { key: '[K]', desc: 'Ataque Pesado: Quiebra escudos y absorbe postura enemiga.' },
      { key: '[L]', desc: 'Guardia / Parry: Bloquea un 80% o desvía en el instante justo.' },
      { key: '[ESPACIO]', desc: 'Esquivar: Otorga invulnerabilidad y esquiva perfecta.' },
      { key: '[T / Q] · [H]', desc: 'Lanzar arma o Eco [T] · Beber Bálsamo de la Doncella [H].' }
    ];

    col1Items.forEach((item, idx) => {
      const y = -83 + idx * 28;
      const keyText = this.add.text(col1X, y, item.key, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#ffdd6b',
        fontStyle: 'bold'
      });
      const descText = this.add.text(col1X, y + 10, item.desc, {
        fontFamily: 'sans-serif',
        fontSize: '7.2px',
        color: '#d5c7e8',
        wordWrap: { width: 252 }
      });
      this.activeModalContainer?.add([keyText, descText]);
    });

    // Columna 2: Táctica, Arsenal y Magia (X = +14)
    const col2X = 14;
    const headerCol2 = this.add.text(col2X, -101, '📜 TÁCTICA, DIÁLOGOS Y ARSENAL', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    });
    this.activeModalContainer.add(headerCol2);

    const col2Items = [
      { key: '[TAB] · [R]', desc: 'Alternar Thomas ↔ Khaterine [TAB] · Cambiar flecha [R].' },
      { key: '[E]', desc: 'Interactuar: NPCs, Caldero Alquímico, Criptas y reliquias.' },
      { key: '[I]', desc: 'Inventario Canónico: Equipar las 6 armas, flechas y tablillas.' },
      { key: '[C]', desc: 'Diálogo de grupo: Consulta táctica con Khaterine y Shalem.' },
      { key: '[M]', desc: 'Minijuegos de Shalem: Acertijos del Marqués al subir nivel.' },
      { key: '[P] / [ESC]', desc: 'Pausar la partida para abrir el códice o ajustar sonido.' }
    ];

    col2Items.forEach((item, idx) => {
      const y = -83 + idx * 28;
      const keyText = this.add.text(col2X, y, item.key, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#ffdd6b',
        fontStyle: 'bold'
      });
      const descText = this.add.text(col2X, y + 10, item.desc, {
        fontFamily: 'sans-serif',
        fontSize: '7.2px',
        color: '#d5c7e8',
        wordWrap: { width: 252 }
      });
      this.activeModalContainer?.add([keyText, descText]);
    });

    // Separador central vertical
    const colSeparator = this.add.rectangle(0, 2, 1, 174, 0x3d2754);
    this.activeModalContainer.add(colSeparator);

    // Live USB / Bluetooth Gamepad detection & mapping strip
    let gamepadConnected = false;
    try {
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      gamepadConnected = Array.from(pads || []).some(p => p && p.connected);
    } catch {}
    const tipBg = this.add.rectangle(0, 104, frameW - 32, 24, 0x121c29, 0.94)
      .setStrokeStyle(1, gamepadConnected ? 0x45c486 : 0x5a3e75);
    const tipLabel = gamepadConnected
      ? '🎮 MANDO USB DETECTADO: Stick Mover · X/Y Ataque · B Esquiva · A Interactuar · LB Parry · LT Bálsamo · RT Héroe'
      : '🎮 MANDO USB / BLUETOOTH COMPATIBLE: X/□ Ligero · Y/△ Fuerte · B/○ Esquiva · A/✕ Acción · LB Parry · LT Bálsamo';
    const tipText = this.add.text(0, 104, tipLabel, {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: gamepadConnected ? '#88ffbb' : '#b8e8ff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    this.activeModalContainer.add([tipBg, tipText]);

    // Botón para volver (con rectángulo interactivo amplio)
    const closeBtnBg = this.add.rectangle(0, 138, 176, 22, 0x1b1226, 0.96)
      .setStrokeStyle(1, 0x6c4c8c)
      .setInteractive({ useHandCursor: true });
    const closeBtn = this.add.text(0, 138, '[ VOLVER AL MENÚ ]', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#bba8d4'
    }).setOrigin(0.5);

    closeBtnBg.on('pointerover', () => {
      closeBtnBg.setFillStyle(0x311d4a, 0.98).setStrokeStyle(1.5, 0xffd700);
      closeBtn.setColor('#ffd700');
    });
    closeBtnBg.on('pointerout', () => {
      closeBtnBg.setFillStyle(0x1b1226, 0.96).setStrokeStyle(1, 0x6c4c8c);
      closeBtn.setColor('#bba8d4');
    });
    closeBtnBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.closeModal();
    });

    this.activeModalContainer.add([closeBtnBg, closeBtn]);
  }

  // ==========================================
  // MODAL 4: CRÉDITOS
  // ==========================================
  private showCreditsModal(): void {
    this.closeModal();

    this.activeModalContainer = this.add.container(320, 180).setDepth(50);

    const dimBg = this.add.rectangle(0, 0, 640, 360, 0x040208, 0.85).setInteractive();
    dimBg.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    const frameW = 468;
    const frameH = 280;
    const winBg = this.add.rectangle(0, 0, frameW, frameH, 0x0c0817, 0.98)
      .setStrokeStyle(2, 0xd4af37);

    const winInner = this.add.rectangle(0, 0, frameW - 8, frameH - 8)
      .setStrokeStyle(1, 0x472e5a);

    const title = this.add.text(0, -114, '✦ THE LIGHT IN THE DARKNESS ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '12px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2,
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const dividerTop = this.add.rectangle(0, -98, frameW - 40, 1, 0x735591);

    // IMPORTANT: Add backgrounds and header FIRST so they stay behind all text!
    this.activeModalContainer.add([dimBg, winBg, winInner, title, dividerTop]);

    const creditsLines = [
      'Dirección Creativa, Novela & Arte Original: Kevin',
      'Tema Principal Original: «Epic Walk on the Albion» — Kevin',
      'Motores HD-2D: Phaser 3.90 (2D) + Three.js (3D) · DDD',
      'Audio Híbrido: BSO Original + Paisajes Sonoros WebAudio',
      '«Solo la Oscuridad que elija amar será la única Luz en las Tinieblas»'
    ];

    creditsLines.forEach((line, idx) => {
      const isQuote = idx === 4;
      const yPos = isQuote ? 22 : (-74 + idx * 21);
      const t = this.add.text(0, yPos, line, {
        fontFamily: isQuote ? 'Cinzel, Georgia, serif' : 'sans-serif',
        fontSize: isQuote ? '9px' : '8.5px',
        color: isQuote ? '#ffd700' : '#d2c5e3',
        fontStyle: isQuote ? 'italic' : 'normal',
        align: 'center',
        wordWrap: { width: frameW - 36 }
      }).setOrigin(0.5);
      this.activeModalContainer?.add(t);
    });

    const fullCreditsBg = this.add.rectangle(0, 68, 366, 24, 0x2a1842, 0.98)
      .setStrokeStyle(1.4, 0xd4af37)
      .setInteractive({ useHandCursor: true });
    const fullCreditsBtn = this.add.text(0, 68, '🌅 VER SECUENCIA ILUSTRADA DE CRÉDITOS FINALES ▶', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    fullCreditsBg.on('pointerover', () => {
      fullCreditsBg.setFillStyle(0x3c225e, 1).setStrokeStyle(1.6, 0xffe680);
      fullCreditsBtn.setColor('#ffffff');
    });
    fullCreditsBg.on('pointerout', () => {
      fullCreditsBg.setFillStyle(0x2a1842, 0.98).setStrokeStyle(1.4, 0xd4af37);
      fullCreditsBtn.setColor('#ffd700');
    });
    fullCreditsBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.audio.playSfx('menu_select');
      this.cameras.main.fade(300, 0, 0, 0);
      this.time.delayedCall(320, () => {
        this.scene.start('FinalCreditsScene', {
          characterId: this.selectedCharacter,
          fromTitle: true
        });
      });
    });

    const closeBtnBg = this.add.rectangle(0, 108, 170, 22, 0x1b1226, 0.96)
      .setStrokeStyle(1, 0x6c4c8c)
      .setInteractive({ useHandCursor: true });
    const closeBtn = this.add.text(0, 108, '[ VOLVER AL MENÚ ]', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#bba8d4'
    }).setOrigin(0.5);

    closeBtnBg.on('pointerover', () => {
      closeBtnBg.setFillStyle(0x311d4a, 0.98).setStrokeStyle(1.5, 0xffd700);
      closeBtn.setColor('#ffd700');
    });
    closeBtnBg.on('pointerout', () => {
      closeBtnBg.setFillStyle(0x1b1226, 0.96).setStrokeStyle(1, 0x6c4c8c);
      closeBtn.setColor('#bba8d4');
    });
    closeBtnBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.closeModal();
    });

    this.activeModalContainer.add([fullCreditsBg, fullCreditsBtn, closeBtnBg, closeBtn]);
  }

  private closeModal(): void {
    if (this.activeModalContainer) {
      this.audio.playSfx('menu_select');
      this.activeModalContainer.destroy();
      this.activeModalContainer = undefined;
    }
  }

  private startGame(): void {
    SessionStateStore.getInstance().resetToDefaults(this.selectedCharacter, 1);
    this.audio.playSfx('dodge');
    this.cameras.main.fade(320, 0, 0, 0);
    this.time.delayedCall(340, () => {
      this.scene.start('StoryIntroScene', { characterId: this.selectedCharacter });
    });
  }

  // ==========================================
  // MODAL: SELECCIÓN DE ESCENARIO (CONTINUAR)
  // ==========================================
  private showScenarioSelectModal(checkpoint?: { characterId: string; scenarioIndex: number }): void {
    this.closeModal();

    this.activeModalContainer = this.add.container(320, 180).setDepth(55);

    const dimBg = this.add.rectangle(0, 0, 640, 360, 0x040208, 0.85).setInteractive();
    dimBg.on('pointerdown', (p: Phaser.Input.Pointer) => p.event.stopPropagation());

    const frameW = 500;
    const frameH = 330;
    const winBg = this.add.rectangle(0, 0, frameW, frameH, 0x0c0817, 0.98)
      .setStrokeStyle(2, 0xd4af37);
    const winInner = this.add.rectangle(0, 0, frameW - 8, frameH - 8)
      .setStrokeStyle(1, 0x5a3e75);

    const title = this.add.text(0, -142, '✦ ELEGIR ESCENARIO PARA CONTINUAR ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '12px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    let activeCharId: CharacterId = (checkpoint && checkpoint.characterId === 'khaterine') ? 'khaterine' : 'thomas';

    // Character Switcher Pill
    const charPillBg = this.add.rectangle(0, -119, 320, 19, 0x1d132b)
      .setStrokeStyle(1, 0x7e5999)
      .setInteractive({ useHandCursor: true });

    const charPillText = this.add.text(0, -119, `LÍDER INICIAL: [ ${activeCharId.toUpperCase()} ] · Clic para alternar`, {
      fontFamily: 'monospace',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    charPillBg.on('pointerover', () => {
      charPillBg.setFillStyle(0x351b52);
      charPillBg.setStrokeStyle(1.5, 0xffd700);
      charPillText.setColor('#ffffff');
    });
    charPillBg.on('pointerout', () => {
      charPillBg.setFillStyle(0x1d132b);
      charPillBg.setStrokeStyle(1, 0x7e5999);
      charPillText.setColor('#ffd700');
    });
    charPillBg.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.audio.playSfx('menu_select');
      activeCharId = activeCharId === 'thomas' ? 'khaterine' : 'thomas';
      charPillText.setText(`LÍDER INICIAL: [ ${activeCharId.toUpperCase()} ] · Clic para alternar`);
    });

    this.activeModalContainer.add([dimBg, winBg, winInner, title, charPillBg, charPillText]);

    const scenarios = [
      {
        act: 1,
        tag: 'ACTO I',
        name: 'OAKHAVEN (ALDEA EN LLAMAS)',
        sub: 'Caps I–VI · Piras de la Inquisición, Padre Cedric y Madre Morwenna'
      },
      {
        act: 2,
        tag: 'ACTO II',
        name: 'EL CAMPANARIO Y GRANERO DEL SUR',
        sub: 'Caps VII–IX · Elowen en la Celda, Pájaro de Madera y Crisol de Bronce'
      },
      {
        act: 3,
        tag: 'ACTO III',
        name: 'EL GRAN PUENTE DE PIEDRA',
        sub: 'Caps X–XIII · Camino de los Herejes, Refugiados y Capitán Áureo Vane'
      },
      {
        act: 4,
        tag: 'ACTO IV',
        name: 'LONDINIUM — LA CIUDADELA DORADA',
        sub: 'Caps XIV–XVII · Salón de los Espejos, Ley del Deseo y Rex Malphas (Alaric)'
      },
      {
        act: 5,
        tag: 'ACTO V',
        name: 'LA CATEDRAL INVERTIDA — EL ABISMO',
        sub: 'Caps XVIII–XX · Forja de Alba Gris, Dilema Moral y Juicio de Astaroth'
      },
      {
        act: 6,
        tag: 'EPÍLOGO',
        name: 'OAKHAVEN — EL PRIMER AMANECER',
        sub: 'Cap. XX Final Canónico · Las 16 Flores del Alba, Vigilia y Arco Dorado'
      }
    ];

    const startY = -89;
    const rowH = 29;

    scenarios.forEach((s, idx) => {
      const cy = startY + idx * (rowH + 3.5);
      const isCheckpoint = !!(checkpoint && checkpoint.scenarioIndex === s.act);

      const rowBg = this.add.rectangle(0, cy, 460, rowH, isCheckpoint ? 0x2e1a42 : 0x160f24)
        .setStrokeStyle(isCheckpoint ? 1.5 : 1, isCheckpoint ? 0xffd700 : 0x5a3d75)
        .setInteractive({ useHandCursor: true });

      const tagText = this.add.text(-215, cy - 6, s.tag, {
        fontFamily: 'Cinzel, monospace',
        fontSize: '9px',
        color: isCheckpoint ? '#ffd700' : '#d2bfff',
        fontStyle: 'bold'
      }).setOrigin(0, 0.5);

      const nameText = this.add.text(-155, cy - 6, s.name, {
        fontFamily: 'Cinzel, sans-serif',
        fontSize: '8.5px',
        color: isCheckpoint ? '#ffffff' : '#e6dcfa',
        fontStyle: 'bold'
      }).setOrigin(0, 0.5);

      const subText = this.add.text(-215, cy + 7, s.sub, {
        fontFamily: 'sans-serif',
        fontSize: '7px',
        color: isCheckpoint ? '#ffea9f' : '#8f7da8'
      }).setOrigin(0, 0.5);

      let badge: Phaser.GameObjects.Text | undefined;
      if (isCheckpoint) {
        badge = this.add.text(215, cy, '★ ÚLTIMO CHECKPOINT ★', {
          fontFamily: 'monospace',
          fontSize: '7.5px',
          color: '#ffd700',
          backgroundColor: '#4a2608',
          padding: { x: 4, y: 2 }
        }).setOrigin(1, 0.5);
      }

      rowBg.on('pointerover', () => {
        rowBg.setFillStyle(0x3d2059);
        rowBg.setStrokeStyle(1.5, 0xffe680);
        nameText.setColor('#ffffff');
      });
      rowBg.on('pointerout', () => {
        rowBg.setFillStyle(isCheckpoint ? 0x2e1a42 : 0x160f24);
        rowBg.setStrokeStyle(isCheckpoint ? 1.5 : 1, isCheckpoint ? 0xffd700 : 0x5a3d75);
        nameText.setColor(isCheckpoint ? '#ffffff' : '#e6dcfa');
      });

      rowBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        this.audio.playSfx('menu_select');
        const session = SessionStateStore.getInstance();
        session.loadFromStorage();
        session.currentAct = s.act;
        session.leaderId = activeCharId;
        this.cameras.main.fade(300, 0, 0, 0);
        this.time.delayedCall(320, () => {
          const cfg = this.getContinueLoadingConfig(s.act);
          this.scene.start('LoadingScene', {
            targetScene: 'GameScene',
            targetData: {
              characterId: activeCharId,
              scenarioIndex: s.act
            },
            imageKey: cfg.image,
            chapterTitle: cfg.title,
            storyText: cfg.story,
            tipText: cfg.tip,
            minDurationMs: 2000
          });
        });
      });

      this.activeModalContainer?.add([rowBg, tagText, nameText, subText]);
      if (badge && this.activeModalContainer) this.activeModalContainer.add(badge);
    });

    // Close button
    const closeBtn = this.add.text(0, 142, '[ VOLVER AL MENÚ ]', {
      fontFamily: 'monospace',
      fontSize: '9.5px',
      color: '#bba8d4',
      backgroundColor: '#1b1226',
      padding: { x: 10, y: 4 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    closeBtn.on('pointerover', () => closeBtn.setColor('#ffd700'));
    closeBtn.on('pointerout', () => closeBtn.setColor('#bba8d4'));
    closeBtn.on('pointerdown', (p: Phaser.Input.Pointer) => {
      p.event.stopPropagation();
      this.closeModal();
    });

    this.activeModalContainer?.add(closeBtn);
  }

  /** Read unified 2D ↔ 3D checkpoint from CrossModeSaveBridge or legacy litd_checkpoint. */
  private loadCheckpoint(): { characterId: string; scenarioIndex: number; timestamp: number } | null {
    const unified = CrossModeSaveBridge.readSnapshot();
    if (unified) {
      return {
        characterId: unified.leaderId,
        scenarioIndex: unified.scenarioIndex,
        timestamp: unified.timestamp
      };
    }
    try {
      const raw = localStorage.getItem('litd_checkpoint');
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data && data.characterId && data.scenarioIndex) return data;
    } catch { /* corrupted or private browsing */ }
    return null;
  }

  /** Loading-screen config for resuming from a checkpoint. */
  private getContinueLoadingConfig(scenarioIndex: number): { image: string; title: string; story: string; tip: string } {
    const configs: Record<number, { image: string; title: string; story: string; tip: string }> = {
      1: {
        image: 'loading_pyre_remains',
        title: 'ACTO I — OAKHAVEN: LAS HOGUERAS DE LA INQUISICIÓN',
        story: '«Retomarás la lucha en las calles de Oakhaven. Los Acechadores de Ceniza y la Madre Morwenna siguen amenazando la aldea. Elowen te espera cerca del jardín.»',
        tip: '«Shalem: Habla con Elowen [E] para recibir su bendición y con el Padre Cedric para obtener el Rosario de Madera.»'
      },
      2: {
        image: 'loading_belltower_crucible',
        title: 'ACTO II — EL CAMPANARIO Y EL GRANERO DEL SUR',
        story: '«Retomarás la gesta en el Campanario. Elowen resiste el tormento de la sal gruesa en lo alto de la torre. El Colmillo del Sauce Negro aguarda bajo la losa del granero.»',
        tip: '«Shalem: Elowen te entregará su pájaro de madera [E] con el mensaje que guiará la fuga hacia el norte.»'
      },
      3: {
        image: 'loading_bridge_journey',
        title: 'ACTO III — EL GRAN PUENTE: EL CAMINO DE LOS HEREJES',
        story: '«Retomarás el asedio en el Gran Puente de Piedra. El convoy de refugiados de Martín y Tobías intenta cruzar el desfiladero mientras el Capitán Áureo Vane bloquea el paso.»',
        tip: '«Táctica de Combate: Los caballeros áureos portan escudos de torre. ¡Usa ataques pesados [K] o contraataques con Parry [L]!»'
      },
      4: {
        image: 'loading_londinium_gate',
        title: 'ACTO IV — LONDINIUM: LA CIUDADELA DORADA',
        story: '«Retomarás el asalto a la Ciudadela Dorada. Elowen permanece encadenada en las mazmorras de Londinium. El Rex Malphas aguarda en su trono astral.»',
        tip: '«Shalem: Busca a Elowen en las mazmorras [E] antes de enfrentar al falso rey. ¡Su bendición te dará fuerzas!»'
      },
      5: {
        image: 'loading_inverted_cathedral',
        title: 'ACTO V — LA CATEDRAL INVERTIDA: EL SOL DEL ABISMO',
        story: '«Retomarás la batalla en la Catedral Invertida. Elowen ofrece su Gota de Luz Divina para forjar Alba Gris. El demonio primordial Astaroth te espera.»',
        tip: '«Shalem: Habla con Elowen [E] antes del combate final. Su bendición despierta la Onda Sagrada en Alba Gris.»'
      },
      6: {
        image: 'loading_first_dawn_oakhaven',
        title: 'EPÍLOGO — OAKHAVEN: EL PRIMER AMANECER',
        story: '«Por primera vez en dieciocho inviernos, la luz cálida del amanecer baña las colinas de Oakhaven. Las dieciséis flores blancas florecen junto al Viejo Roble.»',
        tip: '«Shalem: Conversa con Elowen, Cedric y tus compañeros [E], y cruza el Arco Dorado al este para ver los Créditos Finales.»'
      }
    };
    return configs[scenarioIndex] || configs[1];
  }
}
