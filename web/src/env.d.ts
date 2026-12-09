interface ImportMetaEnv {
	/** Where the live site loads the measurement database from, ending in a slash. */
	readonly VITE_DATABASE_URL?: string;
}

/** The git commit the app was built from, set in vite.config.ts. */
declare const __APP_COMMIT__: string;
