import { Suspense, ViewTransition, type ReactNode } from "react";

/**
 * View transitions, following the Next.js 16 guide (React <ViewTransition>):
 *
 * - Links that go deeper (list → detail) carry `transitionTypes={NAV_FORWARD}`
 *   and slide the page left; "back" links carry NAV_BACK and slide it right.
 * - Any other navigation between pages crossfades.
 * - Skeletons slide down and out, and the loaded content slides up in.
 *
 * Browsers without view transitions simply swap pages, and the CSS in
 * globals.css turns all of it off under prefers-reduced-motion.
 */
export const NAV_FORWARD = ["nav-forward"];
export const NAV_BACK = ["nav-back"];

/** Wraps one page so it slides or crossfades as a whole when the route changes. */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      enter={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "fade-in" }}
      exit={{ "nav-forward": "nav-forward", "nav-back": "nav-back", default: "fade-out" }}
      default="none"
    >
      <div>{children}</div>
    </ViewTransition>
  );
}

/**
 * A Suspense boundary whose skeleton slides away as the content rises in.
 * The host <div> outside Suspense stops the content's enter animation from
 * firing on navigations where the skeleton never showed.
 */
export function Reveal({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return (
    <div>
      <Suspense
        fallback={
          <ViewTransition exit="slide-down" default="none">
            <div>{fallback}</div>
          </ViewTransition>
        }
      >
        <ViewTransition enter="slide-up" default="none">
          <div>{children}</div>
        </ViewTransition>
      </Suspense>
    </div>
  );
}

/** A page whose data loads behind a skeleton: page transition plus reveal. */
export function PageReveal({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return (
    <PageTransition>
      <Reveal fallback={fallback}>{children}</Reveal>
    </PageTransition>
  );
}

/**
 * Text that morphs from one page to the next (a job title in a list growing
 * into the page heading). Names must be unique on a page.
 */
export function SharedText({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="text-morph" default="none">
      {children}
    </ViewTransition>
  );
}
