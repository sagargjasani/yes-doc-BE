import { prop } from '@typegoose/typegoose';
import type { BasePropOptions } from '@typegoose/typegoose/lib/types';
import { COMPANY_KEYS } from '../config/companies';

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
