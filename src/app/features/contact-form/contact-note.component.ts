import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { CONTENT_PROVIDER } from '../../core/content/content-provider.token';
import { hasPlaceholder } from '../../core/content/placeholders';
import { whatsappHref } from '../../core/routing/href';

export interface ContactNote {
  text: string;
  linkLabel: string;
}

/**
 * A note above the form saying that it cannot send, with the ways that do work. Two reasons:
 * `noJs` marks the one for a visitor without JavaScript, which is hidden for everyone else and
 * revealed by the `<noscript>` rule in index.html; without it the note is the one shown while
 * the form service has no key filled in, so nobody types a message the site would quietly drop.
 */
@Component({
  selector: 'app-contact-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="contact__note" [class.contact__no-js]="noJs()">
      {{ note().text }}
      @if (email) {
        <a [href]="'mailto:' + email"
          ><bdi>{{ email }}</bdi></a
        >
      }
      @if (whatsapp) {
        <a [href]="whatsapp" rel="noopener noreferrer">{{ note().linkLabel }}</a>
      }
    </p>
  `,
  styles: `
    .contact__note {
      margin: 0 0 var(--space-5);
      padding: var(--space-3) var(--space-4);
      border-inline-start: 3px solid var(--color-gold);
      background: var(--color-gold-soft);
    }
    .contact__no-js {
      display: none;
    }
    a {
      display: inline-block;
      margin-inline-end: var(--space-3);
      /* The site's gold link colour reaches only 4.05:1 on this gold background; navy is 13.9:1
         and the underline still carries the link, so colour is not the only signal. */
      color: var(--color-navy);
    }
  `,
})
export class ContactNoteComponent {
  readonly note = input.required<ContactNote>();
  readonly noJs = input(false);
  private readonly content = inject(CONTENT_PROVIDER);
  protected readonly email = hasPlaceholder(this.content.site().email)
    ? undefined
    : this.content.site().email;
  protected readonly whatsapp = whatsappHref(
    this.content.site().phone,
    this.content.chrome().whatsapp.message,
  );
}
