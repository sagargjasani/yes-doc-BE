import { Request, Response, NextFunction } from 'express';
import { COMPANY_KEYS, CompanyKey, isCompanyKey } from '../config/companies';
import { AppError } from '../utils/AppError';
import { Role } from '../models/User.model';

/** The staff app sends its Selected Company in this header on every request. */
export const SELECTED_COMPANY_HEADER = 'X-Company';

/**
 * For staff endpoints that act on one Company. Runs after requireAuth. A missing or unknown
 * Selected Company is a 400, so a request can never fall back to some Company silently.
 *
 * Only staff sessions have a Selected Company. A Candidate's Company comes from their own account,
 * so their header is ignored and they get the same 400, worded without the header they cannot use.
 */
export const requireSelectedCompany = (req: Request, res: Response, next: NextFunction) => {
  const isStaffSession = req.user !== undefined && req.user.role !== Role.CANDIDATE;
  if (!isStaffSession) {
    return next(new AppError('Only staff can do this', 400));
  }
  const company = req.get(SELECTED_COMPANY_HEADER);
  if (!isCompanyKey(company)) {
    return next(
      new AppError(`Select a company: the ${SELECTED_COMPANY_HEADER} header must be one of ${COMPANY_KEYS.join(', ')}`, 400)
    );
  }
  req.selectedCompany = company;
  next();
};

/**
 * The Selected Company of a request that passed requireSelectedCompany. Throws rather than return
 * nothing, so a route missing the middleware fails loudly instead of acting on no Company.
 */
export const selectedCompanyOf = (req: Request): CompanyKey => {
  if (!req.selectedCompany) {
    throw new AppError('No Selected Company on the request: is requireSelectedCompany on this route?', 500);
  }
  return req.selectedCompany;
};
