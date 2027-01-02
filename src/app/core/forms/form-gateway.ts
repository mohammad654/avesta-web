import { InjectionToken } from '@angular/core';

export type FormKind = 'contact' | 'cra-result';

/** Sends a form submission to the form endpoint. Components depend on this, never on fetch. */
export interface FormGateway {
  /**
   * False while the endpoint is an unfilled placeholder. A form must read this *before* the
   * visitor types and say that it cannot send, instead of taking a message it would then lose.
   */
  readonly configured: boolean;
  send(kind: FormKind, payload: Record<string, unknown>): Promise<void>;
}

export const FORM_GATEWAY = new InjectionToken<FormGateway>('FORM_GATEWAY');
