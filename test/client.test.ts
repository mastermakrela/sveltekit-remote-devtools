import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { compile, VERSION } from 'svelte-5.25/compiler';
import manifest from '../package.json';
import { format_type } from '../src/client/format.ts';

const ui = path.join(import.meta.dir, '../src/client/ui');

test('every component compiles with the oldest Svelte the peer range allows', () => {
	expect(manifest.peerDependencies.svelte).toBe(`^${VERSION}`);
	const components = fs.readdirSync(ui).filter((f) => f.endsWith('.svelte'));
	expect(components.length).toBeGreaterThan(0);
	for (const file of components) compile(fs.readFileSync(path.join(ui, file), 'utf8'), { filename: file, generate: 'client' });
});

test('format_type quotes property names that are not identifiers', () => {
	const type = { kind: 'primitive', name: 'string' } as const;
	const properties = [{ name: 'content-type', optional: false, type }, { name: 'id', optional: true, type }];
	expect(format_type({ kind: 'object', properties })).toBe('{\n  "content-type": string;\n  id?: string;\n}');
});
