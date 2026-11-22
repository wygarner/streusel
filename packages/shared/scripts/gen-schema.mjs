// Writes the JSON Schemas the Python worker validates against. Run after `pnpm build`.
// CI regenerates and fails on any diff, so the worker contract cannot drift from the TS types.
import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ConversionResult, REQUIRED_SEPARATION_MODEL } from '../dist/index.js';

const schema = z.toJSONSchema(ConversionResult, { target: 'draft-2020-12' });
writeFileSync(
  new URL('../schema/conversion-result.schema.json', import.meta.url),
  JSON.stringify(schema, null, 2) + '\n',
);
writeFileSync(
  new URL('../schema/separation-model.json', import.meta.url),
  JSON.stringify(REQUIRED_SEPARATION_MODEL, null, 2) + '\n',
);
