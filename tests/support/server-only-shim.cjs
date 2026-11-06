/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Test-runner-only adapter for the React server-only sentinel.
 *
 * Playwright's Node unit tests import server modules without the Next.js compiler,
 * which ordinarily resolves this marker to its inert react-server export.
 * Stub ONLY the sentinel. Never preload this in a production server or build.
 */
const Module = require("node:module");
const load = Module._load;
Module._load = function loadWithServerOnlySentinel(request, parent, isMain) {
  if (request === "server-only") return {};
  return load.call(this, request, parent, isMain);
};
