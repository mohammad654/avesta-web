import { Env, handleContact } from '../../server/contact/handler';

/** Cloudflare Pages Function: POST /api/contact. All the logic lives in server/contact. */
export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleContact(context.request, context.env);
