(function attachPointerStudio(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PointerStudio = api;
})(typeof window === 'object' ? window : null, function createPointerStudio() {
  'use strict';

  const LIMITS = Object.freeze({ inputUnits: 100000, pointerUnits: 2000, segments: 100, depth: 64, nodes: 10000 });

  function failure(code, message) {
    return { ok: false, error: { code, message } };
  }

  function decodeSegment(segment) {
    let decoded = '';
    for (let i = 0; i < segment.length; i += 1) {
      if (segment[i] !== '~') {
        decoded += segment[i];
        continue;
      }
      const escape = segment[i + 1];
      if (escape === '0') decoded += '~';
      else if (escape === '1') decoded += '/';
      else return null;
      i += 1;
    }
    return decoded;
  }

  function parsePointer(pointerText) {
    if (pointerText === '') return { ok: true, segments: [] };
    if (pointerText[0] !== '/') return { ok: false, error: 'Use an empty pointer or a slash-prefixed pointer.' };
    const rawSegments = pointerText.slice(1).split('/');
    if (rawSegments.length > LIMITS.segments) return { ok: false, code: 'segment-limit', error: 'Pointer has too many segments.' };
    const segments = [];
    for (const raw of rawSegments) {
      const decoded = decodeSegment(raw);
      if (decoded === null) return { ok: false, error: 'Pointer contains an invalid tilde escape.' };
      segments.push(decoded);
    }
    return { ok: true, segments };
  }

  function valueType(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'object') return 'object';
    if (typeof value === 'string') return 'string';
    if (typeof value === 'number') return 'number';
    return 'boolean';
  }

  function measureDocument(rootValue) {
    const stack = [{ value: rootValue, depth: 0 }];
    let documentNodes = 0;
    let documentDepth = 0;
    while (stack.length > 0) {
      const entry = stack.pop();
      if (entry.depth > LIMITS.depth) return { ok: false, code: 'depth-limit', message: 'JSON document is nested too deeply.' };
      documentNodes += 1;
      if (documentNodes > LIMITS.nodes) return { ok: false, code: 'node-limit', message: 'JSON document has too many values.' };
      if (entry.depth > documentDepth) documentDepth = entry.depth;
      if (Array.isArray(entry.value)) {
        for (let i = entry.value.length - 1; i >= 0; i -= 1) stack.push({ value: entry.value[i], depth: entry.depth + 1 });
      } else if (entry.value !== null && typeof entry.value === 'object') {
        const keys = Object.keys(entry.value);
        for (let i = keys.length - 1; i >= 0; i -= 1) stack.push({ value: entry.value[keys[i]], depth: entry.depth + 1 });
      }
    }
    return { ok: true, documentNodes, documentDepth };
  }

  function arrayIndex(segment, length) {
    if (segment === '0') return 0;
    if (!/^[1-9][0-9]*$/.test(segment)) return -1;
    if (segment.length > String(length - 1).length) return -1;
    const index = Number(segment);
    return Number.isSafeInteger(index) && index < length ? index : -1;
  }

  function inspectPointer(jsonText, pointerText) {
    if (typeof jsonText !== 'string' || typeof pointerText !== 'string') {
      return failure('type', 'Provide JSON text and a pointer as strings.');
    }
    if (jsonText.length > LIMITS.inputUnits) return failure('input-limit', 'JSON text exceeds the allowed size.');
    if (pointerText.length > LIMITS.pointerUnits) return failure('pointer-limit', 'Pointer exceeds the allowed size.');

    const parsedPointer = parsePointer(pointerText);
    if (!parsedPointer.ok) return failure(parsedPointer.code || 'pointer-syntax', parsedPointer.error);

    let rootValue;
    try {
      rootValue = JSON.parse(jsonText);
    } catch {
      return failure('json', 'JSON text is not valid.');
    }

    const document = measureDocument(rootValue);
    if (!document.ok) return failure(document.code, document.message);

    let current = rootValue;
    let matchedSegments = 0;
    let found = true;
    for (const segment of parsedPointer.segments) {
      if (Array.isArray(current)) {
        const index = arrayIndex(segment, current.length);
        if (index < 0 || !Object.prototype.hasOwnProperty.call(current, index)) {
          found = false;
          break;
        }
        current = current[index];
      } else if (current !== null && typeof current === 'object') {
        if (!Object.prototype.hasOwnProperty.call(current, segment)) {
          found = false;
          break;
        }
        current = current[segment];
      } else {
        found = false;
        break;
      }
      matchedSegments += 1;
    }

    const type = found ? valueType(current) : null;
    return {
      ok: true,
      segments: parsedPointer.segments,
      segmentCount: parsedPointer.segments.length,
      found,
      matchedSegments,
      rootType: valueType(rootValue),
      nodeType: type,
      childCount: !found ? null : type === 'array' ? current.length : type === 'object' ? Object.keys(current).length : null,
      stringLength: !found || type !== 'string' ? null : current.length,
      documentNodes: document.documentNodes,
      documentDepth: document.documentDepth,
    };
  }

  return Object.freeze({ inspectPointer, LIMITS });
});
