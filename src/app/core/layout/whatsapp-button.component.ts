import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { whatsappHref } from '../routing/href';
import { IconComponent } from '../../shared/ui/icon.component';
import { WhatsappPrechatComponent } from './whatsapp-prechat.component';

/**
 * Floating WhatsApp chat link, bottom-right on every page (stacked under back-to-top by `App`).
 * The number is `settings.phone`; nothing renders while `[PHONE]` is still a placeholder.
 * Where the language has pre-chat copy, the button opens that checklist first and the panel
 * itself is deferred, so the page that carries this button on every route stays the same size.
 */
@Component({
  selector: 'app-whatsapp-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, WhatsappPrechatComponent],
  template: `
    @if (href) {
      <a
        #trigger
        class="whatsapp"
        [href]="href"
        target="_blank"
        rel="noopener noreferrer"
        [attr.aria-haspopup]="copy.prechat ? 'dialog' : null"
        [attr.aria-expanded]="copy.prechat ? open() : null"
        [attr.aria-label]="copy.label + ' ' + copy.newTabHint"
        [attr.title]="copy.label"
        (click)="onClick($event)"
      >
        <app-icon name="whatsapp" />
      </a>
      @defer (on interaction(trigger); prefetch on idle) {
        @if (open() && copy.prechat; as prechat) {
          <app-whatsapp-prechat [copy]="prechat" [phone]="phone" (closed)="onClosed()" />
        }
      }
    }
  `,
  styles: `
    :host:empty {
      display: none;
    }
    .whatsapp {
      display: grid;
      border: 0;
      padding: 0;
      cursor: pointer;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      /* WhatsApp teal: white glyph on it is 4.1:1, above the 3:1 needed for icons (WCAG 1.4.11). */
      background: #128c7e;
      color: #fff;
      font-size: 1.3rem;
      box-shadow: 0 6px 18px rgb(14 26 51 / 25%);
      pointer-events: auto;
      transition: background-color 150ms ease;
    }
    .whatsapp:hover {
      background: #075e54;
    }
    .whatsapp:focus-visible {
      --focus-color: var(--color-navy);
      outline-offset: 3px;
    }
  `,
})
export class WhatsappButtonComponent {
  private readonly content = inject(CONTENT_PROVIDER);
  protected readonly copy = this.content.chrome().whatsapp;
  protected readonly phone = this.content.site().phone;
  protected readonly href = whatsappHref(this.phone, this.copy.message);
  protected readonly open = signal(false);
  private readonly trigger = viewChild<ElementRef<HTMLAnchorElement>>('trigger');

  /**
   * With pre-chat copy the link opens the checklist instead of WhatsApp. It stays a real link, so
   * a visitor without JavaScript still reaches the chat with `message` prefilled.
   */
  protected onClick(event: MouseEvent): void {
    if (!this.copy.prechat) return;
    event.preventDefault();
    this.open.set(true);
  }

  /** The dialog is closed by now, so the link can take focus back. */
  protected onClosed(): void {
    this.open.set(false);
    this.trigger()?.nativeElement.focus();
  }
}
