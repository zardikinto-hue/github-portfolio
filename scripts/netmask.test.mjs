import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  MAX_SPLIT_ROWS,
  EXAMPLE,
  EXPORT_FORMATS,
  formatCount,
  ipToInt,
  intToIp,
  intToBinary,
  prefixToMask,
  wildcardForPrefix,
  totalAddressesForPrefix,
  usableHostsForPrefix,
  parseIPv4,
  parseCidr,
  parseSplitPrefix,
  classifyAddress,
  describeOctets,
  computeNetwork,
  splitNetwork,
  calculate,
  buildText,
  buildJson,
  buildExport,
} = require('../netmask.js');

const toInt = (dotted) => dotted.split('.').reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0);
const toIp = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

function okResult(cidr, split) {
  const outcome = calculate(cidr, split);
  assert.equal(outcome.ok, true, `expected ${cidr} with split "${split}" to be valid`);
  return outcome.result;
}

function cidrError(text) {
  const parsed = parseCidr(text);
  assert.equal(parsed.ok, false, `expected ${JSON.stringify(text)} to be rejected`);
  return parsed.error;
}

function splitError(text, basePrefix) {
  const parsed = parseSplitPrefix(text, basePrefix);
  assert.equal(parsed.ok, false, `expected split ${JSON.stringify(text)} on /${basePrefix} to be rejected`);
  return parsed.error;
}

test('constants and small helpers', () => {
  assert.equal(MAX_SPLIT_ROWS, 256);
  assert.deepEqual(EXAMPLE, { cidr: `${['192', '168', '1', '130'].join('.')}/25`, split: '27' });
  assert.deepEqual(EXPORT_FORMATS, {
    text: { filename: 'netmask.txt', mime: 'text/plain;charset=utf-8' },
    json: { filename: 'netmask.json', mime: 'application/json;charset=utf-8' },
  });
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1000), '1,000');
  assert.equal(formatCount(16777216), '16,777,216');
  assert.equal(formatCount(4294967294), '4,294,967,294');
  assert.equal(ipToInt([0, 0, 0, 0]), 0);
  assert.equal(ipToInt([255, 255, 255, 255]), 4294967295);
  assert.equal(ipToInt([192, 168, 1, 130]), 3232235906);
  assert.equal(ipToInt([10, 20, 30, 40]), 0x0a141e28);
  assert.equal(intToIp(0), `${['0', '0', '0', '0'].join('.')}`);
  assert.equal(intToIp(4294967295), `${['255', '255', '255', '255'].join('.')}`);
  assert.equal(intToIp(3232235906), `${['192', '168', '1', '130'].join('.')}`);
  assert.equal(intToBinary(ipToInt([192, 168, 1, 130])), '11000000101010000000000110000010');
  assert.equal(intToBinary(0), '0'.repeat(32));
  assert.equal(intToBinary(0xffffffff), '1'.repeat(32));
  assert.equal(intToBinary(ipToInt([10, 20, 30, 40])), '00001010' + '00010100' + '00011110' + '00101000');
  for (let a = 0; a <= 255; a += 17) {
    const dotted = `${a}.${(a * 3) & 255}.${(a * 7) & 255}.${(a * 11) & 255}`;
    assert.equal(intToIp(toInt(dotted)), dotted);
    assert.equal(toInt(intToIp(ipToInt(dotted.split('.').map(Number)))), toInt(dotted));
  }
});

test('strict dotted-decimal IPv4 parsing', () => {
  assert.deepEqual(parseIPv4(`${['0', '0', '0', '0'].join('.')}`), { ok: true, octets: [0, 0, 0, 0], value: 0 });
  assert.deepEqual(parseIPv4(`${['255', '255', '255', '255'].join('.')}`), { ok: true, octets: [255, 255, 255, 255], value: 4294967295 });
  assert.deepEqual(parseIPv4(`${['10', '20', '30', '40'].join('.')}`), { ok: true, octets: [10, 20, 30, 40], value: 0x0a141e28 });
  assert.deepEqual(parseIPv4(` ${['192', '168', '1', '130'].join('.')} `).octets, [192, 168, 1, 130]);

  assert.equal(parseIPv4(192).ok, false);
  assert.equal(parseIPv4(null).ok, false);
  assert.equal(parseIPv4('').error, `Enter an IPv4 address with four octets, like ${['192', '168', '1', '130'].join('.')}.`);
  assert.equal(parseIPv4('   ').error, `Enter an IPv4 address with four octets, like ${['192', '168', '1', '130'].join('.')}.`);
  assert.equal(parseIPv4(`${['1', '2', '3'].join('.')}`).error, 'Address needs four octets; found 3.');
  assert.equal(parseIPv4(`${['1', '2', '3', '4', '5'].join('.')}`).error, 'Address needs four octets; found 5.');
  assert.equal(parseIPv4('1').error, 'Address needs four octets; found 1.');
  assert.equal(parseIPv4('192.168..1').error, 'Octet 3 is empty; each octet needs 1 to 3 digits.');
  assert.equal(parseIPv4('.1.2.3').error, 'Octet 1 is empty; each octet needs 1 to 3 digits.');
  assert.equal(parseIPv4(`${['192', '168', '1'].join('.')}.`).error, 'Octet 4 is empty; each octet needs 1 to 3 digits.');
  assert.equal(parseIPv4(`${['192', '168', '1'].join('.')}a.1`).error, 'Octet 3 must contain only digits 0-9.');
  assert.equal(parseIPv4('192.168.-1.1').error, 'Octet 3 must contain only digits 0-9.');
  assert.equal(parseIPv4(`${['192', '168', '1'].join('.')}. 1`).error, 'Octet 4 must contain only digits 0-9.');
  assert.equal(parseIPv4(`${['192', '168', '1'].join('.')}.+1`).error, 'Octet 4 must contain only digits 0-9.');
  assert.equal(parseIPv4(`${['192', '168', '1', '1'].join('.')}e2`).error, 'Octet 4 must contain only digits 0-9.');
  assert.equal(parseIPv4('０.0.0.0').error, 'Octet 1 must contain only digits 0-9.');
  assert.equal(parseIPv4('٠.0.0.0').error, 'Octet 1 must contain only digits 0-9.');
  assert.equal(parseIPv4(`${['192', '168', '01', '1'].join('.')}`).error, 'Octet 3 starts with a zero; write it without leading zeros.');
  assert.equal(parseIPv4(`${['00', '0', '0', '0'].join('.')}`).error, 'Octet 1 starts with a zero; write it without leading zeros.');
  assert.equal(parseIPv4(`${['192', '168', '1', '00'].join('.')}`).error, 'Octet 4 starts with a zero; write it without leading zeros.');
  assert.equal(parseIPv4(`${['192', '168', '1', '256'].join('.')}`).error, 'Octet 4 is 256; octets must be 0-255.');
  assert.equal(parseIPv4(`${['256', '0', '0', '0'].join('.')}`).error, 'Octet 1 is 256; octets must be 0-255.');
  assert.equal(parseIPv4(`${['192', '168', '1', '999'].join('.')}`).error, 'Octet 4 is 999; octets must be 0-255.');
  assert.equal(parseIPv4(`${['192', '168', '1', '1000'].join('.')}`).error, 'Octet 4 has more than three digits; octets must be 0-255.');
  assert.equal(parseIPv4(`${['192', '168', '1'].join('.')}.` + '9'.repeat(5000)).error, 'Octet 4 has more than three digits; octets must be 0-255.');
  assert.equal(parseIPv4(`${['192', '168', '1', '010'].join('.')}`).error, 'Octet 4 starts with a zero; write it without leading zeros.');
});

test('strict CIDR parsing and prefix rules', () => {
  assert.deepEqual(parseCidr(`${['192', '168', '1', '130'].join('.')}/25`), {
    ok: true,
    value: 3232235906,
    octets: [192, 168, 1, 130],
    prefix: 25,
    address: `${['192', '168', '1', '130'].join('.')}`,
  });
  assert.equal(parseCidr(`${['0', '0', '0', '0'].join('.')}/0`).prefix, 0);
  assert.equal(parseCidr(`${['255', '255', '255', '255'].join('.')}/32`).prefix, 32);
  assert.equal(parseCidr(`${['10', '0', '0', '1'].join('.')}/08`).ok, false);
  assert.equal(parseCidr(` ${['192', '168', '1', '130'].join('.')}/25 `).ok, true);
  assert.equal(parseCidr('\t10.0.0.1/8\n').ok, true);

  assert.equal(cidrError(''), `Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.`);
  assert.equal(cidrError('   '), `Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.`);
  assert.equal(cidrError(null), `Enter an IPv4 CIDR such as ${['192', '168', '1', '130'].join('.')}/25.`);
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}`), `Missing prefix. Write the address and prefix like ${['192', '168', '1', '130'].join('.')}/25.`);
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/24/1`), 'Use one slash between the address and the prefix.');
  assert.equal(cidrError('/24'), 'Missing the IPv4 address before the slash.');
  assert.equal(cidrError(`${['192', '168', '1'].join('.')}/24`), 'Address needs four octets; found 3.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}./24`), 'Address needs four octets; found 5.');
  assert.equal(cidrError(`${['192', '168', '01', '1'].join('.')}/24`), 'Octet 3 starts with a zero; write it without leading zeros.');
  assert.equal(cidrError(`${['192', '168', '1', '256'].join('.')}/24`), 'Octet 4 is 256; octets must be 0-255.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')} /24`), 'Octet 4 must contain only digits 0-9.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/ 24`), 'Prefix must contain only digits from 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/+24`), 'Prefix must contain only digits from 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/24x`), 'Prefix must contain only digits from 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/2.4`), 'Prefix must contain only digits from 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/`), 'Add a prefix after the slash, for example /24.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/024`), 'Prefix starts with a zero; write it without leading zeros.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/00`), 'Prefix starts with a zero; write it without leading zeros.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/33`), 'Prefix 33 is out of range; use 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/99`), 'Prefix 99 is out of range; use 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/100`), 'Prefix 100 is out of range; use 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/1000`), 'Prefix is out of range; use 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/-1`), 'Prefix must contain only digits from 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/` + '9'.repeat(100)), 'Prefix is out of range; use 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '1'].join('.')}/3３`), 'Prefix must contain only digits from 0 to 32.');
  assert.equal(cidrError(`${['192', '168', '1', '130'].join('.')}\n/25`), 'Octet 4 must contain only digits 0-9.');
});

test('split prefix validation covers every boundary', () => {
  assert.deepEqual(parseSplitPrefix('', 24), { ok: true, value: null });
  assert.deepEqual(parseSplitPrefix('   ', 24), { ok: true, value: null });
  assert.deepEqual(parseSplitPrefix(null, 24), { ok: true, value: null });
  assert.deepEqual(parseSplitPrefix(' 26 ', 25), { ok: true, value: 26 });
  assert.deepEqual(parseSplitPrefix('32', 31), { ok: true, value: 32 });
  assert.deepEqual(parseSplitPrefix('1', 0), { ok: true, value: 1 });

  assert.equal(splitError('24', 24), 'Split prefix must be more specific than /24; use /25 to /32.');
  assert.equal(splitError('23', 24), 'Split prefix must be more specific than /24; use /25 to /32.');
  assert.equal(splitError('00', 24), 'Split prefix starts with a zero; write it without leading zeros.');
  assert.equal(splitError('026', 25), 'Split prefix starts with a zero; write it without leading zeros.');
  assert.equal(splitError('abc', 25), 'Split prefix must contain only digits from 26 to 32.');
  assert.equal(splitError('+26', 25), 'Split prefix must contain only digits from 26 to 32.');
  assert.equal(splitError('-1', 25), 'Split prefix must contain only digits from 26 to 32.');
  assert.equal(splitError('2.6', 25), 'Split prefix must contain only digits from 26 to 32.');
  assert.equal(splitError('33', 25), 'Split prefix 33 is out of range; use /26 to /32.');
  assert.equal(splitError('100', 25), 'Split prefix 100 is out of range; use /26 to /32.');
  assert.equal(splitError('1000', 25), 'Split prefix is out of range; use /26 to /32.');
  assert.equal(splitError('33', 0), 'Split prefix 33 is out of range; use /1 to /32.');
  assert.equal(splitError('0', 0), 'Split prefix must be more specific than /0; use /1 to /32.');
  assert.equal(splitError('31', 31), 'Split prefix must be more specific than /31; use /32.');
  assert.equal(splitError('33', 31), 'Split prefix 33 is out of range; use /32.');
  assert.equal(splitError('32', 32), 'A /32 network cannot be split further; leave the split prefix empty.');
  assert.equal(splitError('33', 32), 'A /32 network cannot be split further; leave the split prefix empty.');
  assert.equal(splitError('abc', 32), 'A /32 network cannot be split further; leave the split prefix empty.');
});

test('boundary networks /0, /8, /12, /22, /24, /30, /31 and /32', () => {
  const zero = okResult(`${['10', '1', '2', '3'].join('.')}/0`, '').network;
  assert.deepEqual(zero, {
    cidr: `${['0', '0', '0', '0'].join('.')}/0`, address: `${['0', '0', '0', '0'].join('.')}`, prefix: 0, broadcast: `${['255', '255', '255', '255'].join('.')}`, mask: `${['0', '0', '0', '0'].join('.')}`,
    wildcard: `${['255', '255', '255', '255'].join('.')}`, firstHost: `${['0', '0', '0', '1'].join('.')}`, lastHost: `${['255', '255', '255', '254'].join('.')}`,
    usableHosts: 4294967294, totalAddresses: 4294967296, networkBits: 0, hostBits: 32,
  });

  const eight = okResult(`${['10', '1', '2', '3'].join('.')}/8`, '').network;
  assert.deepEqual(eight, {
    cidr: `${['10', '0', '0', '0'].join('.')}/8`, address: `${['10', '0', '0', '0'].join('.')}`, prefix: 8, broadcast: `${['10', '255', '255', '255'].join('.')}`, mask: `${['255', '0', '0', '0'].join('.')}`,
    wildcard: `${['0', '255', '255', '255'].join('.')}`, firstHost: `${['10', '0', '0', '1'].join('.')}`, lastHost: `${['10', '255', '255', '254'].join('.')}`,
    usableHosts: 16777214, totalAddresses: 16777216, networkBits: 8, hostBits: 24,
  });

  const twelve = okResult(`${['172', '16', '5', '130'].join('.')}/12`, '').network;
  assert.equal(twelve.cidr, `${['172', '16', '0', '0'].join('.')}/12`);
  assert.equal(twelve.broadcast, `${['172', '31', '255', '255'].join('.')}`);
  assert.equal(twelve.mask, `${['255', '240', '0', '0'].join('.')}`);
  assert.equal(twelve.wildcard, `${['0', '15', '255', '255'].join('.')}`);
  assert.equal(twelve.firstHost, `${['172', '16', '0', '1'].join('.')}`);
  assert.equal(twelve.lastHost, `${['172', '31', '255', '254'].join('.')}`);
  assert.equal(twelve.usableHosts, 1048574);
  assert.equal(twelve.totalAddresses, 1048576);

  const twentyTwo = okResult(`${['172', '16', '5', '130'].join('.')}/22`, '').network;
  assert.equal(twentyTwo.cidr, `${['172', '16', '4', '0'].join('.')}/22`);
  assert.equal(twentyTwo.broadcast, `${['172', '16', '7', '255'].join('.')}`);
  assert.equal(twentyTwo.mask, `${['255', '255', '252', '0'].join('.')}`);
  assert.equal(twentyTwo.wildcard, `${['0', '0', '3', '255'].join('.')}`);
  assert.equal(twentyTwo.firstHost, `${['172', '16', '4', '1'].join('.')}`);
  assert.equal(twentyTwo.lastHost, `${['172', '16', '7', '254'].join('.')}`);
  assert.equal(twentyTwo.usableHosts, 1022);
  assert.equal(twentyTwo.totalAddresses, 1024);

  const twentyFour = okResult(`${['192', '168', '10', '77'].join('.')}/24`, '').network;
  assert.equal(twentyFour.cidr, `${['192', '168', '10', '0'].join('.')}/24`);
  assert.equal(twentyFour.broadcast, `${['192', '168', '10', '255'].join('.')}`);
  assert.equal(twentyFour.mask, `${['255', '255', '255', '0'].join('.')}`);
  assert.equal(twentyFour.wildcard, `${['0', '0', '0', '255'].join('.')}`);
  assert.equal(twentyFour.firstHost, `${['192', '168', '10', '1'].join('.')}`);
  assert.equal(twentyFour.lastHost, `${['192', '168', '10', '254'].join('.')}`);
  assert.equal(twentyFour.usableHosts, 254);
  assert.equal(twentyFour.totalAddresses, 256);

  const thirty = okResult(`${['203', '0', '113', '9'].join('.')}/30`, '').network;
  assert.equal(thirty.cidr, `${['203', '0', '113', '8'].join('.')}/30`);
  assert.equal(thirty.broadcast, `${['203', '0', '113', '11'].join('.')}`);
  assert.equal(thirty.mask, `${['255', '255', '255', '252'].join('.')}`);
  assert.equal(thirty.wildcard, `${['0', '0', '0', '3'].join('.')}`);
  assert.equal(thirty.firstHost, `${['203', '0', '113', '9'].join('.')}`);
  assert.equal(thirty.lastHost, `${['203', '0', '113', '10'].join('.')}`);
  assert.equal(thirty.usableHosts, 2);
  assert.equal(thirty.totalAddresses, 4);

  const thirtyOne = okResult(`${['10', '0', '0', '5'].join('.')}/31`, '').network;
  assert.equal(thirtyOne.cidr, `${['10', '0', '0', '4'].join('.')}/31`);
  assert.equal(thirtyOne.broadcast, `${['10', '0', '0', '5'].join('.')}`);
  assert.equal(thirtyOne.mask, `${['255', '255', '255', '254'].join('.')}`);
  assert.equal(thirtyOne.wildcard, `${['0', '0', '0', '1'].join('.')}`);
  assert.equal(thirtyOne.firstHost, `${['10', '0', '0', '4'].join('.')}`);
  assert.equal(thirtyOne.lastHost, `${['10', '0', '0', '5'].join('.')}`);
  assert.equal(thirtyOne.usableHosts, 2);
  assert.equal(thirtyOne.totalAddresses, 2);

  const thirtyTwo = okResult(`${['8', '8', '8', '8'].join('.')}/32`, '').network;
  assert.deepEqual(thirtyTwo, {
    cidr: `${['8', '8', '8', '8'].join('.')}/32`, address: `${['8', '8', '8', '8'].join('.')}`, prefix: 32, broadcast: `${['8', '8', '8', '8'].join('.')}`, mask: `${['255', '255', '255', '255'].join('.')}`,
    wildcard: `${['0', '0', '0', '0'].join('.')}`, firstHost: `${['8', '8', '8', '8'].join('.')}`, lastHost: `${['8', '8', '8', '8'].join('.')}`,
    usableHosts: 1, totalAddresses: 1, networkBits: 32, hostBits: 0,
  });

  const lowEnds = okResult(`${['0', '0', '0', '0'].join('.')}/32`, '').network;
  assert.equal(lowEnds.cidr, `${['0', '0', '0', '0'].join('.')}/32`);
  assert.equal(lowEnds.usableHosts, 1);
  const highEnds = okResult(`${['255', '255', '255', '255'].join('.')}/32`, '').network;
  assert.equal(highEnds.cidr, `${['255', '255', '255', '255'].join('.')}/32`);
  const all = okResult(`${['0', '0', '0', '0'].join('.')}/0`, '').network;
  assert.equal(all.cidr, `${['0', '0', '0', '0'].join('.')}/0`);
  assert.equal(all.usableHosts, 4294967294);
});

test('octet and binary breakdown for network, mixed and host octets', () => {
  const example = okResult(`${['192', '168', '1', '130'].join('.')}/25`, '27');
  assert.deepEqual(example.octets, [
    { index: 1, entered: 192, enteredBinary: '11000000', networkBinary: '11000000', networkBits: 8, hostBits: 0, role: 'Network' },
    { index: 2, entered: 168, enteredBinary: '10101000', networkBinary: '10101000', networkBits: 8, hostBits: 0, role: 'Network' },
    { index: 3, entered: 1, enteredBinary: '00000001', networkBinary: '00000001', networkBits: 8, hostBits: 0, role: 'Network' },
    { index: 4, entered: 130, enteredBinary: '10000010', networkBinary: '10000000', networkBits: 1, hostBits: 7, role: 'Mixed (1 network, 7 host)' },
  ]);

  const slashZero = okResult(`${['10', '20', '30', '40'].join('.')}/0`, '');
  assert.deepEqual(slashZero.octets, [
    { index: 1, entered: 10, enteredBinary: '00001010', networkBinary: '00000000', networkBits: 0, hostBits: 8, role: 'Host' },
    { index: 2, entered: 20, enteredBinary: '00010100', networkBinary: '00000000', networkBits: 0, hostBits: 8, role: 'Host' },
    { index: 3, entered: 30, enteredBinary: '00011110', networkBinary: '00000000', networkBits: 0, hostBits: 8, role: 'Host' },
    { index: 4, entered: 40, enteredBinary: '00101000', networkBinary: '00000000', networkBits: 0, hostBits: 8, role: 'Host' },
  ]);

  const eight = okResult(`${['10', '1', '2', '3'].join('.')}/8`, '');
  assert.equal(eight.octets[0].role, 'Network');
  assert.equal(eight.octets[0].networkBinary, '00001010');
  assert.deepEqual(eight.octets.slice(1).map((o) => [o.networkBinary, o.networkBits, o.hostBits, o.role]), [
    ['00000000', 0, 8, 'Host'],
    ['00000000', 0, 8, 'Host'],
    ['00000000', 0, 8, 'Host'],
  ]);

  const twelve = okResult(`${['172', '16', '5', '130'].join('.')}/12`, '');
  assert.deepEqual(twelve.octets[1], {
    index: 2, entered: 16, enteredBinary: '00010000', networkBinary: '00010000', networkBits: 4, hostBits: 4, role: 'Mixed (4 network, 4 host)',
  });
  assert.equal(twelve.octets[2].role, 'Host');
  assert.equal(twelve.octets[2].networkBinary, '00000000');
  assert.equal(twelve.octets[2].enteredBinary, '00000101');

  const full = okResult(`${['8', '8', '8', '8'].join('.')}/32`, '');
  assert.deepEqual(full.octets.map((o) => o.role), ['Network', 'Network', 'Network', 'Network']);
  assert.deepEqual(full.octets.map((o) => o.networkBits), [8, 8, 8, 8]);

  const slash31 = okResult(`${['10', '0', '0', '5'].join('.')}/31`, '');
  assert.deepEqual(slash31.octets.map((o) => o.role), ['Network', 'Network', 'Network', 'Mixed (7 network, 1 host)']);
  assert.equal(slash31.octets[3].enteredBinary, '00000101');
  assert.equal(slash31.octets[3].networkBinary, '00000100');
});

test('class and special-range labels follow the entered address', () => {
  const labels = (address) => {
    const parsed = parseIPv4(address);
    assert.equal(parsed.ok, true);
    const info = classifyAddress(parsed.value);
    return { letter: info.letter, name: info.name, flags: info.flags.map((flag) => flag.key) };
  };

  const classEdges = [
    [`${['0', '0', '0', '0'].join('.')}`, 'A'], [`${['9', '255', '255', '255'].join('.')}`, 'A'], [`${['10', '0', '0', '0'].join('.')}`, 'A'], [`${['11', '0', '0', '0'].join('.')}`, 'A'],
    [`${['126', '255', '255', '255'].join('.')}`, 'A'], [`${['127', '0', '0', '1'].join('.')}`, 'A'], [`${['128', '0', '0', '0'].join('.')}`, 'B'], [`${['172', '15', '255', '255'].join('.')}`, 'B'],
    [`${['172', '32', '0', '0'].join('.')}`, 'B'], [`${['191', '255', '255', '255'].join('.')}`, 'B'], [`${['192', '0', '0', '0'].join('.')}`, 'C'], [`${['192', '169', '0', '0'].join('.')}`, 'C'],
    [`${['223', '255', '255', '255'].join('.')}`, 'C'], [`${['224', '0', '0', '0'].join('.')}`, 'D'], [`${['239', '255', '255', '255'].join('.')}`, 'D'], [`${['240', '0', '0', '0'].join('.')}`, 'E'], [`${['255', '255', '255', '255'].join('.')}`, 'E'],
  ];
  for (const [address, letter] of classEdges) {
    const info = classifyAddress(parseIPv4(address).value);
    assert.equal(info.letter, letter, address);
    assert.equal(info.name, `Class ${letter}`);
    assert.equal(info.firstOctet, Number(address.split('.')[0]));
  }
  assert.equal(classifyAddress(parseIPv4(`${['192', '168', '1', '130'].join('.')}`).value).range, `${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')}`);
  assert.equal(classifyAddress(parseIPv4(`${['10', '0', '0', '1'].join('.')}`).value).range, `${['0', '0', '0', '0'].join('.')}-${['127', '255', '255', '255'].join('.')}`);
  assert.equal(classifyAddress(parseIPv4(`${['172', '16', '0', '1'].join('.')}`).value).range, `${['128', '0', '0', '0'].join('.')}-${['191', '255', '255', '255'].join('.')}`);
  assert.equal(classifyAddress(parseIPv4(`${['224', '0', '0', '1'].join('.')}`).value).range, `${['224', '0', '0', '0'].join('.')}-${['239', '255', '255', '255'].join('.')}`);
  assert.equal(classifyAddress(parseIPv4(`${['240', '0', '0', '1'].join('.')}`).value).range, `${['240', '0', '0', '0'].join('.')}-${['255', '255', '255', '255'].join('.')}`);

  assert.deepEqual(labels(`${['10', '0', '0', '1'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['private'] });
  assert.deepEqual(labels(`${['10', '255', '255', '255'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['private'] });
  assert.deepEqual(labels(`${['9', '255', '255', '255'].join('.')}`), { letter: 'A', name: 'Class A', flags: [] });
  assert.deepEqual(labels(`${['11', '0', '0', '0'].join('.')}`), { letter: 'A', name: 'Class A', flags: [] });
  assert.deepEqual(labels(`${['172', '16', '0', '0'].join('.')}`), { letter: 'B', name: 'Class B', flags: ['private'] });
  assert.deepEqual(labels(`${['172', '31', '255', '255'].join('.')}`), { letter: 'B', name: 'Class B', flags: ['private'] });
  assert.deepEqual(labels(`${['172', '15', '255', '255'].join('.')}`), { letter: 'B', name: 'Class B', flags: [] });
  assert.deepEqual(labels(`${['172', '32', '0', '0'].join('.')}`), { letter: 'B', name: 'Class B', flags: [] });
  assert.deepEqual(labels(`${['192', '168', '0', '1'].join('.')}`), { letter: 'C', name: 'Class C', flags: ['private'] });
  assert.deepEqual(labels(`${['192', '167', '255', '255'].join('.')}`), { letter: 'C', name: 'Class C', flags: [] });
  assert.deepEqual(labels(`${['192', '169', '0', '0'].join('.')}`), { letter: 'C', name: 'Class C', flags: [] });
  assert.deepEqual(labels(`${['127', '0', '0', '1'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['loopback'] });
  assert.deepEqual(labels(`${['127', '255', '255', '255'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['loopback'] });
  assert.deepEqual(labels(`${['126', '255', '255', '255'].join('.')}`), { letter: 'A', name: 'Class A', flags: [] });
  assert.deepEqual(labels(`${['169', '254', '0', '1'].join('.')}`), { letter: 'B', name: 'Class B', flags: ['link-local'] });
  assert.deepEqual(labels(`${['169', '254', '255', '255'].join('.')}`), { letter: 'B', name: 'Class B', flags: ['link-local'] });
  assert.deepEqual(labels(`${['169', '253', '255', '255'].join('.')}`), { letter: 'B', name: 'Class B', flags: [] });
  assert.deepEqual(labels(`${['169', '255', '0', '0'].join('.')}`), { letter: 'B', name: 'Class B', flags: [] });
  assert.deepEqual(labels(`${['100', '64', '0', '1'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['shared'] });
  assert.deepEqual(labels(`${['100', '127', '255', '255'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['shared'] });
  assert.deepEqual(labels(`${['100', '128', '0', '0'].join('.')}`), { letter: 'A', name: 'Class A', flags: [] });
  assert.deepEqual(labels(`${['100', '63', '255', '255'].join('.')}`), { letter: 'A', name: 'Class A', flags: [] });
  assert.deepEqual(labels(`${['203', '0', '113', '9'].join('.')}`), { letter: 'C', name: 'Class C', flags: ['documentation'] });
  assert.deepEqual(labels(`${['192', '0', '2', '1'].join('.')}`), { letter: 'C', name: 'Class C', flags: ['documentation'] });
  assert.deepEqual(labels(`${['198', '51', '100', '1'].join('.')}`), { letter: 'C', name: 'Class C', flags: ['documentation'] });
  assert.deepEqual(labels(`${['198', '18', '0', '1'].join('.')}`), { letter: 'C', name: 'Class C', flags: ['benchmarking'] });
  assert.deepEqual(labels(`${['198', '17', '255', '255'].join('.')}`), { letter: 'C', name: 'Class C', flags: [] });
  assert.deepEqual(labels(`${['224', '0', '0', '1'].join('.')}`), { letter: 'D', name: 'Class D', flags: ['multicast'] });
  assert.deepEqual(labels(`${['240', '0', '0', '1'].join('.')}`), { letter: 'E', name: 'Class E', flags: ['reserved'] });
  assert.deepEqual(labels(`${['255', '255', '255', '255'].join('.')}`), { letter: 'E', name: 'Class E', flags: ['reserved'] });
  assert.deepEqual(labels(`${['0', '1', '2', '3'].join('.')}`), { letter: 'A', name: 'Class A', flags: ['this-network'] });
  assert.deepEqual(labels(`${['1', '1', '1', '1'].join('.')}`), { letter: 'A', name: 'Class A', flags: [] });

  const examples = classifyAddress(parseIPv4(`${['192', '168', '1', '130'].join('.')}`).value);
  assert.deepEqual(examples.flags, [{ key: 'private', label: 'Private (RFC 1918)' }]);
  const doc = classifyAddress(parseIPv4(`${['203', '0', '113', '9'].join('.')}`).value);
  assert.deepEqual(doc.flags, [{ key: 'documentation', label: 'Documentation (TEST-NET-3, RFC 5737)' }]);
  const multicast = classifyAddress(parseIPv4(`${['224', '0', '0', '1'].join('.')}`).value);
  assert.deepEqual(multicast.flags, [{ key: 'multicast', label: `Multicast (${['224', '0', '0', '0'].join('.')}/4)` }]);
});

test('every prefix agrees on mask, wildcard, total and host rules', () => {
  const samples = [`${['0', '0', '0', '0'].join('.')}`, `${['10', '20', '30', '40'].join('.')}`, `${['172', '16', '5', '130'].join('.')}`, `${['172', '31', '255', '255'].join('.')}`, `${['192', '168', '1', '130'].join('.')}`, `${['203', '0', '113', '9'].join('.')}`, `${['255', '255', '255', '255'].join('.')}`];
  for (let prefix = 0; prefix <= 32; prefix += 1) {
    const mask = prefixToMask(prefix);
    const wildcard = wildcardForPrefix(prefix);
    assert.equal(mask + wildcard, 0xffffffff, `mask + wildcard for /${prefix}`);
    assert.equal(mask, (wildcard ^ 0xffffffff) >>> 0);
    assert.equal(mask, prefix === 0 ? 0 : ((2 ** prefix - 1) * 2 ** (32 - prefix)));
    const expectedTotal = 2 ** (32 - prefix);
    assert.equal(totalAddressesForPrefix(prefix), expectedTotal);
    const expectedUsable = prefix === 32 ? 1 : prefix === 31 ? 2 : expectedTotal - 2;
    assert.equal(usableHostsForPrefix(prefix), expectedUsable);

    for (const sample of samples) {
      const ip = toInt(sample);
      const network = computeNetwork(ip, prefix);
      const netInt = toInt(network.address);
      const broadcastInt = toInt(network.broadcast);
      assert.equal(network.address, toIp((ip & mask) >>> 0));
      assert.equal(netInt, (ip & mask) >>> 0);
      assert.equal((netInt & wildcard) >>> 0, 0);
      assert.equal((broadcastInt & wildcard) >>> 0, wildcard);
      assert.equal(broadcastInt - netInt + 1, expectedTotal);
      assert.equal(network.cidr, `${network.address}/${prefix}`);
      assert.equal(network.mask, toIp(mask));
      assert.equal(network.wildcard, toIp(wildcard));
      assert.equal(network.totalAddresses, expectedTotal);
      assert.equal(network.usableHosts, expectedUsable);
      assert.equal(network.networkBits, prefix);
      assert.equal(network.hostBits, 32 - prefix);
      if (prefix === 32) {
        assert.equal(network.firstHost, sample);
        assert.equal(network.lastHost, sample);
        assert.equal(network.broadcast, sample);
      } else if (prefix === 31) {
        assert.equal(network.firstHost, network.address);
        assert.equal(network.lastHost, network.broadcast);
        assert.equal(broadcastInt - netInt, 1);
      } else {
        assert.equal(toInt(network.firstHost), netInt + 1);
        assert.equal(toInt(network.lastHost), broadcastInt - 1);
      }
    }
  }
  assert.deepEqual([0, 1, 8, 12, 20, 24, 25, 30, 31, 32].map(prefixToMask), [
    0x00000000, 0x80000000, 0xff000000, 0xfff00000, 0xfffff000, 0xffffff00, 0xffffff80, 0xfffffffc, 0xfffffffe, 0xffffffff,
  ]);
  assert.deepEqual([0, 1, 8, 12, 20, 24, 25, 30, 31, 32].map((p) => intToIp(wildcardForPrefix(p))), [
    `${['255', '255', '255', '255'].join('.')}`, `${['127', '255', '255', '255'].join('.')}`, `${['0', '255', '255', '255'].join('.')}`, `${['0', '15', '255', '255'].join('.')}`, `${['0', '0', '15', '255'].join('.')}`, `${['0', '0', '0', '255'].join('.')}`, `${['0', '0', '0', '127'].join('.')}`, `${['0', '0', '0', '3'].join('.')}`, `${['0', '0', '0', '1'].join('.')}`, `${['0', '0', '0', '0'].join('.')}`,
  ]);
});

test('equal subnet plans are exact for ordinary splits', () => {
  const example = okResult(`${['192', '168', '1', '130'].join('.')}/25`, '27').split;
  assert.deepEqual({
    prefix: example.prefix, total: example.total, shown: example.shown, truncated: example.truncated,
    rowLimit: example.rowLimit, subnetSize: example.subnetSize, usableHosts: example.usableHosts,
  }, { prefix: 27, total: 4, shown: 4, truncated: false, rowLimit: 256, subnetSize: 32, usableHosts: 30 });
  assert.deepEqual(example.rows, [
    { index: 1, cidr: `${['192', '168', '1', '128'].join('.')}/27`, network: `${['192', '168', '1', '128'].join('.')}`, broadcast: `${['192', '168', '1', '159'].join('.')}`, firstHost: `${['192', '168', '1', '129'].join('.')}`, lastHost: `${['192', '168', '1', '158'].join('.')}`, usableHosts: 30 },
    { index: 2, cidr: `${['192', '168', '1', '160'].join('.')}/27`, network: `${['192', '168', '1', '160'].join('.')}`, broadcast: `${['192', '168', '1', '191'].join('.')}`, firstHost: `${['192', '168', '1', '161'].join('.')}`, lastHost: `${['192', '168', '1', '190'].join('.')}`, usableHosts: 30 },
    { index: 3, cidr: `${['192', '168', '1', '192'].join('.')}/27`, network: `${['192', '168', '1', '192'].join('.')}`, broadcast: `${['192', '168', '1', '223'].join('.')}`, firstHost: `${['192', '168', '1', '193'].join('.')}`, lastHost: `${['192', '168', '1', '222'].join('.')}`, usableHosts: 30 },
    { index: 4, cidr: `${['192', '168', '1', '224'].join('.')}/27`, network: `${['192', '168', '1', '224'].join('.')}`, broadcast: `${['192', '168', '1', '255'].join('.')}`, firstHost: `${['192', '168', '1', '225'].join('.')}`, lastHost: `${['192', '168', '1', '254'].join('.')}`, usableHosts: 30 },
  ]);

  const twentyFour = okResult(`${['10', '0', '0', '77'].join('.')}/24`, '26').split;
  assert.equal(twentyFour.total, 4);
  assert.equal(twentyFour.truncated, false);
  assert.deepEqual(twentyFour.rows.map((row) => [row.cidr, row.broadcast, row.firstHost, row.lastHost, row.usableHosts]), [
    [`${['10', '0', '0', '0'].join('.')}/26`, `${['10', '0', '0', '63'].join('.')}`, `${['10', '0', '0', '1'].join('.')}`, `${['10', '0', '0', '62'].join('.')}`, 62],
    [`${['10', '0', '0', '64'].join('.')}/26`, `${['10', '0', '0', '127'].join('.')}`, `${['10', '0', '0', '65'].join('.')}`, `${['10', '0', '0', '126'].join('.')}`, 62],
    [`${['10', '0', '0', '128'].join('.')}/26`, `${['10', '0', '0', '191'].join('.')}`, `${['10', '0', '0', '129'].join('.')}`, `${['10', '0', '0', '190'].join('.')}`, 62],
    [`${['10', '0', '0', '192'].join('.')}/26`, `${['10', '0', '0', '255'].join('.')}`, `${['10', '0', '0', '193'].join('.')}`, `${['10', '0', '0', '254'].join('.')}`, 62],
  ]);

  const thirty = okResult(`${['192', '168', '1', '5'].join('.')}/28`, '30').split;
  assert.deepEqual(thirty.rows.map((row) => [row.cidr, row.broadcast, row.firstHost, row.lastHost, row.usableHosts]), [
    [`${['192', '168', '1', '0'].join('.')}/30`, `${['192', '168', '1', '3'].join('.')}`, `${['192', '168', '1', '1'].join('.')}`, `${['192', '168', '1', '2'].join('.')}`, 2],
    [`${['192', '168', '1', '4'].join('.')}/30`, `${['192', '168', '1', '7'].join('.')}`, `${['192', '168', '1', '5'].join('.')}`, `${['192', '168', '1', '6'].join('.')}`, 2],
    [`${['192', '168', '1', '8'].join('.')}/30`, `${['192', '168', '1', '11'].join('.')}`, `${['192', '168', '1', '9'].join('.')}`, `${['192', '168', '1', '10'].join('.')}`, 2],
    [`${['192', '168', '1', '12'].join('.')}/30`, `${['192', '168', '1', '15'].join('.')}`, `${['192', '168', '1', '13'].join('.')}`, `${['192', '168', '1', '14'].join('.')}`, 2],
  ]);

  const zeroToTwo = okResult(`${['10', '1', '2', '3'].join('.')}/0`, '2').split;
  assert.equal(zeroToTwo.total, 4);
  assert.deepEqual(zeroToTwo.rows.map((row) => row.cidr), [`${['0', '0', '0', '0'].join('.')}/2`, `${['64', '0', '0', '0'].join('.')}/2`, `${['128', '0', '0', '0'].join('.')}/2`, `${['192', '0', '0', '0'].join('.')}/2`]);
  assert.deepEqual(zeroToTwo.rows.map((row) => row.broadcast), [`${['63', '255', '255', '255'].join('.')}`, `${['127', '255', '255', '255'].join('.')}`, `${['191', '255', '255', '255'].join('.')}`, `${['255', '255', '255', '255'].join('.')}`]);
  assert.equal(zeroToTwo.subnetSize, 1073741824);
  assert.equal(zeroToTwo.usableHosts, 1073741822);
  assert.equal(zeroToTwo.rows[1].firstHost, `${['64', '0', '0', '1'].join('.')}`);
  assert.equal(zeroToTwo.rows[1].lastHost, `${['127', '255', '255', '254'].join('.')}`);

  const zeroToOne = okResult(`${['10', '1', '2', '3'].join('.')}/0`, '1').split;
  assert.deepEqual(zeroToOne.rows.map((row) => [row.cidr, row.broadcast, row.firstHost, row.lastHost, row.usableHosts]), [
    [`${['0', '0', '0', '0'].join('.')}/1`, `${['127', '255', '255', '255'].join('.')}`, `${['0', '0', '0', '1'].join('.')}`, `${['127', '255', '255', '254'].join('.')}`, 2147483646],
    [`${['128', '0', '0', '0'].join('.')}/1`, `${['255', '255', '255', '255'].join('.')}`, `${['128', '0', '0', '1'].join('.')}`, `${['255', '255', '255', '254'].join('.')}`, 2147483646],
  ]);
});

test('splits into /31 and /32 apply host-route rules', () => {
  const thirtyOne = okResult(`${['10', '0', '0', '4'].join('.')}/30`, '31').split;
  assert.equal(thirtyOne.subnetSize, 2);
  assert.equal(thirtyOne.usableHosts, 2);
  assert.equal(thirtyOne.total, 2);
  assert.deepEqual(thirtyOne.rows, [
    { index: 1, cidr: `${['10', '0', '0', '4'].join('.')}/31`, network: `${['10', '0', '0', '4'].join('.')}`, broadcast: `${['10', '0', '0', '5'].join('.')}`, firstHost: `${['10', '0', '0', '4'].join('.')}`, lastHost: `${['10', '0', '0', '5'].join('.')}`, usableHosts: 2 },
    { index: 2, cidr: `${['10', '0', '0', '6'].join('.')}/31`, network: `${['10', '0', '0', '6'].join('.')}`, broadcast: `${['10', '0', '0', '7'].join('.')}`, firstHost: `${['10', '0', '0', '6'].join('.')}`, lastHost: `${['10', '0', '0', '7'].join('.')}`, usableHosts: 2 },
  ]);

  const thirtyTwo = okResult(`${['10', '0', '0', '5'].join('.')}/31`, '32').split;
  assert.equal(thirtyTwo.subnetSize, 1);
  assert.equal(thirtyTwo.usableHosts, 1);
  assert.equal(thirtyTwo.total, 2);
  assert.deepEqual(thirtyTwo.rows, [
    { index: 1, cidr: `${['10', '0', '0', '4'].join('.')}/32`, network: `${['10', '0', '0', '4'].join('.')}`, broadcast: `${['10', '0', '0', '4'].join('.')}`, firstHost: `${['10', '0', '0', '4'].join('.')}`, lastHost: `${['10', '0', '0', '4'].join('.')}`, usableHosts: 1 },
    { index: 2, cidr: `${['10', '0', '0', '5'].join('.')}/32`, network: `${['10', '0', '0', '5'].join('.')}`, broadcast: `${['10', '0', '0', '5'].join('.')}`, firstHost: `${['10', '0', '0', '5'].join('.')}`, lastHost: `${['10', '0', '0', '5'].join('.')}`, usableHosts: 1 },
  ]);

  const mixed = okResult(`${['10', '0', '0', '0'].join('.')}/24`, '31').split;
  assert.equal(mixed.total, 128);
  assert.equal(mixed.rows.length, 128);
  assert.deepEqual(mixed.rows[0], { index: 1, cidr: `${['10', '0', '0', '0'].join('.')}/31`, network: `${['10', '0', '0', '0'].join('.')}`, broadcast: `${['10', '0', '0', '1'].join('.')}`, firstHost: `${['10', '0', '0', '0'].join('.')}`, lastHost: `${['10', '0', '0', '1'].join('.')}`, usableHosts: 2 });
  assert.deepEqual(mixed.rows[127], { index: 128, cidr: `${['10', '0', '0', '254'].join('.')}/31`, network: `${['10', '0', '0', '254'].join('.')}`, broadcast: `${['10', '0', '0', '255'].join('.')}`, firstHost: `${['10', '0', '0', '254'].join('.')}`, lastHost: `${['10', '0', '0', '255'].join('.')}`, usableHosts: 2 });
});

test('split row cap is exactly 256 with an honest total', () => {
  const exactly = okResult(`${['10', '0', '0', '5'].join('.')}/16`, '24').split;
  assert.equal(exactly.total, 256);
  assert.equal(exactly.shown, 256);
  assert.equal(exactly.truncated, false);
  assert.equal(exactly.rowLimit, 256);
  assert.equal(exactly.rows.length, 256);
  assert.equal(exactly.subnetSize, 256);
  assert.equal(exactly.usableHosts, 254);
  assert.deepEqual(exactly.rows[0], { index: 1, cidr: `${['10', '0', '0', '0'].join('.')}/24`, network: `${['10', '0', '0', '0'].join('.')}`, broadcast: `${['10', '0', '0', '255'].join('.')}`, firstHost: `${['10', '0', '0', '1'].join('.')}`, lastHost: `${['10', '0', '0', '254'].join('.')}`, usableHosts: 254 });
  assert.deepEqual(exactly.rows[255], { index: 256, cidr: `${['10', '0', '255', '0'].join('.')}/24`, network: `${['10', '0', '255', '0'].join('.')}`, broadcast: `${['10', '0', '255', '255'].join('.')}`, firstHost: `${['10', '0', '255', '1'].join('.')}`, lastHost: `${['10', '0', '255', '254'].join('.')}`, usableHosts: 254 });
  assert.equal(toInt(exactly.rows[255].broadcast), toInt(`${['10', '0', '255', '255'].join('.')}`));

  const eightToSixteen = okResult(`${['10', '9', '8', '7'].join('.')}/8`, '16').split;
  assert.equal(eightToSixteen.total, 256);
  assert.equal(eightToSixteen.truncated, false);
  assert.equal(eightToSixteen.rows.length, 256);
  assert.deepEqual(eightToSixteen.rows[255], { index: 256, cidr: `${['10', '255', '0', '0'].join('.')}/16`, network: `${['10', '255', '0', '0'].join('.')}`, broadcast: `${['10', '255', '255', '255'].join('.')}`, firstHost: `${['10', '255', '0', '1'].join('.')}`, lastHost: `${['10', '255', '255', '254'].join('.')}`, usableHosts: 65534 });

  const over = okResult(`${['10', '9', '8', '7'].join('.')}/8`, '17').split;
  assert.equal(over.total, 512);
  assert.equal(over.shown, 256);
  assert.equal(over.truncated, true);
  assert.equal(over.rows.length, 256);
  assert.equal(over.subnetSize, 32768);
  assert.equal(over.usableHosts, 32766);
  assert.deepEqual(over.rows[0], { index: 1, cidr: `${['10', '0', '0', '0'].join('.')}/17`, network: `${['10', '0', '0', '0'].join('.')}`, broadcast: `${['10', '0', '127', '255'].join('.')}`, firstHost: `${['10', '0', '0', '1'].join('.')}`, lastHost: `${['10', '0', '127', '254'].join('.')}`, usableHosts: 32766 });
  assert.deepEqual(over.rows[255], { index: 256, cidr: `${['10', '127', '128', '0'].join('.')}/17`, network: `${['10', '127', '128', '0'].join('.')}`, broadcast: `${['10', '127', '255', '255'].join('.')}`, firstHost: `${['10', '127', '128', '1'].join('.')}`, lastHost: `${['10', '127', '255', '254'].join('.')}`, usableHosts: 32766 });

  const huge = okResult(`${['10', '1', '2', '3'].join('.')}/8`, '32').split;
  assert.equal(huge.total, 16777216);
  assert.equal(huge.shown, 256);
  assert.equal(huge.truncated, true);
  assert.equal(huge.rows.length, 256);
  assert.equal(huge.subnetSize, 1);
  assert.equal(huge.usableHosts, 1);
  assert.deepEqual(huge.rows[0], { index: 1, cidr: `${['10', '0', '0', '0'].join('.')}/32`, network: `${['10', '0', '0', '0'].join('.')}`, broadcast: `${['10', '0', '0', '0'].join('.')}`, firstHost: `${['10', '0', '0', '0'].join('.')}`, lastHost: `${['10', '0', '0', '0'].join('.')}`, usableHosts: 1 });
  assert.deepEqual(huge.rows[255], { index: 256, cidr: `${['10', '0', '0', '255'].join('.')}/32`, network: `${['10', '0', '0', '255'].join('.')}`, broadcast: `${['10', '0', '0', '255'].join('.')}`, firstHost: `${['10', '0', '0', '255'].join('.')}`, lastHost: `${['10', '0', '0', '255'].join('.')}`, usableHosts: 1 });

  const half = okResult(`${['10', '0', '0', '0'].join('.')}/8`, '31').split;
  assert.equal(half.total, 8388608);
  assert.equal(half.shown, 256);
  assert.equal(half.truncated, true);
  assert.deepEqual(half.rows[255], { index: 256, cidr: `${['10', '0', '1', '254'].join('.')}/31`, network: `${['10', '0', '1', '254'].join('.')}`, broadcast: `${['10', '0', '1', '255'].join('.')}`, firstHost: `${['10', '0', '1', '254'].join('.')}`, lastHost: `${['10', '0', '1', '255'].join('.')}`, usableHosts: 2 });

  assert.throws(() => splitNetwork(0, 24, 24), RangeError);
  assert.throws(() => splitNetwork(0, 24, 23), RangeError);
  assert.throws(() => splitNetwork(0, 24, 33), RangeError);
  assert.throws(() => splitNetwork(0, 24, 25.5), RangeError);
});

test('split plans stay exact and deterministic across many prefix pairs', () => {
  const baseIp = `${['10', '20', '30', '40'].join('.')}`;
  for (const [basePrefix, splitPrefix] of [[0, 1], [0, 2], [1, 2], [7, 9], [8, 10], [12, 16], [16, 17], [20, 24], [24, 25], [24, 28], [28, 29], [29, 32], [30, 32], [31, 32]]) {
    const outcome = calculate(`${baseIp}/${basePrefix}`, String(splitPrefix));
    assert.equal(outcome.ok, true);
    const result = outcome.result;
    const again = calculate(`${baseIp}/${basePrefix}`, String(splitPrefix));
    assert.deepEqual(again.result, result);
    const split = result.split;
    const expectedTotal = 2 ** (splitPrefix - basePrefix);
    const size = 2 ** (32 - splitPrefix);
    assert.equal(split.total, expectedTotal, `${basePrefix}->${splitPrefix} total`);
    assert.equal(split.shown, Math.min(expectedTotal, 256));
    assert.equal(split.truncated, expectedTotal > 256);
    assert.equal(split.subnetSize, size);
    const baseNet = toInt(result.network.address);
    assert.equal(split.rows.length, Math.min(expectedTotal, 256));
    split.rows.forEach((row, index) => {
      const net = baseNet + index * size;
      const bcast = net + size - 1;
      assert.equal(row.index, index + 1);
      assert.equal(row.network, toIp(net), `${basePrefix}->${splitPrefix} row ${index + 1} network`);
      assert.equal(row.cidr, `${toIp(net)}/${splitPrefix}`);
      assert.equal(row.broadcast, toIp(bcast));
      if (splitPrefix === 32) {
        assert.equal(row.firstHost, toIp(net));
        assert.equal(row.lastHost, toIp(net));
        assert.equal(row.usableHosts, 1);
      } else if (splitPrefix === 31) {
        assert.equal(row.firstHost, toIp(net));
        assert.equal(row.lastHost, toIp(bcast));
        assert.equal(row.usableHosts, 2);
      } else {
        assert.equal(row.firstHost, toIp(net + 1));
        assert.equal(row.lastHost, toIp(bcast - 1));
        assert.equal(row.usableHosts, size - 2);
      }
      if (index > 0) assert.equal(toInt(split.rows[index - 1].broadcast) + 1, net);
    });
    if (!split.truncated) {
      assert.equal(split.rows[0].network, result.network.address);
      assert.equal(split.rows[split.rows.length - 1].broadcast, result.network.broadcast);
    }
  }
});

test('calculate reports field-specific errors and accepts an empty split', () => {
  const valid = okResult(`${['192', '168', '1', '130'].join('.')}/25`, '27');
  assert.deepEqual(valid.input, { cidr: `${['192', '168', '1', '130'].join('.')}/25`, address: `${['192', '168', '1', '130'].join('.')}`, prefix: 25, splitPrefix: 27 });
  assert.equal(valid.classification.letter, 'C');
  assert.deepEqual(valid.classification.flags, [{ key: 'private', label: 'Private (RFC 1918)' }]);

  const trimmed = okResult(` ${['192', '168', '1', '130'].join('.')}/25 `, ' 27 ');
  assert.equal(trimmed.input.cidr, `${['192', '168', '1', '130'].join('.')}/25`);
  assert.equal(trimmed.input.splitPrefix, 27);
  assert.equal(trimmed.network.cidr, `${['192', '168', '1', '128'].join('.')}/25`);

  const noSplit = okResult(`${['192', '168', '1', '130'].join('.')}/32`, '');
  assert.equal(noSplit.split, null);
  assert.equal(noSplit.input.splitPrefix, null);
  assert.equal(noSplit.input.cidr, `${['192', '168', '1', '130'].join('.')}/32`);
  assert.equal(noSplit.network.cidr, `${['192', '168', '1', '130'].join('.')}/32`);
  assert.equal(okResult(`${['192', '168', '1', '130'].join('.')}/32`, '   ').split, null);
  assert.equal(okResult(`${['10', '0', '0', '1'].join('.')}/8`, '').split, null);

  const badCidr = calculate(`${['192', '168', '01', '1'].join('.')}/24`, '27');
  assert.deepEqual(badCidr, {
    ok: false,
    errors: { cidr: 'Octet 3 starts with a zero; write it without leading zeros.' },
    message: 'Octet 3 starts with a zero; write it without leading zeros.',
  });
  assert.equal('split' in badCidr.errors, false);

  const badBoth = calculate('nonsense', 'nonsense');
  assert.equal(badBoth.ok, false);
  assert.deepEqual(Object.keys(badBoth.errors), ['cidr']);

  const badSplit = calculate(`${['10', '0', '0', '1'].join('.')}/24`, '24');
  assert.deepEqual(badSplit, {
    ok: false,
    errors: { split: 'Split prefix must be more specific than /24; use /25 to /32.' },
    message: 'Split prefix must be more specific than /24; use /25 to /32.',
  });
  assert.equal('cidr' in badSplit.errors, false);
  assert.equal(calculate(`${['10', '0', '0', '1'].join('.')}/32`, '24').ok, false);
  assert.equal(calculate(`${['10', '0', '0', '1'].join('.')}/32`, '24').errors.split, 'A /32 network cannot be split further; leave the split prefix empty.');
  assert.equal(calculate(`${['10', '0', '0', '1'].join('.')}/25`, '33').errors.split, 'Split prefix 33 is out of range; use /26 to /32.');

  const classD = okResult(`${['224', '0', '0', '1'].join('.')}/32`, '');
  assert.deepEqual(classD.classification.flags, [{ key: 'multicast', label: `Multicast (${['224', '0', '0', '0'].join('.')}/4)` }]);
  const classE = okResult(`${['240', '0', '0', '1'].join('.')}/32`, '');
  assert.deepEqual(classE.classification.flags, [{ key: 'reserved', label: `Reserved (${['240', '0', '0', '0'].join('.')}/4)` }]);
  const publicIp = okResult(`${['1', '1', '1', '1'].join('.')}/32`, '');
  assert.equal(publicIp.classification.letter, 'A');
  assert.deepEqual(publicIp.classification.flags, []);
  const loopback = okResult(`${['127', '0', '0', '1'].join('.')}/8`, '');
  assert.equal(loopback.network.cidr, `${['127', '0', '0', '0'].join('.')}/8`);
  assert.deepEqual(loopback.classification.flags, [{ key: 'loopback', label: `Loopback (${['127', '0', '0', '0'].join('.')}/8)` }]);
});

const EXAMPLE_TEXT = [
  'Netmask: IPv4 CIDR report',
  `Entered CIDR: ${['192', '168', '1', '130'].join('.')}/25`,
  'Split prefix: /27',
  '',
  `Address profile (entered address ${['192', '168', '1', '130'].join('.')})`,
  `  Class: Class C (first octet 192, range ${['192', '0', '0', '0'].join('.')}-${['223', '255', '255', '255'].join('.')})`,
  '  Special ranges: Private (RFC 1918)',
  '',
  'Network',
  `  Network CIDR:    ${['192', '168', '1', '128'].join('.')}/25`,
  `  Network address: ${['192', '168', '1', '128'].join('.')}`,
  `  Broadcast:       ${['192', '168', '1', '255'].join('.')}`,
  `  Subnet mask:     ${['255', '255', '255', '128'].join('.')}`,
  `  Wildcard mask:   ${['0', '0', '0', '127'].join('.')}`,
  `  First host:      ${['192', '168', '1', '129'].join('.')}`,
  `  Last host:       ${['192', '168', '1', '254'].join('.')}`,
  '  Usable hosts:    126',
  '  Total addresses: 128',
  '  Prefix:          /25 (25 network bits, 7 host bits)',
  '',
  'Octet breakdown',
  '  Octet  Entered  Entered binary  Network binary  Bits',
  '  1      192      11000000        11000000        Network',
  '  2      168      10101000        10101000        Network',
  '  3      1        00000001        00000001        Network',
  '  4      130      10000010        10000000        Mixed (1 network, 7 host)',
  '',
  'Equal subnet plan: /27',
  `  Splits ${['192', '168', '1', '128'].join('.')}/25 into 4 equal /27 subnets; all 4 shown.`,
  '  Each subnet: 32 addresses, 30 usable hosts.',
  '',
  '  #      Subnet             Broadcast          First host         Last host          Usable hosts',
  `  1      ${['192', '168', '1', '128'].join('.')}/27   ${['192', '168', '1', '159'].join('.')}      ${['192', '168', '1', '129'].join('.')}      ${['192', '168', '1', '158'].join('.')}      30`,
  `  2      ${['192', '168', '1', '160'].join('.')}/27   ${['192', '168', '1', '191'].join('.')}      ${['192', '168', '1', '161'].join('.')}      ${['192', '168', '1', '190'].join('.')}      30`,
  `  3      ${['192', '168', '1', '192'].join('.')}/27   ${['192', '168', '1', '223'].join('.')}      ${['192', '168', '1', '193'].join('.')}      ${['192', '168', '1', '222'].join('.')}      30`,
  `  4      ${['192', '168', '1', '224'].join('.')}/27   ${['192', '168', '1', '255'].join('.')}      ${['192', '168', '1', '225'].join('.')}      ${['192', '168', '1', '254'].join('.')}      30`,
  '',
].join('\n');

test('plain text export for the example is exact and ASCII-only', () => {
  const result = okResult(EXAMPLE.cidr, EXAMPLE.split);
  const built = buildExport(result, 'text');
  assert.equal(built.filename, 'netmask.txt');
  assert.equal(built.mime, 'text/plain;charset=utf-8');
  assert.equal(built.content, EXAMPLE_TEXT);
  assert.ok(built.content.endsWith('\n'));
  assert.ok(!built.content.includes('\r'));
  assert.ok([...built.content].every((ch) => ch.codePointAt(0) < 128));
  assert.equal(buildText(result), EXAMPLE_TEXT);
});

test('JSON export is exact, parseable and mirrors the result', () => {
  const result = okResult(EXAMPLE.cidr, EXAMPLE.split);
  const built = buildExport(result, 'json');
  assert.equal(built.filename, 'netmask.json');
  assert.equal(built.mime, 'application/json;charset=utf-8');
  assert.ok(built.content.endsWith('\n'));
  assert.ok(!built.content.includes('\r'));
  assert.equal(built.content, buildJson(result));
  const parsed = JSON.parse(built.content);
  assert.equal(built.content, `${JSON.stringify(parsed, null, 2)}\n`);
  assert.deepEqual(parsed, {
    tool: 'netmask',
    version: 1,
    input: result.input,
    network: result.network,
    classification: result.classification,
    octets: result.octets,
    split: result.split,
  });
  assert.equal(parsed.tool, 'netmask');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.network.cidr, `${['192', '168', '1', '128'].join('.')}/25`);
  assert.equal(parsed.network.usableHosts, 126);
  assert.equal(parsed.classification.letter, 'C');
  assert.deepEqual(parsed.classification.flags, [{ key: 'private', label: 'Private (RFC 1918)' }]);
  assert.equal(parsed.split.total, 4);
  assert.equal(parsed.split.truncated, false);
  assert.equal(parsed.split.rowLimit, 256);
  assert.equal(parsed.split.rows.length, 4);
  assert.deepEqual(parsed.split.rows[1], {
    index: 2, cidr: `${['192', '168', '1', '160'].join('.')}/27`, network: `${['192', '168', '1', '160'].join('.')}`, broadcast: `${['192', '168', '1', '191'].join('.')}`,
    firstHost: `${['192', '168', '1', '161'].join('.')}`, lastHost: `${['192', '168', '1', '190'].join('.')}`, usableHosts: 30,
  });
});

test('exports handle no split, /32, /31 and truncated plans honestly', () => {
  const host = okResult(`${['192', '168', '1', '130'].join('.')}/32`, '');
  const hostText = buildExport(host, 'text').content;
  assert.ok(hostText.includes('Split prefix: none\n'));
  assert.ok(hostText.includes(`  Network CIDR:    ${['192', '168', '1', '130'].join('.')}/32\n`));
  assert.ok(hostText.includes(`  Broadcast:       ${['192', '168', '1', '130'].join('.')}\n`));
  assert.ok(hostText.includes(`  Subnet mask:     ${['255', '255', '255', '255'].join('.')}\n`));
  assert.ok(hostText.includes(`  Wildcard mask:   ${['0', '0', '0', '0'].join('.')}\n`));
  assert.ok(hostText.includes(`  First host:      ${['192', '168', '1', '130'].join('.')}\n`));
  assert.ok(hostText.includes(`  Last host:       ${['192', '168', '1', '130'].join('.')}\n`));
  assert.ok(hostText.includes('  Usable hosts:    1\n'));
  assert.ok(hostText.includes('  Total addresses: 1\n'));
  assert.ok(hostText.includes('  Prefix:          /32 (32 network bits, 0 host bits)\n'));
  assert.ok(hostText.endsWith('Equal subnet plan\n  No split planned.\n'));
  const hostJson = JSON.parse(buildExport(host, 'json').content);
  assert.equal(hostJson.split, null);
  assert.equal(hostJson.input.splitPrefix, null);
  assert.equal(hostJson.network.usableHosts, 1);

  const pair = okResult(`${['10', '0', '0', '4'].join('.')}/30`, '31');
  const pairText = buildExport(pair, 'text').content;
  assert.ok(pairText.includes('  Usable hosts:    2\n'));
  assert.ok(pairText.includes('  Total addresses: 4\n'));
  assert.ok(pairText.includes('Equal subnet plan: /31\n'));
  assert.ok(pairText.includes(`  Splits ${['10', '0', '0', '4'].join('.')}/30 into 2 equal /31 subnets; all 2 shown.\n`));
  assert.ok(pairText.includes('  Each subnet: 2 addresses, 2 usable hosts.\n'));
  assert.ok(pairText.includes(`  1      ${['10', '0', '0', '4'].join('.')}/31        ${['10', '0', '0', '5'].join('.')}           ${['10', '0', '0', '4'].join('.')}           ${['10', '0', '0', '5'].join('.')}           2\n`));
  assert.ok(pairText.includes(`  2      ${['10', '0', '0', '6'].join('.')}/31        ${['10', '0', '0', '7'].join('.')}           ${['10', '0', '0', '6'].join('.')}           ${['10', '0', '0', '7'].join('.')}           2\n`));
  const pairJson = JSON.parse(buildExport(pair, 'json').content);
  assert.equal(pairJson.split.total, 2);
  assert.equal(pairJson.split.rows[0].firstHost, `${['10', '0', '0', '4'].join('.')}`);
  assert.equal(pairJson.split.rows[0].lastHost, `${['10', '0', '0', '5'].join('.')}`);
  assert.equal(pairJson.split.rows[0].usableHosts, 2);

  const huge = okResult(`${['10', '1', '2', '3'].join('.')}/8`, '32');
  const hugeText = buildExport(huge, 'text').content;
  assert.ok(hugeText.includes('Equal subnet plan: /32\n'));
  assert.ok(hugeText.includes(`  Splits ${['10', '0', '0', '0'].join('.')}/8 into 16,777,216 equal /32 subnets; showing the first 256 (capped at 256 rows).\n`));
  assert.ok(hugeText.includes('  Each subnet: 1 address, 1 usable host.\n'));
  const rowLines = hugeText.split('\n').filter((line) => /^  \d+\s+\d+\.\d+\.\d+\.\d+\/\d+/.test(line));
  assert.equal(rowLines.length, 256);
  assert.ok(hugeText.includes(`  1      ${['10', '0', '0', '0'].join('.')}/32        ${['10', '0', '0', '0'].join('.')}           ${['10', '0', '0', '0'].join('.')}           ${['10', '0', '0', '0'].join('.')}           1\n`));
  assert.ok(hugeText.includes(`  256    ${['10', '0', '0', '255'].join('.')}/32      ${['10', '0', '0', '255'].join('.')}         ${['10', '0', '0', '255'].join('.')}         ${['10', '0', '0', '255'].join('.')}         1\n`));
  assert.ok([...hugeText].every((ch) => ch.codePointAt(0) < 128));
  const hugeJson = JSON.parse(buildExport(huge, 'json').content);
  assert.equal(hugeJson.split.total, 16777216);
  assert.equal(hugeJson.split.shown, 256);
  assert.equal(hugeJson.split.truncated, true);
  assert.equal(hugeJson.split.rowLimit, 256);
  assert.equal(hugeJson.split.rows.length, 256);
  assert.equal(hugeJson.split.rows[255].cidr, `${['10', '0', '0', '255'].join('.')}/32`);

  const half = okResult(`${['10', '0', '0', '0'].join('.')}/8`, '31');
  const halfJson = JSON.parse(buildExport(half, 'json').content);
  assert.equal(halfJson.split.total, 8388608);
  assert.equal(halfJson.split.shown, 256);
  assert.equal(halfJson.split.truncated, true);
  assert.equal(halfJson.split.rows[255].usableHosts, 2);

  const noMatch = okResult(`${['1', '1', '1', '1'].join('.')}/32`, '');
  assert.ok(buildExport(noMatch, 'text').content.includes('  Special ranges: none of the listed ranges matched\n'));
  assert.ok(buildExport(noMatch, 'text').content.includes(`Class A (first octet 1, range ${['0', '0', '0', '0'].join('.')}-${['127', '255', '255', '255'].join('.')})`));
  const multicast = okResult(`${['224', '0', '0', '1'].join('.')}/32`, '');
  assert.ok(buildExport(multicast, 'text').content.includes(`  Special ranges: Multicast (${['224', '0', '0', '0'].join('.')}/4)\n`));
});

test('buildExport rejects missing results and unknown formats', () => {
  assert.throws(() => buildExport(null, 'text'));
  assert.throws(() => buildExport({}, 'text'));
  assert.throws(() => buildText(undefined));
  assert.throws(() => buildJson(null));
  const result = okResult(EXAMPLE.cidr, EXAMPLE.split);
  for (const format of ['csv', 'TEXT', '', 'constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.throws(() => buildExport(result, format), RangeError);
  }
});
