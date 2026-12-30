import esbuild from 'esbuild';

await esbuild.build({
	entryPoints: ['src/main.ts'],
	bundle: true,
	external: ['obsidian', 'http', 'https', 'zlib'],
	format: 'cjs',
	target: 'es2021',
	treeShaking: true,
	outfile: 'main.js',
	logLevel: 'info',
});
