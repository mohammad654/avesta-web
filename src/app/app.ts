import { DOCUMENT, PlatformLocation } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { CONTENT_PROVIDER } from './core/content/content-provider.token';
import { APP_LANGUAGE } from './core/i18n/locale';
import { BackToTopComponent } from './core/layout/back-to-top.component';
import { BreadcrumbComponent } from './core/layout/breadcrumb.component';
import { FooterComponent } from './core/layout/footer.component';
import { HeaderComponent } from './core/layout/header.component';
import { UtilityBarComponent } from './core/layout/utility-bar.component';
import { WhatsappButtonComponent } from './core/layout/whatsapp-button.component';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterOutlet,
    UtilityBarComponent,
    HeaderComponent,
    BreadcrumbComponent,
    FooterComponent,
    BackToTopComponent,
    WhatsappButtonComponent,
  ],
  template: `
    <a id="top" class="skip-link" [href]="skipHref()">{{ skipLink }}</a>
    @defer (hydrate on idle) {
      <app-utility-bar />
    }
    <app-header />
    <main id="main" tabindex="-1">
      <app-breadcrumb />
      <router-outlet />
    </main>
    @defer (hydrate on idle) {
      <app-footer />
    }
    <div class="floating-actions" role="complementary">
      @defer (hydrate on idle) {
        <app-back-to-top />
        <app-whatsapp-button />
      }
    </div>
  `,
  styles: `
    .skip-link {
      position: absolute;
      inset-inline-start: var(--space-4);
      top: -100px;
      z-index: 100;
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-sm);
      background: var(--color-gold);
      color: var(--color-navy);
      font-weight: 600;
      --focus-color: var(--color-cream);
    }
    .skip-link:focus {
      top: var(--space-2);
    }
    /* Bottom-right stack: back-to-top above WhatsApp. Only the buttons themselves take clicks. */
    .floating-actions {
      position: fixed;
      inset-inline-end: max(var(--space-4), env(safe-area-inset-right));
      bottom: max(var(--space-4), env(safe-area-inset-bottom));
      z-index: 40;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: var(--space-3);
      pointer-events: none;
    }
  `,
})
export class App {
  protected readonly skipLink = inject(CONTENT_PROVIDER).chrome().microcopy.skipLink;
  /**
   * The whole URL of this page plus `#main`, never a bare `#main`: `<base href="/">` resolves a
   * fragment-only link against the base, so `href="#main"` sent every page but Home to the top of
   * Home instead of past its menu — the bypass mechanism itself took you off the page (F87).
   */
  protected readonly skipHref = signal('#main');

  constructor() {
    const doc = inject(DOCUMENT);
    const location = inject(PlatformLocation);
    // The address the document was served at: right during prerender and on the first paint.
    this.skipHref.set(`${location.pathname}${location.search}#main`);
    // The page's language, from its URL. Set before the first render, so the prerendered HTML
    // carries <html lang="nl" dir="ltr"> — not only the hydrated page. `dir` comes from the
    // language table, which is what an RTL language (Arabic, prepared) will need.
    const language = inject(APP_LANGUAGE);
    doc.documentElement.setAttribute('lang', language.code);
    doc.documentElement.setAttribute('dir', language.dir);
    // After client-side navigation, move focus to the heading of the page just opened, so a
    // screen reader reads its name first. The heading is only focusable by script (tabindex -1),
    // so it never joins the tab order. A page whose heading is still deferred falls back to <main>.
    const injector = inject(Injector);
    const router = inject(Router);
    // Only a new page moves focus. A filter, a tab or a billing period writes itself into the
    // query string, which is a navigation too: moving focus there would take it off the control
    // the visitor is still using (go-live F47).
    // `null` until the first navigation ends, which is the page the visitor arrived on: focus
    // belongs at the top of the document there, not on its heading.
    let lastPage: string | null = null;
    router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        this.skipHref.set(`${e.urlAfterRedirects.split('#')[0]}#main`);
        const page = pagePart(e.urlAfterRedirects);
        const previous = lastPage;
        lastPage = page;
        if (previous === null || previous === page || e.urlAfterRedirects.includes('#')) return;
        afterNextRender(
          () => {
            const target =
              doc.querySelector<HTMLElement>('main#main h1') ?? doc.getElementById('main');
            target?.setAttribute('tabindex', '-1');
            target?.focus({ preventScroll: true });
          },
          { injector },
        );
      });
  }
}

/** The page a URL names, without its query string or anchor: `/pricing?billing=yearly` → `/pricing`. */
function pagePart(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}
