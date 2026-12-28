import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FounderSection } from '../../core/content/content.models';
import { hasPlaceholder } from '../../core/content/placeholders';
import { CtaComponent } from '../ui/cta.component';
import { InlineTextComponent } from '../ui/inline-text.component';
import { PhTagComponent } from '../ui/ph-tag.component';
import { SectionHeadingComponent } from './section-heading.component';
import { SectionComponent } from './section.component';

@Component({
  selector: 'app-founder-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgOptimizedImage,
    SectionComponent,
    SectionHeadingComponent,
    CtaComponent,
    InlineTextComponent,
    PhTagComponent,
  ],
  // The portrait has no frame: the studio photo is shot on pure white, and multiply turns that
  // white into the section ground, so the founder stands in the page on a gold rule. Only use
  // this section on a light tone; on navy the cream ground would show as a box.
  styles: `
    .founder {
      display: grid;
      gap: var(--space-7);
      align-items: start;
    }
    @media (min-width: 960px) {
      .founder {
        grid-template-columns: 360px minmax(0, 1fr);
        gap: var(--space-8);
      }
    }
    /* Sections use content-visibility, which isolates blending from the body's cream, so the
       figure carries its own ground for the photo to multiply onto. */
    .founder__figure {
      margin: 0;
      max-width: 360px;
      background: var(--color-cream);
      isolation: isolate;
    }
    .founder__photo {
      display: block;
      width: 100%;
      height: auto;
      mix-blend-mode: multiply;
    }
    .founder__empty {
      display: grid;
      place-items: center;
      aspect-ratio: 4 / 5;
      border: 1.5px dashed var(--color-line);
      background: var(--color-gold-soft);
      padding: var(--space-4);
      text-align: center;
    }
    .founder__caption {
      border-top: 2px solid var(--color-gold-ink);
      padding-top: var(--space-4);
    }
    .founder__name {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: var(--fs-h3);
      letter-spacing: 0.02em;
      line-height: 1.25;
      margin: 0;
    }
    .founder__role {
      color: var(--color-muted);
      margin: var(--space-1) 0 0;
    }
    .founder__text {
      max-width: 62ch;
    }
    @media (min-width: 960px) {
      .founder__text {
        padding-top: var(--space-6);
      }
    }
    blockquote {
      margin: 0 0 var(--space-6);
      font-size: var(--fs-closing);
      font-weight: 500;
      line-height: 1.35;
      text-wrap: balance;
      color: var(--color-navy);
    }
    blockquote p {
      margin: 0;
      text-indent: -0.42em;
    }
  `,
  template: `
    @let s = section();
    <app-section [sectionId]="s.id" [tone]="s.tone">
      <app-section-heading [sectionId]="s.id" [heading]="s.heading" />
      <div class="founder">
        <figure class="founder__figure">
          @if (hasPhoto()) {
            <img
              class="founder__photo"
              [ngSrc]="s.photo"
              width="720"
              height="900"
              [alt]="s.photoAlt"
            />
          } @else {
            <div class="founder__empty" role="img" [attr.aria-label]="s.photoAlt">
              <app-ph [token]="s.photo" />
            </div>
          }
          <figcaption class="founder__caption">
            <p class="founder__name">{{ s.name }}</p>
            <p class="founder__role"><app-text [text]="s.role" /></p>
          </figcaption>
        </figure>
        <div class="founder__text">
          <blockquote>
            <p>
              “{{ s.quote }}”
              @if (s.quoteFlag) {
                {{ ' ' }}<app-text [text]="s.quoteFlag" />
              }
            </p>
          </blockquote>
          @for (paragraph of s.paragraphs; track $index) {
            <p><app-text [text]="paragraph" /></p>
          }
          <div class="actions">
            @for (cta of s.ctas; track cta.label) {
              <app-cta [cta]="cta" />
            }
          </div>
        </div>
      </div>
    </app-section>
  `,
})
export class FounderSectionComponent {
  readonly section = input.required<FounderSection>();
  protected readonly hasPhoto = computed(() => !hasPlaceholder(this.section().photo));
}
