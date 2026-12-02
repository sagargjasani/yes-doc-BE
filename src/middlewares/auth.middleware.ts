import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import UserModel, { Role } from '../models/User.model';
import { accountUsesSite } from '../services/accountCompany.service';
import { siteCompanyOf } from './company.middleware';

const NOT_LOGGED_IN = 'You are not logged in. Please log in to get access.';

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.session || !req.session.userId) {
      return next(new AppError(NOT_LOGGED_IN, 401));
    }

    const currentUser = await UserModel.findById(req.session.userId);
    if (!currentUser) {
      return next(new AppError('The user belonging to this session no longer exists.', 401));
    }

    // The session cookie is host-only, so a browser only returns it to the hostname it was set on.
    // Should a Candidate's reach another Company's hostname anyway, they are not logged in there.
    if (!accountUsesSite(currentUser, siteCompanyOf(req))) {
      return next(new AppError(NOT_LOGGED_IN, 401));
    }

    if (currentUser.isActive === false) {
      return next(new AppError('Your account has been deactivated. Please contact an administrator.', 403));
    }

    req.user = currentUser;
    next();
  } catch (error) {
    next(error);
  }
};

export const requireRole = (...roles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role as Role)) {
      return next(new AppError('You do not have permission to perform this action', 403));
    }
    next();
  };
};
