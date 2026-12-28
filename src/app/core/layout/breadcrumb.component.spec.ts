import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BREADCRUMB_TRAIL } from '../seo/breadcrumb-trail.token';
import { Crumb } from '../seo/breadcrumb-trail';
import { testProviders, text } from '../../testing/test-providers';
import { BreadcrumbComponent } from './breadcrumb.component';

describe('BreadcrumbComponent', () => {
  async function render(trail: readonly Crumb[]) {
    TestBed.configureTestingModule({
      providers: [...testProviders(), { provide: BREADCRUMB_TRAIL, useValue: signal(trail) }],
    });
    const fixture = TestBed.createComponent(BreadcrumbComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders nothing when the page has no trail (Home, 404)', async () => {
    expect((await render([])).querySelector('nav')).toBeNull();
  });

  it('links every crumb but the current page, which is marked aria-current', async () => {
    const el = await render([
      { name: 'Services', path: '/services' },
      { name: 'Quality Scan', path: '/services/quality-scan' },
    ]);
    expect(Array.from(el.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([
      '/services',
    ]);
    expect(text(el.querySelector('[aria-current=page]'))).toBe('Quality Scan');
    expect(el.querySelector('nav')!.getAttribute('aria-label')).toBeTruthy();
  });
});
