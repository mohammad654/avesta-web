import type pricingJson from '../../../../../content/pricing.json';
import type servicesJson from '../../../../../content/services.json';
import { Cta, HasFaq, HasSeo } from './seo.models';

export interface Price {
  amount: number | null;
  unit: 'fixed' | 'month' | 'hour';
  display?: string;
  /** One line under the price: "Regular EUR 2,450", "cancel monthly". */
  note?: string;
  /** Badge text when the price is a launch offer, e.g. "Launch offer". */
  launchLabel?: string;
  /** e.g. "[PRICE_CRA_SCAN]"; shown in development while amount is null. */
  placeholder?: string;
}

/** A headed paragraph on a service page; `note` is its footnote line. */
export interface ServiceNote {
  heading: string;
  body: string;
  note?: string;
}

export interface Service extends HasSeo, HasFaq {
  slug: string;
  name: string;
  /** The H1, when it says more than `name`; cards, menu and breadcrumbs keep `name`. */
  heading?: string;
  /** Schema.org `serviceType`: the category the service belongs to, in the page's language. */
  serviceType: string;
  card: string;
  promise: string;
  /** Internal route when the service has no detail page (freelance). */
  href?: string;
  /** `false` keeps the service out of the whole site until the founder confirms it. */
  enabled?: boolean;
  whoFor: string[];
  deliverables: string[];
  deliverablesNote?: string;
  steps: { day: string; text: string }[];
  needs: string[];
  microcopy?: string;
  delivery?: string;
  price: Price;
  /** What the reader is struggling with, before the offer. */
  problem?: ServiceNote;
  /** Further headed blocks for the other searches this page answers. */
  topics?: ServiceNote[];
  /** Why to believe it; founder experience is labelled as such. */
  proof?: ServiceNote;
  /** Label of the price box button, e.g. "Get a quote"; falls back to `labels.book`. */
  quote?: string;
  /** Related services, the founder's case and Contact; replaces the two product links. */
  related?: Cta[];
}

interface PlanInclude {
  text: string;
  comingSoon?: boolean;
}

export interface Plan {
  id: 'community' | 'team' | 'business' | 'enterprise';
  name: string;
  for: string;
  includes: PlanInclude[];
  monthly: number | null;
  yearly: number | null;
  /** Wording that replaces the amount outright: "Free", "Custom pricing". */
  display?: string;
  /** One line under the price: what it includes, or the regular price a launch price replaces. */
  note?: string;
  /** Badge text when the price is a launch offer, e.g. "Launch offer". */
  launchLabel?: string;
  /** Placeholder shown in development while the price is null. */
  placeholder?: string;
  unitLabel?: string;
  highlighted?: boolean;
  highlightLabel?: string;
  cta: Cta;
}

export interface PricingData {
  plans: Plan[];
  annualDiscount: string;
  /** One line above the tabs: how long the launch prices hold. */
  launchNote?: string;
  /** One line under the plan cards: the trial offer. */
  plansNote?: string;
  businessThreshold: number;
  thresholdFlag: string;
  labels: PricingLabels;
}

export type PricingLabels = (typeof pricingJson)['labels'];
export type ServiceLabels = (typeof servicesJson)['labels'];

export interface ServicesFile {
  labels: ServiceLabels;
  /** Shared "What we need from you" list, used when a service has none of its own. */
  needs: string[];
  services: Service[];
}
