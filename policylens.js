(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.PolicyLens = api;
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const LIMITS = Object.freeze({ inputUnits: 100000, policies: 8, directives: 128, valuesPerDirective: 256 });
  const ASCII_WS = /[ \t\n\f\v]+/;
  const ASCII_TRIM = /^[ \t\n\f\v]+|[ \t\n\f\v]+$/g;
  const NAME = /^[A-Za-z][A-Za-z0-9-]*$/;
  const RISK_RULES = Object.freeze([
    Object.freeze({ id: 'wildcard', matches: (value) => value === '*' }),
    Object.freeze({ id: 'unsafe-inline', matches: (value) => value === "'unsafe-inline'" }),
    Object.freeze({ id: 'unsafe-eval', matches: (value) => value === "'unsafe-eval'" }),
    Object.freeze({ id: 'data-uri', matches: (value) => value.startsWith('data:') }),
    Object.freeze({ id: 'blob-uri', matches: (value) => value.startsWith('blob:') }),
  ]);

  function failure(code, error, details) {
    return Object.assign({ ok: false, code, error }, details || {});
  }

  function splitPolicies(text) {
    const lines = text.split('\n');
    const blocks = [];
    let current = [];
    let startLine = 1;
    for (let i = 0; i < lines.length; i += 1) {
      if (/^[ \t\f\v]*$/.test(lines[i])) {
        if (current.length) {
          blocks.push({ text: current.join('\n'), startLine });
          current = [];
        }
      } else {
        if (!current.length) startLine = i + 1;
        current.push(lines[i]);
      }
    }
    if (current.length) blocks.push({ text: current.join('\n'), startLine });
    return blocks;
  }

  function analyzePolicy(source) {
    if (typeof source !== 'string') return failure('input-type', 'Input must be a string.');
    if (source.length > LIMITS.inputUnits) return failure('input-too-large', 'Input exceeds the configured size limit.');
    const loneCr = /\r(?!\n)/.exec(source);
    if (loneCr) {
      const line = source.slice(0, loneCr.index).split('\n').length;
      return failure('lone-cr', 'Input contains a carriage return that is not part of a CRLF line ending.', { line });
    }
    const text = source.replace(/\r\n/g, '\n');
    if (!text.replace(/[ \t\n\f\v]/g, '')) return failure('empty-input', 'Enter at least one directive.');

    const blocks = splitPolicies(text);
    const policyBlocks = [];
    for (const block of blocks) {
      const rawSegments = block.text.split(';');
      const segments = [];
      let line = block.startLine;
      for (const raw of rawSegments) {
        const trimmed = raw.replace(ASCII_TRIM, '');
        if (trimmed) segments.push({ text: trimmed, line });
        line += (raw.match(/\n/g) || []).length;
      }
      if (segments.length) policyBlocks.push({ ...block, segments });
    }
    if (!policyBlocks.length) return failure('empty-input', 'Enter at least one directive.');
    if (policyBlocks.length > LIMITS.policies) {
      return failure('too-many-policies', 'Input exceeds the configured policy limit.', { policy: LIMITS.policies + 1, line: policyBlocks[LIMITS.policies].startLine });
    }

    const policies = [];
    const allFindings = [];
    let directiveTotal = 0;
    let valueTotal = 0;

    for (let policyOffset = 0; policyOffset < policyBlocks.length; policyOffset += 1) {
      const block = policyBlocks[policyOffset];
      const policyIndex = policyOffset + 1;
      const segments = block.segments;

      if (directiveTotal + segments.length > LIMITS.directives) {
        const allowed = LIMITS.directives - directiveTotal;
        const at = segments[Math.max(0, allowed)];
        return failure('too-many-directives', 'Input exceeds the configured directive limit.', { policy: policyIndex, line: at ? at.line : block.startLine });
      }

      const directives = [];
      const groups = new Map();
      for (const segment of segments) {
        const splitAt = segment.text.search(/[ \t\n\f\v]/);
        const name = splitAt < 0 ? segment.text : segment.text.slice(0, splitAt);
        if (!NAME.test(name)) {
          return failure('invalid-directive-name', 'A directive name does not match the required ASCII format.', { policy: policyIndex, line: segment.line });
        }
        const valuesText = splitAt < 0 ? '' : segment.text.slice(splitAt).replace(/^[ \t\n\f\v]+/, '');
        const values = valuesText ? valuesText.split(ASCII_WS) : [];
        if (values.length > LIMITS.valuesPerDirective) {
          return failure('too-many-values', 'A directive exceeds the configured value limit.', { policy: policyIndex, line: segment.line });
        }

        const index = directives.length + 1;
        const riskIds = [];
        const foldedValues = values.map((value) => value.toLowerCase());
        for (const rule of RISK_RULES) {
          if (foldedValues.some(rule.matches)) riskIds.push(rule.id);
        }
        const directive = { index, name, values, riskIds };
        directives.push(directive);
        valueTotal += values.length;

        const key = name.toLowerCase();
        if (!groups.has(key)) groups.set(key, { name, indexes: [] });
        groups.get(key).indexes.push(index);
      }
      directiveTotal += directives.length;

      const duplicates = Array.from(groups.values()).filter((group) => group.indexes.length > 1);
      const riskIds = [];
      const findings = [];
      for (const directive of directives) {
        for (const id of directive.riskIds) {
          if (!riskIds.includes(id)) riskIds.push(id);
          findings.push({ id, directiveIndex: directive.index, directiveName: directive.name });
        }
      }
      const names = new Set(directives.map((directive) => directive.name.toLowerCase()));
      if (!names.has('script-src')) findings.push({ id: 'script-src-absent' });
      if (!names.has('default-src')) findings.push({ id: 'default-src-absent' });
      for (const finding of findings) allFindings.push({ policy: policyIndex, ...finding });
      policies.push({ index: policyIndex, directives, duplicates, riskIds, findings });
    }

    return {
      ok: true,
      policies,
      totals: { policies: policies.length, directives: directiveTotal, values: valueTotal },
      findings: allFindings,
      advisoryOnly: true,
      checksNotPerformed: ['browser validation', 'source validation', 'URL validation'],
    };
  }

  return Object.freeze({ analyzePolicy, LIMITS });
}));
