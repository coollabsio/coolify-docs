import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Downloads the Coolify OpenAPI spec of the latest stable Coolify release and
// refreshes config/openapi.json, which is imported directly by
// src/lib/config/openapi.ts to render the API reference. Coolify's main branch
// can hold API changes that are not released yet, so the spec comes from the
// release tag. Set COOLIFY_OPENAPI_URL to use another spec, for example for
// docs of an upcoming release.
// The custom API servers (Coolify Cloud / Self-hosted) are applied at runtime in
// normalizeOpenAPI() and are NOT read from this file, so they are unaffected.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_FILE = path.resolve(__dirname, '../config/openapi.json');
const LATEST_RELEASE_URL = 'https://api.github.com/repos/coollabsio/coolify/releases/latest';

/** The raw URL of openapi.json at the latest stable release tag (GitHub excludes drafts and prereleases). */
async function latestReleaseSpecUrl() {
  const response = await fetch(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) {
    throw new Error(`latest release lookup failed: HTTP ${response.status} ${response.statusText}`);
  }
  const { tag_name: tag } = await response.json();
  if (!tag) {
    throw new Error('latest release has no tag');
  }
  return `https://raw.githubusercontent.com/coollabsio/coolify/${tag}/openapi.json`;
}

async function fetchOpenAPI(sourceUrl) {
  const response = await fetch(sourceUrl, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const text = await response.text();

  let spec;
  try {
    spec = JSON.parse(text);
  } catch {
    throw new Error('response was not valid JSON');
  }

  // Sanity-check before overwriting so a bad response can't wipe the spec.
  const pathCount = spec?.paths && typeof spec.paths === 'object' ? Object.keys(spec.paths).length : 0;
  if (!spec.openapi || pathCount === 0) {
    throw new Error(`unexpected document (openapi=${spec?.openapi ?? 'missing'}, paths=${pathCount})`);
  }

  return { spec, pathCount };
}

async function main() {
  try {
    const sourceUrl = process.env.COOLIFY_OPENAPI_URL ?? (await latestReleaseSpecUrl());
    const { spec, pathCount } = await fetchOpenAPI(sourceUrl);
    const serialized = `${JSON.stringify(spec, null, 2)}\n`;

    const current = await readFile(OUTPUT_FILE, 'utf8').catch(() => null);
    if (current === serialized) {
      console.log(`OpenAPI spec already up to date (${pathCount} paths).`);
      return;
    }

    await writeFile(OUTPUT_FILE, serialized);
    console.log(`Updated ${path.relative(process.cwd(), OUTPUT_FILE)} from ${sourceUrl} (${pathCount} paths).`);
  } catch (error) {
    // Never fail the build over a transient network issue — keep the committed
    // spec so the API reference still renders (possibly stale).
    console.warn(
      `Warning: could not refresh OpenAPI spec (${error.message}). Keeping existing config/openapi.json.`,
    );
  }
}

await main();
