import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { foldLead, isolateLatin, parseInline } from '../../core/content/inline-markup';
import { APP_LANGUAGE } from '../../core/i18n/locale';
import { parseHref } from '../../core/routing/href';
import { PhTagComponent } from './ph-tag.component';

/** Renders a copy string with its inline markup (code, links, lang spans, placeholders). */
@Component({
  selector: 'app-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PhTagComponent],
  host: { style: 'display:contents' },
  /**
   * Written without a space between a block's braces and what it renders. Angular keeps a text
   * node that holds an interpolation, whitespace and all, so a tidily indented version of this
   * template put a space on both sides of every link, code span and placeholder — which reads as
   * "See the privacy policy ." wherever a link is followed by a full stop.
   */
  // prettier-ignore
  template: `@for (t of tokens(); track $index) {@if (t.type === 'text') {{{ t.text }}}@else if (t.type === 'bdi') {{{ t.lead }}<bdi>{{ t.text }}</bdi>}@else if (t.type === 'code') {<code>{{ t.text }}</code>}@else if (t.type === 'ph') {<app-ph [token]="t.text" />}@else if (t.type === 'lang') {<span [attr.lang]="t.lang" [attr.dir]="t.dir">{{ t.text }}</span>}@else {@let h = href(t.href);@if (h.kind === 'internal') {<a [routerLink]="h.path" [queryParams]="h.queryParams" [fragment]="h.fragment">{{ t.text }}</a>}@else if (h.kind === 'external') {<a [href]="h.href">{{ t.text }}</a>}@else {{{ t.text }}<app-ph [token]="h.token" />}}}`,
})
export class InlineTextComponent {
  readonly text = input.required<string>();
  private readonly rtl = inject(APP_LANGUAGE).dir === 'rtl';
  protected readonly tokens = computed(() => {
    const tokens = parseInline(this.text());
    return this.rtl ? foldLead(isolateLatin(tokens)) : tokens;
  });
  protected readonly href = parseHref;
}
