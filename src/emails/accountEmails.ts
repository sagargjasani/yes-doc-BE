import { Role, type User } from '../models/User.model';
import { companyOfAccount } from '../services/accountCompany.service';
import { sendEmail } from './send';

type Account = Pick<User, 'email' | 'firstName' | 'role' | 'company'>;

/**
 * Invites a new user to set their password: staff get a role-specific email, a Candidate the
 * Candidate one. Resolves to whether the invitation was sent.
 */
export const sendAccountSetupEmail = async (account: Account, resetToken: string) => {
  const { email: to, firstName, role } = account;
  const company = companyOfAccount(account);
  return role === Role.CANDIDATE
    ? sendEmail('candidateInvite', { to, company, props: { firstName, setPasswordPath: `/create-password/${resetToken}` } })
    : sendEmail('staffInvite', { to, company, props: { firstName, role, setPasswordPath: `/create-password/${resetToken}` } });
};

/** Sends a password reset link. Unlike other emails, a failed send rejects (see sendEmail). */
export const sendPasswordResetEmail = async (account: Account, resetToken: string) =>
  sendEmail('passwordReset', {
    to: account.email,
    company: companyOfAccount(account),
    props: { firstName: account.firstName, resetPath: `/reset-password/${resetToken}` },
  });
