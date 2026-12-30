// One GET, as a stranger does it. Obsidian's own requestUrl doesn't say where a page ended after being sent on, and that is one of the things to look at.
import * as http from 'http';
import * as https from 'https';
import * as zlib from 'zlib';

const AGENT = 'Mozilla/5.0 (compatible; launch-readiness/1.1; +https://github.com/LaunchYay/launch-readiness)';
const HOPS = 10;
const WAIT = 15000;

export interface Got {
	/** 0: nobody can say, -1: there is no such place. */
	status: number;
	final: string;
	headers: Record<string, string>;
	body: Buffer;
	why?: string;
}

function once(url: URL, limit: number): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
	return new Promise((resolve, reject) => {
		const request = (url.protocol === 'http:' ? http : https).get(url, { headers: { 'User-Agent': AGENT, Accept: '*/*', 'Accept-Encoding': 'gzip, deflate, br' } }, (response) => {
			const status = response.statusCode ?? 0;
			const headers: Record<string, string> = {};
			for (const [name, value] of Object.entries(response.headers)) headers[name] = Array.isArray(value) ? value.join(', ') : (value ?? '');
			const parts: Buffer[] = [];
			let size = 0;
			const end = (): void => {
				resolve({ status, headers, body: Buffer.concat(parts).subarray(0, limit) });
				request.destroy();
			};
			if (status < 200 || status > 299) {
				end();
				return;
			}
			const packed = headers['content-encoding'];
			const open = packed === 'gzip' ? zlib.createGunzip() : packed === 'br' ? zlib.createBrotliDecompress() : packed === 'deflate' ? zlib.createInflate() : undefined;
			const body: NodeJS.ReadableStream = open ? response.pipe(open) : response;
			body.on('data', (part: Buffer) => {
				parts.push(part);
				size += part.length;
				if (size >= limit) end();
			});
			body.on('end', end);
			body.on('error', reject);
			response.on('error', reject);
		});
		request.setTimeout(WAIT, () => request.destroy(new Error('it took too long')));
		request.on('error', reject);
	});
}

export async function ask(address: string | URL, limit = 3000000): Promise<Got> {
	let url = new URL(address);
	try {
		for (let hop = 0; hop <= HOPS; hop++) {
			const got = await once(url, limit);
			const next = got.headers.location;
			if (got.status < 300 || got.status > 399 || !next) return { ...got, final: url.href };
			url = new URL(next, url);
			if (!/^https?:$/.test(url.protocol)) throw new Error(`it is sent on to ${url.protocol}`);
		}
		throw new Error('it is sent on again and again');
	} catch (error) {
		const { code, message } = error as { code?: string; message?: string };
		return { status: ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED'].includes(code ?? '') ? -1 : 0, final: url.href, headers: {}, body: Buffer.alloc(0), why: message || code || 'no answer' };
	}
}
