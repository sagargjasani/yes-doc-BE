import type { EmailTemplateName } from '../../src/emails/registry';
import { sendEmail } from '../../src/emails/send';

/** Emails handed to the (mocked) sendEmail so far, optionally only one template's. */
export const emailsSent = (template?: EmailTemplateName) =>
  jest
    .mocked(sendEmail)
    .mock.calls.filter(([name]) => !template || name === template)
    .map(([name, { to, company, props }]) => ({ template: name, to, company, props }));

/** The token at the end of an emailed link's path, e.g. `/reset-password/<token>`. */
export const tokenInLink = (path: string) => path.split('/').at(-1)!;
