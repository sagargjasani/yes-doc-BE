import { STAFF_COMPANY, type CompanyKey } from '../config/companies';
import UserModel, { Role, type User } from '../models/User.model';

/**
 * The Company an account belongs to: a Candidate's own, and Yes Doc for staff, who have none. The
 * account's emails come from that Company. A Candidate account cannot be saved without a Company,
 * so the throw only guards the type.
 */
export const companyOfAccount = (account: Pick<User, 'role' | 'company'>): CompanyKey => {
  if (account.role !== Role.CANDIDATE) return STAFF_COMPANY;
  if (!account.company) throw new Error('This Candidate account has no Company');
  return account.company;
};

/**
 * Whether `account` may log in and stay logged in on `siteCompany`'s web address: staff on every
 * Company's, a Candidate on their own Company's only.
 */
export const accountUsesSite = (account: Pick<User, 'role' | 'company'>, siteCompany: CompanyKey): boolean =>
  account.role !== Role.CANDIDATE || companyOfAccount(account) === siteCompany;

/**
 * The account `email` reaches on `siteCompany`'s web address (see accountUsesSite): a staff
 * account on any Company's, a Candidate's only on their own Company's. Should a staff account and a
 * Candidate on the same address ever share an email, the staff account wins.
 */
export const findAccountOnSite = async (email: string, siteCompany: CompanyKey, projection?: string) => {
  const onSite = (await UserModel.find({ email }, projection)).filter((account) => accountUsesSite(account, siteCompany));
  return onSite.find((account) => account.role !== Role.CANDIDATE) ?? onSite[0] ?? null;
};
