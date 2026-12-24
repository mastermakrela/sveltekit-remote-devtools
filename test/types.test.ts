import { expect, setDefaultTimeout, test } from 'bun:test';
import path from 'node:path';

const root = path.join(import.meta.dir, 'fixtures/types');
// type-checking Kit's types from cold is slow on a CI runner
setDefaultTimeout(30_000);

/** Runs in Node: TypeScript 7's sync API does not work in Bun */
function extract(compiler: string) {
	const code = `
		import { extract_types } from './src/node/types.ts';
		import { canonical } from './src/node/manifest.ts';
		import * as compilers from './src/node/typescript.ts';
		const root = ${JSON.stringify(root)};
		const types = extract_types(${compiler}, root, ['src/a.remote.ts']);
		const side = (info) => info && canonical(info.tree);
		console.log(JSON.stringify([...types].map(([key, t]) => [key.split('#')[1], [t.alias, side(t.input), side(t.output), side(t.validated)]])));`;
	const { stdout, stderr, exitCode } = Bun.spawnSync(['node', '--input-type=module', '-e', code], { cwd: path.join(import.meta.dir, '..') });
	if (exitCode !== 0) throw new Error(stderr.toString());
	return Object.fromEntries(JSON.parse(stdout.toString()));
}

const post = '{at:Date<>;id:number;pinned:(boolean|null);state:("draft"|"live");tags?:string[]}';

test.each([
	['the installed TypeScript 7', 'await compilers.load_compiler(root)'],
	['TypeScript 6', `compilers.typescript6((await import('@typescript/typescript6')).default, root)`]
])('input, output and validated types with %s', (_name, compiler) => {
	expect(extract(compiler)).toEqual({
		get_post: ['RemoteQueryFunction', 'string', post, 'string'],
		get_posts: ['RemoteQueryFunction', '{limit?:number}', `Map<string,${post}>`, '{limit:number}'],
		ticks: ['RemoteLiveQueryFunction', 'void', 'number', null],
		get_tree: ['RemoteQueryFunction', 'void', '{children:Tree[]}', null],
		pair: ['RemoteCommand', '[string,2]', 'void', '[string,2]'],
		sign_up: ['RemoteForm', '{email:string}', '{ok:true}', '{email:string}'],
		counts: ['RemoteQueryFunction', 'void', 'Record<string, number>', null],
		rows: ['RemoteQueryFunction', 'void', '[id: string, note?: string | undefined, ...rest: number[]]', null],
		wrapped: [null, 'bigint', 'string', null]
	});
});
