import type { RemoteCommand, RemoteForm, RemoteLiveQueryFunction, RemoteQueryFunction } from '@sveltejs/kit';

export interface Post {
	id: number;
	tags?: string[];
	state: 'draft' | 'live';
	pinned: boolean | null;
	at: Date;
}

interface Tree {
	children: Tree[];
}

export declare const get_post: RemoteQueryFunction<string, Promise<Post>, string>;
export declare const get_posts: RemoteQueryFunction<{ limit?: number }, Map<string, Post>, { limit: number }>;
export declare const ticks: RemoteLiveQueryFunction<void, AsyncIterable<number>>;
export declare const get_tree: RemoteQueryFunction<void, Tree>;
export declare const pair: RemoteCommand<readonly [string, 2], void>;
export declare const sign_up: RemoteForm<{ email: string }, { ok: true }>;
export declare const counts: RemoteQueryFunction<void, Record<string, number>>;
export declare const rows: RemoteQueryFunction<void, [id: string, note?: string, ...rest: number[]]>;
export declare const wrapped: (id: bigint) => Promise<string>;
