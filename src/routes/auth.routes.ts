import { Router } from 'express';
import {
  login,
  logout,
  getMe,
  forgotPassword,
  getPasswordLinkCompany,
  resetPassword,
  updateProfile,
  changePassword,
} from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validateDto } from '../middlewares/validate.middleware';
import {
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  UpdateProfileDto,
  ChangePasswordDto,
} from '../validation/auth.dto';

const router = Router();

router.post('/login', validateDto(LoginDto), login);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, getMe);
router.patch('/profile', requireAuth, validateDto(UpdateProfileDto), updateProfile);
router.post('/change-password', requireAuth, validateDto(ChangePasswordDto), changePassword);

router.post('/forgot-password', validateDto(ForgotPasswordDto), forgotPassword);
// Set-password links (in invitations) and reset-password links share these endpoints.
router.get('/reset-password/:token', getPasswordLinkCompany);
router.post('/reset-password', validateDto(ResetPasswordDto), resetPassword);

export default router;
