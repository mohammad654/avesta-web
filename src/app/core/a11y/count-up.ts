import { DestroyRef } from '@angular/core';

/** How long a figure takes to reach its value, in milliseconds. */
const COUNT_UP_MS = 900;
/** How much of the element has to be on screen before its figures start counting. */
const VISIBLE_RATIO = 0.4;

/**
 * Counts a row of figures up from zero, once, as soon as the element is on screen: on a refresh
 * that lands on them, straight away; otherwise when the visitor scrolls down to them. `show` is
 * called with the figures of each frame and with null when the count is done, so the caller can
 * go back to the real values. Browser only — call it from `afterNextRender`, and not at all when
 * the visitor asks for less motion.
 */
export function countUpOnView(
  element: HTMLElement,
  targets: readonly number[],
  show: (values: readonly number[] | null) => void,
  destroyRef: DestroyRef,
): void {
  show(targets.map(() => 0));
  const run = (): void => {
    const started = performance.now();
    const frame = (now: number): void => {
      const progress = Math.min((now - started) / COUNT_UP_MS, 1);
      const eased = 1 - (1 - progress) ** 3;
      show(targets.map((value) => Math.round(value * eased)));
      if (progress < 1) requestAnimationFrame(frame);
      else show(null);
    };
    requestAnimationFrame(frame);
  };
  if (!('IntersectionObserver' in window)) return run();
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      run();
    },
    { threshold: VISIBLE_RATIO },
  );
  observer.observe(element);
  destroyRef.onDestroy(() => observer.disconnect());
}
