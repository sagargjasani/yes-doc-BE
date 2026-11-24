import path from 'node:path';
import fse from 'fs-extra';
import request from 'supertest';
import { CandidateProfile } from '../src/models/CandidateProfile.model';
import { downloadS3File } from '../src/services/s3.service';
import { candidateIn, staffIn } from './helpers/auth';
import { getTestServer } from './helpers/server';
import { APPROVED, upload } from './helpers/documents';
import { REFEREE, sendReferenceRequest, submitReferenceForm } from './helpers/references';

// Every Candidate here is in Figo and every staff user works in Yes Doc, so a record that ends up in
// Figo took its Company from the Candidate, never from the Selected Company.
const figoCandidate = (profileOverrides: Partial<CandidateProfile> = {}) => candidateIn('figo', profileOverrides);

const yesdocStaff = () => staffIn('yesdoc');

/** The Company of each Document stored for the Candidate, by documentName, as staff see them. */
const documentCompanies = async (candidateId: string) => {
  const res = await (await yesdocStaff()).get(`/api/documents/candidate/${candidateId}`);
  return Object.fromEntries(
    res.body.data.map((doc: { documentName: string; company?: string }) => [doc.documentName, doc.company])
  );
};

/** Every file downloaded from S3 is a small PNG, e.g. a signature. */
const serveImagesFromS3 = () =>
  jest.mocked(downloadS3File).mockResolvedValue(fse.readFileSync(path.join(__dirname, 'fixtures', 'image.png')));

describe("new Documents take their Candidate's Company", () => {
  it('when the Candidate uploads a Candidate Document', async () => {
    const candidate = await figoCandidate(APPROVED);
    await candidate.agent.put('/api/candidate-documents/me/visa-type').send({ visaType: 'BRITISH_IRISH' });

    const { confirm } = await upload(candidate.agent, 'Passport');

    expect(confirm!.status).toBe(201);
    expect(await documentCompanies(candidate.id)).toEqual({ Passport: 'figo' });
  });

  it('when the Candidate uploads their application form signature', async () => {
    const candidate = await figoCandidate();

    const { confirm } = await upload(candidate.agent, 'signature', { category: 'Form', mimeType: 'image/png', filename: 'signature.png' });

    expect(confirm!.status).toBe(201);
    expect(await documentCompanies(candidate.id)).toEqual({ signature: 'figo' });
  });

  it.each(['Form', 'Profile'])('when staff upload a %s for the Candidate', async (category) => {
    const candidate = await figoCandidate();

    const { confirm } = await upload(await yesdocStaff(), 'Contract', { category, candidateId: candidate.id });

    expect(confirm!.status).toBe(201);
    expect(await documentCompanies(candidate.id)).toEqual({ Contract: 'figo' });
  });

  it('when staff approve the application form and its Forms are generated', async () => {
    const candidate = await figoCandidate({ applicationStatus: 'APPLICATION_FORM_SUBMITTED' });
    await upload(candidate.agent, 'signature', { category: 'Form', mimeType: 'image/png', filename: 'signature.png' });
    serveImagesFromS3();

    const res = await (await yesdocStaff()).put(`/api/candidates/application-form/${candidate.id}/approve`);

    expect(res.status).toBe(200);
    const companies = await documentCompanies(candidate.id);
    expect(Object.keys(companies).length).toBeGreaterThan(1);
    expect(new Set(Object.values(companies))).toEqual(new Set(['figo']));
  });

  it("when staff generate the Candidate's Profiles", async () => {
    const candidate = await figoCandidate();

    const res = await (await yesdocStaff()).post(`/api/candidates/${candidate.id}/compliance`);

    expect(res.status).toBe(200);
    const companies = await documentCompanies(candidate.id);
    expect(Object.keys(companies)).toHaveLength(res.body.data.total);
    expect(new Set(Object.values(companies))).toEqual(new Set(['figo']));
  });
});

describe("Reference Forms and the Documents they produce take the Candidate's Company", () => {
  /** A Figo Candidate whose Referee has been sent a Reference Form by Yes Doc staff, and the link's token. */
  const referenceRequested = async () => {
    const candidate = await figoCandidate(REFEREE);
    const staff = await yesdocStaff();
    return { candidate, staff, ...(await sendReferenceRequest(staff, candidate.id)) };
  };

  /** The Referee uploads their signature through the link, as the Reference Form page does. */
  const refereeSigns = async (token: string) => {
    const referee = request(getTestServer());
    const body = { contentType: 'image/png', category: 'Form', size: 1000, documentName: 'reference-1-signature' };
    const presigned = await referee.post(`/api/reference-forms/public/${token}/presigned-upload`).send({ ...body, filename: 'signature.png' });
    return referee
      .post(`/api/reference-forms/public/${token}/confirm-upload`)
      .send({ ...body, s3Key: presigned.body.data.s3Key, originalName: 'signature.png', mimeType: 'image/png' });
  };

  it('when staff send the Reference Form', async () => {
    const { candidate, staff } = await referenceRequested();

    const res = await staff.get(`/api/reference-forms/candidate/${candidate.id}`);

    expect(res.body.data.ref1).toMatchObject({ refereeIndex: 1, company: 'figo' });
  });

  it('when the Referee uploads their signature', async () => {
    const { candidate, token } = await referenceRequested();

    const res = await refereeSigns(token);

    expect(res.status).toBe(201);
    expect(await documentCompanies(candidate.id)).toEqual({ 'reference-1-signature': 'figo' });
  });

  it('when staff approve the Reference Form and its Document is generated', async () => {
    const { candidate, staff, formId, token } = await referenceRequested();
    await refereeSigns(token);
    await submitReferenceForm(token);
    serveImagesFromS3();

    const res = await staff.post(`/api/reference-forms/${formId}/approve`);

    expect(res.status).toBe(200);
    expect(await documentCompanies(candidate.id)).toEqual({
      'reference-1-signature': 'figo',
      'Reference Form 1': 'figo',
    });
  });
});
