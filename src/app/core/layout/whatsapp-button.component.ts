import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CONTENT_PROVIDER } from '../content/content-provider.token';
import { whatsappHref } from '../routing/href';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * Floating WhatsApp chat link, bottom-right on every page (stacked under back-to-top by `App`).
 * The number is `settings.phone`; nothing renders while `[PHONE]` is still a placeholder.
 */
@Component({
  selector: 'app-whatsapp-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    @if (href) {
      <a
        class="whatsapp"
        [href]="href"
        target="_blank"
        rel="noopener noreferrer"
        [attr.aria-label]="copy.label + ' ' + copy.newTabHint"
        [attr.title]="copy.label"
      >
        <app-icon name="whatsapp" />
      </a>
    }
  `,
  styles: `
    :host:empty {
      display: none;
    }
    .whatsapp {
      display: grid;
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
  protected readonly href = whatsappHref(this.content.site().phone, this.copy.message);
}
