import type { Collection, mongo } from 'mongoose';
import UserModel, { Role } from '../models/User.model';
import CandidateProfileModel from '../models/CandidateProfile.model';
import DocumentModel from '../models/Document.model';
import ReferenceFormModel from '../models/ReferenceForm.model';
import NotificationModel from '../models/Notification.model';
import { COMPANY_KEYS, CompanyKey, ORIGINAL_COMPANY } from '../config/companies';

/** How many records the backfill gave a Company, by kind. */
export interface CompanyBackfillReport {
  candidateAccounts: number;
  candidateProfiles: number;
  documents: number;
  referenceForms: number;
  notifications: number;
  /** The system-wide unique indexes removed, as `collection.index`. */
  droppedIndexes: string[];
}

// The unique indexes from before Companies, which made Candidate email and mobile unique across the
// system. Their per-Company replacements are declared on the models.
const SYSTEM_WIDE_INDEXES = [
  { collection: UserModel.collection, names: ['email_1', 'mobile_1'] },
  { collection: CandidateProfileModel.collection, names: ['email_1'] },
];

// Matches a record whose company field is missing, as well as null.
const WITHOUT_COMPANY = { company: null };

// Through the driver, not the models: Company is immutable in the schema, and a backfill is not an
// edit, so it leaves updatedAt alone.
const setCompany = async (records: Collection, filter: mongo.Filter<mongo.Document>, company: CompanyKey) =>
  (await records.updateMany({ ...filter, ...WITHOUT_COMPANY }, { $set: { company } })).modifiedCount;

/** Gives each record without a Company the Company of its owner, the record `ownerField` points to. */
const copyOwnersCompany = async (
  records: Collection,
  ownerField: string,
  owners: Collection,
  ownerFilter: mongo.Filter<mongo.Document> = {}
) => {
  let modified = 0;
  for (const company of COMPANY_KEYS) {
    const ownerIds = await owners.distinct('_id', { ...ownerFilter, company });
    modified += await setCompany(records, { [ownerField]: { $in: ownerIds } }, company);
  }
  return modified;
};

const dropIndexesIfPresent = async (collection: Collection, names: string[]) => {
  const present = new Set((await collection.indexes()).map((index) => index.name));
  const dropped: string[] = [];
  for (const name of names.filter((n) => present.has(n))) {
    await collection.dropIndex(name);
    dropped.push(`${collection.collectionName}.${name}`);
  }
  return dropped;
};

/**
 * One-off, for going live with Companies; run by `backfillCompany.ts` at the backend root. Safe to
 * run again: it only touches records that still have no Company, and never changes one.
 *
 * Every Candidate with no Company was added before Companies existed, so belongs to Yes Doc. Their
 * Documents, Reference Forms and notifications take their Company. A notification is only known to
 * concern a Candidate when it was sent to one; the rest stay without a Company and show under both.
 * Staff accounts never have a Company.
 *
 * Then Candidate email and mobile become unique per Company: the per-Company indexes are built
 * before the system-wide ones are dropped, so a failure leaves the old ones in place.
 */
export const backfillCompany = async (): Promise<CompanyBackfillReport> => {
  const candidateAccounts = await setCompany(UserModel.collection, { role: Role.CANDIDATE }, ORIGINAL_COMPANY);
  const candidateProfiles = await setCompany(CandidateProfileModel.collection, {}, ORIGINAL_COMPANY);

  const profiles = CandidateProfileModel.collection;
  const documents = await copyOwnersCompany(DocumentModel.collection, 'candidate', profiles);
  const referenceForms = await copyOwnersCompany(ReferenceFormModel.collection, 'candidate', profiles);
  const notifications = await copyOwnersCompany(NotificationModel.collection, 'user', UserModel.collection, {
    role: Role.CANDIDATE,
  });

  await UserModel.createIndexes();
  await CandidateProfileModel.createIndexes();
  const droppedIndexes: string[] = [];
  for (const { collection, names } of SYSTEM_WIDE_INDEXES) {
    droppedIndexes.push(...(await dropIndexesIfPresent(collection, names)));
  }

  return { candidateAccounts, candidateProfiles, documents, referenceForms, notifications, droppedIndexes };
};
