// Runs the fixture app's dev server and prints what test/app.test.ts checks. In Node, as TypeScript 7 needs it.
import { request } from 'node:http';
import { createServer } from 'vite';

const root = new URL('./app', import.meta.url).pathname;
process.chdir(root);
const server = await createServer({ root, server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const { port } = server.httpServer.address();
const get = (path, init) => fetch(`http://127.0.0.1:${port}${path}`, init);

await (await get('/')).text(); // for the SSR call in `events`
const manifest = await (await get('/__remote-devtools/manifest.json')).json();
const { stringify } = await import('devalue');
const add = manifest.functions.find((f) => f.name === 'add');
const payload = Buffer.from(stringify(2)).toString('base64url');
const response = await get(add.http.url, {
	method: 'POST',
	headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
	body: JSON.stringify({ payload, refreshes: [] })
});
const added = await response.json();
const events = await (await get('/__remote-devtools/events.json')).json();
const page = await (await get('/__remote-devtools/')).text();
// fetch does not let a script set Host
const foreign_host = await new Promise((resolve) =>
	request({ port, host: '127.0.0.1', path: '/__remote-devtools/events.json', headers: { host: 'evil.example' } }, (res) => resolve(res.statusCode)).end()
);

console.log(JSON.stringify({ manifest, added, events, page, foreign_host }));
await server.close();
process.exit(0);
