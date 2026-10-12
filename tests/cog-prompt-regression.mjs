import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const script = new URL('../scripts/cog-tools.mjs', import.meta.url).pathname;
const ptyScript = new URL('./cog-prompt-pty.py', import.meta.url).pathname;
const wrapper = process.env.COG_PROMPT_WRAPPER || '/home/jdog/.local/bin/cog-prompt';

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'cog-prompt-gate-'));
  const bin = path.join(root, 'bin');
  await mkdir(bin);
  await writeFile(path.join(bin, 'cognitive-ai'), `#!${process.execPath}\nprocess.exit(0);\n`, { mode: 0o755 });
  await writeFile(path.join(bin, 'python3'), `#!${process.execPath}
import {readFileSync, writeFileSync} from 'node:fs';
const input=JSON.parse(readFileSync(0, 'utf8'));
writeFileSync(process.env.COG_PROMPT_TEST_INPUT, JSON.stringify(input));
if(process.env.COG_PROMPT_TEST_FAILURE==='error') {console.error('model unavailable');process.exit(1);}
if(process.env.COG_PROMPT_TEST_FAILURE==='slow') {setTimeout(()=>console.log('{}'),1000);}
else console.log(JSON.stringify({model:'local-test:latest',prompt:process.env.COG_PROMPT_TEST_FAILURE==='empty'?'':'Repair the requested controls; validate them before deployment.'}));
`, { mode: 0o755 });
  const store = path.join(root, 'store');
  await mkdir(store);
  await writeFile(path.join(store, 'INDEX.md'), 'Known memory context');
  return { root, store, env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH,
    COGAI_STORE: store, COG_PROMPT_TEST_INPUT: path.join(root, 'input.json') } };
}

function run(f, input, env = {}) {
  return spawnSync(process.execPath, [script, 'prompt'], { input, encoding: 'utf8',
    timeout: 3000, env: { ...f.env, ...env } });
}

async function saved(f) {
  return readdir(path.join(f.store, '.logs')).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
}

test('piped input without approval prints a draft and exits cleanly without saving', async () => {
  const f = await fixture();
  const r = run(f, 'Repair MM controls\n');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /PROPOSED PROMPT/);
  assert.match(r.stdout, /Draft model: local-test:latest/);
  assert.match(r.stdout, /Not authorized/);
  assert.deepEqual(await saved(f), []);
  const sent = JSON.parse(await readFile(path.join(f.root, 'input.json'), 'utf8'));
  assert.equal(sent.task, 'Repair MM controls');
  assert.match(sent.context, /Known memory context/);
});

test('explicit approval saves the displayed draft but never executes the requested task', async () => {
  const f = await fixture();
  const sentinel = path.join(f.root, 'executed');
  const r = run(f, `touch ${sentinel}\nyes\n`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Authorized prompt saved:/);
  const files = await saved(f);
  assert.equal(files.length, 1);
  const text = await readFile(path.join(f.store, '.logs', files[0]), 'utf8');
  assert.match(text, /Repair the requested controls/);
  await assert.rejects(readFile(sentinel), { code: 'ENOENT' });
});

test('refusal and malformed approval cannot authorize', async () => {
  for (const answer of ['n', 'maybe', 'YES PLEASE']) {
    const f = await fixture();
    const r = run(f, `task\n${answer}\n`);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Not authorized/);
    assert.deepEqual(await saved(f), []);
  }
});

test('empty input and generator failures preserve denial and report the cause', async () => {
  for (const [input, mode, error] of [['\n', '', /a work request is required/],
    ['task\ny\n', 'error', /model unavailable/], ['task\ny\n', 'empty', /empty prompt/]]) {
    const f = await fixture();
    const r = run(f, input, { COG_PROMPT_TEST_FAILURE: mode });
    assert.equal(r.status, 1);
    assert.match(r.stderr, error);
    assert.doesNotMatch(r.stderr, /Cannot read properties of undefined/);
    assert.deepEqual(await saved(f), []);
  }
});

test('installed wrapper defaults to the local development profile and preserves explicit overrides', async () => {
  const f = await fixture();
  const fakeNode = path.join(f.root, 'bin', 'node');
  await writeFile(fakeNode, `#!${process.execPath}\nconsole.log(JSON.stringify({dev:process.env.COGAI_DEV,gpu:process.env.COGAI_PROMPT_NUM_GPU,args:process.argv.slice(2)}));\n`, { mode: 0o755 });
  for (const value of [undefined, '0', '1']) {
    const env = { ...f.env };
    if (value === undefined) delete env.COGAI_DEV;
    else env.COGAI_DEV = value;
    delete env.COGAI_PROMPT_NUM_GPU;
    if (value === '0') env.COGAI_PROMPT_NUM_GPU = '3';
    const r = spawnSync('bash', [wrapper], { env, encoding: 'utf8', timeout: 3000 });
    assert.equal(r.status, 0, r.stderr);
    const output = JSON.parse(r.stdout);
    assert.equal(output.dev, value ?? '1');
    assert.equal(output.gpu, value === '0' ? '3' : '0');
    assert.equal(output.args[1], 'prompt');
  }
});

test('generation timeout cannot save an approval', async () => {
  const f = await fixture();
  const r = run(f, 'task\ny\n', { COG_PROMPT_TEST_FAILURE: 'slow', COGAI_PROMPT_TIMEOUT_MS: '100' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /timed out.*nothing was authorized/);
  assert.deepEqual(await saved(f), []);
});

test('interactive approval, refusal, and EOF follow the same explicit gate', async () => {
  for (const answer of ['y', 'n', 'EOF']) {
    const f = await fixture();
    const r = spawnSync('/usr/bin/python3', [ptyScript, process.execPath, script, answer],
      { env: f.env, encoding: 'utf8', timeout: 4000 });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /PROPOSED PROMPT/);
    assert.equal((await saved(f)).length, answer === 'y' ? 1 : 0);
    assert.match(r.stdout, answer === 'y' ? /Authorized prompt saved/ : /Not authorized/);
  }
});
