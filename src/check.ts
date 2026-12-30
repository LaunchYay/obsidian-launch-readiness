// Looks at a home page the way a stranger, a chat app and a search engine get it.
// It only reads (GET): the page, its share picture, its robots.txt and its own links.
// The same rules as https://github.com/LaunchYay/launch-readiness, whose cases it is tested on.
import { ask, type Got } from './ask';

export type Level = 'mend' | 'look' | 'ok' | 'unread';

export interface Finding {
	level: Level;
	check: string;
	found: string;
}

export interface Report {
	url: string;
	read: boolean;
	results: Finding[];
}

interface Page {
	meta: Record<string, string>;
	rel: Record<string, string>;
	links: string[];
	h1: number;
	lang: string;
	title: string;
	text: string;
}

const DEFAULT = /^(?:vite(?: app| \+ [\p{L}\p{N}_+ ]+)?|create next app|react app|home(?: ?page)?|untitled(?: document)?|document|index)$/iu;
const VAGUE = /^home(?: ?page)?\s*[•·|:–—-]\s/i;
const UNFINISHED = /[Ll][Oo][Rr][Ee][Mm] [Ii][Pp][Ss][Uu][Mm]|\bTODO\b|\bFIXME\b/g; // "todo" is Spanish for "all"
const EXAMPLE = /your (?:company|product|tagline) here|john doe|jane doe|acme inc/gi;
const WALL = /just a moment|attention required|checking your browser|security check|(are|re) (you )?(a )?human|not a robot|you a robot|robot check|client challenge|access denied|(request|page|you) (was |were |has been |have been )?(rejected|blocked|denied)|captcha|one moment|please wait|bot verification|human verification|ddos/i;
const WALL_CODE = /_cf_chl_opt|_Incapsula_Resource|captcha-delivery\.com|px-captcha|sgcaptcha|awsWafCookieDomainList/;
const SEARCH_ROBOTS = ['Googlebot', 'Bingbot', 'OAI-SearchBot'];
const PICTURE_MOST = 5000000;
const WHATSAPP = 600;

/** Whether an answer says that a page isn't there, or that its server fails. Any other error can be about who asks: a person may get it. */
const broken = (status: number): boolean => status === 404 || status === 410 || (status >= 500 && status < 600 && status !== 503);

/** Whether a robots.txt lets a robot open a path: its own group, or else the one for all. The longest rule wins, and of two as long the one that allows (RFC 9309). */
type Rule = [string, string];

export function letsIn(robots: string, name: string, path: string): boolean {
	const mine: Rule[] = [], everybody: Rule[] = [];
	let here: Rule[][] = [], listing = false, named = false;
	for (const line of robots.replace(/^\ufeff/, '').split(/\r\n|\r|\n/)) {
		const [, k, v] = /^([^:]*):(.*)$/.exec(line.split('#')[0] ?? '') || [];
		if (k === undefined || v === undefined) continue;
		const key = k.trim().toLowerCase(), value = v.trim();
		if (key === 'user-agent') {
			const who = (value.split('/')[0] ?? '').toLowerCase();
			if (!listing) here = [];
			if (who === name.toLowerCase()) { here.push(mine); named = true; } else if (who === '*') here.push(everybody);
			listing = true;
		} else if (['allow', 'disallow', 'crawl-delay', 'content-signal'].includes(key)) {
			listing = false;
			if (value && /allow$/.test(key)) for (const group of here) group.push([key, value]);
		}
	}
	let best = -1, allowed = true;
	for (const [key, rule] of named ? mine : everybody) {
		const end = rule.endsWith('$');
		const how = new RegExp('^' + rule.replace(/\$+$/, '').split('*').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (end ? '$' : ''));
		if (how.test(path) && (rule.length > best || (rule.length === best && key === 'allow'))) { best = rule.length; allowed = key === 'allow'; }
	}
	return allowed;
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', ndash: '–', mdash: '—', copy: '©', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', euro: '€', pound: '£' };
const plain = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all: string, e: string) => {
	const n = e[0] !== '#' ? NaN : e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
	return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ENTITY[e.toLowerCase()] || all;
});

export function read(html: string): Page {
	const p: Page = { meta: {}, rel: {}, links: [], h1: 0, lang: '', title: '', text: '' };
	html = html.replace(/<!--[\s\S]*?-->/g, ' ');
	const head = html.replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');
	const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head);
	p.title = t ? plain(t[1] ?? '').replace(/\s+/g, ' ').trim() : '';
	const bare = html.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
	const attributes = (s: string) => {
		const a: Record<string, string> = {};
		for (const m of s.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) a[(m[1] ?? '').toLowerCase()] = plain(m[2] ?? m[3] ?? m[4] ?? '');
		return a;
	};
	for (const m of bare.matchAll(/<(html|meta|link|a|h1)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
		const a = attributes(m[2] ?? '');
		const tag = (m[1] ?? '').toLowerCase();
		if (tag === 'html') p.lang = a.lang || '';
		else if (tag === 'h1') p.h1++;
		else if (tag === 'a') { if (a.href !== undefined) p.links.push(a.href.trim()); }
		else if (tag === 'meta') { const n = (a.property || a.name || '').toLowerCase(); if (n && !(n in p.meta)) p.meta[n] = (a.content || '').trim(); }
		else for (const r of (a.rel || '').toLowerCase().split(/\s+/)) if (r && !(r in p.rel)) p.rel[r] = a.href || '';
	}
	p.text = plain(bare.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, ' ').replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, ' ')).replace(/\s+/g, ' ').trim();
	return p;
}

/** The site of an address, to compare it: with www or without it is the same one. */
const site = (address: string | URL): string => new URL(address).host.replace(/^www\./, '');

/** Width and height of a PNG, GIF, JPEG or WebP, or undefined. */
export function size(b: Buffer): [number, number] | undefined {
	try {
		if (b.subarray(0, 8).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))) return [b.readUInt32BE(16), b.readUInt32BE(20)];
		if (b.toString('latin1', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
		if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
			const kind = b.toString('latin1', 12, 16);
			if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
			if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1]; }
			if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
		}
		if (b[0] === 0xff && b[1] === 0xd8) {
			let i = 2;
			while (i + 9 < b.length) {
				const m = b[i + 1] ?? 0;
				if (b[i] !== 0xff || m === 0xff) i++;
				else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
				else if ((m >= 0xd0 && m <= 0xd9) || m === 1) i += 2;
				else i += 2 + b.readUInt16BE(i + 2);
			}
		}
	} catch { /* too short */ }
	return undefined;
}

/** All findings for one page. */
export async function look(address: string, most = 25, get: (url: string | URL, limit?: number) => Promise<Got> = ask): Promise<Report> {
	/** Once more when it failed: it may have been a moment. */
	const sure = async (at: string | URL, limit?: number): Promise<Got> => {
		const got = await get(at, limit);
		return got.status < 0 || (got.status >= 500 && broken(got.status)) ? get(at, limit) : got;
	};
	const url = /^https?:\/\//i.test(address) ? address : (/^(localhost|127\.|\[::1\])/i.test(address) ? 'http://' : 'https://') + address;
	const results: Finding[] = [];
	const say = (level: Level, check: string, found: string): void => {
		results.push({ level, check, found });
	};
	const start = Date.now();
	const page = await sure(url);
	const kind = (page.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
	if (broken(page.status)) {
		say('mend', 'page opens', `it gives an error: status ${page.status}`);
		return { url, read: true, results };
	}
	const unread = (why: string): Report => { results.length = 0; say('unread', 'page opens', why); return { url, read: false, results }; };
	if (page.status >= 400) return unread(`turned away, status ${page.status}`);
	if (page.status < 1) return unread(`no answer: ${page.why ?? 'none'}`);
	if (page.status !== 200) return unread(`status ${page.status}`);
	if (page.headers['cf-mitigated']) return unread('it wants to see a person first');
	if (kind && kind !== 'text/html' && kind !== 'application/xhtml+xml') return unread(`it is ${kind} and no page`);
	if (!page.body.toString('latin1').trim()) return unread('nothing came');
	const final = page.final;
	say('ok', 'page opens', `${final} in ${((Date.now() - start) / 1000).toFixed(1)} s, ${Math.floor(page.body.length / 1024)} KB of HTML`);
	let html: string;
	try { html = new TextDecoder((/charset=["']?([^\s;"']+)/i.exec(page.headers['content-type'] ?? '') || [])[1] || 'utf-8').decode(page.body); } catch { html = page.body.toString('utf8'); }
	const p = read(html);
	if ([...p.text].length < 1200 && (WALL.test(p.title) || WALL_CODE.test(html))) return unread('it wants to see a person first');
	const m = p.meta;
	const host = new URL(final).host;
	const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(host);

	// what a search engine and a chat app show
	if (!p.title) say('mend', 'title', 'none');
	else if (DEFAULT.test(p.title)) say('mend', 'title', `still a default: '${p.title}'`);
	else if (VAGUE.test(p.title)) say('look', 'title', `it begins with a word that says nothing: '${p.title}'`);
	else say([...p.title].length <= 65 ? 'ok' : 'look', 'title', `${[...p.title].length} characters: '${p.title}'`);
	const d = m.description || '';
	if (!d) say('mend', 'description', 'no meta description');
	else say([...d].length >= 50 && [...d].length <= 170 ? 'ok' : 'look', 'description', `${[...d].length} characters: '${d}'`);
	const pic = m['og:image'] || m['og:image:url'] || m['twitter:image'];
	if (!pic) say('mend', 'share picture', 'no og:image, so a shared link shows no picture');
	else {
		if (!/^[a-z][a-z0-9+.-]*:/i.test(pic)) say('mend', 'share picture address', `og:image has to be a whole address, not '${pic}'`);
		const r = await sure(new URL(pic, final), PICTURE_MOST + 1);
		const wh = size(r.body), kb = Math.floor(r.body.length / 1024);
		if (r.status !== 200 && r.status >= 0 && !broken(r.status)) say('unread', 'share picture', `${pic} couldn't be opened from here${r.status ? `, status ${r.status}` : ''}`);
		else if (r.status !== 200) say('mend', 'share picture', `${pic} answers ${r.status > 0 ? r.status : 'nothing'}`);
		else if (r.body.length > PICTURE_MOST) say('look', 'share picture', `over ${PICTURE_MOST / 1000000} MB, which some places don't take`);
		else if (!wh || !wh[0] || !wh[1]) say('look', 'share picture', `${pic} opens, but isn't a PNG, JPEG, GIF or WebP that could be measured`);
		else if (wh[0] < 600 || wh[0] / wh[1] < 1.7 || wh[0] / wh[1] > 2.1) say('look', 'share picture', `${wh[0]}x${wh[1]}; 1200x630 is shown large and uncut in most places`);
		else say('ok', 'share picture', `${wh[0]}x${wh[1]}, ${kb} KB`);
		if (r.status === 200 && kb >= WHATSAPP && r.body.length <= PICTURE_MOST) say('look', 'weight of the share picture', `${kb} KB; WhatsApp asks for less than ${WHATSAPP} KB`);
		if (m['twitter:card'] !== 'summary_large_image') say('look', 'card on X', 'without twitter:card=summary_large_image the picture may be shown small');
	}

	// can it be found
	const hidden = `${m.robots || ''} ${page.headers['x-robots-tag'] ?? ''}`.toLowerCase().includes('noindex');
	say(hidden ? 'mend' : 'ok', 'open to search engines', hidden ? 'noindex is set' : 'no noindex');
	const robots = await get(new URL('/robots.txt', final), 512000);
	if ([200, 404, 410].includes(robots.status)) { // without one every robot may come
		const { pathname, search } = new URL(final);
		const shut = SEARCH_ROBOTS.filter((name) => robots.status === 200 && !letsIn(robots.body.toString('utf8'), name, pathname + search));
		say(shut.length ? 'mend' : 'ok', 'robots.txt', shut.length ? `keeps out ${shut.join(', ')}` : `lets in ${SEARCH_ROBOTS.join(', ')}`);
	}
	const canon = p.rel.canonical;
	const elsewhere = site(new URL(canon || final, final));
	if (elsewhere !== site(final) && /localhost|127\.0\.0\.1|\.vercel\.app|\.netlify\.app|\.pages\.dev/.test(elsewhere)) say('mend', 'canonical', `points to a test address: ${canon}`);
	else if (elsewhere !== site(final) && !local) say('mend', 'canonical', `points to another host: ${canon}`);

	// what a visitor meets
	const n = p.text ? p.text.split(' ').length : 0;
	say(n < 40 ? 'mend' : 'ok', 'text without scripts', `${n} word${n === 1 ? '' : 's'} in the HTML that the server sends` + (n < 40 ? ': if a script draws the rest, many readers never see it' : ''));
	say(p.h1 === 1 ? 'ok' : 'look', 'main heading', `${p.h1} h1`);
	if (!('viewport' in m)) say('mend', 'phone', 'no viewport, so a phone shows the wide page made small');
	if (!p.lang) say('look', 'language', 'no lang on <html>');
	if (!('icon' in p.rel)) {
		const s = (await get(new URL('/favicon.ico', final), 1)).status;
		if ([404, 410].includes(s)) say('look', 'icon', 'no icon for the browser tab');
		else if (s !== 200) say('unread', 'icon', `/favicon.ico couldn't be opened from here${s > 0 ? `, status ${s}` : ''}`);
	}
	for (const [name, what] of [['left over from a template', UNFINISHED], ['words from an example', EXAMPLE]] as const) { // a page can also write about them
		const left = [...new Set(p.text.match(what) || [])].sort();
		if (left.length) say('look', name, left.join(', '));
	}
	const empty = p.links.filter((h) => h === '' || h === '#' || /^javascript:/i.test(h));
	if (empty.length) say('look', 'links to nowhere', `${empty.length} links have no address (fine if a script handles them)`);
	for (const [word, name] of [['pric', 'price'], ['privacy', 'privacy'], ['terms', 'terms']] as const) {
		if (!p.links.some((h) => h.toLowerCase().includes(word)) && !(word === 'pric' && /\bfree\b|[$€£]\s?\d/i.test(p.text))) say('look', name, `no link with '${word}' in it`);
	}
	if (!p.links.some((h) => h.startsWith('mailto:') || /contact|support|help|\/cdn-cgi\/l\/email-protection/i.test(h))) say('look', 'a way to reach you', 'no mail address, contact or support link');

	// own links that lead to an error
	const own: string[] = [];
	for (const h of p.links) {
		let u: URL;
		try { u = new URL(h, final); } catch { continue; }
		u.hash = '';
		if (/^https?:$/.test(u.protocol) && u.host === host && !own.includes(u.href) && u.href !== final && !/log-?out|sign-?out|delete|unsubscribe|\/cdn-cgi\//i.test(u.href)) own.push(u.href);
	}
	const bad: string[] = [];
	let opened = 0;
	for (const u of own.slice(0, most)) {
		const { status } = await sure(u, 1);
		if (status !== 0) opened++;
		if (status < 0 || broken(status)) bad.push(`${u} (${status > 0 ? status : 'no answer'})`);
	}
	say(bad.length ? 'mend' : 'ok', 'own links', bad.length ? bad.join(', ') : `${opened} of ${own.length} opened, none broken`);
	return { url: final, read: true, results };
}
