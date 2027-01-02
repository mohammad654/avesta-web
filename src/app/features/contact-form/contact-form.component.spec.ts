import { TestBed } from '@angular/core/testing';
import siteJson from '../../../../content/site.json';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { FormGateway } from '../../core/forms/form-gateway';
import { FakeContentProvider } from '../../testing/fake-content.provider';
import { testProviders, text } from '../../testing/test-providers';
import { ContactFormComponent } from './contact-form.component';

/** The founder's details are filled in site.json; the fake provider hands them over unresolved. */
const EMAIL = siteJson.placeholders.EMAIL;

class FilledContent extends FakeContentProvider {
  override site() {
    return { ...super.site(), email: EMAIL, phone: siteJson.placeholders.PHONE };
  }
}

describe('ContactFormComponent (brief 3.9)', () => {
  async function setup(
    gateway: Partial<FormGateway> = {},
    options: { query?: Record<string, string>; content?: FakeContentProvider } = {},
  ) {
    const send = gateway.send ?? vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        ...testProviders({ gateway: { ...gateway, send }, content: options.content }),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(ContactFormComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const set = (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        `#${id}`,
      )!;
      input.value = value;
      input.dispatchEvent(
        new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
      );
    };
    const fillValid = async () => {
      set('contact-name', 'Ada');
      set('contact-email', 'ada@example.com');
      set('contact-need', 'demo');
      set('contact-message', 'We build a controller.');
      el.querySelector<HTMLInputElement>('#contact-consent')!.click();
      await fixture.whenStable();
    };
    const submit = async () => {
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    };
    return { fixture, el, set, fillValid, submit, send: send as ReturnType<typeof vi.fn> };
  }

  it('labels every field and offers all eight needs', async () => {
    const { el } = await setup();
    for (const id of ['name', 'email', 'company', 'need', 'message', 'consent']) {
      expect(el.querySelector(`label[for="contact-${id}"]`), id).not.toBeNull();
    }
    expect(el.querySelectorAll('#contact-need option')).toHaveLength(9);
    expect(el.querySelector('#contact-email')!.getAttribute('autocomplete')).toBe('email');
  });

  it('shows a linked error on every field after an empty submit', async () => {
    const { el, submit, send } = await setup();
    await submit();
    expect(el.querySelector('#contact-errors')).toBeNull();
    expect(text(el.querySelector('#contact-name-error'))).toBe('Please enter your name.');
    expect(el.querySelector('#contact-name')!.getAttribute('aria-describedby')).toBe(
      'contact-name-error',
    );
    expect(el.querySelector('#contact-name')!.getAttribute('aria-invalid')).toBe('true');
    expect(text(el.querySelector('#contact-consent-error'))).toBe(
      'Please accept the privacy note so we can reply.',
    );
    expect(send).not.toHaveBeenCalled();
  });

  // The site's own calls to action use `?topic=`; the build prompt writes `?service=<slug>`.
  it.each([
    [{ topic: 'demo' }, 'demo'],
    [{ service: 'demo' }, 'demo'],
    [{ service: 'cra-readiness-scan' }, 'cra-scan'],
    [{ topic: 'call' }, 'other'],
    [{ service: 'not-a-service' }, ''],
    [{}, ''],
  ])('presets the need from %o', async (query, expected) => {
    const { el } = await setup({}, { query });
    expect(el.querySelector<HTMLSelectElement>('#contact-need')!.value).toBe(expected);
  });

  it('sends a valid message after the minimum fill time and shows success', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { el, fillValid, submit, send } = await setup();
    vi.setSystemTime(Date.now() + 5000);
    await fillValid();
    await submit();
    expect(send).toHaveBeenCalledWith(
      'contact',
      expect.objectContaining({
        name: 'Ada',
        email: 'ada@example.com',
        need: 'demo',
        consent: true,
        // The service reads `subject` for the e-mail subject line and `botcheck` as its own
        // honeypot, so both travel with every message the gateway sends.
        subject: 'Avesta Tech website: Avesta Proof demo',
        botcheck: '',
      }),
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(text(el.querySelector('#contact-status'))).toBe(
      'Thank you. Your message is with us and we will reply within one working day.',
    );
    vi.useRealTimers();
  });

  it('sends HTML and script in a field as plain text, and never renders it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const { el, set, fillValid, submit, send } = await setup();
    vi.setSystemTime(Date.now() + 5000);
    await fillValid();
    set('contact-name', evil);
    set('contact-message', evil);
    await submit();
    expect(send, 'a name holds no markup').not.toHaveBeenCalled();
    expect(el.querySelector('#contact-name-error')).not.toBeNull();
    set('contact-name', 'Ada Lovelace');
    await submit();
    expect(send).toHaveBeenCalledWith('contact', expect.objectContaining({ message: evil }));
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('script')).toBeNull();
    expect(el.innerHTML).not.toContain('onerror');
    vi.useRealTimers();
  });

  it('sends once when Send is pressed twice', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let release: () => void = vi.fn();
    const send = vi.fn(() => new Promise<void>((r) => (release = r)));
    const { fixture, el, fillValid, submit } = await setup({ send });
    vi.setSystemTime(Date.now() + 5000);
    await fillValid();
    const button = el.querySelector<HTMLButtonElement>('button[type=submit]')!;
    // A real double click dispatches both before Angular has re-rendered `[disabled]`, so the
    // two presses happen with no change detection in between.
    button.click();
    button.click();
    await fixture.whenStable();
    expect(button.disabled, 'the button shows a busy state while sending').toBe(true);
    expect(text(button)).toBe('Sending…');
    release();
    await submit();
    expect(send).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('silently drops a submission when the honeypot is filled', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { el, set, fillValid, submit, send } = await setup();
    vi.setSystemTime(Date.now() + 5000);
    await fillValid();
    set('contact-botcheck', 'http://spam.example');
    await submit();
    expect(send).not.toHaveBeenCalled();
    expect(el.querySelector('#contact-status')).not.toBeNull();
    vi.useRealTimers();
  });

  it('drops a submission sent within the minimum fill time', async () => {
    const { fillValid, submit, send } = await setup();
    await fillValid();
    await submit();
    expect(send).not.toHaveBeenCalled();
  });

  it('shows the error message and keeps the typed text when the endpoint fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { el, fillValid, submit } = await setup({
      send: vi.fn(() => Promise.reject(new Error('down'))),
    });
    vi.setSystemTime(Date.now() + 5000);
    await fillValid();
    await submit();
    expect(text(el.querySelector('#contact-status'))).toContain(
      'That did not go through, and your message is still here.',
    );
    expect(el.querySelector('#contact-status')!.getAttribute('role')).toBe('alert');
    expect(el.querySelector<HTMLTextAreaElement>('#contact-message')!.value).toBe(
      'We build a controller.',
    );
    vi.useRealTimers();
  });

  describe('while the form service has no access key', () => {
    const offline = { configured: false };
    const content = new FilledContent();

    it('says so before anything is typed, with a way that does work', async () => {
      const { el } = await setup(offline, { content });
      const note = el.querySelectorAll('app-contact-note');
      expect(note, 'the no-JavaScript note and the cannot-send note').toHaveLength(2);
      expect(text(note[1]!)).toContain('This form cannot send messages yet');
      expect(note[1]!.querySelector(`a[href="mailto:${EMAIL}"]`)).not.toBeNull();
      expect(note[1]!.querySelector('a[href^="https://wa.me/"]')).not.toBeNull();
    });

    it('never calls the gateway, keeps the text and answers with the same way out', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { el, fillValid, submit, send } = await setup(offline, { content });
      vi.setSystemTime(Date.now() + 5000);
      await fillValid();
      await submit();
      expect(send).not.toHaveBeenCalled();
      const status = el.querySelector('#contact-status')!;
      expect(status.getAttribute('role')).toBe('alert');
      expect(text(status)).toContain('This form cannot send messages yet');
      expect(status.querySelector(`a[href="mailto:${EMAIL}"]`)).not.toBeNull();
      expect(el.querySelector<HTMLTextAreaElement>('#contact-message')!.value).toBe(
        'We build a controller.',
      );
      vi.useRealTimers();
    });
  });
});
