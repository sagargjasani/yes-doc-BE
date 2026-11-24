import { STAFF_COMPANY, type CompanyKey } from '../config/companies';
import UserModel, { Role, type User } from '../models/User.model';

/**
 * The Company an account belongs to: a Candidate's own, and Yes Doc for staff, who have none. The
 * account logs in on that Company's web address only, and its emails come from that Company. A
 * Candidate account cannot be saved without a Company, so the throw only guards the type.
 */
export const companyOfAccount = (account: Pick<User, 'role' | 'company'>): CompanyKey => {
  if (account.role !== Role.CANDIDATE) return STAFF_COMPANY;
  if (!account.company) throw new Error('This Candidate account has no Company');
  return account.company;
};

/**
 * The account `email` reaches on `siteCompany`'s web address: the one that belongs to that Company
 * (see companyOfAccount). Staff therefore never reach an account on Figo's address, and a Candidate
 * reaches theirs only on their own Company's. Should a staff account and a Yes Doc Candidate ever
 * share an email, the staff account wins.
 */
export const findAccountOnSite = async (email: string, siteCompany: CompanyKey, projection?: string) => {
  const onSite = (await UserModel.find({ email }, projection)).filter((account) => companyOfAccount(account) === siteCompany);
  return onSite.find((account) => account.role !== Role.CANDIDATE) ?? onSite[0] ?? null;
};
