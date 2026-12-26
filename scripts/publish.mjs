// Puts the finished build on the gh-pages branch, which GitHub Pages serves. Run with: npm run publish-site
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const url = git('.', 'remote', 'get-url', 'origin'), who = ['user.name', 'user.email'].map(k => git('.', 'config', k)), from = git('.', 'rev-parse', '--short', 'HEAD'), dir = mkdtempSync(join(tmpdir(), 'swingarc-'));
try {
  cpSync('dist', dir, { recursive: true }); writeFileSync(join(dir, '.nojekyll'), '');
  git(dir, 'init', '-q', '-b', 'gh-pages'); git(dir, 'config', 'user.name', who[0]); git(dir, 'config', 'user.email', who[1]); git(dir, 'config', 'core.autocrlf', 'false'); git(dir, 'config', 'http.postBuffer', '104857600'); /* the video and body tracker are big */
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', `Site built from ${from}`); git(dir, 'push', '-qf', url, 'gh-pages'); console.log(`Published ${from}`);
} finally { rmSync(dir, { recursive: true, force: true }); }
