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

// Until the backfill gives every existing Candidate a Company, some have none.
describe('a Candidate added before Companies existed', () => {
  it('has no Company to show, and their session cannot give them one', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: null });

    const submit = await agent
      .put('/api/candidates/submit-application-form')
      .set(SELECTED_COMPANY_HEADER, 'figo')
      .send({ company: 'figo', niNumber: 'QQ123456C' });
    const accountEdit = await agent.patch('/api/auth/profile').set(SELECTED_COMPANY_HEADER, 'figo').send({ company: 'figo' });

    expect(submit.status).toBe(200);
    expect(accountEdit.status).toBe(200);
    const me = await agent.get('/api/candidates/me');
    expect(me.status).toBe(200);
    expect(me.body.data).not.toHaveProperty('company');
    expect(await myCompanies(agent)).toEqual({ account: undefined, profile: undefined });
  });

  it('can be viewed and edited by staff, and staff cannot give them a Company', async () => {
    const { profile } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: null });
    const staff = (await loginAs(Role.COMPLIANCE, {}, { selectedCompany: 'figo' })).agent;

    const edit = await staff.put(`/api/candidates/${profile!._id}`).send({ company: 'figo', location: 'York' });

    expect(edit.status).toBe(200);
    const page = await staff.get(`/api/candidates/${profile!._id}`);
    expect(page.status).toBe(200);
    expect(page.body.data.location).toBe('York');
    expect(page.body.data).not.toHaveProperty('company');
  });
});
