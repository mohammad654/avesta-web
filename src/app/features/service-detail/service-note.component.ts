import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ServiceNote } from '../../core/content/content.models';
import { InlineTextComponent } from '../../shared/ui/inline-text.component';

/** A headed paragraph on a service page: the problem, a further topic or the proof. */
@Component({
  selector: 'app-service-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InlineTextComponent],
  styles: `
    :host {
      display: block;
    }
    p:last-child {
      margin-bottom: 0;
    }
  `,
  template: `
    @let n = note();
    <section [attr.aria-labelledby]="headingId()">
      <h2 [id]="headingId()">{{ n.heading }}</h2>
      <p><app-text [text]="n.body" /></p>
      @if (n.note) {
        <p class="micro">{{ n.note }}</p>
      }
    </section>
  `,
})
export class ServiceNoteComponent {
  readonly note = input.required<ServiceNote>();
  readonly headingId = input.required<string>();
}
