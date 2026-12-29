import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SiteContent } from '../content/content.models';
import { CtaComponent } from '../../shared/ui/cta.component';
import { IconComponent } from '../../shared/ui/icon.component';

/**
 * Full-height mobile sheet (< 960px). It is a native `<dialog>` opened with `showModal()`, so the
 * browser itself traps focus, makes the page behind it inert, handles Escape and gives focus back
 * to the Menu button (brief 2.2). That replaced CDK's focus trap, whose two `aria-hidden`
 * `tabindex="0"` anchors are focusable elements hidden from assistive technology (go-live F83),
 * and it is what lets axe read the page behind the sheet instead of giving up on it.
 */
@Component({
  selector: 'app-mobile-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, CtaComponent, IconComponent],
  styleUrl: './mobile-menu.component.scss',
  template: `
    <dialog
      #sheet
      id="mobile-menu"
      class="sheet on-dark"
      [attr.aria-label]="nav().menu"
      (close)="closed.emit()"
    >
      <div class="sheet__top">
        <button type="button" class="btn btn--ghost btn--small" (click)="close()">
          <app-icon name="close" />{{ nav().close }}
        </button>
      </div>
      <nav [attr.aria-label]="nav().label">
        <ul class="sheet__list">
          @for (item of nav().items; track item.href) {
            <li>
              @if (item.children) {
                <details class="disclosure">
                  <summary>{{ item.label }}</summary>
                  <ul class="sheet__sub">
                    @for (child of item.children; track child.href) {
                      <li>
                        <a
                          [routerLink]="child.href"
                          routerLinkActive="is-active"
                          [routerLinkActiveOptions]="{ exact: true }"
                          ariaCurrentWhenActive="page"
                          >{{ child.label }}</a
                        >
                      </li>
                    }
                  </ul>
                </details>
              } @else {
                <a
                  class="sheet__link"
                  [routerLink]="item.href"
                  routerLinkActive="is-active"
                  [routerLinkActiveOptions]="{ exact: true }"
                  ariaCurrentWhenActive="page"
                  >{{ item.label }}</a
                >
              }
            </li>
          }
        </ul>
      </nav>
      <div class="actions">
        @for (cta of nav().ctas; track cta.href) {
          <app-cta [cta]="cta" />
        }
      </div>
    </dialog>
  `,
})
export class MobileMenuComponent {
  readonly nav = input.required<SiteContent['nav']>();
  readonly closed = output<void>();

  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  constructor() {
    const body = inject(DOCUMENT).body;
    body.style.overflow = 'hidden';
    inject(DestroyRef).onDestroy(() => (body.style.overflow = ''));
    // A modal dialog has to be opened from script; the element renders shut, so nothing flashes.
    // `showModal` is absent from the DOM shim the unit tests render in, where there is no top
    // layer to open into; the real modality is driven in tests/e2e/a11y-interaction.spec.ts.
    afterNextRender(() => this.sheet().nativeElement.showModal?.());
  }

  /**
   * Escape and the Close button both end at the dialog's own `close` event, which tells the
   * header to drop the sheet and put focus back on the Menu button, so the two paths cannot
   * disagree about where focus ends up.
   */
  protected close(): void {
    const sheet = this.sheet().nativeElement;
    // Shut the dialog *before* the header puts focus back: while it is open and modal, everything
    // outside it is inert and a `focus()` on the Menu button is simply ignored. `close` is absent
    // from the DOM shim the unit tests render in, which has no modality to lift either.
    if (sheet.close) sheet.close();
    else this.closed.emit();
  }
}
