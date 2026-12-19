(function (root) {
  'use strict';

  const MAX_SPLIT_ROWS = 256;
  const octetText = (octets) => octets.join('.');
  const cidrText = (octets, prefix) => `${octetText(octets)}/${prefix}`;
  const rangeText = (start, end) => `${octetText(start)}-${octetText(end)}`;
  const SAMPLE_ADDRESS = octetText([192, 168, 1, 130]);
  const SAMPLE_CIDR = cidrText([192, 168, 1, 130], 25);
  const EXAMPLE = Object.freeze({ cidr: SAMPLE_CIDR, split: '27' });
  const EXPORT_FORMATS = Object.freeze({
    text: Object.freeze({ filename: 'netmask.txt', mime: 'text/plain;charset=utf-8' }),
    json: Object.freeze({ filename: 'netmask.json', mime: 'application/json;charset=utf-8' }),
  });

  function formatCount(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function ipToInt(octets) {
    return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
  }

  function intToIp(value) {
    const n = value >>> 0;
    return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
  }

  function toBinary8(value) {
    return (value & 255).toString(2).padStart(8, '0');
  }

  function intToBinary(value) {
    const n = value >>> 0;
    return toBinary8(n >>> 24) + toBinary8(n >>> 16) + toBinary8(n >>> 8) + toBinary8(n);
  }

  function prefixToMask(prefix) {
    return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  }

  function wildcardForPrefix(prefix) {
    return (~prefixToMask(prefix)) >>> 0;
  }

  function totalAddressesForPrefix(prefix) {
    return 2 ** (32 - prefix);
  }

  function usableHostsForPrefix(prefix) {
    const total = totalAddressesForPrefix(prefix);
    if (prefix === 32) return 1;
    if (prefix === 31) return 2;
    return total - 2;
  }

  function echoDigits(text, max) {
    return text.length <= max ? text : `${text.slice(0, max)}...`;
  }

  function parseIPv4Raw(raw) {
    if (typeof raw !== 'string') return { ok: false, error: 'Address must be four decimal octets 0-255 separated by dots.' };
    if (raw === '') return { ok: false, error: `Enter an IPv4 address with four octets, like ${SAMPLE_ADDRESS}.` };
    const parts = raw.split('.');
    if (parts.length !== 4) return { ok: false, error: `Address needs four octets; found ${parts.length}.` };
    const octets = [];
    for (let index = 0; index < 4; index += 1) {
      const part = parts[index];
      const position = index + 1;
      if (part === '') return { ok: false, error: `Octet ${position} is empty; each octet needs 1 to 3 digits.` };
      if (!/^[0-9]+$/.test(part)) return { ok: false, error: `Octet ${position} must contain only digits 0-9.` };
      if (part.length > 1 && part[0] === '0') return { ok: false, error: `Octet ${position} starts with a zero; write it without leading zeros.` };
      if (part.length > 3) return { ok: false, error: `Octet ${position} has more than three digits; octets must be 0-255.` };
      const value = Number(part);
      if (value > 255) return { ok: false, error: `Octet ${position} is ${part}; octets must be 0-255.` };
      octets.push(value);
    }
    return { ok: true, octets, value: ipToInt(octets) };
  }

  function parseIPv4(text) {
    return parseIPv4Raw(typeof text === 'string' ? text.trim() : text);
  }

  function parsePrefixText(text, label, min) {
    if (text === '') return { ok: false, error: label === 'prefix' ? 'Add a prefix after the slash, for example /24.' : `Add a split prefix from ${min} to 32, or leave it empty.` };
    if (!/^[0-9]+$/.test(text)) return { ok: false, error: label === 'prefix' ? 'Prefix must contain only digits from 0 to 32.' : `Split prefix must contain only digits from ${min} to 32.` };
    if (text.length > 1 && text[0] === '0') return { ok: false, error: label === 'prefix' ? 'Prefix starts with a zero; write it without leading zeros.' : 'Split prefix starts with a zero; write it without leading zeros.' };
    const splitRange = min === 32 ? '/32' : `/${min} to /32`;
    if (text.length > 3) return { ok: false, error: label === 'prefix' ? 'Prefix is out of range; use 0 to 32.' : `Split prefix is out of range; use ${splitRange}.` };
    const value = Number(text);
    if (label === 'prefix') {
      if (value > 32) return { ok: false, error: `Prefix ${text} is out of range; use 0 to 32.` };
      return { ok: true, value };
    }
    if (value > 32) return { ok: false, error: `Split prefix ${text} is out of range; use ${splitRange}.` };
    if (value < min) return { ok: false, error: `Split prefix must be more specific than /${min - 1}; use ${splitRange}.` };
    return { ok: true, value };
  }

  function parseCidr(text) {
    if (typeof text !== 'string') text = '';
    const raw = text.trim();
    if (raw === '') return { ok: false, error: `Enter an IPv4 CIDR such as ${SAMPLE_CIDR}.` };
    const parts = raw.split('/');
    if (parts.length === 1) return { ok: false, error: `Missing prefix. Write the address and prefix like ${SAMPLE_CIDR}.` };
    if (parts.length > 2) return { ok: false, error: 'Use one slash between the address and the prefix.' };
    const addressText = parts[0];
    const prefixText = parts[1];
    if (addressText === '') return { ok: false, error: 'Missing the IPv4 address before the slash.' };
    const address = parseIPv4Raw(addressText);
    if (!address.ok) return { ok: false, error: address.error };
    const prefix = parsePrefixText(prefixText, 'prefix', 0);
    if (!prefix.ok) return { ok: false, error: prefix.error };
    return { ok: true, value: address.value, octets: address.octets, prefix: prefix.value, address: intToIp(address.value) };
  }

  function parseSplitPrefix(text, basePrefix) {
    const raw = typeof text === 'string' ? text.trim() : '';
    if (raw === '') return { ok: true, value: null };
    if (basePrefix === 32) return { ok: false, error: 'A /32 network cannot be split further; leave the split prefix empty.' };
    return parsePrefixText(raw, 'split', basePrefix + 1);
  }

  const CLASSES = [
    { max: 127, letter: 'A', name: 'Class A', range: rangeText([0, 0, 0, 0], [127, 255, 255, 255]) },
    { max: 191, letter: 'B', name: 'Class B', range: rangeText([128, 0, 0, 0], [191, 255, 255, 255]) },
    { max: 223, letter: 'C', name: 'Class C', range: rangeText([192, 0, 0, 0], [223, 255, 255, 255]) },
    { max: 239, letter: 'D', name: 'Class D', range: rangeText([224, 0, 0, 0], [239, 255, 255, 255]) },
    { max: 255, letter: 'E', name: 'Class E', range: rangeText([240, 0, 0, 0], [255, 255, 255, 255]) },
  ];

  const SPECIAL_RANGES = [
    { octets: [10, 0, 0, 0], prefix: 8, key: 'private', label: 'Private (RFC 1918)' },
    { octets: [172, 16, 0, 0], prefix: 12, key: 'private', label: 'Private (RFC 1918)' },
    { octets: [192, 168, 0, 0], prefix: 16, key: 'private', label: 'Private (RFC 1918)' },
    { octets: [100, 64, 0, 0], prefix: 10, key: 'shared', label: `Shared address space (${cidrText([100, 64, 0, 0], 10)}, RFC 6598)` },
    { octets: [127, 0, 0, 0], prefix: 8, key: 'loopback', label: `Loopback (${cidrText([127, 0, 0, 0], 8)})` },
    { octets: [169, 254, 0, 0], prefix: 16, key: 'link-local', label: `Link-local (${cidrText([169, 254, 0, 0], 16)})` },
    { octets: [192, 0, 2, 0], prefix: 24, key: 'documentation', label: 'Documentation (TEST-NET-1, RFC 5737)' },
    { octets: [198, 51, 100, 0], prefix: 24, key: 'documentation', label: 'Documentation (TEST-NET-2, RFC 5737)' },
    { octets: [203, 0, 113, 0], prefix: 24, key: 'documentation', label: 'Documentation (TEST-NET-3, RFC 5737)' },
    { octets: [198, 18, 0, 0], prefix: 15, key: 'benchmarking', label: `Benchmarking (${cidrText([198, 18, 0, 0], 15)}, RFC 2544)` },
  ].map((entry) => {
    const mask = prefixToMask(entry.prefix);
    return { ...entry, network: (ipToInt(entry.octets) & mask) >>> 0, mask };
  });

  function classifyAddress(ip) {
    const n = ip >>> 0;
    const firstOctet = (n >>> 24) & 255;
    const cls = CLASSES.find((entry) => firstOctet <= entry.max);
    const flags = [];
    const seen = new Set();
    for (const range of SPECIAL_RANGES) {
      if (((n & range.mask) >>> 0) === range.network && !seen.has(range.key)) {
        seen.add(range.key);
        flags.push({ key: range.key, label: range.label });
      }
    }
    if (firstOctet === 0) flags.push({ key: 'this-network', label: `This-network block (${cidrText([0, 0, 0, 0], 8)})` });
    if (cls.letter === 'D') flags.push({ key: 'multicast', label: `Multicast (${cidrText([224, 0, 0, 0], 4)})` });
    if (cls.letter === 'E') flags.push({ key: 'reserved', label: `Reserved (${cidrText([240, 0, 0, 0], 4)})` });
    return { letter: cls.letter, name: cls.name, firstOctet, range: cls.range, flags };
  }

  function describeOctets(enteredIp, networkIp, prefix) {
    const rows = [];
    for (let index = 0; index < 4; index += 1) {
      const shift = 24 - index * 8;
      const entered = (enteredIp >>> shift) & 255;
      const network = (networkIp >>> shift) & 255;
      const networkBits = Math.max(0, Math.min(8, prefix - index * 8));
      const hostBits = 8 - networkBits;
      const role = networkBits === 8 ? 'Network' : networkBits === 0 ? 'Host' : `Mixed (${networkBits} network, ${hostBits} host)`;
      rows.push({
        index: index + 1,
        entered,
        enteredBinary: toBinary8(entered),
        networkBinary: toBinary8(network),
        networkBits,
        hostBits,
        role,
      });
    }
    return rows;
  }

  function rangeForNetwork(network, prefix) {
    const mask = prefixToMask(prefix);
    const wildcard = (~mask) >>> 0;
    const broadcast = (network | wildcard) >>> 0;
    const total = totalAddressesForPrefix(prefix);
    const pointToPoint = prefix >= 31;
    return {
      mask: intToIp(mask),
      wildcard: intToIp(wildcard),
      broadcast: intToIp(broadcast),
      firstHost: intToIp(pointToPoint ? network : network + 1),
      lastHost: intToIp(pointToPoint ? broadcast : broadcast - 1),
      usableHosts: usableHostsForPrefix(prefix),
      totalAddresses: total,
    };
  }

  function computeNetwork(ip, prefix) {
    const networkInt = (ip & prefixToMask(prefix)) >>> 0;
    const range = rangeForNetwork(networkInt, prefix);
    return {
      cidr: `${intToIp(networkInt)}/${prefix}`,
      address: intToIp(networkInt),
      prefix,
      broadcast: range.broadcast,
      mask: range.mask,
      wildcard: range.wildcard,
      firstHost: range.firstHost,
      lastHost: range.lastHost,
      usableHosts: range.usableHosts,
      totalAddresses: range.totalAddresses,
      networkBits: prefix,
      hostBits: 32 - prefix,
    };
  }

  function splitNetwork(networkInt, basePrefix, splitPrefix) {
    if (!Number.isInteger(splitPrefix) || splitPrefix <= basePrefix || splitPrefix > 32) {
      throw new RangeError('Split prefix must be more specific than the network prefix and at most 32.');
    }
    const total = 2 ** (splitPrefix - basePrefix);
    const shown = Math.min(total, MAX_SPLIT_ROWS);
    const size = 2 ** (32 - splitPrefix);
    const rows = [];
    for (let index = 0; index < shown; index += 1) {
      const subnet = (networkInt + index * size) >>> 0;
      const range = rangeForNetwork(subnet, splitPrefix);
      rows.push({
        index: index + 1,
        cidr: `${intToIp(subnet)}/${splitPrefix}`,
        network: intToIp(subnet),
        broadcast: range.broadcast,
        firstHost: range.firstHost,
        lastHost: range.lastHost,
        usableHosts: range.usableHosts,
      });
    }
    return {
      prefix: splitPrefix,
      total,
      shown,
      truncated: total > shown,
      rowLimit: MAX_SPLIT_ROWS,
      subnetSize: size,
      usableHosts: usableHostsForPrefix(splitPrefix),
      rows,
    };
  }

  function calculate(cidrText, splitText) {
    const cidr = parseCidr(cidrText);
    if (!cidr.ok) return { ok: false, errors: { cidr: cidr.error }, message: cidr.error };
    const split = parseSplitPrefix(splitText, cidr.prefix);
    if (!split.ok) return { ok: false, errors: { split: split.error }, message: split.error };
    const network = computeNetwork(cidr.value, cidr.prefix);
    const classification = classifyAddress(cidr.value);
    const octets = describeOctets(cidr.value, (cidr.value & prefixToMask(cidr.prefix)) >>> 0, cidr.prefix);
    const networkInt = (cidr.value & prefixToMask(cidr.prefix)) >>> 0;
    const splitPlan = split.value === null ? null : splitNetwork(networkInt, cidr.prefix, split.value);
    return {
      ok: true,
      result: {
        input: {
          cidr: `${cidr.address}/${cidr.prefix}`,
          address: cidr.address,
          prefix: cidr.prefix,
          splitPrefix: split.value,
        },
        network,
        classification,
        octets,
        split: splitPlan,
      },
    };
  }

  function plural(count, singular, pluralForm) {
    return count === 1 ? singular : pluralForm;
  }

  function buildText(result) {
    if (!result || !result.network) throw new Error('A valid result is required to build an export.');
    const n = result.network;
    const lines = [];
    lines.push('Netmask: IPv4 CIDR report');
    lines.push(`Entered CIDR: ${result.input.cidr}`);
    lines.push(`Split prefix: ${result.input.splitPrefix === null ? 'none' : `/${result.input.splitPrefix}`}`);
    lines.push('');
    lines.push(`Address profile (entered address ${result.input.address})`);
    lines.push(`  Class: ${result.classification.name} (first octet ${result.classification.firstOctet}, range ${result.classification.range})`);
    lines.push(`  Special ranges: ${result.classification.flags.length ? result.classification.flags.map((flag) => flag.label).join('; ') : 'none of the listed ranges matched'}`);
    lines.push('');
    lines.push('Network');
    const field = (label, value) => lines.push(`  ${`${label}:`.padEnd(17)}${value}`);
    field('Network CIDR', n.cidr);
    field('Network address', n.address);
    field('Broadcast', n.broadcast);
    field('Subnet mask', n.mask);
    field('Wildcard mask', n.wildcard);
    field('First host', n.firstHost);
    field('Last host', n.lastHost);
    field('Usable hosts', formatCount(n.usableHosts));
    field('Total addresses', formatCount(n.totalAddresses));
    field('Prefix', `/${n.prefix} (${n.networkBits} network ${plural(n.networkBits, 'bit', 'bits')}, ${n.hostBits} host ${plural(n.hostBits, 'bit', 'bits')})`);
    lines.push('');
    lines.push('Octet breakdown');
    lines.push('  Octet  Entered  Entered binary  Network binary  Bits');
    for (const octet of result.octets) {
      lines.push(`  ${String(octet.index).padEnd(5)}  ${String(octet.entered).padEnd(7)}  ${octet.enteredBinary.padEnd(14)}  ${octet.networkBinary.padEnd(14)}  ${octet.role}`);
    }
    lines.push('');
    if (!result.split) {
      lines.push('Equal subnet plan');
      lines.push('  No split planned.');
    } else {
      const split = result.split;
      lines.push(`Equal subnet plan: /${split.prefix}`);
      if (split.truncated) {
        lines.push(`  Splits ${n.cidr} into ${formatCount(split.total)} equal /${split.prefix} subnets; showing the first ${formatCount(split.shown)} (capped at ${formatCount(split.rowLimit)} rows).`);
      } else {
        lines.push(`  Splits ${n.cidr} into ${formatCount(split.total)} equal /${split.prefix} subnets; all ${formatCount(split.shown)} shown.`);
      }
      lines.push(`  Each subnet: ${formatCount(split.subnetSize)} ${plural(split.subnetSize, 'address', 'addresses')}, ${formatCount(split.usableHosts)} usable ${plural(split.usableHosts, 'host', 'hosts')}.`);
      lines.push('');
      lines.push('  #      Subnet             Broadcast          First host         Last host          Usable hosts');
      for (const row of split.rows) {
        lines.push(`  ${String(row.index).padEnd(6)} ${row.cidr.padEnd(18)} ${row.broadcast.padEnd(18)} ${row.firstHost.padEnd(18)} ${row.lastHost.padEnd(18)} ${formatCount(row.usableHosts)}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }

  function buildJson(result) {
    if (!result || !result.network) throw new Error('A valid result is required to build an export.');
    return `${JSON.stringify({
      tool: 'netmask',
      version: 1,
      input: result.input,
      network: result.network,
      classification: result.classification,
      octets: result.octets,
      split: result.split,
    }, null, 2)}\n`;
  }

  function buildExport(result, format) {
    if (!Object.hasOwn(EXPORT_FORMATS, format)) throw new RangeError(`Unknown export format: ${format}`);
    const meta = EXPORT_FORMATS[format];
    return {
      filename: meta.filename,
      mime: meta.mime,
      content: format === 'json' ? buildJson(result) : buildText(result),
    };
  }

  function initializeNetmask(doc) {
    const byId = (id) => doc.getElementById(id);
    const form = byId('nm-form');
    if (!form) return null;
    const els = {
      cidr: byId('nm-cidr'),
      split: byId('nm-split'),
      cidrError: byId('nm-cidr-error'),
      splitError: byId('nm-split-error'),
      example: byId('nm-example'),
      clear: byId('nm-clear'),
      status: byId('nm-status'),
      results: byId('nm-results'),
      meta: byId('nm-out-meta'),
      leadNote: byId('nm-lead-note'),
      network: byId('nm-out-network'),
      broadcast: byId('nm-out-broadcast'),
      mask: byId('nm-out-mask'),
      wildcard: byId('nm-out-wildcard'),
      first: byId('nm-out-first'),
      last: byId('nm-out-last'),
      usable: byId('nm-out-usable'),
      usableNote: byId('nm-out-usable-note'),
      total: byId('nm-out-total'),
      totalNote: byId('nm-out-total-note'),
      profileNote: byId('nm-profile-note'),
      tags: byId('nm-tags'),
      bits: byId('nm-bits'),
      bitsEmpty: byId('nm-bits-empty'),
      octetRegion: byId('nm-octet-region'),
      octetEmpty: byId('nm-octet-empty'),
      octetBody: byId('nm-octet-body'),
      splitSummary: byId('nm-split-summary'),
      splitNote: byId('nm-split-note'),
      splitRegion: byId('nm-split-region'),
      splitBody: byId('nm-split-body'),
      exportNote: byId('nm-export-note'),
      exportText: byId('nm-export-text'),
      exportJson: byId('nm-export-json'),
      copyText: byId('nm-copy-text'),
      downloadText: byId('nm-download-text'),
      copyJson: byId('nm-copy-json'),
      downloadJson: byId('nm-download-json'),
    };
    const view = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    let current = null;
    let revision = 0;
    let copySequence = 0;

    function setText(node, text) {
      if (node) node.textContent = text;
    }

    function setError(input, node, message) {
      if (message) {
        input.setAttribute('aria-invalid', 'true');
        node.textContent = message;
        node.hidden = false;
      } else {
        input.removeAttribute('aria-invalid');
        node.textContent = '';
        node.hidden = true;
      }
    }

    function setExports(result) {
      const enabled = Boolean(result);
      for (const button of [els.copyText, els.downloadText, els.copyJson, els.downloadJson]) button.disabled = !enabled;
      els.exportText.value = enabled ? buildText(result) : '';
      els.exportJson.value = enabled ? buildJson(result) : '';
      setText(els.exportNote, enabled
        ? 'Exports match the current result: netmask.txt (plain text) and netmask.json (JSON).'
        : 'Exports unlock when the network and split prefix are valid.');
    }

    function clearResults(statusText) {
      current = null;
      els.results.dataset.state = 'invalid';
      setText(els.meta, 'No valid network.');
      setText(els.leadNote, 'Host bits and totals appear for a valid entry.');
      for (const key of ['network', 'broadcast', 'mask', 'wildcard', 'first', 'last', 'usable', 'total']) setText(els[key], '—');
      setText(els.usableNote, 'Appears for a valid network.');
      setText(els.totalNote, 'Appears for a valid network.');
      setText(els.profileNote, 'Address profile appears for a valid entry.');
      els.tags.replaceChildren();
      els.bits.replaceChildren();
      els.bits.dataset.empty = 'true';
      els.bitsEmpty.hidden = false;
      els.octetBody.replaceChildren();
      els.octetRegion.hidden = true;
      els.octetEmpty.hidden = false;
      els.splitBody.replaceChildren();
      els.splitRegion.hidden = true;
      setText(els.splitSummary, 'No split planned');
      setText(els.splitNote, 'Fix the highlighted field to calculate a split plan.');
      setExports(null);
      els.status.dataset.state = 'invalid';
      els.status.textContent = statusText;
    }

    function usableNoteFor(result) {
      if (result.network.prefix === 32) return 'Host route: the single address counts as usable.';
      if (result.network.prefix === 31) return 'Point-to-point link (RFC 3021): both addresses are usable.';
      return 'Total addresses minus network and broadcast.';
    }

    function totalNoteFor(result) {
      if (result.network.prefix === 32) return 'One address in a /32.';
      if (result.network.prefix === 31) return 'Two addresses, both usable (RFC 3021).';
      return 'Includes network and broadcast addresses.';
    }

    function renderTags(result) {
      const fragment = doc.createDocumentFragment();
      const items = [`${result.classification.name} (${result.classification.range})`];
      for (const flag of result.classification.flags) items.push(flag.label);
      if (!result.classification.flags.length) {
        const muted = doc.createElement('li');
        muted.className = 'nm-tag nm-tag-muted';
        muted.textContent = 'No listed special-use range matched';
        fragment.append(muted);
      }
      for (const text of items) {
        const item = doc.createElement('li');
        item.className = 'nm-tag';
        item.textContent = text;
        fragment.append(item);
      }
      els.tags.replaceChildren(fragment);
    }

    function renderBits(result) {
      const fragment = doc.createDocumentFragment();
      const octets = result.network.address.split('.').map(Number);
      for (let index = 0; index < 4; index += 1) {
        const group = doc.createElement('div');
        group.className = 'nm-bit-octet';
        const row = doc.createElement('div');
        row.className = 'nm-bit-row';
        const binary = toBinary8(octets[index]);
        for (let bit = 0; bit < 8; bit += 1) {
          const cell = doc.createElement('span');
          const position = index * 8 + bit;
          cell.className = `nm-bit ${position < result.network.prefix ? 'is-net' : 'is-host'}`;
          cell.textContent = binary[bit];
          row.append(cell);
        }
        const label = doc.createElement('span');
        label.className = 'nm-bit-label';
        label.textContent = `${octets[index]}`;
        group.append(row, label);
        fragment.append(group);
      }
      els.bits.replaceChildren(fragment);
      els.bits.dataset.empty = 'false';
      els.bitsEmpty.hidden = true;
    }

    function renderOctets(result) {
      const fragment = doc.createDocumentFragment();
      for (const octet of result.octets) {
        const tr = doc.createElement('tr');
        const th = doc.createElement('th');
        th.scope = 'row';
        th.textContent = String(octet.index);
        tr.append(th);
        for (const value of [String(octet.entered), octet.enteredBinary, octet.networkBinary, octet.role]) {
          const td = doc.createElement('td');
          td.textContent = value;
          tr.append(td);
        }
        fragment.append(tr);
      }
      els.octetBody.replaceChildren(fragment);
      els.octetRegion.hidden = false;
      els.octetEmpty.hidden = true;
    }

    function splitNoteFor(split) {
      const each = `Each /${split.prefix} has ${formatCount(split.subnetSize)} ${plural(split.subnetSize, 'address', 'addresses')} and ${formatCount(split.usableHosts)} usable ${plural(split.usableHosts, 'host', 'hosts')}.`;
      if (split.truncated) {
        return `Showing the first ${formatCount(split.shown)} of ${formatCount(split.total)} subnets. ${each} The list is capped at ${formatCount(split.rowLimit)} rows; the total count is exact.`;
      }
      return `${each} All ${formatCount(split.shown)} subnets are listed.`;
    }

    function renderSplit(result) {
      const split = result.split;
      els.splitBody.replaceChildren();
      if (!split) {
        els.splitRegion.hidden = true;
        setText(els.splitSummary, 'No split planned');
        setText(els.splitNote, 'No split planned. Enter a more-specific prefix to list equal subnets.');
        return;
      }
      const fragment = doc.createDocumentFragment();
      for (const row of split.rows) {
        const tr = doc.createElement('tr');
        const th = doc.createElement('th');
        th.scope = 'row';
        th.textContent = String(row.index);
        tr.append(th);
        const subnet = doc.createElement('td');
        subnet.className = 'nm-cell-subnet';
        subnet.textContent = row.cidr;
        tr.append(subnet);
        for (const value of [row.broadcast, row.firstHost, row.lastHost, formatCount(row.usableHosts)]) {
          const td = doc.createElement('td');
          td.textContent = value;
          tr.append(td);
        }
        fragment.append(tr);
      }
      els.splitBody.replaceChildren(fragment);
      els.splitRegion.hidden = false;
      setText(els.splitSummary, `${formatCount(split.total)} equal /${split.prefix} ${plural(split.total, 'subnet', 'subnets')}`);
      setText(els.splitNote, splitNoteFor(split));
    }

    function statusFor(result) {
      const network = result.network;
      const hostText = `${formatCount(network.usableHosts)} usable ${plural(network.usableHosts, 'host', 'hosts')}`;
      if (!result.split) return `Valid: ${network.cidr} · ${hostText} · no split planned.`;
      const split = result.split;
      const shown = split.truncated ? `, first ${formatCount(split.shown)} shown` : '';
      return `Valid: ${network.cidr} · ${hostText} · ${formatCount(split.total)} equal /${split.prefix} subnets${shown}.`;
    }

    function renderValid(result) {
      current = result;
      els.results.dataset.state = 'valid';
      setText(els.meta, `Entered ${result.input.cidr}`);
      setText(els.leadNote, `${result.network.networkBits} network ${plural(result.network.networkBits, 'bit', 'bits')}, ${result.network.hostBits} host ${plural(result.network.hostBits, 'bit', 'bits')}; host bits cleared.`);
      setText(els.network, result.network.cidr);
      setText(els.broadcast, result.network.broadcast);
      setText(els.mask, result.network.mask);
      setText(els.wildcard, result.network.wildcard);
      setText(els.first, result.network.firstHost);
      setText(els.last, result.network.lastHost);
      setText(els.usable, formatCount(result.network.usableHosts));
      setText(els.total, formatCount(result.network.totalAddresses));
      setText(els.usableNote, usableNoteFor(result));
      setText(els.totalNote, totalNoteFor(result));
      setText(els.profileNote, `Address profile for the entered address ${result.input.address}. Labels describe that address, not every address in the network.`);
      renderTags(result);
      renderBits(result);
      renderOctets(result);
      renderSplit(result);
      setExports(result);
      els.status.dataset.state = 'valid';
      els.status.textContent = statusFor(result);
    }

    function update() {
      revision += 1;
      const outcome = calculate(els.cidr.value, els.split.value);
      if (!outcome.ok) {
        setError(els.cidr, els.cidrError, outcome.errors.cidr || '');
        setError(els.split, els.splitError, outcome.errors.split || '');
        clearResults(`Not calculated. ${outcome.message}`);
        return outcome;
      }
      setError(els.cidr, els.cidrError, '');
      setError(els.split, els.splitError, '');
      renderValid(outcome.result);
      return outcome;
    }

    function applyExample() {
      els.cidr.value = EXAMPLE.cidr;
      els.split.value = EXAMPLE.split;
      return update();
    }

    function applyClear() {
      els.cidr.value = '';
      els.split.value = '';
      update();
      els.cidr.focus();
      return null;
    }

    function download(format) {
      if (!current) return;
      const built = buildExport(current, format);
      const blob = new Blob([built.content], { type: built.mime });
      const url = URL.createObjectURL(blob);
      const link = doc.createElement('a');
      link.href = url;
      link.download = built.filename;
      link.rel = 'noopener';
      link.style.display = 'none';
      doc.body.append(link);
      link.click();
      link.remove();
      const schedule = view && typeof view.setTimeout === 'function' ? view.setTimeout.bind(view) : setTimeout;
      schedule(() => URL.revokeObjectURL(url), 1000);
      setText(els.exportNote, `${format === 'json' ? 'JSON' : 'Text'} download started: ${built.filename}.`);
    }

    function fallbackCopy(textarea) {
      if (!textarea || typeof textarea.select !== 'function') return false;
      textarea.focus();
      textarea.select();
      try {
        return typeof doc.execCommand === 'function' && doc.execCommand('copy');
      } catch (error) {
        return false;
      }
    }

    async function copy(format) {
      if (!current) return;
      const snapshot = current;
      const rev = revision;
      const sequence = ++copySequence;
      const built = buildExport(snapshot, format);
      const label = format === 'json' ? 'JSON' : 'Plain text';
      const textarea = format === 'json' ? els.exportJson : els.exportText;
      let copied = false;
      const clipboard = view && view.navigator ? view.navigator.clipboard : null;
      if (clipboard && typeof clipboard.writeText === 'function') {
        try {
          await clipboard.writeText(built.content);
          copied = true;
        } catch (error) {
          copied = false;
        }
      }
      if (!copied) copied = fallbackCopy(textarea);
      if (sequence !== copySequence || rev !== revision || current !== snapshot) return;
      setText(els.exportNote, copied
        ? `${label} copied to the clipboard (${built.filename} content).`
        : 'Clipboard is unavailable. Select the preview text and copy it manually.');
    }

    form.addEventListener('input', update);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      update();
    });
    els.example.addEventListener('click', applyExample);
    els.clear.addEventListener('click', applyClear);
    els.copyText.addEventListener('click', () => { copy('text'); });
    els.copyJson.addEventListener('click', () => { copy('json'); });
    els.downloadText.addEventListener('click', () => download('text'));
    els.downloadJson.addEventListener('click', () => download('json'));

    applyExample();
    return { update, applyExample, applyClear, copy, download };
  }

  const api = {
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
    initializeNetmask,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') initializeNetmask(document);
})(typeof globalThis !== 'undefined' ? globalThis : this);
