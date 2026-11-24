import { prop } from '@typegoose/typegoose';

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

/**
 * The stored `company` field of a record that belongs to one Candidate, e.g. their account and
 * profile. Stamped when staff add the Candidate. Records from before Companies existed have none,
 * so it is required only on the add Candidate path for now, not by the schema.
 * Immutable: once the record exists, no save or update changes it, including from none to one.
 */
export const companyProp = () => prop({ type: () => String, enum: COMPANY_KEYS, immutable: true });
