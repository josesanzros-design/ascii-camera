/**
 * ASCII Camera Engine
 * High-performance canvas-based luminance-to-ASCII converter designed for
 * smooth 30–60fps rendering on iOS (iPhone/iPad), Android, and desktop browsers.
 */

export const CHARSETS = {
  classic: {
    label: 'Classic',
    chars: ' .:-=+*#%@',
  },
  detailed: {
    label: 'Detailed',
    chars: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/*tfjrxnuvczXYUJCLQ0OZmwqpdbkhao#MW&8%B@$",
  },
  blocks: {
    label: 'Blocks',
    chars: ' ░▒▓█',
  },
  minimal: {
    label: 'Minimal',
    chars: ' .:+*#',
  },
  binary: {
    label: 'Binary',
    chars: ' 01',
  },
  braille: {
    label: 'Dots',
    chars: ' ·•●',
  },
};

export const COLOR_MODES = {
  mono: {
    label: 'Mono',
    bg: '#09090b',
    fg: '#f4f4f5',
    colored: false,
    shaded: true,
    tint: [244, 244, 245],
  },
  color: {
    label: 'Color',
    bg: '#09090b',
    fg: '#ffffff',
    colored: true,
    shaded: false,
  },
  phosphor: {
    label: 'Phosphor',
    bg: '#050c07',
    fg: '#4ade80',
    colored: false,
    shaded: true,
    tint: [74, 222, 128],
  },
  amber: {
    label: 'Amber',
    bg: '#0c0803',
    fg: '#f59e0b',
    colored: false,
    shaded: true,
    tint: [245, 165, 36],
  },
  paper: {
    label: 'Paper',
    bg: '#f4f1ea',
    fg: '#18181b',
    colored: false,
    shaded: false,
    invertDefault: true,
  },
};

export class AsciiEngine {
  constructor(displayCanvas) {
    this.displayCanvas = displayCanvas;
    this.displayCtx = displayCanvas.getContext('2d', { alpha: false });

    // Tiny offscreen sampling canvas matching exact ASCII grid (cols x rows)
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCtx = this.sampleCanvas.getContext('2d', {
      willReadFrequently: true,
      alpha: false,
    });

    // State / settings
    this.settings = {
      cols: 160,
      charset: 'classic',
      colorMode: 'mono',
      contrast: 1.15,
      brightness: 0,
      invert: false,
      mirror: false,
    };

    // Measured monospace character aspect ratio (width / height)
    this.charAspect = 0.6;
    this.lastGrid = { cols: 0, rows: 0 };
    this.lastText = '';
    this.viewportWidth = 0;
    this.viewportHeight = 0;
    this.dpr = 1;
    this._cachedFontKey = '';
    this._cachedCharW = 0;

    this._measureCharAspect();
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        this._measureCharAspect();
        this._cachedFontKey = '';
      });
    }
  }

  _measureCharAspect() {
    const ctx = this.displayCtx;
    ctx.save();
    ctx.font = '600 40px "JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    const w = ctx.measureText('MMMMMMMMMM').width / 10;
    ctx.restore();
    if (w > 8 && w < 40) {
      this.charAspect = w / 40;
    }
  }

  updateSettings(partial) {
    Object.assign(this.settings, partial);
  }

  resize(cssWidth, cssHeight) {
    if (!cssWidth || !cssHeight) return;
    // Allow up to 3x DPR so fine high-resolution ASCII glyphs stay razor-sharp on Retina screens
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.viewportWidth = Math.floor(cssWidth);
    this.viewportHeight = Math.floor(cssHeight);

    // Keep canvas dimensions even so H.264 / MP4 hardware encoders (MediaRecorder) work reliably
    const targetW = Math.max(2, Math.floor(this.viewportWidth * this.dpr) & ~1);
    const targetH = Math.max(2, Math.floor(this.viewportHeight * this.dpr) & ~1);

    if (this.displayCanvas.width !== targetW || this.displayCanvas.height !== targetH) {
      this.displayCanvas.width = targetW;
      this.displayCanvas.height = targetH;
    }
  }

  /**
   * Computes grid dimensions (cols x rows) that fill the display canvas
   * while preserving monospace glyph proportions.
   */
  _computeGrid() {
    const cols = Math.max(24, Math.min(320, Math.round(this.settings.cols)));
    const cellW = this.viewportWidth / cols;
    // Line height matches natural character aspect ratio so circles stay round
    const cellH = cellW / this.charAspect;
    const rows = Math.max(12, Math.floor(this.viewportHeight / cellH));
    return { cols, rows, cellW, cellH };
  }

  /**
   * Renders a video, image, or canvas frame into ASCII on displayCanvas.
   * Performs center-crop ("object-fit: cover") so the image is never distorted.
   */
  renderFrame(source, sourceWidth, sourceHeight) {
    if (!source || !sourceWidth || !sourceHeight || !this.viewportWidth || !this.viewportHeight) {
      return null;
    }

    const { cols, rows, cellW, cellH } = this._computeGrid();
    this.lastGrid = { cols, rows };

    if (this.sampleCanvas.width !== cols || this.sampleCanvas.height !== rows) {
      this.sampleCanvas.width = cols;
      this.sampleCanvas.height = rows;
    }

    // Calculate center-crop source rect matching target display aspect ratio
    const displayAspect = this.viewportWidth / this.viewportHeight;
    const sourceAspect = sourceWidth / sourceHeight;

    let sx = 0;
    let sy = 0;
    let sw = sourceWidth;
    let sh = sourceHeight;

    if (sourceAspect > displayAspect) {
      // Source is wider than viewport: crop left & right
      sw = sourceHeight * displayAspect;
      sx = (sourceWidth - sw) * 0.5;
    } else {
      // Source is taller than viewport: crop top & bottom
      sh = sourceWidth / displayAspect;
      sy = (sourceHeight - sh) * 0.5;
    }

    const sctx = this.sampleCtx;
    sctx.save();
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'medium';
    if (this.settings.mirror) {
      sctx.translate(cols, 0);
      sctx.scale(-1, 1);
    }
    sctx.drawImage(source, sx, sy, sw, sh, 0, 0, cols, rows);
    sctx.restore();

    const imageData = sctx.getImageData(0, 0, cols, rows).data;

    return this._drawAsciiFromPixels(imageData, cols, rows, cellW, cellH);
  }

  _drawAsciiFromPixels(pixels, cols, rows, cellW, cellH) {
    const ctx = this.displayCtx;
    const dpr = this.dpr;
    const mode = COLOR_MODES[this.settings.colorMode] || COLOR_MODES.mono;
    const charsetObj = CHARSETS[this.settings.charset] || CHARSETS.classic;
    const chars = charsetObj.chars;
    const maxCharIdx = chars.length - 1;

    const contrast = this.settings.contrast;
    const brightness = this.settings.brightness;
    // Paper mode naturally maps dark pixels to dense ink characters
    const effectiveInvert = mode.invertDefault ? !this.settings.invert : this.settings.invert;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Fill background
    ctx.fillStyle = mode.bg;
    ctx.fillRect(0, 0, this.viewportWidth, this.viewportHeight);

    // Center the grid vertically if there's slight remainder
    const totalGridH = rows * cellH;
    const offsetY = (this.viewportHeight - totalGridH) * 0.5;

    const fontSize = Math.max(2, cellH);
    const fontKey = `600 ${fontSize.toFixed(2)}px "JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    ctx.font = fontKey;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    // Measure actual monospace glyph advance at this size so high-res rows stay centered and aligned
    if (this._cachedFontKey !== fontKey) {
      const measured = ctx.measureText('MMMMMMMMMM').width / 10;
      this._cachedCharW = measured > 0 ? measured : cellW;
      this._cachedFontKey = fontKey;
    }
    const drawCharW = this._cachedCharW;
    const stepX = Math.min(drawCharW, cellW);
    const offsetX = Math.max(0, (this.viewportWidth - stepX * cols) * 0.5);

    const lines = new Array(rows);

    if (mode.colored) {
      // Full-color mode: batch contiguous characters sharing the same quantized color for smooth high-res FPS
      let lastStyle = '';
      for (let y = 0; y < rows; y++) {
        let lineStr = '';
        const drawY = offsetY + y * cellH;
        const rowOffset = y * cols * 4;

        let runStr = '';
        let runStyle = '';
        let runStartX = 0;

        for (let x = 0; x < cols; x++) {
          const i = rowOffset + x * 4;
          const r0 = pixels[i];
          const g0 = pixels[i + 1];
          const b0 = pixels[i + 2];

          // Apply contrast & brightness
          let r = (r0 - 128) * contrast + 128 + brightness;
          let g = (g0 - 128) * contrast + 128 + brightness;
          let b = (b0 - 128) * contrast + 128 + brightness;
          r = r < 0 ? 0 : r > 255 ? 255 : r;
          g = g < 0 ? 0 : g > 255 ? 255 : g;
          b = b < 0 ? 0 : b > 255 ? 255 : b;

          // Perceptual luminance (Rec. 709)
          let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (effectiveInvert) lum = 255 - lum;

          const charIdx = Math.round((lum / 255) * maxCharIdx);
          const ch = chars[charIdx];
          lineStr += ch;

          if (ch === ' ') {
            if (runStr) {
              if (runStyle !== lastStyle) {
                ctx.fillStyle = runStyle;
                lastStyle = runStyle;
              }
              ctx.fillText(runStr, offsetX + runStartX * stepX, drawY, runStr.length * stepX);
              runStr = '';
              runStyle = '';
            }
            continue;
          }

          // Boost dark colors slightly so colored glyphs remain readable on obsidian bg
          const qr = Math.min(255, Math.round(r * 1.12 + 12)) & 0xf0;
          const qg = Math.min(255, Math.round(g * 1.12 + 12)) & 0xf0;
          const qb = Math.min(255, Math.round(b * 1.12 + 12)) & 0xf0;
          const style = `rgb(${qr},${qg},${qb})`;

          if (style === runStyle) {
            runStr += ch;
          } else {
            if (runStr) {
              if (runStyle !== lastStyle) {
                ctx.fillStyle = runStyle;
                lastStyle = runStyle;
              }
              ctx.fillText(runStr, offsetX + runStartX * stepX, drawY, runStr.length * stepX);
            }
            runStyle = style;
            runStr = ch;
            runStartX = x;
          }
        }

        if (runStr) {
          if (runStyle !== lastStyle) {
            ctx.fillStyle = runStyle;
            lastStyle = runStyle;
          }
          ctx.fillText(runStr, offsetX + runStartX * stepX, drawY, runStr.length * stepX);
        }

        lines[y] = lineStr;
      }
    } else {
      // Monochrome / Phosphor / Amber / Paper modes: one fast fillText call per row
      ctx.fillStyle = mode.fg;
      for (let y = 0; y < rows; y++) {
        let lineStr = '';
        const rowOffset = y * cols * 4;
        for (let x = 0; x < cols; x++) {
          const i = rowOffset + x * 4;
          let lum = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
          lum = (lum - 128) * contrast + 128 + brightness;
          lum = lum < 0 ? 0 : lum > 255 ? 255 : lum;
          if (effectiveInvert) lum = 255 - lum;
          const charIdx = Math.round((lum / 255) * maxCharIdx);
          lineStr += chars[charIdx];
        }
        lines[y] = lineStr;
        ctx.fillText(lineStr, offsetX, offsetY + y * cellH, this.viewportWidth);
      }
    }

    ctx.restore();
    this.lastText = lines.join('\n');
    return {
      cols,
      rows,
      text: this.lastText,
    };
  }

  /**
   * Captures the current display canvas as a PNG Blob & dataURL along with raw ASCII text.
   */
  capture() {
    return new Promise((resolve) => {
      const text = this.lastText;
      const grid = { ...this.lastGrid };
      const dataUrl = this.displayCanvas.toDataURL('image/png');
      if (this.displayCanvas.toBlob) {
        this.displayCanvas.toBlob((blob) => {
          resolve({ blob, dataUrl, text, grid });
        }, 'image/png');
      } else {
        resolve({ blob: null, dataUrl, text, grid });
      }
    });
  }
}

/**
 * Procedural 3D-inspired Demo Scene Renderer
 * Provides an immediately gratifying live animated camera simulation when
 * no physical camera is available (desktop previews, permission denied, or Demo Mode).
 */
export class DemoScene {
  constructor(width = 640, height = 480) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.width = width;
    this.height = height;
  }

  render(timeMs) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const t = timeMs * 0.001;

    // Deep dramatic studio backdrop gradient
    const bgGrad = ctx.createRadialGradient(
      w * (0.5 + Math.sin(t * 0.45) * 0.12),
      h * (0.45 + Math.cos(t * 0.35) * 0.1),
      20,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    );
    bgGrad.addColorStop(0, '#30343f');
    bgGrad.addColorStop(0.55, '#13151a');
    bgGrad.addColorStop(1, '#040406');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Orbiting studio light spheres with specular highlights & rich colors
    const cx = w * 0.5;
    const cy = h * 0.48;
    const minDim = Math.min(w, h);

    // Subtle sweeping light horizon bands
    for (let i = 0; i < 4; i++) {
      const y = cy + Math.sin(t * 0.9 + i * 1.4) * (minDim * 0.34);
      const bandGrad = ctx.createLinearGradient(0, y - 30, 0, y + 30);
      bandGrad.addColorStop(0, 'rgba(255,255,255,0)');
      bandGrad.addColorStop(0.5, `rgba(180, 210, 255, ${0.12 + 0.06 * Math.sin(t + i)})`);
      bandGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, y - 30, w, 60);
    }

    // Back orbiting spheres
    const orbs = [
      { angle: t * 1.1, dist: minDim * 0.31, r: minDim * 0.085, color: ['#ffcf87', '#e06d3b', '#3a1408'] },
      { angle: t * 1.1 + Math.PI * 0.68, dist: minDim * 0.33, r: minDim * 0.07, color: ['#9ef7d4', '#16a374', '#052b1f'] },
      { angle: t * 1.1 + Math.PI * 1.35, dist: minDim * 0.29, r: minDim * 0.075, color: ['#9bd6ff', '#2563eb', '#0b193d'] },
    ];

    // Sort by pseudo-z depth (sin of angle)
    const withDepth = orbs.map((o) => ({
      ...o,
      z: Math.sin(o.angle),
      x: cx + Math.cos(o.angle) * o.dist * 1.15,
      y: cy + Math.sin(o.angle) * o.dist * 0.42,
    }));

    const drawSphere = (x, y, r, colors) => {
      const g = ctx.createRadialGradient(x - r * 0.32, y - r * 0.34, r * 0.08, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.24, colors[0]);
      g.addColorStop(0.68, colors[1]);
      g.addColorStop(1, colors[2]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    // Draw spheres behind center
    withDepth.filter((o) => o.z < 0).forEach((o) => drawSphere(o.x, o.y, o.r * (0.88 + o.z * 0.15), o.color));

    // Central sculptural torus / shaded sphere
    const mainR = minDim * (0.21 + Math.sin(t * 1.6) * 0.012);
    const lightX = cx + Math.cos(t * 0.8) * mainR * 0.48;
    const lightY = cy + Math.sin(t * 0.6) * mainR * 0.42;
    const mainGrad = ctx.createRadialGradient(lightX, lightY, mainR * 0.06, cx, cy, mainR);
    mainGrad.addColorStop(0, '#ffffff');
    mainGrad.addColorStop(0.3, '#e2e8f0');
    mainGrad.addColorStop(0.7, '#64748b');
    mainGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = mainGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, mainR, 0, Math.PI * 2);
    ctx.fill();

    // High-contrast tilted ring around central sphere
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(t * 0.5) * 0.35 - 0.25);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(4, minDim * 0.022);
    ctx.beginPath();
    ctx.ellipse(0, 0, mainR * 1.52, mainR * 0.44, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Draw spheres in front of center
    withDepth.filter((o) => o.z >= 0).forEach((o) => drawSphere(o.x, o.y, o.r * (0.88 + o.z * 0.18), o.color));

    return this.canvas;
  }
}
