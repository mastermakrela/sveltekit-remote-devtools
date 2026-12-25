import { sveltekit } from '@sveltejs/kit/vite';
import { remoteDevtools } from '../../../dist/index.js';

export default {
	logLevel: 'error',
	plugins: [sveltekit({ compilerOptions: { experimental: { async: true } }, experimental: { remoteFunctions: true } }), remoteDevtools({ types: !process.env.NO_TYPES })]
};
