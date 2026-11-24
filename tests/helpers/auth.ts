import request from 'supertest';
import { randomUUID } from 'node:crypto';
import UserModel, { Role } from '../../src/models/User.model';
import CandidateProfileModel, { CandidateProfile } from '../../src/models/CandidateProfile.model';
import { hashPassword } from '../../src/utils/password';
import { CompanyKey } from '../../src/config/companies';
import { SELECTED_COMPANY_HEADER } from '../../src/middlewares/company.middleware';
import { getTestServer } from './server';

const PASSWORD = 'Password123!';

/** A UK mobile number, random so that each test user's mobile is unique. */
export const randomMobile = () => `07${Math.floor(Math.random() * 1e9).toString().padStart(9, '0')}`;

interface LoginOptions {
  /**
   * Staff only. The Selected Company the agent sends on every request, as the staff app does.
   * Defaults to `yesdoc`, the app's default; `null` sends no header.
   */
  selectedCompany?: CompanyKey | null;
  /**
   * Candidates only. The Company stored on their account and profile. Defaults to `yesdoc`, which
   * every Candidate added before Companies existed has since the backfill. Their agent sends no
   * header, as the app sends none.
   */
  candidateCompany?: CompanyKey;
}

/**
 * Creates an active user of `role` and returns a supertest agent logged in as them.
 * Candidates also get a CandidateProfile; `profileOverrides` sets fields on it (e.g. applicationStatus).
 */
export const loginAs = async (
  role: Role,
  profileOverrides: Partial<CandidateProfile> = {},
  { selectedCompany, candidateCompany }: LoginOptions = {}
) => {
  const isCandidate = role === Role.CANDIDATE;
  if (isCandidate && selectedCompany) throw new Error('loginAs: only staff sessions have a Selected Company');
  if (!isCandidate && candidateCompany) throw new Error('loginAs: only Candidates have a stored Company');
  const storedCompany = isCandidate ? { company: candidateCompany ?? 'yesdoc' } : {};
  const id = randomUUID().slice(0, 8);
  const email = `${role}-${id}@example.com`;
  const mobile = randomMobile();

  const user = await UserModel.create({
    firstName: 'Test',
    lastName: role,
    email,
    mobile,
    password: await hashPassword(PASSWORD),
    role,
    ...storedCompany,
  });

  const profile =
    isCandidate
      ? await CandidateProfileModel.create({
          user: user._id,
          firstName: 'Test',
          lastName: 'Candidate',
          email,
          mobile,
          ...storedCompany,
          ...profileOverrides,
        })
      : null;

  const agent = request.agent(getTestServer());
  const header = selectedCompany === undefined ? 'yesdoc' : selectedCompany;
  if (!isCandidate && header) agent.set(SELECTED_COMPANY_HEADER, header);
  const res = await agent.post('/api/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) {
    throw new Error(`loginAs(${role}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }

  return { agent, user, profile };
};

/** A logged-in Candidate in `company`, with their profile id as `id`. */
export const candidateIn = async (company: CompanyKey, profileOverrides: Partial<CandidateProfile> = {}) => {
  const candidate = await loginAs(Role.CANDIDATE, profileOverrides, { candidateCompany: company });
  return { ...candidate, id: candidate.profile!._id.toString() };
};

/** An agent logged in as a staff user whose Selected Company is `company`. */
export const staffIn = async (company: CompanyKey) => (await loginAs(Role.ADMIN, {}, { selectedCompany: company })).agent;
