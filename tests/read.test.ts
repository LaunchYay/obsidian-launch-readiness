import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { ask, type Got } from '../src/ask';
import { look } from '../src/check';
import { noteName, words, writeNote } from '../src/note';

interface Case { name: string; at: string; html: string[]; code?: number; kind?: string; robots?: string; there?: Record<string, [number, string, number?]> }
const cases = JSON.parse(readFileSync('tests/cases.json', 'utf8')) as Case[];
const said = JSON.parse(readFileSync('tests/said.json', 'utf8')) as Record<string, string[][]>;
// The seconds, the kind of apostrophes and an error's own words are other ones in Python.
const bare = ([level, check, found]: string[]) => [level, check, (found ?? '').replace(/"/g, "'").replace(/ in \d+\.\d s, .*$/, '').replace(/^no answer: .*/, 'no answer')].join(' | ');

test(`the ${cases.length} made-up pages of launch-readiness, said the same as there`, async () => {
	for (const c of cases) {
		const get = async (url: string | URL, limit = 3000000): Promise<Got> => {
			const at = String(url), own = at === c.at;
			const [code, body, pad = 0] = own ? ([c.code ?? 200, ''] as [number, string, number?]) : (c.there?.[at] ?? [404, '']);
			const bytes = own ? Buffer.from(c.html.join('\n')) : Buffer.from(body, 'base64');
			const headers: Record<string, string> = own ? { 'content-type': c.kind ?? 'text/html; charset=utf-8', ...(c.robots ? { 'x-robots-tag': c.robots } : {}) } : {};
			const all = Buffer.concat([bytes, Buffer.alloc(Math.max(0, pad - bytes.length))]);
			return { status: code, final: at, headers: code > 0 ? headers : {}, body: code >= 200 && code < 300 ? all.subarray(0, limit) : Buffer.alloc(0), why: 'x' };
		};
		const now = (await look(c.at, 25, get)).results.map((x) => bare([x.level, x.check, x.found]));
		assert.deepEqual(now, (said[c.name] ?? []).map(bare), c.name);
	}
});

test('one GET: packed, sent on, cut off, gone, nobody there', async () => {
	const server = http.createServer((q, a) => {
		if (q.url === '/from') { a.writeHead(302, { location: '/packed' }); a.end(); }
		else if (q.url === '/packed') { a.writeHead(200, { 'content-encoding': 'gzip', 'content-type': 'text/html' }); a.end(gzipSync('hello')); }
		else if (q.url === '/round') { a.writeHead(302, { location: '/round' }); a.end(); }
		else if (q.url === '/long') { a.writeHead(200); a.end('x'.repeat(100000)); }
		else { a.writeHead(404); a.end('no'); }
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const got = await ask(at + '/from');
	assert.deepEqual([got.status, got.final, got.body.toString()], [200, at + '/packed', 'hello']);
	assert.equal((await ask(at + '/long', 10)).body.length, 10);
	assert.equal((await ask(at + '/gone')).status, 404);
	assert.equal((await ask(at + '/round')).status, 0);
	server.close();
	server.closeAllConnections();
	assert.equal((await ask('http://127.0.0.1:1')).status, -1);
});

test('the note', () => {
	const note = writeNote({ url: 'https://acme.example/', read: true, results: [
		{ level: 'mend', check: 'own links', found: 'https://acme.example/a_b_c (404)' },
		{ level: 'look', check: 'title', found: "a #tag, a [[link]] and ![x](https://bad.example/p.png) <b>" },
		{ level: 'ok', check: 'robots.txt', found: 'lets in Googlebot' },
	] }, '2026-12-30');
	assert.ok(note.startsWith('---\nlaunch-check: "https://acme.example/"\nchecked: 2026-12-30\n---\n\n**1 thing to mend before a launch.**\n'));
	assert.ok(note.includes('- [ ] **own links**: https://acme.example/a_b_c \\(404\\)'));
	assert.ok(note.includes('a \\#tag, a \\[\\[link\\]\\] and \\!\\[x\\]\\(https://bad.example/p.png\\) \\<b\\>'));
	assert.ok(note.includes('## Fine\n\n- **robots.txt**'));
	assert.equal(words('one\n# two'), 'one \\# two');
	assert.equal(noteName('http://localhost:3000/x', '2026-12-30'), 'Launch check localhost 3000 2026-12-30');
});
