import type { StandardSchemaV1 } from '@standard-schema/spec';
import { command, form, query } from '$app/server';

const positive: StandardSchemaV1<number> = {
	'~standard': {
		version: 1,
		vendor: 'fixture',
		validate: (value) => (typeof value === 'number' && value > 0 ? { value } : { issues: [{ message: 'Not a positive number' }] })
	}
};

let total = 0;

export const count = query(async () => total);

export const add = command(positive, async (by) => {
	total += by;
	void count().refresh();
	return { total };
});

export const add_unchecked = command('unchecked', async (by: number) => ({ total: total + by }));

export const reset = form(async () => {
	total = 0;
});
