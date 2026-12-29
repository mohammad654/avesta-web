import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CONTENT_PROVIDER } from '../../core/content/content-provider.token';
import { whatsappHref } from '../../core/routing/href';

/**
 * Sending needs JavaScript. This note is hidden for everyone else and revealed by the
 * `<noscript>` rule in index.html, so a visitor without JavaScript is never left pressing Send
 * in vain. The link falls away while the phone number is still a placeholder.
 */
@Component({
  selector: 'app-no-script-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="contact__no-js">
      {{ copy.text }}
      @if (whatsapp) {
        <a [href]="whatsapp" rel="noopener noreferrer">{{ copy.linkLabel }}</a>
      }
    </p>
  `,
  styles: `
    .contact__no-js {
      display: none;
      margin: 0 0 var(--space-5);
      padding: var(--space-3) var(--space-4);
      border-inline-start: 3px solid var(--color-gold);
      background: var(--color-gold-soft);
    }
  `,
})
export class NoScriptNoteComponent {
  private readonly content = inject(CONTENT_PROVIDER);
  protected readonly copy = this.content.copy('contactForm').noScript;
  protected readonly whatsapp = whatsappHref(
    this.content.site().phone,
    this.content.chrome().whatsapp.message,
  );
}
