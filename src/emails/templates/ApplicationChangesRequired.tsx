import type { AppPath } from '../components/brand';
import { Highlight, Paragraph, PrimaryButton } from '../components/Content';
import { Layout, useOnboardingNote } from '../components/Layout';

export interface ApplicationChangesRequiredProps {
  firstName: string;
  reason: string;
  applicationPath: AppPath;
}

export const subject = () => 'Changes needed on your application';

export const ApplicationChangesRequired = ({ firstName, reason, applicationPath }: ApplicationChangesRequiredProps) => (
  <Layout
    preview="We've reviewed your application form and need a few changes."
    heading="Changes needed on your application"
    whyReceived={useOnboardingNote()}
  >
    <Paragraph>Hi {firstName},</Paragraph>
    <Paragraph>Thanks for sending your application form. We've reviewed it and need you to make some changes:</Paragraph>
    <Highlight title="What to change">{reason}</Highlight>
    <Paragraph>Once you've updated the form, submit it again and we'll take another look.</Paragraph>
    <PrimaryButton path={applicationPath}>Update application</PrimaryButton>
  </Layout>
);

ApplicationChangesRequired.PreviewProps = {
  firstName: 'Amara',
  reason: 'Please explain the gap in your employment history between March and September 2023.',
  applicationPath: '/candidate/application-form',
} satisfies ApplicationChangesRequiredProps;
