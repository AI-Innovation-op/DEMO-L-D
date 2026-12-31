import Phaser from 'phaser';
import { Character } from '../../domain/character/Character';
import { ARROW_ORDER_2D, ARROW_SPECS_2D, ArrowType2D } from '../../domain/combat/Combat2DFluidity';
import { ProphecyRepository } from '../../domain/mission/Mission';
import { Weapon } from '../../domain/weapon/Weapon';
import { WebAudioSoundAdapter } from '../../infrastructure/audio/WebAudioSoundAdapter';
import { resolveArrowIconKey2D, resolveWeaponIconKey2D } from '../assets/VisualPackCatalog';
import { configureHDSceneCamera, drawGothicOrnamentFrame } from '../ui/CrispTextPipeline';

export interface InventorySceneData {
  player: Character;
  allyChar?: Character;
  prophecy?: ProphecyRepository;
  unlockedWeaponIds?: string[];
  hasRosarioCedric?: boolean;
  activeArrowType?: ArrowType2D;
  balmsCount?: number;
  maxBalms?: number;
  onSelectArrowType?: (arrow: ArrowType2D) => void;
}

interface WeaponSlotRow {
  id: string;
  name: string;
  effect: string;
  weapon: Weapon;
  rowBg: Phaser.GameObjects.Rectangle;
  iconFrame: Phaser.GameObjects.Rectangle;
  iconImg?: Phaser.GameObjects.Image;
  titleText: Phaser.GameObjects.Text;
  effectText: Phaser.GameObjects.Text;
  stateBadge: Phaser.GameObjects.Text;
}

export class InventoryScene extends Phaser.Scene {
  private player!: Character;
  private thomasChar!: Character;
  private prophecy!: ProphecyRepository;
  private unlockedWeaponIds: string[] = ['short_sword'];
  private hasRosarioCedric: boolean = false;
  private activeArrowType: ArrowType2D = 'abyssal';
  private balmsCount: number = 3;
  private maxBalms: number = 3;
  private onSelectArrowType?: (arrow: ArrowType2D) => void;
  private audio: WebAudioSoundAdapter = WebAudioSoundAdapter.getInstance();

  private weaponRows: WeaponSlotRow[] = [];
  private arrowPills: Array<{
    type: ArrowType2D;
    bg: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.Text;
  }> = [];

  constructor() {
    super('InventoryScene');
  }

  public init(data: InventorySceneData): void {
    this.player = data.player;
    const candidateAlly = data.allyChar;
    this.thomasChar = this.player.id === 'thomas'
      ? this.player
      : (candidateAlly && candidateAlly.id === 'thomas' ? candidateAlly : this.player);
    this.prophecy = data.prophecy || new ProphecyRepository();
    this.unlockedWeaponIds = data.unlockedWeaponIds || ['short_sword', 'lamento_oakhaven'];
    this.hasRosarioCedric = data.hasRosarioCedric ?? false;
    this.activeArrowType = data.activeArrowType || 'abyssal';
    this.balmsCount = data.balmsCount ?? 3;
    this.maxBalms = data.maxBalms ?? 3;
    this.onSelectArrowType = data.onSelectArrowType;
    this.weaponRows = [];
    this.arrowPills = [];
  }

  public create(): void {
    configureHDSceneCamera(this);

    // Dim obsidian backdrop
    this.add.rectangle(320, 180, 640, 360, 0x07050f, 0.94);

    // Main Modal Frame with Celtic gold borders & corner finials
    drawGothicOrnamentFrame(this, 20, 12, 600, 336, 1, {
      bgColor: 0x110a1e,
      bgAlpha: 0.98,
      outerStroke: 0xd4af37
    });

    // Header Title
    this.add.text(320, 27, '✦ ARSENAL CANÓNICO, CARCAJ DEL SAUCE Y PROFECÍA ORIGINAL ✦', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '11px',
      color: '#ffd700',
      stroke: '#000000',
      strokeThickness: 2.5,
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(3);

    this.add.rectangle(320, 39, 564, 1, 0x6b4d8f, 0.85).setDepth(2);

    // =========================================================
    // LEFT COLUMN: 6 CANONICAL WEAPONS + ARROWS & RELICS (x: 34..322)
    // =========================================================
    this.add.text(178, 50, '— ARSENAL DE THOMAS (CLIC O [1–6] PARA EQUIPAR) —', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#e5d6f7',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(3);

    const weaponsCatalog = [
      { id: 'short_sword', name: '1. Espada Corta del Monaguillo', effect: '«Ascua Prestada» · Hollín explosivo al esquivar', weapon: Weapon.createShortSword() },
      { id: 'lamento_oakhaven', name: '2. Lamento de Oakhaven', effect: '«Cosecha de Culpa» · +5 HP en remates y combos', weapon: Weapon.createLamentoOakhaven() },
      { id: 'colmillo_sauce', name: '3. Colmillo del Sauce Negro', effect: '«Eco del Aquelarre» · Sombra de Lyra repite el tajo', weapon: Weapon.createColmilloSauce() },
      { id: 'falso_veredicto', name: '4. Falso Veredicto (Mandoble)', effect: '«Peso de la Conciencia» · Quiebra escudos de torre', weapon: Weapon.createFalsoVeredicto() },
      { id: 'espejismo_oro', name: '5. Espejismo de Oro y Humo', effect: '«Paso Astral» · Esquiva veloz entre niebla púrpura', weapon: Weapon.createEspejismoOro() },
      { id: 'alba_gris', name: '6. Alba Gris (Espada del Alba)', effect: '«Luz en las Tinieblas» · Onda dual sagrada y abisal', weapon: Weapon.createAlbaGris() }
    ];

    weaponsCatalog.forEach((w, idx) => {
      const cy = 74 + idx * 30;
      const rowBg = this.add.rectangle(178, cy, 286, 27, 0x181028, 0.95)
        .setStrokeStyle(1, 0x4d356b)
        .setDepth(2);

      const iconFrame = this.add.rectangle(50, cy, 22, 22, 0x0d0817, 0.98)
        .setStrokeStyle(1, 0x6a4b8f)
        .setDepth(3);

      const iconKey = resolveWeaponIconKey2D(w.id);
      let iconImg: Phaser.GameObjects.Image | undefined;
      if (this.textures.exists(iconKey)) {
        iconImg = this.add.image(50, cy, iconKey).setDisplaySize(18, 18).setDepth(4);
      }

      const titleText = this.add.text(66, cy - 5, w.name, {
        fontFamily: 'Cinzel, sans-serif',
        fontSize: '8px',
        color: '#e0d2f0',
        fontStyle: 'bold'
      }).setOrigin(0, 0.5).setDepth(4);

      const effectText = this.add.text(66, cy + 5.5, w.effect, {
        fontFamily: 'sans-serif',
        fontSize: '7px',
        color: '#a896c4'
      }).setOrigin(0, 0.5).setDepth(4);

      const stateBadge = this.add.text(314, cy, '', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#ffd700',
        fontStyle: 'bold'
      }).setOrigin(1, 0.5).setDepth(4);

      rowBg.setInteractive({ useHandCursor: true });
      rowBg.on('pointerover', () => {
        if (this.unlockedWeaponIds.includes(w.id)) {
          rowBg.setFillStyle(0x281942, 0.98);
        }
      });
      rowBg.on('pointerout', () => this.refreshWeaponsUI());
      rowBg.on('pointerdown', () => this.tryEquipWeaponIndex(idx));

      this.weaponRows.push({
        id: w.id,
        name: w.name,
        effect: w.effect,
        weapon: w.weapon,
        rowBg,
        iconFrame,
        iconImg,
        titleText,
        effectText,
        stateBadge
      });
    });

    this.refreshWeaponsUI();

    // Khaterine Quiver Strip (3 Arrow Icons)
    this.add.text(178, 250, '— CARCAJ DE KHATERINE [R] —', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(3);

    ARROW_ORDER_2D.forEach((arrowId, idx) => {
      const ax = 82 + idx * 96;
      const ay = 270;
      const spec = ARROW_SPECS_2D[arrowId];
      const pillBg = this.add.rectangle(ax, ay, 92, 22, 0x181028, 0.95)
        .setStrokeStyle(1, 0x563c78)
        .setDepth(2)
        .setInteractive({ useHandCursor: true });

      const arrowIconKey = resolveArrowIconKey2D(arrowId);
      if (this.textures.exists(arrowIconKey)) {
        this.add.image(ax - 35, ay, arrowIconKey).setDisplaySize(14, 14).setDepth(4);
      }

      const pillLabel = this.add.text(ax + 8, ay, spec.shortName, {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#e5d8f7',
        fontStyle: 'bold'
      }).setOrigin(0.5).setDepth(4);

      pillBg.on('pointerdown', () => {
        this.activeArrowType = arrowId;
        this.audio.playArrowSwitch();
        this.onSelectArrowType?.(arrowId);
        this.refreshArrowsUI();
      });

      this.arrowPills.push({ type: arrowId, bg: pillBg, label: pillLabel });
    });
    this.refreshArrowsUI();

    // Relic & Balms Strip (Bottom Left)
    const relicBg = this.add.rectangle(178, 304, 286, 30, 0x171026, 0.95)
      .setStrokeStyle(1, this.hasRosarioCedric ? 0xd4af37 : 0x4b3566)
      .setDepth(2);
    void relicBg;

    if (this.textures.exists('icon_jude_rosary')) {
      const rosImg = this.add.image(50, 304, 'icon_jude_rosary').setDisplaySize(20, 20).setDepth(4);
      if (!this.hasRosarioCedric) rosImg.setTint(0x4a3b5e).setAlpha(0.55);
    }

    this.add.text(
      66,
      298,
      this.hasRosarioCedric ? 'ROSARIO DE MADERA DE SAN JUDAS' : 'RELIQUIA PENDIENTE (PADRE CEDRIC)',
      {
        fontFamily: 'Cinzel, monospace',
        fontSize: '7.5px',
        color: this.hasRosarioCedric ? '#92f7b0' : '#7b6a94',
        fontStyle: 'bold'
      }
    ).setOrigin(0, 0.5).setDepth(4);

    this.add.text(
      66,
      310,
      this.hasRosarioCedric
        ? `+10% Defensa y Postura  ·  Bálsamos [H]: ${this.balmsCount}/${this.maxBalms}`
        : `Habla con Padre Cedric en Oakhaven  ·  Bálsamos [H]: ${this.balmsCount}/${this.maxBalms}`,
      {
        fontFamily: 'sans-serif',
        fontSize: '7px',
        color: '#c4b5db'
      }
    ).setOrigin(0, 0.5).setDepth(4);

    if (this.textures.exists('icon_maiden_balm')) {
      this.add.image(306, 304, 'icon_maiden_balm').setDisplaySize(18, 18).setDepth(4);
    }

    // Vertical Separator
    this.add.rectangle(332, 182, 1, 272, 0x4e356e, 0.85).setDepth(2);

    // =========================================================
    // RIGHT COLUMN: ACTIVE HERO MEDALLION + 3 PROPHECY TABLETS (x: 344..606)
    // =========================================================
    this.buildRightColumn();

    // Bottom Close Bar
    const closeBtn = this.add.text(320, 334, '★ [I] / [P] / [ESC] o Clic aquí para volver a Albion ★', {
      fontFamily: 'Cinzel, monospace',
      fontSize: '8.5px',
      color: '#ffd700',
      backgroundColor: '#281640',
      padding: { x: 10, y: 3 }
    }).setOrigin(0.5).setDepth(5).setInteractive({ useHandCursor: true });

    closeBtn.on('pointerover', () => closeBtn.setColor('#ffffff'));
    closeBtn.on('pointerout', () => closeBtn.setColor('#ffd700'));
    closeBtn.on('pointerdown', () => this.closeInventory());

    // Keyboard bindings
    this.input.keyboard?.on('keydown-P', () => this.closeInventory());
    this.input.keyboard?.on('keydown-I', () => this.closeInventory());
    this.input.keyboard?.on('keydown-TAB', () => this.closeInventory());
    this.input.keyboard?.on('keydown-ESC', () => this.closeInventory());
    this.input.keyboard?.on('keydown-ONE', () => this.tryEquipWeaponIndex(0));
    this.input.keyboard?.on('keydown-TWO', () => this.tryEquipWeaponIndex(1));
    this.input.keyboard?.on('keydown-THREE', () => this.tryEquipWeaponIndex(2));
    this.input.keyboard?.on('keydown-FOUR', () => this.tryEquipWeaponIndex(3));
    this.input.keyboard?.on('keydown-FIVE', () => this.tryEquipWeaponIndex(4));
    this.input.keyboard?.on('keydown-SIX', () => this.tryEquipWeaponIndex(5));
    this.input.keyboard?.on('keydown-R', () => {
      const nextIdx = (ARROW_ORDER_2D.indexOf(this.activeArrowType) + 1) % ARROW_ORDER_2D.length;
      this.activeArrowType = ARROW_ORDER_2D[nextIdx];
      this.audio.playArrowSwitch();
      this.onSelectArrowType?.(this.activeArrowType);
      this.refreshArrowsUI();
    });
  }

  private buildRightColumn(): void {
    // Active Hero Medallion & Stats Card
    this.add.rectangle(475, 76, 260, 52, 0x181028, 0.96)
      .setStrokeStyle(1, 0x8d6c34)
      .setDepth(2);

    const portraitKey = this.player.id === 'khaterine' ? 'portrait_khaterine' : 'portrait_thomas';
    this.add.rectangle(372, 76, 42, 42, 0x0b0714, 0.98)
      .setStrokeStyle(1.5, 0xd4af37)
      .setDepth(3);
    if (this.textures.exists(portraitKey)) {
      this.add.image(372, 76, portraitKey).setDisplaySize(38, 38).setDepth(4);
    }

    const heroTitle = this.player.id === 'khaterine'
      ? 'KHATERINE DEL SAUCE NEGRO'
      : 'THOMAS DE OAKHAVEN';
    this.add.text(400, 62, `${heroTitle}  ·  NV. ${this.player.levelUp.level}`, {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0, 0.5).setDepth(4);

    const hp = Math.round(this.player.stats.health);
    const maxHp = Math.round(this.player.stats.maxHealth);
    const pos = Math.round(this.player.stats.posture);
    const maxPos = Math.round(this.player.stats.maxPosture);
    const weaponAtk = this.thomasChar.disarmManager.getCurrentWeapon().baseDamage;

    this.add.text(
      400,
      76,
      `HP: ${hp}/${maxHp}  ·  Guardia: ${pos}/${maxPos}`,
      {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#e5dcf5'
      }
    ).setOrigin(0, 0.5).setDepth(4);

    this.add.text(
      400,
      90,
      `ATQ Base: ${this.player.stats.attackPower} (+${weaponAtk} Arma)  ·  VEL: ${Math.round(this.player.stats.speed)}`,
      {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#9ef2c3'
      }
    ).setOrigin(0, 0.5).setDepth(4);

    // Prophecy Header
    this.add.text(475, 114, '— PROFECÍA ORIGINAL PROHIBIDA —', {
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: '8.5px',
      color: '#ffd700',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(3);

    const t1Unlocked = true;
    const t2Unlocked =
      this.prophecy.isComplete() ||
      this.unlockedWeaponIds.includes('colmillo_sauce') ||
      this.unlockedWeaponIds.includes('falso_veredicto');
    const t3Unlocked =
      this.prophecy.isComplete() ||
      this.unlockedWeaponIds.includes('espejismo_oro') ||
      this.unlockedWeaponIds.includes('alba_gris');

    this.createTabletBox(475, 154, 'TABLILLA I · DON DEL PADRE CEDRIC', [
      '«Cuando los pastores vistan piel de lobo',
      'y alimenten las hogueras con la fe de los inocentes,',
      'de las cenizas del Abismo brotará una semilla de dos sangres.»'
    ], t1Unlocked);

    this.createTabletBox(475, 220, 'TABLILLA II · MEMORIA DEL SAUCE Y EL PUENTE', [
      '«Temed a los que rezan bajo el sol,',
      'pues su virtud es la máscara del vacío;',
      'mas buscad al hijo de la sombra que defienda al caído...»'
    ], t2Unlocked);

    this.createTabletBox(475, 286, 'TABLILLA III · EL VERSO FINAL DEL ABISMO', [
      '«Pues cuando el trono de oro se pudra y el cielo llore ceniza,',
      'solo la Oscuridad que elija amar',
      'será la única Luz en las Tinieblas.»'
    ], t3Unlocked);
  }

  private createTabletBox(x: number, y: number, title: string, lines: string[], isUnlocked: boolean): void {
    this.add.rectangle(x, y, 260, 60, 0x170f26, 0.96)
      .setStrokeStyle(1, isUnlocked ? 0xd4af37 : 0x463159)
      .setDepth(2);

    if (this.textures.exists('icon_prophecy_tablet')) {
      const tabIcon = this.add.image(x - 114, y, 'icon_prophecy_tablet').setDisplaySize(20, 20).setDepth(4);
      if (!isUnlocked) {
        tabIcon.setTint(0x47385c).setAlpha(0.5);
      }
    }

    this.add.text(x + 8, y - 20, title, {
      fontFamily: 'Cinzel, monospace',
      fontSize: '7.5px',
      color: isUnlocked ? '#ffd700' : '#6f5a87',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(4);

    const textToDisplay = isUnlocked
      ? lines.join('\n')
      : 'Fragmento sellado por el Santo Oficio.\nAvanza en la campaña para restaurar esta tablilla.';

    this.add.text(x + 10, y + 4, textToDisplay, {
      fontFamily: 'serif',
      fontSize: '7.5px',
      color: isUnlocked ? '#f0e6ff' : '#615078',
      fontStyle: isUnlocked ? 'italic' : 'normal',
      align: 'center',
      lineSpacing: 2,
      wordWrap: { width: 222 }
    }).setOrigin(0.5).setDepth(4);
  }

  private tryEquipWeaponIndex(index: number): void {
    const row = this.weaponRows[index];
    if (!row) return;
    if (!this.unlockedWeaponIds.includes(row.id)) {
      this.audio.playSfx('warning');
      return;
    }
    this.audio.playSfx('menu_select');
    if (row.id === 'lamento_oakhaven') {
      this.audio.playCenserSwing();
    } else {
      this.audio.playWeaponThrowSound();
    }
    this.thomasChar.disarmManager.setEquippedPrimary(row.weapon);
    this.refreshWeaponsUI();
  }

  private refreshWeaponsUI(): void {
    const currentId = this.thomasChar.disarmManager.getCurrentWeapon().id;
    for (const row of this.weaponRows) {
      const isUnlocked = this.unlockedWeaponIds.includes(row.id);
      const isCurrent = row.id === currentId;

      if (!isUnlocked) {
        row.rowBg.setFillStyle(0x120c1e, 0.88).setStrokeStyle(1, 0x342449);
        row.iconFrame.setStrokeStyle(1, 0x38284d);
        row.iconImg?.setTint(0x3f3254).setAlpha(0.5);
        row.titleText.setColor('#66547d');
        row.effectText.setText('Arma aún no forjada en la travesía').setColor('#504166');
        row.stateBadge.setText('SELLADA').setColor('#66547d');
      } else if (isCurrent) {
        row.rowBg.setFillStyle(0x2b1947, 0.98).setStrokeStyle(1.5, 0xffd700);
        row.iconFrame.setStrokeStyle(1.5, 0xffd700);
        row.iconImg?.clearTint().setAlpha(1);
        row.titleText.setColor('#ffd700');
        row.effectText.setText(row.effect).setColor('#e4d5fa');
        row.stateBadge.setText('★ EQUIPADA').setColor('#92f7b0');
      } else {
        row.rowBg.setFillStyle(0x181028, 0.95).setStrokeStyle(1, 0x5c4080);
        row.iconFrame.setStrokeStyle(1, 0x7c5ca6);
        row.iconImg?.clearTint().setAlpha(1);
        row.titleText.setColor('#ebe0fa');
        row.effectText.setText(row.effect).setColor('#b2a0cf');
        row.stateBadge.setText('EQUIPAR').setColor('#cbb6eb');
      }
    }
  }

  private refreshArrowsUI(): void {
    for (const pill of this.arrowPills) {
      const active = pill.type === this.activeArrowType;
      pill.bg
        .setFillStyle(active ? 0x2c1a47 : 0x181028, 0.97)
        .setStrokeStyle(active ? 1.5 : 1, active ? 0xffd700 : 0x563c78);
      pill.label.setColor(active ? '#ffd700' : '#cbb8e6');
    }
  }

  private closeInventory(): void {
    this.audio.playSfx('menu_select');
    this.scene.stop('InventoryScene');
    this.scene.resume('GameScene');
  }
}
