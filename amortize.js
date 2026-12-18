'use strict';

// Rounding contract
// All money is kept in integer cents. The scheduled payment and each month's
// interest are rounded half-up from exact rational arithmetic (BigInt), never
// from binary floating point. The rate is held as integer units of 0.0001 %,
// so the monthly rate is rateUnits / 12,000,000 exactly. The schedule pays
// that rounded payment, the final month clears whatever balance and interest
// remain, and every extra amount goes to principal after interest is charged.

const AMORTIZE_LIMITS = Object.freeze({
  maxPrincipal: 1000000000,
  maxPrincipalCents: 100000000000,
  maxExtra: 1000000000,
  maxExtraCents: 100000000000,
  maxAnnualRatePercent: 100,
  rateUnitsPerPercent: 10000,
  maxRateUnits: 1000000,
  maxMonths: 600,
  rateDenominator: 12000000,
});

const AMORTIZE_EXAMPLE = Object.freeze({
  principal: '120000',
  annualRate: '6',
  termMode: 'ym',
  termYears: '20',
  termMonths: '0',
  extra: '100',
});

function splitDecimal(text) {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  return match ? { whole: match[1], frac: match[2] || '' } : null;
}

function decimalToScaled(whole, frac, scale) {
  const digits = `${whole}${frac.padEnd(scale, '0')}`.replace(/^0+(?=\d)/, '');
  return BigInt(digits);
}

function parsePrincipal(value) {
  const text = String(value ?? '').trim();
  if (text === '') return { ok: false, error: 'Enter a principal greater than 0.' };
  if (text.startsWith('-')) return { ok: false, error: 'Principal must be greater than 0.' };
  const parts = splitDecimal(text);
  if (!parts) return { ok: false, error: 'Enter the principal as a plain number with up to two decimal places, for example 200000 or 200000.50.' };
  if (parts.frac.length > 2) return { ok: false, error: 'Use at most two decimal places for the principal.' };
  const cents = decimalToScaled(parts.whole, parts.frac, 2);
  if (cents > BigInt(AMORTIZE_LIMITS.maxPrincipalCents)) return { ok: false, error: 'Principal must be 1,000,000,000 or less.' };
  if (cents === 0n) return { ok: false, error: 'Principal must be greater than 0.' };
  return { ok: true, cents: Number(cents) };
}

function parseAnnualRate(value) {
  const text = String(value ?? '').trim();
  if (text === '') return { ok: false, error: 'Enter the annual interest rate from 0 to 100.' };
  if (text.startsWith('-')) return { ok: false, error: 'Annual interest rate must be between 0 and 100.' };
  const parts = splitDecimal(text);
  if (!parts) return { ok: false, error: 'Enter the annual interest rate as a number from 0 to 100, without a % sign.' };
  if (parts.frac.length > 4) return { ok: false, error: 'Use at most four decimal places for the annual interest rate.' };
  const units = decimalToScaled(parts.whole, parts.frac, 4);
  if (units > BigInt(AMORTIZE_LIMITS.maxRateUnits)) return { ok: false, error: 'Annual interest rate must be between 0 and 100.' };
  return { ok: true, units: Number(units) };
}

function parseExtra(value) {
  const text = String(value ?? '').trim();
  if (text === '') return { ok: true, cents: 0 };
  if (text.startsWith('-')) return { ok: false, error: 'Extra monthly payment cannot be negative.' };
  const parts = splitDecimal(text);
  if (!parts) return { ok: false, error: 'Enter the extra monthly payment as a plain number with up to two decimal places, or leave it blank.' };
  if (parts.frac.length > 2) return { ok: false, error: 'Use at most two decimal places for the extra monthly payment.' };
  const cents = decimalToScaled(parts.whole, parts.frac, 2);
  if (cents > BigInt(AMORTIZE_LIMITS.maxExtraCents)) return { ok: false, error: 'Extra monthly payment must be 1,000,000,000 or less.' };
  return { ok: true, cents: Number(cents) };
}

function parseWhole(text) {
  const trimmed = String(text ?? '').trim();
  return /^\d+$/.test(trimmed) ? BigInt(trimmed) : null;
}

function parseTerm(mode, monthsValue, yearsValue) {
  const maxMonths = BigInt(AMORTIZE_LIMITS.maxMonths);
  if (mode === 'ym') {
    const monthsText = String(monthsValue ?? '').trim();
    const yearsText = String(yearsValue ?? '').trim();
    if (monthsText === '' || yearsText === '') return { ok: false, error: 'Enter the term in years and months; use 0 for a part that does not apply.' };
    const years = parseWhole(yearsText);
    const months = parseWhole(monthsText);
    if (years === null || months === null) return { ok: false, error: 'Enter years and months as whole numbers.' };
    if (months > 11n) return { ok: false, error: 'The months part of the term must be between 0 and 11.' };
    const total = years * 12n + months;
    if (total < 1n || total > maxMonths) return { ok: false, error: 'Term must be between 1 and 600 months in total.' };
    return { ok: true, months: Number(total) };
  }
  const monthsText = String(monthsValue ?? '').trim();
  if (monthsText === '') return { ok: false, error: 'Enter the term in months.' };
  const months = parseWhole(monthsText);
  if (months === null) return { ok: false, error: 'Enter the term as a whole number of months.' };
  if (months < 1n || months > maxMonths) return { ok: false, error: 'Term must be between 1 and 600 months.' };
  return { ok: true, months: Number(months) };
}

function parseInputs(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const mode = input.termMode === 'ym' ? 'ym' : 'months';
  const errors = {};
  const principal = parsePrincipal(input.principal);
  if (!principal.ok) errors.principal = principal.error;
  const rate = parseAnnualRate(input.annualRate);
  if (!rate.ok) errors.annualRate = rate.error;
  const term = parseTerm(mode, input.termMonths, input.termYears);
  if (!term.ok) errors.term = term.error;
  const extra = parseExtra(input.extra);
  if (!extra.ok) errors.extra = extra.error;
  const messages = Object.values(errors);
  if (messages.length) return { ok: false, errors, error: messages.join(' ') };
  return {
    ok: true,
    errors: {},
    values: {
      principalCents: principal.cents,
      rateUnits: rate.units,
      termMonths: term.months,
      extraCents: extra.cents,
    },
  };
}

// Exact half-up division of two non-negative BigInts: floor(n / d + 1/2).
function roundHalfUp(numerator, denominator) {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function monthlyInterestCents(balanceCents, rateUnits) {
  if (balanceCents === 0 || rateUnits === 0) return 0;
  const denominator = BigInt(AMORTIZE_LIMITS.rateDenominator);
  return Number(roundHalfUp(BigInt(balanceCents) * BigInt(rateUnits), denominator));
}

function baseMonthlyPaymentCents(principalCents, rateUnits, termMonths) {
  const principal = BigInt(principalCents);
  const months = BigInt(termMonths);
  if (rateUnits === 0) return Number(roundHalfUp(principal, months));
  const rate = BigInt(rateUnits);
  const denominator = BigInt(AMORTIZE_LIMITS.rateDenominator);
  const growth = (denominator + rate) ** months;
  const base = denominator ** months;
  const numerator = principal * rate * growth;
  const divisor = denominator * (growth - base);
  return Number(roundHalfUp(numerator, divisor));
}

function buildSchedule(principalCents, rateUnits, termMonths, paymentCents, extraCents) {
  const rows = [];
  let balance = principalCents;
  let totalInterest = 0;
  let totalPaid = 0;
  let totalExtra = 0;
  for (let month = 1; month <= termMonths && balance > 0; month += 1) {
    const interest = monthlyInterestCents(balance, rateUnits);
    const payoffCap = balance + interest;
    const scheduled = paymentCents + extraCents;
    const closes = month === termMonths || payoffCap <= scheduled;
    let payment;
    let extraApplied;
    if (closes) {
      payment = payoffCap;
      extraApplied = Math.min(extraCents, Math.max(0, payoffCap - paymentCents));
    } else {
      payment = scheduled;
      extraApplied = extraCents;
    }
    const principal = payment - interest;
    balance = payoffCap - payment;
    totalInterest += interest;
    totalPaid += payment;
    totalExtra += extraApplied;
    rows.push(Object.freeze({ month, payment, principal, interest, extra: extraApplied, balance }));
  }
  return { rows, totalInterest, totalPaid, totalExtra, finalBalance: balance };
}

function computeAmortization(values) {
  const { principalCents, rateUnits, termMonths, extraCents } = values;
  let paymentCents = baseMonthlyPaymentCents(principalCents, rateUnits, termMonths);
  const firstInterest = monthlyInterestCents(principalCents, rateUnits);
  // A payment that rounds to zero or to the first month's interest could never
  // reduce the balance. One cent above that interest guarantees amortization.
  if (paymentCents <= firstInterest) paymentCents = firstInterest + 1;
  const withExtra = buildSchedule(principalCents, rateUnits, termMonths, paymentCents, extraCents);
  const baseline = buildSchedule(principalCents, rateUnits, termMonths, paymentCents, 0);
  return Object.freeze({
    inputs: Object.freeze({ principalCents, rateUnits, termMonths, extraCents }),
    paymentCents,
    schedule: Object.freeze(withExtra.rows),
    months: withExtra.rows.length,
    totalInterestCents: withExtra.totalInterest,
    totalPaidCents: withExtra.totalPaid,
    totalExtraCents: withExtra.totalExtra,
    lastPaymentCents: withExtra.rows[withExtra.rows.length - 1].payment,
    finalBalanceCents: withExtra.finalBalance,
    baseline: Object.freeze({
      paymentCents,
      months: baseline.rows.length,
      totalInterestCents: baseline.totalInterest,
      totalPaidCents: baseline.totalPaid,
      lastPaymentCents: baseline.rows[baseline.rows.length - 1].payment,
    }),
    monthsSaved: baseline.rows.length - withExtra.rows.length,
    interestSavedCents: baseline.totalInterest - withExtra.totalInterest,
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

function formatPercent(rateUnits) {
  const whole = Math.floor(rateUnits / 10000);
  const frac = String(rateUnits % 10000).padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function makeCsv(result) {
  if (!result || !Array.isArray(result.schedule)) return '';
  const lines = [['month', 'payment', 'principal', 'interest', 'extra', 'balance'].join(',')];
  for (const row of result.schedule) {
    lines.push([row.month, plainCents(row.payment), plainCents(row.principal), plainCents(row.interest), plainCents(row.extra), plainCents(row.balance)].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

function makeJsonSummary(result) {
  if (!result) return '';
  const { inputs } = result;
  return `${JSON.stringify({
    tool: 'Amortize',
    currency: 'unspecified',
    inputs: {
      principal: inputs.principalCents / 100,
      annualInterestRatePercent: Number(formatPercent(inputs.rateUnits)),
      termMonths: inputs.termMonths,
      extraMonthlyPayment: inputs.extraCents / 100,
    },
    result: {
      monthlyPayment: result.paymentCents / 100,
      finalPayment: result.lastPaymentCents / 100,
      totalInterest: result.totalInterestCents / 100,
      totalPaid: result.totalPaidCents / 100,
      totalExtra: result.totalExtraCents / 100,
      monthsToPayoff: result.months,
      finalBalance: result.finalBalanceCents / 100,
    },
    baseline: {
      monthlyPayment: result.baseline.paymentCents / 100,
      totalInterest: result.baseline.totalInterestCents / 100,
      totalPaid: result.baseline.totalPaidCents / 100,
      monthsToPayoff: result.baseline.months,
    },
    savings: {
      months: result.monthsSaved,
      interest: result.interestSavedCents / 100,
    },
    rounding: 'Integer cents; half-up rounding for the scheduled payment and monthly interest; final payment clears the remaining balance.',
  }, null, 2)}\n`;
}

function initializeAmortize(doc) {
  const byId = (id) => doc.getElementById(id);
  const form = byId('amortize-form');
  if (!form) return null;
  const els = {
    principal: byId('principal'),
    annualRate: byId('annual-rate'),
    termMode: byId('term-mode'),
    termYears: byId('term-years'),
    termMonths: byId('term-months'),
    extra: byId('extra-payment'),
  };
  const yearsField = byId('term-years-field');
  const monthsLabel = byId('term-months-label');
  const termHelp = byId('term-help');
  const status = byId('form-status');
  const results = byId('results');
  const out = {
    payment: byId('out-payment'),
    paymentNote: byId('out-payment-note'),
    interest: byId('out-interest'),
    total: byId('out-total'),
    months: byId('out-months'),
    monthsNote: byId('out-months-note'),
    savings: byId('savings-note'),
    baseline: byId('baseline-note'),
  };
  const body = byId('schedule-body');
  const totals = byId('schedule-totals');
  const count = byId('schedule-count');
  const toggle = byId('toggle-rows');
  const csvButton = byId('download-csv');
  const jsonButton = byId('download-json');
  let result = null;
  let showAll = false;

  function readRaw() {
    return {
      principal: els.principal.value,
      annualRate: els.annualRate.value,
      termMode: els.termMode.value,
      termMonths: els.termMonths.value,
      termYears: els.termYears.value,
      extra: els.extra.value,
    };
  }

  function syncTermFields() {
    const yearsMode = els.termMode.value === 'ym';
    yearsField.hidden = !yearsMode;
    monthsLabel.textContent = yearsMode ? 'Additional months' : 'Term in months';
    termHelp.textContent = yearsMode ? 'Years plus additional months (0 to 11); 1 to 600 months in total.' : 'Total term from 1 to 600 months.';
    if (!yearsMode) els.termYears.removeAttribute('aria-invalid');
  }

  function setInvalid(errors) {
    const map = {
      principal: Boolean(errors.principal),
      annualRate: Boolean(errors.annualRate),
      termMonths: Boolean(errors.term),
      termYears: Boolean(errors.term) && els.termMode.value === 'ym',
      extra: Boolean(errors.extra),
    };
    for (const key of Object.keys(map)) {
      if (map[key]) els[key].setAttribute('aria-invalid', 'true');
      else els[key].removeAttribute('aria-invalid');
    }
  }

  function setText(node, text) {
    if (node) node.textContent = text;
  }

  function clearResults(message) {
    result = null;
    showAll = false;
    results.dataset.state = 'invalid';
    setText(out.payment, '—');
    setText(out.paymentNote, 'Scheduled fixed payment');
    setText(out.interest, '—');
    setText(out.total, '—');
    setText(out.months, '—');
    setText(out.monthsNote, 'Months until the balance reaches zero');
    setText(out.savings, 'Fix the highlighted field to calculate a schedule.');
    setText(out.baseline, '');
    body.replaceChildren();
    totals.replaceChildren();
    setText(count, 'No valid schedule to show.');
    toggle.hidden = true;
    toggle.disabled = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'Show all months';
    csvButton.disabled = true;
    jsonButton.disabled = true;
    status.dataset.state = 'invalid';
    status.textContent = message;
  }

  function renderTable() {
    if (!result) return;
    const total = result.schedule.length;
    const visible = showAll ? result.schedule : result.schedule.slice(0, 12);
    const fragment = doc.createDocumentFragment();
    for (const row of visible) {
      const tr = doc.createElement('tr');
      if (row.month === total) tr.className = 'is-final';
      const th = doc.createElement('th');
      th.scope = 'row';
      th.textContent = String(row.month);
      tr.append(th);
      for (const value of [row.payment, row.principal, row.interest, row.extra, row.balance]) {
        const td = doc.createElement('td');
        td.textContent = formatCents(value);
        tr.append(td);
      }
      fragment.append(tr);
    }
    body.replaceChildren(fragment);

    const foot = doc.createElement('tr');
    const label = doc.createElement('th');
    label.scope = 'row';
    label.textContent = `All ${total} ${total === 1 ? 'month' : 'months'}`;
    foot.append(label);
    for (const value of [result.totalPaidCents, result.inputs.principalCents, result.totalInterestCents, result.totalExtraCents, 0]) {
      const td = doc.createElement('td');
      td.textContent = formatCents(value);
      foot.append(td);
    }
    totals.replaceChildren(foot);

    toggle.hidden = total <= 12;
    toggle.disabled = total <= 12;
    toggle.setAttribute('aria-expanded', String(showAll && total > 12));
    toggle.textContent = showAll ? 'Show first 12 months' : `Show all ${total} months`;
    count.textContent = total <= 12
      ? `Showing all ${total} ${total === 1 ? 'month' : 'months'}.`
      : showAll ? `Showing all ${total} months.` : `Showing the first 12 of ${total} months.`;
  }

  function renderValid(parsed) {
    const computed = computeAmortization(parsed.values);
    result = computed;
    results.dataset.state = 'valid';
    const extra = computed.inputs.extraCents;
    const months = computed.months;
    setText(out.payment, formatCents(computed.paymentCents));
    setText(out.paymentNote, `Scheduled payment; final payment ${formatCents(computed.lastPaymentCents)}.`);
    setText(out.interest, formatCents(computed.totalInterestCents));
    setText(out.total, formatCents(computed.totalPaidCents));
    setText(out.months, String(months));
    setText(out.monthsNote, `of ${computed.inputs.termMonths} scheduled ${computed.inputs.termMonths === 1 ? 'month' : 'months'}`);
    if (extra > 0) {
      if (computed.monthsSaved > 0) {
        const monthWord = computed.monthsSaved === 1 ? 'month' : 'months';
        setText(out.savings, `Extra ${formatCents(extra)} per month pays off the loan ${computed.monthsSaved} ${monthWord} earlier and saves ${formatCents(computed.interestSavedCents)} in interest.`);
      } else {
        setText(out.savings, `Extra ${formatCents(extra)} per month does not shorten the ${computed.baseline.months}-month payoff, but it lowers the amount paid in the final month.`);
      }
    } else {
      setText(out.savings, 'No extra payment: nothing is saved against this same schedule.');
    }
    const baseWord = computed.baseline.months === 1 ? 'month' : 'months';
    setText(out.baseline, `Without extra payments: ${formatCents(computed.baseline.paymentCents)} per month for ${computed.baseline.months} ${baseWord}, with ${formatCents(computed.baseline.totalInterestCents)} total interest.`);
    csvButton.disabled = false;
    jsonButton.disabled = false;
    renderTable();
    status.dataset.state = 'valid';
    status.textContent = `Schedule ready: ${months} ${months === 1 ? 'month' : 'months'} to payoff at ${formatCents(computed.paymentCents)} scheduled per month.`;
  }

  function update() {
    syncTermFields();
    const parsed = parseInputs(readRaw());
    if (!parsed.ok) {
      setInvalid(parsed.errors);
      clearResults(parsed.error);
      return;
    }
    setInvalid({});
    renderValid(parsed);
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
  form.addEventListener('submit', (event) => { event.preventDefault(); update(); });
  byId('load-example').addEventListener('click', () => {
    els.principal.value = AMORTIZE_EXAMPLE.principal;
    els.annualRate.value = AMORTIZE_EXAMPLE.annualRate;
    els.termMode.value = AMORTIZE_EXAMPLE.termMode;
    els.termYears.value = AMORTIZE_EXAMPLE.termYears;
    els.termMonths.value = AMORTIZE_EXAMPLE.termMonths;
    els.extra.value = AMORTIZE_EXAMPLE.extra;
    showAll = false;
    syncTermFields();
    update();
  });
  toggle.addEventListener('click', () => {
    if (!result) return;
    showAll = !showAll;
    renderTable();
  });
  csvButton.addEventListener('click', () => {
    if (!result) return;
    download('amortize-schedule.csv', 'text/csv;charset=utf-8', makeCsv(result));
    status.textContent = `CSV download prepared with ${result.schedule.length} monthly rows.`;
  });
  jsonButton.addEventListener('click', () => {
    if (!result) return;
    download('amortize-summary.json', 'application/json;charset=utf-8', makeJsonSummary(result));
    status.textContent = 'JSON summary download prepared.';
  });

  syncTermFields();
  update();
  return { update };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    AMORTIZE_LIMITS,
    AMORTIZE_EXAMPLE,
    parseInputs,
    computeAmortization,
    formatCents,
    formatPercent,
    csvCell,
    makeCsv,
    makeJsonSummary,
    initializeAmortize,
  };
}

if (typeof document !== 'undefined') initializeAmortize(document);
