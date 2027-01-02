import { PlatformLocation } from '@angular/common';
import { MockPlatformLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { ROUTES, Router } from '@angular/router';
import { APP_LOCALE } from '../i18n/locale';
import { testProviders, text } from '../../testing/test-providers';
import { LanguageSwitchComponent } from './language-switch.component';

/** `testProviders()` has no routes; the switch only needs the router's current URL. */
const anyRoute = { provide: ROUTES, multi: true, useValue: [{ path: '**', children: [] }] };

async function render(locale: 'en' | 'nl' | 'ar', url?: string) {
  TestBed.configureTestingModule({
    providers: [...testProviders(), anyRoute, { provide: APP_LOCALE, useValue: locale }],
  });
  if (url) await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(LanguageSwitchComponent);
  fixture.componentRef.setInput('label', 'Language');
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('LanguageSwitchComponent', () => {
  it('marks the current language and links the others to the same page', async () => {
    const el = await render('en');
    expect(text(el.querySelector('.is-current'))).toBe('English');
    expect(el.querySelector('.is-current')?.getAttribute('aria-current')).toBe('true');
    // A plain href, not routerLink: another language needs a fresh document.
    expect(
      [...el.querySelectorAll<HTMLAnchorElement>('a.lang-switch__item')].map((a) => [
        text(a),
        a.getAttribute('href'),
        a.getAttribute('hreflang'),
        a.getAttribute('lang'),
      ]),
    ).toEqual([
      ['Nederlands', '/nl/', 'nl', 'nl'],
      ['العربية', '/ar/', 'ar', 'ar'],
    ]);
    expect(el.querySelector('ul')?.getAttribute('aria-label')).toBe('Language');
  });

  it('points at the twin of the page it sits on, not at Home', async () => {
    const el = await render('nl', '/nl/pricing');
    expect(el.querySelector<HTMLAnchorElement>('a[hreflang="en"]')?.getAttribute('href')).toBe(
      '/pricing',
    );
    expect(text(el.querySelector('.is-current'))).toBe('Nederlands');
  });

  it('links the twin from the first render, before the router has navigated', async () => {
    // The switch sits in the app shell, which renders before the router's first navigation: then
    // `Router.url` is still `/`. The address the document was served at is the honest answer, and
    // on a hydrated page it is the only one the switch ever gets (go-live F46).
    TestBed.configureTestingModule({
      providers: [
        ...testProviders(),
        anyRoute,
        { provide: APP_LOCALE, useValue: 'en' },
        {
          provide: PlatformLocation,
          useFactory: () => new MockPlatformLocation({ startUrl: 'http://localhost/product' }),
        },
      ],
    });
    const fixture = TestBed.createComponent(LanguageSwitchComponent);
    fixture.componentRef.setInput('label', 'Language');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector<HTMLAnchorElement>('a[hreflang="nl"]')?.getAttribute('href')).toBe(
      '/nl/product',
    );
  });

  it('shows the short code with the full name for screen readers when compact', async () => {
    TestBed.configureTestingModule({
      providers: [...testProviders(), anyRoute, { provide: APP_LOCALE, useValue: 'en' }],
    });
    const fixture = TestBed.createComponent(LanguageSwitchComponent);
    fixture.componentRef.setInput('label', 'Language');
    fixture.componentRef.setInput('compact', true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('ul')?.classList.contains('lang-switch--compact')).toBe(true);
    expect(text(el.querySelector('[aria-hidden="true"]'))).toBe('EN');
    expect(text(el.querySelector('.visually-hidden'))).toBe('English');
  });
});
