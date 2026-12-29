import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { CONTENT_PROVIDER } from '../../core/content/content-provider.token';
import { IconComponent } from './icon.component';

/** How long the button says "Copied" before it goes back to "Copy". */
const COPIED_MS = 2000;

interface CodeLine {
  code: string;
  comment: string;
}

/** Navy code block with gold comments and a copy button (brief 9.4, 3.11). */
@Component({
  selector: 'app-code-block',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  styleUrl: './code-block.component.scss',
  template: `
    <div class="code on-dark">
      <button
        type="button"
        class="btn btn--ghost btn--small code__copy"
        [attr.aria-label]="micro.copyLabel"
        (click)="copy()"
      >
        <app-icon name="copy" /><span aria-hidden="true">{{
          copied() ? micro.copied : micro.copy
        }}</span>
      </button>
      <span class="visually-hidden" aria-live="polite">{{ copied() ? micro.copied : '' }}</span>
      <!-- The block scrolls, so it is focusable (2.1.1). aria-label is prohibited on a bare pre,
           whose role is generic and which drops the name; group is the smallest role that may
           carry one, and it is not a landmark (go-live F85). -->
      <pre
        tabindex="0"
        role="group"
        lang="en"
        [attr.aria-label]="label()"
      ><code>@for (line of lines(); track $index) {<span>{{ line.code }}</span>@if (line.comment) {<span class="code__comment">{{ line.comment }}</span>}{{ '
' }}}</code></pre>
    </div>
  `,
})
export class CodeBlockComponent {
  readonly code = input.required<string>();
  readonly label = input<string>('Code');
  protected readonly micro = inject(CONTENT_PROVIDER).chrome().microcopy;
  protected readonly copied = signal(false);
  private readonly doc = inject(DOCUMENT);
  /** Clears the "Copied" label again; cancelled on destroy so no timer outlives the component. */
  private resetTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.resetTimer));
  }

  protected readonly lines = computed<CodeLine[]>(() =>
    this.code()
      .replace(/\n$/, '')
      .split('\n')
      .map((line) => {
        const at = line.search(/(^|\s)#/);
        return at < 0
          ? { code: line, comment: '' }
          : { code: line.slice(0, at), comment: line.slice(at) };
      }),
  );

  protected async copy(): Promise<void> {
    try {
      await this.doc.defaultView?.navigator.clipboard.writeText(this.code());
      this.copied.set(true);
      clearTimeout(this.resetTimer);
      this.resetTimer = setTimeout(() => this.copied.set(false), COPIED_MS);
    } catch {
      this.copied.set(false);
    }
  }
}
