import { execFileSync } from 'node:child_process';
import { repoRoot } from './office';

/** `bun run e2e:bundle`: the app built once, before the first test. */
export default function build() {
  execFileSync('bun', ['run', '--cwd', 'apps/web', 'vite', 'build', '--logLevel', 'warn'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
}
