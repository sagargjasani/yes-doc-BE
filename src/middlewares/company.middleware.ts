import { Request, Response, NextFunction } from 'express';
import { CompanyKey, isCompanyKey } from '../config/companies';

/** The staff app sends its Selected Company in this header on every request. */
export const SELECTED_COMPANY_HEADER = 'X-Company';

/** For staff endpoints that act on one Company. Runs after requireAuth. */
export const requireSelectedCompany = (req: Request, res: Response, next: NextFunction) => {
  const company = req.get(SELECTED_COMPANY_HEADER);
  if (isCompanyKey(company)) {
    req.selectedCompany = company;
  }
  next();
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
