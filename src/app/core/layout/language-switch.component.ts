import { PlatformLocation } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { APP_LOCALE, LANGUAGES } from '../i18n/locale';
import { twinUrl } from '../i18n/route-map';

/**
 * The language switch, in the header and in the footer. It goes to the *same* page in the other
 * language, never to Home, and keeps the query and the anchor.
 *
 * Plain `href`, not `routerLink`, on purpose: a search engine follows it, it works before
 * hydration, and the other language needs a fresh document — the page's language is fixed when
 * the app starts, so a client-side hop would leave the menu and footer in the old language.
 */
@Component({
  selector: 'app-language-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul
      class="lang-switch plain-list"
      [class.lang-switch--compact]="compact()"
      [attr.aria-label]="label()"
    >
      @for (item of links(); track item.code) {
        <li>
          @if (item.current) {
            <span class="lang-switch__item is-current" aria-current="true" [attr.lang]="item.code">
              @if (compact()) {
                <span aria-hidden="true">{{ item.short }}</span>
                <span class="visually-hidden">{{ item.label }}</span>
              } @else {
                {{ item.label }}
              }
            </span>
          } @else {
            <a
              class="lang-switch__item"
              [attr.href]="item.href"
              [attr.hreflang]="item.code"
              [attr.lang]="item.code"
            >
              @if (compact()) {
                <span aria-hidden="true">{{ item.short }}</span>
                <span class="visually-hidden">{{ item.label }}</span>
              } @else {
                {{ item.label }}
              }
            </a>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .lang-switch {
      display: flex;
      align-items: center;
    }
    /* English · Nederlands · العربية */
    .lang-switch li + li::before {
      content: '·';
      margin-inline: var(--space-2);
      color: var(--color-muted-on-dark);
    }
    /* The switch only ever sits on the dark chrome (utility bar, header, footer), so it takes
       that chrome's text colour. The global gold link colour is too dark on navy. */
    .lang-switch__item {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      /* WCAG 2.2 target size: the plain NL link is 18 x 19 px (F73). */
      min-width: 24px;
      min-height: 24px;
      color: var(--lang-switch-color, var(--color-cream));
    }
    a.lang-switch__item {
      text-decoration-color: var(--color-gold);
      text-underline-offset: 0.2em;
    }
    a.lang-switch__item:hover {
      color: var(--color-gold);
    }
    /* Compact (utility bar): EN / NL / AR, separated by a slash. */
    .lang-switch--compact li + li::before {
      content: '/';
      color: var(--color-line-on-dark);
    }
    .lang-switch__item.is-current {
      font-weight: 600;
      text-decoration: none;
    }
  `,
})
export class LanguageSwitchComponent {
  /** Accessible name of the list (`footer.languageLabel`). */
  readonly label = input.required<string>();
  /** Show the short code (EN / NL / AR) with the full language name for screen readers. */
  readonly compact = input(false);
  private readonly locale = inject(APP_LOCALE);
  private readonly router = inject(Router);
  private readonly location = inject(PlatformLocation);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    // The address the document was served at, not `Router.url`. The switch is in the app shell,
    // which renders before the router has navigated: `Router.url` is still `/` then, so the
    // starting value used to be Home's twin. On a hydrated page the first `NavigationEnd` can
    // land before this subscription does, and the link then kept pointing at Home for good.
    { initialValue: this.servedUrl() },
  );

  private servedUrl(): string {
    return `${this.location.pathname}${this.location.search}${this.location.hash}`;
  }

  protected readonly links = computed(() =>
    LANGUAGES.map((language) => ({
      code: language.code,
      label: language.label,
      short: language.short,
      current: language.code === this.locale,
      href: twinUrl(this.url(), language.code),
    })),
  );
}
