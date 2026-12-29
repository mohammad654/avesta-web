import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ContactFormCopy } from '../../core/content/content.models';
import { InlineTextComponent } from '../../shared/ui/inline-text.component';
import { ContactNoteComponent } from './contact-note.component';

export type ContactStatus = 'success' | 'error' | 'offline';

/**
 * What the form says after Send: it was sent, it failed, or it cannot send at all because
 * [FORM_ENDPOINT] is unfilled. Each one carries `#contact-status`, so the component can move
 * focus to the answer, and each one but success is an alert.
 */
@Component({
  selector: 'app-contact-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InlineTextComponent, ContactNoteComponent],
  template: `
    @if (status() === 'success') {
      <div class="contact__status card" id="contact-status" tabindex="-1" role="status">
        <p class="lead">{{ copy().success }}</p>
      </div>
    } @else if (status() === 'offline') {
      <div class="contact__error" id="contact-status" tabindex="-1" role="alert">
        <app-contact-note [note]="copy().offline" />
      </div>
    } @else {
      <p class="field-error contact__error" id="contact-status" tabindex="-1" role="alert">
        <app-text [text]="copy().error" />
      </p>
    }
  `,
  styles: `
    .contact__error {
      margin-top: var(--space-4);
    }
    .contact__status:focus,
    .contact__error:focus {
      outline: 2px solid var(--color-gold-ink);
      outline-offset: 2px;
    }
  `,
})
export class ContactStatusComponent {
  readonly status = input.required<ContactStatus>();
  readonly copy = input.required<ContactFormCopy>();
}
