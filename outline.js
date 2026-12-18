const OUTLINE_MAX_CHARS = 200000;
const OUTLINE_MAX_LINES = 5000;
const OUTLINE_SLUG_FALLBACK = 'section';
const OUTLINE_EXAMPLE = [
  'Field notes from a fictional harbor survey. This preamble has no heading, so the outline starts below.',
  '',
  '# Harbor Survey',
  '',
  '## Equipment',
  '',
  '```bash',
  '# Inside a backtick fence, so this line is not a heading.',
  'echo "harbor"',
  '```',
  '',
  '## Reading the Tide',
  '',
  '### Morning',
  '',
  '~~~text',
  '## Inside a tilde fence, so this line is not a heading either.',
  '~~~',
  '',
  '### Evening',
  '',
  '## Reading the Tide',
  '',
  '## Equipment ##',
  '',
  '#### Notes on visibility',
  '',
  '## Summary',
].join('\n');

function splitOutlineLines(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function extractHeading(line) {
  const match = /^(#{1,6})(?:[ \t]+(.*))?$/.exec(line);
  if (!match) return null;
  const text = (match[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, '').replace(/\s+/g, ' ').trim();
  return { level: match[1].length, text };
}

function openFence(line) {
  const match = /^(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match || (match[1][0] === '`' && match[2].includes('`'))) return null;
  return { char: match[1][0], length: match[1].length };
}

function closesFence(line, fence) {
  const match = /^(`{3,}|~{3,})[ \t]*$/.exec(line);
  return Boolean(match) && match[1][0] === fence.char && match[1].length >= fence.length;
}

function slugify(value) {
  const slug = String(value)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}_\- ]/gu, '')
    .trim()
    .replace(/ /g, '-');
  return slug || OUTLINE_SLUG_FALLBACK;
}

function escapeLabel(value) {
  return String(value).replace(/[\\`*_~[\]<>&]/g, '\\$&');
}

function buildOutline(text) {
  if (typeof text !== 'string') throw new TypeError('Markdown input must be text.');
  const normalized = text.replace(/\r\n?/g, '\n');
  if (normalized.length > OUTLINE_MAX_CHARS * 2 || [...normalized].length > OUTLINE_MAX_CHARS) throw new RangeError('Markdown is too long. Use at most 200,000 characters.');
  const lines = splitOutlineLines(normalized);
  if (lines.length > OUTLINE_MAX_LINES) throw new RangeError('Too many lines. Use at most 5,000 lines.');
  const headings = [];
  const warnings = [];
  const used = new Set();
  const nextSuffix = new Map();
  let fence = null;
  let previous = null;
  let h1Count = 0;
  let duplicates = 0;
  let jumps = 0;
  let minLevel = 0;
  let maxLevel = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (fence) {
      if (closesFence(line, fence)) fence = null;
      continue;
    }
    const opened = openFence(line);
    if (opened) {
      fence = opened;
      continue;
    }
    const raw = extractHeading(line);
    if (!raw) continue;
    const baseSlug = slugify(raw.text);
    let slug = baseSlug;
    if (used.has(slug)) {
      let suffix = nextSuffix.get(baseSlug) ?? 1;
      while (used.has(`${baseSlug}-${suffix}`)) suffix += 1;
      slug = `${baseSlug}-${suffix}`;
      nextSuffix.set(baseSlug, suffix + 1);
    }
    used.add(slug);
    const entry = { level: raw.level, text: raw.text, slug, baseSlug, line: index + 1, duplicate: slug !== baseSlug, jump: false };
    if (entry.duplicate) duplicates += 1;
    if (entry.level === 1) h1Count += 1;
    if (!headings.length) {
      minLevel = entry.level;
      maxLevel = entry.level;
    } else {
      if (entry.level < minLevel) minLevel = entry.level;
      if (entry.level > maxLevel) maxLevel = entry.level;
      if (entry.level > previous.level + 1) {
        entry.jump = true;
        jumps += 1;
        const skipped = entry.level - previous.level - 1;
        const skippedLabel = skipped === 1 ? `H${previous.level + 1}` : `H${previous.level + 1}-H${entry.level - 1}`;
        warnings.push({ kind: 'jump', line: entry.line, from: previous.level, to: entry.level, message: `Line ${entry.line}: H${previous.level} to H${entry.level} skips ${skippedLabel}.` });
      }
    }
    headings.push(entry);
    previous = entry;
  }
  if (h1Count > 1) warnings.unshift({ kind: 'h1', count: h1Count, message: `${h1Count} H1 headings found. Most documents keep a single top-level title.` });
  const nesting = [];
  const markdown = headings.map((entry) => {
    while (nesting.length && entry.level <= nesting[nesting.length - 1]) nesting.pop();
    const depth = nesting.length;
    nesting.push(entry.level);
    return `${'  '.repeat(depth)}- [${escapeLabel(entry.text)}](#${entry.slug})`;
  }).join('\n');
  return {
    headings,
    markdown,
    warnings,
    stats: { headings: headings.length, h1: h1Count, duplicates, jumps, minLevel, maxLevel },
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { OUTLINE_MAX_CHARS, OUTLINE_MAX_LINES, OUTLINE_SLUG_FALLBACK, OUTLINE_EXAMPLE, extractHeading, slugify, escapeLabel, buildOutline };
}

if (typeof document !== 'undefined') initializeOutline(document);

function initializeOutline(doc) {
  const get = (id) => doc.getElementById(id);
  const input = get('markdown-input');
  const status = get('outline-status');
  const tocOutput = get('toc-output');
  const tocEmpty = get('toc-empty');
  const tocMeta = get('toc-meta');
  const notices = get('outline-notices');
  const noticeList = get('notices-list');
  const structureScroll = get('structure-scroll');
  const structureList = get('structure-list');
  const structureEmpty = get('structure-empty');
  const structureMeta = get('structure-meta');
  const copyButton = get('copy-toc');
  const downloadButton = get('download-toc');
  const exportNote = get('export-note');
  const exampleButton = get('load-example');
  const clearButton = get('clear-input');
  const MESSAGES = {
    idle: 'Paste Markdown to build an outline.',
    tocEmpty: 'Paste Markdown with headings to build a table of contents.',
    noHeadings: 'No headings found. Start a line with # followed by a space.',
    structureIdle: 'Headings appear here with their level, text and anchor.',
    structureNone: 'No headings found in this Markdown.',
    errorToc: 'Input is over the limit, so there is no outline to show.',
    errorStructure: 'Heading structure is unavailable until the input fits the limit.',
    errorStatus: 'Check the Markdown input.',
    exportsOff: 'Exports unlock when there is at least one heading.',
  };
  let outline = null;
  let revision = 0;

  function setStatus(message, state) {
    if (status.textContent !== message) status.textContent = message;
    status.dataset.state = state;
  }

  function setExports(enabled) {
    copyButton.disabled = !enabled;
    downloadButton.disabled = !enabled;
    exportNote.textContent = enabled ? 'Ready to copy or download as table-of-contents.md.' : MESSAGES.exportsOff;
  }

  function renderNotices(warnings) {
    noticeList.replaceChildren();
    notices.hidden = warnings.length === 0;
    warnings.forEach((warning) => {
      const item = doc.createElement('li');
      item.dataset.kind = warning.kind;
      item.textContent = warning.message;
      noticeList.append(item);
    });
  }

  function renderStructure(headings, minLevel, maxLevel) {
    structureList.replaceChildren();
    const hasHeadings = headings.length > 0;
    structureScroll.hidden = !hasHeadings;
    structureEmpty.hidden = hasHeadings;
    structureMeta.textContent = hasHeadings ? (minLevel === maxLevel ? `Level H${minLevel}` : `Levels H${minLevel}-H${maxLevel}`) : '';
    if (!hasHeadings) return;
    const fragment = doc.createDocumentFragment();
    headings.forEach((heading) => {
      const row = doc.createElement('li');
      row.className = 'structure-row';
      row.dataset.level = String(heading.level);
      row.dataset.depth = String(heading.level - minLevel);
      row.dataset.slug = heading.slug;
      row.dataset.line = String(heading.line);
      if (heading.duplicate) row.dataset.duplicate = 'true';
      if (heading.jump) row.dataset.jump = 'true';
      const level = doc.createElement('span');
      level.className = 'row-level';
      level.textContent = `H${heading.level}`;
      const text = doc.createElement('span');
      text.className = 'row-text';
      text.textContent = heading.text || '(no text)';
      if (!heading.text) text.classList.add('is-empty');
      const anchor = doc.createElement('code');
      anchor.className = 'row-anchor';
      anchor.textContent = `#${heading.slug}`;
      row.append(level, text, anchor);
      if (heading.duplicate) {
        const badge = doc.createElement('span');
        badge.className = 'row-badge';
        badge.textContent = 'duplicate';
        row.append(badge);
      }
      if (heading.jump) {
        const badge = doc.createElement('span');
        badge.className = 'row-badge';
        badge.textContent = 'level jump';
        row.append(badge);
      }
      fragment.append(row);
    });
    structureList.append(fragment);
  }

  function refresh() {
    revision += 1;
    outline = null;
    input.removeAttribute('aria-invalid');
    let model = null;
    let invalid = null;
    try {
      model = buildOutline(input.value);
    } catch (error) {
      invalid = error instanceof Error ? error.message : MESSAGES.errorStatus;
    }
    if (invalid) {
      tocOutput.scrollTop = 0;
      structureScroll.scrollTop = 0;
      input.setAttribute('aria-invalid', 'true');
      tocOutput.hidden = true;
      tocOutput.replaceChildren();
      tocEmpty.hidden = false;
      tocEmpty.textContent = MESSAGES.errorToc;
      tocMeta.textContent = 'No outline';
      renderNotices([]);
      renderStructure([], 0, 0);
      structureEmpty.textContent = MESSAGES.errorStructure;
      setExports(false);
      setStatus(invalid, 'error');
      return;
    }
    const { headings, markdown, warnings, stats } = model;
    renderNotices(warnings);
    renderStructure(headings, stats.minLevel, stats.maxLevel);
    if (headings.length) {
      outline = model;
      tocOutput.textContent = markdown;
      tocOutput.hidden = false;
      tocOutput.scrollTop = 0;
      tocEmpty.hidden = true;
      tocMeta.textContent = `${stats.headings} heading${stats.headings === 1 ? '' : 's'}${stats.duplicates ? `, ${stats.duplicates} duplicate${stats.duplicates === 1 ? '' : 's'}` : ''}`;
      structureEmpty.textContent = MESSAGES.structureIdle;
      setExports(true);
      const notes = warnings.length;
      setStatus(`${stats.headings} heading${stats.headings === 1 ? '' : 's'} outlined.${notes ? ` ${notes} note${notes === 1 ? '' : 's'} to review.` : ''}`, notes ? 'warning' : 'ready');
      return;
    }
    tocOutput.scrollTop = 0;
    structureScroll.scrollTop = 0;
    tocOutput.hidden = true;
    tocOutput.replaceChildren();
    tocEmpty.hidden = false;
    tocMeta.textContent = 'No headings';
    setExports(false);
    if (input.value.trim() === '') {
      tocEmpty.textContent = MESSAGES.tocEmpty;
      structureEmpty.textContent = MESSAGES.structureIdle;
      setStatus(MESSAGES.idle, 'empty');
    } else {
      tocEmpty.textContent = MESSAGES.noHeadings;
      structureEmpty.textContent = MESSAGES.structureNone;
      setStatus(MESSAGES.noHeadings, 'empty');
    }
  }

  copyButton.addEventListener('click', async () => {
    const content = outline?.markdown;
    if (!content) return;
    const before = revision;
    const unavailable = 'Clipboard access is unavailable here. Select the Markdown or download the file.';
    if (!navigator.clipboard?.writeText) {
      if (revision === before) setStatus(unavailable, 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      if (revision === before) setStatus('Table of contents copied as Markdown.', 'ready');
    } catch {
      if (revision === before) setStatus(unavailable, 'warning');
    }
  });

  downloadButton.addEventListener('click', () => {
    const content = outline?.markdown;
    if (!content) return;
    const before = revision;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
    const link = doc.createElement('a');
    link.href = url;
    link.download = 'table-of-contents.md';
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (revision === before) setStatus('Markdown download prepared: table-of-contents.md.', 'ready');
  });

  exampleButton.addEventListener('click', () => {
    input.value = OUTLINE_EXAMPLE;
    refresh();
  });

  clearButton.addEventListener('click', () => {
    input.value = '';
    refresh();
    input.focus();
  });

  input.addEventListener('input', refresh);
  refresh();
}
