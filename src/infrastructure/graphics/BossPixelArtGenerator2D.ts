import Phaser from 'phaser';

/**
 * Generates dedicated multi-frame pixel-art spritesheets (facing RIGHT ->) for:
 * - Act II Boss: El Guardián del Crisol de Bronce (`crucible_guardian_2d`, 4 frames x 96x96)
 * - Act III Boss: Capitán Áureo Vane (`captain_vane_2d`, 4 frames x 96x96)
 * - Act IV Boss: Rex Malphas / Rey Alaric (`rex_malphas_2d`, 4 frames x 96x96 compositing `boss_malphas` + astral halo & blade)
 * - Act V Boss: Astaroth, Padre de las Cenizas (`astaroth_titan_2d`, 4 frames x 128x128)
 * - Act V Cap. XX Ally: Shalem Forma Verdadera — León Abismal (`shalem_lion_2d`, 4 frames x 96x96)
 *
 * Automatically yields to external PNG sheets from `ESPECIFICACION_VISUAL_COMPLETA_2D_Y_UI.md`
 * whenever those files are placed in `public/assets/`.
 */
export class BossPixelArtGenerator2D {
  public static generateAll(scene: Phaser.Scene): void {
    this.generateCrucibleGuardian(scene);
    this.generateCaptainVane(scene);
    this.generateRexMalphas(scene);
    this.generateAstarothTitan(scene);
    this.generateShalemAbyssalLion(scene);
  }

  private static register4FrameAnims(
    scene: Phaser.Scene,
    texKey: string,
    cellW: number,
    cellH: number,
    idleKey: string,
    attackKey: string
  ): void {
    const tex = scene.textures.get(texKey);
    if (!tex || tex.key === '__MISSING') return;
    for (let i = 0; i < 4; i++) {
      if (!tex.has(String(i))) {
        tex.add(i, 0, i * cellW, 0, cellW, cellH);
      }
    }
    if (!scene.anims.exists(idleKey)) {
      scene.anims.create({
        key: idleKey,
        frames: [
          { key: texKey, frame: 0 },
          { key: texKey, frame: 1 },
          { key: texKey, frame: 2 },
          { key: texKey, frame: 1 }
        ],
        frameRate: 6,
        repeat: -1
      });
    }
    if (!scene.anims.exists(attackKey)) {
      scene.anims.create({
        key: attackKey,
        frames: [
          { key: texKey, frame: 2 },
          { key: texKey, frame: 3 },
          { key: texKey, frame: 3 },
          { key: texKey, frame: 0 }
        ],
        frameRate: 11,
        repeat: 0
      });
    }
  }

  /** Act II: Armored Bronze Furnace Colossus facing RIGHT (->) with molten slag hammer (4 x 96x96). */
  private static generateCrucibleGuardian(scene: Phaser.Scene): void {
    const key = 'crucible_guardian_2d';
    if (scene.textures.exists(key)) return;
    const W = 96;
    const H = 96;
    const c = scene.textures.createCanvas(key, W * 4, H);
    if (!c) return;
    const ctx = c.getContext();
    ctx.imageSmoothingEnabled = false;

    for (let f = 0; f < 4; f++) {
      const ox = f * W;
      const bob = f === 1 ? -2 : f === 2 ? -1 : 0;
      const isStrike = f === 3;

      // Boots & heavy iron greaves (grounded at y = 89)
      ctx.fillStyle = '#120e14';
      ctx.fillRect(ox + 30, 74, 12, 16);
      ctx.fillRect(ox + 48, 74, 13, 16);
      ctx.fillStyle = '#5c4328';
      ctx.fillRect(ox + 29, 84, 15, 6);
      ctx.fillRect(ox + 47, 84, 16, 6);

      // Forgemaster charred leather apron
      ctx.fillStyle = '#241612';
      ctx.fillRect(ox + 28, 48 + bob, 32, 30);
      ctx.fillStyle = '#3b241d';
      ctx.fillRect(ox + 31, 50 + bob, 26, 25);

      // Massive bronze-and-iron torso boiler armor
      ctx.fillStyle = '#1a1418';
      ctx.fillRect(ox + 24, 26 + bob, 40, 28);
      ctx.fillStyle = '#7d5923';
      ctx.fillRect(ox + 26, 28 + bob, 36, 24);
      ctx.fillStyle = '#b38336';
      ctx.fillRect(ox + 28, 29 + bob, 32, 5);

      // Glowing molten furnace chest grate (faces slightly right)
      ctx.fillStyle = '#260b06';
      ctx.fillRect(ox + 39, 34 + bob, 17, 14);
      ctx.fillStyle = f % 2 === 0 ? '#ff5511' : '#ff8822';
      ctx.fillRect(ox + 41, 36 + bob, 13, 10);
      ctx.fillStyle = '#ffe082';
      ctx.fillRect(ox + 44, 38 + bob, 7, 5);
      // Grate iron bars
      ctx.fillStyle = '#1c1414';
      ctx.fillRect(ox + 44, 34 + bob, 2, 14);
      ctx.fillRect(ox + 50, 34 + bob, 2, 14);

      // Riveted Pauldrons (left shoulder & forward right shoulder)
      ctx.fillStyle = '#5e4219';
      ctx.fillRect(ox + 18, 25 + bob, 12, 15);
      ctx.fillRect(ox + 58, 25 + bob, 13, 15);
      ctx.fillStyle = '#d4a24c';
      ctx.fillRect(ox + 20, 27 + bob, 3, 3);
      ctx.fillRect(ox + 64, 27 + bob, 3, 3);

      // Domed Bronze Foundry Helmet facing RIGHT (->)
      ctx.fillStyle = '#4a3314';
      ctx.fillRect(ox + 34, 11 + bob, 22, 17);
      ctx.fillStyle = '#8c6628';
      ctx.fillRect(ox + 36, 13 + bob, 19, 13);
      // Glowing visor slit on the RIGHT side of helmet
      ctx.fillStyle = '#140806';
      ctx.fillRect(ox + 43, 18 + bob, 13, 4);
      ctx.fillStyle = '#ff3d00';
      ctx.fillRect(ox + 45, 19 + bob, 10, 2);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(ox + 50, 19 + bob, 4, 2);

      // Molten Forge Hammer held on the RIGHT side
      if (!isStrike) {
        // Haft angled upward-right
        ctx.fillStyle = '#3d281a';
        ctx.fillRect(ox + 64, 22 + bob, 5, 52);
        // Massive Bronze & Slag Hammerhead at top-right
        ctx.fillStyle = '#291d1c';
        ctx.fillRect(ox + 55, 10 + bob, 24, 15);
        ctx.fillStyle = '#8a6224';
        ctx.fillRect(ox + 57, 12 + bob, 20, 11);
        ctx.fillStyle = '#ff6611';
        ctx.fillRect(ox + 62, 14 + bob, 12, 7);
        ctx.fillStyle = '#ffd97d';
        ctx.fillRect(ox + 66, 16 + bob, 6, 3);
      } else {
        // Frame 3: Devastating forward hammer slam to the RIGHT!
        ctx.fillStyle = '#3d281a';
        ctx.fillRect(ox + 54, 46, 26, 5);
        ctx.fillStyle = '#291d1c';
        ctx.fillRect(ox + 72, 38, 20, 24);
        ctx.fillStyle = '#ff5500';
        ctx.fillRect(ox + 75, 41, 15, 18);
        ctx.fillStyle = '#ffe599';
        ctx.fillRect(ox + 80, 46, 8, 9);
        // Molten splash sparks
        ctx.fillStyle = '#ff9922';
        ctx.fillRect(ox + 70, 74, 22, 6);
      }

      // Floating furnace sparks
      ctx.fillStyle = '#ffaa33';
      ctx.fillRect(ox + 48 + f * 3, 6 + (f % 2) * 3, 2, 2);
      ctx.fillRect(ox + 68 - f * 2, 8 + ((f + 1) % 2) * 4, 2, 2);
    }

    c.refresh();
    this.register4FrameAnims(scene, key, W, H, 'crucible_guardian_2d_idle', 'crucible_guardian_2d_attack');
  }

  /** Act III: Golden Sun Paladin Commander facing RIGHT (->) with monumental Tower Shield & Solar Greatsword (4 x 96x96). */
  private static generateCaptainVane(scene: Phaser.Scene): void {
    const key = 'captain_vane_2d';
    if (scene.textures.exists(key)) return;
    const W = 96;
    const H = 96;
    const c = scene.textures.createCanvas(key, W * 4, H);
    if (!c) return;
    const ctx = c.getContext();
    ctx.imageSmoothingEnabled = false;

    for (let f = 0; f < 4; f++) {
      const ox = f * W;
      const bob = f === 1 ? -1 : f === 2 ? -2 : 0;
      const isSlash = f === 3;

      // Flowing Ivory-White Commander Cape trailing LEFT
      ctx.fillStyle = '#8f8899';
      ctx.fillRect(ox + 16 - (f % 2) * 2, 28 + bob, 18, 52);
      ctx.fillStyle = '#e8e4f0';
      ctx.fillRect(ox + 18 - (f % 2) * 2, 28 + bob, 15, 48);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(ox + 18 - (f % 2) * 2, 73 + bob, 15, 3);

      // Golden Sabatons & Greaves (grounded at y = 89)
      ctx.fillStyle = '#6e5214';
      ctx.fillRect(ox + 32, 70, 10, 19);
      ctx.fillRect(ox + 46, 70, 11, 19);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(ox + 33, 72, 9, 15);
      ctx.fillRect(ox + 47, 72, 10, 15);

      // Burnished Gold Plate Cuirass & White Solar Tabard
      ctx.fillStyle = '#8a691c';
      ctx.fillRect(ox + 30, 29 + bob, 26, 42);
      ctx.fillStyle = '#f5f2fa';
      ctx.fillRect(ox + 34, 34 + bob, 18, 34);
      // Golden Sun Chalice emblem
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(ox + 40, 40 + bob, 7, 7);

      // Plumed Golden Greathelm facing RIGHT (->)
      ctx.fillStyle = '#c92a2a';
      ctx.fillRect(ox + 28, 7 + bob, 14, 9); // Crimson-gold crest plume sweeping back-left
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(ox + 32, 9 + bob, 12, 5);
      ctx.fillStyle = '#99741f';
      ctx.fillRect(ox + 35, 14 + bob, 18, 16);
      ctx.fillStyle = '#f0ca50';
      ctx.fillRect(ox + 37, 15 + bob, 15, 13);
      // T-visor facing RIGHT
      ctx.fillStyle = '#140e1a';
      ctx.fillRect(ox + 45, 20 + bob, 8, 2);
      ctx.fillRect(ox + 49, 20 + bob, 2, 7);

      if (!isSlash) {
        // Solar Greatsword *Falso Veredicto* raised behind shoulder
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(ox + 25, 6 + bob, 4, 32);
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(ox + 21, 34 + bob, 12, 3);

        // MONUMENTAL GOLDEN TOWER SHIELD held forward on the RIGHT!
        ctx.fillStyle = '#5c430e';
        ctx.fillRect(ox + 53, 24 + bob, 18, 58);
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(ox + 55, 26 + bob, 14, 54);
        ctx.fillStyle = '#fff0a6';
        ctx.fillRect(ox + 57, 28 + bob, 4, 50);
        // Sunburst relief on shield face
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox + 60, 47 + bob, 6, 10);
      } else {
        // Frame 3: Shield opens & *Falso Veredicto* sweeps forward in a massive golden arc!
        ctx.fillStyle = '#99741f';
        ctx.fillRect(ox + 26, 30, 12, 46);
        // Extended golden blade slash to the RIGHT
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(ox + 52, 42, 38, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox + 58, 43, 30, 3);
        ctx.fillStyle = 'rgba(255, 230, 120, 0.55)';
        ctx.fillRect(ox + 62, 26, 26, 16);
      }
    }

    c.refresh();
    this.register4FrameAnims(scene, key, W, H, 'captain_vane_2d_idle', 'captain_vane_2d_attack');
  }

  /** Act IV: Composites existing `boss_malphas` pixel-art King Alaric (facing RIGHT ->) with animated Astral Clock Halo & Royal Blade (4 x 96x96). */
  private static generateRexMalphas(scene: Phaser.Scene): void {
    const key = 'rex_malphas_2d';
    if (scene.textures.exists(key)) return;
    const W = 96;
    const H = 96;
    const c = scene.textures.createCanvas(key, W * 4, H);
    if (!c) return;
    const ctx = c.getContext();
    ctx.imageSmoothingEnabled = false;

    const baseTex = scene.textures.exists('boss_malphas') ? scene.textures.get('boss_malphas') : null;
    const srcImg = baseTex && baseTex.key !== '__MISSING' ? (baseTex.getSourceImage() as HTMLImageElement | HTMLCanvasElement) : null;

    for (let f = 0; f < 4; f++) {
      const ox = f * W;
      const floatY = f === 1 ? -2 : f === 2 ? -3 : 0;
      const isWarpSlash = f === 3;

      // Rotating *Ley del Deseo* Astral Halo Ring behind King Alaric's shoulders
      ctx.strokeStyle = f % 2 === 0 ? '#d4af37' : '#cc55ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox + 46, 36 + floatY, 24, 0, Math.PI * 2);
      ctx.stroke();

      // 8 rotating clockwork astral runes around the ring
      for (let r = 0; r < 8; r++) {
        const ang = (r * Math.PI) / 4 + f * 0.38;
        const rx = Math.round(ox + 46 + Math.cos(ang) * 24);
        const ry = Math.round(36 + floatY + Math.sin(ang) * 24);
        ctx.fillStyle = r % 2 === 0 ? '#ffe680' : '#e088ff';
        ctx.fillRect(rx - 1, ry - 1, 3, 3);
      }

      if (srcImg && srcImg.width > 0) {
        // Draw crisp existing 50x84 King Alaric pixel-art centered at x=22..72, feet at y=90
        ctx.drawImage(srcImg, ox + (isWarpSlash ? 27 : 22), 6 + floatY, 50, 84);
      } else {
        // Pure pixel-art fallback if running headless without preloaded image
        ctx.fillStyle = '#4a154b';
        ctx.fillRect(ox + 26, 26 + floatY, 34, 62);
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(ox + 36, 8 + floatY, 16, 8);
      }

      // Astral purple-gold smoke wisps rising from cloak hem
      ctx.fillStyle = 'rgba(185, 80, 255, 0.75)';
      ctx.fillRect(ox + 20 + f * 2, 74 - f * 3, 5, 5);
      ctx.fillRect(ox + 30 - f, 82 - f * 2, 4, 4);

      if (isWarpSlash) {
        // Royal Astral Greatsword arc *Espejismo de Oro y Humo*
        ctx.fillStyle = '#cc44ff';
        ctx.fillRect(ox + 58, 38, 34, 8);
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(ox + 60, 40, 30, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox + 64, 41, 22, 2);
      }
    }

    c.refresh();
    this.register4FrameAnims(scene, key, W, H, 'rex_malphas_2d_idle', 'rex_malphas_2d_attack');
  }

  /** Act V Final Titan: 6-Winged Obsidian Seraph with Rotating Eclipsed Black Sun Chest Core (4 x 128x128). */
  private static generateAstarothTitan(scene: Phaser.Scene): void {
    const key = 'astaroth_titan_2d';
    if (scene.textures.exists(key)) return;
    const W = 128;
    const H = 128;
    const c = scene.textures.createCanvas(key, W * 4, H);
    if (!c) return;
    const ctx = c.getContext();
    ctx.imageSmoothingEnabled = false;

    for (let f = 0; f < 4; f++) {
      const ox = f * W;
      const hover = f === 1 ? -3 : f === 2 ? -5 : f === 3 ? -2 : 0;
      const wingSpread = f === 1 || f === 2 ? 4 : 0;
      const isBurst = f === 3;

      // 6 Seraphim Wings of Ash & Starlight (Upper, Mid, Lower pairs)
      const wingColors = ['#1a0b26', '#2d123d', '#471854'];
      for (let pair = 0; pair < 3; pair++) {
        const wy = 24 + pair * 22 + hover;
        const span = 46 - pair * 5 + wingSpread;
        ctx.fillStyle = wingColors[pair];
        // Back/left wing sweep
        ctx.fillRect(ox + 56 - span, wy, span - 6, 14);
        // Forward/right wing sweep
        ctx.fillRect(ox + 66, wy - 2, span - 8, 14);
        // Magenta ember feather tips
        ctx.fillStyle = isBurst ? '#ff55aa' : '#b82973';
        ctx.fillRect(ox + 56 - span, wy + 11, 10, 3);
        ctx.fillRect(ox + 66 + span - 18, wy + 9, 10, 3);
      }

      // Cracked Obsidian Seraph Lower Tattered Toga & Floating Shards
      ctx.fillStyle = '#09040f';
      ctx.fillRect(ox + 48, 72 + hover, 28, 42);
      ctx.fillStyle = '#180a24';
      ctx.fillRect(ox + 52, 74 + hover, 20, 36);
      ctx.fillStyle = '#ff2277';
      ctx.fillRect(ox + 55, 84 + hover, 2, 18);
      ctx.fillRect(ox + 67, 80 + hover, 2, 22);

      // Sculpted Obsidian Shoulders & Open Ribcage Frame
      ctx.fillStyle = '#0d0617';
      ctx.fillRect(ox + 42, 34 + hover, 40, 40);
      ctx.fillStyle = '#2a163b';
      ctx.fillRect(ox + 44, 36 + hover, 10, 34);
      ctx.fillRect(ox + 70, 36 + hover, 10, 34);

      // ECLIPSED BLACK SUN embedded inside torso (`x = 63, y = 54`)
      const sunX = ox + 63;
      const sunY = 54 + hover;
      const coronaR = isBurst ? 22 : 16;
      const grad = ctx.createRadialGradient(sunX, sunY, 5, sunX, sunY, coronaR);
      grad.addColorStop(0, '#040108');
      grad.addColorStop(0.55, '#07020d');
      grad.addColorStop(0.74, isBurst ? '#ffd700' : '#ff2277');
      grad.addColorStop(1, 'rgba(255, 34, 119, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sunX - coronaR, sunY - coronaR, coronaR * 2, coronaR * 2);

      ctx.fillStyle = '#040108';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isBurst ? '#fff099' : '#ff3388';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Sculpted Crowned Head facing RIGHT (->) with Solar Eclipse Halo
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ox + 63, 21 + hover, 13, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#12081c';
      ctx.fillRect(ox + 56, 14 + hover, 15, 17);
      // Obsidian horns / solar crown spikes
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(ox + 54, 7 + hover, 3, 8);
      ctx.fillRect(ox + 62, 5 + hover, 3, 9);
      ctx.fillRect(ox + 69, 7 + hover, 3, 8);
      // Glowing eye on RIGHT side of face
      ctx.fillStyle = '#ff3388';
      ctx.fillRect(ox + 65, 20 + hover, 5, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 67, 20 + hover, 2, 2);

      if (isBurst) {
        // Frame 3: Gravitational Black Sun Claw / Nova Reach to the RIGHT
        ctx.fillStyle = '#ff2277';
        ctx.fillRect(ox + 82, 46, 36, 12);
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(ox + 86, 50, 28, 4);
      }
    }

    c.refresh();
    this.register4FrameAnims(scene, key, W, H, 'astaroth_titan_2d_idle', 'astaroth_titan_2d_attack');
  }

  /** Act V Cap. XX: Shalem True Form — Colossal Obsidian & Golden-Violet Abyssal Lion facing RIGHT (->) (4 x 96x96). */
  private static generateShalemAbyssalLion(scene: Phaser.Scene): void {
    const key = 'shalem_lion_2d';
    if (scene.textures.exists(key)) return;
    const W = 96;
    const H = 96;
    const c = scene.textures.createCanvas(key, W * 4, H);
    if (!c) return;
    const ctx = c.getContext();
    ctx.imageSmoothingEnabled = false;

    for (let f = 0; f < 4; f++) {
      const ox = f * W;
      const stride = f === 1 ? 2 : f === 2 ? -2 : 0;
      const isPounce = f === 3;
      const bodyY = isPounce ? 46 : 52;

      // Articulated Abyssal Tail curving up on the LEFT with golden flame tuft
      ctx.fillStyle = '#0c0814';
      ctx.fillRect(ox + 10, bodyY - 12 + (f % 2) * 3, 12, 4);
      ctx.fillRect(ox + 8, bodyY - 20 + (f % 2) * 3, 4, 10);
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(ox + 7, bodyY - 24 + (f % 2) * 3, 6, 5);

      // Muscular Obsidian Lion Hindquarters & Forelegs (grounded at y = 88)
      ctx.fillStyle = '#0d0914';
      ctx.fillRect(ox + 22, bodyY, 40, 20);
      ctx.fillStyle = '#1b1229';
      ctx.fillRect(ox + 25, bodyY + 2, 34, 14);

      // 4 Lion Legs + Golden Claws
      ctx.fillStyle = '#0a0710';
      ctx.fillRect(ox + 24 - stride, bodyY + 18, 9, 18);
      ctx.fillRect(ox + 35 + stride, bodyY + 18, 8, 18);
      ctx.fillRect(ox + 50 - stride, bodyY + 18, 9, 18);
      ctx.fillRect(ox + 60 + (isPounce ? 8 : stride), bodyY + (isPounce ? 8 : 18), 9, 18);
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(ox + 26 - stride, 86, 8, 3);
      ctx.fillRect(ox + 52 - stride, 86, 8, 3);
      ctx.fillRect(ox + 62 + (isPounce ? 8 : stride), isPounce ? 72 : 86, 9, 3);

      // Blazing Violet & Gold Royal Abyssal Mane around neck/shoulders (`x = 46..74`)
      ctx.fillStyle = '#3b1561';
      ctx.fillRect(ox + 45, bodyY - 16, 28, 32);
      ctx.fillStyle = '#7c2ae8';
      ctx.fillRect(ox + 48, bodyY - 13, 24, 26);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(ox + 44, bodyY - 14 + (f % 2) * 2, 6, 8);
      ctx.fillRect(ox + 50, bodyY - 18, 14, 5);
      ctx.fillRect(ox + 52, bodyY + 10, 12, 5);

      // Noble Black Lion Head facing RIGHT (->) with Golden Eyes & Fangs
      ctx.fillStyle = '#0c0814';
      ctx.fillRect(ox + 60, bodyY - 11, 20, 16);
      ctx.fillRect(ox + 76, bodyY - 6, 8, 10); // Muzzle facing RIGHT
      // Glowing Sovereign Gold Eye
      ctx.fillStyle = '#ffd700';
      ctx.fillRect(ox + 69, bodyY - 8, 5, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 72, bodyY - 8, 2, 2);
      // White ivory fangs
      ctx.fillStyle = '#fff8e7';
      ctx.fillRect(ox + 79, bodyY + 3, 2, 4);

      if (isPounce) {
        // Golden-violet claw arc in front of pouncing lion
        ctx.fillStyle = '#ffd700';
        ctx.fillRect(ox + 82, 42, 10, 26);
        ctx.fillStyle = '#cc66ff';
        ctx.fillRect(ox + 86, 46, 6, 18);
      }
    }

    c.refresh();
    this.register4FrameAnims(scene, key, W, H, 'shalem_lion_2d_idle', 'shalem_lion_2d_attack');
  }
}
