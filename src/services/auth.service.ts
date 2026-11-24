import dayjs from 'dayjs';
import crypto from 'crypto';
import UserModel from '../models/User.model';
import type { CompanyKey } from '../config/companies';
import {
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  UpdateProfileDto,
  ChangePasswordDto,
} from '../validation/auth.dto';
import { hashPassword, comparePassword } from '../utils/password';
import { AppError } from '../utils/AppError';
import { sendPasswordResetEmail } from '../emails/accountEmails';
import { PASSWORD_RESET_LINK_HOURS } from '../constants/linkExpiry';
import { assertContactFreeFor } from './contactUniqueness.service';
import { companyOfAccount, findAccountOnSite } from './accountCompany.service';

export class AuthService {
  /** Logs in to the account `data.email` reaches on `siteCompany`'s web address (see findAccountOnSite). */
  async login(data: LoginDto, siteCompany: CompanyKey) {
    const user = await findAccountOnSite(data.email, siteCompany, '+password');
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    const isMatch = await comparePassword(data.password, user.password);
    if (!isMatch) {
      throw new AppError('Invalid email or password', 401);
    }

    if (user.isActive === false) {
      throw new AppError('Your account has been deactivated. Please contact an administrator.', 403);
    }

    const userResponse = user.toObject();
    delete (userResponse as any).password;

    return userResponse;
  }

  /** Emails a reset link for the account `data.email` reaches on `siteCompany`'s web address (see findAccountOnSite). */
  async forgotPassword(data: ForgotPasswordDto, siteCompany: CompanyKey) {
    const user = await findAccountOnSite(data.email, siteCompany);
    if (!user || user.isActive === false) {
      // Do not reveal if user exists or is inactive
      return;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(resetToken).digest('hex');

    user.resetPasswordToken = hash;
    user.resetPasswordExpires = dayjs().add(PASSWORD_RESET_LINK_HOURS, 'hour').toDate();
    await user.save();

    await sendPasswordResetEmail(user, resetToken);
  }

  /** The account a live set-password or reset-password link is for, from the token in the link. */
  private async accountWithPasswordToken(token: string) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');

    const user = await UserModel.findOne({
      resetPasswordToken: hash,
      resetPasswordExpires: { $gt: dayjs().toDate() },
    });

    if (!user) {
      throw new AppError('Token is invalid or has expired', 400);
    }

    if (user.isActive === false) {
      throw new AppError('Your account has been deactivated. Please contact an administrator.', 403);
    }

    return user;
  }

  /**
   * The Company of the account a set-password or reset-password link is for, whichever web address
   * the link was opened on, so its page can move to that Company's. Leaves the link usable.
   */
  async passwordLinkCompany(token: string) {
    return companyOfAccount(await this.accountWithPasswordToken(token));
  }

  /** Sets the password of the account the link is for, and returns that account's Company. */
  async resetPassword(data: ResetPasswordDto) {
    const user = await this.accountWithPasswordToken(data.token);

    user.password = await hashPassword(data.password);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    return companyOfAccount(user);
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }

    await assertContactFreeFor(user, data);
    if (data.email) user.email = data.email;
    if (data.mobile) user.mobile = data.mobile;

    if (data.firstName !== undefined) user.firstName = data.firstName;
    if (data.middleName !== undefined) user.middleName = data.middleName;
    if (data.lastName !== undefined) user.lastName = data.lastName;

    await user.save();

    const userResponse = user.toObject();
    delete (userResponse as any).password;
    return userResponse;
  }

  async changePassword(userId: string, data: ChangePasswordDto) {
    const user = await UserModel.findById(userId).select('+password');
    if (!user) {
      throw new AppError('User not found', 404);
    }

    const isMatch = await comparePassword(data.currentPassword, user.password);
    if (!isMatch) {
      throw new AppError('Current password is incorrect', 400);
    }

    user.password = await hashPassword(data.newPassword);
    await user.save();

    return { message: 'Password changed successfully' };
  }
}

export const authService = new AuthService();
