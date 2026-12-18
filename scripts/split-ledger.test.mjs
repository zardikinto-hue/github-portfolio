import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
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
} = require('../split-ledger.js');

const people = (...pairs) => pairs.map(([name, weight]) => ({ name, weight: String(weight) }));

function compute(raw) {
  const parsed = parseInputs(raw);
  assert.equal(parsed.ok, true, parsed.error);
  return computeSplit(parsed.values);
}

function roundHalfUpBig(numerator, denominator) {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function assertIntegrity(result) {
  const count = result.participants.length;
  assert.ok(count >= SPLIT_LIMITS.minParticipants && count <= SPLIT_LIMITS.maxParticipants);
  assert.equal(result.totalCents, result.inputs.billCents + result.taxCents + result.tipCents);
  assert.equal(result.sumSharesCents, result.totalCents);
  assert.equal(result.reconciled, true);
  const total = BigInt(result.totalCents);
  const weightTotal = BigInt(result.weightTotal);
  let sum = 0;
  let extras = 0;
  let weightSum = 0;
  for (const person of result.participants) {
    assert.ok(Number.isInteger(person.shareCents) && person.shareCents >= 0);
    assert.equal(person.shareCents, person.baseCents + person.extraCents);
    assert.ok(person.extraCents === 0 || person.extraCents === 1);
    const weight = BigInt(person.weight);
    assert.equal(BigInt(person.baseCents), (total * weight) / weightTotal);
    assert.equal(BigInt(person.remainder), (total * weight) % weightTotal);
    assert.equal(person.percentHundredths, Number(roundHalfUpBig(BigInt(person.shareCents) * 10000n, total)));
    const diff = BigInt(person.shareCents) * weightTotal - total * weight;
    assert.ok(diff > -weightTotal && diff < weightTotal, 'share within one cent of the exact fraction');
    sum += person.shareCents;
    extras += person.extraCents;
    weightSum += person.weight;
  }
  assert.equal(sum, result.totalCents);
  assert.equal(extras, result.leftoverCents);
  assert.equal(weightSum, result.weightTotal);
  assert.ok(result.leftoverCents >= 0 && result.leftoverCents < count);
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      if (result.participants[i].weight > result.participants[j].weight) {
        assert.ok(result.participants[i].shareCents >= result.participants[j].shareCents, 'heavier weight never gets less');
      }
    }
  }
}

test('splits the shipped example to the cent with a stable tie break', () => {
  const result = compute(SPLIT_EXAMPLE);
  assert.deepEqual(result.inputs, { billCents: 24000, taxUnits: 82500, tipUnits: 150000 });
  assert.equal(result.taxCents, 1980);
  assert.equal(result.tipCents, 3600);
  assert.equal(result.totalCents, 29580);
  assert.equal(result.weightTotal, 8);
  assert.equal(result.leftoverCents, 1);
  assert.deepEqual(
    result.participants.map((person) => [person.name, person.weight, person.shareCents, person.percentHundredths]),
    [['Ada', 3, 11093, 3750], ['Ben', 2, 7395, 2500], ['Cy', 2, 7395, 2500], ['Dee', 1, 3697, 1250]],
  );
  assert.deepEqual(result.participants.map((person) => person.extraCents), [1, 0, 0, 0]);
  assert.equal(formatCents(result.totalCents), '295.80');
  assert.equal(formatCents(result.participants[0].shareCents), '110.93');
  assert.equal(formatPercentHundredths(result.participants[0].percentHundredths), '37.50%');
  assert.equal(
    describeReconciliation(result),
    'Shares add up to 295.80, matching bill + tax + tip (295.80) to the cent. 1 rounding cent went to Ada for the largest remainder; earlier rows break ties.',
  );
  assertIntegrity(result);
  assert.deepEqual(compute(SPLIT_EXAMPLE), result, 'same input gives the same split');
});

test('computes tax and tip on the pre-tax bill, never on each other', () => {
  const stacking = compute({ bill: '100', taxRate: '10', tipRate: '20', participants: people(['Ada', 1], ['Ben', 1]) });
  assert.equal(stacking.taxCents, 1000);
  assert.equal(stacking.tipCents, 2000, 'tip is 20% of 100, not of 110');
  assert.equal(stacking.totalCents, 13000);
  assert.deepEqual(stacking.participants.map((person) => person.shareCents), [6500, 6500]);
  assertIntegrity(stacking);

  const noTax = compute({ bill: '240', taxRate: '0', tipRate: '15', participants: SPLIT_EXAMPLE.participants });
  assert.equal(noTax.taxCents, 0);
  assert.equal(noTax.tipCents, 3600);
  assert.equal(noTax.totalCents, 27600);

  const noTip = compute({ bill: '240', taxRate: '8.25', tipRate: '0', participants: SPLIT_EXAMPLE.participants });
  assert.equal(noTip.taxCents, 1980);
  assert.equal(noTip.tipCents, 0);
  assert.equal(noTip.totalCents, 25980);
  assert.equal(noTip.tipCents, 0, 'changing tax does not change the tip');
});

test('gives equal weights equal shares up to one cent in stable row order', () => {
  const thirds = compute({ bill: '100', taxRate: '0', tipRate: '0', participants: people(['', 1], ['', 1], ['', 1]) });
  assert.deepEqual(thirds.participants.map((person) => person.name), ['Person 1', 'Person 2', 'Person 3']);
  assert.deepEqual(thirds.participants.map((person) => person.shareCents), [3334, 3333, 3333]);
  assert.equal(thirds.leftoverCents, 1);
  assertIntegrity(thirds);

  const reversed = compute({ bill: '100', taxRate: '0', tipRate: '0', participants: people(['Cy', 1], ['Ben', 1], ['Ada', 1]) });
  assert.deepEqual(reversed.participants.map((person) => [person.name, person.shareCents]), [['Cy', 3334], ['Ben', 3333], ['Ada', 3333]]);

  const sixths = compute({ bill: '100', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 1], ['C', 1], ['D', 1], ['E', 1], ['F', 1]) });
  assert.deepEqual(sixths.participants.map((person) => person.shareCents), [1667, 1667, 1667, 1667, 1666, 1666]);
  assert.equal(sixths.leftoverCents, 4);
  assertIntegrity(sixths);

  const twelfths = compute({ bill: '100', taxRate: '0', tipRate: '0', participants: Array.from({ length: 12 }, (_, index) => ({ name: `P${index + 1}`, weight: '5' })) });
  assert.deepEqual(twelfths.participants.map((person) => person.shareCents), [834, 834, 834, 834, 833, 833, 833, 833, 833, 833, 833, 833]);
  assert.equal(twelfths.leftoverCents, 4);
  assertIntegrity(twelfths);

  const nickel = compute({ bill: '0.05', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 1], ['C', 1]) });
  assert.deepEqual(nickel.participants.map((person) => person.shareCents), [2, 2, 1]);
  assertIntegrity(nickel);

  const penny = compute({ bill: '0.01', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 1], ['C', 1]) });
  assert.deepEqual(penny.participants.map((person) => person.shareCents), [1, 0, 0]);
  assertIntegrity(penny);

  const twoPennies = compute({ bill: '0.02', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 1], ['C', 1], ['D', 1]) });
  assert.deepEqual(twoPennies.participants.map((person) => person.shareCents), [1, 1, 0, 0]);
  assertIntegrity(twoPennies);
});

test('allocates custom weights proportionally and resolves remainders by size, then row', () => {
  const quarter = compute({ bill: '100', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 3]) });
  assert.deepEqual(quarter.participants.map((person) => person.shareCents), [2500, 7500]);
  assertIntegrity(quarter);

  const tenths = compute({ bill: '100', taxRate: '0', tipRate: '0', participants: people(['A', 2], ['B', 3], ['C', 5]) });
  assert.deepEqual(tenths.participants.map((person) => person.shareCents), [2000, 3000, 5000]);
  assert.equal(tenths.leftoverCents, 0);
  assertIntegrity(tenths);

  // 10.00 over weights 1,1,1,3: floors 166,166,166,500 leave two cents for the tied largest remainders.
  const weighted = compute({ bill: '10', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 1], ['C', 1], ['D', 3]) });
  assert.deepEqual(weighted.participants.map((person) => person.shareCents), [167, 167, 166, 500]);
  assert.deepEqual(weighted.participants.map((person) => person.remainder), [4, 4, 4, 0]);
  assertIntegrity(weighted);

  // 0.11 over weights 1,2,3: floors 1,3,5 with remainders 5,4,3; the first two rows take the two leftover cents.
  const primes = compute({ bill: '0.11', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 2], ['C', 3]) });
  assert.deepEqual(primes.participants.map((person) => person.shareCents), [2, 4, 5]);
  assert.deepEqual(primes.participants.map((person) => person.remainder), [5, 4, 3]);
  assertIntegrity(primes);

  // The heavier weight takes the only cent even when placed last.
  const heavyLast = compute({ bill: '0.01', taxRate: '0', tipRate: '0', participants: people(['Light', 1], ['Heavy', 100000]) });
  assert.deepEqual(heavyLast.participants.map((person) => person.shareCents), [0, 1]);
  assert.equal(heavyLast.leftoverCents, 1);
  assertIntegrity(heavyLast);

  const heavyFirst = compute({ bill: '0.01', taxRate: '0', tipRate: '0', participants: people(['Heavy', 100000], ['Light', 1]) });
  assert.deepEqual(heavyFirst.participants.map((person) => person.shareCents), [1, 0]);
  assertIntegrity(heavyFirst);

  // Floors 2,4,6 leave 1.10? Use 1.00 over weights 1,2,3 repeatedly to check the 1/6 cent step.
  const step = compute({ bill: '1.00', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 2], ['C', 3]) });
  assert.deepEqual(step.participants.map((person) => person.shareCents), [17, 33, 50]);
  assert.deepEqual(step.participants.map((person) => person.remainder), [4, 2, 0]);
  assertIntegrity(step);
});

test('rounds tax and tip half-up exactly at the cent boundary', () => {
  // 50% of 0.01 is exactly half a cent, so it rounds up to one cent.
  const half = compute({ bill: '0.01', taxRate: '50', tipRate: '50', participants: people(['A', 1], ['B', 1]) });
  assert.equal(half.taxCents, 1);
  assert.equal(half.tipCents, 1);
  assert.equal(half.totalCents, 3);
  assert.deepEqual(half.participants.map((person) => person.shareCents), [2, 1]);
  assertIntegrity(half);

  assert.equal(compute({ bill: '0.01', taxRate: '49.99', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 0);
  assert.equal(compute({ bill: '0.02', taxRate: '25', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 1);
  assert.equal(compute({ bill: '0.02', taxRate: '25.0001', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 1);
  assert.equal(compute({ bill: '0.02', taxRate: '24.9999', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 0);
  assert.equal(compute({ bill: '33.33', taxRate: '8.25', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 275);
  assert.equal(compute({ bill: '0.60', taxRate: '10', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 6);
  assert.equal(compute({ bill: '0.50', taxRate: '10', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 5);
  assert.equal(compute({ bill: '0.30', taxRate: '15', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 5);

  // 28.50 at 8.25% is 2.35125, which rounds to 2.35; 28.50 at 7.5% is 2.1375, which rounds to 2.14.
  assert.equal(compute({ bill: '28.50', taxRate: '8.25', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 235);
  assert.equal(compute({ bill: '28.50', taxRate: '7.5', tipRate: '0', participants: people(['A', 1], ['B', 1]) }).taxCents, 214);

  assert.equal(formatRateUnits(0), '0');
  assert.equal(formatRateUnits(1), '0.0001');
  assert.equal(formatRateUnits(333), '0.0333');
  assert.equal(formatRateUnits(51250), '5.125');
  assert.equal(formatRateUnits(82500), '8.25');
  assert.equal(formatRateUnits(150000), '15');
  assert.equal(formatRateUnits(1000000), '100');

  assert.equal(formatCents(5), '0.05');
  assert.equal(formatCents(107364), '1,073.64');
  assert.equal(formatCents(100000000000), '1,000,000,000.00');
  assert.equal(plainCents(5), '0.05');
  assert.equal(plainCents(100000000000), `${SPLIT_LIMITS.maxBill}.00`);
  assert.equal(plainPercentHundredths(3750), '37.50');
  assert.equal(formatPercentHundredths(3333), '33.33%');
  assert.equal(formatPercentHundredths(10000), '100.00%');
  assert.equal(formatPercentHundredths(0), '0.00%');
});

test('handles zero tax and tip and explains an exact split without remainders', () => {
  const exact = compute({ bill: '90', taxRate: '0', tipRate: '0', participants: people(['A', 1], ['B', 1], ['C', 1]) });
  assert.equal(exact.taxCents, 0);
  assert.equal(exact.tipCents, 0);
  assert.equal(exact.totalCents, 9000);
  assert.equal(exact.leftoverCents, 0);
  assert.deepEqual(exact.participants.map((person) => person.shareCents), [3000, 3000, 3000]);
  assert.equal(
    describeReconciliation(exact),
    'Shares add up to 90.00, matching bill + tax + tip (90.00) to the cent. Every share divided evenly, so no rounding remainder was needed.',
  );
  assertIntegrity(exact);

  const tipOnly = compute({ bill: '50', taxRate: '0', tipRate: '20', participants: people(['A', 1], ['B', 1]) });
  assert.equal(tipOnly.taxCents, 0);
  assert.equal(tipOnly.tipCents, 1000);
  assert.equal(tipOnly.totalCents, 6000);
  assert.deepEqual(tipOnly.participants.map((person) => person.shareCents), [3000, 3000]);
  assertIntegrity(tipOnly);

  const tiny = compute({ bill: '0.10', taxRate: '0', tipRate: '0', participants: people(['', 1], ['', 1], ['', 1]) });
  assert.deepEqual(tiny.participants.map((person) => person.shareCents), [4, 3, 3]);
  assert.match(describeReconciliation(tiny), /1 rounding cent went to Person 1 for the largest remainder/);
  assertIntegrity(tiny);
});

test('handles the largest allowed bill, rates and weights exactly', () => {
  const raw = {
    bill: '1000000000',
    taxRate: '100',
    tipRate: '100',
    participants: Array.from({ length: 12 }, (_, index) => ({ name: `P${index + 1}`, weight: '100000' })),
  };
  const result = compute(raw);
  assert.deepEqual(result.inputs, { billCents: 100000000000, taxUnits: 1000000, tipUnits: 1000000 });
  assert.equal(result.taxCents, 100000000000);
  assert.equal(result.tipCents, 100000000000);
  assert.equal(result.totalCents, 300000000000);
  assert.equal(result.weightTotal, 1200000);
  assert.equal(result.leftoverCents, 0);
  assert.ok(result.totalCents < Number.MAX_SAFE_INTEGER);
  assert.ok(result.participants.every((person) => person.shareCents === 25000000000 && person.percentHundredths === 833));
  assert.equal(formatCents(result.totalCents), '3,000,000,000.00');
  assert.equal(formatCents(result.participants[0].shareCents), '250,000,000.00');
  assertIntegrity(result);
});

test('validates bill, rates, weights, names and participant bounds', () => {
  const overBill = `${SPLIT_LIMITS.maxBillCents / 100}.01`;
  const base = { bill: '100', taxRate: '10', tipRate: '15', participants: people(['Ada', 1], ['Ben', 2]) };
  const parse = (overrides = {}) => parseInputs({ ...base, ...overrides });

  assert.equal(parse().ok, true, parse().error);
  assert.deepEqual(parse({ bill: '000100.50' }).values.billCents, 10050);
  assert.deepEqual(parse({ bill: '100.5' }).values.billCents, 10050);
  const underMaxBill = `${SPLIT_LIMITS.maxBill - 1}.99`;
  assert.equal(parse({ bill: '0.01' }).values.billCents, 1);
  assert.equal(parse({ bill: String(SPLIT_LIMITS.maxBill) }).values.billCents, SPLIT_LIMITS.maxBillCents);
  assert.equal(parse({ bill: underMaxBill }).values.billCents, SPLIT_LIMITS.maxBillCents - 1);
  for (const value of ['', '   ', '0', '0.00', '-5', '-0.01', '1.234', 'abc', 'Infinity', 'NaN', '1e3', '+5', '1,000', '.50', '100.', overBill, '999999999999', '9'.repeat(40)]) {
    const parsed = parse({ bill: value });
    assert.equal(parsed.ok, false, `bill ${JSON.stringify(value)}`);
    assert.match(parsed.errors.bill, /bill/i, `bill ${JSON.stringify(value)}`);
    assert.equal(parsed.errors.taxRate, undefined);
    assert.equal(parsed.errors.tipRate, undefined);
  }

  assert.equal(parse({ taxRate: '0' }).values.taxUnits, 0);
  assert.equal(parse({ taxRate: '100' }).values.taxUnits, 1000000);
  assert.equal(parse({ taxRate: '100.0000' }).values.taxUnits, 1000000);
  assert.equal(parse({ taxRate: '8.25' }).values.taxUnits, 82500);
  assert.equal(parse({ taxRate: '0.0001' }).values.taxUnits, 1);
  assert.equal(parse({ taxRate: '0005.5' }).values.taxUnits, 55000);
  assert.equal(parse({ tipRate: '100' }).values.tipUnits, 1000000);
  for (const value of ['', '   ', '-1', '-0.0001', '100.0001', '101', '5.12345', 'abc', 'Infinity', 'NaN', '5%', '1e2', '+5', '1,0', '9'.repeat(30)]) {
    const tax = parse({ taxRate: value });
    assert.equal(tax.ok, false, `tax ${JSON.stringify(value)}`);
    assert.match(tax.errors.taxRate, /tax rate/i, `tax ${JSON.stringify(value)}`);
    assert.equal(tax.errors.tipRate, undefined);
    const tip = parse({ tipRate: value });
    assert.equal(tip.ok, false, `tip ${JSON.stringify(value)}`);
    assert.match(tip.errors.tipRate, /tip rate/i, `tip ${JSON.stringify(value)}`);
    assert.equal(tip.errors.taxRate, undefined);
  }

  const weights = (weight) => parse({ participants: [{ name: 'Ada', weight: '1' }, { name: 'Ben', weight }] });
  assert.equal(weights('1').values.participants[1].weight, 1);
  assert.equal(weights('100000').values.participants[1].weight, 100000);
  assert.equal(weights('00000100000').values.participants[1].weight, 100000);
  assert.equal(weights('007').values.participants[1].weight, 7);
  for (const value of ['', '   ', '0', '00', '000000', '-1', '-100', '1.5', 'abc', '100001', '999999', '1e2', '+2', '9'.repeat(20), '٥']) {
    const parsed = weights(value);
    assert.equal(parsed.ok, false, `weight ${JSON.stringify(value)}`);
    assert.ok(parsed.errors.participants[1].weight, `weight ${JSON.stringify(value)}`);
    assert.equal(parsed.errors.participants[0], undefined);
    assert.match(parsed.error, /Participant 2:/);
    assert.equal(parsed.errors.bill, undefined);
  }

  const named = (name) => parse({ participants: [{ name, weight: '1' }, { name: 'Ben', weight: '2' }] });
  const eighty = 'A'.repeat(80);
  assert.equal(named(eighty).values.participants[0].name, eighty);
  assert.match(named('A'.repeat(81)).errors.participants[0].name, /80 characters/);
  assert.equal(named('   Ada   ').values.participants[0].name, 'Ada');
  assert.equal(named('').values.participants[0].name, 'Person 1');
  assert.equal(named('   ').values.participants[0].name, 'Person 1');
  assert.equal(named('Ada\nSecond line').values.participants[0].name, 'Ada Second line');
  assert.equal(named('Zoë\r\n李\t😀').values.participants[0].name, 'Zoë 李 😀');
  assert.equal(named('A\u0000B\u0085C\u2028D\u2029E').values.participants[0].name, 'A B C D E');
  assert.equal(parse({ participants: [{ name: 'Ada', weight: '1' }, { name: '  ', weight: '2' }] }).values.participants[1].name, 'Person 2');

  assert.match(parse({ participants: people(['Ada', 1]) }).errors.participantsList, /between 2 and 12 participants/);
  assert.match(parse({ participants: Array.from({ length: 13 }, (_, index) => ({ name: `P${index}`, weight: '1' })) }).errors.participantsList, /between 2 and 12 participants/);
  assert.match(parse({ participants: 'nope' }).errors.participantsList, /between 2 and 12 participants/);
  const missing = parseInputs(null);
  assert.equal(missing.ok, false);
  assert.deepEqual(Object.keys(missing.errors).sort(), ['bill', 'participantsList', 'taxRate', 'tipRate']);
  assert.match(missing.error, /Enter a bill amount/);
  assert.match(missing.error, /Enter the tax rate/);
  assert.match(missing.error, /Enter the tip rate/);
  assert.match(missing.error, /between 2 and 12 participants/);

  const sparse = parse({ participants: [null, { name: 'Bo', weight: '2' }] });
  assert.equal(sparse.ok, false);
  assert.ok(sparse.errors.participants[0].weight);
  assert.equal(sparse.errors.participants[0].name, undefined);

  const combined = parse({ bill: '0', taxRate: '-1', tipRate: '101', participants: [{ name: 'A', weight: '0' }, { name: 'B', weight: '1' }, { name: 'C', weight: '1' }] });
  assert.equal(combined.ok, false);
  assert.deepEqual(Object.keys(combined.errors).sort(), ['bill', 'participants', 'taxRate', 'tipRate']);
  assert.match(combined.error, /Bill must be greater than 0/);
  assert.match(combined.error, /Tax rate must be between 0 and 100/);
  assert.match(combined.error, /Tip rate must be between 0 and 100/);
  assert.match(combined.error, /Participant 1: Weight must be at least 1/);

  const trimmed = parse({ participants: [{ name: ' Ada ', weight: '3' }, { name: '', weight: '2' }] });
  assert.equal(trimmed.ok, true, trimmed.error);
  assert.deepEqual(trimmed.values, {
    billCents: 10000,
    taxUnits: 100000,
    tipUnits: 150000,
    participants: [{ name: 'Ada', weight: 3 }, { name: 'Person 2', weight: 2 }],
  });
  assert.equal(SPLIT_LIMITS.minParticipants, 2);
  assert.equal(SPLIT_LIMITS.maxParticipants, 12);
  assert.equal(SPLIT_LIMITS.maxBillCents, 100000000000);
  assert.equal(SPLIT_LIMITS.maxWeight, 100000);
});

test('exports CSV with safe quoting and a plain-text ledger with reconciliation', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('1.00'), '1.00');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('two\nlines'), '"two\nlines"');
  assert.equal(csvCell('carriage\rreturn'), '"carriage\rreturn"');
  assert.equal(csvCell(',"'), '","""');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');

  const example = compute(SPLIT_EXAMPLE);
  assert.equal(
    makeCsv(example),
    'participant,weight,percent_of_total,amount\r\nAda,3,37.50,110.93\r\nBen,2,25.00,73.95\r\nCy,2,25.00,73.95\r\nDee,1,12.50,36.97\r\nTotal,8,100.00,295.80\r\n',
  );

  const tricky = compute({
    bill: '240.00',
    taxRate: '8.25',
    tipRate: '15',
    participants: [
      { name: 'Ada', weight: '3' },
      { name: 'Ben, Jr.', weight: '2' },
      { name: 'Cy "C.J."\nThird', weight: '2' },
      { name: 'Dee', weight: '1' },
    ],
  });
  assert.equal(
    makeCsv(tricky),
    'participant,weight,percent_of_total,amount\r\nAda,3,37.50,110.93\r\n"Ben, Jr.",2,25.00,73.95\r\n"Cy ""C.J."" Third",2,25.00,73.95\r\nDee,1,12.50,36.97\r\nTotal,8,100.00,295.80\r\n',
  );
  assert.ok(makeCsv(tricky).endsWith('\r\n'));
  const formulaName = compute({
    bill: '240.00',
    taxRate: '8.25',
    tipRate: '15',
    participants: SPLIT_EXAMPLE.participants.map((person, index) => index === 0 ? { ...person, name: '=Ada' } : person),
  });
  assert.ok(makeCsv(formulaName).includes("'=Ada,3,37.50,110.93\r\n"));
  for (const name of ['=Ada', '+Ada', '-Ada', '@Ada', ' \t=SUM(1,1)', '\u0000@Ada', '\u0085=Ada', '\u00A0+Ada']) {
    const withFormulaName = {
      ...example,
      participants: example.participants.map((person, index) => index === 0 ? { ...person, name } : person),
    };
    assert.ok(makeCsv(withFormulaName).includes(`${csvCell(`'${name}`)},3,37.50,110.93\r\n`), `CSV-safe name ${JSON.stringify(name)}`);
  }
  assert.equal(makeCsv(null), '');
  assert.equal(makeCsv({}), '');

  const text = makeText(example);
  const lines = text.split('\n');
  assert.equal(lines[0], 'Split Ledger');
  assert.ok(lines.includes('Bill: 240.00'));
  assert.ok(lines.includes('Tax (8.25% of the pre-tax bill): 19.80'));
  assert.ok(lines.includes('Tip (15% of the pre-tax bill): 36.00'));
  assert.ok(lines.includes('Total: 295.80'));
  assert.ok(lines.includes('People: 4'));
  assert.ok(text.includes('Ada') && text.includes('110.93') && text.includes('37.50%'));
  assert.ok(text.includes('Total       8   100.00%      295.80') || /Total\s+8\s+100\.00%\s+295\.80/.test(text));
  assert.equal(text.endsWith(`${describeReconciliation(example)}\n`), true);
  assert.equal(text.endsWith('\n\n'), false);

  const trickyText = makeText(tricky);
  assert.ok(trickyText.includes('Ben, Jr.'));
  assert.ok(trickyText.includes('Cy "C.J." Third'));
  assert.equal(makeText(null), '');
  assert.equal(makeText({}), '');
});

test('keeps the total invariant across randomized bills, rates and weights', () => {
  let seed = 0x5eed1234;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  let checked = 0;
  for (let iteration = 0; iteration < 600; iteration += 1) {
    const shape = iteration % 4;
    let billCents;
    if (shape === 0) billCents = 1 + (next() % 200);
    else if (shape === 1) billCents = 1 + (next() % 100000);
    else if (shape === 2) billCents = (next() % 1000000000) * 100 + (next() % 100) || 1;
    else billCents = (next() % 500) * 100 + (next() % 100) || 1;
    if (billCents > SPLIT_LIMITS.maxBillCents) billCents = SPLIT_LIMITS.maxBillCents;

    const taxUnits = next() % 5 === 0 ? 0 : next() % 1000001;
    const tipUnits = next() % 5 === 0 ? 0 : next() % 1000001;
    const count = 2 + (next() % 11);
    const equalWeights = next() % 4 === 0;
    const sharedWeight = 1 + (next() % 7);
    const mixed = next() % 3 === 0;
    const participants = Array.from({ length: count }, (_, index) => {
      const weight = equalWeights ? sharedWeight : 1 + (next() % 100000);
      let name = `P${index + 1}`;
      if (mixed && next() % 3 === 0) name = '';
      if (mixed && next() % 7 === 0) name = 'P1';
      return { name, weight: String(weight) };
    });

    const raw = {
      bill: `${Math.floor(billCents / 100)}.${String(billCents % 100).padStart(2, '0')}`,
      taxRate: formatRateUnits(taxUnits),
      tipRate: formatRateUnits(tipUnits),
      participants,
    };
    const parsed = parseInputs(raw);
    assert.equal(parsed.ok, true, `iteration ${iteration}: ${parsed.error}`);
    assert.equal(parsed.values.billCents, billCents);
    assert.equal(parsed.values.taxUnits, taxUnits);
    assert.equal(parsed.values.tipUnits, tipUnits);

    const result = computeSplit(parsed.values);
    assertIntegrity(result);
    const bill = BigInt(billCents);
    assert.equal(result.taxCents, Number(roundHalfUpBig(bill * BigInt(taxUnits), 1000000n)));
    assert.equal(result.tipCents, Number(roundHalfUpBig(bill * BigInt(tipUnits), 1000000n)));
    assert.equal(result.sumSharesCents, result.totalCents);
    assert.equal(result.participants.reduce((sum, person) => sum + person.shareCents, 0), billCents + result.taxCents + result.tipCents);
    checked += 1;
  }
  assert.equal(checked, 600);
});
