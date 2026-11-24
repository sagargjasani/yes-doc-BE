import { COMPANY_KEYS, type CompanyKey } from '../../src/config/companies';

/** The Company that is not `company`: there are two. */
export const otherCompanyThan = (company: CompanyKey) => COMPANY_KEYS.find((key) => key !== company)!;
