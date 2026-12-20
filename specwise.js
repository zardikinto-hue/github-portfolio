(function attachSpecwise(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.Specwise = api;
    if (root.document) {
      const start = () => api.initialize(root.document);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    }
  }
})(typeof window === 'object' ? window : null, function createSpecwise() {
  'use strict';

  const MAX_INPUT_LENGTH = 12000;
  const MAX_SELECTORS = 100;
  const MAX_NESTING = 128;
  const WHITE = /[\t\n\f\r ]/;
  const HEX = /[0-9a-f]/i;
  const LETTER = /[a-z]/i;
  const DIGIT = /[0-9]/;

  class SelectorError extends Error {
    constructor(code, message, offset) {
      super(message);
      this.code = code;
      this.offset = offset;
    }
  }

  function error(code, message, offset) {
    throw new SelectorError(code, message, offset);
  }

  function isWhite(character) {
    return character !== undefined && WHITE.test(character);
  }

  function isNameChar(character) {
    if (character === undefined) return false;
    const point = character.codePointAt(0);
    return LETTER.test(character) || DIGIT.test(character) || character === '_' || character === '-' || point >= 0x80;
  }

  function isNameStart(character) {
    if (character === undefined) return false;
    const point = character.codePointAt(0);
    return LETTER.test(character) || character === '_' || character === '-' || point >= 0x80 || character === '\\';
  }

  function escapeEnd(source, index, baseOffset, allowLineBreak = false) {
    const start = index;
    index += 1;
    if (index >= source.length) error('escape', 'End the selector with a complete CSS escape.', baseOffset + start);
    const first = source[index];
    if (first === '\n' || first === '\r' || first === '\f') {
      if (allowLineBreak) {
        if (first === '\r' && source[index + 1] === '\n') index += 1;
        return index + 1;
      }
      error('escape', 'A CSS escape cannot end with a line break.', baseOffset + start);
    }
    if (HEX.test(first)) {
      let digits = 0;
      while (index < source.length && digits < 6 && HEX.test(source[index])) {
        index += 1;
        digits += 1;
      }
      if (isWhite(source[index])) {
        if (source[index] === '\r' && source[index + 1] === '\n') index += 1;
        index += 1;
      }
      return index;
    }
    return index + 1;
  }

  function meaningful(source) {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/[\t\n\f\r ]/g, '') !== '';
  }

  function trimRange(source, start, end) {
    while (start < end && isWhite(source[start])) start += 1;
    while (end > start && isWhite(source[end - 1])) end -= 1;
    return { start, end, value: source.slice(start, end) };
  }

  function rejectEmptyNestedFunctions(source, baseOffset) {
    const stack = [];
    let quote = '';
    let bracketDepth = 0;
    for (let index = 0; index < source.length;) {
      const character = source[index];
      if (quote) {
        if (character === '\\') index = escapeEnd(source, index, baseOffset, true);
        else {
          if (character === quote) quote = '';
          index += 1;
        }
        continue;
      }
      if (character === '/' && source[index + 1] === '*') {
        const close = source.indexOf('*/', index + 2);
        if (close === -1) error('comment', 'Close the CSS comment before the selector ends.', baseOffset + index);
        index = close + 2;
        continue;
      }
      if (character === '\\') {
        index = escapeEnd(source, index, baseOffset);
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        index += 1;
        continue;
      }
      if (character === '[') bracketDepth += 1;
      else if (character === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (!bracketDepth && character === '(') stack.push(index);
      else if (!bracketDepth && character === ')') {
        const open = stack.pop();
        if (open === undefined) error('parenthesis', 'Add a matching opening parenthesis for ).', baseOffset + index);
        if (!meaningful(source.slice(open + 1, index))) error('empty-argument', 'Functional selector arguments cannot be empty.', baseOffset + open + 1);
      }
      index += 1;
    }
    if (quote) error('quote', 'Close the quoted selector value.', baseOffset + source.length);
    if (stack.length) error('parenthesis', 'Close the functional selector with ).', baseOffset + stack.at(-1));
  }

  function splitList(source, baseOffset, splitLines) {
    const ranges = [];
    const stack = [];
    let quote = '';
    let segmentStart = 0;
    let lastSeparator = null;
    for (let index = 0; index < source.length;) {
      const character = source[index];
      if (character !== '\n' && character !== '\r' && !isWhite(character)) lastSeparator = null;
      if (quote) {
        if (character === '\\') {
          index = escapeEnd(source, index, baseOffset, true);
          continue;
        }
        if (character === quote) quote = '';
        index += 1;
        continue;
      }
      if (character === '/' && source[index + 1] === '*') {
        const close = source.indexOf('*/', index + 2);
        if (close === -1) error('comment', 'Close the CSS comment before the selector ends.', baseOffset + index);
        index = close + 2;
        continue;
      }
      if (character === '\\') {
        index = escapeEnd(source, index, baseOffset);
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        index += 1;
        continue;
      }
      if (splitLines && (character === '\n' || character === '\r') && stack.length === 0) {
        const range = trimRange(source, segmentStart, index);
        if (meaningful(range.value)) ranges.push(range);
        else if (lastSeparator !== 'comma') {
          error('empty-selector', 'Add a selector on both sides of every line break.', baseOffset + range.start);
        }
        if (character === '\r' && source[index + 1] === '\n') index += 1;
        segmentStart = index + 1;
        if (lastSeparator !== 'comma') lastSeparator = 'line';
        index += 1;
        continue;
      }
      if (character === '&') error('nesting', 'The nesting selector & is not supported.', baseOffset + index);
      if (character === '[') {
        if (stack.at(-1)?.kind === 'bracket') error('bracket', 'Attribute selectors cannot contain another opening bracket.', baseOffset + index);
        stack.push({ kind: 'bracket', offset: index });
      } else if (character === ']') {
        if (stack.at(-1)?.kind !== 'bracket') error('bracket', 'Add a matching opening bracket for ].', baseOffset + index);
        stack.pop();
      } else if (character === '(') {
        stack.push({ kind: 'paren', offset: index });
      } else if (character === ')') {
        if (stack.at(-1)?.kind !== 'paren') error('parenthesis', 'Add a matching opening parenthesis for ).', baseOffset + index);
        stack.pop();
        const innerStart = stack.at(-1)?.kind === 'bracket' ? stack.at(-1).offset + 1 : 0;
        if (innerStart && !meaningful(source.slice(innerStart, index))) error('empty-argument', 'Functional selector arguments cannot be empty.', baseOffset + innerStart);
      } else if (character === ',' && stack.length === 0) {
        ranges.push(trimRange(source, segmentStart, index));
        segmentStart = index + 1;
        lastSeparator = 'comma';
      }
      index += 1;
    }
    if (quote) error('quote', 'Close the quoted selector value.', baseOffset + source.length);
    if (stack.length) {
      const open = stack.at(-1);
      error(open.kind, open.kind === 'bracket' ? 'Close the attribute selector with ].' : 'Close the functional selector with ).', baseOffset + open.offset);
    }
    const finalRange = trimRange(source, segmentStart, source.length);
    if (meaningful(finalRange.value) || lastSeparator !== 'line' || ranges.length === 0) ranges.push(finalRange);
    for (const range of ranges) {
      if (!meaningful(range.value)) error('empty-selector', 'Add a selector on both sides of every comma.', baseOffset + range.start);
    }
    return ranges;
  }

  function decodeName(raw) {
    let value = '';
    for (let index = 0; index < raw.length;) {
      if (raw[index] !== '\\') {
        const point = raw.codePointAt(index);
        value += String.fromCodePoint(point);
        index += point > 0xffff ? 2 : 1;
        continue;
      }
      index += 1;
      if (HEX.test(raw[index] ?? '')) {
        const start = index;
        while (index < raw.length && index - start < 6 && HEX.test(raw[index])) index += 1;
        const point = Number.parseInt(raw.slice(start, index), 16);
        if (isWhite(raw[index])) {
          if (raw[index] === '\r' && raw[index + 1] === '\n') index += 1;
          index += 1;
        }
        value += point === 0 || point > 0x10ffff || point >= 0xd800 && point <= 0xdfff ? '\ufffd' : String.fromCodePoint(point);
      } else {
        value += raw[index] ?? '';
        index += 1;
      }
    }
    return value;
  }

  function compareSpecificity(left, right) {
    for (let index = 0; index < 3; index += 1) {
      if (left[index] !== right[index]) return left[index] > right[index] ? 1 : -1;
    }
    return 0;
  }

  function maximumSpecificity(selectors) {
    let best = [0, 0, 0];
    for (const item of selectors) if (compareSpecificity(item.specificity, best) > 0) best = item.specificity;
    return best;
  }

  class SelectorParser {
    constructor(source, baseOffset, nesting) {
      this.source = source;
      this.baseOffset = baseOffset;
      this.nesting = nesting;
      this.index = 0;
      this.specificity = [0, 0, 0];
    }

    fail(code, message, index = this.index) {
      error(code, message, this.baseOffset + index);
    }

    add(position, amount = 1) {
      this.specificity[position] += amount;
      if (!Number.isSafeInteger(this.specificity[position])) this.fail('range', 'Specificity is outside the safe integer range.');
    }

    skipTrivia() {
      for (;;) {
        while (isWhite(this.source[this.index])) this.index += 1;
        if (this.source[this.index] !== '/' || this.source[this.index + 1] !== '*') return;
        const close = this.source.indexOf('*/', this.index + 2);
        if (close === -1) this.fail('comment', 'Close the CSS comment before the selector ends.');
        this.index = close + 2;
      }
    }

    consumeName(allowDigitStart = false) {
      const start = this.index;
      const first = this.source[this.index];
      if (!(isNameStart(first) || allowDigitStart && first !== undefined && (DIGIT.test(first) || first === '-'))) {
        this.fail('name', 'Add a CSS identifier after this selector marker.');
      }
      while (this.index < this.source.length) {
        const character = this.source[this.index];
        if (isNameChar(character)) this.index += character.codePointAt(0) > 0xffff ? 2 : 1;
        else if (character === '\\') this.index = escapeEnd(this.source, this.index, this.baseOffset);
        else break;
      }
      return { raw: this.source.slice(start, this.index), value: decodeName(this.source.slice(start, this.index)) };
    }

    consumeAttribute() {
      const start = this.index;
      this.index += 1;
      let quote = '';
      while (this.index < this.source.length) {
        const character = this.source[this.index];
        if (quote) {
          if (character === '\\') this.index = escapeEnd(this.source, this.index, this.baseOffset, true);
          else {
            if (character === quote) quote = '';
            this.index += 1;
          }
          continue;
        }
        if (character === '\\') this.index = escapeEnd(this.source, this.index, this.baseOffset);
        else if (character === '"' || character === "'") {
          quote = character;
          this.index += 1;
        } else if (character === '/' && this.source[this.index + 1] === '*') {
          const close = this.source.indexOf('*/', this.index + 2);
          if (close === -1) this.fail('comment', 'Close the CSS comment before the selector ends.');
          this.index = close + 2;
        } else if (character === '[') this.fail('bracket', 'Attribute selectors cannot contain another opening bracket.');
        else if (character === ']') {
          const body = this.source.slice(start + 1, this.index);
          if (!meaningful(body)) this.fail('empty-attribute', 'Add an attribute name inside the brackets.', start);
          this.index += 1;
          this.add(1);
          return;
        } else this.index += 1;
      }
      this.fail('bracket', 'Close the attribute selector with ].', start);
    }

    consumeFunction() {
      const open = this.index;
      this.index += 1;
      let depth = 1;
      let quote = '';
      let bracket = false;
      for (let index = this.index; index < this.source.length;) {
        const character = this.source[index];
        if (quote) {
          if (character === '\\') index = escapeEnd(this.source, index, this.baseOffset, true);
          else {
            if (character === quote) quote = '';
            index += 1;
          }
        } else if (character === '/' && this.source[index + 1] === '*') {
          const close = this.source.indexOf('*/', index + 2);
          if (close === -1) this.fail('comment', 'Close the CSS comment before the selector ends.', index);
          index = close + 2;
        } else if (character === '\\') index = escapeEnd(this.source, index, this.baseOffset);
        else if (character === '"' || character === "'") {
          quote = character;
          index += 1;
        } else if (character === '[') {
          bracket = true;
          index += 1;
        } else if (character === ']') {
          bracket = false;
          index += 1;
        } else if (!bracket && character === '(') {
          depth += 1;
          index += 1;
        } else if (!bracket && character === ')') {
          depth -= 1;
          if (depth === 0) {
            const content = this.source.slice(open + 1, index);
            if (!meaningful(content)) this.fail('empty-argument', 'Functional selector arguments cannot be empty.', open + 1);
            rejectEmptyNestedFunctions(content, this.baseOffset + open + 1);
            this.index = index + 1;
            return { content, contentOffset: open + 1 };
          }
          index += 1;
        } else index += 1;
      }
      this.fail('parenthesis', 'Close the functional selector with ).', open);
    }

    parseNested(content, contentOffset) {
      return parseSelectorList(content, this.baseOffset + contentOffset, this.nesting + 1, false);
    }

    parseNth(content, contentOffset) {
      const divider = findNthDivider(content);
      const formulaRaw = divider ? content.slice(0, divider.start) : content;
      const formula = formulaRaw.replace(/\/\*[\s\S]*?\*\//g, '').trim();
      if (!formula) error('nth-formula', 'Add an An+B formula such as odd, even or 2n + 1.', this.baseOffset + contentOffset);
      if (!/^(?:odd|even|[+-]?\d*n(?:\s*[+-]\s*\d+)?|[+-]?\d+)$/i.test(formula)) {
        error('nth-formula', 'Use an An+B formula such as odd, even or 2n + 1.', this.baseOffset + contentOffset);
      }
      if (!divider) return [0, 0, 0];
      const listStart = divider.end;
      let first = listStart;
      while (first < content.length && isWhite(content[first])) first += 1;
      if (first === content.length) error('empty-selector', 'Add selectors after the nth-child “of” keyword.', this.baseOffset + contentOffset + first);
      const nested = this.parseNested(content.slice(first), contentOffset + first);
      return maximumSpecificity(nested);
    }

    parsePseudo() {
      const marker = this.index;
      this.index += 1;
      const element = this.source[this.index] === ':';
      if (element) this.index += 1;
      if (this.source[this.index] === ':') this.fail('pseudo', 'Use one colon for a pseudo-class or two for a pseudo-element.', marker);
      const pseudo = this.consumeName();
      const name = pseudo.value.toLowerCase();
      const functional = this.source[this.index] === '(';
      if (!element) {
        if (!functional) {
          this.add(['before', 'after', 'first-letter', 'first-line'].includes(name) ? 2 : 1);
          return;
        }
        const args = this.consumeFunction();
        if (name === 'where') {
          this.parseNested(args.content, args.contentOffset);
          return;
        }
        if (name === 'is' || name === 'not' || name === 'has') {
          const nested = this.parseNested(args.content, args.contentOffset);
          const best = maximumSpecificity(nested);
          this.add(0, best[0]);
          this.add(1, best[1]);
          this.add(2, best[2]);
          return;
        }
        if (name === 'nth-child' || name === 'nth-last-child') {
          this.add(1);
          const best = this.parseNth(args.content, args.contentOffset);
          this.add(0, best[0]);
          this.add(1, best[1]);
          this.add(2, best[2]);
          return;
        }
        this.add(1);
        return;
      }
      this.add(2);
      if (name === 'slotted') {
        if (!functional) this.fail('pseudo', '::slotted() needs a selector argument.', marker);
        const args = this.consumeFunction();
        const nested = this.parseNested(args.content, args.contentOffset);
        const best = maximumSpecificity(nested);
        this.add(0, best[0]);
        this.add(1, best[1]);
        this.add(2, best[2]);
        return;
      }
      if (name === 'part' && !functional) this.fail('pseudo', '::part() needs a part name.', marker);
      if (functional) this.consumeFunction();
    }

    consumeNamespaceType(prefixKind) {
      this.index += 1;
      if (this.source[this.index] === '*') this.index += 1;
      else {
        this.consumeName();
        this.add(2);
      }
      return prefixKind;
    }

    parse() {
      if (this.nesting > MAX_NESTING) this.fail('nesting-depth', `Keep functional selector nesting at ${MAX_NESTING} levels or fewer.`, 0);
      let sawSelectorPart = false;
      while (this.index < this.source.length) {
        this.skipTrivia();
        if (this.index >= this.source.length) break;
        const character = this.source[this.index];
        if (character === '#') {
          this.index += 1;
          this.consumeName(true);
          this.add(0);
          sawSelectorPart = true;
        } else if (character === '.') {
          this.index += 1;
          this.consumeName();
          this.add(1);
          sawSelectorPart = true;
        } else if (character === '[') {
          this.consumeAttribute();
          sawSelectorPart = true;
        } else if (character === ':') {
          this.parsePseudo();
          sawSelectorPart = true;
        } else if (character === '*') {
          this.index += 1;
          if (this.source[this.index] === '|' && this.source[this.index + 1] !== '|') this.consumeNamespaceType('universal');
          sawSelectorPart = true;
        } else if (character === '|' && this.source[this.index + 1] !== '|') {
          this.consumeNamespaceType('empty');
          sawSelectorPart = true;
        } else if (isNameStart(character) && !(character === '-' && DIGIT.test(this.source[this.index + 1] ?? ''))) {
          this.consumeName();
          if (this.source[this.index] === '|' && this.source[this.index + 1] !== '|') this.consumeNamespaceType('named');
          else this.add(2);
          sawSelectorPart = true;
        } else if (character === '|' && this.source[this.index + 1] === '|') {
          this.index += 2;
        } else if (character === '>' || character === '+' || character === '~') {
          this.index += 1;
        } else if (character === '&') this.fail('nesting', 'The nesting selector & is not supported.');
        else if (character === '(' || character === ')' || character === ']' || character === ',') this.fail('syntax', 'This selector has a misplaced delimiter.');
        else this.fail('syntax', 'Use valid CSS selector syntax; this character is not part of a selector.');
      }
      if (!sawSelectorPart) this.fail('empty-selector', 'Add a selector to analyze.', 0);
      return Object.freeze({ specificity: Object.freeze(this.specificity.slice()) });
    }
  }

  function findNthDivider(source) {
    let quote = '';
    let parentheses = 0;
    let brackets = 0;
    for (let index = 0; index < source.length;) {
      const character = source[index];
      if (quote) {
        if (character === '\\') index = escapeEnd(source, index, 0, true);
        else {
          if (character === quote) quote = '';
          index += 1;
        }
      } else if (character === '/' && source[index + 1] === '*') {
        const close = source.indexOf('*/', index + 2);
        index = close === -1 ? source.length : close + 2;
      } else if (character === '\\') index = escapeEnd(source, index, 0);
      else if (character === '"' || character === "'") {
        quote = character;
        index += 1;
      } else if (character === '(') {
        parentheses += 1;
        index += 1;
      } else if (character === ')') {
        parentheses -= 1;
        index += 1;
      } else if (character === '[') {
        brackets += 1;
        index += 1;
      } else if (character === ']') {
        brackets -= 1;
        index += 1;
      } else if (!parentheses && !brackets && (LETTER.test(character) || character === '_' || character.charCodeAt(0) >= 0x80 || character === '\\')) {
        const start = index;
        let raw = '';
        if (character === '\\') {
          const end = escapeEnd(source, index, 0);
          raw = source.slice(index, end);
          index = end;
        } else {
          while (index < source.length && isNameChar(source[index])) index += source[index].codePointAt(0) > 0xffff ? 2 : 1;
          raw = source.slice(start, index);
        }
        const beforeSpace = start > 0 && isWhite(source[start - 1]);
        const afterSpace = index < source.length && isWhite(source[index]);
        if (decodeName(raw).toLowerCase() === 'of' && beforeSpace && afterSpace) return { start, end: index };
      } else index += 1;
    }
    return null;
  }

  function parseSelectorList(source, baseOffset = 0, nesting = 0, topLevel = true) {
    const ranges = splitList(source, baseOffset, topLevel);
    if (topLevel && ranges.length > MAX_SELECTORS) {
      error('selector-limit', `Use at most ${MAX_SELECTORS} top-level selectors at a time.`, baseOffset + ranges[MAX_SELECTORS].start);
    }
    return ranges.map((range) => {
      const parsed = new SelectorParser(range.value, baseOffset + range.start, nesting).parse();
      return Object.freeze({ selector: range.value, specificity: parsed.specificity });
    });
  }

  function analyze(source) {
    if (typeof source !== 'string') return Object.freeze({ ok: false, error: Object.freeze({ code: 'type', message: 'Enter a selector list as text.', offset: 0 }) });
    if (source.length > MAX_INPUT_LENGTH) return Object.freeze({ ok: false, error: Object.freeze({ code: 'length', message: `Use at most ${MAX_INPUT_LENGTH.toLocaleString('en-US')} UTF-16 code units.`, offset: MAX_INPUT_LENGTH }) });
    for (let index = 0; index < source.length; index += 1) {
      const point = source.charCodeAt(index);
      if ((point < 0x20 && ![0x09, 0x0a, 0x0c, 0x0d].includes(point)) || point >= 0x7f && point <= 0x9f) {
        return Object.freeze({ ok: false, error: Object.freeze({ code: 'control', message: 'Remove control characters from the selector list.', offset: index }) });
      }
    }
    try {
      const selectors = parseSelectorList(source, 0, 0, true);
      return Object.freeze({ ok: true, selectors: Object.freeze(selectors) });
    } catch (caught) {
      const issue = caught instanceof SelectorError ? caught : new SelectorError('syntax', 'This selector could not be analyzed.', 0);
      return Object.freeze({ ok: false, error: Object.freeze({ code: issue.code, message: issue.message, offset: issue.offset }) });
    }
  }

  function compareTuples(left, right) {
    return Array.isArray(left) && left.length === 3 && Array.isArray(right) && right.length === 3
      ? compareSpecificity(left, right)
      : null;
  }

  function initialize(doc) {
    const form = doc.getElementById('specwise-form');
    if (!form || form.dataset.initialized) return;
    form.dataset.initialized = 'true';
    const input = doc.getElementById('selector-input');
    const status = doc.getElementById('analysis-status');
    const rows = doc.getElementById('specificity-rows');
    const winner = doc.getElementById('winner-readout');
    const sortButton = doc.getElementById('sort-selectors');
    let current = null;
    let order = 'source';

    const say = (message, state) => {
      status.textContent = message;
      status.dataset.state = state;
    };
    const clearResult = () => {
      current = null;
      rows.replaceChildren();
      winner.replaceChildren();
      sortButton.disabled = true;
      sortButton.setAttribute('aria-pressed', 'false');
      sortButton.textContent = 'Input order';
      order = 'source';
    };
    const render = () => {
      if (!current) return;
      const ordered = current.selectors.map((item, sourceIndex) => ({ ...item, sourceIndex }));
      if (order === 'specificity') ordered.sort((left, right) => compareSpecificity(right.specificity, left.specificity) || left.sourceIndex - right.sourceIndex);
      const best = maximumSpecificity(current.selectors);
      const top = current.selectors.filter((item) => compareSpecificity(item.specificity, best) === 0);
      const list = doc.createDocumentFragment();
      for (const item of ordered) {
        const row = doc.createElement('tr');
        const selectorCell = doc.createElement('th');
        selectorCell.scope = 'row';
        const code = doc.createElement('code');
        code.textContent = item.selector;
        selectorCell.append(code);
        row.append(selectorCell);
        for (const value of item.specificity) {
          const cell = doc.createElement('td');
          cell.textContent = String(value);
          row.append(cell);
        }
        if (compareSpecificity(item.specificity, best) === 0) {
          const mark = doc.createElement('span');
          mark.className = 'specwise-top-mark';
          mark.textContent = 'Highest';
          mark.setAttribute('aria-label', 'Highest specificity');
          row.lastElementChild.append(doc.createTextNode(' '), mark);
        }
        list.append(row);
      }
      rows.replaceChildren(list);
      const title = doc.createElement('strong');
      title.className = 'specwise-winner-title';
      title.textContent = top.length === 1 ? 'Highest specificity' : `${top.length} selectors share the highest specificity`;
      const value = doc.createElement('code');
      value.className = 'specwise-winner-value';
      value.textContent = top.length === 1 ? `${top[0].selector} · ${formatTuple(best)}` : formatTuple(best);
      winner.replaceChildren(title, value);
      sortButton.disabled = current.selectors.length < 2;
      sortButton.setAttribute('aria-pressed', order === 'specificity' ? 'true' : 'false');
      sortButton.textContent = order === 'specificity' ? 'Highest first' : 'Input order';
    };
    const run = () => {
      clearResult();
      const result = analyze(input.value);
      if (!result.ok) {
        input.setAttribute('aria-invalid', 'true');
        say(`${result.error.message} (Position ${result.error.offset + 1}.)`, 'error');
        input.focus();
        return;
      }
      input.removeAttribute('aria-invalid');
      current = result;
      render();
      const best = maximumSpecificity(result.selectors);
      const topCount = result.selectors.filter((item) => compareSpecificity(item.specificity, best) === 0).length;
      say(`${result.selectors.length} selector${result.selectors.length === 1 ? '' : 's'} analyzed. ${topCount === 1 ? 'One selector has' : `${topCount} selectors share`} the highest specificity: ${formatTuple(best)}.`, 'ready');
    };

    input.addEventListener('input', () => {
      clearResult();
      input.removeAttribute('aria-invalid');
      say('Selector list changed. Analyze it to refresh the results.', 'empty');
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      run();
    });
    sortButton.addEventListener('click', () => {
      if (!current) return;
      order = order === 'source' ? 'specificity' : 'source';
      render();
    });
    doc.getElementById('load-example').addEventListener('click', () => {
      input.value = [
        ':where(#app) .notice',
        '.panel :is(h2, #current)',
        'main .notice',
        '#app .notice',
      ].join('\n');
      run();
    });
    doc.getElementById('clear-selectors').addEventListener('click', () => {
      input.value = '';
      clearResult();
      input.removeAttribute('aria-invalid');
      say('Selector list cleared.', 'empty');
      input.focus();
    });
    run();
  }

  function formatTuple(tuple) {
    return `(${tuple[0]}, ${tuple[1]}, ${tuple[2]})`;
  }

  return Object.freeze({ MAX_INPUT_LENGTH, MAX_SELECTORS, analyze, compareSpecificity: compareTuples, initialize });
});
