import { Role } from '../src/models/User.model';
import DocumentModel, { DocumentCategory, ReviewStatus } from '../src/models/Document.model';
import { deleteS3File } from '../src/services/s3.service';
import { loginAs } from './helpers/auth';
import { APPROVED, candidateWithVisaType, checklistItem, upload } from './helpers/documents';

describe('Candidate upload per Required Document', () => {
  it.each([
    ['application/pdf', 'my scan.PDF', 'Passport.pdf'],
    ['image/jpeg', 'IMG_2041.jpeg', 'Passport.jpg'],
    ['image/png', '5ca39c67-ecef.png', 'Passport.png'],
  ])('accepts %s and shows it as Uploaded and Pending', async (mimeType, filename, expectedName) => {
    const { agent } = await candidateWithVisaType();

    const { presigned, confirm } = await upload(agent, 'Passport', { mimeType, filename });

    expect(presigned.status).toBe(200);
    expect(confirm?.status).toBe(201);
    expect((await checklistItem(agent, 'Passport'))?.document).toMatchObject({
      originalName: expectedName,
      mimeType,
      reviewStatus: 'PENDING',
      rejectionReason: null,
    });
  });

  it('names the file after its Required Document and stores it under that name in S3', async () => {
    const { agent, profile } = await candidateWithVisaType();

    const { presigned } = await upload(agent, 'ProofOfAddress1', { mimeType: 'image/jpeg', filename: 'bill.jpeg' });

    const expectedKey = `candidates/${profile!._id}/Document/Proof of Address 1.jpg`;
    expect(presigned.body.data.s3Key).toBe(expectedKey);
    const saved = await DocumentModel.findOne({ documentName: 'ProofOfAddress1' });
    expect(saved).toMatchObject({
      documentName: 'ProofOfAddress1',
      originalName: 'Proof of Address 1.jpg',
      s3Key: expectedKey,
      category: DocumentCategory.DOCUMENT,
    });
  });

  it('ignores a client-supplied originalName', async () => {
    const { agent } = await candidateWithVisaType();
    const presigned = await agent.post('/api/documents/presigned-upload').send({
      filename: 'x.pdf', contentType: 'application/pdf', category: DocumentCategory.DOCUMENT, size: 1000, documentName: 'CV',
    });

    await agent.post('/api/documents/confirm-upload').send({
      s3Key: presigned.body.data.s3Key, originalName: '../../evil.exe', mimeType: 'application/pdf',
      category: DocumentCategory.DOCUMENT, size: 1000, documentName: 'CV',
    });

    expect((await checklistItem(agent, 'CV'))?.document?.originalName).toBe('CV.pdf');
  });

  it.each([
    'image/gif',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ])('refuses %s at both presign and confirm', async (mimeType) => {
    const { agent } = await candidateWithVisaType();

    const presigned = await agent.post('/api/documents/presigned-upload').send({
      filename: 'x.bin', contentType: mimeType, category: DocumentCategory.DOCUMENT, size: 1000, documentName: 'Passport',
    });
    const confirm = await agent.post('/api/documents/confirm-upload').send({
      s3Key: 'some/key', originalName: 'x.bin', mimeType, category: DocumentCategory.DOCUMENT, size: 1000, documentName: 'Passport',
    });

    expect(presigned.status).toBe(400);
    expect(confirm.status).toBe(400);
    expect(await DocumentModel.countDocuments()).toBe(0);
  });

  it('refuses a Required Document that does not apply to the Visa Type', async () => {
    const { agent } = await candidateWithVisaType('BRITISH_IRISH');

    const { presigned } = await upload(agent, 'TermLetter');

    expect(presigned.status).toBe(400);
  });

  it('refuses a key that is not a Required Document at all', async () => {
    const { agent } = await candidateWithVisaType();

    const { presigned } = await upload(agent, 'HolidayPhotos');

    expect(presigned.status).toBe(400);
  });

  it('refuses uploads before a Visa Type is chosen', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, APPROVED);

    const { presigned } = await upload(agent, 'Passport');

    expect(presigned.status).toBe(400);
  });

  it('refuses uploads before the application form is approved', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, { applicationStatus: 'APPLICATION_FORM_SUBMITTED' });

    const { presigned } = await upload(agent, 'Passport');

    expect(presigned.status).toBe(403);
  });

  it('replaces the file on re-upload, keeping one Candidate Document and deleting the old S3 object', async () => {
    const { agent } = await candidateWithVisaType();
    const first = await upload(agent, 'Passport', { mimeType: 'application/pdf', filename: 'old.pdf' });
    const oldKey = first.presigned.body.data.s3Key;

    await upload(agent, 'Passport', { mimeType: 'image/png', filename: 'new.png' });

    expect(await DocumentModel.countDocuments({ documentName: 'Passport' })).toBe(1);
    expect((await checklistItem(agent, 'Passport'))?.document?.originalName).toBe('Passport.png');
    expect(deleteS3File).toHaveBeenCalledWith(oldKey);
  });

  it('resets a Rejected Candidate Document to Pending and clears the Rejection Reason on re-upload', async () => {
    const { agent } = await candidateWithVisaType();
    await upload(agent, 'Passport');
    await DocumentModel.updateOne(
      { documentName: 'Passport' },
      { reviewStatus: ReviewStatus.REJECTED, rejectionReason: 'Blurry scan' }
    );

    await upload(agent, 'Passport', { filename: 'clear-scan.pdf' });

    expect((await checklistItem(agent, 'Passport'))?.document).toMatchObject({
      originalName: 'Passport.pdf',
      reviewStatus: 'PENDING',
      rejectionReason: null,
    });
  });

  it('hides, but keeps, files for Required Documents that stop applying after a Visa Type change', async () => {
    const { agent } = await candidateWithVisaType('STUDENT');
    await upload(agent, 'TermLetter');

    await agent.put('/api/candidate-documents/me/visa-type').send({ visaType: 'BRITISH_IRISH' });
    expect(await checklistItem(agent, 'TermLetter')).toBeUndefined();
    expect(await DocumentModel.countDocuments({ documentName: 'TermLetter' })).toBe(1);

    await agent.put('/api/candidate-documents/me/visa-type').send({ visaType: 'STUDENT' });
    expect((await checklistItem(agent, 'TermLetter'))?.document).not.toBeNull();
  });

  it('always uploads to the Candidate\'s own profile, ignoring a candidateId in the request', async () => {
    const { agent, profile } = await candidateWithVisaType();
    const other = await loginAs(Role.CANDIDATE, APPROVED);

    await upload(agent, 'Passport', { candidateId: other.profile!._id.toString() });

    const doc = await DocumentModel.findOne({ documentName: 'Passport' });
    expect(doc?.candidate.toString()).toBe(profile!._id.toString());
  });

  it.each([
    ['another Candidate\'s file', (otherId: string) => `candidates/${otherId}/Document/Passport.pdf`],
    ['a different Required Document\'s file', (_: string, ownId: string) => `candidates/${ownId}/Document/CV.pdf`],
  ])('refuses to confirm an s3Key pointing at %s', async (_, keyFor) => {
    const { agent, profile } = await candidateWithVisaType();
    const other = await loginAs(Role.CANDIDATE, APPROVED);
    const s3Key = keyFor(other.profile!._id.toString(), profile!._id.toString());

    const confirm = await agent.post('/api/documents/confirm-upload').send({
      s3Key, originalName: 'x.pdf', mimeType: 'application/pdf', category: DocumentCategory.DOCUMENT, size: 1000, documentName: 'Passport',
    });

    expect(confirm.status).toBe(400);
    expect(await DocumentModel.countDocuments()).toBe(0);
  });

  it('refuses DBS and Right to Work from the Candidate: staff upload them', async () => {
    const { agent } = await candidateWithVisaType('SKILLED_WORKER');

    for (const key of ['EnhancedDbsCertificate', 'RightToWorkShareCode']) {
      const { presigned } = await upload(agent, key);
      expect(presigned.status).toBe(400);
      expect(await checklistItem(agent, key)).toBeUndefined();
    }
  });
});

describe('Staff upload of Staff Documents', () => {
  it.each([
    ['EnhancedDbsCertificate', 'Enhanced DBS Certificate.pdf'],
    ['RightToWorkShareCode', 'Right to Work.pdf'],
  ])('stores %s for the Candidate under its label', async (documentName, expectedName) => {
    const { profile } = await loginAs(Role.CANDIDATE, APPROVED);
    const { agent: staff } = await loginAs(Role.ADMIN);
    const candidateId = profile!._id.toString();

    const { presigned, confirm } = await upload(staff, documentName, { filename: 'scan 0042.pdf', candidateId });

    expect(presigned.status).toBe(200);
    expect(presigned.body.data.s3Key).toBe(`candidates/${candidateId}/Document/${expectedName}`);
    expect(confirm?.status).toBe(201);
    const doc = await DocumentModel.findOne({ documentName });
    expect(doc).toMatchObject({ originalName: expectedName, category: DocumentCategory.DOCUMENT });
    expect(doc?.candidate.toString()).toBe(candidateId);
  });

  it('replaces the earlier file on re-upload', async () => {
    const { profile } = await loginAs(Role.CANDIDATE, APPROVED);
    const { agent: staff } = await loginAs(Role.ADMIN);
    const candidateId = profile!._id.toString();

    await upload(staff, 'EnhancedDbsCertificate', { candidateId });
    await upload(staff, 'EnhancedDbsCertificate', { mimeType: 'image/png', filename: 'dbs.png', candidateId });

    const docs = await DocumentModel.find({ documentName: 'EnhancedDbsCertificate' });
    expect(docs).toHaveLength(1);
    expect(docs[0].originalName).toBe('Enhanced DBS Certificate.png');
  });

  it('refuses a new Document that is not a Staff Document', async () => {
    const { profile } = await loginAs(Role.CANDIDATE, APPROVED);
    const { agent: staff } = await loginAs(Role.ADMIN);

    const { presigned } = await upload(staff, 'Reference letter', { candidateId: profile!._id.toString() });

    expect(presigned.status).toBe(400);
    expect(await DocumentModel.countDocuments()).toBe(0);
  });

  it('is not part of the Candidate checklist or Document Review', async () => {
    const { agent, profile } = await candidateWithVisaType();
    const { agent: staff } = await loginAs(Role.ADMIN);

    await upload(staff, 'EnhancedDbsCertificate', { candidateId: profile!._id.toString() });

    expect(await checklistItem(agent, 'EnhancedDbsCertificate')).toBeUndefined();
    const review = await staff.get(`/api/candidate-documents/${profile!._id}`);
    expect(review.body.data.checklist.map((item: { key: string }) => item.key)).not.toContain('EnhancedDbsCertificate');
  });
});
