import { javascript } from '@codemirror/lang-javascript';
import { EditorView, basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

/**
 * Plain CodeMirror with JavaScript highlighting. @strudel/codemirror is not used: it bundles Strudel's
 * evaluator, and the parent app must never be able to run pattern code.
 */
export function CodeEditor({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      doc: value,
      extensions: [
        basicSetup,
        javascript(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': label }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChangeRef.current(u.state.doc.toString());
        }),
        EditorView.theme({
          '&': { fontSize: '13px', backgroundColor: 'var(--card)', color: 'var(--foreground)' },
          '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
          '.cm-gutters': {
            backgroundColor: 'var(--muted)',
            borderRight: '1px solid var(--border)',
          },
          '&.cm-focused': { outline: '2px solid var(--ring)' },
        }),
      ],
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // Created once; later `value` changes are applied by the effect below.
  }, []);

  // External replacement (new conversion result, later AI output): swap the document.
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  return (
    <div
      ref={host}
      data-testid="code-editor"
      className="max-h-[60vh] min-h-48 overflow-auto rounded-md border border-border"
    />
  );
}
