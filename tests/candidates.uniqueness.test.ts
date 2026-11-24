import UserModel, { Role } from '../src/models/User.model';
import CandidateProfileModel from '../src/models/CandidateProfile.model';
import { CompanyKey } from '../src/config/companies';
import { loginAs, randomMobile } from './helpers/auth';

const ADD_CANDIDATE = '/api/candidates/add-candidate';
const USERS = '/api/users';

const staffIn = async (company: CompanyKey) => (await loginAs(Role.ADMIN, {}, { selectedCompany: company })).agent;

/** A person's contact details, unique per call. */
const newContact = () => ({
  email: `amara-${Math.random().toString(36).slice(2, 10)}@example.com`,
  mobile: randomMobile(),
});

/** What the add Candidate form sends for the person with `contact`. */
const candidateForm = async (contact: { email: string; mobile: string }) => {
  const { user: consultant } = await loginAs(Role.CONSULTANT);
  return {
    firstName: 'Amara',
    lastName: 'Okafor',
    ...contact,
    consultant: consultant._id.toString(),
    appliedFor: 'Healthcare Assistant',
    location: 'Leeds',
  };
};

/** What the admin's create user form sends for a staff user with `contact`. */
const staffForm = (contact: { email: string; mobile: string }) => ({
  firstName: 'Priya',
  lastName: 'Shah',
  ...contact,
  role: Role.CONSULTANT,
});

describe('one person in both Companies', () => {
  it('can be added once under Yes Doc and once under Figo, as two separate Candidates', async () => {
    const contact = newContact();

    const inYesDoc = await (await staffIn('yesdoc')).post(ADD_CANDIDATE).send(await candidateForm(contact));
    const inFigo = await (await staffIn('figo')).post(ADD_CANDIDATE).send(await candidateForm(contact));

    expect(inYesDoc.status).toBe(201);
    expect(inFigo.status).toBe(201);
    expect(inYesDoc.body.data).toMatchObject({ ...contact, company: 'yesdoc' });
    expect(inFigo.body.data).toMatchObject({ ...contact, company: 'figo' });
    expect(inFigo.body.data._id).not.toBe(inYesDoc.body.data._id);
    expect(inFigo.body.data.user).not.toBe(inYesDoc.body.data.user);
  });

  it('gives staff no hint that the person is a Candidate in the other Company', async () => {
    const contact = newContact();
    await (await staffIn('yesdoc')).post(ADD_CANDIDATE).send(await candidateForm(contact));
    const figoStaff = await staffIn('figo');

    const firstTimeAnywhere = await figoStaff.post(ADD_CANDIDATE).send(await candidateForm(newContact()));
    const alreadyInYesDoc = await figoStaff.post(ADD_CANDIDATE).send(await candidateForm(contact));

    expect(alreadyInYesDoc.status).toBe(201);
    expect(Object.keys(alreadyInYesDoc.body)).toEqual(Object.keys(firstTimeAnywhere.body));
    expect(JSON.stringify(alreadyInYesDoc.body)).not.toMatch(/yes ?doc/i);
  });
});

describe('within one Company', () => {
  it.each([
    ['yesdoc', 'Yes Doc'],
    ['figo', 'Figo'],
  ] as const)('rejects a second Candidate with the same email (%s), and creates nothing', async (company, name) => {
    const staff = await staffIn(company);
    const first = newContact();
    await staff.post(ADD_CANDIDATE).send(await candidateForm(first));

    const res = await staff.post(ADD_CANDIDATE).send(await candidateForm({ ...newContact(), email: first.email }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(`A Candidate in ${name} already has this email address`);
    expect(await UserModel.countDocuments({ email: first.email })).toBe(1);
    expect(await CandidateProfileModel.countDocuments({ email: first.email })).toBe(1);
  });

  it.each([
    ['yesdoc', 'Yes Doc'],
    ['figo', 'Figo'],
  ] as const)('rejects a second Candidate with the same mobile (%s), and creates nothing', async (company, name) => {
    const staff = await staffIn(company);
    const first = newContact();
    await staff.post(ADD_CANDIDATE).send(await candidateForm(first));

    const res = await staff.post(ADD_CANDIDATE).send(await candidateForm({ ...newContact(), mobile: first.mobile }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(`A Candidate in ${name} already has this mobile number`);
    expect(await UserModel.countDocuments({ mobile: first.mobile })).toBe(1);
    expect(await CandidateProfileModel.countDocuments({ mobile: first.mobile })).toBe(1);
  });
});

describe('staff and Candidates', () => {
  it.each(['yesdoc', 'figo'] as const)(
    'cannot share an email: a Candidate with a staff email is rejected (%s), and nothing is created',
    async (company) => {
      const { user: staffUser } = await loginAs(Role.COMPLIANCE);

      const res = await (await staffIn(company))
        .post(ADD_CANDIDATE)
        .send(await candidateForm({ ...newContact(), email: staffUser.email }));

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('This email address belongs to a staff user');
      expect(await UserModel.countDocuments({ email: staffUser.email })).toBe(1);
      expect(await CandidateProfileModel.countDocuments({ email: staffUser.email })).toBe(0);
    }
  );

  it.each(['yesdoc', 'figo'] as const)(
    "cannot share an email: a staff user with a Candidate's email (%s) is rejected, and nothing is created",
    async (company) => {
      const contact = newContact();
      await (await staffIn(company)).post(ADD_CANDIDATE).send(await candidateForm(contact));

      const res = await (await staffIn('yesdoc')).post(USERS).send(staffForm({ ...newContact(), email: contact.email }));

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('This email address belongs to a Candidate');
      expect(await UserModel.countDocuments({ email: contact.email })).toBe(1);
    }
  );
});

describe('two staff users', () => {
  it('cannot share an email', async () => {
    const { user: existing } = await loginAs(Role.CONSULTANT);

    const res = await (await staffIn('yesdoc')).post(USERS).send(staffForm({ ...newContact(), email: existing.email }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('A user with this email address already exists');
    expect(await UserModel.countDocuments({ email: existing.email })).toBe(1);
  });

  it('cannot share a mobile', async () => {
    const { user: existing } = await loginAs(Role.CONSULTANT);

    const res = await (await staffIn('figo')).post(USERS).send(staffForm({ ...newContact(), mobile: existing.mobile }));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('A user with this mobile number already exists');
    expect(await UserModel.countDocuments({ mobile: existing.mobile })).toBe(1);
  });
});

describe("staff editing a Candidate's email or mobile", () => {
  const candidateIn = (company: CompanyKey) => loginAs(Role.CANDIDATE, {}, { candidateCompany: company });

  it('can save the form with the Candidate’s own email and mobile unchanged', async () => {
    const { profile, user } = await candidateIn('figo');

    const res = await (await staffIn('figo'))
      .put(`/api/candidates/${profile!._id}`)
      .send({ email: user.email, mobile: user.mobile, location: 'York' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ email: user.email, mobile: user.mobile, location: 'York' });
  });

  it('can use an email and mobile that belong to a Candidate in the other Company', async () => {
    const { profile } = await candidateIn('figo');
    const { user: inYesDoc } = await candidateIn('yesdoc');

    const res = await (await staffIn('figo'))
      .put(`/api/candidates/${profile!._id}`)
      .send({ email: inYesDoc.email, mobile: inYesDoc.mobile });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ email: inYesDoc.email, mobile: inYesDoc.mobile, company: 'figo' });
  });

  it.each([
    ['email', 'A Candidate in Figo already has this email address'],
    ['mobile', 'A Candidate in Figo already has this mobile number'],
  ] as const)('cannot use the %s of another Candidate in the same Company', async (field, message) => {
    const { profile, user } = await candidateIn('figo');
    const { user: other } = await candidateIn('figo');

    const res = await (await staffIn('figo')).put(`/api/candidates/${profile!._id}`).send({ [field]: other[field] });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
    const page = await (await staffIn('figo')).get(`/api/candidates/${profile!._id}`);
    expect(page.body.data[field]).toBe(user[field]);
  });

  it("cannot use a staff user's email, however it is cased", async () => {
    const { profile, user } = await candidateIn('yesdoc');
    const { user: staffUser } = await loginAs(Role.CONSULTANT);

    const res = await (await staffIn('yesdoc'))
      .put(`/api/candidates/${profile!._id}`)
      .send({ email: ` ${staffUser.email.toUpperCase()} ` });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('This email address belongs to a staff user');
    expect(await UserModel.findById(user._id)).toMatchObject({ email: user.email });
    const page = await (await staffIn('yesdoc')).get(`/api/candidates/${profile!._id}`);
    expect(page.body.data.email).toBe(user.email);
  });
});

describe('editing an account', () => {
  it('lets a Candidate take an email and mobile used by a Candidate in the other Company', async () => {
    const { agent } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'figo' });
    const { user: inYesDoc } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'yesdoc' });

    const res = await agent.patch('/api/auth/profile').send({ email: inYesDoc.email, mobile: inYesDoc.mobile });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email: inYesDoc.email, mobile: inYesDoc.mobile, company: 'figo' });
  });

  it("does not let a Candidate take a staff user's email", async () => {
    const { agent, user } = await loginAs(Role.CANDIDATE);
    const { user: staffUser } = await loginAs(Role.CONSULTANT);

    const res = await agent.patch('/api/auth/profile').send({ email: staffUser.email });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('This email address belongs to a staff user');
    expect(await UserModel.findById(user._id)).toMatchObject({ email: user.email });
  });

  it("does not let a staff user take a Candidate's email", async () => {
    const { user: staffUser } = await loginAs(Role.CONSULTANT);
    const { user: candidate } = await loginAs(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const res = await (await staffIn('yesdoc')).patch(`${USERS}/${staffUser._id}`).send({ email: candidate.email });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('This email address belongs to a Candidate');
    expect(await UserModel.findById(staffUser._id)).toMatchObject({ email: staffUser.email });
  });

  it('lets staff save their own account with its email and mobile unchanged', async () => {
    const { agent, user } = await loginAs(Role.COMPLIANCE);

    const res = await agent.patch('/api/auth/profile').send({ email: user.email, mobile: user.mobile, firstName: 'Priya' });

    expect(res.status).toBe(200);
  });

  it("lets an admin save a staff user's account with its email and mobile unchanged", async () => {
    const { user } = await loginAs(Role.COMPLIANCE);

    const res = await (await staffIn('yesdoc'))
      .patch(`${USERS}/${user._id}`)
      .send({ email: user.email, mobile: user.mobile, firstName: 'Priya' });

    expect(res.status).toBe(200);
  });
});
