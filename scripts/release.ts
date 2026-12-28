/*
 * A release, in two steps around the push (docs/testing.md, „Release“):
 *
 *   bun run release --check      before the push: version and tag, then the browser tests slowed
 *                                down (`e2e:slow`) – what else only fails on GitHub
 *   bun run release notes.md     after it: waits for a green CI on the pushed commit (starts one if
 *                                there is none), publishes, waits for the image
 *   … --dry-run                  says what it would do; starts and publishes nothing
 *
 * It never pushes. Anything not in order ends it before something is public.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const REPO = 'eigen-hq/eigen-office';
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const check = args.includes('--check');
const notes = args.find((arg) => !arg.startsWith('--'));

const stop = (why: string): never => {
  console.error(`✗ ${why}`);
  process.exit(1);
};
const say = (what: string) => console.info(`• ${what}`);
const read = (command: string, ...rest: string[]) =>
  execFileSync(command, rest, { encoding: 'utf8' }).trim();
const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

interface Run {
  id: number;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
}
const runsOf = (workflow: string, query: string) =>
  (
    JSON.parse(read('gh', 'api', `repos/${REPO}/actions/workflows/${workflow}/runs?${query}`)) as {
      workflow_runs: Run[];
    }
  ).workflow_runs;

/** Until it has ended; asked again when the line drops. */
async function ended(id: number): Promise<Run> {
  for (let failed = 0; ;) {
    try {
      const run = JSON.parse(read('gh', 'api', `repos/${REPO}/actions/runs/${id}`)) as Run;
      if (run.status === 'completed') return run;
      failed = 0;
    } catch (error) {
      if (++failed > 10) throw error;
    }
    await wait(20);
  }
}

/** The first run `find` gives, looked for up to five minutes. */
async function appears(what: string, find: () => Run | undefined): Promise<Run> {
  for (let tries = 0; tries < 30; tries++) {
    const run = find();
    if (run) return run;
    await wait(10);
  }
  return stop(`${what} did not start: https://github.com/${REPO}/actions`);
}

async function greenCi(sha: string) {
  const runs = runsOf('ci.yml', `head_sha=${sha}`);
  const green = runs.find((run) => run.conclusion === 'success');
  if (green) return say(`CI is green: ${green.html_url}`);
  // One under way is waited for: a second one would cancel it.
  let run = runs.find((one) => one.status !== 'completed');
  if (!run && runs[0] && runs[0].conclusion !== 'cancelled')
    stop(`CI is red on this commit: ${runs[0].html_url}`);
  if (dry) return say(run ? `would wait for CI: ${run.html_url}` : 'would start CI and wait');
  if (!run) {
    const known = new Set(runs.map((one) => one.id));
    read('gh', 'workflow', 'run', 'ci.yml', '--repo', REPO, '--ref', 'main');
    run = await appears('CI', () =>
      runsOf('ci.yml', `head_sha=${sha}`).find((one) => !known.has(one.id)),
    );
  }
  say(`waiting for CI: ${run.html_url}`);
  if ((await ended(run.id)).conclusion !== 'success') stop(`CI failed: ${run.html_url}`);
  say('CI is green');
}

/** Its platforms, as the registry gives them to anyone who asks. */
async function imageOf(version: string): Promise<string[]> {
  const name = REPO;
  const { token } = (await (
    await fetch(`https://ghcr.io/token?scope=repository:${name}:pull`)
  ).json()) as { token: string };
  const answer = await fetch(`https://ghcr.io/v2/${name}/manifests/${version}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.oci.image.index.v1+json',
    },
  });
  if (!answer.ok) return [];
  const { manifests } = (await answer.json()) as {
    manifests: { platform: { architecture: string } }[];
  };
  return manifests.map((one) => one.platform.architecture).filter((arch) => arch !== 'unknown');
}

const sha = read('git', 'rev-parse', 'HEAD');
const version = /^ {2}version: *['"]?([^'"\n]+?)['"]? *$/m.exec(
  read('git', 'show', 'HEAD:cell.yaml'),
)?.[1];
if (!version) throw new Error('cell.yaml names no version');
const tag = `v${version}`;
if (read('git', 'ls-remote', '--tags', 'origin', `refs/tags/${tag}`))
  stop(`${tag} is out already: raise the version in cell.yaml and commit it`);
say(`${tag} from ${sha.slice(0, 9)}`);

if (check) {
  if (read('git', 'status', '--porcelain'))
    stop('uncommitted changes here: the tests would check something else than what is pushed');
  if (dry) say('would run the slowed browser tests');
  else if (spawnSync('bun', ['run', 'e2e:slow'], { stdio: 'inherit' }).status !== 0)
    stop('the slowed browser tests failed');
  say(`ready to push, then: bun run release notes.md`);
  process.exit(0);
}

if (!notes || !existsSync(notes)) stop('no file with the release notes: bun run release notes.md');
if (read('git', 'ls-remote', 'origin', 'refs/heads/main').split('\t')[0] !== sha)
  stop('main on GitHub is another commit: `bun run release --check`, then push');
await greenCi(sha);
if (dry) {
  say(`would publish ${tag} and wait for its image`);
  process.exit(0);
}

const started = new Date(Date.now() - 60_000).toISOString();
say(
  read(
    ...(['gh', 'release', 'create', tag, '--repo', REPO, '--target', sha] as const),
    ...['--title', `Eigen Office ${version}`, '--notes-file', notes!, '--latest'],
  ),
);
const publish = await appears('Publish', () =>
  runsOf('publish.yml', `event=release&branch=${tag}`).at(0),
);
if ((await ended(publish.id)).conclusion !== 'success')
  stop(`published, but its checks failed – no image: ${publish.html_url}`);
const release = await appears('Release', () =>
  runsOf('release.yml', `event=workflow_run&created=%3E%3D${started}`).at(0),
);
say(`building the image: ${release.html_url}`);
if ((await ended(release.id)).conclusion !== 'success')
  stop(`published, but the image failed: ${release.html_url}`);
const platforms = await imageOf(version);
if (!platforms.length) stop(`published, but ghcr.io/${REPO}:${version} is not there`);
say(`ghcr.io/${REPO}:${version} is there (${platforms.join(', ')})`);
