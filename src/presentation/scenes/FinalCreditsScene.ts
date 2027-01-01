import Phaser from 'phaser';
import { CharacterId } from '../../domain/character/CharacterEnums';
import { SessionStateStore } from '../../domain/save/SessionStateStore';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import { resolveWeaponIconKey2D } from '../assets/VisualPackCatalog';
import { configureHDSceneCamera, drawGothicOrnamentFrame } from '../ui/CrispTextPipeline';

export interface FinalCreditsSceneData {
  characterId?: CharacterId;
  unlockedWeaponIds?: string[];
  fromTitle?: boolean;
}

interface CastSpotlightEntry {
  name: string;
  role: string;
  portraitKey: string;
  fate: string;
}

const CANONICAL_CAST_SPOTLIGHTS: readonly CastSpotlightEntry[] = [
  {
    name: 'THOMAS DE OAKHAVEN',
    role: 'El Portador de Alba Gris · Semilla de Dos Sangres',
    portraitKey: 'portrait_thomas',
    fate: 'Rechazó el Trono Invertido y unió su fuego abisal con la luz de Elowen para abrir el Primer Amanecer.'
  },
  {
    name: 'KHATERINE DEL SAUCE NEGRO',
    role: 'Última Cazadora del Aquelarre · Guardiana del Eco',
    portraitKey: 'portrait_khaterine',
    fate: 'Honró la memoria de Lyra y quebró las mentiras reales de Alaric con las flechas del Sauce Negro.'
  },
  {
    name: 'ELOWEN LA DONCELLA DEL ALBA',
    role: 'Luz tras la Sal · Voz del Viejo Roble',
    portraitKey: 'portrait_elowen',
    fate: 'Dieciocho inviernos de penitencia florecieron en dieciséis flores blancas bajo el primer sol de Oakhaven.'
  },
  {
    name: 'SHALEM · GRAN MARQUÉS DE LAS BRASAS',
    role: 'Consejero Felino & León Abisal Desatado',
    portraitKey: 'portrait_shalem_lion',
    fate: 'Desgarró las sombras de Astaroth y reclamó al fin su merecido plato de sardinas al sol de la colina.'
  },
  {
    name: 'PADRE CEDRIC DE SAN JUDAS',
    role: 'Párroco Humilde · Guardián de la Primera Tablilla',
    portraitKey: 'portrait_cedric',
    fate: 'Custodió la fe compasiva frente al fanatismo de las hogueras y bendijo la partida con su rosario de madera.'
  },
  {
    name: 'MARTÍN EL ARMERO & TOBÍAS',
    role: 'Rebeldes del Gran Puente · Escudo de los Desterrados',
    portraitKey: 'portrait_martin_tobias',
    fate: 'Guiaron a las familias liberadas hacia las granjas del sur tras quebrar el asedio áureo.'
  },
  {
    name: 'ECO DE LYRA',
    role: 'Mártir de la Luna Roja · Madre de Elowen',
    portraitKey: 'portrait_lyra_echo',
    fate: 'Su último aliento de amor otorgó el Libre Albedrío y resonó en cada tajo del Colmillo del Sauce.'
  },
  {
    name: 'MADRE MORWENNA & EL INQUISIDOR HUECO',
    role: 'Vigías del Crisol y de las Criptas de San Judas',
    portraitKey: 'portrait_morwenna_phase2',
    fate: 'Sus hogueras de culpa se extinguieron cuando la verdad de la Profecía Original salió de las sombras.'
  },
  {
    name: 'GUARDIÁN DEL CRISOL & CAPITÁN VANE',
    role: 'Coloso del Campanario y Bastión del Gran Puente',
    portraitKey: 'portrait_captain_vane',
    fate: 'Ni el bronce fundido ni los escudos de torre pudieron detener la marcha hacia Londinium.'
  },
  {
    name: 'REX MALPHAS (ALARIC) & ASTAROTH',
    role: 'El Rey de los Espejos y el Sol del Abismo',
    portraitKey: 'portrait_astaroth',
    fate: 'El pacto de miedo que encadenó a Albion durante dieciocho años se disolvió ante el filo de Alba Gris.'
  }
];

export class FinalCreditsScene extends Phaser.Scene {
  private characterId: CharacterId = 'thomas';
  private unlockedWeaponIds: string[] = [];
  private fromTitle: boolean = false;
  private audio!: WebAudioSoundAdapter;

  private spotlightIndex: number = 0;
  private spotlightTimer?: Phaser.Time.TimerEvent;
  private spotlightPortrait!: Phaser.GameObjects.Image;
  private spotlightNameText!: Phaser.GameObjects.Text;
  private spotlightRoleText!: Phaser.GameObjects.Text;
  private spotlightFateText!: Phaser.GameObjects.Text;
  private spotlightCounterText!: Phaser.GameObjects.Text;

  private scrollContainer!: Phaser.GameObjects.Container;
  private scrollY: number = 0;
  private minScrollY: number = -420;
  private maxScrollY: number = 20;
  private isAutoScrolling: boolean = true;
  private isExiting: boolean = false;

  private keyUp?: Phaser.Input.Keyboard.Key;
  private keyDown?: Phaser.Input.Keyboard.Key;
  private keyW?: Phaser.Input.Keyboard.Key;
  private keyS?: Phaser.Input.Keyboard.Key;
  private keyEsc?: Phaser.Input.Keyboard.Key;
  private keyEnter?: Phaser.Input.Keyboard.Key;

  constructor() {
    super('FinalCreditsScene');
  }

  public init(data?: FinalCreditsSceneData): void {
    const session = SessionStateStore.getInstance();
    session.loadFromStorage();
    this.characterId = data?.characterId || session.leaderId || 'thomas';
    this.fromTitle = data?.fromTitle ?? false;
    this.audio = WebAudioSoundAdapter.getInstance();
    this.spotlightIndex = 0;
    this.isAutoScrolling = true;
    this.isExiting = false;

    const defaultWeapons = this.fromTitle
      ? ['short_sword', 'lamento_oakhaven', 'colmillo_sauce', 'falso_veredicto', 'espejismo_oro', 'alba_gris']
      : ['short_sword', 'lamento_oakhaven', 'colmillo_sauce', 'falso_veredicto', 'espejismo_oro', 'alba_gris'];

    this.unlockedWeaponIds = data?.unlockedWeaponIds && data.unlockedWeaponIds.length > 0
      ? data.unlockedWeaponIds
      : defaultWeapons;
  }

  public create(): void {
    configureHDSceneCamera(this);
    this.cameras.main.resetFX();
    this.cameras.main.fadeIn(500, 0, 0, 0);

    this.audio.playBgm('bgm_first_dawn_epilogue');

    // 1. Full HD 1280x720 Backdrop (`loading_first_dawn_oakhaven` mapped into 640x360 logical space)
    const bgKey = this.textures.exists('loading_first_dawn_oakhaven')
      ? 'loading_first_dawn_oakhaven'
      : (this.textures.exists('bg_oakhaven_dawn') ? 'bg_oakhaven_dawn' : 'bg_oakhaven');
    this.add.image(320, 180, bgKey).setDisplaySize(640, 360).setAlpha(0.56).setDepth(0);

    // Warm golden dawn wash + subtle vignette for crisp readability
    this.add.rectangle(320, 180, 640, 360, 0x0b0714, 0.56).setDepth(1);
    if (this.textures.exists('fx_vignette')) {
      this.add.image(320, 180, 'fx_vignette').setDisplaySize(640, 360).setAlpha(0.68).setDepth(2);
    }

    // Floating golden dawn motes
    const moteTex = this.textures.exists('particle_dawn_petal') ? 'particle_dawn_petal' : 'particle_ember';
    if (this.textures.exists(moteTex)) {
      this.add.particles(0, 0, moteTex, {
        x: { min: 20, max: 620 },
        y: { min: 30, max: 340 },
        speedX: { min: 8, max: 24 },
        speedY: { min: -24, max: -8 },
        scale: { start: 0.85, end: 0.2 },
        alpha: { start: 0.75, end: 0 },
        tint: 0xffe494,
        lifespan: 3400,
        frequency: 180
      }).setDepth(3);
    }

    // 2. Top Header Banner
    drawGothicOrnamentFrame(this, 18, 8, 604, 28, 10, {
      bgColor: 0x120b1f,
      bgAlpha: 0.94,
      outerStroke: 0xe6c15a
    });

    if (this.textures.exists('icon_first_dawn_albion')) {
      this.add.image(36, 22, 'icon_first_dawn_albion').setDisplaySize(18, 18).setDepth(12);
      this.add.image(604, 22, 'icon_first_dawn_albion').setDisplaySize(18, 18).setDepth(12);
    }

    this.add.text(320, 22, '✦ THE LIGHT IN THE DARKNESS  ·  EL PRIMER AMANECER DE ALBION ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '10.5px',
      color: '#ffd700',
      fontStyle: 'bold',
      stroke: '#000000',
      strokeThickness: 2.5
    }).setOrigin(0.5).setDepth(12);

    // 3. LEFT STAGE: Living Dawn Diorama + Interactive Cast Spotlight (x: 18..268, y: 42..322)
    this.buildLeftCastStage();

    // 4. RIGHT STAGE: Journey Relics Summary + Clipped Scrolling Credits Roll (x: 278..622, y: 42..322)
    this.buildRightCreditsStage();

    // 5. Bottom Control Strip (y: 328..354)
    this.buildBottomBar();

    // 6. Keyboard & Mouse Wheel Controls
    this.setupInputs();
  }

  private buildLeftCastStage(): void {
    drawGothicOrnamentFrame(this, 18, 42, 250, 280, 10, {
      bgColor: 0x110b1d,
      bgAlpha: 0.93,
      outerStroke: 0xd4af37
    });

    this.add.text(143, 55, '— VIGILIA DEL PRIMER SOL —', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(12);

    // Mini diorama platform with the 4 protagonists animated together
    this.add.rectangle(143, 98, 224, 62, 0x1b122b, 0.9)
      .setStrokeStyle(1, 0x6a4c8c)
      .setDepth(11);

    if (this.textures.exists('fx_light_glow_soft')) {
      this.add.image(143, 96, 'fx_light_glow_soft')
        .setDisplaySize(190, 64)
        .setTint(0xffdf85)
        .setAlpha(0.26)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(11.5);
    }

    // Ground line inside diorama
    this.add.rectangle(143, 122, 206, 2, 0xc8a24a, 0.55).setDepth(11.6);

    const thomasKey = this.textures.exists('thomas_alba_gris_idle') ? 'thomas_alba_gris_idle' : 'thomas_idle';
    const khaterineKey = 'khaterine_idle';
    const elowenKey = this.textures.exists('elowen_dawn_idle') ? 'elowen_dawn_idle' : 'elowen_idle';
    const shalemKey = this.textures.exists('shalem_sit_idle') ? 'shalem_sit_idle' : 'shalem_cat';

    const spawnDioramaActor = (key: string, x: number, y: number, size: number, flipX: boolean = false) => {
      if (!this.textures.exists(key)) return;
      this.add.ellipse(x, y, size * 0.42, 6, 0x000000, 0.42).setDepth(12);
      const spr = this.add.sprite(x, y + 2, key, 0)
        .setOrigin(0.5, 0.94)
        .setDisplaySize(size, size)
        .setFlipX(flipX)
        .setDepth(13);
      if (this.anims.exists(key)) {
        spr.play(key);
      }
    };

    spawnDioramaActor(khaterineKey, 74, 121, 48, false);
    spawnDioramaActor(thomasKey, 120, 121, 50, false);
    spawnDioramaActor(shalemKey, 156, 122, 26, true);
    spawnDioramaActor(elowenKey, 198, 121, 44, true);

    // Cast Spotlight Header & Navigation
    this.add.text(143, 142, '— CRÓNICA DE LOS PROTAGONISTAS —', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8px',
      color: '#e5d4ff',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(12);

    // Portrait Medallion Box
    this.add.rectangle(70, 196, 68, 68, 0x0a0612, 0.96)
      .setStrokeStyle(1.5, 0xd4af37)
      .setDepth(12);

    this.spotlightPortrait = this.add.image(70, 196, CANONICAL_CAST_SPOTLIGHTS[0].portraitKey)
      .setDisplaySize(62, 62)
      .setDepth(13);

    this.spotlightNameText = this.add.text(112, 164, '', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold',
      wordWrap: { width: 146 }
    }).setDepth(13);

    this.spotlightRoleText = this.add.text(112, 186, '', {
      fontFamily: 'sans-serif',
      fontSize: '7.5px',
      color: '#c9b3eb',
      fontStyle: 'italic',
      wordWrap: { width: 146 }
    }).setDepth(13);

    this.spotlightFateText = this.add.text(32, 240, '', {
      fontFamily: 'serif',
      fontSize: '8px',
      color: '#f2eaff',
      lineSpacing: 2.5,
      wordWrap: { width: 222 }
    }).setDepth(13);

    // Prev / Next Spotlight Controls
    const prevBtn = this.add.text(44, 304, '◀ ANTERIOR', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#d8c5f2',
      backgroundColor: '#221536',
      padding: { x: 6, y: 3 }
    }).setOrigin(0, 0.5).setDepth(13).setInteractive({ useHandCursor: true });

    this.spotlightCounterText = this.add.text(143, 304, '1 / 10', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#ffd700'
    }).setOrigin(0.5).setDepth(13);

    const nextBtn = this.add.text(242, 304, 'SIGUIENTE ▶', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#d8c5f2',
      backgroundColor: '#221536',
      padding: { x: 6, y: 3 }
    }).setOrigin(1, 0.5).setDepth(13).setInteractive({ useHandCursor: true });

    prevBtn.on('pointerover', () => prevBtn.setColor('#ffd700'));
    prevBtn.on('pointerout', () => prevBtn.setColor('#d8c5f2'));
    prevBtn.on('pointerdown', () => this.stepSpotlight(-1, true));

    nextBtn.on('pointerover', () => nextBtn.setColor('#ffd700'));
    nextBtn.on('pointerout', () => nextBtn.setColor('#d8c5f2'));
    nextBtn.on('pointerdown', () => this.stepSpotlight(1, true));

    this.renderSpotlight(0);

    this.spotlightTimer = this.time.addEvent({
      delay: 4500,
      loop: true,
      callback: () => this.stepSpotlight(1, false)
    });
  }

  private stepSpotlight(delta: number, manual: boolean): void {
    if (manual) {
      this.audio.playSfx('menu_select');
      if (this.spotlightTimer) {
        this.spotlightTimer.reset({
          delay: 6500,
          loop: true,
          callback: () => this.stepSpotlight(1, false)
        });
      }
    }
    const total = CANONICAL_CAST_SPOTLIGHTS.length;
    this.spotlightIndex = (this.spotlightIndex + delta + total) % total;
    this.renderSpotlight(this.spotlightIndex);
  }

  private renderSpotlight(index: number): void {
    const entry = CANONICAL_CAST_SPOTLIGHTS[index];
    if (this.textures.exists(entry.portraitKey)) {
      this.spotlightPortrait.setTexture(entry.portraitKey).setDisplaySize(62, 62);
    }
    this.spotlightNameText.setText(entry.name);
    this.spotlightRoleText.setText(entry.role);
    this.spotlightFateText.setText(`«${entry.fate}»`);
    this.spotlightCounterText.setText(`${index + 1} / ${CANONICAL_CAST_SPOTLIGHTS.length}`);
  }

  private buildRightCreditsStage(): void {
    drawGothicOrnamentFrame(this, 278, 42, 344, 280, 10, {
      bgColor: 0x0f0a1b,
      bgAlpha: 0.94,
      outerStroke: 0xd4af37
    });

    // Top Summary Strip: Relics & Arsenal Forged
    this.add.text(450, 55, '— RELIQUIAS Y ARSENAL DE LA TRAVESÍA —', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(12);

    const weaponIds = [
      'short_sword',
      'lamento_oakhaven',
      'colmillo_sauce',
      'falso_veredicto',
      'espejismo_oro',
      'alba_gris'
    ];

    const relicShowcaseKeys = [
      ...weaponIds.map(id => ({
        tex: resolveWeaponIconKey2D(id),
        unlocked: this.unlockedWeaponIds.includes(id)
      })),
      { tex: 'icon_jude_rosary', unlocked: true },
      { tex: 'icon_carved_willow_bird', unlocked: true },
      { tex: 'icon_prophecy_tablet', unlocked: true },
      { tex: 'icon_first_dawn_albion', unlocked: true }
    ];

    const startIconX = 319;
    const spacingX = 29;
    relicShowcaseKeys.forEach((item, idx) => {
      const ix = startIconX + idx * spacingX;
      const iy = 78;
      this.add.rectangle(ix, iy, 23, 23, item.unlocked ? 0x1e1433 : 0x110c1c, 0.95)
        .setStrokeStyle(1, item.unlocked ? 0xd4af37 : 0x3e2d54)
        .setDepth(12);
      if (this.textures.exists(item.tex)) {
        const img = this.add.image(ix, iy, item.tex).setDisplaySize(18, 18).setDepth(13);
        if (!item.unlocked) {
          img.setTint(0x443659).setAlpha(0.55);
        }
      }
    });

    const heroLabel = this.characterId === 'khaterine' ? 'KHATERINE' : 'THOMAS';
    this.add.text(
      450,
      98,
      `Líder: ${heroLabel}  ·  Final Canónico: Alba Gris  ·  Tablillas: 3/3`,
      {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#b9f5d0'
      }
    ).setOrigin(0.5).setDepth(12);

    this.add.rectangle(450, 108, 316, 1, 0x6b4d8f, 0.85).setDepth(12);

    // Clipped Credits Viewport (x: 288..612, y: 112..312)
    const viewportX = 288;
    const viewportY = 112;
    const viewportW = 324;
    const viewportH = 200;

    const maskShape = this.make.graphics({ x: 0, y: 0 });
    maskShape.fillStyle(0xffffff);
    maskShape.fillRect(viewportX, viewportY, viewportW, viewportH);
    const mask = maskShape.createGeometryMask();

    this.scrollContainer = this.add.container(450, viewportY + 14).setDepth(13);
    this.scrollContainer.setMask(mask);

    const sections: Array<{ heading?: string; lines?: string[]; quote?: string }> = [
      {
        heading: 'DIRECCIÓN CREATIVA, HISTORIA Y ARTE ORIGINAL',
        lines: [
          'Kevin — Creador, Novela Original de 20 Capítulos,',
          'Dirección de Arte Pixel-Art HD-2D & Composición Musical Original'
        ]
      },
      {
        heading: ' CRÓNICA DE LOS CINCO ACTOS DE ALBION ',
        lines: [
          'Acto I · Oakhaven y las Criptas de San Judas (Caps. I–VI)',
          'Acto II · El Campanario de la Sal y el Granero Quemado (Caps. VII–IX)',
          'Acto III · El Gran Puente de Piedra y los Desterrados (Caps. X–XIII)',
          'Acto IV · Londinium y el Salón de los Espejos (Caps. XIV–XVII)',
          'Acto V · La Catedral Invertida y el Sol del Abismo (Caps. XVIII–XX)',
          'Epílogo · El Primer Amanecer sobre el Viejo Roble'
        ]
      },
      {
        heading: 'INGENIERÍA Y ARQUITECTURA DUAL 2D / 3D',
        lines: [
          'Modo 2D: Phaser 3.90 · Escenarios Panorámicos 2.5D & Crisp HD Pipeline',
          'Modo 3D: Three.js HD-2D · Cámara Anti-Oclusión & Iluminación Gótica',
          'Arquitectura: Domain-Driven Design (DDD) · TypeScript · Vitest',
          'Controles: Teclado / Ratón + Soporte Nativo para Gamepad USB'
        ]
      },
      {
        heading: 'DISEÑO DE COMBATE Y ARSENAL CANÓNICO',
        lines: [
          'Espada Corta · Lamento de Oakhaven · Colmillo del Sauce Negro',
          'Falso Veredicto · Espejismo de Oro y Humo · Alba Gris',
          'Arco del Sauce Negro (Flechas Abisales, Ígneas y de Plata Pura)',
          'Transformación Abisal de Shalem & Alquimia de la Doncella'
        ]
      },
      {
        heading: 'BANDA SONORA ORIGINAL Y AMBIENTACIÓN',
        lines: [
          'Tema Principal: «Epic Walk on the Albion» — Composición Original de Kevin',
          'Motor de Audio Híbrido (OST Real + Paisajes Sonoros WebAudio de 4 Canales)',
          'Efectos Acústicos de Acero, Fuego Sagrado, Campanas y Brisa del Alba'
        ]
      },
      {
        quote:
          '«Pues cuando el trono de oro se pudra y el cielo llore ceniza,\nsolo la Oscuridad que elija amar\nserá la única Luz en las Tinieblas.»'
      },
      {
        heading: 'GRACIAS POR JUGAR Y TRAER EL AMANECER A OAKHAVEN',
        lines: ['The Light in the Darkness · Edición Completa 2D & 3D']
      }
    ];

    let cursorY = 6;
    for (const sec of sections) {
      if (sec.heading) {
        const h = this.add.text(0, cursorY, `✦ ${sec.heading.trim()} ✦`, {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: '8.5px',
          color: '#ffd700',
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: 304 }
        }).setOrigin(0.5, 0);
        this.scrollContainer.add(h);
        cursorY += h.height + 5;
      }

      if (sec.lines) {
        for (const line of sec.lines) {
          const t = this.add.text(0, cursorY, line, {
            fontFamily: 'sans-serif',
            fontSize: '8px',
            color: '#e6dcf7',
            align: 'center',
            wordWrap: { width: 304 }
          }).setOrigin(0.5, 0);
          this.scrollContainer.add(t);
          cursorY += t.height + 3.5;
        }
      }

      if (sec.quote) {
        const qBg = this.add.rectangle(0, cursorY + 23, 298, 48, 0x1a112d, 0.92)
          .setStrokeStyle(1, 0xd4af37);
        const q = this.add.text(0, cursorY + 6, sec.quote, {
          fontFamily: 'Cinzel, Georgia, serif',
          fontSize: '8px',
          color: '#ffe89e',
          fontStyle: 'italic',
          align: 'center',
          lineSpacing: 3,
          wordWrap: { width: 286 }
        }).setOrigin(0.5, 0);
        this.scrollContainer.add([qBg, q]);
        cursorY += 56;
      }

      cursorY += 12;
    }

    this.scrollY = 0;
    this.maxScrollY = 18;
    this.minScrollY = -Math.max(120, cursorY - viewportH + 20);
  }

  private buildBottomBar(): void {
    drawGothicOrnamentFrame(this, 18, 328, 604, 24, 10, {
      bgColor: 0x100a1c,
      bgAlpha: 0.95,
      outerStroke: 0x9e7b36
    });

    this.add.text(30, 340, '♪ Epic Walk on the Albion — Kevin  ·  [←/→] Elenco  ·  [↑/↓] Créditos', {
      fontFamily: 'monospace',
      fontSize: '7.2px',
      color: '#ffe494'
    }).setOrigin(0, 0.5).setDepth(12);

    const returnBtnBg = this.add.rectangle(505, 340, 212, 18, 0x2c1845, 0.98)
      .setStrokeStyle(1, 0xd4af37)
      .setDepth(12.5)
      .setInteractive({ useHandCursor: true });

    const returnBtn = this.add.text(505, 340, '★ VOLVER AL TÍTULO [ENTER / ESC] ★', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '7.8px',
      color: '#ffd700'
    }).setOrigin(0.5).setDepth(13);

    returnBtnBg.on('pointerover', () => {
      returnBtnBg.setFillStyle(0x412366, 1);
      returnBtn.setColor('#ffffff');
    });
    returnBtnBg.on('pointerout', () => {
      returnBtnBg.setFillStyle(0x2c1845, 0.98);
      returnBtn.setColor('#ffd700');
    });
    returnBtnBg.on('pointerdown', () => this.returnToTitle());
  }

  private setupInputs(): void {
    this.keyUp = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.UP);
    this.keyDown = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN);
    this.keyW = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyS = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.keyEsc = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.keyEnter = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);

    this.input.keyboard?.on('keydown-LEFT', () => this.stepSpotlight(-1, true));
    this.input.keyboard?.on('keydown-A', () => this.stepSpotlight(-1, true));
    this.input.keyboard?.on('keydown-RIGHT', () => this.stepSpotlight(1, true));
    this.input.keyboard?.on('keydown-D', () => this.stepSpotlight(1, true));

    this.input.keyboard?.on('keydown-SPACE', () => {
      this.isAutoScrolling = !this.isAutoScrolling;
      this.audio.playSfx('menu_select');
    });

    this.input.keyboard?.on('keydown-ESC', () => this.returnToTitle());
    this.input.keyboard?.on('keydown-ENTER', () => this.returnToTitle());

    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number) => {
      this.scrollY = Phaser.Math.Clamp(this.scrollY - dy * 0.28, this.minScrollY, this.maxScrollY);
      this.applyScrollPosition();
    });
  }

  public update(_time: number, delta: number): void {
    if (this.isExiting || !this.scrollContainer) return;

    if (
      (this.keyEsc && Phaser.Input.Keyboard.JustDown(this.keyEsc)) ||
      (this.keyEnter && Phaser.Input.Keyboard.JustDown(this.keyEnter))
    ) {
      this.returnToTitle();
      return;
    }

    const dt = delta / 1000;
    let manualDir = 0;
    if (this.keyUp?.isDown || this.keyW?.isDown) manualDir += 1;
    if (this.keyDown?.isDown || this.keyS?.isDown) manualDir -= 1;

    if (manualDir !== 0) {
      this.scrollY = Phaser.Math.Clamp(this.scrollY + manualDir * 95 * dt, this.minScrollY, this.maxScrollY);
      this.applyScrollPosition();
    } else if (this.isAutoScrolling) {
      this.scrollY -= 16 * dt;
      if (this.scrollY < this.minScrollY) {
        this.scrollY = this.maxScrollY;
      }
      this.applyScrollPosition();
    }
  }

  private applyScrollPosition(): void {
    this.scrollContainer.y = 126 + this.scrollY;
  }

  private returnToTitle(): void {
    if (this.isExiting) return;
    this.isExiting = true;
    this.audio.playSfx('menu_select');
    this.cameras.main.fade(400, 0, 0, 0);
    this.time.delayedCall(420, () => {
      this.scene.start('TitleScene');
    });
  }
}
