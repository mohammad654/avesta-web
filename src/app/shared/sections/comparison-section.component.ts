import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { CONTENT_PROVIDER } from '../../core/content/content-provider.token';
import { ComparisonSection } from '../../core/content/content.models';
import { InlineTextComponent } from '../ui/inline-text.component';
import { SectionHeadingComponent } from './section-heading.component';
import { SectionComponent } from './section.component';

@Component({
  selector: 'app-comparison-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SectionComponent, SectionHeadingComponent, InlineTextComponent],
  styles: `
    td:last-child {
      font-weight: 500;
    }
    th[scope='row'] {
      white-space: nowrap;
    }
    /* Below $bp-md a row stacks: its label on top, the two sides next to each other. The roles
       in the template keep it a table for a screen reader once the display changes. */
    @media (max-width: 767px) {
      .table-wrap table {
        display: block;
        min-width: 0;
        font-size: var(--fs-small);
      }
      thead,
      tbody {
        display: block;
      }
      tr {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      th,
      td {
        padding-inline: var(--space-3);
        hyphens: auto;
        overflow-wrap: break-word;
      }
      th[scope='row'] {
        grid-column: 1 / -1;
        white-space: normal;
        border-bottom: 0;
        padding-bottom: 0;
      }
    }
  `,
  template: `
    @let s = section();
    <app-section [sectionId]="s.id" [tone]="s.tone">
      <app-section-heading [sectionId]="s.id" [heading]="s.heading" />
      <div class="table-wrap">
        <table role="table">
          <caption class="visually-hidden">
            {{
              s.caption
            }}
          </caption>
          <thead>
            <tr role="row">
              <td class="visually-hidden">{{ topic }}</td>
              <th scope="col" role="columnheader">{{ s.columns[0] }}</th>
              <th scope="col" role="columnheader">{{ s.columns[1] }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of s.rows; track row.label) {
              <tr role="row">
                <th scope="row" role="rowheader">{{ row.label }}</th>
                <td role="cell"><app-text [text]="row.a" /></td>
                <td role="cell"><app-text [text]="row.b" /></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </app-section>
  `,
})
export class ComparisonSectionComponent {
  readonly section = input.required<ComparisonSection>();
  protected readonly topic = inject(CONTENT_PROVIDER).chrome().microcopy.tableTopic;
}
