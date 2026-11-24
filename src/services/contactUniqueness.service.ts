import { Types } from 'mongoose';
import UserModel, { Role, User } from '../models/User.model';
import { COMPANIES, CompanyKey } from '../config/companies';
import { AppError } from '../utils/AppError';

// Who may share an email or mobile with whom. The unique indexes on User back up the per-Company
// and across-staff rules; the rule that staff and Candidates never share an email lives only here.

interface Contact {
  email?: string;
  mobile?: string;
}

const STAFF = { role: { $ne: Role.CANDIDATE } };

/** Leaves out the account being edited, whose own email and mobile never clash with themselves. */
const otherThan = (exceptUserId?: Types.ObjectId) => (exceptUserId ? { _id: { $ne: exceptUserId } } : {});

/**
 * Throws a 400 when `contact` cannot be used for a staff user: staff email and mobile are unique
 * across all staff, and a staff email is never a Candidate's, in either Company.
 */
export const assertStaffContactFree = async ({ email, mobile }: Contact, exceptUserId?: Types.ObjectId) => {
  const others = otherThan(exceptUserId);
  if (email && (await UserModel.exists({ email, ...STAFF, ...others }))) {
    throw new AppError('A user with this email address already exists', 400);
  }
  if (email && (await UserModel.exists({ email, role: Role.CANDIDATE, ...others }))) {
    throw new AppError('This email address belongs to a Candidate', 400);
  }
  if (mobile && (await UserModel.exists({ mobile, ...STAFF, ...others }))) {
    throw new AppError('A user with this mobile number already exists', 400);
  }
};

/**
 * Throws a 400 when `contact` cannot be used for a Candidate in `company`: Candidate email and mobile
 * are unique within the Company, and a Candidate's email is never a staff email. The other Company
 * is not checked: the same person can be a Candidate in each, as two unrelated accounts.
 */
export const assertCandidateContactFree = async (
  company: CompanyKey,
  { email, mobile }: Contact,
  exceptUserId?: Types.ObjectId
) => {
  const { displayName } = COMPANIES[company];
  const others = otherThan(exceptUserId);
  if (email && (await UserModel.exists({ email, ...STAFF, ...others }))) {
    throw new AppError('This email address belongs to a staff user', 400);
  }
  if (email && (await UserModel.exists({ email, role: Role.CANDIDATE, company, ...others }))) {
    throw new AppError(`A Candidate in ${displayName} already has this email address`, 400);
  }
  if (mobile && (await UserModel.exists({ mobile, role: Role.CANDIDATE, company, ...others }))) {
    throw new AppError(`A Candidate in ${displayName} already has this mobile number`, 400);
  }
};

/** For an edit to an existing account: applies the rules of whoever the account belongs to. */
export const assertContactFreeFor = async (
  account: Pick<User, 'role' | 'company'> & { _id: Types.ObjectId },
  contact: Contact
) => {
  if (account.role !== Role.CANDIDATE) return assertStaffContactFree(contact, account._id);
  if (!account.company) throw new Error(`Candidate account ${account._id} has no Company`);
  return assertCandidateContactFree(account.company, contact, account._id);
};
