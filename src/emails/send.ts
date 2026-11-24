import { env } from '../config/env';
import type { CompanyKey } from '../config/companies';
import logger from '../utils/logger';
import type { EmailProps, EmailTemplateName } from './registry';
import { renderEmail } from './render';
import { getTransport, previewUrl } from './transport';

// The email IS the action here, so the caller must hear about a failure.
const mustDeliver: ReadonlySet<EmailTemplateName> = new Set(['passwordReset']);

/**
 * Renders one email in `company`'s brand and sends it. For anything a Candidate or their Referee
 * receives, `company` is the Candidate's stored Company, never a staff user's Selected Company.
 *
 * Delivery is best-effort (ADR 0001): a failure is logged and swallowed, because the action that
 * triggered the email has already been saved. Password reset is the exception and rethrows.
 */
export const sendEmail = async <T extends EmailTemplateName>(
  template: T,
  { to, company, props }: { to: string; company: CompanyKey; props: EmailProps<T> }
): Promise<void> => {
  try {
    const { subject, html, text } = await renderEmail(template, { company, props });
    const transport = await getTransport();
    const info = await transport.sendMail({ from: env.EMAIL_FROM, replyTo: env.EMAIL_REPLY_TO, to, subject, html, text });

    logger.info(`Email "${template}" for ${company} sent: ${info.messageId}`);
    const preview = previewUrl(info);
    if (preview) logger.info(`Email "${template}" preview: ${preview}`);
  } catch (error) {
    logger.error(`Email "${template}" for ${company} could not be sent`, { to, company, error });
    if (mustDeliver.has(template)) throw error;
  }
};
