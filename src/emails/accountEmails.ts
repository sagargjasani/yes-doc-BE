import { STAFF_COMPANY, type CompanyKey } from '../config/companies';
import { Role, type User } from '../models/User.model';
import { sendEmail } from './send';

type Account = Pick<User, 'email' | 'firstName' | 'role' | 'company'>;

/**
 * The Company an account's emails come from: a Candidate's own Company, and Yes Doc for staff, who
 * have none. A Candidate account cannot be saved without a Company, and every caller saves the
 * account before emailing it, so the throw only guards the type.
 */
const companyOf = (account: Account): CompanyKey => {
  if (account.role !== Role.CANDIDATE) return STAFF_COMPANY;
  if (!account.company) throw new Error('This Candidate account has no Company to send its emails from');
  return account.company;
};

/**
 * Invites a new user to set their password: staff get a role-specific email, a Candidate the
 * Candidate one. Resolves to whether the invitation was sent.
 */
export const sendAccountSetupEmail = async (account: Account, resetToken: string) => {
  const { email: to, firstName, role } = account;
  const company = companyOf(account);
  return role === Role.CANDIDATE
    ? sendEmail('candidateInvite', { to, company, props: { firstName, setPasswordPath: `/create-password/${resetToken}` } })
    : sendEmail('staffInvite', { to, company, props: { firstName, role, setPasswordPath: `/create-password/${resetToken}` } });
};

/** Sends a password reset link. Unlike other emails, a failed send rejects (see sendEmail). */
export const sendPasswordResetEmail = async (account: Account, resetToken: string) =>
  sendEmail('passwordReset', {
    to: account.email,
    company: companyOf(account),
    props: { firstName: account.firstName, resetPath: `/reset-password/${resetToken}` },
  });
