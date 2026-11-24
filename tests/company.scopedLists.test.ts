import dayjs from 'dayjs';
import type TestAgent from 'supertest/lib/agent';
import { Role } from '../src/models/User.model';
import { DocumentStatus } from '../src/models/CandidateProfile.model';
import { COMPANY_KEYS, CompanyKey } from '../src/config/companies';
import { SELECTED_COMPANY_HEADER } from '../src/middlewares/company.middleware';
import { notificationService } from '../src/services/notification.service';
import { candidateIn, loginAs, staffIn } from './helpers/auth';
import { upload } from './helpers/documents';
import { REFEREE, sendReferenceRequest, submitReferenceForm } from './helpers/references';

/** What staff in each Company get from GET `path`: the ids of the rows in `data`. */
const rowIdsPerCompany = async (path: string) => {
  const perCompany: Partial<Record<CompanyKey, string[]>> = {};
  for (const company of COMPANY_KEYS) {
    const res = await (await staffIn(company)).get(path);
    expect(res.status).toBe(200);
    perCompany[company] = (res.body.data as { _id: string }[]).map((row) => row._id);
  }
  return perCompany;
};

const otherCompanyThan = (company: CompanyKey) => COMPANY_KEYS.find((key) => key !== company)!;

describe('every scoped list', () => {
  const SCOPED_LISTS = [
    '/api/candidates/search?q=Okafor',
    '/api/candidates/application-form',
    '/api/candidate-documents/submitted',
    '/api/reference-forms/submitted',
    '/api/notifications',
    '/api/notifications/unread-count',
  ];

  it.each(SCOPED_LISTS.flatMap((path) => [
    [path, 'missing', undefined],
    [path, 'unknown', 'acme'],
  ]))('%s rejects a staff request whose Selected Company is %s', async (path, _, header) => {
    await candidateIn('yesdoc');
    const staff = (await loginAs(Role.ADMIN, {}, { selectedCompany: null })).agent;

    const req = staff.get(path);
    if (header !== undefined) req.set(SELECTED_COMPANY_HEADER, header);
    const res = await req;

    expect(res.status).toBe(400);
  });
});

describe('Candidate search', () => {
  it("returns only the Selected Company's Candidates", async () => {
    const yesdoc = await candidateIn('yesdoc', { lastName: 'Okafor' });
    const figo = await candidateIn('figo', { lastName: 'Okafor' });

    expect(await rowIdsPerCompany('/api/candidates/search?q=Okafor')).toEqual({
      yesdoc: [yesdoc.id],
      figo: [figo.id],
    });
  });
});

describe('application form list', () => {
  it("returns only the Selected Company's submitted application forms", async () => {
    const SUBMITTED = { applicationStatus: 'APPLICATION_FORM_SUBMITTED' };
    const yesdoc = await candidateIn('yesdoc', SUBMITTED);
    const figo = await candidateIn('figo', SUBMITTED);

    expect(await rowIdsPerCompany('/api/candidates/application-form')).toEqual({
      yesdoc: [yesdoc.id],
      figo: [figo.id],
    });
  });
});

describe('Document Submissions awaiting a Reviewer', () => {
  const SUBMITTED = { documentStatus: DocumentStatus.SUBMITTED, documentsSubmittedAt: dayjs().toDate() };

  it("lists only the Selected Company's Candidates", async () => {
    const yesdoc = await candidateIn('yesdoc', SUBMITTED);
    const figo = await candidateIn('figo', SUBMITTED);

    const rows = await rowIdsPerCompany('/api/candidate-documents/submitted');

    expect(rows).toEqual({ yesdoc: [yesdoc.id], figo: [figo.id] });
  });

  it("counts only the Selected Company's Candidates when paging", async () => {
    await candidateIn('yesdoc', SUBMITTED);
    await candidateIn('yesdoc', SUBMITTED);
    await candidateIn('figo', SUBMITTED);

    const res = await (await staffIn('figo')).get('/api/candidate-documents/submitted?limit=1');

    expect(res.body.pagination).toEqual({ total: 1, page: 1, limit: 1, totalPages: 1, hasNextPage: false });
  });
});

describe('submitted Reference Forms', () => {
  /**
   * A Reference Form about a Candidate in `company`, filled in by their Referee. The request is sent
   * by staff working in the other Company, as the Candidate's Company alone decides where it belongs.
   */
  const submittedReferenceFormIn = async (company: CompanyKey) => {
    const candidate = await candidateIn(company, REFEREE);
    const { formId, token } = await sendReferenceRequest(await staffIn(otherCompanyThan(company)), candidate.id);
    const submitted = await submitReferenceForm(token, { positionHeld: 'Senior Carer' });
    expect(submitted.status).toBe(200);
    return formId;
  };

  it("lists only the Selected Company's", async () => {
    const yesdoc = await submittedReferenceFormIn('yesdoc');
    const figo = await submittedReferenceFormIn('figo');

    expect(await rowIdsPerCompany('/api/reference-forms/submitted')).toEqual({ yesdoc: [yesdoc], figo: [figo] });
  });
});

describe('notifications', () => {
  /** A staff user with one unread notification about a Candidate in each Company, and one about no Candidate. */
  const staffWithNotifications = async () => {
    const { agent, user } = await loginAs(Role.CONSULTANT, {}, { selectedCompany: null });
    const userId = user._id.toString();
    await notificationService.notifyUser(userId, { title: 'Yes Doc', message: 'Forms submitted', company: 'yesdoc' });
    await notificationService.notifyUser(userId, { title: 'Figo', message: 'Forms submitted', company: 'figo' });
    await notificationService.notifyUser(userId, { title: 'Everyone', message: 'Maintenance tonight' });
    return agent;
  };

  const titlesIn = (company: CompanyKey, agent: TestAgent) =>
    agent
      .get('/api/notifications')
      .set(SELECTED_COMPANY_HEADER, company)
      .then((res) => res.body.data.items.map((item: { title: string }) => item.title).sort());

  const unreadCountIn = (company: CompanyKey, agent: TestAgent) =>
    agent
      .get('/api/notifications/unread-count')
      .set(SELECTED_COMPANY_HEADER, company)
      .then((res) => res.body.data.unreadCount);

  it("lists the Selected Company's, and those about no Candidate under both", async () => {
    const agent = await staffWithNotifications();

    expect(await titlesIn('yesdoc', agent)).toEqual(['Everyone', 'Yes Doc']);
    expect(await titlesIn('figo', agent)).toEqual(['Everyone', 'Figo']);
  });

  it("counts only the Selected Company's unread notifications, and those about no Candidate", async () => {
    const agent = await staffWithNotifications();

    expect(await unreadCountIn('yesdoc', agent)).toBe(2);
    expect(await unreadCountIn('figo', agent)).toBe(2);
    const list = await agent.get('/api/notifications').set(SELECTED_COMPANY_HEADER, 'figo');
    expect(list.body.data).toMatchObject({ unreadCount: 2, pagination: { total: 2 } });
  });

  it('marks as read only those the Selected Company shows', async () => {
    const agent = await staffWithNotifications();

    const res = await agent.patch('/api/notifications/read-all').set(SELECTED_COMPANY_HEADER, 'figo');

    expect(res.status).toBe(200);
    expect(await unreadCountIn('figo', agent)).toBe(0);
    expect(await unreadCountIn('yesdoc', agent)).toBe(1);
  });

  it('clears only those the Selected Company shows', async () => {
    const agent = await staffWithNotifications();

    const res = await agent.delete('/api/notifications/clear-all').set(SELECTED_COMPANY_HEADER, 'figo');

    expect(res.status).toBe(200);
    expect(await titlesIn('figo', agent)).toEqual([]);
    expect(await titlesIn('yesdoc', agent)).toEqual(['Yes Doc']);
  });

  it.each([
    ['marking all as read', 'patch', '/api/notifications/read-all'],
    ['clearing all', 'delete', '/api/notifications/clear-all'],
  ] as const)('refuses %s without a Selected Company', async (_, method, path) => {
    const agent = await staffWithNotifications();

    const res = await agent[method](path);

    expect(res.status).toBe(400);
    expect(await titlesIn('figo', agent)).toEqual(['Everyone', 'Figo']);
    expect(await unreadCountIn('figo', agent)).toBe(2);
  });
});

describe('lists shared by both Companies', () => {
  it.each(['/api/users', '/api/users/consultants', '/api/common-attributes?keys=appliedFor,location'])(
    '%s is the same whatever Company is selected',
    async (path) => {
      await loginAs(Role.CONSULTANT);
      await candidateIn('figo');
      const admin = (await loginAs(Role.ADMIN, {}, { selectedCompany: null })).agent;
      await admin.post('/api/common-attributes').send({ key: 'appliedFor', value: 'Healthcare Assistant' });
      await admin.post('/api/common-attributes').send({ key: 'location', value: 'Leeds' });

      const yesdoc = await admin.get(path).set(SELECTED_COMPANY_HEADER, 'yesdoc');
      const figo = await admin.get(path).set(SELECTED_COMPANY_HEADER, 'figo');
      const none = await admin.get(path);

      expect(yesdoc.status).toBe(200);
      expect(JSON.stringify(yesdoc.body.data)).toMatch(/consultant|Leeds/);
      expect(figo.body).toEqual(yesdoc.body);
      expect(none.body).toEqual(yesdoc.body);
    }
  );
});

describe('one Candidate, fetched by id', () => {
  /** A Yes Doc Candidate with a Reference Form and a stored Document, opened by staff working in Figo. */
  const yesdocCandidateOpenedFromFigo = async () => {
    const candidate = await candidateIn('yesdoc', REFEREE);
    const staff = await staffIn('figo');
    await sendReferenceRequest(staff, candidate.id);
    await upload(staff, 'cv', { category: 'Form', candidateId: candidate.id });
    return { candidate, staff };
  };

  it("is returned with the Candidate's Company whatever Company is selected", async () => {
    const { candidate, staff } = await yesdocCandidateOpenedFromFigo();

    const res = await staff.get(`/api/candidates/${candidate.id}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ _id: candidate.id, company: 'yesdoc' });
  });

  it.each([
    ['documents', (id: string) => `/api/documents/candidate/${id}`],
    ['references', (id: string) => `/api/reference-forms/candidate/${id}`],
    ['trainings', (id: string) => `/api/candidates/${id}/trainings`],
    ['application form', (id: string) => `/api/candidates/application-form/${id}`],
    ['documents for review', (id: string) => `/api/candidate-documents/${id}`],
  ])('has their %s returned whatever Company is selected', async (_, pathFor) => {
    const { candidate, staff } = await yesdocCandidateOpenedFromFigo();

    const res = await staff.get(pathFor(candidate.id));

    expect(res.status).toBe(200);
    expect(res.body.data).toBeTruthy();
  });

  it("has their stored records returned carrying the Candidate's Company", async () => {
    const { candidate, staff } = await yesdocCandidateOpenedFromFigo();

    const documents = await staff.get(`/api/documents/candidate/${candidate.id}`);
    const references = await staff.get(`/api/reference-forms/candidate/${candidate.id}`);

    expect(documents.body.data).toEqual([expect.objectContaining({ documentName: 'cv', company: 'yesdoc' })]);
    expect(references.body.data.ref1).toMatchObject({ company: 'yesdoc' });
  });

  it.each([
    ['references', (id: string) => `/api/reference-forms/candidate/${id}`],
    ['documents for review', (id: string) => `/api/candidate-documents/${id}`],
  ])("has their %s returned with the Candidate's Company before anything is stored", async (_, pathFor) => {
    const candidate = await candidateIn('yesdoc');

    const res = await (await staffIn('figo')).get(pathFor(candidate.id));

    expect(res.status).toBe(200);
    expect(res.body.data.company).toBe('yesdoc');
  });
});

describe('a Candidate session', () => {
  it('sees its own notifications whatever Company header it sends', async () => {
    const candidate = await candidateIn('figo');
    const staff = await loginAs(Role.CONSULTANT);
    const about = { message: 'Forms submitted', company: 'figo' } as const;
    await notificationService.notifyUser(candidate.user._id.toString(), { title: 'Mine', ...about });
    await notificationService.notifyUser(staff.user._id.toString(), { title: 'Staff only', ...about });

    for (const header of [undefined, 'yesdoc', 'figo', 'acme']) {
      const list = candidate.agent.get('/api/notifications');
      const count = candidate.agent.get('/api/notifications/unread-count');
      if (header) [list, count].forEach((req) => req.set(SELECTED_COMPANY_HEADER, header));

      const [listRes, countRes] = await Promise.all([list, count]);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.items.map((item: { title: string }) => item.title)).toEqual(['Mine']);
      expect(countRes.body.data.unreadCount).toBe(1);
    }
  });

  it.each([
    ['/api/candidates/search?q=Okafor', 400],
    ['/api/candidates/application-form', 400],
    ['/api/reference-forms/submitted', 400],
    ['/api/candidate-documents/submitted', 403],
  ])('cannot list other Candidates through %s, whatever Company header it sends', async (path, status) => {
    await candidateIn('figo', { lastName: 'Okafor', applicationStatus: 'APPLICATION_FORM_SUBMITTED' });
    const candidate = await candidateIn('figo');

    for (const header of [undefined, 'yesdoc', 'figo']) {
      const req = candidate.agent.get(path);
      if (header) req.set(SELECTED_COMPANY_HEADER, header);
      const res = await req;

      expect(res.status).toBe(status);
      expect(res.body.data).toBeUndefined();
    }
  });
});
