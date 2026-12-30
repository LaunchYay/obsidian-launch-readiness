import type { Level, Report } from './check';

const ADDRESS = /(https?:\/\/[^\s<>"'`()[\]\\]+)/;

/** Words from the web stay words: nothing in them turns into a heading, a tag, a picture or a link with another name. An address stays one, so that it can be opened. */
export function words(text: string): string {
	return text
		.replace(/\s+/g, ' ')
		.trim()
		.split(ADDRESS)
		.map((part, i) => (i % 2 ? part : part.replace(/[\\`*_{}[\]()#+\-!|<>~$&%=^]/g, (c) => '\\' + c)))
		.join('');
}

export function verdict({ read, results }: Report): string {
	const mend = results.filter((x) => x.level === 'mend').length;
	if (!read) return "That page couldn't be read from here. It says nothing about the page.";
	if (!mend) return 'Nothing to mend.';
	return `${mend} ${mend === 1 ? 'thing' : 'things'} to mend before a launch.`;
}

const PARTS: [Level, string, string][] = [
	['unread', "Couldn't be read", '-'],
	['mend', 'To mend', '- [ ]'],
	['look', 'To look at yourself', '- [ ]'],
	['ok', 'Fine', '-'],
];

export function writeNote(report: Report, day: string): string {
	const out = ['---', `launch-check: ${JSON.stringify(report.url)}`, `checked: ${day}`, '---', '', `**${verdict(report)}**`, ''];
	for (const [level, title, mark] of PARTS) {
		const some = report.results.filter((x) => x.level === level);
		if (!some.length) continue;
		out.push(`## ${title}`, '', ...some.map((x) => `${mark} **${words(x.check)}**: ${words(x.found)}`), '');
	}
	return out.join('\n');
}

export function noteName(url: string, day: string): string {
	let host = url;
	try {
		host = new URL(url).host;
	} catch {
		/* what was typed will do */
	}
	return `Launch check ${host.replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim()} ${day}`;
}
