import { DurableObject } from 'cloudflare:workers';
import worker, { MessengerSession as SessionLogic } from './worker.js';

export default worker;
export class MessengerSession extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.session = new SessionLogic(ctx, env);
  }
  fetch(request) { return this.session.fetch(request); }
  alarm() { return this.session.alarm(); }
}
