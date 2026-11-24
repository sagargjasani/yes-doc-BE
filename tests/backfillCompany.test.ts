import dayjs from 'dayjs';
import { Types, type mongo } from 'mongoose';
import UserModel, { Role } from '../src/models/User.model';
import CandidateProfileModel from '../src/models/CandidateProfile.model';
import DocumentModel from '../src/models/Document.model';
import ReferenceFormModel from '../src/models/ReferenceForm.model';
import NotificationModel from '../src/models/Notification.model';
import { backfillCompany } from '../src/scripts/backfillCompany';
import { loginAs } from './helpers/auth';

/** Puts back the unique indexes from before Companies: email and mobile unique across the system. */
const restoreSystemWideIndexes = async () => {
  await UserModel.collection.dropIndexes();
  await UserModel.collection.createIndex({ email: 1 }, { unique: true });
  await UserModel.collection.createIndex({ mobile: 1 }, { unique: true });
  await CandidateProfileModel.collection.dropIndexes();
  await CandidateProfileModel.collection.createIndex({ user: 1 }, { unique: true });
  await CandidateProfileModel.collection.createIndex({ email: 1 }, { unique: true });
};

const NOTIFICATION = { title: 'Hi', message: 'Hello', type: 'info', isRead: false };

let seq = 0;
const person = () => {
  seq += 1;
  return {
    firstName: 'Test',
    lastName: `Person${seq}`,
    email: `person${seq}@example.com`,
    mobile: `0700000${String(seq).padStart(4, '0')}`,
  };
};

/**
 * A Candidate as stored before Companies existed (or, with `company`, as added since), with a
 * Document, a Form, a Reference Form and a notification of their own. Written through the driver,
 * bypassing the schema, as the old records were written by the old schema.
 */
const storedCandidate = async (company?: 'figo') => {
  const userId = new Types.ObjectId();
  const profileId = new Types.ObjectId();
  const details = person();
  const stamp = company ? { company } : {};
  await UserModel.collection.insertOne({
    _id: userId,
    ...details,
    password: 'x',
    role: Role.CANDIDATE,
    isActive: true,
    ...stamp,
  });
  await CandidateProfileModel.collection.insertOne({ _id: profileId, user: userId, ...details, ...stamp });
  const document = { candidate: profileId, mimeType: 'application/pdf', size: 1 };
  await DocumentModel.collection.insertMany([
    { ...document, s3Key: `${profileId}/passport.pdf`, documentName: 'passport', originalName: 'Passport.pdf', category: 'Document' },
    { ...document, s3Key: `${profileId}/terms.pdf`, documentName: 'TermsOfEngagement', originalName: 'Terms.pdf', category: 'Form' },
  ]);
  await ReferenceFormModel.collection.insertOne({
    candidate: profileId,
    refereeIndex: 1,
    refereeName: 'Ref',
    refereeEmail: 'ref@example.com',
    token: `t-${profileId}`,
    tokenExpiresAt: dayjs().add(1, 'day').toDate(),
    status: 'SENT',
  });
  await NotificationModel.collection.insertOne({ user: userId, ...NOTIFICATION });
  return { userId, profileId, ...details };
};

const storedStaff = async () => {
  const userId = new Types.ObjectId();
  await UserModel.collection.insertOne({ _id: userId, ...person(), password: 'x', role: Role.ADMIN, isActive: true });
  await NotificationModel.collection.insertOne({ user: userId, ...NOTIFICATION });
  return { userId };
};

/** The Company stored on each record that belongs to the Candidate (undefined where there is none). */
const companiesOf = async ({ userId, profileId }: { userId: Types.ObjectId; profileId: Types.ObjectId }) => {
  const companyOf = (docs: mongo.Document[]) => docs.map((doc) => doc.company);
  return {
    account: (await UserModel.collection.findOne({ _id: userId }))?.company,
    profile: (await CandidateProfileModel.collection.findOne({ _id: profileId }))?.company,
    documents: companyOf(await DocumentModel.collection.find({ candidate: profileId }).toArray()),
    referenceForms: companyOf(await ReferenceFormModel.collection.find({ candidate: profileId }).toArray()),
    notifications: companyOf(await NotificationModel.collection.find({ user: userId }).toArray()),
  };
};

/** Every record and index the backfill could touch. */
const backfillableState = async () => {
  const collections = [UserModel, CandidateProfileModel, DocumentModel, ReferenceFormModel, NotificationModel].map(
    (model) => model.collection
  );
  return Promise.all(
    collections.map(async (collection) => ({
      records: await collection.find().sort({ _id: 1 }).toArray(),
      indexes: await collection.indexes(),
    }))
  );
};

beforeEach(restoreSystemWideIndexes);

describe('the Company backfill', () => {
  it('gives every Candidate without a Company, and everything stored about them, to Yes Doc', async () => {
    const first = await storedCandidate();
    const second = await storedCandidate();

    await backfillCompany();

    for (const candidate of [first, second]) {
      expect(await companiesOf(candidate)).toEqual({
        account: 'yesdoc',
        profile: 'yesdoc',
        documents: ['yesdoc', 'yesdoc'],
        referenceForms: ['yesdoc'],
        notifications: ['yesdoc'],
      });
    }
  });

  it('leaves staff accounts, and notifications sent to staff, without a Company', async () => {
    const staff = await storedStaff();

    await backfillCompany();

    expect(await UserModel.collection.findOne({ _id: staff.userId })).not.toHaveProperty('company');
    expect(await NotificationModel.collection.findOne({ user: staff.userId })).not.toHaveProperty('company');
  });

  it('keeps a Candidate already in Figo there, and gives their records Figo', async () => {
    const inFigo = await storedCandidate('figo');

    await backfillCompany();

    expect(await companiesOf(inFigo)).toEqual({
      account: 'figo',
      profile: 'figo',
      documents: ['figo', 'figo'],
      referenceForms: ['figo'],
      notifications: ['figo'],
    });
  });

  it('changes nothing when run a second time', async () => {
    await storedCandidate();
    await storedCandidate('figo');
    await storedStaff();
    await backfillCompany();
    const before = await backfillableState();

    const report = await backfillCompany();

    expect(await backfillableState()).toEqual(before);
    expect(report).toEqual({
      candidateAccounts: 0,
      candidateProfiles: 0,
      documents: 0,
      referenceForms: 0,
      notifications: 0,
      droppedIndexes: [],
    });
  });

  it('reports what the first run changed', async () => {
    await storedCandidate();
    await storedCandidate('figo');
    await storedStaff();

    const report = await backfillCompany();

    expect(report).toEqual({
      candidateAccounts: 1,
      candidateProfiles: 1,
      documents: 4,
      referenceForms: 2,
      notifications: 2,
      droppedIndexes: ['users.email_1', 'users.mobile_1', 'candidateprofiles.email_1'],
    });
  });

  it('lets the same email and mobile be added under Figo afterwards', async () => {
    const existing = await storedCandidate();
    await backfillCompany();
    const figoStaff = (await loginAs(Role.ADMIN, {}, { selectedCompany: 'figo' })).agent;

    const res = await figoStaff.post('/api/candidates/add-candidate').send({
      firstName: existing.firstName,
      lastName: existing.lastName,
      email: existing.email,
      mobile: existing.mobile,
      consultant: new Types.ObjectId().toString(),
      appliedFor: 'Carer',
      location: 'London',
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: existing.email, mobile: existing.mobile, company: 'figo' });
    expect(await UserModel.countDocuments({ email: existing.email })).toBe(2);
  });

  it('keeps email and mobile unique within each Company and across staff', async () => {
    await backfillCompany();
    const contact = { email: 'same@example.com', mobile: '07999999999' };
    const insertUser = (fields: Record<string, string>) =>
      UserModel.collection.insertOne({ firstName: 'A', lastName: 'B', password: 'x', ...contact, ...fields });
    const insertProfile = (company: string) =>
      CandidateProfileModel.collection.insertOne({ user: new Types.ObjectId(), email: contact.email, company });

    await insertUser({ role: Role.CANDIDATE, company: 'yesdoc' });
    await insertUser({ role: Role.CANDIDATE, company: 'figo' });
    await insertUser({ role: Role.ADMIN });
    await insertProfile('yesdoc');
    await insertProfile('figo');

    const duplicate = /duplicate key/;
    await expect(insertUser({ role: Role.CANDIDATE, company: 'figo', mobile: '07888888888' })).rejects.toThrow(duplicate);
    await expect(insertUser({ role: Role.CANDIDATE, company: 'figo', email: 'other@example.com' })).rejects.toThrow(duplicate);
    await expect(insertUser({ role: Role.CONSULTANT, mobile: '07888888888' })).rejects.toThrow(duplicate);
    await expect(insertUser({ role: Role.CONSULTANT, email: 'other@example.com' })).rejects.toThrow(duplicate);
    await expect(insertProfile('figo')).rejects.toThrow(duplicate);
  });
});

describe('after the backfill', () => {
  it('requires a Company on every Candidate account and profile', async () => {
    const { firstName, lastName, email, mobile } = person();
    const account = new UserModel({ firstName, lastName, email, mobile, password: 'x', role: Role.CANDIDATE });
    const profile = new CandidateProfileModel({ user: account._id, firstName, lastName, email, mobile });

    await expect(account.save()).rejects.toThrow(/company/i);
    await expect(profile.save()).rejects.toThrow(/company/i);
  });

  it('still saves a staff account without one', async () => {
    const staff = new UserModel({ ...person(), password: 'x', role: Role.COMPLIANCE });

    await expect(staff.save()).resolves.toBeDefined();
    expect(staff.company).toBeUndefined();
  });
});
