// Activity lines for the Create agent's lookups (#54, task brief A17): built here from the tool input,
// shown as text under the reply, kept in memory only, never sent back to the model or logged.
import type { ToolInput } from '@streusel/prompts';
import type { AiToolName } from '@streusel/shared';

export interface Activity {
  /** The tool call's id. */
  id: string;
  tool: AiToolName;
  label: string;
  status: 'running' | 'done' | 'failed';
}

const MAX_LABEL = 80;
const SECTIONS: Record<string, { plural: string; one: string }> = {
  library: { plural: 'your tracks', one: 'track' },
  patterns: { plural: 'your patterns', one: 'pattern' },
  imports: { plural: 'your imports', one: 'import' },
};

const clip = (text: string) =>
  text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text;
const quoted = (text: string | undefined) => (text ? ` “${text}”` : '');

/** What a lookup is doing, in plain words, e.g. `Read track: Night drive`. */
export function activityLabel(tool: AiToolName, input: ToolInput): string {
  const section = SECTIONS[input.section ?? ''];
  switch (tool) {
    case 'search_sounds':
      return clip(`Searched sounds:${quoted(input.query)}`);
    case 'list_saved':
      return clip(`Looked through ${section?.plural ?? 'your files'}${quoted(input.query)}`);
    case 'read_saved':
      return clip(`Read ${section?.one ?? 'file'}: ${input.name ?? ''}`);
    case 'search_docs':
      return clip(`Searched the Strudel docs:${quoted(input.query)}`);
    case 'read_doc':
      return clip(`Read the Strudel docs: ${input.id ?? ''}`);
    case 'search_songs':
      return clip(`Searched the example songs:${quoted(input.query)}`);
    case 'read_song':
      return clip(`Read an example song: ${input.path ?? ''}`);
  }
}

/** A failed lookup, in plain words. Never the reason's details. */
export function failureLabel(tool: AiToolName, input: ToolInput): string {
  const section = SECTIONS[input.section ?? ''];
  switch (tool) {
    case 'search_sounds':
      return 'Couldn’t search the sounds';
    case 'list_saved':
    case 'read_saved':
      return `Couldn’t read ${section?.plural ?? 'your files'}`;
    case 'search_docs':
    case 'read_doc':
      return 'Couldn’t read the Strudel docs';
    case 'search_songs':
    case 'read_song':
      return 'Couldn’t reach the example songs';
  }
}
