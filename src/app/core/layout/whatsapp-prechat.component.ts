import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { WhatsappPrechat } from '../content/content.models';
import { fill } from '../content/format';
import { whatsappHref } from '../routing/href';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * The checklist a visitor fills before the chat opens: why they are writing, when suits them and
 * whether they want a call or a message. It only composes the `wa.me` text, so nothing leaves the
 * browser until the visitor follows the link themselves. A native `<dialog>` opened with
 * `showModal()`, as the mobile sheet is, so the browser traps focus, handles Escape and gives
 * focus back to the button. Ticking nothing is allowed: the link then carries the plain greeting.
 */
@Component({
  selector: 'app-whatsapp-prechat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  styleUrl: './whatsapp-prechat.component.scss',
  template: `
    @let c = copy();
    <dialog #sheet class="prechat" [attr.aria-label]="c.title" (close)="closed.emit()">
      <div class="prechat__top">
        <h2>{{ c.title }}</h2>
        <button type="button" class="btn btn--ghost btn--small" (click)="close()">
          <app-icon name="close" />{{ c.close }}
        </button>
      </div>
      <p class="micro">{{ c.intro }}</p>

      <fieldset class="field">
        <legend>{{ c.reasonsLabel }}</legend>
        @for (reason of c.reasons; track reason) {
          <label class="checkbox">
            <input
              type="checkbox"
              [checked]="reasons().includes(reason)"
              (change)="toggle(reason)"
            />
            <span>{{ reason }}</span>
          </label>
        }
      </fieldset>

      <fieldset class="field">
        <legend>{{ c.whenLabel }}</legend>
        @for (option of c.whenOptions; track option) {
          <label class="checkbox">
            <input
              type="radio"
              name="prechat-when"
              [checked]="when() === option"
              (change)="when.set(option)"
            />
            <span>{{ option }}</span>
          </label>
        }
      </fieldset>

      <fieldset class="field">
        <legend>{{ c.preferLabel }}</legend>
        @for (option of c.preferOptions; track option) {
          <label class="checkbox">
            <input
              type="radio"
              name="prechat-prefer"
              [checked]="prefer() === option"
              (change)="prefer.set(option)"
            />
            <span>{{ option }}</span>
          </label>
        }
      </fieldset>

      <a
        class="btn btn--primary"
        [href]="href()"
        target="_blank"
        rel="noopener noreferrer"
        (click)="close()"
      >
        {{ c.submit }}
      </a>
    </dialog>
  `,
})
export class WhatsappPrechatComponent {
  readonly copy = input.required<WhatsappPrechat>();
  readonly phone = input.required<string>();
  readonly closed = output<void>();

  protected readonly reasons = signal<readonly string[]>([]);
  protected readonly when = signal('');
  protected readonly prefer = signal('');

  /** The greeting, then one line per answer given, then the ask. */
  protected readonly href = computed(() => {
    const c = this.copy();
    const reasons = this.reasons();
    const lines = [
      c.greeting,
      reasons.length ? fill(c.reasonsLine, { list: reasons.join(', ') }) : '',
      this.when() ? fill(c.whenLine, { when: this.when() }) : '',
      this.prefer() ? fill(c.preferLine, { prefer: this.prefer() }) : '',
      c.closingLine,
    ].filter(Boolean);
    return whatsappHref(this.phone(), lines.join('\n'));
  });

  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  constructor() {
    // A modal dialog has to be opened from script; the element renders shut, so nothing flashes.
    afterNextRender(() => this.sheet().nativeElement.showModal?.());
  }

  protected toggle(reason: string): void {
    this.reasons.update((list) =>
      list.includes(reason) ? list.filter((r) => r !== reason) : [...list, reason],
    );
  }

  /** Escape and both buttons end at the dialog's own `close` event, so focus always comes back. */
  protected close(): void {
    const sheet = this.sheet().nativeElement;
    if (sheet.close) sheet.close();
    else this.closed.emit();
  }
}
