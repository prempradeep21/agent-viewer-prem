#!/usr/bin/env node
/**
 * Demo: a main agent works through the repo, runs commands/searches (status
 * bubbles), and dispatches two labelled sub-agent "kids" mid-way. Kids do
 * their tasks, go quiet, then run home to the main agent and disappear.
 * Each session carries a fake transcript so the roster's token counters tick.
 *
 *   node demo.js            (targets http://localhost:4600, or AGENTVIEW_PORT)
 *
 * Files are picked from the server's own /tree, so it works whatever
 * directory the server is watching.
 */
const path = require('path');
const os = require('os');
const fs = require('fs');
const PORT = process.env.AGENTVIEW_PORT || 4600;
const BASE = `http://127.0.0.1:${PORT}`;

/* fake transcripts: appended before every event so token tallies grow live */
const transcripts = new Map();
function transcriptFor(session) {
  let t = transcripts.get(session);
  if (!t) {
    t = path.join(os.tmpdir(), `agentview-demo-${session}-${process.pid}.jsonl`);
    fs.writeFileSync(t, '');
    transcripts.set(session, t);
  }
  fs.appendFileSync(t, JSON.stringify({
    type: 'assistant',
    message: {
      usage: {
        input_tokens: 400 + Math.floor(Math.random() * 900),
        output_tokens: 150 + Math.floor(Math.random() * 500),
        cache_read_input_tokens: 8000 + Math.floor(Math.random() * 30000),
        cache_creation_input_tokens: Math.floor(Math.random() * 1500),
      },
    },
  }) + '\n');
  return t;
}

async function post(session, tool, file, extra = {}) {
  try {
    await fetch(`${BASE}/event`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        session, tool, phase: 'pre', file,
        transcript: transcriptFor(session),
        ...extra,
      }),
    });
    console.log(`${session.padEnd(10)}  ${tool.padEnd(9)}  ${file ? path.basename(file) : extra.detail || ''}`);
  } catch (e) {
    console.error('server not reachable:', e.message);
    process.exit(1);
  }
}

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

(async () => {
  // the /events hello frame carries the watch dir; /tree gives us real files
  let helloEv;
  try {
    const es = await fetch(`${BASE}/events`, { signal: AbortSignal.timeout(2000) });
    const reader = es.body.getReader();
    const { value } = await reader.read();
    reader.cancel();
    helloEv = JSON.parse(new TextDecoder().decode(value).replace(/^data: /, '').split('\n')[0]);
  } catch (e) {
    console.error(`no agentview server on :${PORT}:`, e.message);
    process.exit(1);
  }
  const A = (rel) => path.join(helloEv.watchDir, rel);

  const tree = await fetch(`${BASE}/tree`).then(r => r.json());
  const byDir = new Map();
  (function walk(n) {
    for (const c of n.children || []) {
      if (c.type === 'file') {
        if (!byDir.has(n.path)) byDir.set(n.path, []);
        byDir.get(n.path).push(c.path);
      } else walk(c);
    }
  })(tree);
  const dirs = [...byDir.keys()];
  if (!dirs.length) { console.error('watched tree has no files'); process.exit(1); }
  const pick = (i, j) => byDir.get(dirs[i % dirs.length])[j % byDir.get(dirs[i % dirs.length]).length];

  console.log(`demo starting — watch http://localhost:${PORT}\n`);

  const script = [
    [1.0, () => post('main-agent', 'Read', A(pick(0, 0)))],
    [2.5, () => post('main-agent', 'Bash', null, { detail: 'install dependencies' })],
    [2.5, () => post('main-agent', 'Grep', null, { detail: 'computeLayout' })],
    [2.0, () => post('main-agent', 'Edit', A(pick(0, 1)))],
    // main announces a sub-agent, then the new session appears → labelled roster row
    [2.0, () => post('main-agent', 'Task', null, { detail: 'explore the render pipeline', subagentType: 'Explore' })],
    [1.0, () => post('kid-1', 'Read', A(pick(1, 0)))],
    [0.5, () => post('main-agent', 'Task', null, { detail: 'fix the flaky test', subagentType: 'general' })],
    [1.0, () => post('kid-2', 'Read', A(pick(2, 0)))],
    [2.0, () => post('kid-1', 'Grep', null, { detail: 'renderCity' })],
    [1.0, () => post('main-agent', 'Read', A(pick(3, 0)))],
    [1.5, () => post('kid-1', 'Edit', A(pick(1, 1)))],
    [1.0, () => post('kid-2', 'Edit', A(pick(2, 1)))],
    [2.0, () => post('kid-2', 'Write', A(pick(2, 0)))],
    [1.0, () => post('main-agent', 'WebFetch', null, { detail: 'api.github.com' })],
    [2.0, () => post('kid-1', 'Edit', A(pick(4, 0)))],
    // kids go quiet here → they run home and vanish
    [3.0, () => post('main-agent', 'Read', A(pick(5, 0)))],
    [4.0, () => post('main-agent', 'Edit', A(pick(0, 2)))],
    [4.0, () => post('main-agent', 'Write', A(pick(0, 0)))],
  ];
  for (const [wait, fn] of script) {
    await sleep(wait);
    await fn();
  }
  console.log('\ndemo finished (kids will run home a few seconds after their last task)');
})();
