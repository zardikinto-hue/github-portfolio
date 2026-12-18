import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { URL_WORKS_MAX_LENGTH, parseUrl, serializeUrl, updateParam, removeParam, addParam, makeExportText, makeExportJson } = require('../url-works.js');

test('parses absolute HTTP URLs and preserves duplicate query entries', () => {
  const parsed = parseUrl('https://example.test/search?q=red+fox&q=blue%20bird&tag=one#results');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.host, 'example.test');
  assert.deepEqual(parsed.params, [{ name: 'q', value: 'red fox' }, { name: 'q', value: 'blue bird' }, { name: 'tag', value: 'one' }]);
  assert.equal(parsed.fragment, 'results');
});

test('rejects invalid schemes, relative URLs, credentials and oversized input', () => {
  const loginUrl = ['https:', '//', 'account', ':', 'pass', '@', 'example.test'].join('');
  const mailUrl = ['mailto:', 'note', '@', 'example.test'].join('');
  for (const value of ['example.test/path', 'ftp://example.test/file', mailUrl, loginUrl]) assert.equal(parseUrl(value).ok, false);
  assert.match(parseUrl(loginUrl).error, /credentials|secret/i);
  assert.match(parseUrl('x'.repeat(URL_WORKS_MAX_LENGTH + 1)).error, /4,096/);
});

test('edits, removes and adds query rows with URLSearchParams encoding', () => {
  let model = parseUrl('https://example.test/?q=a+b&q=two#frag');
  model = updateParam(model, 0, 'space key', 'a+b & c');
  model = removeParam(model, 1);
  model = addParam(model, 'q', 'new value');
  assert.equal(serializeUrl(model), 'https://example.test/?space+key=a%2Bb+%26+c&q=new+value#frag');
});

test('exports current URL structure as text and JSON', () => {
  const model = parseUrl('http://example.test/a?x=1&x=2#top');
  assert.match(makeExportText(model), /Query parameters: 2/);
  assert.deepEqual(JSON.parse(makeExportJson(model)).query, [{ name: 'x', value: '1' }, { name: 'x', value: '2' }]);
  assert.equal(serializeUrl(null), null);
});
