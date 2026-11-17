export interface AppProps {
  sourceUrl: string;
}

export function App({ sourceUrl }: AppProps) {
  return (
    <main>
      <h1>Streusel</h1>
      <p>Turn audio into Strudel patterns, and write new ones with AI.</p>
      <footer>
        {/* AGPL-3.0 §13: offer the source to everyone who uses the app over a network. */}
        <a href={sourceUrl}>Source code (AGPL-3.0)</a>
      </footer>
    </main>
  );
}
