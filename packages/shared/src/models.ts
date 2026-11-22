import { z } from 'zod';

export const FETCH_MODELS_COMMAND = 'docker compose run --rm worker fetch-models' as const;

export const REQUIRED_SEPARATION_MODEL = {
  name: 'htdemucs',
  files: [
    {
      path: 'hybrid_transformer/955717e8-8726e21a.th',
      url: 'https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/955717e8-8726e21a.th',
      sha256: '8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4',
      bytes: 84_141_911,
    },
  ],
} as const;

export const ConversionStatusResponse = z.object({
  state: z.enum(['ready', 'disabled', 'not_set_up']),
});
export type ConversionStatusResponse = z.infer<typeof ConversionStatusResponse>;
