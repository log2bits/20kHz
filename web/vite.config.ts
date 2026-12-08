import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { join } from 'node:path';

export default defineConfig({
	plugins: [svelte()],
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
