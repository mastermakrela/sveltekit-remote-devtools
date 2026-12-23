import { query } from '$app/server';

export const unreachable = query(async () => 1);

throw new Error('no database');
