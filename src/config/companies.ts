import { prop } from '@typegoose/typegoose';
import type { BasePropOptions } from '@typegoose/typegoose/lib/types';

/**
 * The Companies a Candidate can belong to. Each Candidate belongs to exactly one, fixed when staff
 * add them. The list is fixed in code: a third Company is a code change.
 *
 * This is the backend's single definition of each Company. Nothing else repeats a key or a name.
 */
interface CompanyDefinition {
  /**
   * The name staff know the Company by. The web app keeps its own copy for the Company selector
   * and the Candidate page (`src/constants/companies.ts`); keep the two in step.
   */
  displayName: string;
}

export const COMPANIES = {
  yesdoc: { displayName: 'Yes Doc' },
  figo: { displayName: 'Figo' },
} as const satisfies Record<string, CompanyDefinition>;

/** A Company's key: what is stored on records and sent in the `X-Company` header. */
export type CompanyKey = keyof typeof COMPANIES;

export const COMPANY_KEYS = Object.keys(COMPANIES) as CompanyKey[];

export const isCompanyKey = (value: unknown): value is CompanyKey =>
  typeof value === 'string' && Object.hasOwn(COMPANIES, value);

/** The Company of every Candidate added before Companies existed: Yes Doc was the only one. */
export const ORIGINAL_COMPANY: CompanyKey = 'yesdoc';

/**
 * The stored `company` field of a record that belongs to one Candidate, e.g. their account and
 * profile, stamped when staff add the Candidate, and their Documents and Reference Forms, which copy
 * it when they are created. Pass `required` where every record must have one, and `index` where
 * staff lists filter on it. Records from before Companies existed got ORIGINAL_COMPANY from the
 * one-off backfill (`backfillCompany.ts` at the backend root).
 * Immutable: once the record exists, no save or update changes it, including from none to one. An
 * upsert that creates the record still sets it: Mongoose moves it into `$setOnInsert`.
 */
export const companyProp = (options: Pick<BasePropOptions, 'required' | 'index'> = {}) =>
  prop({ type: () => String, enum: COMPANY_KEYS, immutable: true, ...options });
