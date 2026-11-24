import type { EmailTheme } from '../../config/companies';
import { ACCOUNT_SETUP_LINK_HOURS } from '../../constants/linkExpiry';
import { type AppPath, useEmailTheme } from '../components/brand';
import { duration } from '../components/duration';
import { Paragraph, PrimaryButton } from '../components/Content';
import { Layout } from '../components/Layout';

export interface CandidateInviteProps {
  firstName: string;
  setPasswordPath: AppPath;
}

export const subject = (_: CandidateInviteProps, { name }: EmailTheme) => `Welcome to ${name}: set up your account`;

export const CandidateInvite = ({ firstName, setPasswordPath }: CandidateInviteProps) => {
  const { name } = useEmailTheme();
  return (
    <Layout
      preview={`Set your password to start your application with ${name}.`}
      heading={`Welcome to ${name}`}
      whyReceived={`You're receiving this email because a ${name} consultant created a candidate account for you.`}
    >
      <Paragraph>Hi {firstName},</Paragraph>
      <Paragraph>
        We've created your candidate account. Set a password to sign in, then you can fill in your application form and
        upload your documents.
      </Paragraph>
      <PrimaryButton path={setPasswordPath}>Set your password</PrimaryButton>
      <Paragraph>This link is valid for {duration(ACCOUNT_SETUP_LINK_HOURS, 'hour')}.</Paragraph>
    </Layout>
  );
};

CandidateInvite.PreviewProps = {
  firstName: 'Amara',
  setPasswordPath: '/create-password/3f9c2e7a1b',
} satisfies CandidateInviteProps;
