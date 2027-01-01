import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CONTENT_PROVIDER } from '../../core/content/content-provider.token';
import { injectLocalUrl } from '../../core/i18n/route-map';
import { Cta } from '../../core/content/content.models';
import { CtaComponent } from '../ui/cta.component';
import { InlineTextComponent } from '../ui/inline-text.component';
import { PriceTagComponent } from '../ui/price-tag.component';

/** Services price list with a "Book a call" per row (brief 3.4). Reused on /pricing. */
@Component({
  selector: 'app-services-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CtaComponent, InlineTextComponent, PriceTagComponent],
  styles: `
    td:nth-child(3) {
      white-space: nowrap;
      font-weight: 600;
    }
    /* The price stays one bold line; what qualifies it sits under it, in the quiet style. */
    td:nth-child(3) .micro,
    td:nth-child(3) .badge {
      display: block;
      width: fit-content;
      margin: 0;
      font-weight: 400;
      white-space: normal;
    }
  `,
  template: `
    <div class="table-wrap">
      <table>
        <caption class="visually-hidden">
          {{
            labels().tableCaption
          }}
        </caption>
        <thead>
          <tr>
            <th scope="col">{{ labels().colService }}</th>
            <th scope="col">{{ labels().colDescription }}</th>
            <th scope="col">{{ labels().colPrice }}</th>
            <th scope="col">
              <span class="visually-hidden">{{ labels().colAction }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.service.slug) {
            <tr>
              <th scope="row">{{ row.service.name }}</th>
              <td><app-text [text]="row.service.card" /></td>
              <td>
                @if (row.service.price.launchLabel; as launch) {
                  <span class="badge">{{ launch }}</span>
                }
                <app-price-tag [price]="row.service.price" />
                <span class="micro">{{ excl }}</span>
                @if (row.service.price.note; as note) {
                  <span class="micro">{{ note }}</span>
                }
              </td>
              <td><app-cta [cta]="row.cta" size="small" /></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    <p class="footnote">{{ labels().pricingNote }}</p>
  `,
})
export class ServicesTableComponent {
  private readonly content = inject(CONTENT_PROVIDER);
  private readonly localUrl = injectLocalUrl();
  readonly showNote = input(true);
  protected readonly excl = this.content.chrome().microcopy.excludingVat;
  protected readonly labels = computed(() => this.content.serviceLabels());
  protected readonly rows = computed(() =>
    this.content.services().map((service) => {
      const label = service.quote ?? this.labels().book;
      const href = this.localUrl('/contact');
      const cta: Cta = { label, href, variant: 'ghost', ariaLabel: `${label}: ${service.name}` };
      return { service, cta };
    }),
  );
}
