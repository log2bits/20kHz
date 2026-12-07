import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';

const FIXTURE_DATA = join(import.meta.dirname, '..', 'fixtures', 'data');

// Serves the regression fixtures' data at /dev-fixtures/ while developing, for the example
// loader. Only the dev server has it, so the bounds files never end up in a build.
function devFixtures(): Plugin {
	return {
		name: 'dev-fixtures',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use('/dev-fixtures/', async (request, response) => {
				const name = decodeURIComponent((request.url ?? '').replace(/^\//, ''));
				const path = normalize(join(FIXTURE_DATA, name));
				if (!path.startsWith(FIXTURE_DATA)) {
					response.statusCode = 403;
					response.end();
					return;
				}
				try {
					response.setHeader('Content-Type', 'text/plain');
					response.end(await readFile(path));
				} catch {
					response.statusCode = 404;
					response.end();
				}
			});
		},
	};
}

export default defineConfig({
	plugins: [svelte(), devFixtures()],
	worker: { format: 'es' },
	build: {
		rollupOptions: {
			input: {
				main: join(import.meta.dirname, 'index.html'),
				next: join(import.meta.dirname, 'next.html'),
				diffuseFields: join(import.meta.dirname, 'diffuse-fields.html'),
			},
		},
	},
	// The listener spread is read straight from the solver's assets, so there's one copy of it.
	server: { port: 5173, fs: { allow: ['.', '../crates/eq-core/assets'] } },
});
