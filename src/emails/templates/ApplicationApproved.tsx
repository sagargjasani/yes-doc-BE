import type { AppPath } from '../components/brand';
import { Paragraph, PrimaryButton } from '../components/Content';
import { Layout, useOnboardingNote } from '../components/Layout';

export interface ApplicationApprovedProps {
  firstName: string;
  uploadPath: AppPath;
}

export const subject = () => 'Your application is approved: next, upload your documents';

export const ApplicationApproved = ({ firstName, uploadPath }: ApplicationApprovedProps) => (
  <Layout
    preview="Your application form is approved. Next, upload your documents."
    heading="Your application is approved"
    whyReceived={useOnboardingNote()}
  >
    <Paragraph>Hi {firstName},</Paragraph>
    <Paragraph>
      Great news: we've approved your application form. The next step is to upload your documents, such as your
      passport, proof of address and DBS certificate.
    </Paragraph>
    <PrimaryButton path={uploadPath}>Upload documents</PrimaryButton>
  </Layout>
);

ApplicationApproved.PreviewProps = {
  firstName: 'Amara',
  uploadPath: '/candidate/document-form',
} satisfies ApplicationApprovedProps;
