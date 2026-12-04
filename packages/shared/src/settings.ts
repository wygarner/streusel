import { z } from 'zod';

/**
 * Operator settings (env vars). Each is a config switch per the bootstrap guide §5:
 * changing one needs a restart, not a deploy. Documented in docs/system-docs/engineering/architecture.md.
 * There is no authentication setting: Streusel is localhost-only (#57).
 */
export const OperatorSettings = z.object({
  CONVERSION_ENABLED: z.stringbool().default(true),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(50),
  MAX_AUDIO_SECONDS: z.coerce.number().int().positive().default(600),
  ACCEPTED_FORMATS: z
    .string()
    .default('wav,mp3,flac,ogg')
    .transform((s) =>
      s
        .split(',')
        .map((f) => f.trim().toLowerCase())
        .filter(Boolean),
    ),
  RATE_LIMIT_PER_IP: z.coerce.number().int().positive().default(10),
  WORKER_DEVICE: z.enum(['auto', 'cuda', 'cpu']).default('auto'),
});
export type OperatorSettings = z.infer<typeof OperatorSettings>;

export function parseOperatorSettings(env: Record<string, string | undefined>): OperatorSettings {
  return OperatorSettings.parse(env);
}
