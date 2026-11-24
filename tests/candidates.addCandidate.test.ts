import request from 'supertest';
import { env } from '../src/config/env';
import { Role } from '../src/models/User.model';
import UserModel from '../src/models/User.model';
import CandidateProfileModel from '../src/models/CandidateProfile.model';
import { SELECTED_COMPANY_HEADER } from '../src/middlewares/company.middleware';
import { sendEmail } from '../src/emails/send';
import { loginAs, randomMobile } from './helpers/auth';
import { emailsSent } from './helpers/emails';
import { getTestServer } from './helpers/server';

const ADD_CANDIDATE = '/api/candidates/add-candidate';

/** What the add Candidate form sends; unique per call so several can be added in one test. */
const newCandidate = async () => {
  const { user: consultant } = await loginAs(Role.CONSULTANT);
  const suffix = Math.random().toString(36).slice(2, 10);
  return {
    firstName: 'Amara',
    lastName: 'Okafor',
    email: `amara-${suffix}@example.com`,
    mobile: randomMobile(),
    consultant: consultant._id.toString(),
    appliedFor: 'Healthcare Assistant',
    location: 'Leeds',
  };
};

describe('adding a Candidate', () => {
  it.each(['yesdoc', 'figo'] as const)(
    'adds them to the Selected Company (%s) and returns their profile',
    async (company) => {
      const staff = (await loginAs(Role.ADMIN, {}, { selectedCompany: company })).agent;
      const candidate = await newCandidate();

      const res = await staff.post(ADD_CANDIDATE).send(candidate);

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ email: candidate.email, company });

      const page = await staff.get(`/api/candidates/${res.body.data._id}`);
      expect(page.status).toBe(200);
      expect(page.body.data).toMatchObject({ email: candidate.email, company });

      const account = await UserModel.findById(res.body.data.user);
      expect(account).toMatchObject({ email: candidate.email, role: Role.CANDIDATE, company });
    }
  );

  it.each([
    ['missing', undefined],
    ['unknown', 'acme'],
    ['empty', ''],
    ['not exactly a key', 'Figo'],
  ])('is rejected when the Selected Company is %s, and creates nothing', async (_, header) => {
    const staff = (await loginAs(Role.ADMIN, {}, { selectedCompany: null })).agent;
    const candidate = await newCandidate();

    const req = staff.post(ADD_CANDIDATE);
    if (header !== undefined) req.set(SELECTED_COMPANY_HEADER, header);
    const res = await req.send(candidate);

    expect(res.status).toBe(400);
    expect(await UserModel.countDocuments({ email: candidate.email })).toBe(0);
    expect(await CandidateProfileModel.countDocuments({ email: candidate.email })).toBe(0);
  });

  it('takes the Company from the Selected Company, never from the form', async () => {
    const staff = (await loginAs(Role.ADMIN, {}, { selectedCompany: 'yesdoc' })).agent;
    const candidate = await newCandidate();

    const res = await staff.post(ADD_CANDIDATE).send({ ...candidate, company: 'figo' });

    expect(res.status).toBe(201);
    expect(res.body.data.company).toBe('yesdoc');
    expect(await UserModel.findById(res.body.data.user)).toMatchObject({ company: 'yesdoc' });
  });

  it('responds with the profile only: no password or token fields', async () => {
    const staff = (await loginAs(Role.ADMIN)).agent;

    const res = await staff.post(ADD_CANDIDATE).send({ ...(await newCandidate()), sendRegistrationLink: true });

    expect(res.status).toBe(201);
    expect(Object.keys(res.body.data)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/password|token/i)])
    );
  });

  describe('the invitation email', () => {
    it('says the invitation was sent', async () => {
      const staff = (await loginAs(Role.ADMIN)).agent;
      const candidate = await newCandidate();

      const res = await staff.post(ADD_CANDIDATE).send({ ...candidate, sendRegistrationLink: true });

      expect(res.status).toBe(201);
      expect(res.body.invitationSent).toBe(true);
      expect(emailsSent()).toEqual([expect.objectContaining({ template: 'candidateInvite', to: candidate.email })]);
    });

    it('still adds the Candidate when the invitation cannot be sent, and says it was not sent', async () => {
      const staff = (await loginAs(Role.ADMIN, {}, { selectedCompany: 'figo' })).agent;
      const candidate = await newCandidate();
      jest.mocked(sendEmail).mockResolvedValueOnce(false);

      const res = await staff.post(ADD_CANDIDATE).send({ ...candidate, sendRegistrationLink: true });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ invitationSent: false, data: { email: candidate.email, company: 'figo' } });
      expect((await staff.get(`/api/candidates/${res.body.data._id}`)).status).toBe(200);
    });

    it('says no invitation was sent when none was asked for', async () => {
      const staff = (await loginAs(Role.ADMIN)).agent;

      const res = await staff.post(ADD_CANDIDATE).send(await newCandidate());

      expect(res.status).toBe(201);
      expect(res.body.invitationSent).toBe(false);
      expect(emailsSent()).toEqual([]);
    });
  });

  it('lets the staff app send the Selected Company from its own origin', async () => {
    const preflight = await request(getTestServer())
      .options(ADD_CANDIDATE)
      .set('Origin', env.FRONTEND_URL)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', `content-type,${SELECTED_COMPANY_HEADER.toLowerCase()}`);

    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-headers']).toMatch(new RegExp(`\\b${SELECTED_COMPANY_HEADER}\\b`, 'i'));
  });

  it('ignores the header from a Candidate session, so a Candidate cannot add anyone', async () => {
    const { agent: candidateSession } = await loginAs(Role.CANDIDATE);
    const candidate = await newCandidate();

    const res = await candidateSession.post(ADD_CANDIDATE).set(SELECTED_COMPANY_HEADER, 'figo').send(candidate);

    expect(res.status).toBe(400);
    // Neutral wording: the header is ignored for Candidates, so asking for it would mislead.
    expect(res.body.message).toBe('Only staff can do this');
    expect(await UserModel.countDocuments({ email: candidate.email })).toBe(0);
    expect(await CandidateProfileModel.countDocuments({ email: candidate.email })).toBe(0);
  });
});
