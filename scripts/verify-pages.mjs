import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_FILES } from './build-public.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = 'zardikinto-hue/github-portfolio';
const site = 'https://zardikinto-hue.github.io/github-portfolio/';
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'portfolio-pages-verifier' };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const normalize = (text) => text.replace(/\r\n/g, '\n');

async function main() {
  if (process.argv.length > 3) throw new Error('Usage: node scripts/verify-pages.mjs [commit-sha]');
  const sha = process.argv[2] || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Use a full 40-character commit SHA.');
  const expected = new Map();
  for (const name of PUBLIC_FILES) expected.set(name, normalize(await readFile(join(root, '_site', name), 'utf8')));
  const deadline = Date.now() + 180000;
  let run;
  let lastStatus;
  while (Date.now() < deadline) {
    const response = await fetch(`https://api.github.com/repos/${repository}/actions/runs?head_sha=${sha}&per_page=1`, { headers, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Workflow API returned ${response.status}.`);
    const data = await response.json();
    run = data.workflow_runs?.[0];
    const status = run?.status || 'waiting for workflow';
    if (status !== lastStatus) { console.log(`Workflow: ${status}.`); lastStatus = status; }
    if (run?.status === 'completed') break;
    await pause(5000);
  }
  if (run?.head_sha !== sha || run?.conclusion !== 'success') throw new Error(`Workflow did not succeed: ${run?.status || 'missing'}/${run?.conclusion || 'pending'}.`);
  console.log(`PASS workflow ${run.html_url}`);
  for (const [name, text] of expected) {
    let matched = false;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await fetch(`${site}${name}?release=${sha}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      matched = response.status === 200 && normalize(await response.text()) === text;
      if (matched) break;
      await pause(3000);
    }
    if (!matched) throw new Error(`Published content mismatch: ${name}.`);
  }
  console.log(`PASS ${expected.size} published files match the generated site.`);
}

main().catch((error) => { console.error(/^(Published|Workflow|Usage|Use a full)/.test(error.message) ? error.message : 'Pages verification failed; check the local build and connection.'); process.exitCode = 1; });
