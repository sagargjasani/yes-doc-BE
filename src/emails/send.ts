import { COMPANIES, type CompanyKey } from '../config/companies';
import logger from '../utils/logger';
import type { EmailProps, EmailTemplateName } from './registry';
import { renderEmail } from './render';
import { getTransport, previewUrl } from './transport';

// The email IS the action here, so the caller must hear about a failure.
const mustDeliver: ReadonlySet<EmailTemplateName> = new Set(['passwordReset']);

/**
 * Renders one email in `company`'s brand and sends it through `company`'s own mailbox, from its
 * sender with its reply-to. For anything a Candidate or their Referee receives, `company` is the
 * Candidate's stored Company, never a staff user's Selected Company.
 *
 * Delivery is best-effort (ADR 0001): a failure is logged and resolves to false, because the action
 * that triggered the email has already been saved. Password reset is the exception and rethrows.
 *
 * @returns whether the email was handed to the mailbox.
 */
export const sendEmail = async <T extends EmailTemplateName>(
  template: T,
  { to, company, props }: { to: string; company: CompanyKey; props: EmailProps<T> }
): Promise<boolean> => {
  try {
    const { subject, html, text } = await renderEmail(template, { company, props });
    const { from, replyTo } = COMPANIES[company].mailbox;
    const transport = await getTransport(company);
    const info = await transport.sendMail({ from, replyTo, to, subject, html, text });

    logger.info(`Email "${template}" for ${company} sent: ${info.messageId}`);
    const preview = previewUrl(info);
    if (preview) logger.info(`Email "${template}" preview: ${preview}`);
    return true;
  } catch (error) {
    logger.error(`Email "${template}" for ${company} could not be sent`, { template, to, company, error });
    if (mustDeliver.has(template)) throw error;
    return false;
  }
};
