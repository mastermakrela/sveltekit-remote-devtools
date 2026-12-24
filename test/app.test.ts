// Runs the built package inside a small Kit app: what `vite dev` serves, and that `vite build` ships none of it.
import { beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import type { RemoteManifest } from '../src/node/manifest.ts';

const repo = path.join(import.meta.dir, '..');
const app = path.join(import.meta.dir, 'fixtures/app');

function run(command: string[], cwd: string, env: Record<string, string> = {}) {
	const { stdout, stderr, exitCode } = Bun.spawnSync(command, { cwd, env: { ...process.env, ...env } });
	if (exitCode !== 0) throw new Error(`${command.join(' ')}\n${stdout}\n${stderr}`);
	return stdout.toString();
}

interface Served {
	manifest: RemoteManifest;
	added: { type: string };
	events: Array<Record<string, unknown>>;
	page: string;
	foreign_host: number;
}
const serve = (env?: Record<string, string>): Served => JSON.parse(run(['node', '../serve.js'], app, env));

// every test starts Vite, which takes longer than Bun's 5 s on a cold CI runner
setDefaultTimeout(30_000);

beforeAll(() => {
	run(['node', 'node_modules/typescript/bin/tsc', '-p', 'tsconfig.json'], repo);
});

test('dev server: manifest, call events, explorer page, Host check', () => {
	const { manifest, added, events, page, foreign_host } = serve();

	expect(manifest.typesError).toBeUndefined();
	expect(manifest.functions.map((f) => [f.name, f.kind, f.source, f.validation.mode, f.signature])).toEqual([
		['unreachable', 'query', 'static', 'none', 'read void → number'],
		['count', 'query', 'runtime', 'none', 'read void → number'],
		['add', 'command', 'runtime', 'standard-schema', 'write number → {total:number}'],
		['add_unchecked', 'command', 'runtime', 'unchecked', 'write number → {total:number}'],
		['reset', 'form', 'runtime', 'none', 'write void → void']
	]);
	expect(manifest.files.map((f) => [f.file, f.error, f.importedBy])).toEqual([
		['src/lib/broken.remote.ts', 'no database', []],
		['src/routes/count.remote.ts', undefined, ['src/routes/+page.svelte']]
	]);
	expect(manifest.duplicates).toHaveLength(2);

	expect(added.type).toBe('result');
	const [count, add] = manifest.functions.filter((f) => ['count', 'add'].includes(f.name)).map((f) => f.id);
	expect(events.map((e) => [e.id, e.origin, e.outcome, e.args, e.result, e.refreshed])).toEqual([
		[count, 'ssr', 'ok', { text: '-1', truncated: false }, { text: '[0]', truncated: false }, []],
		[add, 'http', 'ok', { text: '[2]', truncated: false }, { text: '[{"total":1},2]', truncated: false }, [`${count}/`]],
		[count, 'http', 'ok', { text: '-1', truncated: false }, { text: '[2]', truncated: false }, []]
	]);

	expect(page).toContain('virtual:sveltekit-remote-devtools/page');
	expect(foreign_host).toBe(403);
});

test('without types nothing is reported as a duplicate', () => {
	const { manifest } = serve({ NO_TYPES: '1' });
	expect(manifest.functions.length).toBeGreaterThan(1);
	expect(manifest.duplicates).toEqual([]);
});

test('a production build contains none of the devtools', () => {
	run(['node', path.join(repo, 'node_modules/vite/bin/vite.js'), 'build'], app, { NODE_ENV: 'production' });
	const output = path.join(app, '.svelte-kit/output');
	const files = fs.readdirSync(output, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
	expect(files.length).toBeGreaterThan(10);
	const leaks = files.map((f) => path.join(f.parentPath, f.name)).filter((f) => /virtual:sveltekit-remote-devtools|__remote-devtools|SK_REMOTE_DEVTOOLS|remote-devtools\.(emit|validator)/.test(fs.readFileSync(f, 'utf8')));
	expect(leaks).toEqual([]);
});
