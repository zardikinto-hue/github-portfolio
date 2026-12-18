const URL_WORKS_MAX_LENGTH = 4096;

function parseUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return { ok: false, error: 'Enter an absolute http:// or https:// URL.' };
  const input = value.trim();
  if (input.length > URL_WORKS_MAX_LENGTH) return { ok: false, error: `URL must be ${URL_WORKS_MAX_LENGTH.toLocaleString('en-US')} characters or fewer.` };
  let url;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, error: 'That is not a valid absolute URL. Include http:// or https://.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, error: 'Only absolute http:// and https:// URLs are supported.' };
  if (url.username || url.password) return { ok: false, error: 'URLs with credentials are rejected so you do not accidentally export a secret.' };
  return {
    ok: true,
    protocol: url.protocol,
    host: url.host,
    path: url.pathname,
    fragment: url.hash.slice(1),
    hasQuery: url.search.length > 0,
    params: Array.from(url.searchParams.entries()).map(([name, value]) => ({ name, value })),
  };
}

function cloneParams(params) {
  return Array.isArray(params) ? params.map((param) => ({ name: String(param.name ?? ''), value: String(param.value ?? '') })) : [];
}

function updateParam(model, index, name, value) {
  if (!model || !Number.isInteger(index) || index < 0 || index >= model.params.length) return model;
  const params = cloneParams(model.params);
  params[index] = { name: String(name ?? ''), value: String(value ?? '') };
  return { ...model, params };
}

function removeParam(model, index) {
  if (!model || !Number.isInteger(index) || index < 0 || index >= model.params.length) return model;
  const params = cloneParams(model.params);
  params.splice(index, 1);
  return { ...model, params, hasQuery: params.length > 0 || model.hasQuery };
}

function addParam(model, name = '', value = '') {
  if (!model) return model;
  return { ...model, params: [...cloneParams(model.params), { name: String(name), value: String(value) }], hasQuery: true };
}

function serializeUrl(model) {
  if (!model || (model.protocol !== 'http:' && model.protocol !== 'https:')) return null;
  let url;
  try {
    url = new URL(`${model.protocol}//${model.host}`);
  } catch {
    return null;
  }
  url.pathname = model.path || '/';
  const params = cloneParams(model.params);
  url.search = new URLSearchParams(params.map((param) => [param.name, param.value])).toString();
  url.hash = model.fragment ? `#${model.fragment}` : '';
  return url.href;
}

function makeExportText(model) {
  const output = serializeUrl(model);
  if (!output) return null;
  const lines = ['URL Works export', `URL: ${output}`, `Protocol: ${model.protocol.slice(0, -1)}`, `Host: ${model.host}`, `Path: ${model.path}`, `Fragment: ${model.fragment || '(none)'}`, `Query parameters: ${model.params.length}`, ''];
  model.params.forEach((param, index) => lines.push(`${index + 1}. ${param.name} = ${param.value}`));
  return lines.join('\n');
}

function makeExportJson(model) {
  const output = serializeUrl(model);
  if (!output) return null;
  return JSON.stringify({ url: output, protocol: model.protocol.slice(0, -1), host: model.host, path: model.path, fragment: model.fragment, query: cloneParams(model.params) }, null, 2);
}

if (typeof module !== 'undefined' && module.exports) module.exports = { URL_WORKS_MAX_LENGTH, parseUrl, serializeUrl, updateParam, removeParam, addParam, makeExportText, makeExportJson };

if (typeof document !== 'undefined') initializeUrlWorks(document);

function initializeUrlWorks(doc) {
  const input = doc.querySelector('#url-input');
  const form = doc.querySelector('#url-form');
  const status = doc.querySelector('#url-status');
  const output = doc.querySelector('#url-output');
  const rows = doc.querySelector('#query-rows');
  const emptyQuery = doc.querySelector('#empty-query');
  const facts = doc.querySelector('#url-facts');
  const addButton = doc.querySelector('#add-query');
  const copyText = doc.querySelector('#copy-url-text');
  const copyJson = doc.querySelector('#copy-url-json');
  const downloadText = doc.querySelector('#download-url-text');
  const downloadJson = doc.querySelector('#download-url-json');
  let model = null;

  function setExports(enabled) {
    [copyText, copyJson, downloadText, downloadJson].forEach((button) => { button.disabled = !enabled; });
  }

  function renderFacts() {
    facts.replaceChildren();
    if (!model) return;
    [['Protocol', model.protocol.slice(0, -1)], ['Host', model.host], ['Path', model.path], ['Fragment', model.fragment || '(none)']].forEach(([label, value]) => {
      const item = doc.createElement('div');
      item.className = 'url-fact';
      const heading = doc.createElement('dt');
      heading.textContent = label;
      const detail = doc.createElement('dd');
      detail.textContent = value;
      item.append(heading, detail);
      facts.append(item);
    });
  }

  function renderRows() {
    rows.replaceChildren();
    if (!model) { emptyQuery.hidden = false; return; }
    emptyQuery.hidden = model.params.length > 0;
    model.params.forEach((param, index) => {
      const row = doc.createElement('tr');
      const nameCell = doc.createElement('td');
      const name = doc.createElement('input');
      name.type = 'text'; name.maxLength = 512; name.value = param.name; name.setAttribute('aria-label', `Parameter ${index + 1} name`);
      const valueCell = doc.createElement('td');
      const value = doc.createElement('input');
      value.type = 'text'; value.maxLength = 2048; value.value = param.value; value.setAttribute('aria-label', `Parameter ${index + 1} value`);
      const actionCell = doc.createElement('td');
      const remove = doc.createElement('button');
      remove.type = 'button'; remove.className = 'quiet-button'; remove.textContent = 'Remove'; remove.setAttribute('aria-label', `Remove parameter ${index + 1}`);
      name.addEventListener('input', () => { model = updateParam(model, index, name.value, value.value); renderOutput(); });
      value.addEventListener('input', () => { model = updateParam(model, index, name.value, value.value); renderOutput(); });
      remove.addEventListener('click', () => {
        const nextIndex = index + 1 < model.params.length ? index + 1 : index - 1;
        model = removeParam(model, index); renderRows(); renderOutput();
        const target = nextIndex >= 0 ? rows.children[nextIndex]?.querySelector('input') : addButton;
        target?.focus();
      });
      nameCell.append(name); valueCell.append(value); actionCell.append(remove); row.append(nameCell, valueCell, actionCell); rows.append(row);
    });
  }

  function setStatus(message) {
    if (status.textContent !== message) status.textContent = message;
  }

  function renderOutput(message) {
    const serialized = serializeUrl(model);
    output.textContent = serialized || '';
    setExports(Boolean(serialized));
    addButton.disabled = !serialized;
    if (message) setStatus(message);
    else if (serialized) setStatus(`${model.params.length} query parameter${model.params.length === 1 ? '' : 's'} ready. Output is inert text.`);
  }

  function inspect() {
    const parsed = parseUrl(input.value);
    if (!parsed.ok) {
      model = null; renderFacts(); renderRows(); renderOutput(); setStatus(parsed.error); input.setAttribute('aria-invalid', 'true'); return;
    }
    model = parsed; input.removeAttribute('aria-invalid'); renderFacts(); renderRows(); renderOutput();
  }

  function copy(kind) {
    const content = kind === 'json' ? makeExportJson(model) : makeExportText(model);
    if (!content || !navigator.clipboard?.writeText) { setStatus('Clipboard access is unavailable here. Use a download instead.'); return; }
    navigator.clipboard.writeText(content).then(() => { setStatus(`${kind === 'json' ? 'JSON' : 'Text'} export copied.`); }).catch(() => { setStatus('Clipboard access is unavailable here. Use a download instead.'); });
  }

  function download(kind) {
    const content = kind === 'json' ? makeExportJson(model) : makeExportText(model);
    if (!content) return;
    const json = kind === 'json';
    const objectUrl = URL.createObjectURL(new Blob([content], { type: `${json ? 'application/json' : 'text/plain'};charset=utf-8` }));
    const link = doc.createElement('a'); link.href = objectUrl; link.download = `url-works.${json ? 'json' : 'txt'}`; doc.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus(`${json ? 'JSON' : 'Text'} download prepared.`);
  }

  input.addEventListener('input', inspect);
  form.addEventListener('submit', (event) => { event.preventDefault(); inspect(); });
  addButton.addEventListener('click', () => {
    if (!model) { setStatus('Enter a valid URL before adding a parameter.'); return; }
    model = addParam(model); renderRows(); renderOutput('New query parameter added.'); rows.lastElementChild?.querySelector('input')?.focus();
  });
  copyText.addEventListener('click', () => copy('text')); copyJson.addEventListener('click', () => copy('json')); downloadText.addEventListener('click', () => download('text')); downloadJson.addEventListener('click', () => download('json'));
  doc.querySelector('#load-url-example').addEventListener('click', () => { input.value = 'https://example.test/search?q=red+fox&q=blue%20bird&tag=one#results'; inspect(); });
  inspect();
}
