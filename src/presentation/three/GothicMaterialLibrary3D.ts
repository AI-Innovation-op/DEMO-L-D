import * as THREE from 'three';

export type GothicSurfacePattern =
  | 'cobblestone'
  | 'gothic_stone'
  | 'charred_wood'
  | 'veined_marble'
  | 'forged_metal'
  | 'woven_cloth'
  | 'stained_glass'
  | 'carved_obsidian'
  | 'hd2d_tudor_facade'
  | 'hd2d_slate_roof'
  | 'hd2d_leaded_window'
  | 'hd2d_cottage_door'
  | 'hd2d_cobblestone_street'
  | 'hd2d_mossy_stone'
  | 'hd2d_oak_bark'
  | 'hd2d_autumn_foliage'
  | 'hd2d_wood_planks'
  | 'hd2d_willow_forest_floor'
  | 'hd2d_willow_foliage'
  | 'hd2d_foundry_brick_bronze'
  | 'hd2d_bridge_ashlar_wet'
  | 'hd2d_londinium_gilded_marble'
  | 'hd2d_abyssal_cathedral_obsidian';

/**
 * Deterministic procedural PBR + crisp HD-2D pixel-art architectural texture generator
 * (with automatic safe fallback in headless Node/Vitest environments) so 3D cottages,
 * cobblestone streets, roofs, leaded windows, stone ruins, and rose windows match the
 * hand-crafted Gothic pixel-art aesthetic of Visual Pack v2 sprites.
 */
export class GothicMaterialLibrary3D {
  private static textureCache: Map<GothicSurfacePattern, THREE.Texture> = new Map();

  public static isPixelArtPattern(pattern: GothicSurfacePattern): boolean {
    return pattern.startsWith('hd2d_');
  }

  public static getSurfaceTexture(
    pattern: GothicSurfacePattern,
    repeatX: number = 1,
    repeatY: number = 1
  ): THREE.Texture | null {
    if (typeof document === 'undefined') return null;

    const cacheKey = pattern;
    let baseTex = this.textureCache.get(cacheKey);

    if (!baseTex) {
      const canvas = document.createElement('canvas');
      canvas.width = pattern === 'hd2d_leaded_window' ? 64 : 128;
      canvas.height = pattern === 'hd2d_leaded_window' ? 64 : 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.imageSmoothingEnabled = false;

      this.drawPattern(ctx, pattern, canvas.width, canvas.height);

      baseTex = new THREE.CanvasTexture(canvas);
      baseTex.wrapS = THREE.RepeatWrapping;
      baseTex.wrapT = THREE.RepeatWrapping;
      if (this.isPixelArtPattern(pattern) || pattern === 'stained_glass') {
        baseTex.colorSpace = THREE.SRGBColorSpace;
        baseTex.magFilter = THREE.NearestFilter;
        baseTex.minFilter = THREE.NearestMipmapLinearFilter;
      }
      baseTex.needsUpdate = true;
      this.textureCache.set(cacheKey, baseTex);
    }

    if (repeatX === 1 && repeatY === 1) {
      return baseTex;
    }

    const cloned = baseTex.clone();
    cloned.wrapS = THREE.RepeatWrapping;
    cloned.wrapT = THREE.RepeatWrapping;
    if (this.isPixelArtPattern(pattern) || pattern === 'stained_glass') {
      cloned.colorSpace = THREE.SRGBColorSpace;
      cloned.magFilter = THREE.NearestFilter;
      cloned.minFilter = THREE.NearestMipmapLinearFilter;
    }
    cloned.repeat.set(repeatX, repeatY);
    cloned.needsUpdate = true;
    return cloned;
  }

  /**
   * Convenience alias specifically emphasizing crisp HD-2D NearestFilter textures for 3D architectural faces.
   */
  public static getHD2DTexture(
    pattern: Extract<GothicSurfacePattern, `hd2d_${string}`> | 'stained_glass',
    repeatX: number = 1,
    repeatY: number = 1
  ): THREE.Texture | null {
    return this.getSurfaceTexture(pattern, repeatX, repeatY);
  }

  private static hash2D(x: number, y: number, seed: number = 13): number {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  private static drawPattern(
    ctx: CanvasRenderingContext2D,
    pattern: GothicSurfacePattern,
    w: number,
    h: number
  ): void {
    // Base neutral grey value for legacy bump/roughness modulation
    ctx.fillStyle = '#888888';
    ctx.fillRect(0, 0, w, h);

    if (pattern === 'woven_cloth') {
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? '#9c9c9c' : '#747474';
        ctx.fillRect(0, y, w, 2);
      }
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, 0, 2, h);
      }
    } else if (pattern === 'forged_metal') {
      for (let i = 0; i < 90; i++) {
        const x = (i * 37) % w;
        const y = (i * 53) % h;
        const r = 4 + (i % 6);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 24; i++) {
        const y = (i * 19) % h;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, (y + 9) % h);
        ctx.stroke();
      }
    } else if (pattern === 'cobblestone' || pattern === 'gothic_stone') {
      const rows = pattern === 'cobblestone' ? 8 : 4;
      const cols = pattern === 'cobblestone' ? 6 : 3;
      const cellH = h / rows;
      const cellW = w / cols;

      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cellW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * cellW + offset;
          const y = r * cellH;
          const shade = 115 + ((r * 17 + c * 31) % 45);
          ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
          ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
          ctx.strokeStyle = '#383838';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);
        }
      }
    } else if (pattern === 'charred_wood') {
      for (let x = 0; x < w; x += 3) {
        const shade = 95 + ((x * 29) % 50);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(x, 0, 3, h);
      }
      ctx.strokeStyle = '#2e2e2e';
      ctx.lineWidth = 1.5;
      for (let y = 16; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y + 4);
        ctx.stroke();
      }
    } else if (pattern === 'veined_marble') {
      ctx.fillStyle = '#cfcfcf';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#7a7a7a';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i * 17) % h);
        ctx.bezierCurveTo(w * 0.3, (i * 29) % h, w * 0.7, (i * 43) % h, w, (i * 19 + 40) % h);
        ctx.stroke();
      }
    } else if (pattern === 'stained_glass') {
      // Radial Gothic Cathedral Rose Window (deep jewel tones + dark wrought-iron tracery)
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = w * 0.49;

      ctx.fillStyle = '#120a1c';
      ctx.fillRect(0, 0, w, h);

      const outerColors = ['#7c1d4b', '#26387a', '#b57b1c', '#5b1e78', '#992038', '#225d73'];
      const innerColors = ['#d49c2a', '#b83256', '#6634a6', '#2e849e'];

      // Outer ring of 12 pointed Gothic rose petals
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2;
        const a1 = ((i + 1) / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, maxR, a0, a1);
        ctx.closePath();
        ctx.fillStyle = outerColors[i % outerColors.length];
        ctx.fill();
        ctx.strokeStyle = '#0d0714';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Middle ring of 12 glowing lancet jewels
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI * 2;
        const a1 = ((i + 1) / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, maxR * 0.66, a0, a1);
        ctx.closePath();
        ctx.fillStyle = innerColors[i % innerColors.length];
        ctx.fill();
        ctx.strokeStyle = '#12091c';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Golden central sun-chalice rosette
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.30, 0, Math.PI * 2);
      ctx.fillStyle = '#e8b948';
      ctx.fill();
      ctx.strokeStyle = '#100717';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = '#fff0b3';
      ctx.fill();
      ctx.strokeStyle = '#4a1829';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Concentric stone/lead filigree rings
      [0.98, 0.66, 0.30].forEach(ratio => {
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * ratio, 0, Math.PI * 2);
        ctx.strokeStyle = '#100818';
        ctx.lineWidth = 3;
        ctx.stroke();
      });
    } else if (pattern === 'carved_obsidian') {
      ctx.fillStyle = '#3a3245';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#140e1c';
      ctx.lineWidth = 2.5;
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#9a82ba';
      ctx.lineWidth = 1.4;
      for (let y = 16; y < h; y += 32) {
        for (let x = 16; x < w; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x, y - 9);
          ctx.lineTo(x + 9, y);
          ctx.lineTo(x, y + 9);
          ctx.lineTo(x - 9, y);
          ctx.closePath();
          ctx.stroke();
        }
      }
    } else if (pattern === 'hd2d_tudor_facade') {
      // Medieval Oakhaven Tudor Cottage Wall: upper half-timbered plaster + lower mossy stone plinth
      const px = 4;
      const plinthY = Math.floor(h * 0.68);

      // 1. Weathered twilight plaster upper wall (y: 0..plinthY)
      for (let y = 0; y < plinthY; y += px) {
        for (let x = 0; x < w; x += px) {
          const n = this.hash2D(x, y, 7);
          const shade = n > 0.72 ? '#594f6e' : n > 0.35 ? '#4c4360' : '#413954';
          ctx.fillStyle = shade;
          ctx.fillRect(x, y, px, px);
        }
      }

      // Subtle soot weathering under eaves and along mid-beam
      ctx.fillStyle = 'rgba(18, 12, 28, 0.38)';
      ctx.fillRect(0, 0, w, 10);
      ctx.fillRect(0, plinthY - 8, w, 8);

      // 2. Dark Oak Half-Timber Framing (posts, lintels, diagonal braces)
      const drawTimber = (rx: number, ry: number, rw: number, rh: number) => {
        ctx.fillStyle = '#2d1c14';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.fillStyle = '#472f21';
        ctx.fillRect(rx + 2, ry + 2, Math.max(2, rw - 4), Math.max(2, rh - 4));
        ctx.fillStyle = '#1b100c';
        ctx.fillRect(rx, ry + rh - 2, rw, 2);
      };

      drawTimber(0, 0, w, 8); // Top eaves beam
      drawTimber(0, Math.floor(plinthY * 0.48), w, 8); // Mid horizontal stringer
      drawTimber(0, plinthY - 6, w, 8); // Sill timber above stone plinth
      drawTimber(0, 0, 8, plinthY); // Left corner post
      drawTimber(w - 8, 0, 8, plinthY); // Right corner post
      drawTimber(Math.floor(w * 0.5) - 4, 0, 8, plinthY); // Center stud

      // Diagonal Tudor braces in upper & middle bays
      ctx.strokeStyle = '#332017';
      ctx.lineWidth = 6;
      const midY = Math.floor(plinthY * 0.48) + 4;
      ctx.beginPath();
      ctx.moveTo(8, midY);
      ctx.lineTo(w * 0.5 - 4, 8);
      ctx.moveTo(w - 8, midY);
      ctx.lineTo(w * 0.5 + 4, 8);
      ctx.stroke();

      ctx.strokeStyle = '#4c3323';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, midY);
      ctx.lineTo(w * 0.5 - 4, 8);
      ctx.moveTo(w - 8, midY);
      ctx.lineTo(w * 0.5 + 4, 8);
      ctx.stroke();

      // 3. Lower Mossy Ashlar Stone Plinth (y: plinthY..h)
      ctx.fillStyle = '#191622';
      ctx.fillRect(0, plinthY, w, h - plinthY);
      const rowH = 14;
      const colW = 24;
      for (let r = 0; r < 4; r++) {
        const y = plinthY + 2 + r * rowH;
        const offset = (r % 2) * 12;
        for (let c = -1; c <= 6; c++) {
          const x = c * colW + offset;
          const n = this.hash2D(c + 5, r + 9, 23);
          ctx.fillStyle = n > 0.7 ? '#3d394f' : n > 0.35 ? '#312d40' : '#282436';
          ctx.fillRect(x + 2, y + 1, colW - 3, rowH - 2);
          // Upper bevel highlight
          ctx.fillStyle = '#4e4866';
          ctx.fillRect(x + 2, y + 1, colW - 3, 2);
          // Occasional damp moss patch along ground stones
          if (r >= 2 && n < 0.32) {
            ctx.fillStyle = '#2d4530';
            ctx.fillRect(x + 4, y + rowH - 5, 10, 3);
          }
        }
      }
    } else if (pattern === 'hd2d_slate_roof') {
      // Overlapping Gothic blue-charcoal slate shingles with moonlit ridges & moss
      ctx.fillStyle = '#161224';
      ctx.fillRect(0, 0, w, h);
      const tileH = 16;
      const tileW = 16;
      for (let row = 0; row < h / tileH; row++) {
        const y = row * tileH;
        const off = (row % 2) * 8;
        for (let col = -1; col <= w / tileW; col++) {
          const x = col * tileW + off;
          const n = this.hash2D(col + 10, row + 10, 41);
          const base = n > 0.72 ? '#342b4d' : n > 0.35 ? '#29213e' : '#211b33';
          ctx.fillStyle = base;
          ctx.fillRect(x + 1, y + 1, tileW - 2, tileH - 3);
          // Lower scalloped overlap shadow
          ctx.fillStyle = '#120e1e';
          ctx.fillRect(x, y + tileH - 2, tileW, 2);
          // Cool moonlit edge highlight
          ctx.fillStyle = '#4b3f6b';
          ctx.fillRect(x + 2, y + 1, tileW - 4, 2);
          if (n < 0.14) {
            ctx.fillStyle = '#2d4230';
            ctx.fillRect(x + 3, y + tileH - 5, 6, 3);
          }
        }
      }
    } else if (pattern === 'hd2d_leaded_window') {
      // Warm candlelit leaded gothic mullion window inside carved dark oak casement
      ctx.fillStyle = '#22150f';
      ctx.fillRect(0, 0, w, h);

      // Outer stone & wood casing bevel
      ctx.fillStyle = '#3f291c';
      ctx.fillRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = '#170d09';
      ctx.fillRect(6, 6, w - 12, h - 12);

      // Warm candlelit glowing glass interior (radial amber gradient)
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.55, 4, w * 0.5, h * 0.5, w * 0.45);
      grad.addColorStop(0, '#fff2b0');
      grad.addColorStop(0.45, '#f2a944');
      grad.addColorStop(0.85, '#b85c1b');
      grad.addColorStop(1, '#5e2712');
      ctx.fillStyle = grad;
      ctx.fillRect(8, 8, w - 16, h - 16);

      // Subtle dithered pane shading
      for (let y = 8; y < h - 8; y += 8) {
        for (let x = 8; x < w - 8; x += 8) {
          const n = this.hash2D(x, y, 88);
          ctx.fillStyle = n > 0.5 ? 'rgba(255, 240, 170, 0.14)' : 'rgba(60, 18, 6, 0.16)';
          ctx.fillRect(x, y, 8, 8);
        }
      }

      // Dark wrought-iron Gothic mullions & diamond lead lattice
      ctx.strokeStyle = '#1a100c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 6);
      ctx.lineTo(w * 0.5, h - 6);
      ctx.moveTo(6, h * 0.5);
      ctx.lineTo(w - 6, h * 0.5);
      ctx.stroke();

      ctx.lineWidth = 1.5;
      for (let d = -w; d <= w; d += 12) {
        ctx.beginPath();
        ctx.moveTo(8 + d, 8);
        ctx.lineTo(8 + d + (h - 16), h - 8);
        ctx.moveTo(8 + d, h - 8);
        ctx.lineTo(8 + d + (h - 16), 8);
        ctx.stroke();
      }

      // Outer oak window frame crisp re-stroke + sill shadow
      ctx.strokeStyle = '#2d1c13';
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#573a28';
      ctx.fillRect(0, h - 6, w, 6);
    } else if (pattern === 'hd2d_cottage_door') {
      // Recessed medieval arched oak cottage door with iron strap hinges
      ctx.fillStyle = '#282334';
      ctx.fillRect(0, 0, w, h);
      // Stone doorframe surround
      ctx.fillStyle = '#3d374f';
      ctx.fillRect(6, 6, w - 12, h - 6);
      // Dark oak vertical door planks
      ctx.fillStyle = '#2b1a12';
      ctx.fillRect(14, 14, w - 28, h - 14);
      for (let x = 14; x < w - 14; x += 16) {
        ctx.fillStyle = ((x / 16) % 2 === 0) ? '#3a2419' : '#311e14';
        ctx.fillRect(x + 1, 16, 14, h - 16);
        ctx.fillStyle = '#180e09';
        ctx.fillRect(x, 14, 2, h - 14);
      }
      // Wrought-iron strap hinges & ring latch
      ctx.fillStyle = '#14151c';
      ctx.fillRect(14, 34, 46, 6);
      ctx.fillRect(14, 86, 46, 6);
      ctx.fillStyle = '#b8923b';
      ctx.fillRect(w - 30, 62, 7, 10);
    } else if (pattern === 'hd2d_cobblestone_street') {
      // Rich dark moonlit Oakhaven cobblestone pavers (replaces flat lavender grid!)
      ctx.fillStyle = '#14101f';
      ctx.fillRect(0, 0, w, h);

      const rows = 8;
      const rowH = h / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const offset = (r % 2) * 11;
        let x = -16 + offset;
        let col = 0;
        while (x < w + 16) {
          const n = this.hash2D(col + 3, r + 7, 101);
          const stoneW = 16 + Math.floor(n * 10);
          const palette = ['#2a243b', '#332c47', '#231e33', '#3b3452', '#2d283d'];
          const baseColor = palette[Math.floor(n * palette.length) % palette.length];

          // Rounded cobble stone body
          ctx.fillStyle = baseColor;
          ctx.fillRect(x + 2, y + 2, stoneW - 3, rowH - 3);
          // Top-left cool moonlit highlight
          ctx.fillStyle = '#4e4569';
          ctx.fillRect(x + 3, y + 2, stoneW - 5, 2);
          // Bottom-right shadow bevel
          ctx.fillStyle = '#171324';
          ctx.fillRect(x + 2, y + rowH - 3, stoneW - 3, 2);

          // Occasional subtle damp specular speck or mossy crack
          if (n > 0.86) {
            ctx.fillStyle = '#5c527a';
            ctx.fillRect(x + 5, y + 5, 4, 2);
          } else if (n < 0.14) {
            ctx.fillStyle = '#25382a';
            ctx.fillRect(x + 1, y + rowH - 2, 5, 2);
          }
          x += stoneW;
          col++;
        }
      }
    } else if (pattern === 'hd2d_mossy_stone') {
      // Heavy Gothic quarry stone blocks with crevices, highlights & dark moss
      ctx.fillStyle = '#14131c';
      ctx.fillRect(0, 0, w, h);
      const rows = 6;
      const rowH = Math.floor(h / rows);
      const colW = 32;
      for (let r = 0; r < rows + 1; r++) {
        const y = r * rowH;
        const off = (r % 2) * 16;
        for (let c = -1; c <= 4; c++) {
          const x = c * colW + off;
          const n = this.hash2D(c + 11, r + 17, 55);
          const colHex = n > 0.68 ? '#433f54' : n > 0.34 ? '#353244' : '#2a2838';
          ctx.fillStyle = colHex;
          ctx.fillRect(x + 2, y + 2, colW - 3, rowH - 3);
          ctx.fillStyle = '#58536e';
          ctx.fillRect(x + 2, y + 2, colW - 4, 2);
          ctx.fillStyle = '#1a1824';
          ctx.fillRect(x + 2, y + rowH - 2, colW - 3, 2);
          if (n < 0.28) {
            ctx.fillStyle = '#2d4533';
            ctx.fillRect(x + 4, y + rowH - 5, 11, 3);
          }
        }
      }
    } else if (pattern === 'hd2d_oak_bark') {
      // Deep furrowed dark oak bark with mossy grooves
      ctx.fillStyle = '#261810';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        const n = this.hash2D(x, 1, 77);
        ctx.fillStyle = n > 0.65 ? '#452e1e' : n > 0.32 ? '#362216' : '#1f130c';
        ctx.fillRect(x, 0, 4, h);
        for (let y = 0; y < h; y += 12) {
          const ny = this.hash2D(x, y, 79);
          if (ny < 0.22) {
            ctx.fillStyle = '#170d08';
            ctx.fillRect(x, y, 2, 10);
          } else if (ny > 0.88) {
            ctx.fillStyle = '#2d422a';
            ctx.fillRect(x, y, 4, 4);
          }
        }
      }
    } else if (pattern === 'hd2d_autumn_foliage') {
      // Dithered pixel-art amber/russet/olive oak leaves for Colina del Viejo Roble
      ctx.fillStyle = '#2c1e12';
      ctx.fillRect(0, 0, w, h);
      const leafPalette = ['#6b441e', '#855824', '#4d3a1c', '#3d4a26', '#9e6b2b', '#382515'];
      for (let y = 0; y < h; y += 6) {
        for (let x = 0; x < w; x += 6) {
          const n = this.hash2D(x, y, 131);
          ctx.fillStyle = leafPalette[Math.floor(n * leafPalette.length) % leafPalette.length];
          ctx.fillRect(x, y, 6, 6);
          if (n > 0.78) {
            ctx.fillStyle = '#c48a3b';
            ctx.fillRect(x + 1, y + 1, 3, 2);
          }
        }
      }
    } else if (pattern === 'hd2d_wood_planks') {
      // Aged medieval oak planks with iron hoop nails (barrels, crates, well shelter)
      ctx.fillStyle = '#26170e';
      ctx.fillRect(0, 0, w, h);
      const plankW = 16;
      for (let x = 0; x < w; x += plankW) {
        const n = this.hash2D(x, 3, 61);
        ctx.fillStyle = n > 0.55 ? '#4c3220' : '#3d2718';
        ctx.fillRect(x + 1, 0, plankW - 2, h);
        ctx.fillStyle = '#5e402b';
        ctx.fillRect(x + 2, 0, 2, h);
        ctx.fillStyle = '#1b1009';
        ctx.fillRect(x, 0, 2, h);
      }
      // Horizontal forged-iron bands
      ctx.fillStyle = '#1d1e26';
      ctx.fillRect(0, 24, w, 8);
      ctx.fillRect(0, h - 32, w, 8);
      ctx.fillStyle = '#474a5c';
      ctx.fillRect(0, 25, w, 2);
      ctx.fillRect(0, h - 31, w, 2);
    } else if (pattern === 'hd2d_willow_forest_floor') {
      // Moonlit Black Willow Forest soil: dark emerald moss, damp peat, violet root tendrils & silver leaves
      ctx.fillStyle = '#121a18';
      ctx.fillRect(0, 0, w, h);
      const soilPalette = ['#182420', '#1f2e28', '#151e22', '#23362d', '#1c1829'];
      for (let y = 0; y < h; y += 4) {
        for (let x = 0; x < w; x += 4) {
          const n = this.hash2D(x, y, 151);
          ctx.fillStyle = soilPalette[Math.floor(n * soilPalette.length) % soilPalette.length];
          ctx.fillRect(x, y, 4, 4);
          if (n > 0.91) {
            // Fallen silver-violet willow leaf
            ctx.fillStyle = n > 0.96 ? '#b89df2' : '#7b5ba6';
            ctx.fillRect(x, y, 4, 2);
          } else if (n < 0.08) {
            // Damp mossy tuft
            ctx.fillStyle = '#2d4d3a';
            ctx.fillRect(x, y, 4, 3);
          }
        }
      }
    } else if (pattern === 'hd2d_willow_foliage') {
      // Deep nocturnal violet-indigo weeping willow leaves with silver moonlit tips
      ctx.fillStyle = '#170d24';
      ctx.fillRect(0, 0, w, h);
      const willowPalette = ['#261438', '#331c4a', '#1e112e', '#40225c', '#2b1c3d'];
      for (let y = 0; y < h; y += 4) {
        for (let x = 0; x < w; x += 4) {
          const n = this.hash2D(x, y, 163);
          ctx.fillStyle = willowPalette[Math.floor(n * willowPalette.length) % willowPalette.length];
          ctx.fillRect(x, y, 4, 6);
          if (n > 0.87) {
            ctx.fillStyle = '#9b72cf';
            ctx.fillRect(x + 1, y, 2, 3);
          }
        }
      }
    } else if (pattern === 'hd2d_foundry_brick_bronze') {
      // Act II Belltower & Crucible: soot-stained Gothic foundry brickwork + riveted bronze bands
      ctx.fillStyle = '#171219';
      ctx.fillRect(0, 0, w, h);
      const brickH = 16;
      const brickW = 32;
      for (let r = 0; r < h / brickH; r++) {
        const y = r * brickH;
        const off = (r % 2) * 16;
        for (let c = -1; c <= w / brickW; c++) {
          const x = c * brickW + off;
          const n = this.hash2D(c + 5, r + 13, 177);
          ctx.fillStyle = n > 0.66 ? '#3d2c35' : n > 0.33 ? '#30232c' : '#261b24';
          ctx.fillRect(x + 2, y + 2, brickW - 3, brickH - 3);
          // Warm forge ember highlight on top edge
          ctx.fillStyle = n > 0.75 ? '#664338' : '#4a3540';
          ctx.fillRect(x + 2, y + 2, brickW - 4, 2);
        }
      }
      // Riveted bronze foundry reinforcement trim band
      ctx.fillStyle = '#5c4018';
      ctx.fillRect(0, h - 14, w, 12);
      ctx.fillStyle = '#8f6726';
      ctx.fillRect(0, h - 13, w, 3);
      for (let rx = 8; rx < w; rx += 16) {
        ctx.fillStyle = '#c9973e';
        ctx.fillRect(rx, h - 9, 4, 4);
      }
    } else if (pattern === 'hd2d_bridge_ashlar_wet') {
      // Act III Great Stone Bridge: rain-slicked dark granite pavers with wet blue-silver sheen
      ctx.fillStyle = '#13161f';
      ctx.fillRect(0, 0, w, h);
      const rows = 6;
      const rowH = Math.floor(h / rows);
      const colW = 32;
      for (let r = 0; r < rows + 1; r++) {
        const y = r * rowH;
        const off = (r % 2) * 16;
        for (let c = -1; c <= 4; c++) {
          const x = c * colW + off;
          const n = this.hash2D(c + 19, r + 23, 191);
          ctx.fillStyle = n > 0.68 ? '#3b4254' : n > 0.34 ? '#2e3444' : '#242938';
          ctx.fillRect(x + 2, y + 2, colW - 3, rowH - 3);
          // Wet rain-slicked top specular edge
          ctx.fillStyle = n > 0.5 ? '#637391' : '#4a5670';
          ctx.fillRect(x + 3, y + 2, colW - 5, 2);
          ctx.fillStyle = '#161a24';
          ctx.fillRect(x + 2, y + rowH - 2, colW - 3, 2);
        }
      }
    } else if (pattern === 'hd2d_londinium_gilded_marble') {
      // Act IV Londinium Citadel: polished ivory-pearl palace marble tiles inlaid with golden filigree
      ctx.fillStyle = '#cfc9de';
      ctx.fillRect(0, 0, w, h);
      const tile = 64;
      for (let ty = 0; ty < h; ty += tile) {
        for (let tx = 0; tx < w; tx += tile) {
          const n = this.hash2D(tx, ty, 211);
          ctx.fillStyle = n > 0.5 ? '#ebe6f7' : '#ded8ed';
          ctx.fillRect(tx + 3, ty + 3, tile - 6, tile - 6);

          // Subtle diagonal amethyst-grey marble vein
          ctx.strokeStyle = 'rgba(130, 112, 165, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(tx + 8, ty + 12);
          ctx.lineTo(tx + tile - 10, ty + tile - 14);
          ctx.stroke();

          // Inlaid golden royal filigree border & corner diamond
          ctx.strokeStyle = '#c99e36';
          ctx.lineWidth = 2;
          ctx.strokeRect(tx + 2, ty + 2, tile - 4, tile - 4);
          ctx.fillStyle = '#ffd76b';
          ctx.fillRect(tx + tile * 0.5 - 3, ty + tile * 0.5 - 3, 6, 6);
        }
      }
    } else if (pattern === 'hd2d_abyssal_cathedral_obsidian') {
      // Act V Inverted Cathedral: cosmic dark obsidian slabs etched with glowing crimson/cyan abyssal runes
      ctx.fillStyle = '#0d0816';
      ctx.fillRect(0, 0, w, h);
      const cell = 32;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          const n = this.hash2D(x, y, 233);
          ctx.fillStyle = n > 0.6 ? '#211536' : n > 0.25 ? '#180f29' : '#120b20';
          ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
          ctx.fillStyle = '#38235c';
          ctx.fillRect(x + 2, y + 2, cell - 4, 2);

          // Glowing cosmic runic sigil in alternating tiles
          if (n > 0.58) {
            ctx.strokeStyle = n > 0.82 ? '#5ce1ff' : '#d9388a';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + 10, y + 10, 12, 12);
          }
        }
      }
    }
  }
}
