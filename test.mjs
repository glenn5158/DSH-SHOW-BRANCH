import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { apply, readGitHead } from './index.js';

const git = process.platform === 'win32' ? 'git.exe' : 'git';
const subprocess = {
  resolveExecutable: async name => { assert.equal(name, 'git'); return git; },
  spawn({ argv, cwd, env, signal }) {
    let text = '';
    const merged = { ...process.env, ...env };
    for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
    const done = new Promise((resolve, reject) => {
      execFile(argv[0], argv.slice(1), { cwd, env: merged, signal, timeout: 3000, encoding: 'utf8' }, (error, stdout) => {
        text = stdout;
        if (!error || typeof error.code === 'number') resolve({ exitCode: error?.code ?? 0 });
        else reject(error);
      });
    });
    return { done, collected: { stdout: { readFrom: () => ({ text, lossy: false }) } } };
  },
};
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-composer-branch-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'repo with spaces');
  mkdirSync(repo);
  const run = (...args) => execFileSync(git, args, { cwd: repo, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  run('init', '-b', 'main');
  return { root, repo, run };
}
const runCheck = cwd => readGitHead(subprocess, cwd, AbortSignal.timeout(3000));

test('reads initial and switched branches, nested repos, worktrees, detached HEAD, and non-repositories', async t => {
  const { root, repo, run } = fixture(t);
  assert.deepEqual(await runCheck(repo), { kind: 'branch', value: 'main' });
  run('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '--allow-empty', '-m', 'test');
  run('switch', '-c', 'feature/example');
  const nested = join(repo, 'src');
  mkdirSync(nested);
  assert.deepEqual(await runCheck(nested), { kind: 'branch', value: 'feature/example' });
  const worktree = join(root, 'other worktree');
  run('worktree', 'add', '-b', 'worktree/example', worktree);
  assert.deepEqual(await runCheck(worktree), { kind: 'branch', value: 'worktree/example' });
  assert.deepEqual(await runCheck(repo), { kind: 'branch', value: 'feature/example' });
  run('switch', '--detach');
  assert.deepEqual(await runCheck(repo), { kind: 'detached', value: run('rev-parse', '--short=8', 'HEAD') });
  assert.equal(await runCheck(root), null);
});

test('route admits only the browser peer and only a session id, then reads the server-side session directory', async t => {
  const { repo } = fixture(t);
  let route, dispose, unregistered = false, lookedUp = 0;
  apply({
    effect(callback) { dispose = callback(); },
    webServer: { register(value) { route = value; return () => { unregistered = true; }; } },
    connection: {
      admit(request) {
        const id = request.headers.get('x-test-peer');
        return id ? { peer: { id } } : { rejection: 401 };
      },
      browserPeer: { id: 'browser' },
    },
    sessionQuery: { inspectSession(id, getter) { lookedUp++; return getter({ id }); } },
    workingDirectory: { get(session) { assert.equal(session.id, 'example-1'); return repo; } },
    subprocess,
  });
  t.after(async () => { await dispose(); assert.equal(unregistered, true); });
  const request = (query, peer, method) => route.resource(new Request(`http://localhost${route.path}?${query}`, {
    method, headers: peer ? { 'x-test-peer': peer } : {},
  }));
  assert.equal((await request('session=example-1')).status, 401);
  assert.equal((await request('session=example-1', 'not-browser')).status, 403);
  assert.equal((await request('session=example-1', 'browser', 'POST')).status, 405);
  assert.equal((await request('session=..%2Fabc', 'browser')).status, 400);
  assert.equal(lookedUp, 0);
  const response = await request('session=example-1&cwd=untrusted', 'browser');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { kind: 'branch', value: 'main' });
  assert.equal(lookedUp, 1);
});
