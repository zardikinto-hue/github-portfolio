const MAX_CRITERIA = 8;
const MAX_OPTIONS = 8;
const MAX_NAME_LENGTH = 80;
const MAX_EXPORT_LENGTH = 24000;
let generatedId = 0;

const EXAMPLE_MATRIX = {
  criteria: [
    { id: 'criterion-setup', name: 'Setup effort', weight: '25' },
    { id: 'criterion-cost', name: 'Monthly cost', weight: '20' },
    { id: 'criterion-collaboration', name: 'Team collaboration', weight: '25' },
    { id: 'criterion-offline', name: 'Offline access', weight: '15' },
    { id: 'criterion-controls', name: 'Data controls', weight: '15' },
  ],
  options: [
    { id: 'option-lumen', name: 'Lumen Desk', scores: { 'criterion-setup': '5', 'criterion-cost': '4', 'criterion-collaboration': '3', 'criterion-offline': '5', 'criterion-controls': '3' } },
    { id: 'option-relay', name: 'Relay Cloud', scores: { 'criterion-setup': '3', 'criterion-cost': '3', 'criterion-collaboration': '5', 'criterion-offline': '2', 'criterion-controls': '4' } },
    { id: 'option-northstar', name: 'Northstar Vault', scores: { 'criterion-setup': '2', 'criterion-cost': '2', 'criterion-collaboration': '3', 'criterion-offline': '4', 'criterion-controls': '5' } },
  ],
};

function cloneMatrix(matrix) {
  return {
    criteria: (matrix?.criteria ?? []).map((criterion) => ({
      id: String(criterion.id ?? ''),
      name: String(criterion.name ?? ''),
      weight: criterion.weight ?? '',
    })),
    options: (matrix?.options ?? []).map((option) => ({
      id: String(option.id ?? ''),
      name: String(option.name ?? ''),
      scores: { ...(option.scores ?? {}) },
    })),
  };
}

function safeName(value, fallback) {
  const cleaned = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned || fallback;
}

function parseFiniteNumber(value, min, max, allowEmpty = false) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return allowEmpty ? { ok: true, value: null, missing: true } : { ok: false, error: 'A number is required.' };
  }
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number)) return { ok: false, error: 'Use a finite number.' };
  if (number < min || number > max) return { ok: false, error: `Use a number from ${min} to ${max}.` };
  return { ok: true, value: number, missing: false };
}

function normalizeWeights(criteriaOrWeights) {
  const values = (criteriaOrWeights ?? []).map((item) => typeof item === 'object' ? item.weight : item);
  const parsed = values.map((value) => parseFiniteNumber(value, 0, 100));
  if (parsed.some((item) => !item.ok)) return values.map(() => 0);
  const total = parsed.reduce((sum, item) => sum + item.value, 0);
  return total > 0 ? parsed.map((item) => item.value / total) : values.map(() => 0);
}

function weightedAverage(scores, weights) {
  const values = Array.isArray(scores) ? scores : [];
  const weightValues = Array.isArray(weights) ? weights : [];
  let weighted = 0;
  let usedWeight = 0;
  for (let index = 0; index < Math.min(values.length, weightValues.length); index += 1) {
    const score = parseFiniteNumber(values[index], 0, 5, true);
    const weight = parseFiniteNumber(weightValues[index], 0, 100);
    if (!score.ok || !weight.ok) return null;
    if (score.value === null || weight.value === 0) continue;
    weighted += score.value * weight.value;
    usedWeight += weight.value;
  }
  return usedWeight > 0 ? weighted / usedWeight : null;
}

function validateMatrix(criteria, options) {
  const safeCriteria = Array.isArray(criteria) ? criteria : [];
  const safeOptions = Array.isArray(options) ? options : [];
  const errors = [];
  const weightValues = [];
  const scoreValues = new Map();

  if (!safeCriteria.length) errors.push('Add at least one criterion.');
  if (!safeOptions.length) errors.push('Add at least one option.');
  if (safeCriteria.length > MAX_CRITERIA) errors.push(`Use ${MAX_CRITERIA} criteria or fewer.`);
  if (safeOptions.length > MAX_OPTIONS) errors.push(`Use ${MAX_OPTIONS} options or fewer.`);

  safeCriteria.forEach((criterion) => {
    const parsed = parseFiniteNumber(criterion?.weight, 0, 100);
    weightValues.push(parsed.ok ? parsed.value : 0);
    if (!parsed.ok) errors.push(`${safeName(criterion?.name, 'Unnamed criterion')} weight: ${parsed.error}`);
  });
  const totalWeight = weightValues.reduce((sum, value) => sum + value, 0);
  if (!errors.some((error) => error.includes('weight:')) && totalWeight <= 0) errors.push('Give at least one criterion a weight above 0.');

  const missingByOption = new Map();
  safeOptions.forEach((option) => {
    const values = new Map();
    const missing = [];
    safeCriteria.forEach((criterion) => {
      const raw = option?.scores?.[criterion.id];
      const parsed = parseFiniteNumber(raw, 0, 5, true);
      if (!parsed.ok) errors.push(`${safeName(option?.name, 'Unnamed option')} / ${safeName(criterion?.name, 'criterion')}: ${parsed.error}`);
      values.set(criterion.id, parsed.ok ? parsed.value : null);
      if (parsed.ok && parsed.value === null) missing.push(criterion.id);
    });
    scoreValues.set(option?.id, values);
    missingByOption.set(option?.id, missing);
  });

  return {
    valid: errors.length === 0,
    errors,
    totalWeight,
    weightValues,
    scoreValues,
    missingByOption,
  };
}

function calculateResults(criteria, options) {
  const safeCriteria = Array.isArray(criteria) ? criteria : [];
  const safeOptions = Array.isArray(options) ? options : [];
  const validation = validateMatrix(safeCriteria, safeOptions);
  if (!validation.valid) {
    return {
      valid: false,
      ok: false,
      errors: validation.errors,
      error: validation.errors[0] || 'Complete the matrix before ranking.',
      totalWeight: validation.totalWeight,
      normalizedWeights: [],
      results: [],
      ranked: [],
    };
  }

  const normalizedWeights = normalizeWeights(validation.weightValues);
  const results = safeOptions.map((option) => {
    const scores = safeCriteria.map((criterion) => validation.scoreValues.get(option.id).get(criterion.id));
    const missing = validation.missingByOption.get(option.id) ?? [];
    const average = missing.length === 0 ? weightedAverage(scores, validation.weightValues) : null;
    return {
      id: option.id,
      name: safeName(option.name, 'Unnamed option'),
      average,
      complete: missing.length === 0,
      missingCriteria: missing.map((id) => safeName(safeCriteria.find((criterion) => criterion.id === id)?.name, 'Unnamed criterion')),
      rank: null,
    };
  });
  const ranked = results.filter((result) => result.complete && result.average !== null).sort((left, right) => right.average - left.average);
  ranked.forEach((result, index) => {
    const previous = ranked[index - 1];
    result.rank = previous && Math.abs(previous.average - result.average) < 1e-9 ? previous.rank : index + 1;
  });
  return {
    valid: true,
    ok: true,
    errors: [],
    error: '',
    totalWeight: validation.totalWeight,
    normalizedWeights,
    results,
    ranked,
  };
}

function markdownEscape(value) {
  return safeName(value, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '\\|');
}

function exportData(matrix) {
  const current = cloneMatrix(matrix);
  const calculation = calculateResults(current.criteria, current.options);
  return {
    app: 'Scopepad',
    version: 1,
    criteria: current.criteria.map((criterion) => {
      const parsed = parseFiniteNumber(criterion.weight, 0, 100);
      return { id: criterion.id, name: safeName(criterion.name, 'Unnamed criterion'), weight: parsed.ok ? parsed.value : null };
    }),
    options: current.options.map((option) => ({
      id: option.id,
      name: safeName(option.name, 'Unnamed option'),
      scores: Object.fromEntries(current.criteria.map((criterion) => {
        const parsed = parseFiniteNumber(option.scores?.[criterion.id], 0, 5, true);
        return [criterion.id, parsed.ok ? parsed.value : null];
      })),
    })),
    calculation: {
      valid: calculation.valid,
      totalWeight: calculation.totalWeight,
      errors: calculation.errors,
      results: calculation.results.map((result) => ({ id: result.id, name: result.name, average: result.average, rank: result.rank, complete: result.complete, missingCriteria: result.missingCriteria })),
    },
  };
}

function toMarkdown(matrix) {
  const current = cloneMatrix(matrix);
  const calculation = calculateResults(current.criteria, current.options);
  const headers = current.criteria.map((criterion) => markdownEscape(criterion.name || 'Unnamed criterion'));
  const weightLines = current.criteria.map((criterion) => {
    const parsed = parseFiniteNumber(criterion.weight, 0, 100);
    return `- ${markdownEscape(criterion.name || 'Unnamed criterion')}: ${parsed.ok ? parsed.value : 'invalid'}%`;
  });
  const lines = [
    '# Scopepad decision matrix',
    '',
    `Weights total: ${calculation.totalWeight || 0}`,
    '',
    '## Criteria weights',
    ...weightLines,
    '',
    `| Option | ${headers.join(' | ')} | Weighted average | State |`,
    `| --- | ${headers.map(() => '---:').join(' | ')} | ---: | --- |`,
  ];
  current.options.forEach((option) => {
    const result = calculation.results.find((item) => item.id === option.id);
    const scores = current.criteria.map((criterion) => {
      const parsed = parseFiniteNumber(option.scores?.[criterion.id], 0, 5, true);
      return parsed.ok && parsed.value !== null ? String(parsed.value) : '—';
    });
    const state = result?.complete ? 'Complete' : 'Incomplete';
    const average = result?.average === null || result?.average === undefined ? '—' : result.average.toFixed(2);
    lines.push(`| ${markdownEscape(option.name || 'Unnamed option')} | ${scores.join(' | ')} | ${average} | ${state} |`);
  });
  if (!calculation.valid) lines.push('', `Validation: ${markdownEscape(calculation.error)}`);
  lines.push('', 'Generated locally by Scopepad.');
  return lines.join('\n').slice(0, MAX_EXPORT_LENGTH);
}

function toJSON(matrix) {
  const serialized = JSON.stringify(exportData(matrix), null, 2);
  return serialized.length <= MAX_EXPORT_LENGTH ? serialized : JSON.stringify({ app: 'Scopepad', version: 1, error: 'Export exceeded the local size limit.' }, null, 2);
}

function newId(prefix) {
  generatedId += 1;
  return `${prefix}-${generatedId}`;
}

function blankMatrix() {
  return {
    criteria: [
      { id: newId('criterion'), name: 'Criterion 1', weight: '50' },
      { id: newId('criterion'), name: 'Criterion 2', weight: '50' },
    ],
    options: [
      { id: newId('option'), name: 'Option A', scores: {} },
      { id: newId('option'), name: 'Option B', scores: {} },
    ],
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MAX_CRITERIA,
    MAX_OPTIONS,
    MAX_EXPORT_LENGTH,
    exampleMatrix: () => cloneMatrix(EXAMPLE_MATRIX),
    blankMatrix,
    safeName,
    parseFiniteNumber,
    normalizeWeights,
    weightedAverage,
    validateMatrix,
    calculateResults,
    exportData,
    toMarkdown,
    toJSON,
  };
}

if (typeof document !== 'undefined') {
  const root = document.querySelector('[data-scopepad]');
  if (root) {
    let model = cloneMatrix(EXAMPLE_MATRIX);
    const tableWrap = root.querySelector('#matrix-table-wrap');
    const actionStatus = root.querySelector('#scopepad-status');
    const matrixStatus = root.querySelector('#matrix-status');

    function setStatus(message) {
      actionStatus.textContent = message;
    }

    function field(tagName, className, role, value, focusKey) {
      const input = document.createElement('input');
      input.type = tagName === 'number' ? 'number' : 'text';
      input.className = className;
      input.dataset.role = role;
      input.dataset.focusKey = focusKey;
      input.value = value ?? '';
      input.autocomplete = 'off';
      return input;
    }

    function button(label, className, action, id) {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = className;
      control.dataset.action = action;
      if (id) control.dataset.id = id;
      control.textContent = label;
      return control;
    }

    function restoreFocus(focusKey) {
      if (!focusKey) return;
      const candidate = [...root.querySelectorAll('[data-focus-key]')].find((node) => node.dataset.focusKey === focusKey);
      if (candidate) {
        candidate.focus();
        if (typeof candidate.select === 'function') candidate.select();
      }
    }

    function createTable() {
      const table = document.createElement('table');
      table.className = 'matrix-table';
      const caption = document.createElement('caption');
      caption.textContent = 'Edit criteria, relative weights and 0 to 5 option scores.';
      table.append(caption);
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      const optionHead = document.createElement('th');
      optionHead.scope = 'col';
      optionHead.textContent = 'Options';
      headRow.append(optionHead);
      model.criteria.forEach((criterion) => {
        const header = document.createElement('th');
        header.scope = 'col';
        const head = document.createElement('div');
        head.className = 'criterion-head';
        const name = field('text', 'criterion-input', 'criterion-name', criterion.name, `criterion-name:${criterion.id}`);
        name.maxLength = MAX_NAME_LENGTH;
        name.setAttribute('aria-label', `Criterion name: ${safeName(criterion.name, 'Unnamed criterion')}`);
        const weightLabel = document.createElement('label');
        weightLabel.className = 'weight-field';
        const weightText = document.createElement('span');
        weightText.textContent = 'Weight %';
        const weight = field('number', 'weight-input', 'criterion-weight', criterion.weight, `criterion-weight:${criterion.id}`);
        weight.min = '0';
        weight.max = '100';
        weight.step = 'any';
        weight.inputMode = 'decimal';
        weight.setAttribute('aria-label', `Weight for ${safeName(criterion.name, 'Unnamed criterion')} in percent`);
        const remove = button('Remove', 'criterion-remove', 'remove-criterion', criterion.id);
        remove.setAttribute('aria-label', `Remove ${safeName(criterion.name, 'unnamed')} criterion`);
        remove.disabled = model.criteria.length <= 1;
        weightLabel.append(weightText, weight);
        head.append(name, weightLabel, remove);
        header.append(head);
        headRow.append(header);
      });
      const resultHead = document.createElement('th');
      resultHead.scope = 'col';
      resultHead.textContent = 'Result';
      headRow.append(resultHead);
      thead.append(headRow);
      table.append(thead);

      const tbody = document.createElement('tbody');
      model.options.forEach((option) => {
        const row = document.createElement('tr');
        row.dataset.optionId = option.id;
        const optionHeadCell = document.createElement('th');
        optionHeadCell.scope = 'row';
        const optionHead = document.createElement('div');
        optionHead.className = 'option-head';
        const name = field('text', 'option-input', 'option-name', option.name, `option-name:${option.id}`);
        name.maxLength = MAX_NAME_LENGTH;
        name.setAttribute('aria-label', `Option name: ${safeName(option.name, 'Unnamed option')}`);
        const remove = button('Remove', 'option-remove', 'remove-option', option.id);
        remove.setAttribute('aria-label', `Remove ${safeName(option.name, 'unnamed')} option`);
        remove.disabled = model.options.length <= 1;
        optionHead.append(name, remove);
        optionHeadCell.append(optionHead);
        row.append(optionHeadCell);
        model.criteria.forEach((criterion) => {
          const cell = document.createElement('td');
          const score = field('number', 'score-input', 'score', option.scores?.[criterion.id] ?? '', `score:${option.id}:${criterion.id}`);
          score.min = '0';
          score.max = '5';
          score.step = '0.1';
          score.placeholder = '—';
          score.inputMode = 'decimal';
          score.setAttribute('aria-label', `Score for ${safeName(option.name, 'Unnamed option')} on ${safeName(criterion.name, 'Unnamed criterion')}, from 0 to 5`);
          cell.append(score);
          row.append(cell);
        });
        const resultCell = document.createElement('td');
        const output = document.createElement('output');
        output.className = 'result-cell';
        output.dataset.resultFor = option.id;
        output.textContent = '—';
        resultCell.append(output);
        row.append(resultCell);
        tbody.append(row);
      });
      table.append(tbody);
      return table;
    }

    function renderMatrix(focusKey) {
      tableWrap.replaceChildren(createTable());
      root.querySelectorAll('[data-role="criterion-weight"], [data-role="score"]').forEach(updateNumericState);
      const addCriterion = root.querySelector('#add-criterion');
      const addOption = root.querySelector('#add-option');
      addCriterion.disabled = model.criteria.length >= MAX_CRITERIA;
      addOption.disabled = model.options.length >= MAX_OPTIONS;
      addCriterion.textContent = `Add criterion${model.criteria.length >= MAX_CRITERIA ? ' (limit reached)' : ''}`;
      addOption.textContent = `Add option${model.options.length >= MAX_OPTIONS ? ' (limit reached)' : ''}`;
      root.querySelector('#capacity-note').textContent = `${model.criteria.length}/${MAX_CRITERIA} criteria · ${model.options.length}/${MAX_OPTIONS} options.`;
      restoreFocus(focusKey);
      renderResults();
    }

    function renderResults() {
      const calculation = calculateResults(model.criteria, model.options);
      const total = root.querySelector('#weight-total');
      const complete = root.querySelector('#complete-count');
      total.textContent = calculation.totalWeight > 0 ? calculation.totalWeight.toFixed(0) : '—';
      complete.textContent = calculation.valid ? `${calculation.results.filter((result) => result.complete).length}/${calculation.results.length}` : '—';
      if (!calculation.valid) {
        matrixStatus.textContent = calculation.error;
      } else if (calculation.results.every((result) => result.complete)) {
        matrixStatus.textContent = 'All scores are complete. The list is ranked by weighted average.';
      } else {
        matrixStatus.textContent = 'Some options are incomplete. Fill every score to include them in the ranking.';
      }
      model.options.forEach((option) => {
        const output = [...root.querySelectorAll('[data-result-for]')].find((node) => node.dataset.resultFor === option.id);
        const result = calculation.results.find((item) => item.id === option.id);
        if (!output) return;
        output.removeAttribute('data-state');
        if (!calculation.valid) {
          output.textContent = 'Fix inputs';
          output.dataset.state = 'error';
        } else if (!result.complete) {
          output.textContent = 'Incomplete';
          output.dataset.state = 'incomplete';
        } else {
          output.textContent = result.average === null ? '—' : result.average.toFixed(2);
        }
      });
      const list = root.querySelector('#ranking-list');
      list.replaceChildren();
      if (!calculation.valid) {
        const item = document.createElement('li');
        item.className = 'ranking-item is-incomplete';
        const message = document.createElement('small');
        message.textContent = 'Ranking is paused until the matrix inputs are valid.';
        item.append(message);
        list.append(item);
        return;
      }
      const ranked = [...calculation.ranked];
      const incomplete = calculation.results.filter((result) => !result.complete || result.average === null);
      [...ranked, ...incomplete].forEach((result) => {
        const item = document.createElement('li');
        item.className = `ranking-item${result.complete ? '' : ' is-incomplete'}`;
        const rank = document.createElement('span');
        rank.className = 'rank-number';
        rank.textContent = result.rank === null ? '—' : String(result.rank);
        const detail = document.createElement('span');
        const name = document.createElement('strong');
        name.textContent = result.name;
        const note = document.createElement('small');
        note.textContent = result.complete ? 'Complete' : `Incomplete · missing ${result.missingCriteria.length} score${result.missingCriteria.length === 1 ? '' : 's'}`;
        detail.append(name, note);
        const score = document.createElement('span');
        score.className = 'rank-score';
        score.textContent = result.average === null ? '—' : result.average.toFixed(2);
        item.append(rank, detail, score);
        list.append(item);
      });
    }

    function updateNumericState(input) {
      const isScore = input.dataset.role === 'score';
      const parsed = parseFiniteNumber(input.value, isScore ? 0 : 0, isScore ? 5 : 100, isScore);
      input.setAttribute('aria-invalid', parsed.ok ? 'false' : 'true');
      if (!parsed.ok) input.setAttribute('aria-description', parsed.error);
      else input.removeAttribute('aria-description');
      return parsed;
    }

    function download(content, filename, type) {
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([content], { type }));
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    root.addEventListener('input', (event) => {
      const input = event.target;
      const role = input?.dataset?.role;
      if (!role) return;
      if (role === 'criterion-name') {
        const criterionId = input.dataset.focusKey.split(':')[1];
        const criterion = model.criteria.find((item) => item.id === criterionId);
        if (criterion) {
          criterion.name = input.value;
          input.setAttribute('aria-label', `Criterion name: ${safeName(criterion.name, 'Unnamed criterion')}`);
          const weight = [...root.querySelectorAll('[data-role="criterion-weight"]')].find((node) => node.dataset.focusKey === `criterion-weight:${criterionId}`);
          weight?.setAttribute('aria-label', `Weight for ${safeName(criterion.name, 'Unnamed criterion')} in percent`);
          model.options.forEach((option) => {
            const score = [...root.querySelectorAll('[data-role="score"]')].find((node) => node.dataset.focusKey === `score:${option.id}:${criterionId}`);
            score?.setAttribute('aria-label', `Score for ${safeName(option.name, 'Unnamed option')} on ${safeName(criterion.name, 'Unnamed criterion')}, from 0 to 5`);
          });
          const remove = [...root.querySelectorAll('[data-action="remove-criterion"]')].find((node) => node.dataset.id === criterionId);
          remove?.setAttribute('aria-label', `Remove ${safeName(criterion.name, 'unnamed')} criterion`);
        }
      } else if (role === 'criterion-weight') {
        const criterion = model.criteria.find((item) => item.id === input.dataset.focusKey.split(':')[1]);
        if (criterion) criterion.weight = input.value;
        updateNumericState(input);
      } else if (role === 'option-name') {
        const optionId = input.dataset.focusKey.split(':')[1];
        const option = model.options.find((item) => item.id === optionId);
        if (option) {
          option.name = input.value;
          input.setAttribute('aria-label', `Option name: ${safeName(option.name, 'Unnamed option')}`);
          model.criteria.forEach((criterion) => {
            const score = [...root.querySelectorAll('[data-role="score"]')].find((node) => node.dataset.focusKey === `score:${optionId}:${criterion.id}`);
            score?.setAttribute('aria-label', `Score for ${safeName(option.name, 'Unnamed option')} on ${safeName(criterion.name, 'Unnamed criterion')}, from 0 to 5`);
          });
          const remove = [...root.querySelectorAll('[data-action="remove-option"]')].find((node) => node.dataset.id === optionId);
          remove?.setAttribute('aria-label', `Remove ${safeName(option.name, 'unnamed')} option`);
        }
      } else if (role === 'score') {
        const [, optionId, criterionId] = input.dataset.focusKey.split(':');
        const option = model.options.find((item) => item.id === optionId);
        if (option) option.scores[criterionId] = input.value;
        updateNumericState(input);
      }
      renderResults();
    });

    root.addEventListener('click', (event) => {
      const control = event.target.closest('button[data-action]');
      if (!control || !root.contains(control)) return;
      const action = control.dataset.action;
      if (action === 'remove-criterion') {
        if (model.criteria.length <= 1) return setStatus('Keep one criterion in the matrix.');
        model.criteria = model.criteria.filter((criterion) => criterion.id !== control.dataset.id);
        model.options.forEach((option) => { delete option.scores[control.dataset.id]; });
        renderMatrix('');
        setStatus('Criterion removed.');
      } else if (action === 'remove-option') {
        if (model.options.length <= 1) return setStatus('Keep one option in the matrix.');
        model.options = model.options.filter((option) => option.id !== control.dataset.id);
        renderMatrix('');
        setStatus('Option removed.');
      } else if (action === 'load-example') {
        model = cloneMatrix(EXAMPLE_MATRIX);
        renderMatrix('');
        setStatus('Example loaded. Edit any field to make it yours.');
      } else if (action === 'clear-matrix') {
        model = blankMatrix();
        renderMatrix('');
        setStatus('Matrix cleared. Add scores when you are ready to compare.');
      } else if (action === 'add-criterion') {
        if (model.criteria.length >= MAX_CRITERIA) return setStatus(`Scopepad supports up to ${MAX_CRITERIA} criteria.`);
        const id = newId('criterion');
        model.criteria.push({ id, name: `Criterion ${model.criteria.length + 1}`, weight: '0' });
        renderMatrix(`criterion-name:${id}`);
        setStatus('Criterion added. Give it a weight before ranking.');
      } else if (action === 'add-option') {
        if (model.options.length >= MAX_OPTIONS) return setStatus(`Scopepad supports up to ${MAX_OPTIONS} options.`);
        const id = newId('option');
        model.options.push({ id, name: `Option ${String.fromCharCode(65 + model.options.length)}`, scores: {} });
        renderMatrix(`option-name:${id}`);
        setStatus('Option added.');
      }
    });

    root.querySelector('#load-example').dataset.action = 'load-example';
    root.querySelector('#clear-matrix').dataset.action = 'clear-matrix';
    root.querySelector('#add-criterion').dataset.action = 'add-criterion';
    root.querySelector('#add-option').dataset.action = 'add-option';
    root.querySelector('#export-markdown').addEventListener('click', () => {
      download(toMarkdown(model), 'scopepad-decision-matrix.md', 'text/markdown');
      setStatus('Markdown export prepared.');
    });
    root.querySelector('#export-json').addEventListener('click', () => {
      download(toJSON(model), 'scopepad-decision-matrix.json', 'application/json');
      setStatus('JSON export prepared.');
    });

    renderMatrix('');
  }
}
