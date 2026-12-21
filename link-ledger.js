'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.LinkLedger = api;
}(typeof globalThis === 'object' ? globalThis : this, function () {
  const LIMITS = Object.freeze({ inputUnits: 100000, lines: 2000, links: 500, definitions: 250 });

  function failure(code, message) {
    return { ok: false, error: { code, message } };
  }

  function normalizeId(value) {
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function escapedAt(text, index) {
    let count = 0;
    for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) count += 1;
    return count % 2 === 1;
  }

  function fenceStart(line) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match || match[1][0] === '`' && match[2].includes('`')) return null;
    return { char: match[1][0], length: match[1].length };
  }

  function isFenceEnd(line, fence) {
    const match = /^ {0,3}(`+|~+)[ \t]*$/.exec(line);
    return Boolean(match && match[1][0] === fence.char && match[1].length >= fence.length);
  }

  function codeMask(line) {
    const mask = new Uint8Array(line.length);
    const runs = [];
    for (let i = 0; i < line.length;) {
      if (line[i] !== '`') { i += 1; continue; }
      let end = i + 1;
      while (line[end] === '`') end += 1;
      if (!escapedAt(line, i)) runs.push({ start: i, end, length: end - i, next: -1 });
      i = end;
    }
    const latest = new Map();
    for (let i = 0; i < runs.length; i += 1) {
      const previous = latest.get(runs[i].length);
      if (previous !== undefined) runs[previous].next = i;
      latest.set(runs[i].length, i);
    }
    let coveredUntil = -1;
    for (let i = 0; i < runs.length; i += 1) {
      const run = runs[i];
      if (run.start < coveredUntil || run.next < 0) continue;
      const close = runs[run.next];
      mask.fill(1, run.start, close.end);
      coveredUntil = close.end;
    }
    return mask;
  }

  function bracketPairs(text, mask) {
    const pairs = new Int32Array(text.length);
    pairs.fill(-1);
    const stack = [];
    for (let i = 0; i < text.length; i += 1) {
      if (mask && mask[i]) continue;
      if (text[i] === '\\') { i += 1; continue; }
      if (text[i] === '[') stack.push(i);
      else if (text[i] === ']' && stack.length) pairs[stack.pop()] = i;
    }
    return pairs;
  }

  function parseBracket(text, start, pairs) {
    const close = pairs[start];
    return text[start] === '[' && close >= 0 ? { content: text.slice(start + 1, close), close } : null;
  }

  function skipSpace(text, index) {
    while (index < text.length && /[ \t]/.test(text[index])) index += 1;
    return index;
  }

  function parseQuotedTitle(text, index) {
    const quote = text[index];
    if (quote !== '"' && quote !== "'") return -1;
    for (let i = index + 1; i < text.length; i += 1) {
      if (text[i] === '\\') { i += 1; continue; }
      if (text[i] === quote) return i + 1;
    }
    return -1;
  }

  function parseInlineDestination(text, open) {
    let i = skipSpace(text, open + 1);
    if (i >= text.length) return null;
    if (text[i] === ')') return { destination: '', end: i + 1 };
    let destination = '';
    if (text[i] === '<') {
      i += 1;
      let closed = false;
      while (i < text.length) {
        if (text[i] === '\\' && i + 1 < text.length) {
          destination += text.slice(i, i + 2);
          i += 2;
        } else if (text[i] === '>') {
          i += 1;
          closed = true;
          break;
        } else if (/[\s<>]/.test(text[i])) return null;
        else { destination += text[i]; i += 1; }
      }
      if (!closed) return null;
      const afterDestination = i;
      i = skipSpace(text, i);
      if (i < text.length && text[i] !== ')') {
        if (i === afterDestination) return null;
        const titleEnd = parseQuotedTitle(text, i);
        if (titleEnd < 0) return null;
        i = skipSpace(text, titleEnd);
      }
      return text[i] === ')' ? { destination, end: i + 1 } : null;
    }

    let depth = 0;
    while (i < text.length) {
      const char = text[i];
      if (char === '\\' && i + 1 < text.length) {
        destination += text.slice(i, i + 2);
        i += 2;
      } else if (char === '(') {
        depth += 1;
        destination += char;
        i += 1;
      } else if (char === ')') {
        if (depth === 0) return { destination, end: i + 1 };
        depth -= 1;
        destination += char;
        i += 1;
      } else if (/[ \t]/.test(char)) {
        const destinationEnd = i;
        i = skipSpace(text, i);
        if (text[i] !== ')') {
          const titleEnd = parseQuotedTitle(text, i);
          if (titleEnd < 0) return null;
          i = skipSpace(text, titleEnd);
        }
        return text[i] === ')' ? { destination: text.slice(open + 1, destinationEnd).trimStart(), end: i + 1 } : null;
      } else {
        destination += char;
        i += 1;
      }
    }
    return null;
  }

  function parseDefinition(line, mask) {
    const startMatch = /^ {0,3}\[/.exec(line);
    if (!startMatch) return null;
    const start = startMatch[0].length - 1;
    const bracket = parseBracket(line, start, bracketPairs(line, mask));
    if (!bracket || !bracket.content.trim() || line[bracket.close + 1] !== ':') return null;
    let i = skipSpace(line, bracket.close + 2);
    if (i >= line.length) return null;
    let destination;
    if (line[i] === '<') {
      const close = line.indexOf('>', i + 1);
      if (close < 0 || /[\s<>]/.test(line.slice(i + 1, close))) return null;
      destination = line.slice(i + 1, close);
    } else {
      const match = /^\S+/.exec(line.slice(i));
      if (!match) return null;
      destination = match[0];
    }
    return { id: bracket.content, normalizedId: normalizeId(bracket.content), destination };
  }

  function headingForLine(line) {
    const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*)$/.exec(line);
    if (!match) return null;
    let text = (match[2] || '').trim();
    text = text.replace(/[ \t]+#+[ \t]*$/, '').trim();
    return { text, level: match[1].length };
  }

  function analyzeMarkdown(input) {
    if (typeof input !== 'string') return failure('invalid-input', 'Markdown input must be text.');
    if (input.length > LIMITS.inputUnits) return failure('input-too-large', 'Markdown input is too large.');
    if (/\r(?!\n)/.test(input)) return failure('invalid-line-ending', 'Use LF or CRLF line endings.');
    const lines = input.replace(/\r\n/g, '\n').split('\n');
    if (lines.length > LIMITS.lines) return failure('too-many-lines', 'Markdown has too many lines.');

    const links = [];
    const definitions = [];
    const headings = [];
    const issues = [];
    const firstDefinitions = new Map();
    let fence = null;

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      if (fence) {
        if (isFenceEnd(line, fence)) fence = null;
        continue;
      }
      const openingFence = fenceStart(line);
      if (openingFence) { fence = openingFence; continue; }

      const heading = headingForLine(line);
      if (heading !== null) headings.push({ text: heading.text, level: heading.level, line: lineIndex + 1 });
      if (lineIndex > 0 && lines[lineIndex - 1].trim() && !/^ {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(lines[lineIndex - 1])) {
        const setext = /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
        if (setext) {
          const previous = lines[lineIndex - 1].replace(/^ {0,3}/, '').trim();
          if (headingForLine(lines[lineIndex - 1]) === null) headings.push({ text: previous, level: setext[1][0] === '=' ? 1 : 2, line: lineIndex });
        }
      }

      const mask = codeMask(line);
      const definition = parseDefinition(line, mask);
      if (definition) {
        if (definitions.length >= LIMITS.definitions) return failure('too-many-definitions', 'Markdown has too many reference definitions.');
        const duplicate = firstDefinitions.has(definition.normalizedId);
        const record = { ...definition, line: lineIndex + 1, duplicate };
        definitions.push(record);
        if (!duplicate) firstDefinitions.set(definition.normalizedId, record);
        else issues.push({ code: 'duplicate-reference-definition', line: lineIndex + 1, referenceId: definition.normalizedId, message: 'Duplicate reference definition.' });
      }

      const pairs = bracketPairs(line, mask);
      for (let i = 0; i < line.length;) {
        let image = false;
        let start = i;
        if (line[i] === '!' && line[i + 1] === '[' && !mask[i] && !mask[i + 1] && !escapedAt(line, i)) {
          image = true;
          start = i + 1;
        } else if (line[i] !== '[' || mask[i] || escapedAt(line, i)) {
          i += 1;
          continue;
        }
        const bracket = parseBracket(line, start, pairs);
        if (!bracket) { i += 1; continue; }
        const after = bracket.close + 1;
        if (line[after] === '(') {
          const parsed = parseInlineDestination(line, after);
          if (!parsed) break;
          if (links.length >= LIMITS.links) return failure('too-many-links', 'Markdown has too many links.');
          links.push({ type: image ? 'image' : 'inline', label: bracket.content, destination: parsed.destination, line: lineIndex + 1, referenceId: null, resolved: true });
          i = parsed.end;
          continue;
        }
        if (line[after] === '[') {
          const reference = parseBracket(line, after, pairs);
          if (!reference) { i = after; continue; }
          const rawId = reference.content || bracket.content;
          const referenceId = normalizeId(rawId);
          if (!referenceId) { i = reference.close + 1; continue; }
          if (links.length >= LIMITS.links) return failure('too-many-links', 'Markdown has too many links.');
          const target = firstDefinitions.get(referenceId);
          links.push({ type: image ? 'image-reference' : 'reference', label: bracket.content, destination: target ? target.destination : null, line: lineIndex + 1, referenceId, resolved: Boolean(target) });
          i = reference.close + 1;
          continue;
        }
        i = after;
      }
    }

    // Resolve references that appeared before their definitions, retaining source-order issue reporting.
    const unresolved = [];
    for (const link of links) {
      if (link.type !== 'reference' && link.type !== 'image-reference') continue;
      const target = firstDefinitions.get(link.referenceId);
      link.destination = target ? target.destination : null;
      link.resolved = Boolean(target);
      if (!target) unresolved.push({ code: 'unresolved-reference', line: link.line, referenceId: link.referenceId, message: 'Reference definition not found.' });
    }
    const duplicates = issues.filter((issue) => issue.code === 'duplicate-reference-definition');
    issues.length = 0;
    issues.push(...duplicates, ...unresolved);
    issues.sort((a, b) => a.line - b.line);

    const inlineLinks = links.filter((link) => link.type === 'inline').length;
    const referenceLinks = links.filter((link) => link.type === 'reference').length;
    const images = links.filter((link) => link.type === 'image' || link.type === 'image-reference').length;
    return {
      ok: true,
      links,
      definitions,
      headings,
      issues,
      totals: {
        links: links.length,
        inlineLinks,
        referenceLinks,
        images,
        definitions: definitions.length,
        unresolvedReferences: unresolved.length,
        duplicateDefinitions: duplicates.length,
      },
    };
  }

  return Object.freeze({ analyzeMarkdown, LIMITS });
}));
