import { Role } from '../src/models/User.model';
import { SELECTED_COMPANY_HEADER } from '../src/middlewares/company.middleware';
import { loginAs } from './helpers/auth';

const myCompanies = async (agent: Awaited<ReturnType<typeof loginAs>>['agent']) => ({
  account: (await agent.get('/api/auth/me')).body.data.user.company,
  profile: (await agent.get('/api/candidates/me')).body.data.company,
});

describe("a Candidate's Company", () => {
  it('is their own, whatever Company their session sends', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const res = await agent.get('/api/candidates/me').set(SELECTED_COMPANY_HEADER, 'yesdoc');

    expect(res.status).toBe(200);
    expect(res.body.data.company).toBe('figo');
  });

  it('is not changed by the Candidate submitting their application form', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const res = await agent
      .put('/api/candidates/submit-application-form')
      .set(SELECTED_COMPANY_HEADER, 'yesdoc')
      .send({ company: 'yesdoc', niNumber: 'QQ123456C' });

    expect(res.status).toBe(200);
    expect(await myCompanies(agent)).toEqual({ account: 'figo', profile: 'figo' });
  });

  it('is not changed by the Candidate editing their account', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const res = await agent.patch('/api/auth/profile').send({ company: 'yesdoc', firstName: 'Amara' });

    expect(res.status).toBe(200);
    expect(await myCompanies(agent)).toEqual({ account: 'figo', profile: 'figo' });
  });

  it('is not changed by staff editing the Candidate, whatever their Selected Company', async () => {
    const candidate = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'figo' });
    const staff = (await loginAs(Role.ADMIN, {}, { selectedCompany: 'yesdoc' })).agent;

    const profileEdit = await staff
      .put(`/api/candidates/${candidate.profile!._id}`)
      .send({ company: 'yesdoc', location: 'York', firstName: 'Amara' });
    const accountEdit = await staff
      .patch(`/api/users/${candidate.user._id}`)
      .send({ company: 'yesdoc', lastName: 'Okafor' });

    expect(profileEdit.status).toBe(200);
    expect(accountEdit.status).toBe(200);
    const page = await staff.get(`/api/candidates/${candidate.profile!._id}`);
    expect(page.body.data).toMatchObject({ company: 'figo', location: 'York', firstName: 'Amara' });
    expect(await myCompanies(candidate.agent)).toEqual({ account: 'figo', profile: 'figo' });
  });
});
