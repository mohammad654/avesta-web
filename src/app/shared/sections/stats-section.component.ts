import { ChangeDetectionStrategy, Component, afterNextRender, input, signal } from '@angular/core';
import { injectReducedMotion } from '../../core/a11y/reduced-motion';
import { StatsSection } from '../../core/content/content.models';
import { SectionHeadingComponent } from './section-heading.component';
import { SectionComponent } from './section.component';

/** How long the figures take to count up to their value, in milliseconds. */
const COUNT_UP_MS = 900;
/** Most bars a tally draws, however large the figure. */
const MAX_BARS = 12;

/**
 * Four figures from the brief. Under each number, a tally of the logo's rounded Farenji bars,
 * one bar per unit, so the count reads as the brand's own mark rather than a bare numeral.
 * The figures count up once, when the section hydrates on scrolling into view; the prerendered
 * page and a visitor who asks for less motion get the final figure straight away.
 */
@Component({
  selector: 'app-stats-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SectionComponent, SectionHeadingComponent],
  styles: `
    dl {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-6) var(--space-5);
      margin: 0;
    }
    @media (min-width: 960px) {
      dl {
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 0;
      }
      .stat + .stat {
        border-inline-start: 1px solid var(--color-line);
        padding-inline-start: var(--space-6);
      }
    }
    .stat {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    dd {
      margin: 0;
      order: -1;
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .value {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: clamp(3rem, 2.2rem + 2.6vw, 4.5rem);
      line-height: 1;
      color: var(--color-gold-ink);
      /* Tabular figures: counting up cannot change the width of the number. */
      font-variant-numeric: lining-nums tabular-nums;
    }
    .tally {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .tally i {
      width: 12px;
      height: 6px;
      border-radius: 3px;
      background: var(--color-navy);
    }
    .tally i:nth-child(odd) {
      width: 18px;
    }
    dt {
      font-size: var(--fs-body);
      line-height: 1.4;
      color: var(--color-navy);
      max-width: 22ch;
    }
  `,
  template: `
    @let s = section();
    <app-section [sectionId]="s.id" [tone]="s.tone" [compact]="true">
      <app-section-heading [sectionId]="s.id" [heading]="s.heading" [hidden]="!!s.hideHeading" />
      <dl>
        @for (item of s.items; track item.label; let i = $index) {
          @let shown = figure(i, item.value);
          <div class="stat">
            <dt>{{ item.label }}</dt>
            <dd>
              <span class="value">{{ shown }}</span>
              <span class="tally" aria-hidden="true">
                @for (bar of bars(shown); track $index) {
                  <i></i>
                }
              </span>
            </dd>
          </div>
        }
      </dl>
    </app-section>
  `,
})
export class StatsSectionComponent {
  readonly section = input.required<StatsSection>();
  /** The figures while they are counting; null means "show the real value" (server, and after). */
  private readonly counting = signal<readonly number[] | null>(null);
  private readonly reducedMotion = injectReducedMotion();

  constructor() {
    afterNextRender(() => this.countUp());
  }

  protected figure(index: number, value: number): number {
    return this.counting()?.[index] ?? value;
  }

  protected bars(count: number): null[] {
    return Array.from({ length: Math.min(count, MAX_BARS) }, () => null);
  }

  /** Runs once in the browser, from 0 to each figure on an ease-out curve. */
  private countUp(): void {
    if (this.reducedMotion()) return;
    const targets = this.section().items.map((item) => item.value);
    this.counting.set(targets.map(() => 0));
    const started = performance.now();
    const frame = (now: number): void => {
      const progress = Math.min((now - started) / COUNT_UP_MS, 1);
      const eased = 1 - (1 - progress) ** 3;
      this.counting.set(targets.map((value) => Math.round(value * eased)));
      if (progress < 1) requestAnimationFrame(frame);
      else this.counting.set(null);
    };
    requestAnimationFrame(frame);
  }
}
