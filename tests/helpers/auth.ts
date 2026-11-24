import request from 'supertest';
import { randomUUID } from 'node:crypto';
import UserModel, { Role } from '../../src/models/User.model';
import CandidateProfileModel, { CandidateProfile } from '../../src/models/CandidateProfile.model';
import { hashPassword } from '../../src/utils/password';
import { COMPANIES, CompanyKey, STAFF_COMPANY } from '../../src/config/companies';
import { SELECTED_COMPANY_HEADER } from '../../src/middlewares/company.middleware';
import { getTestServer } from './server';

const PASSWORD = 'Password123!';

/** A UK mobile number, random so that each test user's mobile is unique. */
export const randomMobile = () => `07${Math.floor(Math.random() * 1e9).toString().padStart(9, '0')}`;

/**
 * A browser on `siteCompany`'s web address, with no session yet: every request goes to that
 * Company's API hostname, and the agent keeps its cookies, as a browser does for that hostname.
 */
export const visitorOn = (siteCompany: CompanyKey) =>
  request.agent(getTestServer()).set('Host', COMPANIES[siteCompany].apiHostname);

interface AccountOptions {
  /**
   * Candidates only. The Company stored on their account and profile. Defaults to `yesdoc`, which
   * every Candidate added before Companies existed has since the backfill.
   */
  candidateCompany?: CompanyKey;
  /** Defaults to an address no other test user has. */
  email?: string;
  /** Defaults to PASSWORD. */
  password?: string;
}

/**
 * Creates an active user of `role`, not logged in. Candidates also get a CandidateProfile;
 * `profileOverrides` sets fields on it (e.g. applicationStatus).
 */
export const createAccount = async (
  role: Role,
  profileOverrides: Partial<CandidateProfile> = {},
  { candidateCompany, email = `${role}-${randomUUID().slice(0, 8)}@example.com`, password = PASSWORD }: AccountOptions = {}
) => {
  const isCandidate = role === Role.CANDIDATE;
  if (!isCandidate && candidateCompany) throw new Error('createAccount: only Candidates have a stored Company');
  const storedCompany = isCandidate ? { company: candidateCompany ?? 'yesdoc' } : {};
  const mobile = randomMobile();

  const user = await UserModel.create({
    firstName: 'Test',
    lastName: role,
    email,
    mobile,
    password: await hashPassword(password),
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

  return { user, profile, email, password };
};

interface LoginOptions extends Pick<AccountOptions, 'candidateCompany'> {
  /**
   * Staff only. The Selected Company the agent sends on every request, as the staff app does.
   * Defaults to `yesdoc`, the app's default; `null` sends no header. Candidates' agents send none,
   * as the app sends none.
   */
  selectedCompany?: CompanyKey | null;
  /**
   * The Company whose web address the agent logs in on and sends every request from. Defaults to
   * the account's own: the Candidate's Company, or Yes Doc for staff.
   */
  siteCompany?: CompanyKey;
}

/**
 * Creates an active user of `role` (see createAccount) and returns a supertest agent logged in as
 * them.
 */
export const loginAs = async (
  role: Role,
  profileOverrides: Partial<CandidateProfile> = {},
  { selectedCompany, candidateCompany, siteCompany }: LoginOptions = {}
) => {
  const isCandidate = role === Role.CANDIDATE;
  if (isCandidate && selectedCompany) throw new Error('loginAs: only staff sessions have a Selected Company');
  const { user, profile, email, password } = await createAccount(role, profileOverrides, { candidateCompany });

  const agent = visitorOn(siteCompany ?? user.company ?? STAFF_COMPANY);
  const header = selectedCompany === undefined ? 'yesdoc' : selectedCompany;
  if (!isCandidate && header) agent.set(SELECTED_COMPANY_HEADER, header);
  const res = await agent.post('/api/auth/login').send({ email, password });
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
