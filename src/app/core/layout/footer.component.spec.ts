import { TestBed } from '@angular/core/testing';
import { testProviders, text } from '../../testing/test-providers';
import { FooterComponent } from './footer.component';

describe('FooterComponent (brief 2.3)', () => {
  it('renders the columns, legal bar, disclaimer and the language switch', async () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const fixture = TestBed.createComponent(FooterComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('.footer__col h2')].map(text)).toEqual([
      'Product & services',
      'Company',
    ]);
    expect(text(el)).toContain(
      'Avesta Proof produces audit-ready evidence. Certification is issued only by accredited bodies.',
    );
    expect(text(el)).toContain('© 2026 Avesta Tech · KvK [KVK_NUMBER]');
    expect(el.querySelector('a[href="[LINKEDIN_URL]"]')).toBeNull();
    // The language switch is a real link to the twin page, named in its own language.
    const dutch = el.querySelector<HTMLAnchorElement>('a.lang-switch__item[hreflang="nl"]')!;
    expect(text(dutch)).toBe('Nederlands');
    expect(dutch.getAttribute('href')).toBe('/nl/');
    expect(text(el.querySelector('.lang-switch__item.is-current'))).toBe('English');
    expect(el.querySelector('a[href="/legal/disclosure"]')).not.toBeNull();
  });

  it('glides back to the top without a router navigation', async () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const fixture = TestBed.createComponent(FooterComponent);
    await fixture.whenStable();
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const link = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')].find(
      (a) => text(a) === 'Back to top',
    )!;
    expect(link.getAttribute('href')).toBe('/#top');

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    scrollTo.mockRestore();
  });
});
