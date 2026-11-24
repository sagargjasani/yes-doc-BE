import path from 'node:path';
import fse from 'fs-extra';
import request from 'supertest';
import { COMPANIES, COMPANY_KEYS, type CompanyKey } from '../src/config/companies';
import { Role } from '../src/models/User.model';
import CandidateProfileModel from '../src/models/CandidateProfile.model';
import ReferenceFormModel from '../src/models/ReferenceForm.model';
import { sendEmail } from '../src/emails/send';
import { downloadS3File } from '../src/services/s3.service';
import { candidateIn, loginAs, randomMobile, staffIn, visitorOn } from './helpers/auth';
import { reviewDocuments, submittedCandidate, upload } from './helpers/documents';
import { emailsSent } from './helpers/emails';
import { getTestServer } from './helpers/server';
import { otherCompanyThan } from './helpers/companies';

const newPerson = (firstName: string) => ({
  firstName,
  lastName: 'Okafor',
  email: `${firstName.toLowerCase()}-${Date.now()}@example.com`,
  mobile: randomMobile(),
});

/** Asks for a password reset on `siteCompany`'s web address, the account's own. */
const forgotPassword = (siteCompany: CompanyKey, email: string) =>
  visitorOn(siteCompany).post('/api/auth/forgot-password').send({ email });

// Each Candidate's emails are checked while staff have the other Company selected, so an email in
// the Candidate's Company took it from the Candidate, never from the Selected Company.
describe.each(COMPANY_KEYS.map((company) => [company, otherCompanyThan(company)]))(
  'emails to a %s Candidate, while staff have %s selected',
  (company, selected) => {
    it('invites them to set a password when staff add them, in the Company they are added to', async () => {
      const staff = await staffIn(company);
      const { user: consultant } = await loginAs(Role.CONSULTANT);
      const person = newPerson('Amara');

      const res = await staff.post('/api/candidates/add-candidate').send({
        ...person,
        consultant: consultant._id.toString(),
        appliedFor: 'Healthcare Assistant',
        location: 'Leeds',
        sendRegistrationLink: true,
      });

      expect(res.status).toBe(201);
      expect(emailsSent()).toEqual([
        {
          template: 'candidateInvite',
          to: person.email,
          company,
          props: { firstName: 'Amara', setPasswordPath: expect.stringMatching(/^\/create-password\/[0-9a-f]{64}$/) },
        },
      ]);
    });

    it('invites them again to set a password', async () => {
      const { user } = await candidateIn(company);

      const res = await (await staffIn(selected)).post('/api/candidates/send-registration-link').send({ userId: user._id.toString() });

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'candidateInvite',
          to: user.email,
          company,
          props: { firstName: 'Test', setPasswordPath: expect.stringMatching(/^\/create-password\/[0-9a-f]{64}$/) },
        },
      ]);
    });

    it('asks for application form changes, quoting the reason and linking to the form', async () => {
      const { profile } = await candidateIn(company, { applicationStatus: 'APPLICATION_FORM_SUBMITTED' });

      const res = await (await staffIn(selected))
        .put(`/api/candidates/application-form/${profile!._id}/changes-required`)
        .send({ reason: 'Employment gap in 2023 is not explained' });

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'applicationChangesRequired',
          to: profile!.email,
          company,
          props: { firstName: 'Test', reason: 'Employment gap in 2023 is not explained', applicationPath: '/candidate/application-form' },
        },
      ]);
    });

    it('tells them their application is approved and links to the document upload', async () => {
      const candidate = await candidateIn(company, { applicationStatus: 'APPLICATION_FORM_SUBMITTED' });
      await upload(candidate.agent, 'signature', { category: 'Form', mimeType: 'image/png', filename: 'signature.png' });
      jest.mocked(downloadS3File).mockResolvedValue(fse.readFileSync(path.join(__dirname, 'fixtures', 'image.png')));

      const res = await (await staffIn(selected)).put(`/api/candidates/application-form/${candidate.id}/approve`);

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'applicationApproved',
          to: candidate.profile!.email,
          company,
          props: { firstName: 'Test', uploadPath: '/candidate/document-form' },
        },
      ]);
    });

    it('tells them every document is approved', async () => {
      const candidate = await submittedCandidate('BRITISH_IRISH', company);

      const res = await reviewDocuments(await staffIn(selected), candidate.profile!._id.toString());

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        { template: 'documentsApproved', to: candidate.profile!.email, company, props: { firstName: 'Test' } },
      ]);
    });

    it('lists the documents to upload again', async () => {
      const candidate = await submittedCandidate('BRITISH_IRISH', company);

      const res = await reviewDocuments(await staffIn(selected), candidate.profile!._id.toString(), {
        Passport: 'Photo page is cut off',
      });

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'documentChangesRequired',
          to: candidate.profile!.email,
          company,
          props: {
            firstName: 'Test',
            rejected: [{ label: 'Passport', rejectionReason: 'Photo page is cut off' }],
            uploadPath: '/candidate/document-form',
          },
        },
      ]);
    });

    it('emails a password reset link', async () => {
      const { user } = await candidateIn(company);

      const res = await forgotPassword(company, user.email);

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'passwordReset',
          to: user.email,
          company,
          props: { firstName: 'Test', resetPath: expect.stringMatching(/^\/reset-password\/[0-9a-f]{64}$/) },
        },
      ]);
    });
  }
);

describe.each(COMPANY_KEYS.map((company) => [company, otherCompanyThan(company)]))(
  "emails to a %s Candidate's Referee, while staff have %s selected",
  (company, selected) => {
    const candidateWithReferee = async () => {
      const { profile } = await candidateIn(company);
      await CandidateProfileModel.updateOne(
        { _id: profile!._id },
        { $set: { ref1Name: 'Dr Grace Mensah', ref1Email: 'grace@clinic.example', ref1Company: 'Clinic', ref1Relationship: 'Manager' } }
      );
      return profile!;
    };

    it('asks the Referee for a reference about the Candidate', async () => {
      const profile = await candidateWithReferee();

      const res = await (await staffIn(selected))
        .post('/api/reference-forms/send')
        .send({ candidateId: profile._id.toString(), refereeIndex: 1 });

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'referenceRequest',
          to: 'grace@clinic.example',
          company,
          props: {
            refereeName: 'Dr Grace Mensah',
            candidateName: 'Test Candidate',
            referencePath: expect.stringMatching(/^\/reference-form\/[0-9a-f]{64}$/),
          },
        },
      ]);
    });

    it('sends a rejected Reference Form back to the same Referee with the reason', async () => {
      const profile = await candidateWithReferee();
      const staff = await staffIn(selected);
      await staff.post('/api/reference-forms/send').send({ candidateId: profile._id.toString(), refereeIndex: 1 });
      const form = await ReferenceFormModel.findOne({ candidate: profile._id });
      jest.mocked(sendEmail).mockClear();

      const res = await staff.post(`/api/reference-forms/${form!._id}/reject`).send({ reason: 'Please add employment dates' });

      expect(res.status).toBe(200);
      expect(emailsSent()).toEqual([
        {
          template: 'referenceResubmission',
          to: 'grace@clinic.example',
          company,
          props: {
            refereeName: 'Dr Grace Mensah',
            candidateName: 'Test Candidate',
            reason: 'Please add employment dates',
            referencePath: expect.stringMatching(/^\/reference-form\/[0-9a-f]{64}$/),
          },
        },
      ]);
    });
  }
);

// Staff belong to no Company. Their emails always come from Yes Doc, whatever Company they have selected.
describe.each(COMPANY_KEYS)('emails to staff users, from an admin with %s selected', (selected) => {
  it('invites a new staff user from Yes Doc, naming their role', async () => {
    const person = newPerson('Priya');

    const res = await (await staffIn(selected)).post('/api/users').send({ ...person, role: Role.COMPLIANCE });

    expect(res.status).toBe(201);
    expect(emailsSent()).toEqual([
      {
        template: 'staffInvite',
        to: person.email,
        company: 'yesdoc',
        props: {
          firstName: 'Priya',
          role: Role.COMPLIANCE,
          setPasswordPath: expect.stringMatching(/^\/create-password\/[0-9a-f]{64}$/),
        },
      },
    ]);
  });

  it('resends a staff invitation from Yes Doc', async () => {
    const { user } = await loginAs(Role.CONSULTANT);

    const res = await (await staffIn(selected)).post(`/api/users/${user._id}/resend-invitation`);

    expect(res.status).toBe(200);
    expect(emailsSent()).toEqual([
      { template: 'staffInvite', to: user.email, company: 'yesdoc', props: expect.objectContaining({ role: Role.CONSULTANT }) },
    ]);
  });
});

describe('password reset for staff', () => {
  it('emails a reset link from Yes Doc', async () => {
    const { user } = await loginAs(Role.CONSULTANT);

    const res = await forgotPassword('yesdoc', user.email);

    expect(res.status).toBe(200);
    expect(emailsSent()).toEqual([
      {
        template: 'passwordReset',
        to: user.email,
        company: 'yesdoc',
        props: { firstName: 'Test', resetPath: expect.stringMatching(/^\/reset-password\/[0-9a-f]{64}$/) },
      },
    ]);
  });

  it('reports a failure when the reset email cannot be sent', async () => {
    const { user } = await loginAs(Role.CONSULTANT);
    jest.mocked(sendEmail).mockRejectedValueOnce(new Error('SMTP down'));

    const res = await forgotPassword('yesdoc', user.email);

    expect(res.status).toBe(500);
  });
});

describe('letterhead artwork', () => {
  const artwork = COMPANY_KEYS.flatMap((company) => Object.values(COMPANIES[company].emailTheme.images));

  it.each(artwork)('serves %s publicly so webmail clients can load it', async (file) => {
    const res = await request(getTestServer()).get(`/email-assets/${file}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });
});
