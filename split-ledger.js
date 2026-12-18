'use strict';

// Tax and tip are both percentages of the pre-tax bill. The bill is held as
// integer cents and each percentage as integer units of 0.0001 %, so every
// amount comes from exact BigInt fractions with half-up rounding, never from
// binary floating point. Whole cents are allocated by largest remainder in
// stable row order, so the shares always add up to the total exactly.

const SPLIT_LIMITS = Object.freeze({
  minParticipants: 2,
  maxParticipants: 12,
  maxBill: 1000000000,
  maxBillCents: 100000000000,
  rateUnitsPerPercent: 10000,
  maxRateUnits: 1000000,
  rateDenominator: 1000000,
  minWeight: 1,
  maxWeight: 100000,
  maxNameLength: 80,
});

const SPLIT_EXAMPLE = Object.freeze({
  bill: '240.00',
  taxRate: '8.25',
  tipRate: '15',
  participants: Object.freeze([
    Object.freeze({ name: 'Ada', weight: '3' }),
    Object.freeze({ name: 'Ben', weight: '2' }),
    Object.freeze({ name: 'Cy', weight: '2' }),
    Object.freeze({ name: 'Dee', weight: '1' }),
  ]),
});

function splitDecimal(text) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  return match ? { whole: match[1], frac: match[2] || '' } : null;
}

function decimalToScaled(whole, frac, scale, maxDigits) {
  const digits = `${whole}${frac.padEnd(scale, '0')}`.replace(/^0+(?=\d)/, '');
  if (digits.length > maxDigits) return null;
  return BigInt(digits);
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function parseBill(value) {
  const text = String(value ?? '').trim();
  if (text === '') return { ok: false, error: 'Enter a bill amount greater than 0.' };
  if (text.startsWith('-')) return { ok: false, error: 'Bill must be greater than 0.' };
  const parts = splitDecimal(text);
  if (!parts) return { ok: false, error: 'Enter the bill as a plain number with up to two decimal places, for example 240 or 240.50.' };
  if (parts.frac.length > 2) return { ok: false, error: 'Use at most two decimal places for the bill.' };
  const cents = decimalToScaled(parts.whole, parts.frac, 2, 12);
  if (cents === null || cents > BigInt(SPLIT_LIMITS.maxBillCents)) return { ok: false, error: 'Bill must be 1,000,000,000 or less.' };
  if (cents === 0n) return { ok: false, error: 'Bill must be greater than 0.' };
  return { ok: true, cents: Number(cents) };
}

function parseRate(value, label) {
  const text = String(value ?? '').trim();
  const name = capitalize(label);
  if (text === '') return { ok: false, error: `Enter the ${label} from 0 to 100.` };
  if (text.startsWith('-')) return { ok: false, error: `${name} must be between 0 and 100.` };
  const parts = splitDecimal(text);
  if (!parts) return { ok: false, error: `Enter the ${label} as a number from 0 to 100, without a % sign.` };
  if (parts.frac.length > 4) return { ok: false, error: `Use at most four decimal places for the ${label}.` };
  const units = decimalToScaled(parts.whole, parts.frac, 4, 7);
  if (units === null || units > BigInt(SPLIT_LIMITS.maxRateUnits)) return { ok: false, error: `${name} must be between 0 and 100.` };
  return { ok: true, units: Number(units) };
}

function parseWeight(value) {
  const text = String(value ?? '').trim();
  if (text === '') return { ok: false, error: 'Enter a weight from 1 to 100000.' };
  if (text.startsWith('-')) return { ok: false, error: 'Weight must be a whole number from 1 to 100000.' };
  if (!/^\d+$/.test(text)) return { ok: false, error: 'Enter the weight as a whole number from 1 to 100000.' };
  const digits = text.replace(/^0+(?=\d)/, '');
  if (digits.length > 6) return { ok: false, error: 'Weight must be 100000 or less.' };
  const weight = BigInt(digits);
  if (weight < BigInt(SPLIT_LIMITS.minWeight)) return { ok: false, error: 'Weight must be at least 1.' };
  if (weight > BigInt(SPLIT_LIMITS.maxWeight)) return { ok: false, error: 'Weight must be 100000 or less.' };
  return { ok: true, weight: Number(weight) };
}

function parseName(value, index) {
  const text = String(value ?? '').replace(/[\s\u0000-\u001F\u007F-\u009F]+/g, ' ').trim();
  if (text === '') return { ok: true, name: `Person ${index + 1}` };
  if (text.length > SPLIT_LIMITS.maxNameLength) {
    return { ok: false, error: `Keep names to ${SPLIT_LIMITS.maxNameLength} characters or fewer.` };
  }
  return { ok: true, name: text };
}

function parseInputs(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const errors = {};
  const bill = parseBill(input.bill);
  if (!bill.ok) errors.bill = bill.error;
  const tax = parseRate(input.taxRate, 'tax rate');
  if (!tax.ok) errors.taxRate = tax.error;
  const tip = parseRate(input.tipRate, 'tip rate');
  if (!tip.ok) errors.tipRate = tip.error;

  const list = Array.isArray(input.participants) ? input.participants : [];
  if (list.length < SPLIT_LIMITS.minParticipants || list.length > SPLIT_LIMITS.maxParticipants) {
    errors.participantsList = `Enter between ${SPLIT_LIMITS.minParticipants} and ${SPLIT_LIMITS.maxParticipants} participants.`;
  }
  const rowErrors = {};
  const participants = [];
  list.forEach((entry, index) => {
    const row = entry && typeof entry === 'object' ? entry : {};
    const name = parseName(row.name, index);
    const weight = parseWeight(row.weight);
    if (!name.ok || !weight.ok) {
      const rowError = {};
      if (!name.ok) rowError.name = name.error;
      if (!weight.ok) rowError.weight = weight.error;
      rowErrors[index] = Object.freeze(rowError);
    }
    participants.push({ name: name.ok ? name.name : '', weight: weight.ok ? weight.weight : 0 });
  });
  if (Object.keys(rowErrors).length) errors.participants = Object.freeze(rowErrors);

  const messages = [];
  if (errors.bill) messages.push(errors.bill);
  if (errors.taxRate) messages.push(errors.taxRate);
  if (errors.tipRate) messages.push(errors.tipRate);
  if (errors.participantsList) messages.push(errors.participantsList);
  for (const key of Object.keys(rowErrors)) {
    const rowError = rowErrors[key];
    if (rowError.name) messages.push(`Participant ${Number(key) + 1}: ${rowError.name}`);
    if (rowError.weight) messages.push(`Participant ${Number(key) + 1}: ${rowError.weight}`);
  }
  if (messages.length) {
    return { ok: false, errors: Object.freeze(errors), error: messages.join(' ') };
  }
  return {
    ok: true,
    errors: {},
    values: Object.freeze({
      billCents: bill.cents,
      taxUnits: tax.units,
      tipUnits: tip.units,
      participants: Object.freeze(participants.map((person) => Object.freeze(person))),
    }),
  };
}

// Exact half-up division of two non-negative BigInts: floor(n / d + 1/2).
function roundHalfUp(numerator, denominator) {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function percentOfBillCents(billCents, rateUnits) {
  if (billCents === 0n || rateUnits === 0) return 0;
  return Number(roundHalfUp(billCents * BigInt(rateUnits), BigInt(SPLIT_LIMITS.rateDenominator)));
}

function computeSplit(values) {
  const bill = BigInt(values.billCents);
  const taxCents = percentOfBillCents(bill, values.taxUnits);
  const tipCents = percentOfBillCents(bill, values.tipUnits);
  const totalCents = Number(bill) + taxCents + tipCents;
  const total = BigInt(totalCents);

  const weights = values.participants.map((person) => BigInt(person.weight));
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0n);
  const bases = weights.map((weight) => (total * weight) / weightTotal);
  const remainders = weights.map((weight) => (total * weight) % weightTotal);
  const floorSum = bases.reduce((sum, base) => sum + base, 0n);
  const leftover = Number(total - floorSum);

  const order = bases.map((_, index) => index).sort((a, b) => {
    if (remainders[a] !== remainders[b]) return remainders[a] > remainders[b] ? -1 : 1;
    return a - b;
  });
  const extras = bases.map(() => 0n);
  for (let rank = 0; rank < leftover; rank += 1) extras[order[rank]] += 1n;

  const participants = values.participants.map((person, index) => {
    const share = bases[index] + extras[index];
    return Object.freeze({
      name: person.name,
      weight: person.weight,
      baseCents: Number(bases[index]),
      extraCents: Number(extras[index]),
      remainder: Number(remainders[index]),
      shareCents: Number(share),
      percentHundredths: Number(roundHalfUp(share * 10000n, total)),
    });
  });
  const sumSharesCents = participants.reduce((sum, person) => sum + person.shareCents, 0);

  return Object.freeze({
    inputs: Object.freeze({ billCents: Number(bill), taxUnits: values.taxUnits, tipUnits: values.tipUnits }),
    taxCents,
    tipCents,
    totalCents,
    weightTotal: Number(weightTotal),
    leftoverCents: leftover,
    participants: Object.freeze(participants),
    sumSharesCents,
    reconciled: sumSharesCents === totalCents,
  });
}

function formatCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

function plainCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function formatRateUnits(units) {
  const whole = Math.floor(units / SPLIT_LIMITS.rateUnitsPerPercent);
  const frac = String(units % SPLIT_LIMITS.rateUnitsPerPercent).padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

function plainPercentHundredths(hundredths) {
  return `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, '0')}`;
}

function formatPercentHundredths(hundredths) {
  return `${plainPercentHundredths(hundredths)}%`;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function spreadsheetSafeText(value) {
  const text = String(value ?? '');
  return /^[\s\u0000-\u001F\u007F-\u009F]*[=+\-@]/.test(text) ? `'${text}` : text;
}

function describeReconciliation(result) {
  const base = `Shares add up to ${formatCents(result.sumSharesCents)}, matching bill + tax + tip (${formatCents(result.totalCents)}) to the cent.`;
  const receivers = result.participants.filter((person) => person.extraCents > 0);
  if (!receivers.length) return `${base} Every share divided evenly, so no rounding remainder was needed.`;
  const one = receivers.length === 1;
  return `${base} ${receivers.length} rounding ${one ? 'cent' : 'cents'} went to ${receivers.map((person) => person.name).join(', ')} for the largest ${one ? 'remainder' : 'remainders'}; earlier rows break ties.`;
}

function makeCsv(result) {
  if (!result || !Array.isArray(result.participants)) return '';
  const lines = ['participant,weight,percent_of_total,amount'];
  for (const person of result.participants) {
    lines.push([spreadsheetSafeText(person.name), person.weight, plainPercentHundredths(person.percentHundredths), plainCents(person.shareCents)].map(csvCell).join(','));
  }
  lines.push(['Total', result.weightTotal, '100.00', plainCents(result.totalCents)].map(csvCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

function makeText(result) {
  if (!result || !Array.isArray(result.participants)) return '';
  const rows = result.participants;
  const nameWidth = Math.max(5, ...rows.map((person) => person.name.length));
  const amountWidth = Math.max(10, ...rows.map((person) => formatCents(person.shareCents).length), formatCents(result.totalCents).length);
  const lines = [
    'Split Ledger',
    '',
    `Bill: ${formatCents(result.inputs.billCents)}`,
    `Tax (${formatRateUnits(result.inputs.taxUnits)}% of the pre-tax bill): ${formatCents(result.taxCents)}`,
    `Tip (${formatRateUnits(result.inputs.tipUnits)}% of the pre-tax bill): ${formatCents(result.tipCents)}`,
    `Total: ${formatCents(result.totalCents)}`,
    `People: ${rows.length}`,
    '',
    `${'Name'.padEnd(nameWidth)}  ${'Weight'.padStart(6)}  ${'Share %'.padStart(8)}  ${'Amount'.padStart(amountWidth)}`,
  ];
  for (const person of rows) {
    lines.push(`${person.name.padEnd(nameWidth)}  ${String(person.weight).padStart(6)}  ${formatPercentHundredths(person.percentHundredths).padStart(8)}  ${formatCents(person.shareCents).padStart(amountWidth)}`);
  }
  lines.push(`${'Total'.padEnd(nameWidth)}  ${String(result.weightTotal).padStart(6)}  ${'100.00%'.padStart(8)}  ${formatCents(result.totalCents).padStart(amountWidth)}`);
  lines.push('', describeReconciliation(result));
  return `${lines.join('\n')}\n`;
}

function initializeSplit(doc) {
  const byId = (id) => doc.getElementById(id);
  const form = byId('split-form');
  if (!form) return null;
  const els = {
    bill: byId('bill'),
    taxRate: byId('tax-rate'),
    tipRate: byId('tip-rate'),
    rows: byId('participants'),
    add: byId('add-participant'),
    count: byId('participants-count'),
    example: byId('load-example'),
    clear: byId('clear-form'),
    status: byId('form-status'),
    warnings: byId('split-warnings'),
    warningList: byId('warnings-list'),
    results: byId('results'),
    total: byId('out-total'),
    totalNote: byId('out-total-note'),
    billOut: byId('out-bill'),
    taxOut: byId('out-tax'),
    taxNote: byId('out-tax-note'),
    tipOut: byId('out-tip'),
    tipNote: byId('out-tip-note'),
    splitCount: byId('split-count'),
    sharesBody: byId('shares-body'),
    sharesTotals: byId('shares-totals'),
    reconcile: byId('reconcile-note'),
    txtButton: byId('download-txt'),
    csvButton: byId('download-csv'),
    exportNote: byId('export-note'),
  };
  let result = null;

  function setText(node, text) {
    if (node) node.textContent = text;
  }

  function markField(node, invalid) {
    if (!node) return;
    if (invalid) node.setAttribute('aria-invalid', 'true');
    else node.removeAttribute('aria-invalid');
  }

  function readRows() {
    return [...els.rows.querySelectorAll('.participant-row')].map((row) => ({
      name: row.querySelector('.p-name').value,
      weight: row.querySelector('.p-weight').value,
    }));
  }

  function readRaw() {
    return {
      bill: els.bill.value,
      taxRate: els.taxRate.value,
      tipRate: els.tipRate.value,
      participants: readRows(),
    };
  }

  function renderRows(list) {
    const rows = list.map((row) => ({ name: String(row.name ?? ''), weight: String(row.weight ?? '') }));
    const removeDisabled = rows.length <= SPLIT_LIMITS.minParticipants;
    const fragment = doc.createDocumentFragment();
    rows.forEach((row, index) => {
      const wrap = doc.createElement('div');
      wrap.className = 'participant-row';
      wrap.dataset.index = String(index);

      const nameId = `participant-name-${index}`;
      const weightId = `participant-weight-${index}`;

      const nameLabel = doc.createElement('label');
      nameLabel.className = 'sr-only';
      nameLabel.htmlFor = nameId;
      nameLabel.textContent = `Name for participant ${index + 1}`;

      const nameInput = doc.createElement('input');
      nameInput.className = 'p-name';
      nameInput.id = nameId;
      nameInput.type = 'text';
      nameInput.autocomplete = 'off';
      nameInput.spellcheck = false;
      nameInput.maxLength = SPLIT_LIMITS.maxNameLength;
      nameInput.placeholder = `Person ${index + 1}`;
      nameInput.value = row.name;

      const weightLabel = doc.createElement('label');
      weightLabel.className = 'sr-only';
      weightLabel.htmlFor = weightId;
      weightLabel.textContent = `Weight for participant ${index + 1}`;

      const weightInput = doc.createElement('input');
      weightInput.className = 'p-weight';
      weightInput.id = weightId;
      weightInput.type = 'text';
      weightInput.inputMode = 'numeric';
      weightInput.autocomplete = 'off';
      weightInput.spellcheck = false;
      weightInput.maxLength = 6;
      weightInput.placeholder = '1';
      weightInput.value = row.weight;

      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.className = 'row-remove';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove participant ${index + 1}`);
      remove.disabled = removeDisabled;

      wrap.append(nameLabel, nameInput, weightLabel, weightInput, remove);
      fragment.append(wrap);
    });
    els.rows.replaceChildren(fragment);
    els.add.disabled = rows.length >= SPLIT_LIMITS.maxParticipants;
    setText(els.count, `${rows.length} of ${SPLIT_LIMITS.maxParticipants}`);
  }

  function updateRowErrors(rowErrors) {
    [...els.rows.querySelectorAll('.participant-row')].forEach((row, index) => {
      const nameInput = row.querySelector('.p-name');
      const weightInput = row.querySelector('.p-weight');
      const error = rowErrors && rowErrors[index] ? rowErrors[index] : null;
      const message = error ? [error.name, error.weight].filter(Boolean).join(' ') : '';
      markField(nameInput, Boolean(error && error.name));
      markField(weightInput, Boolean(error && error.weight));
      let note = row.querySelector('.participant-error');
      if (message) {
        if (!note) {
          note = doc.createElement('p');
          note.className = 'participant-error';
          note.id = `participant-error-${index}`;
          row.append(note);
        }
        note.textContent = message;
        if (error && error.name) nameInput.setAttribute('aria-describedby', note.id);
        else nameInput.removeAttribute('aria-describedby');
        if (error && error.weight) weightInput.setAttribute('aria-describedby', note.id);
        else weightInput.removeAttribute('aria-describedby');
      } else {
        if (note) note.remove();
        nameInput.removeAttribute('aria-describedby');
        weightInput.removeAttribute('aria-describedby');
      }
    });
  }

  function findDuplicates(participants) {
    const seen = new Map();
    const duplicates = [];
    for (const person of participants) {
      const key = person.name.toLowerCase();
      if (seen.has(key)) {
        if (!duplicates.some((entry) => entry.key === key)) duplicates.push({ key, name: seen.get(key) });
      } else {
        seen.set(key, person.name);
      }
    }
    return duplicates;
  }

  function renderWarnings(participants) {
    const duplicates = findDuplicates(participants);
    if (!duplicates.length) {
      els.warningList.replaceChildren();
      els.warnings.hidden = true;
      return;
    }
    const fragment = doc.createDocumentFragment();
    for (const entry of duplicates) {
      const item = doc.createElement('li');
      item.textContent = `Duplicate name: "${entry.name}" is used more than once. Shares stay in row order; rename one if the export should be unambiguous.`;
      fragment.append(item);
    }
    els.warningList.replaceChildren(fragment);
    els.warnings.hidden = false;
  }

  function setExportState(enabled, message) {
    els.txtButton.disabled = !enabled;
    els.csvButton.disabled = !enabled;
    setText(els.exportNote, message);
  }

  function clearResults(message) {
    result = null;
    els.results.dataset.state = 'invalid';
    setText(els.billOut, '—');
    setText(els.taxOut, '—');
    setText(els.taxNote, 'Computed on the pre-tax bill');
    setText(els.tipOut, '—');
    setText(els.tipNote, 'Computed on the pre-tax bill');
    setText(els.total, '—');
    setText(els.totalNote, 'Bill plus tax and tip');
    setText(els.splitCount, 'No valid split to show.');
    els.sharesBody.replaceChildren();
    els.sharesTotals.replaceChildren();
    setText(els.reconcile, 'Fix the highlighted fields to split the bill.');
    setExportState(false, 'Exports unlock when the inputs are valid.');
    els.warningList.replaceChildren();
    els.warnings.hidden = true;
    els.status.dataset.state = 'invalid';
    els.status.textContent = message;
  }

  function renderTable(computed) {
    const fragment = doc.createDocumentFragment();
    for (const person of computed.participants) {
      const tr = doc.createElement('tr');
      const th = doc.createElement('th');
      th.scope = 'row';
      th.className = 'share-name';
      th.textContent = person.name;
      tr.append(th);
      for (const value of [String(person.weight), formatPercentHundredths(person.percentHundredths), formatCents(person.shareCents)]) {
        const td = doc.createElement('td');
        td.textContent = value;
        tr.append(td);
      }
      fragment.append(tr);
    }
    els.sharesBody.replaceChildren(fragment);

    const foot = doc.createElement('tr');
    const label = doc.createElement('th');
    label.scope = 'row';
    label.textContent = `Total (${computed.participants.length} people)`;
    foot.append(label);
    for (const value of [String(computed.weightTotal), '100.00%', formatCents(computed.totalCents)]) {
      const td = doc.createElement('td');
      td.textContent = value;
      foot.append(td);
    }
    els.sharesTotals.replaceChildren(foot);
  }

  function renderValid(values) {
    const computed = computeSplit(values);
    result = computed;
    els.results.dataset.state = 'valid';
    setText(els.billOut, formatCents(computed.inputs.billCents));
    setText(els.taxOut, formatCents(computed.taxCents));
    setText(els.taxNote, `${formatRateUnits(computed.inputs.taxUnits)}% of the pre-tax bill`);
    setText(els.tipOut, formatCents(computed.tipCents));
    setText(els.tipNote, `${formatRateUnits(computed.inputs.tipUnits)}% of the pre-tax bill`);
    setText(els.total, formatCents(computed.totalCents));
    setText(els.totalNote, `${computed.participants.length} people; shares add up to ${formatCents(computed.sumSharesCents)}.`);
    setText(els.splitCount, `${computed.participants.length} people, ${formatCents(computed.totalCents)} total`);
    renderTable(computed);
    setText(els.reconcile, describeReconciliation(computed));
    setExportState(true, 'Text and CSV files are built from this split.');
    renderWarnings(computed.participants);
    const largest = Math.max(...computed.participants.map((person) => person.shareCents));
    els.status.dataset.state = 'valid';
    els.status.textContent = `Split ready: ${computed.participants.length} people share ${formatCents(computed.totalCents)}; largest share ${formatCents(largest)}.`;
  }

  function update() {
    const parsed = parseInputs(readRaw());
    if (!parsed.ok) {
      markField(els.bill, Boolean(parsed.errors.bill));
      markField(els.taxRate, Boolean(parsed.errors.taxRate));
      markField(els.tipRate, Boolean(parsed.errors.tipRate));
      updateRowErrors(parsed.errors.participants || {});
      clearResults(parsed.error);
      return;
    }
    markField(els.bill, false);
    markField(els.taxRate, false);
    markField(els.tipRate, false);
    updateRowErrors({});
    renderValid(parsed.values);
  }

  function applyExample() {
    els.bill.value = SPLIT_EXAMPLE.bill;
    els.taxRate.value = SPLIT_EXAMPLE.taxRate;
    els.tipRate.value = SPLIT_EXAMPLE.tipRate;
    renderRows(SPLIT_EXAMPLE.participants);
    update();
  }

  function applyClear() {
    els.bill.value = '';
    els.taxRate.value = '';
    els.tipRate.value = '';
    renderRows([{ name: '', weight: '1' }, { name: '', weight: '1' }]);
    update();
    els.bill.focus();
  }

  function download(name, type, content) {
    const objectUrl = URL.createObjectURL(new Blob([content], { type }));
    const link = doc.createElement('a');
    link.href = objectUrl;
    link.download = name;
    link.style.display = 'none';
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    update();
  });

  els.rows.addEventListener('click', (event) => {
    const target = event.target;
    const button = target && typeof target.closest === 'function' ? target.closest('button.row-remove') : null;
    if (!button || button.disabled) return;
    const current = readRows();
    if (current.length <= SPLIT_LIMITS.minParticipants) return;
    const wrap = button.closest('.participant-row');
    const index = Number(wrap ? wrap.dataset.index : -1);
    if (!Number.isInteger(index) || index < 0 || index >= current.length) return;
    current.splice(index, 1);
    renderRows(current);
    update();
    const remaining = els.rows.querySelectorAll('.participant-row');
    const nextRow = remaining[Math.min(index, remaining.length - 1)];
    const focusNode = nextRow ? nextRow.querySelector('.p-name') : null;
    if (focusNode) focusNode.focus();
  });

  els.add.addEventListener('click', () => {
    const current = readRows();
    if (current.length >= SPLIT_LIMITS.maxParticipants) return;
    current.push({ name: '', weight: '1' });
    renderRows(current);
    update();
    const rows = els.rows.querySelectorAll('.participant-row');
    const added = rows[rows.length - 1];
    const focusNode = added ? added.querySelector('.p-name') : null;
    if (focusNode) focusNode.focus();
  });

  els.example.addEventListener('click', applyExample);
  els.clear.addEventListener('click', applyClear);

  els.txtButton.addEventListener('click', () => {
    if (!result) return;
    download('split-ledger.txt', 'text/plain;charset=utf-8', makeText(result));
    setText(els.exportNote, `Text ledger download prepared: split-ledger.txt (${result.participants.length} participant rows).`);
  });

  els.csvButton.addEventListener('click', () => {
    if (!result) return;
    download('split-ledger.csv', 'text/csv;charset=utf-8', makeCsv(result));
    setText(els.exportNote, `CSV download prepared: split-ledger.csv (${result.participants.length} participant rows).`);
  });

  applyExample();
  return { update, applyExample, applyClear };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SPLIT_LIMITS,
    SPLIT_EXAMPLE,
    parseInputs,
    computeSplit,
    formatCents,
    plainCents,
    formatRateUnits,
    plainPercentHundredths,
    formatPercentHundredths,
    csvCell,
    makeCsv,
    makeText,
    describeReconciliation,
    initializeSplit,
  };
}

if (typeof document !== 'undefined') initializeSplit(document);
