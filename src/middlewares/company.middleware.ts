import { Request, Response, NextFunction } from 'express';
import { COMPANY_KEYS, CompanyKey, companyServedOn, isCompanyKey } from '../config/companies';
import { AppError } from '../utils/AppError';
import { Role } from '../models/User.model';
import logger from '../utils/logger';

/**
 * For every API request: sets the Site Company, the Company whose API hostname the request arrived
 * on. Behind a proxy that is the X-Forwarded-Host it forwards (see `trust proxy` in app.ts). It
 * decides which account a login or a forgotten password reaches, before anyone is logged in. A
 * hostname that is no Company's is a 400, so a request never falls back to some Company silently.
 */
export const resolveSiteCompany = (req: Request, res: Response, next: NextFunction) => {
  const company = req.hostname ? companyServedOn(req.hostname) : undefined;
  if (!company) {
    // Names the hostname, so a missing or wrong API_HOSTNAME setting is easy to spot.
    logger.warn(`Turned away an API request on ${req.hostname ?? 'no hostname'}, which is no Company's API hostname`);
    return next(new AppError('This address is not set up for any company', 400));
  }
  req.siteCompany = company;
  next();
};

/**
 * The Site Company of a request that passed resolveSiteCompany. Throws rather than return nothing,
 * so a route outside it fails loudly instead of acting on no Company.
 */
export const siteCompanyOf = (req: Request): CompanyKey => {
  if (!req.siteCompany) {
    throw new Error('No Site Company on the request: is resolveSiteCompany in front of this route?');
  }
  return req.siteCompany;
};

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
