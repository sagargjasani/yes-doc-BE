import dayjs from 'dayjs';
import crypto from 'crypto';
import UserModel from '../models/User.model';
import {
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  UpdateProfileDto,
  ChangePasswordDto,
} from '../validation/auth.dto';
import { hashPassword, comparePassword } from '../utils/password';
import { AppError } from '../utils/AppError';
import { appUrl } from '../emails/links';
import { sendEmail } from '../emails/send';
import { PASSWORD_RESET_LINK_HOURS } from '../constants/linkExpiry';
import { assertContactFreeFor } from './contactUniqueness.service';

export class AuthService {
  async login(data: LoginDto) {
    const user = await UserModel.findOne({ email: data.email }).select('+password');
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

  async forgotPassword(data: ForgotPasswordDto) {
    const user = await UserModel.findOne({ email: data.email });
    if (!user || user.isActive === false) {
      // Do not reveal if user exists or is inactive
      return;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(resetToken).digest('hex');

    user.resetPasswordToken = hash;
    user.resetPasswordExpires = dayjs().add(PASSWORD_RESET_LINK_HOURS, 'hour').toDate();
    await user.save();

    await sendEmail('passwordReset', {
      to: user.email,
      props: { firstName: user.firstName, resetUrl: appUrl(`/reset-password/${resetToken}`) },
    });
  }

  async resetPassword(data: ResetPasswordDto) {
    const hash = crypto.createHash('sha256').update(data.token).digest('hex');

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

    user.password = await hashPassword(data.password);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();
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
