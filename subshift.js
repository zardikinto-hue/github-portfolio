(function attachSubshift(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Subshift = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof window === 'object' ? window : null, function createSubshift() {
  'use strict';
  const LIMITS = Object.freeze({ inputUnits: 500_000, cues: 5_000, fileBytes: 2_000_000, maxTime: 359_999_999 });
  const EXAMPLE = '1\n00:00:02,000 --> 00:00:04,500\nThe paper boat leaves the dock.\n\n2\n00:00:05,250 --> 00:00:08,000\nA small light crosses the water.\nWe follow it home.\n\n3\n00:00:08,000 --> 00:00:10,750\nThe harbor grows quiet.\n';
  const fail = (code, error, extra = {}) => ({ ok: false, code, error, ...extra });
  const validFormat = (value) => value === 'srt' || value === 'vtt';

  function decodeUtf8(bytes) {
    if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes)) return fail('type', 'Subtitle file data must be UTF-8 bytes.', { field: 'source' });
    if (bytes.byteLength > LIMITS.fileBytes) return fail('size', 'File exceeds 2,000,000 bytes. Choose a smaller file; the source was not replaced.', { field: 'source' });
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
    catch { return fail('encoding', 'The file is not valid UTF-8. Re-save it as UTF-8 or paste converted text instead. The source was not replaced.', { field: 'source' }); }
    if (text.length > LIMITS.inputUnits) return fail('size', 'File exceeds 500,000 UTF-16 input units. The source was not replaced.', { field: 'source' });
    return { ok: true, text };
  }

  function parseOffset(value) {
    if (typeof value !== 'string' || value.length > 32) return fail('offset', 'Enter signed seconds with up to 3 decimal places, such as -1.250.', { field: 'offset' });
    const parts = /^([+-]?)(\d+)(?:\.(\d{1,3}))?$/.exec(value);
    if (!parts) return fail('offset', 'Use seconds with up to 3 decimal places; no spaces or exponents. For example: -0.001.', { field: 'offset' });
    const whole = parts[2].replace(/^0+/, '') || '0';
    if (whole.length > 6) return fail('offset', 'The shift must be between -359999.999 and +359999.999 seconds.', { field: 'offset' });
    const magnitude = Number(whole) * 1000 + Number((parts[3] || '').padEnd(3, '0'));
    if (magnitude > LIMITS.maxTime) return fail('offset', 'The shift must be between -359999.999 and +359999.999 seconds.', { field: 'offset' });
    return { ok: true, milliseconds: magnitude === 0 ? 0 : magnitude * (parts[1] === '-' ? -1 : 1) };
  }

  function parseTimestamp(value, format) {
    if (typeof value !== 'string' || !validFormat(format)) return fail('timestamp', 'Use a supported subtitle timestamp.');
    const parts = (format === 'srt' ? /^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/ : /^(?:(\d{2}):)?(\d{2}):(\d{2})\.(\d{3})$/).exec(value);
    if (!parts || Number(parts[2]) > 59 || Number(parts[3]) > 59) return fail('timestamp', format === 'srt' ? 'Use HH:MM:SS,mmm with 00–59 minutes and seconds and exactly 3 millisecond digits.' : 'Use MM:SS.mmm or HH:MM:SS.mmm with 00–59 minutes and seconds and exactly 3 millisecond digits.');
    return { ok: true, milliseconds: ((Number(parts[1] || 0) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000 + Number(parts[4]) };
  }

  function formatTimestamp(value, format = 'vtt') {
    if (!Number.isInteger(value) || value < 0 || value > LIMITS.maxTime || !validFormat(format)) throw new RangeError('Timestamp is outside the supported range or format.');
    const pad = (number, digits = 2) => String(number).padStart(digits, '0');
    return `${pad(Math.floor(value / 3_600_000))}:${pad(Math.floor(value / 60_000) % 60)}:${pad(Math.floor(value / 1000) % 60)}${format === 'srt' ? ',' : '.'}${pad(value % 1000, 3)}`;
  }

  function parseSubtitles(source) {
    if (typeof source !== 'string') return fail('type', 'Subtitles must be text.', { field: 'source' });
    if (source.length > LIMITS.inputUnits) return fail('size', 'Source exceeds 500,000 UTF-16 input units. Use a smaller subtitle file.', { field: 'source' });
    const bom = source.startsWith('\uFEFF');
    const lines = (bom ? source.slice(1) : source).replace(/\r\n?/g, '\n').split('\n');
    let format = 'srt', header = '', cursor = 0;
    if (/^WEBVTT(?:[ \t]|$)/.test(lines[0])) {
      format = 'vtt'; header = lines[0].slice(6);
      if (header.includes('-->')) return fail('header', 'The WEBVTT header cannot contain -->.', { field: 'source', line: 1 });
      if (lines[1] !== '') return fail('header', 'Place an exactly empty line immediately after the WEBVTT header.', { field: 'source', line: 2 });
      cursor = 2;
    }
    const cues = [];
    while (cursor < lines.length) {
      if (lines[cursor] === '') { cursor += 1; continue; }
      const blockStart = cursor;
      while (cursor < lines.length && lines[cursor] !== '') cursor += 1;
      const block = lines.slice(blockStart, cursor);
      const cueIndex = cues.length + 1;
      const error = (code, message, lineOffset = 0) => fail(code, `Cue ${cueIndex}, line ${blockStart + lineOffset + 1}: ${message}`, { cueIndex, line: blockStart + lineOffset + 1, field: 'source' });
      if (cueIndex > LIMITS.cues) return error('cues', 'Source exceeds 5,000 cues.');
      let timingAt = 0, identifier = null;
      if (!block[0].includes('-->')) {
        if (format === 'srt') {
          if (!/^\d+$/.test(block[0]) || /^0+$/.test(block[0])) return error('index', 'Expected a timing line or a positive numeric SRT cue number.');
          timingAt = 1;
        } else {
          // A reserved-looking name before a timing line is an identifier, not a block.
          if (/^(?:NOTE(?:[ \t]|$)|STYLE[ \t]*$|REGION[ \t]*$)/.test(block[0]) && !block[1]?.includes('-->')) return error('unsupported', 'NOTE, STYLE and REGION blocks are not supported. Remove the block or use a plain-cue file.');
          identifier = block[0]; timingAt = 1;
        }
      }
      const timing = /^([^ \t]+)[ \t]+-->[ \t]+([^ \t]+)([\s\S]*)$/.exec(block[timingAt] || '');
      if (!timing) return error('timing', 'Expected a start --> end timing line with spaces around the arrow.', timingAt);
      const start = parseTimestamp(timing[1], format), end = parseTimestamp(timing[2], format);
      if (!start.ok || !end.ok) return error('timestamp', (!start.ok ? start : end).error, timingAt);
      if (timing[3].replace(/[ \t]/g, '') !== '') return error('settings', 'Timing settings are not supported. Layout and style would not be preserved.', timingAt);
      if (end.milliseconds <= start.milliseconds) return error('duration', 'End time must be later than start time.', timingAt);
      const text = block.slice(timingAt + 1).join('\n');
      if (text === '') return error('text', 'Add at least one text line. Exactly empty lines separate cues.', timingAt + 1);
      if (/<(?:\d{2,}:)?\d{2}:\d{2}\.\d{3}>/.test(text)) return error('timed-tag', 'Timed cue tags are not supported: internal timing cannot be preserved. Remove inline timestamp tags and use plain cue text.', timingAt + 1);
      if (format === 'vtt' && text.includes('-->')) return error('text', 'VTT cue text cannot contain -->. Check for a missing empty line between cues.', timingAt + 1);
      cues.push({ start: start.milliseconds, end: end.milliseconds, text, identifier });
    }
    if (!cues.length) return fail('empty', 'Add at least one subtitle cue, or load the synthetic example.', { field: 'source' });
    return { ok: true, format, header, bom, cues };
  }

  function shiftSubtitles(source, options = {}) {
    if (!options || typeof options !== 'object') return fail('options', 'Choose a shift and an output format.');
    const format = options.format === undefined ? 'srt' : options.format;
    if (!validFormat(format)) return fail('format', 'Choose SRT or WebVTT.', { field: 'format' });
    const offset = parseOffset(options.offsetSeconds === undefined ? '0' : options.offsetSeconds);
    if (!offset.ok) return offset;
    const parsed = parseSubtitles(source);
    if (!parsed.ok) return parsed;
    const cues = [];
    let adjacentOverlaps = 0, outOfOrder = false;
    for (let index = 0; index < parsed.cues.length; index += 1) {
      const cue = parsed.cues[index], start = cue.start + offset.milliseconds, end = cue.end + offset.milliseconds;
      if (start < 0) return fail('negative', `Cue ${index + 1} would start before 00:00:00.000. Use a smaller negative shift. Nothing was generated.`, { cueIndex: index + 1, field: 'offset' });
      if (end > LIMITS.maxTime) return fail('overflow', `Cue ${index + 1} would end after 99:59:59.999. Use a smaller positive shift. Nothing was generated.`, { cueIndex: index + 1, field: 'offset' });
      if (format === 'vtt' && cue.text.includes('-->')) return fail('text', `Cue ${index + 1} contains --> in its text, which VTT does not allow. Nothing was generated.`, { cueIndex: index + 1, field: 'source' });
      const shifted = { ...cue, start, end, identifier: format === 'vtt' ? cue.identifier : null };
      if (index) {
        const previous = cues[index - 1];
        if (start < previous.start) outOfOrder = true;
        if (start < previous.end && end > previous.start) adjacentOverlaps += 1;
      }
      cues.push(shifted);
    }
    const body = cues.map((cue, index) => `${format === 'srt' ? `${index + 1}\n` : cue.identifier !== null ? `${cue.identifier}\n` : ''}${formatTimestamp(cue.start, format)} --> ${formatTimestamp(cue.end, format)}\n${cue.text}`).join('\n\n');
    const output = (format === 'vtt' ? `WEBVTT${parsed.format === 'vtt' ? parsed.header : ''}\n\n` : '') + body + '\n';
    return { ok: true, output, cues, format, sourceFormat: parsed.format, offsetMilliseconds: offset.milliseconds, stats: { count: cues.length, adjacentOverlaps, outOfOrder, identifiersDropped: format === 'srt' ? parsed.cues.filter((cue) => cue.identifier !== null).length : 0, bomRemoved: parsed.bom } };
  }

  function initialize(doc) {
    const form = doc.getElementById('subshift-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const win = doc.defaultView, byId = (id) => doc.getElementById(id);
    const input = byId('subtitle-input'), output = byId('subtitle-output'), offset = byId('offset-seconds'), target = byId('target-format');
    const fileInput = byId('subtitle-file'), copy = byId('copy-subtitles'), download = byId('download-subtitles'), status = byId('subshift-status'), exportStatus = byId('export-status');
    const overview = byId('cue-overview');
    let revision = 0, operation = 0, current = null;
    const count = (value) => value.toLocaleString('en-US');
    const say = (text, state = 'idle') => { status.textContent = text; status.dataset.state = state; };
    function invalidate() {
      revision += 1; operation += 1; current = null;
      output.value = ''; output.disabled = copy.disabled = download.disabled = true;
      for (const field of [input, offset, target]) field.removeAttribute('aria-invalid');
      byId('input-count').textContent = `${count(input.value.length)} input units`;
      byId('output-count').textContent = 'No output yet'; byId('cue-count').textContent = 'No cues generated';
      download.textContent = `Download .${target.value === 'vtt' ? 'vtt' : 'srt'}`;
      overview.replaceChildren();
      const empty = doc.createElement('p'); empty.className = 'empty-overview'; empty.textContent = 'Apply a shift to check the new times here.'; overview.append(empty);
      exportStatus.textContent = '';
      say(input.value ? 'Source or settings changed. Choose Apply shift / convert to generate this version.' : 'Paste subtitles or load the synthetic example, then choose Apply shift / convert.');
    }
    function run() {
      invalidate();
      const result = shiftSubtitles(input.value, { offsetSeconds: offset.value, format: target.value });
      if (!result.ok) {
        (result.field === 'offset' ? offset : result.field === 'format' ? target : input).setAttribute('aria-invalid', 'true');
        say(result.error, 'invalid'); return;
      }
      current = result; output.value = result.output; output.disabled = copy.disabled = download.disabled = false;
      byId('output-count').textContent = `${count(result.output.length)} output units`;
      byId('cue-count').textContent = `${count(result.stats.count)} cue${result.stats.count === 1 ? '' : 's'}`;
      overview.replaceChildren();
      result.cues.slice(0, 4).forEach((cue, index) => {
        const row = doc.createElement('div'), number = doc.createElement('span'), content = doc.createElement('div'), time = doc.createElement('div'), text = doc.createElement('p');
        row.className = 'cue'; number.className = 'cue-number'; number.textContent = String(index + 1); number.setAttribute('aria-label', `Cue ${index + 1}`);
        time.className = 'cue-time'; time.textContent = `${formatTimestamp(cue.start)} → ${formatTimestamp(cue.end)}`;
        text.className = 'cue-text'; text.textContent = cue.text; content.append(time, text); row.append(number, content); overview.append(row);
      });
      const shift = result.offsetMilliseconds === 0 ? 'No timing shift.' : `Shifted ${result.offsetMilliseconds < 0 ? 'earlier' : 'later'} by ${Math.abs(result.offsetMilliseconds)} ms.`;
      say(`${result.stats.count} cue${result.stats.count === 1 ? '' : 's'} generated as ${result.format === 'srt' ? 'SRT' : 'WebVTT'}. ${shift} Source order kept.${result.stats.outOfOrder ? ' Cue starts are not in chronological order; they were not sorted.' : ''}${result.stats.adjacentOverlaps ? ' Adjacent overlapping cues kept.' : ''}${result.stats.identifiersDropped ? ' VTT identifiers were dropped for SRT.' : ''}${result.sourceFormat === 'vtt' && result.format === 'srt' ? ' VTT header text is not included in SRT.' : ''}`, 'valid');
    }
    form.addEventListener('submit', (event) => { event.preventDefault(); run(); });
    input.addEventListener('input', invalidate); offset.addEventListener('input', invalidate); target.addEventListener('change', invalidate);
    form.addEventListener('keydown', (event) => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !event.repeat) { event.preventDefault(); run(); } });
    byId('example-subtitles').addEventListener('click', () => { input.value = EXAMPLE; offset.value = '-1.250'; target.value = 'vtt'; fileInput.value = ''; invalidate(); say('Synthetic example loaded. Apply to move these cues 1.250 seconds earlier and convert to WebVTT.'); input.focus(); });
    byId('clear-subtitles').addEventListener('click', () => { input.value = ''; offset.value = '0'; target.value = 'srt'; fileInput.value = ''; invalidate(); input.focus(); });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0]; if (!file) return;
      invalidate(); const activeRevision = revision; fileInput.value = '';
      if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > LIMITS.fileBytes) { say('File exceeds 2,000,000 bytes. Choose a smaller file; it was not read.', 'invalid'); return; }
      say('Reading local subtitle file…');
      try {
        const bytes = await file.arrayBuffer();
        if (activeRevision !== revision) return;
        const decoded = decodeUtf8(bytes);
        if (!decoded.ok) { say(decoded.error, 'invalid'); return; }
        input.value = decoded.text; invalidate(); say('Local UTF-8 file loaded. Check your shift and output format, then choose Apply shift / convert.'); input.focus();
      } catch { if (activeRevision === revision) say('The file could not be read. Paste subtitle text instead.', 'invalid'); }
    });
    copy.addEventListener('click', async () => {
      if (!current) return;
      const activeRevision = revision, activeOperation = ++operation, text = current.output;
      const latest = () => activeRevision === revision && activeOperation === operation;
      exportStatus.textContent = 'Copying output…';
      try {
        if (typeof win.navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(text);
        if (latest()) exportStatus.textContent = 'Output copied.';
      } catch {
        if (!latest()) return;
        output.focus(); output.select(); exportStatus.textContent = 'Clipboard unavailable. Output is selected; press Ctrl+C or ⌘C to copy.';
      }
    });
    download.addEventListener('click', () => {
      if (!current) return;
      operation += 1; let url, link;
      try {
        url = win.URL.createObjectURL(new win.Blob([current.output], { type: current.format === 'vtt' ? 'text/vtt;charset=utf-8' : 'application/x-subrip;charset=utf-8' }));
        link = doc.createElement('a'); link.href = url; link.download = `subshift.${current.format}`; doc.body.append(link); link.click();
        exportStatus.textContent = 'Subtitle download started.';
      } catch { output.focus(); output.select(); exportStatus.textContent = 'Download unavailable. Copy the output and save it as an SRT or VTT file.'; }
      finally { link?.remove(); if (url) win.setTimeout(() => win.URL.revokeObjectURL(url), 1000); }
    });
    invalidate();
    byId('apply-subtitles').disabled = false;
  }
  return Object.freeze({ LIMITS, EXAMPLE, decodeUtf8, parseOffset, parseTimestamp, formatTimestamp, parseSubtitles, shiftSubtitles, initialize });
});
