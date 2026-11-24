import type { ComponentType } from 'react';
import type { EmailTheme } from '../config/companies';
import * as applicationApproved from './templates/ApplicationApproved';
import * as applicationChangesRequired from './templates/ApplicationChangesRequired';
import * as candidateInvite from './templates/CandidateInvite';
import * as documentChangesRequired from './templates/DocumentChangesRequired';
import * as documentsApproved from './templates/DocumentsApproved';
import * as passwordReset from './templates/PasswordReset';
import * as referenceRequest from './templates/ReferenceRequest';
import * as referenceResubmission from './templates/ReferenceResubmission';
import * as staffInvite from './templates/StaffInvite';

interface EmailTemplate<P> {
  component: ComponentType<P> & { PreviewProps?: P };
  /** The subject line, in the theme of the Company the email is sent for. */
  subject: (props: P, theme: EmailTheme) => string;
}

// Props are inferred from the component alone: its sample PreviewProps are narrower than the props it accepts.
const template = <P>(
  component: ComponentType<P> & { PreviewProps?: NoInfer<P> },
  subject: EmailTemplate<NoInfer<P>>['subject']
): EmailTemplate<P> => ({
  component,
  subject,
});

/**
 * Every email the system sends. Add a template file, register it here, then add its preview to
 * templates/yesdoc/ and templates/figo/.
 */
export const emailTemplates = {
  candidateInvite: template(candidateInvite.CandidateInvite, candidateInvite.subject),
  staffInvite: template(staffInvite.StaffInvite, staffInvite.subject),
  passwordReset: template(passwordReset.PasswordReset, passwordReset.subject),
  applicationApproved: template(applicationApproved.ApplicationApproved, applicationApproved.subject),
  applicationChangesRequired: template(applicationChangesRequired.ApplicationChangesRequired, applicationChangesRequired.subject),
  documentsApproved: template(documentsApproved.DocumentsApproved, documentsApproved.subject),
  documentChangesRequired: template(documentChangesRequired.DocumentChangesRequired, documentChangesRequired.subject),
  referenceRequest: template(referenceRequest.ReferenceRequest, referenceRequest.subject),
  referenceResubmission: template(referenceResubmission.ReferenceResubmission, referenceResubmission.subject),
};

export type EmailTemplates = typeof emailTemplates;
export type EmailTemplateName = keyof EmailTemplates;
export type EmailProps<T extends EmailTemplateName> = EmailTemplates[T] extends EmailTemplate<infer P> ? P : never;
