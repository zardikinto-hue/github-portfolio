(function (root) {
  'use strict';

  const PALETTE_SIZE = 11;
  const LIGHTNESS_START = 0.04;
  const LIGHTNESS_END = 0.96;
  const BLACK = '#000000';
  const WHITE = '#FFFFFF';

  function parseHex(value) {
    if (typeof value !== 'string' || ![4, 7].includes(value.length) || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) return null;
    const digits = value.slice(1);
    const expanded = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits;
    return {
      r: Number.parseInt(expanded.slice(0, 2), 16),
      g: Number.parseInt(expanded.slice(2, 4), 16),
      b: Number.parseInt(expanded.slice(4, 6), 16),
      hex: `#${expanded.toUpperCase()}`,
    };
  }

  function hslToRgb(hue, saturation, lightness) {
    if (![hue, saturation, lightness].every(Number.isFinite) || hue < 0 || hue > 360 || saturation < 0 || saturation > 1 || lightness < 0 || lightness > 1) return null;
    const h = hue === 360 ? 0 : hue;
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const segment = h / 60;
    const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
    let red = 0;
    let green = 0;
    let blue = 0;

    if (segment < 1) [red, green] = [chroma, secondary];
    else if (segment < 2) [red, green] = [secondary, chroma];
    else if (segment < 3) [green, blue] = [chroma, secondary];
    else if (segment < 4) [green, blue] = [secondary, chroma];
    else if (segment < 5) [red, blue] = [secondary, chroma];
    else [red, blue] = [chroma, secondary];

    const offset = lightness - chroma / 2;
    const toByte = (channel) => Math.max(0, Math.min(255, Math.round((channel + offset) * 255)));
    const r = toByte(red);
    const g = toByte(green);
    const b = toByte(blue);
    const hexByte = (channel) => channel.toString(16).padStart(2, '0');
    return { r, g, b, hex: `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`.toUpperCase() };
  }

  function rgbToHsl(color) {
    const red = color.r / 255;
    const green = color.g / 255;
    const blue = color.b / 255;
    const maximum = Math.max(red, green, blue);
    const minimum = Math.min(red, green, blue);
    const delta = maximum - minimum;
    const lightness = (maximum + minimum) / 2;

    if (delta === 0) return { hue: 0, saturation: 0, lightness };

    const denominator = 1 - Math.abs(2 * lightness - 1);
    const saturation = denominator === 0 ? 0 : delta / denominator;
    let hue;
    if (maximum === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (maximum === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
    if (hue < 0) hue += 360;
    return { hue, saturation, lightness };
  }

  function relativeLuminance(value) {
    const color = typeof value === 'string' ? parseHex(value) : value;
    if (!color || ![color.r, color.g, color.b].every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 255)) return null;
    const linear = (channel) => {
      const srgb = channel / 255;
      return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
  }

  function contrastRatio(first, second) {
    const firstLuminance = relativeLuminance(first);
    const secondLuminance = relativeLuminance(second);
    if (firstLuminance === null || secondLuminance === null) return null;
    return (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05);
  }

  function generatePalette(seed) {
    const color = parseHex(seed);
    if (!color) return null;
    const { hue, saturation } = rgbToHsl(color);

    // The 11 stops span HSL L=4% through L=96% inclusive in equal 9.2-point steps.
    return Array.from({ length: PALETTE_SIZE }, (_, index) => {
      const lightness = LIGHTNESS_START + ((LIGHTNESS_END - LIGHTNESS_START) * index) / (PALETTE_SIZE - 1);
      const tokenColor = hslToRgb(hue, saturation, lightness);
      const contrastOnBlack = contrastRatio(tokenColor, BLACK);
      const contrastOnWhite = contrastRatio(tokenColor, WHITE);
      const recommendedForeground = contrastOnBlack >= contrastOnWhite ? 'black' : 'white';
      const recommendedContrast = Math.max(contrastOnBlack, contrastOnWhite);
      return {
        step: index + 1,
        hex: tokenColor.hex,
        lightness: Number(lightness.toFixed(3)),
        contrastOnBlack,
        contrastOnWhite,
        recommendedForeground,
        recommendedContrast,
      };
    });
  }

  function buildCss(palette) {
    if (!Array.isArray(palette) || palette.length !== PALETTE_SIZE) return null;
    const lines = [':root {'];
    for (const [index, token] of palette.entries()) {
      const color = parseHex(token?.hex);
      if (!color || !['black', 'white'].includes(token.recommendedForeground)) return null;
      const foreground = token.recommendedForeground === 'black' ? BLACK : WHITE;
      const step = String(index + 1).padStart(2, '0');
      lines.push(`  --hueboard-${step}: ${color.hex};`);
      lines.push(`  --hueboard-${step}-foreground: ${foreground};`);
    }
    lines.push('}');
    return lines.join('\n');
  }

  const api = { parseHex, hslToRgb, relativeLuminance, contrastRatio, generatePalette, buildCss };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Hueboard = api;
  if (typeof document !== 'undefined' && document.querySelector('[data-hueboard]')) initializeHueboard(document);

  function initializeHueboard(doc) {
    const seedInput = doc.querySelector('#seed-hex');
    const picker = doc.querySelector('#seed-picker');
    const tokenGrid = doc.querySelector('#token-grid');
    const cssOutput = doc.querySelector('#css-output');
    const copyButton = doc.querySelector('#copy-css');
    const downloadButton = doc.querySelector('#download-css');
    const errorOutput = doc.querySelector('#seed-error');
    const statusOutput = doc.querySelector('#hue-status');
    let revision = 0;

    function render() {
      revision += 1;
      const seed = parseHex(seedInput.value);
      seedInput.setAttribute('aria-invalid', String(!seed));
      errorOutput.hidden = Boolean(seed);

      if (!seed) {
        tokenGrid.replaceChildren();
        cssOutput.textContent = '';
        copyButton.disabled = true;
        downloadButton.disabled = true;
        statusOutput.classList.add('is-error');
        statusOutput.textContent = 'Enter a valid #RGB or #RRGGBB value. Palette preview and export are paused until the seed is valid.';
        return;
      }

      picker.value = seed.hex;
      const palette = generatePalette(seed.hex);
      tokenGrid.replaceChildren(...palette.map(createTokenCard));
      cssOutput.textContent = buildCss(palette);
      copyButton.disabled = false;
      downloadButton.disabled = false;
      statusOutput.classList.remove('is-error');
      statusOutput.textContent = `Palette updated from ${seed.hex}. ${palette.length} tones include black and white WCAG contrast readings.`;
    }

    function createTokenCard(token) {
      const item = doc.createElement('li');
      item.className = 'token-card';

      const swatch = doc.createElement('div');
      swatch.className = 'token-swatch';
      swatch.style.backgroundColor = token.hex;
      swatch.setAttribute('role', 'img');
      swatch.setAttribute('aria-label', `Color preview ${token.hex}`);

      const preview = doc.createElement('span');
      preview.className = 'token-swatch-preview';
      preview.style.color = token.recommendedForeground === 'black' ? BLACK : WHITE;
      preview.textContent = 'Aa';
      preview.setAttribute('aria-hidden', 'true');
      swatch.append(preview);

      const meta = doc.createElement('div');
      meta.className = 'token-meta';
      const step = doc.createElement('span');
      step.className = 'token-step';
      step.textContent = `T${String(token.step).padStart(2, '0')} · ${Math.round(token.lightness * 100)}%`;
      const hex = doc.createElement('code');
      hex.className = 'token-hex';
      hex.textContent = token.hex;
      meta.append(step, hex);

      const contrasts = doc.createElement('dl');
      contrasts.className = 'contrast-pairs';
      const blackLabel = doc.createElement('dt');
      blackLabel.textContent = 'Black';
      const blackValue = doc.createElement('dd');
      blackValue.textContent = `${token.contrastOnBlack.toFixed(2)}:1`;
      const whiteLabel = doc.createElement('dt');
      whiteLabel.textContent = 'White';
      const whiteValue = doc.createElement('dd');
      whiteValue.textContent = `${token.contrastOnWhite.toFixed(2)}:1`;
      contrasts.append(blackLabel, blackValue, whiteLabel, whiteValue);

      const recommendation = doc.createElement('p');
      recommendation.className = 'token-recommendation';
      const foreground = token.recommendedForeground === 'black' ? 'Black' : 'White';
      const level = token.recommendedContrast >= 7 ? 'AAA' : token.recommendedContrast >= 4.5 ? 'AA' : 'Below AA';
      recommendation.append('Recommended: ');
      const recommendedName = doc.createElement('strong');
      recommendedName.textContent = `${foreground} · ${level}`;
      recommendation.append(recommendedName);

      item.append(swatch, meta, contrasts, recommendation);
      return item;
    }

    async function copyCss() {
      const copyRevision = revision;
      const css = cssOutput.textContent;
      try {
        if (!root.navigator?.clipboard?.writeText) throw new Error('clipboard unavailable');
        await root.navigator.clipboard.writeText(css);
        if (copyRevision !== revision) return;
        statusOutput.classList.remove('is-error');
        statusOutput.textContent = 'CSS custom properties copied to the clipboard.';
      } catch {
        if (copyRevision !== revision) return;
        statusOutput.classList.add('is-error');
        statusOutput.textContent = 'Clipboard access is unavailable here. Download the CSS file instead.';
      }
    }

    function downloadCss() {
      if (downloadButton.disabled || !parseHex(seedInput.value)) return;
      const blob = new Blob([cssOutput.textContent], { type: 'text/css;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = `hueboard-${seedInput.value.slice(1).toLowerCase()}.css`;
      doc.body.append(link);
      link.click();
      link.remove();
      root.setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusOutput.classList.remove('is-error');
      statusOutput.textContent = 'CSS download prepared.';
    }

    seedInput.addEventListener('input', render);
    picker.addEventListener('input', () => {
      seedInput.value = picker.value.toUpperCase();
      render();
    });
    copyButton.addEventListener('click', copyCss);
    downloadButton.addEventListener('click', downloadCss);
    render();
  }
}(typeof window !== 'undefined' ? window : globalThis));
