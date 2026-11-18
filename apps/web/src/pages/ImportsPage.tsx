import { FileAudio } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { PageHeading } from './PageHeading';

/**
 * Empty until track saving exists. Shows no jobs, filenames or upload history: Streusel keeps none
 * (architecture.md § No audio retention).
 */
export function ImportsPage() {
  return (
    <div className="space-y-6">
      <PageHeading route="imports" title="Imports">
        Tracks you convert from audio.
      </PageHeading>
      <EmptyState icon={FileAudio} title="No imported tracks yet" action="Convert audio in Create">
        <p>
          Audio conversion happens in Create. Converted tracks aren’t kept yet, so copy or download
          one before you close or reload Streusel.
        </p>
        <p>Your uploaded audio is deleted as soon as its conversion finishes.</p>
      </EmptyState>
    </div>
  );
}
