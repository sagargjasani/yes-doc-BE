import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { emailsSent } from './emails';
import { getTestServer } from './server';

/** Referee 1 as a Candidate names them on their application form. */
export const REFEREE = { ref1Name: 'Dr Grace Mensah', ref1Email: 'grace@clinic.example' };

/**
 * Staff send Referee 1 a Reference Form about the Candidate, who must name a Referee (see REFEREE).
 * Returns the Reference Form's id and the token from the link emailed to the Referee.
 */
export const sendReferenceRequest = async (staff: TestAgent, candidateId: string) => {
  const res = await staff.post('/api/reference-forms/send').send({ candidateId, refereeIndex: 1 });
  if (res.status !== 200) {
    throw new Error(`sendReferenceRequest failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const { referencePath } = emailsSent('referenceRequest').at(-1)!.props as { referencePath: string };
  return { formId: res.body.data._id as string, token: referencePath.split('/').at(-1)! };
};

/** The Referee uploads their signature through the link, as the Reference Form page does. */
export const refereeSigns = async (token: string) => {
  const referee = request(getTestServer());
  const body = { contentType: 'image/png', category: 'Form', size: 1000, documentName: 'reference-1-signature' };
  const presigned = await referee.post(`/api/reference-forms/public/${token}/presigned-upload`).send({ ...body, filename: 'signature.png' });
  return referee
    .post(`/api/reference-forms/public/${token}/confirm-upload`)
    .send({ ...body, s3Key: presigned.body.data.s3Key, originalName: 'signature.png', mimeType: 'image/png' });
};

/** The Referee fills in and submits the Reference Form through the link. */
export const submitReferenceForm = (token: string, formData: Record<string, string> = {}) =>
  request(getTestServer()).post(`/api/reference-forms/public/${token}`).send({ formData });
