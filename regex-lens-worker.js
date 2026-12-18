const MAX_INPUT_LENGTH = 100000;
const MAX_PATTERN_LENGTH = 2048;
const MAX_MATCHES = 1000;
const MAX_RESULT_CHARACTERS = 200000;
const MAX_CAPTURE_VALUES = 20000;
const STANDARD_FLAGS = 'dgimsuvy';

function advanceStringIndex(input, index, unicode) {
  if (!unicode) return index + 1;
  const first = input.charCodeAt(index);
  const second = input.charCodeAt(index + 1);
  return first >= 0xd800 && first <= 0xdbff && second >= 0xdc00 && second <= 0xdfff ? index + 2 : index + 1;
}

function supportedFlags(flags) {
  if (typeof flags !== 'string' || !/^[dgimsuvy]*$/.test(flags) || new Set(flags).size !== flags.length) return false;
  try {
    new RegExp('', flags);
    return true;
  } catch {
    return false;
  }
}

function validateInput(pattern, flags, input) {
  if (typeof pattern !== 'string' || pattern.length > MAX_PATTERN_LENGTH) throw new Error('Pattern must be 2,048 characters or fewer.');
  if (typeof input !== 'string' || input.length > MAX_INPUT_LENGTH) throw new Error('Sample must be 100,000 characters or fewer.');
  if (!supportedFlags(flags)) throw new Error(`Flags must be unique standard browser flags: ${STANDARD_FLAGS.split('').join(' ')}.`);
}

function captureValue(value) {
  return value === undefined ? null : value;
}

function runRegex(pattern, flags, input) {
  validateInput(pattern, flags, input);
  let regex;
  try {
    regex = new RegExp(pattern, flags);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'The pattern is not valid.');
  }

  const matches = [];
  const global = flags.includes('g') || flags.includes('y');
  let capped = false;
  let usedCharacters = 0;
  let usedCaptures = 0;
  const addMatch = (match) => {
    const captureCount = match.length - 1;
    let characterCount = match[0].length;
    for (let index = 1; index < match.length; index += 1) if (typeof match[index] === 'string') characterCount += match[index].length;
    if (usedCharacters + characterCount > MAX_RESULT_CHARACTERS || usedCaptures + captureCount > MAX_CAPTURE_VALUES) {
      throw new Error('Result exceeded the local 200,000-character or 20,000-capture limit. Narrow the pattern or sample.');
    }
    usedCharacters += characterCount;
    usedCaptures += captureCount;
    const named = Object.fromEntries(Object.keys(match.groups || {}).map((name) => [name, captureValue(match.groups[name])]));
    matches.push({
      index: match.index,
      match: match[0],
      captures: Array.prototype.slice.call(match, 1).map(captureValue),
      named,
    });
  };

  if (!global) {
    const match = regex.exec(input);
    if (match) addMatch(match);
  } else {
    while (true) {
      const match = regex.exec(input);
      if (!match) break;
      if (matches.length === MAX_MATCHES) {
        capped = true;
        break;
      }
      addMatch(match);
      if (match[0] === '') {
        const nextIndex = advanceStringIndex(input, regex.lastIndex, regex.unicode || regex.unicodeSets);
        regex.lastIndex = nextIndex;
      }
      if (regex.lastIndex > input.length) break;
    }
  }
  return { matches, capped };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { MAX_INPUT_LENGTH, MAX_PATTERN_LENGTH, MAX_MATCHES, MAX_RESULT_CHARACTERS, MAX_CAPTURE_VALUES, STANDARD_FLAGS, advanceStringIndex, supportedFlags, validateInput, runRegex };

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('message', (event) => {
    const payload = event.data || {};
    try {
      const result = runRegex(payload.pattern, payload.flags, payload.input);
      self.postMessage({ id: payload.id, ok: true, pattern: payload.pattern, flags: payload.flags, ...result });
    } catch (error) {
      self.postMessage({ id: payload.id, ok: false, error: error instanceof Error ? error.message : 'The pattern could not run.' });
    }
  });
}
