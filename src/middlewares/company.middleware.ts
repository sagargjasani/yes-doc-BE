import { Request, Response, NextFunction } from 'express';
import { COMPANY_KEYS, CompanyKey, isCompanyKey } from '../config/companies';
import { AppError } from '../utils/AppError';
import { Role } from '../models/User.model';

/** The staff app sends its Selected Company in this header on every request. */
export const SELECTED_COMPANY_HEADER = 'X-Company';

const isCandidateSession = (req: Request) => req.user?.role === Role.CANDIDATE;

/**
 * For staff endpoints that act on one Company. Runs after requireAuth. A missing or unknown
 * Selected Company is a 400, so a request can never fall back to some Company silently.
 *
 * Only staff sessions have a Selected Company. A Candidate's Company comes from their own account,
 * so their header is ignored and they get the same 400, worded without the header they cannot use.
 */
export const requireSelectedCompany = (req: Request, res: Response, next: NextFunction) => {
  const isStaffSession = req.user !== undefined && !isCandidateSession(req);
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
 * For endpoints that staff and Candidates both use, e.g. notifications. Staff must send a Selected
 * Company, exactly as for requireSelectedCompany. A Candidate session passes with none: its header is
 * ignored, and the endpoint shows the Candidate their own data. Read it with selectedCompanyIfStaff.
 */
export const requireSelectedCompanyFromStaff = (req: Request, res: Response, next: NextFunction) => {
  if (isCandidateSession(req)) {
    return next();
  }
  requireSelectedCompany(req, res, next);
};

/**
 * The Selected Company of a request that passed requireSelectedCompany. Throws rather than return
 * nothing, so a route missing the middleware fails loudly instead of acting on no Company.
 */
export const selectedCompanyOf = (req: Request): CompanyKey => {
  if (!req.selectedCompany) {
    throw new Error('No Selected Company on the request: is requireSelectedCompany on this route?');
  }
  return req.selectedCompany;
};

/**
 * For a request that passed requireSelectedCompanyFromStaff: the staff user's Selected Company, or
 * undefined for a Candidate session, which has none. Throws for staff, as selectedCompanyOf does.
 */
export const selectedCompanyIfStaff = (req: Request): CompanyKey | undefined =>
  isCandidateSession(req) ? undefined : selectedCompanyOf(req);
