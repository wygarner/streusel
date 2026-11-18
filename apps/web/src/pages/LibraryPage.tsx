import { Library } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { PageHeading } from './PageHeading';

/** Empty until track saving exists (a separate feature). Must not suggest anything was saved. */
export function LibraryPage() {
  return (
    <div className="space-y-6">
      <PageHeading route="library" title="Library">
        Tracks you write by hand or with AI.
      </PageHeading>
      <EmptyState icon={Library} title="No saved tracks yet" action="Go to Create">
        <p>Streusel doesn’t save tracks yet, so nothing is stored here.</p>
        <p>To keep a track, copy it or download it as a .js file from Create.</p>
      </EmptyState>
    </div>
  );
}
