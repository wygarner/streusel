import { useState } from 'react';
import { AiPanel } from './features/ai/AiPanel';
import { useOperatorTokenPrompt } from './features/auth/OperatorTokenDialog';
import { ConvertPanel } from './features/convert/ConvertPanel';
import { useConversion, type ConversionTimings } from './features/convert/useConversion';
import { PatternPanel } from './features/editor/PatternPanel';

export const STARTER_CODE = `setcps(120/60/4)

// Convert a track above, or write your own pattern here.
stack(
  s("bd ~ sd ~"),
  s("hh*8"),
)
`;

export interface AppProps {
  sourceUrl: string;
  /** Tests shorten polling. */
  timings?: ConversionTimings;
}

export function App({ sourceUrl, timings }: AppProps) {
  const [code, setCode] = useState(STARTER_CODE);
  const { ask, dialog } = useOperatorTokenPrompt();
  const conversion = useConversion({ ask, onSource: setCode, timings });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Streusel</h1>
        <p className="text-muted-foreground">
          Turn audio into Strudel patterns, and write new ones with AI.
        </p>
      </header>
      <main className="space-y-6">
        <ConvertPanel
          state={conversion.state}
          onStart={(file) => void conversion.start(file)}
          onReset={conversion.reset}
        />
        <PatternPanel code={code} onCodeChange={setCode}>
          <AiPanel code={code} onCode={setCode} />
        </PatternPanel>
      </main>
      <footer className="text-sm text-muted-foreground">
        {/* AGPL-3.0 §13: offer the source to everyone who uses the app over a network. */}
        <a className="underline" href={sourceUrl}>
          Source code (AGPL-3.0)
        </a>
      </footer>
      {dialog}
    </div>
  );
}
