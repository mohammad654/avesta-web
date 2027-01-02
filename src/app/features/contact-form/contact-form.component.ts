import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { CONTENT_PROVIDER } from '../../core/content/content-provider.token';
import { FORM_GATEWAY } from '../../core/forms/form-gateway';
import { InlineTextComponent } from '../../shared/ui/inline-text.component';
import { looksLikeSpam } from './domain/spam';
import { ContactSideComponent } from './contact-side.component';
import { ContactNoteComponent } from './contact-note.component';
import { ContactStatusComponent } from './contact-status.component';

type Status = 'idle' | 'sending' | 'success' | 'error' | 'offline';
type FieldName = 'name' | 'email' | 'need' | 'message' | 'consent';

/** Contact form (brief 3.9): typed reactive form, errors linked to the field they belong to. */
@Component({
  selector: 'app-contact-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    InlineTextComponent,
    ContactSideComponent,
    ContactNoteComponent,
    ContactStatusComponent,
  ],
  templateUrl: './contact-form.component.html',
  styleUrl: './contact-form.component.scss',
})
export class ContactFormComponent {
  protected readonly copy = inject(CONTENT_PROVIDER).copy('contactForm');
  private readonly gateway = inject(FORM_GATEWAY);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly startedAt = Date.now();
  /** False while the service has no key: the form says so and never pretends to send. */
  protected readonly canSend = this.gateway.configured;
  protected readonly status = signal<Status>('idle');
  protected readonly submitted = signal(false);
  protected readonly fields: FieldName[] = ['name', 'email', 'need', 'message', 'consent'];

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      // No angle brackets: a name holds no markup. The message may, and is sent as plain text.
      validators: [Validators.required, Validators.maxLength(200), Validators.pattern('[^<>]*')],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    company: new FormControl('', { nonNullable: true }),
    need: new FormControl(this.initialNeed(), {
      nonNullable: true,
      validators: [Validators.required],
    }),
    message: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(5000)],
    }),
    consent: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
    // Honeypot. `botcheck` is also the name the form service reads, so a submission that got
    // past this check would still be dropped there.
    botcheck: new FormControl('', { nonNullable: true }),
  });

  /** Re-evaluates the errors whenever a value changes (signals, no manual subscribe). */
  private readonly values = toSignal(this.form.valueChanges);
  protected readonly errors = computed(() => {
    this.values();
    return this.submitted() ? this.fields.filter((f) => this.form.controls[f].invalid) : [];
  });

  protected hasError(name: FieldName): boolean {
    return this.errors().includes(name);
  }

  protected async submit(): Promise<void> {
    // A double click dispatches both clicks before the disabled button has re-rendered, so the
    // busy state has to be read here, not from the DOM, or one press would send twice.
    if (this.status() === 'sending') return;
    this.submitted.set(true);
    if (this.form.invalid) {
      // No summary band: focus goes straight to the first field in error, and its message is
      // announced with it through aria-describedby.
      this.focus(`#contact-${this.errors()[0]}`);
      return;
    }
    const values = this.form.getRawValue();
    this.status.set('sending');
    // Bots get the success message, but nothing is sent.
    if (looksLikeSpam(values.botcheck, this.startedAt, Date.now())) {
      this.status.set('success');
      this.focus('#contact-status');
      return;
    }
    if (!this.canSend) {
      this.status.set('offline');
      this.focus('#contact-status');
      return;
    }
    try {
      await this.gateway.send('contact', { ...values, subject: this.subject(values.need) });
      this.status.set('success');
      this.focus('#contact-status');
    } catch {
      this.status.set('error');
      this.focus('#contact-status');
    }
  }

  /** What the e-mail the form service sends on is called in the inbox. */
  private subject(need: string): string {
    const label = this.copy.needs.find((n) => n.value === need)?.label ?? need;
    return this.copy.subject.replace('{need}', label);
  }

  private initialNeed(): string {
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    // `?service=` is the build prompt's name, `?topic=` the one this site's own links use.
    const topic = query.get('service') ?? query.get('topic') ?? '';
    const aliased = (this.copy.topicAliases as Record<string, string>)[topic] ?? topic;
    return this.copy.needs.some((n) => n.value === aliased) ? aliased : '';
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
