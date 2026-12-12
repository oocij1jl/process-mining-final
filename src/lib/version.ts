/**
 * Build identity for exported evidence. The analysis engine is compiled into
 * this app (no separate engine package or version API), so its version is the
 * app build it ships with. The git commit is not known at runtime: null.
 */
export const APP_VERSION = '0.4.0-ui';
export const ENGINE_VERSION = `bundled@${APP_VERSION}`;
export const BUILD_COMMIT: string | null = null;
