function parseHex(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (!/^#?(?:[\da-f]{3}|[\da-f]{6})$/i.test(input)) return null;
  const digits = input.replace(/^#/, '');
  const expanded = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits;
  return {
    r: Number.parseInt(expanded.slice(0, 2), 16),
    g: Number.parseInt(expanded.slice(2, 4), 16),
    b: Number.parseInt(expanded.slice(4, 6), 16),
    hex: `#${expanded.toUpperCase()}`,
  };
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

function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  if (foregroundLuminance === null || backgroundLuminance === null) return null;
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function contrastLevels(ratio) {
  return {
    normalAA: ratio >= 4.5,
    normalAAA: ratio >= 7,
    largeAA: ratio >= 3,
    largeAAA: ratio >= 4.5,
  };
}

function buildCss(foreground, background) {
  const fg = parseHex(foreground);
  const bg = parseHex(background);
  if (!fg || !bg) return null;
  return `:root {\n  --contrast-foreground: ${fg.hex};\n  --contrast-background: ${bg.hex};\n}\n\n.contrast-sample {\n  color: var(--contrast-foreground);\n  background-color: var(--contrast-background);\n}`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseHex, relativeLuminance, contrastRatio, contrastLevels, buildCss };
}

if (typeof document !== 'undefined') {
  initializeContrastBench(document);
}

function initializeContrastBench(doc) {
  const foregroundHex = doc.querySelector('#foreground-hex');
  const backgroundHex = doc.querySelector('#background-hex');
  const foregroundPicker = doc.querySelector('#foreground-picker');
  const backgroundPicker = doc.querySelector('#background-picker');
  const ratioOutput = doc.querySelector('#contrast-ratio');
  const statusOutput = doc.querySelector('#contrast-status');
  const specimen = doc.querySelector('#specimen');
  const cssOutput = doc.querySelector('#css-output');
  const copyButton = doc.querySelector('#copy-css');
  const downloadButton = doc.querySelector('#download-css');
  const swapButton = doc.querySelector('#swap-colors');
  const criteria = {
    normalAA: doc.querySelector('#result-normal-aa'),
    normalAAA: doc.querySelector('#result-normal-aaa'),
    largeAA: doc.querySelector('#result-large-aa'),
    largeAAA: doc.querySelector('#result-large-aaa'),
  };

  function setCriterion(element, result) {
    element.textContent = result === null ? '—' : result ? 'Pass' : 'Fail';
    element.className = result === null ? 'criterion-pending' : result ? 'criterion-pass' : 'criterion-fail';
  }

  function render() {
    const foreground = parseHex(foregroundHex.value);
    const background = parseHex(backgroundHex.value);
    const valid = Boolean(foreground && background);
    foregroundHex.setAttribute('aria-invalid', String(!foreground));
    backgroundHex.setAttribute('aria-invalid', String(!background));
    foregroundPicker.disabled = false;
    backgroundPicker.disabled = false;

    if (!valid) {
      ratioOutput.textContent = '—';
      Object.values(criteria).forEach((element) => setCriterion(element, null));
      specimen.hidden = true;
      specimen.style.removeProperty('--specimen-foreground');
      specimen.style.removeProperty('--specimen-background');
      doc.querySelector('#foreground-swatch').style.removeProperty('background-color');
      doc.querySelector('#background-swatch').style.removeProperty('background-color');
      cssOutput.textContent = '';
      copyButton.disabled = true;
      downloadButton.disabled = true;
      statusOutput.classList.add('is-error');
      statusOutput.textContent = 'Use #RGB or #RRGGBB for both colors. Alpha is not supported. CSS export is disabled until both colors are valid.';
      return;
    }

    foregroundPicker.value = foreground.hex;
    backgroundPicker.value = background.hex;
    const ratio = contrastRatio(foreground, background);
    const levels = contrastLevels(ratio);
    ratioOutput.textContent = ratio.toFixed(2);
    Object.entries(criteria).forEach(([key, element]) => setCriterion(element, levels[key]));
    specimen.hidden = false;
    specimen.style.setProperty('--specimen-foreground', foreground.hex);
    specimen.style.setProperty('--specimen-background', background.hex);
    doc.querySelector('#foreground-swatch').style.backgroundColor = foreground.hex;
    doc.querySelector('#background-swatch').style.backgroundColor = background.hex;
    cssOutput.textContent = buildCss(foreground.hex, background.hex);
    copyButton.disabled = false;
    downloadButton.disabled = false;
    statusOutput.classList.remove('is-error');
    const passed = Object.values(levels).filter(Boolean).length;
    statusOutput.textContent = `${foreground.hex} on ${background.hex} has a ${ratio.toFixed(2)}:1 contrast ratio. ${passed} of 4 WCAG 2 text checks pass.`;
  }

  async function copyCss() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(cssOutput.textContent);
      statusOutput.textContent = 'CSS copied to the clipboard.';
    } catch {
      statusOutput.textContent = 'Clipboard access is unavailable here. Use Download .css instead.';
    }
  }

  function downloadCss() {
    const foreground = parseHex(foregroundHex.value);
    const background = parseHex(backgroundHex.value);
    if (!foreground || !background) return;
    const content = buildCss(foreground.hex, background.hex);
    const url = URL.createObjectURL(new Blob([content], { type: 'text/css;charset=utf-8' }));
    const link = doc.createElement('a');
    link.href = url;
    link.download = `contrast-${foreground.hex.slice(1).toLowerCase()}-on-${background.hex.slice(1).toLowerCase()}.css`;
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    statusOutput.textContent = 'CSS download prepared.';
  }

  foregroundHex.addEventListener('input', render);
  backgroundHex.addEventListener('input', render);
  foregroundPicker.addEventListener('input', () => { foregroundHex.value = foregroundPicker.value.toUpperCase(); render(); });
  backgroundPicker.addEventListener('input', () => { backgroundHex.value = backgroundPicker.value.toUpperCase(); render(); });
  swapButton.addEventListener('click', () => {
    const foreground = foregroundHex.value;
    foregroundHex.value = backgroundHex.value;
    backgroundHex.value = foreground;
    render();
    statusOutput.textContent = 'Foreground and background colors swapped.';
  });
  doc.querySelectorAll('.preset-button').forEach((button) => button.addEventListener('click', () => {
    foregroundHex.value = button.dataset.foreground;
    backgroundHex.value = button.dataset.background;
    render();
    statusOutput.textContent = `${button.textContent} preset loaded.`;
  }));
  copyButton.addEventListener('click', copyCss);
  downloadButton.addEventListener('click', downloadCss);
  render();
}
