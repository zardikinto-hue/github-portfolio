(() => {
  'use strict';

  const fields = ['flow-title', 'actor', 'intent', 'state-before', 'state-working', 'state-blocked', 'state-complete', 'recovery', 'boundary'];
  const example = {
    'flow-title': 'Capture one observation',
    actor: 'Small teams collecting observations in the field',
    intent: 'Record one useful change so the next person can understand what happened.',
    'state-before': 'A blank capture prompt is visible with the last saved context nearby.',
    'state-working': 'The note appears immediately and shows that it is still local.',
    'state-blocked': 'The draft remains visible with a clear reason and a retry option.',
    'state-complete': 'The observation has a readable title and a visible handoff state.',
    recovery: 'Keep the draft on screen and let the person try again without losing intent.',
    boundary: 'Do not require a network connection for the first useful result.',
  };
  const placeholders = {
    'preview-title': 'Capture one observation',
    'preview-actor': 'A person on a small team',
    'preview-intent': 'Name the action and why it matters.',
    'preview-before': 'What is visible before the action?',
    'preview-working': 'What makes progress visible?',
    'preview-blocked': 'What stays visible when something goes wrong?',
    'preview-complete': 'What confirms the useful result?',
    'preview-recovery': 'How can the person recover or try again?',
    'preview-boundary': 'What promise must stay true?',
  };
  const readField = (id) => document.querySelector(`#${id}`).value.trim();
  const fieldText = (id, fallback) => readField(id) || fallback;
  const setStatus = (message) => { document.querySelector('#form-status').textContent = message; };

  function collectState() {
    return {
      title: fieldText('flow-title', placeholders['preview-title']),
      actor: fieldText('actor', placeholders['preview-actor']),
      intent: fieldText('intent', placeholders['preview-intent']),
      before: fieldText('state-before', placeholders['preview-before']),
      working: fieldText('state-working', placeholders['preview-working']),
      blocked: fieldText('state-blocked', placeholders['preview-blocked']),
      complete: fieldText('state-complete', placeholders['preview-complete']),
      recovery: fieldText('recovery', placeholders['preview-recovery']),
      boundary: fieldText('boundary', placeholders['preview-boundary']),
    };
  }

  function render() {
    const current = collectState();
    const targets = {
      'preview-title': current.title,
      'preview-actor': current.actor,
      'preview-intent': current.intent,
      'preview-before': current.before,
      'preview-working': current.working,
      'preview-blocked': current.blocked,
      'preview-complete': current.complete,
      'preview-recovery': current.recovery,
      'preview-boundary': current.boundary,
    };
    Object.entries(targets).forEach(([id, content]) => { document.querySelector(`#${id}`).textContent = content; });
  }

  function parseBriefline(markdown) {
    const sections = {};
    let section = '';
    markdown.split(/\r?\n/).forEach((line) => {
      const heading = line.match(/^##\s+(.+)$/);
      if (heading) { section = heading[1].trim().toLowerCase(); sections[section] = []; return; }
      if (section) sections[section].push(line);
    });
    const title = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();
    const audience = markdown.match(/^>\s*For:\s*(.+)$/m)?.[1]?.trim();
    const text = (name) => (sections[name] ?? []).join(' ').replace(/\s+/g, ' ').trim();
    return {
      'flow-title': title ? `${title} — interaction path` : '',
      actor: audience || '',
      intent: text('approach') || text('problem'),
      'state-before': text('problem'),
      'state-working': text('approach'),
      'state-blocked': 'The draft remains visible with a clear reason and a retry option.',
      'state-complete': text('outcome'),
      recovery: 'Keep the draft on screen and let the person try again without losing intent.',
      boundary: text('constraints'),
    };
  }

  function applyState(next) {
    fields.forEach((id) => { document.querySelector(`#${id}`).value = next[id] ?? ''; });
    render();
  }

  function markdown() {
    const current = collectState();
    return `# ${current.title}\n\nFor: ${current.actor}\n\n## Intent\n${current.intent}\n\n## State path\n\n### Before\n${current.before}\n\n### While it happens\n${current.working}\n\n### When it cannot continue\n${current.blocked}\n\n### When it is complete\n${current.complete}\n\n## Recovery\n${current.recovery}\n\n## Boundary\n${current.boundary}\n\n---\nDrafted with Statefold.\n`;
  }

  async function copyMarkdown() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(markdown());
      setStatus('Markdown copied to the clipboard.');
    } catch {
      setStatus('Copy is unavailable here. Use Download .md instead.');
    }
  }

  function downloadMarkdown() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([markdown()], { type: 'text/markdown' }));
    link.download = `${(readField('flow-title') || 'interaction-contract').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'interaction-contract'}.md`;
    link.click();
    URL.revokeObjectURL(link.href);
    setStatus('Markdown download prepared.');
  }

  fields.forEach((id) => {
    document.querySelector(`#${id}`).addEventListener('input', render);
    document.querySelector(`#${id}`).addEventListener('blur', () => setStatus('Contract preview updated.'));
  });
  document.querySelector('#brief-file').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (!file) return;
    applyState(parseBriefline(await file.text()));
    setStatus('Brief imported. Fill the blocked and recovery states to complete the contract.');
  });
  document.querySelector('#load-example').addEventListener('click', () => { applyState(example); setStatus('Example loaded. Edit any state to make it yours.'); });
  document.querySelector('#clear-form').addEventListener('click', () => { document.querySelector('#statefold-form').reset(); render(); setStatus('The contract is clear. Start with one moment.'); });
  document.querySelector('#copy-contract').addEventListener('click', copyMarkdown);
  document.querySelector('#download-contract').addEventListener('click', downloadMarkdown);
  document.querySelector('#print-contract').addEventListener('click', () => window.print());
  render();
})();
