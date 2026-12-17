const fields = ['project-title', 'audience', 'problem', 'approach', 'outcome', 'constraints'];
const example = {
  'project-title': 'Harbor Notes',
  audience: 'Small teams collecting observations in the field',
  problem: 'Useful details disappear into chat threads before anyone can act on them.',
  approach: 'A quiet, offline-first notebook that makes one observation easy to capture, review and hand off.',
  outcome: 'The next person can understand what changed and what deserves attention.',
  constraints: 'Keep the first version calm, keyboard-friendly and usable without a network connection.',
};
const placeholders = {
  'preview-title-text': 'Untitled project',
  'preview-audience': 'An audience will give the idea a useful edge.',
  'preview-problem': 'Start by naming the friction in plain language.',
  'preview-approach': 'Describe the smallest useful shape you can make.',
  'preview-outcome': 'Choose a visible sign that the work helped.',
  'preview-constraints': 'Keep the boundaries visible while the idea grows.',
};
const value = (id) => document.querySelector(`#${id}`).value.trim();
const text = (id, fallback) => value(id) || fallback;
const setStatus = (message) => { document.querySelector('#form-status').textContent = message; };

function state() {
  return {
    title: text('project-title', placeholders['preview-title-text']),
    audience: text('audience', placeholders['preview-audience']),
    problem: text('problem', placeholders['preview-problem']),
    approach: text('approach', placeholders['preview-approach']),
    outcome: text('outcome', placeholders['preview-outcome']),
    constraints: text('constraints', placeholders['preview-constraints']),
  };
}

function render() {
  const current = state();
  document.querySelector('#preview-title-text').textContent = current.title;
  document.querySelector('#preview-audience').textContent = current.audience;
  document.querySelector('#preview-problem').textContent = current.problem;
  document.querySelector('#preview-approach').textContent = current.approach;
  document.querySelector('#preview-outcome').textContent = current.outcome;
  document.querySelector('#preview-constraints').textContent = current.constraints;
}

function markdown() {
  const current = state();
  return `# ${current.title}\n\n> For: ${current.audience}\n\n## Problem\n${current.problem}\n\n## Approach\n${current.approach}\n\n## Outcome\n${current.outcome}\n\n## Constraints\n${current.constraints}\n\n---\nDrafted with Briefline.\n`;
}

function loadValues(values) {
  fields.forEach((id) => { document.querySelector(`#${id}`).value = values[id] ?? ''; });
  render();
}

async function copyMarkdown() {
  const content = markdown();
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(content);
    setStatus('Markdown copied to the clipboard.');
  } catch {
    setStatus('Copy is unavailable here. Use Download .md instead.');
  }
}

function downloadMarkdown() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([markdown()], { type: 'text/markdown' }));
  link.download = `${(value('project-title') || 'project-brief').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project-brief'}.md`;
  link.click();
  URL.revokeObjectURL(link.href);
  setStatus('Markdown download prepared.');
}

fields.forEach((id) => document.querySelector(`#${id}`).addEventListener('input', render));
fields.forEach((id) => document.querySelector(`#${id}`).addEventListener('blur', () => setStatus('Preview updated.')));
document.querySelector('#load-example').addEventListener('click', () => { loadValues(example); setStatus('Example loaded. Edit any line to make it yours.'); });
document.querySelector('#clear-form').addEventListener('click', () => { document.querySelector('#brief-form').reset(); render(); setStatus('The draft is clear. Start with one sentence.'); });
document.querySelector('#copy-markdown').addEventListener('click', copyMarkdown);
document.querySelector('#download-markdown').addEventListener('click', downloadMarkdown);
document.querySelector('#print-brief').addEventListener('click', () => window.print());
render();
