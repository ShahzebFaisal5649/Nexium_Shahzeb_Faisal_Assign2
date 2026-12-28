/** An error whose message is safe to show to the visitor. */
export class UserError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
    this.name = 'UserError';
  }
}
