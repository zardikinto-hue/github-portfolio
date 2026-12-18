import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  AMORTIZE_LIMITS,
  AMORTIZE_EXAMPLE,
  parseInputs,
  computeAmortization,
  formatCents,
  formatPercent,
  csvCell,
  makeCsv,
  makeJsonSummary,
} = require('../amortize.js');

const base = { principal: '200000', annualRate: '5', termMode: 'months', termMonths: '360', termYears: '', extra: '' };

function compute(overrides = {}) {
  const parsed = parseInputs({ ...base, ...overrides });
  assert.equal(parsed.ok, true, parsed.error);
  return computeAmortization(parsed.values);
}

function assertScheduleIntegrity(result) {
  let balance = result.inputs.principalCents;
  let interestSum = 0;
  let paidSum = 0;
  let extraSum = 0;
  for (let index = 0; index < result.schedule.length; index += 1) {
    const row = result.schedule[index];
    assert.equal(row.month, index + 1);
    assert.equal(row.payment, row.principal + row.interest);
    assert.ok(row.principal > 0);
    assert.ok(row.interest >= 0);
    assert.ok(row.extra >= 0);
    assert.ok(row.extra <= row.payment);
    assert.equal(row.balance, balance - row.principal);
    assert.ok(row.balance >= 0);
    balance = row.balance;
    interestSum += row.interest;
    paidSum += row.payment;
    extraSum += row.extra;
  }
  assert.equal(balance, 0);
  assert.equal(result.finalBalanceCents, 0);
  assert.equal(result.schedule.at(-1).balance, 0);
  assert.equal(result.totalInterestCents, interestSum);
  assert.equal(result.totalPaidCents, paidSum);
  assert.equal(result.totalExtraCents, extraSum);
  assert.equal(result.totalPaidCents, result.inputs.principalCents + result.totalInterestCents);
  assert.ok(result.schedule.length <= result.inputs.termMonths);
}

test('computes the standard fixed payment for a mortgage-style loan', () => {
  const result = compute({ principal: '200000', annualRate: '5', termMonths: '360' });
  assert.equal(result.paymentCents, 107364);
  assert.equal(formatCents(result.paymentCents), '1,073.64');
  assert.equal(result.months, 360);
  assert.equal(result.totalInterestCents, 18651324);
  assert.equal(result.totalPaidCents, 38651324);
  assert.equal(result.schedule[0].interest, 83333);
  assert.equal(result.schedule[0].principal, 24031);
  assert.equal(result.schedule[0].balance, 19975969);
  assert.equal(result.schedule.at(-1).interest, 447);
  assert.equal(result.schedule.at(-1).payment, 107648);
  assert.equal(result.schedule.at(-1).balance, 0);
  assertScheduleIntegrity(result);
});

test('rounds payment and monthly interest half-up from exact rationals', () => {
  // 0.60 at 10% for one month: exact payment is 60.5 cents, exact interest is 0.5 cents.
  const halfUp = compute({ principal: '0.60', annualRate: '10', termMonths: '1' });
  assert.equal(halfUp.paymentCents, 61);
  assert.equal(halfUp.schedule[0].interest, 1);
  assert.equal(halfUp.schedule[0].principal, 60);
  assertScheduleIntegrity(halfUp);

  const oneMonth = compute({ principal: '1000', annualRate: '5.125', termMonths: '1' });
  assert.equal(oneMonth.paymentCents, 100427);
  assert.equal(oneMonth.schedule[0].interest, 427);
  assert.equal(oneMonth.schedule[0].payment, 100427);
  assertScheduleIntegrity(oneMonth);

  // Exact integer rate handling avoids binary floating point drift at four decimals.
  assert.equal(formatPercent(50000), '5');
  assert.equal(formatPercent(51250), '5.125');
  assert.equal(formatPercent(333), '0.0333');
  assert.equal(formatCents(5), '0.05');
  assert.equal(formatCents(107364), '1,073.64');
});

test('splits zero-interest loans equally and adjusts the final payment for leftover cents', () => {
  const thirds = compute({ principal: '100', annualRate: '0', termMonths: '3' });
  assert.equal(thirds.paymentCents, 3333);
  assert.deepEqual(thirds.schedule.map((row) => row.payment), [3333, 3333, 3334]);
  assert.deepEqual(thirds.schedule.map((row) => row.principal), [3333, 3333, 3334]);
  assert.deepEqual(thirds.schedule.map((row) => row.interest), [0, 0, 0]);
  assert.equal(thirds.totalInterestCents, 0);
  assert.equal(thirds.totalPaidCents, 10000);
  assert.equal(thirds.months, 3);
  assertScheduleIntegrity(thirds);

  // Rounded up payment 16.67 leaves 16.65 for the final month.
  const sixths = compute({ principal: '100', annualRate: '0', termMonths: '6' });
  assert.equal(sixths.paymentCents, 1667);
  assert.deepEqual(sixths.schedule.map((row) => row.payment), [1667, 1667, 1667, 1667, 1667, 1665]);
  assert.equal(sixths.totalPaidCents, 10000);
  assertScheduleIntegrity(sixths);

  const exact = compute({ principal: '1200', annualRate: '0', termMonths: '12' });
  assert.equal(exact.paymentCents, 10000);
  assert.ok(exact.schedule.every((row) => row.payment === 10000 && row.interest === 0));
  assertScheduleIntegrity(exact);
});

test('applies extra payments to principal and shortens the term', () => {
  const result = compute({ principal: '120000', annualRate: '6', termMonths: '240', extra: '100' });
  assert.equal(result.paymentCents, 85972);
  assert.equal(result.months, 197);
  assert.equal(result.baseline.months, 240);
  assert.equal(result.monthsSaved, 43);
  assert.equal(result.interestSavedCents, 1750282);
  assert.equal(result.totalInterestCents, 6882865);
  assert.equal(result.baseline.totalInterestCents, 8633147);
  assert.equal(result.totalPaidCents, 18882865);
  assert.equal(result.totalExtraCents, 1960000);
  assert.equal(result.lastPaymentCents, 72353);
  assert.deepEqual(result.schedule[0], { month: 1, payment: 95972, principal: 35972, interest: 60000, extra: 10000, balance: 11964028 });
  assert.deepEqual(result.schedule[1], { month: 2, payment: 95972, principal: 36152, interest: 59820, extra: 10000, balance: 11927876 });
  assert.deepEqual(result.schedule.at(-1), { month: 197, payment: 72353, principal: 71993, interest: 360, extra: 0, balance: 0 });
  assertScheduleIntegrity(result);

  // Extra payments never change the scheduled payment, only how fast the balance falls.
  const none = compute({ principal: '120000', annualRate: '6', termMonths: '240', extra: '' });
  assert.equal(none.paymentCents, result.paymentCents);
  assert.equal(none.months, 240);
  assert.equal(none.monthsSaved, 0);
  assert.equal(none.interestSavedCents, 0);
  assert.equal(none.totalExtraCents, 0);
  assertScheduleIntegrity(none);
});

test('closes the balance on the final payment, including forced payoff and rounding residual', () => {
  const residual = compute({ principal: '200000', annualRate: '5', termMonths: '360' });
  assert.ok(residual.lastPaymentCents > residual.paymentCents);
  assert.equal(formatCents(residual.lastPaymentCents), '1,076.48');
  assert.equal(residual.schedule.at(-1).extra, 0);
  assert.equal(residual.schedule.at(-1).payment, residual.lastPaymentCents);

  const payoffInOne = compute({ principal: '1000', annualRate: '5', termMonths: '360', extra: '5000' });
  assert.equal(payoffInOne.paymentCents, 537);
  assert.equal(payoffInOne.months, 1);
  assert.equal(payoffInOne.monthsSaved, 359);
  assert.equal(payoffInOne.schedule[0].interest, 417);
  assert.equal(payoffInOne.schedule[0].payment, 100417);
  assert.equal(payoffInOne.schedule[0].extra, 99880);
  assert.equal(payoffInOne.schedule[0].principal, 100000);
  assert.equal(payoffInOne.schedule[0].balance, 0);
  assert.equal(payoffInOne.baseline.months, 360);
  assert.equal(payoffInOne.interestSavedCents, payoffInOne.baseline.totalInterestCents - 417);
  assert.equal(payoffInOne.interestSavedCents, 92755);
  assertScheduleIntegrity(payoffInOne);

  // The extra never exceeds what is still owed after the regular portion.
  const almostClosed = compute({ principal: '1000', annualRate: '5', termMonths: '360', extra: '1000' });
  assert.equal(almostClosed.months, 1);
  assert.equal(almostClosed.schedule[0].extra, 100417 - 537);
  assert.equal(almostClosed.totalExtraCents, 99880);
  assertScheduleIntegrity(almostClosed);
});

test('keeps the schedule safe for tiny principals at the maximum rate', () => {
  const tiny = compute({ principal: '0.30', annualRate: '100', termMonths: '600' });
  assert.equal(tiny.paymentCents, 4);
  assert.ok(tiny.months >= 1 && tiny.months <= 600);
  assert.ok(tiny.paymentCents > tiny.schedule[0].interest);
  assertScheduleIntegrity(tiny);

  const oneCent = compute({ principal: '0.01', annualRate: '100', termMonths: '600' });
  assert.equal(oneCent.paymentCents, 1);
  assert.equal(oneCent.months, 1);
  assert.equal(oneCent.totalInterestCents, 0);
  assertScheduleIntegrity(oneCent);

  const maxed = compute({ principal: '1000000000', annualRate: '100', termMonths: '600' });
  assert.equal(maxed.inputs.principalCents, AMORTIZE_LIMITS.maxPrincipalCents);
  assertScheduleIntegrity(maxed);
  assert.ok(maxed.totalPaidCents < Number.MAX_SAFE_INTEGER);
});

test('validates principal, rate, term and extra bounds', () => {
  const parse = (overrides) => parseInputs({ ...base, ...overrides });

  const overPrincipal = `${AMORTIZE_LIMITS.maxPrincipal}.01`;
  for (const value of ['', '   ', '0', '0.00', '-5', '-0.01', '1.234', 'abc', 'Infinity', 'NaN', '1e3', '+5', '1,000', overPrincipal, '9'.repeat(23)]) {
    const parsed = parse({ principal: value });
    assert.equal(parsed.ok, false, `principal ${value}`);
    assert.match(parsed.errors.principal, /principal/i);
  }
  assert.deepEqual(parse({ principal: '0.01' }).values, { principalCents: 1, rateUnits: 50000, termMonths: 360, extraCents: 0 });
  assert.equal(parse({ principal: '1000000000' }).ok, true);
  assert.equal(parse({ principal: '200000.50' }).values.principalCents, 20000050);

  for (const value of ['', '-1', '-0.0001', '100.0001', '101', '5.12345', 'abc', 'Infinity', 'NaN', '5%', '1e2']) {
    const parsed = parse({ annualRate: value });
    assert.equal(parsed.ok, false, `rate ${value}`);
    assert.match(parsed.errors.annualRate, /interest rate/i);
  }
  assert.equal(parse({ annualRate: '0' }).ok, true);
  assert.equal(parse({ annualRate: '100' }).ok, true);
  assert.equal(parse({ annualRate: '5.125' }).values.rateUnits, 51250);

  for (const value of ['', '0', '601', '12.5', 'abc', 'Infinity', 'NaN', '-3', '1e2']) {
    const parsed = parse({ termMode: 'months', termMonths: value });
    assert.equal(parsed.ok, false, `months ${value}`);
    assert.match(parsed.errors.term, /term|months/i);
  }
  assert.equal(parse({ termMode: 'months', termMonths: '1' }).values.termMonths, 1);
  assert.equal(parse({ termMode: 'months', termMonths: '600' }).values.termMonths, 600);
  assert.equal(parse({ termMode: 'months', termMonths: '007' }).values.termMonths, 7);

  const ym = (termYears, termMonths) => parse({ termMode: 'ym', termYears, termMonths });
  assert.equal(ym('50', '0').values.termMonths, 600);
  assert.equal(ym('1', '11').values.termMonths, 23);
  assert.equal(ym('0', '1').values.termMonths, 1);
  for (const [years, months] of [['50', '1'], ['0', '0'], ['0', '12'], ['1', '12'], ['', '6'], ['5', ''], ['abc', '3'], ['2.5', '0'], ['-1', '6'], ['51', '0'], ['1e1', '0']]) {
    const parsed = ym(years, months);
    assert.equal(parsed.ok, false, `ym ${years}/${months}`);
    assert.match(parsed.errors.term, /term|months|years/i);
  }

  const overExtra = `${AMORTIZE_LIMITS.maxExtra}.01`;
  for (const value of ['-0.01', '-100', '1.234', '1.5.5', 'abc', 'Infinity', 'NaN', '1e2', overExtra]) {
    const parsed = parse({ extra: value });
    assert.equal(parsed.ok, false, `extra ${value}`);
    assert.match(parsed.errors.extra, /extra/i);
  }
  assert.equal(parse({ extra: '' }).values.extraCents, 0);
  assert.equal(parse({ extra: '   ' }).values.extraCents, 0);
  assert.equal(parse({ extra: '0' }).values.extraCents, 0);
  assert.equal(parse({ extra: '250.75' }).values.extraCents, 25075);
  assert.equal(parse({ extra: '1000000000' }).values.extraCents, AMORTIZE_LIMITS.maxExtraCents);

  const combined = parse({ principal: '0', annualRate: '101', termMonths: '0', extra: '-1' });
  assert.equal(combined.ok, false);
  assert.deepEqual(Object.keys(combined.errors).sort(), ['annualRate', 'extra', 'principal', 'term']);
  assert.match(combined.error, /principal/i);
  assert.match(combined.error, /extra/i);
});

test('exports CSV with proper quoting and a complete schedule', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('1.00'), '1.00');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell('carriage\rreturn'), '"carriage\rreturn"');
  assert.equal(csvCell(',"'), '","""');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');

  const result = compute({ principal: '120000', annualRate: '6', termMonths: '240', extra: '100' });
  const csv = makeCsv(result);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'month,payment,principal,interest,extra,balance');
  assert.equal(lines.length, result.months + 2);
  assert.equal(lines.at(-1), '');
  assert.equal(lines[1], '1,959.72,359.72,600.00,100.00,119640.28');
  assert.equal(lines.at(-2), '197,723.53,719.93,3.60,0.00,0.00');
  assert.equal(lines.length - 2, result.schedule.length);
  // Every data row has six plain numeric cells and no quoting is needed for numbers.
  for (const line of lines.slice(1, -1)) {
    assert.match(line, /^\d+,\d+\.\d{2},\d+\.\d{2},\d+\.\d{2},\d+\.\d{2},\d+\.\d{2}$/);
    assert.equal(line.split(',').length, 6);
  }
  assert.equal(makeCsv(null), '');

  const zero = compute({ principal: '100', annualRate: '0', termMonths: '3' });
  assert.equal(makeCsv(zero).split('\r\n')[3], '3,33.34,33.34,0.00,0.00,0.00');
});

test('exports a JSON summary consistent with the schedule', () => {
  const result = compute({ principal: '120000', annualRate: '6', termMonths: '240', extra: '100' });
  const summary = JSON.parse(makeJsonSummary(result));
  assert.equal(summary.tool, 'Amortize');
  assert.equal(summary.currency, 'unspecified');
  assert.deepEqual(summary.inputs, { principal: 120000, annualInterestRatePercent: 6, termMonths: 240, extraMonthlyPayment: 100 });
  assert.equal(summary.result.monthlyPayment, 859.72);
  assert.equal(summary.result.finalPayment, 723.53);
  assert.equal(summary.result.totalInterest, 68828.65);
  assert.equal(summary.result.totalPaid, 188828.65);
  assert.equal(summary.result.totalExtra, 19600);
  assert.equal(summary.result.monthsToPayoff, 197);
  assert.equal(summary.result.finalBalance, 0);
  assert.equal(summary.baseline.monthlyPayment, 859.72);
  assert.equal(summary.baseline.totalInterest, 86331.47);
  assert.equal(summary.baseline.totalPaid, 206331.47);
  assert.equal(summary.baseline.monthsToPayoff, 240);
  assert.deepEqual(summary.savings, { months: 43, interest: 17502.82 });
  assert.match(summary.rounding, /half-up/i);
  assert.equal(summary.result.totalPaid, summary.inputs.principal + summary.result.totalInterest);

  const zeroRate = JSON.parse(makeJsonSummary(compute({ principal: '100', annualRate: '0', termMonths: '3', extra: '' })));
  assert.equal(zeroRate.inputs.annualInterestRatePercent, 0);
  assert.equal(zeroRate.result.totalInterest, 0);
  assert.equal(zeroRate.result.totalPaid, 100);
  assert.deepEqual(zeroRate.savings, { months: 0, interest: 0 });
  assert.equal(makeJsonSummary(null), '');
});

test('loads the shipped example with the expected payoff', () => {
  const parsed = parseInputs(AMORTIZE_EXAMPLE);
  assert.equal(parsed.ok, true, parsed.error);
  assert.deepEqual(parsed.values, { principalCents: 12000000, rateUnits: 60000, termMonths: 240, extraCents: 10000 });
  const result = computeAmortization(parsed.values);
  assert.equal(result.paymentCents, 85972);
  assert.equal(result.months, 197);
  assert.equal(result.monthsSaved, 43);
  assert.equal(result.interestSavedCents, 1750282);
  assert.equal(result.lastPaymentCents, 72353);
  assertScheduleIntegrity(result);
});
