import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

/** The commit a build came from, for debug reports. A build outside git says so. */
function commit(): string {
	try {
		return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
	} catch {
		return 'unknown';
	}
}

export default defineConfig({
	plugins: [svelte()],
	define: { __APP_COMMIT__: JSON.stringify(commit()) },
	worker: { format: 'es' },
	build: {
		rollupOptions: {
			input: {
				main: join(import.meta.dirname, 'index.html'),
				diffuseFields: join(import.meta.dirname, 'diffuse-fields.html'),
			},
		},
	},
	// The listener spread is read straight from the solver's assets, so there's one copy of it.
	server: { port: 5173, fs: { allow: ['.', '../crates/eq-core/assets'] } },
});
