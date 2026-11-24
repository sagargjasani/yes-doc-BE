import { User } from '../models/User.model';
import { CompanyKey } from '../config/companies';
import { Document } from 'mongoose';

declare global {
  namespace Express {
    interface Request {
      user?: Document & User & { _id: any };
      /** Set by requireSelectedCompany; read it with selectedCompanyOf. */
      selectedCompany?: CompanyKey;
      /** Set by resolveSiteCompany; read it with siteCompanyOf. */
      siteCompany?: CompanyKey;
    }
  }
}

declare module 'express-session' {
  interface SessionData {
    userId: string;
  }
}
