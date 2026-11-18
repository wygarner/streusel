import { AiPanel } from '../features/ai/AiPanel';
import { ConvertPanel } from '../features/convert/ConvertPanel';
import type { useConversion } from '../features/convert/useConversion';
import { PatternPanel } from '../features/editor/PatternPanel';
import { PageHeading } from './PageHeading';

/**
 * The studio: audio conversion, the editor, the sandboxed player and Write with AI, unchanged from the
 * single-page app. The shell keeps it mounted on every page (hidden when inactive) and owns its state,
 * so editor text, a running conversion and an AI stream survive navigation.
 */
export function CreatePage({
  active,
  code,
  onCodeChange,
  conversion,
}: {
  active: boolean;
  code: string;
  onCodeChange: (code: string) => void;
  conversion: ReturnType<typeof useConversion>;
}) {
  return (
    <div hidden={!active} className="space-y-6">
      <PageHeading route="create" title="Create">
        Turn audio into Strudel patterns, and write new ones with AI.
      </PageHeading>
      <ConvertPanel
        state={conversion.state}
        onStart={(file) => void conversion.start(file)}
        onReset={conversion.reset}
      />
      <PatternPanel code={code} onCodeChange={onCodeChange} active={active}>
        <AiPanel code={code} onCode={onCodeChange} />
      </PatternPanel>
    </div>
  );
}
