import type { ReactNode } from 'react';
import type { Route } from '../lib/router';

/**
 * A page's `<h1>`. Focusable by script only (tabIndex -1): the shell moves focus here after an in-app
 * navigation, so screen-reader users hear that the page changed.
 */
export function PageHeading({
  route,
  title,
  children,
}: {
  route: Route;
  title: string;
  /** A short description under the heading. */
  children?: ReactNode;
}) {
  return (
    <header>
      <h1
        data-page-heading={route}
        tabIndex={-1}
        className="text-2xl font-bold tracking-tight focus:outline-none"
      >
        {title}
      </h1>
      {children && <p className="text-muted-foreground">{children}</p>}
    </header>
  );
}
