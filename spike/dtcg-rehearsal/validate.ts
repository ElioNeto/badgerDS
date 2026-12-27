// Validates a token document against the vendored DTCG Format Module 2025.10 JSON Schema
// (schema/format-2025.10.json, copied from the official URL recorded in the ADR).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv } from 'ajv';

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(here, 'schema', 'format-2025.10.json'), 'utf8'));

// The schema is draft-07 and bundles its sub-schemas by absolute $id. validateFormats is off because the schema uses
// the formats "uri-reference" (optional $schema key) and "json-pointer-uri-fragment" ($ref values), which Ajv does not
// know without ajv-formats, and no format plugin is installed (no new dependency). Consequence: those two formats are not
// asserted. $ref is rejected by the profile instead (profile.ts), which runs before the build.
const ajv = new Ajv({ allErrors: true, strict: false, validateFormats: false });
const validate = ajv.compile(schema);

/** Returns an empty list when the document is valid, otherwise one readable line per schema error. */
export function validateTokenDocument(document: unknown): string[] {
  if (validate(document)) return [];
  return (validate.errors ?? []).map((error) => `${error.instancePath || '/'} ${error.message ?? 'invalid'}`);
}
