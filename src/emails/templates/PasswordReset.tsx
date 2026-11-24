import type { EmailTheme } from '../../config/companies';
import { PASSWORD_RESET_LINK_HOURS } from '../../constants/linkExpiry';
import type { AppPath } from '../components/brand';
import { duration } from '../components/duration';
import { Paragraph, PrimaryButton } from '../components/Content';
import { Layout } from '../components/Layout';

export interface PasswordResetProps {
  firstName: string;
  resetPath: AppPath;
}

export const subject = (_: PasswordResetProps, { name }: EmailTheme) => `Reset your ${name} password`;

const hours = duration(PASSWORD_RESET_LINK_HOURS, 'hour');

export const PasswordReset = ({ firstName, resetPath }: PasswordResetProps) => (
  <Layout
    preview={`Use this link within ${hours} to choose a new password.`}
    heading="Reset your password"
    whyReceived="You're receiving this email because someone asked to reset the password for this email address."
  >
    <Paragraph>Hi {firstName},</Paragraph>
    <Paragraph>We received a request to reset your password. Choose a new one using the button below.</Paragraph>
    <PrimaryButton path={resetPath}>Reset password</PrimaryButton>
    <Paragraph>This link is valid for {hours}.</Paragraph>
    <Paragraph>If you didn't ask to reset your password, you can ignore this email. Your password won't change.</Paragraph>
  </Layout>
);

PasswordReset.PreviewProps = {
  firstName: 'Amara',
  resetPath: '/reset-password/3f9c2e7a1b',
} satisfies PasswordResetProps;
