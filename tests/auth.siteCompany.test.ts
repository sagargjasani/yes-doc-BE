import request from 'supertest';
import { COMPANY_KEYS, type CompanyKey } from '../src/config/companies';
import { Role } from '../src/models/User.model';
import { candidateIn, createAccount, staffIn, visitorOn } from './helpers/auth';
import { otherCompanyThan } from './helpers/companies';
import { emailsSent, tokenInLink } from './helpers/emails';
import { REFEREE, sendReferenceRequest } from './helpers/references';
import { getTestServer } from './helpers/server';

const LOGIN = '/api/auth/login';
const ME = '/api/auth/me';
const FORGOT_PASSWORD = '/api/auth/forgot-password';
const RESET_PASSWORD = '/api/auth/reset-password';

type Account = Awaited<ReturnType<typeof createAccount>>['user'];

/**
 * An account of `role` that uses `company`'s web address: a Candidate in that Company, or a staff
 * user, who use every Company's.
 */
const accountOf = (role: Role, company: CompanyKey, options: { email?: string } = {}) =>
  createAccount(role, {}, { ...options, ...(role === Role.CANDIDATE ? { candidateCompany: company } : {}) });

/** The token in the last password reset link emailed. */
const lastResetToken = () => tokenInLink((emailsSent('passwordReset').at(-1)!.props as { resetPath: string }).resetPath);

describe('the Site Company of a request', () => {
  it('rejects a request on a hostname that is no Company’s', async () => {
    const { email, password } = await createAccount(Role.CANDIDATE);

    const res = await request(getTestServer()).post(LOGIN).set('Host', 'api.unknown.test').send({ email, password });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('This address is not set up for any company');
  });

  it('logs a Candidate in on their own Company’s hostname', async () => {
    const { email, password } = await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const res = await visitorOn('figo').post(LOGIN).send({ email, password });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email, company: 'figo' });
  });

  it.each([
    ['in capitals', { Host: 'API.FIGO.TEST' }],
    ['with a port', { Host: 'api.figo.test:8443' }],
    ['forwarded by a proxy', { Host: 'internal.elasticbeanstalk.test', 'X-Forwarded-Host': 'api.figo.test' }],
  ])('recognises the hostname %s', async (_, headers) => {
    const { email, password } = await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const res = await request(getTestServer()).post(LOGIN).set(headers).send({ email, password });

    expect(res.status).toBe(200);
    expect(res.body.data.user.company).toBe('figo');
  });
});

describe.each(COMPANY_KEYS.map((company) => [company, otherCompanyThan(company)]))(
  'a %s Candidate logging in on %s’s hostname',
  (company, otherSite) => {
    it('gets the same response as a wrong password, revealing nothing', async () => {
      const { email, password } = await createAccount(Role.CANDIDATE, {}, { candidateCompany: company });
      const wrongPassword = await visitorOn(company).post(LOGIN).send({ email, password: 'not-their-password' });

      const res = await visitorOn(otherSite).post(LOGIN).send({ email, password });

      expect(res.status).toBe(401);
      expect(res.body).toEqual(wrongPassword.body);
      expect(res.body).toEqual({ status: 'fail', message: 'Invalid email or password' });
      expect(res.headers['set-cookie']).toBeUndefined();
    });
  }
);

describe('a person who is a Candidate in both Companies', () => {
  const email = 'amara.okafor@example.com';
  const passwords = { yesdoc: 'yesdoc-password', figo: 'figo-password' } satisfies Record<CompanyKey, string>;

  it.each(COMPANY_KEYS)('reaches their %s account on that Company’s hostname, with its password', async (site) => {
    const accounts = {
      yesdoc: await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'yesdoc', email, password: passwords.yesdoc }),
      figo: await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo', email, password: passwords.figo }),
    };
    const visitor = visitorOn(site);

    const res = await visitor.post(LOGIN).send({ email, password: passwords[site] });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ _id: accounts[site].user.id, company: site });
    expect((await visitor.get(ME)).body.data.user._id).toBe(accounts[site].user.id);
  });

  it.each(COMPANY_KEYS)('cannot use the other account’s password on %s’s hostname', async (site) => {
    await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'yesdoc', email, password: passwords.yesdoc });
    await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo', email, password: passwords.figo });

    const res = await visitorOn(site).post(LOGIN).send({ email, password: passwords[otherCompanyThan(site)] });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });
});

describe.each([Role.ADMIN, Role.CONSULTANT, Role.COMPLIANCE])('a %s logging in', (role) => {
  it.each(COMPANY_KEYS)('succeeds and stays logged in on %s’s hostname', async (site) => {
    const { email, password } = await createAccount(role);
    const visitor = visitorOn(site);

    const res = await visitor.post(LOGIN).send({ email, password });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email, role });
    expect((await visitor.get(ME)).body.data.user.email).toBe(email);
  });

  it('reaches the staff account, not a Figo Candidate with the same email, on the Figo hostname', async () => {
    const email = 'amara.okafor@example.com';
    const staff = await createAccount(role, {}, { email, password: 'staff-password' });
    await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo', email, password: 'candidate-password' });

    const res = await visitorOn('figo').post(LOGIN).send({ email, password: 'staff-password' });

    expect(res.status).toBe(200);
    expect(res.body.data.user._id).toBe(staff.user.id);
  });
});

describe('the session cookie', () => {
  /** Logs `email` in on `site`'s hostname and returns the session cookie the response sets. */
  const sessionCookieFrom = async (site: CompanyKey, email: string, password: string) => {
    const res = await visitorOn(site).post(LOGIN).send({ email, password });
    expect(res.status).toBe(200);
    return res.headers['set-cookie'][0];
  };

  /** A request on `site`'s hostname carrying `cookie`, as if a browser had sent it there. */
  const meOn = (site: CompanyKey, cookie: string) => visitorOn(site).get(ME).set('Cookie', cookie.split(';')[0]);

  it('is host-only, so the browser returns it to the hostname that set it and no other', async () => {
    const { email, password } = await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo' });

    const cookie = await sessionCookieFrom('figo', email, password);

    expect(cookie).toMatch(/^connect\.sid=/);
    expect(cookie).not.toMatch(/;\s*domain=/i);
  });

  it.each([
    ['a Yes Doc Candidate', Role.CANDIDATE, 'yesdoc', 'figo'],
    ['a Figo Candidate', Role.CANDIDATE, 'figo', 'yesdoc'],
  ] as const)('logged in as %s (%s) on %s’s hostname, does not log the visitor in on %s’s', async (_, role, site, otherSite) => {
    const { email, password } = await accountOf(role, site);
    const cookie = await sessionCookieFrom(site, email, password);

    const res = await meOn(otherSite, cookie);

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('You are not logged in. Please log in to get access.');
    expect((await meOn(site, cookie)).status).toBe(200);
  });

  it('keeps a person logged in to each of their accounts on its own hostname at once', async () => {
    const email = 'amara.okafor@example.com';
    const yesdoc = await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'yesdoc', email });
    const figo = await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo', email });
    const onYesdoc = visitorOn('yesdoc');
    const onFigo = visitorOn('figo');
    await onYesdoc.post(LOGIN).send({ email, password: yesdoc.password }).expect(200);
    await onFigo.post(LOGIN).send({ email, password: figo.password }).expect(200);

    await onFigo.post('/api/auth/logout').expect(200);

    expect((await onYesdoc.get(ME)).body.data.user._id).toBe(yesdoc.user.id);
    expect((await onFigo.get(ME)).status).toBe(401);
  });
});

describe('forgot password', () => {
  const email = 'amara.okafor@example.com';
  const NO_ACCOUNT_MESSAGE = 'If a user with that email exists, a password reset link has been sent.';

  it.each(COMPANY_KEYS)('on %s’s hostname resets only that Company’s account for the email', async (site) => {
    const accounts = {
      yesdoc: await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'yesdoc', email, password: 'yesdoc-password' }),
      figo: await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo', email, password: 'figo-password' }),
    };
    const otherSite = otherCompanyThan(site);

    const res = await visitorOn(site).post(FORGOT_PASSWORD).send({ email });

    expect(res.body).toEqual({ status: 'success', message: NO_ACCOUNT_MESSAGE });
    expect(emailsSent()).toEqual([{ template: 'passwordReset', to: email, company: site, props: expect.anything() }]);
    await visitorOn(site).post(RESET_PASSWORD).send({ token: lastResetToken(), password: 'new-password' }).expect(200);
    await visitorOn(site).post(LOGIN).send({ email, password: 'new-password' }).expect(200);
    await visitorOn(otherSite).post(LOGIN).send({ email, password: 'new-password' }).expect(401);
    await visitorOn(otherSite).post(LOGIN).send({ email, password: accounts[otherSite].password }).expect(200);
  });

  it.each([
    ['a Yes Doc Candidate', Role.CANDIDATE, 'figo', 'yesdoc'],
    ['a Figo Candidate', Role.CANDIDATE, 'yesdoc', 'figo'],
  ] as const)('for %s (%s) on %s’s hostname sends nothing and says no more than for an unknown email', async (_, role, otherSite, ownSite) => {
    await accountOf(role, ownSite, { email });
    const unknownEmail = await visitorOn(otherSite).post(FORGOT_PASSWORD).send({ email: 'nobody@example.com' });

    const res = await visitorOn(otherSite).post(FORGOT_PASSWORD).send({ email });

    expect(res.status).toBe(unknownEmail.status);
    expect(res.body).toEqual(unknownEmail.body);
    expect(emailsSent()).toEqual([]);
  });

  it.each(COMPANY_KEYS)('for staff on %s’s hostname sends a Yes Doc reset link that works on either', async (site) => {
    await createAccount(Role.CONSULTANT, {}, { email });

    await visitorOn(site).post(FORGOT_PASSWORD).send({ email }).expect(200);

    expect(emailsSent()).toEqual([{ template: 'passwordReset', to: email, company: 'yesdoc', props: expect.anything() }]);
    await visitorOn('yesdoc').post(RESET_PASSWORD).send({ token: lastResetToken(), password: 'new-password' }).expect(200);
    for (const loginSite of COMPANY_KEYS) {
      await visitorOn(loginSite).post(LOGIN).send({ email, password: 'new-password' }).expect(200);
    }
  });
});

describe('a password link', () => {
  /** Staff send `user` an invitation to set their password; returns the token in its link. */
  const setPasswordToken = async (user: Account) => {
    const staff = await staffIn('yesdoc');
    const res =
      user.role === Role.CANDIDATE
        ? await staff.post('/api/candidates/send-registration-link').send({ userId: user.id })
        : await staff.post(`/api/users/${user.id}/resend-invitation`);
    expect(res.status).toBe(200);
    return tokenInLink((emailsSent().at(-1)!.props as { setPasswordPath: string }).setPasswordPath);
  };

  /** `user` asks for a password reset on their own web address; returns the token in its link. */
  const resetPasswordToken = async (user: Account, site: CompanyKey) => {
    await visitorOn(site).post(FORGOT_PASSWORD).send({ email: user.email }).expect(200);
    return lastResetToken();
  };

  describe.each([
    ['a Yes Doc Candidate', Role.CANDIDATE, 'yesdoc'],
    ['a Figo Candidate', Role.CANDIDATE, 'figo'],
    ['staff', Role.COMPLIANCE, 'yesdoc'],
  ] as const)('for %s (%s)', (_, role, company) => {
    const account = async () => (await accountOf(role, company)).user;

    it.each([
      ['set-password', (user: Account) => setPasswordToken(user)],
      ['reset-password', (user: Account) => resetPasswordToken(user, company)],
    ])(`%s link names the account’s Company, ${company}, on either hostname`, async (__, tokenFor) => {
      const token = await tokenFor(await account());

      for (const site of COMPANY_KEYS) {
        const res = await visitorOn(site).get(`${RESET_PASSWORD}/${token}`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: 'success', data: { company } });
      }
    });

    it(`still works on ${company}’s hostname after being opened on the other`, async () => {
      const user = await account();
      const token = await setPasswordToken(user);
      await visitorOn(otherCompanyThan(company)).get(`${RESET_PASSWORD}/${token}`).expect(200);

      const res = await visitorOn(company).post(RESET_PASSWORD).send({ token, password: 'new-password' });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ company });
      await visitorOn(company).post(LOGIN).send({ email: user.email, password: 'new-password' }).expect(200);
    });
  });

  it('is turned away once used, like any invalid link', async () => {
    const { user } = await createAccount(Role.CANDIDATE, {}, { candidateCompany: 'figo' });
    const token = await resetPasswordToken(user, 'figo');
    await visitorOn('figo').post(RESET_PASSWORD).send({ token, password: 'new-password' }).expect(200);

    const res = await visitorOn('figo').get(`${RESET_PASSWORD}/${token}`);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Token is invalid or has expired');
  });
});

describe.each(COMPANY_KEYS)('the public Reference Form of a %s Candidate', (company) => {
  it('names the Candidate’s Company on either hostname', async () => {
    const { id } = await candidateIn(company, REFEREE);
    const { token } = await sendReferenceRequest(await staffIn('yesdoc'), id);

    for (const site of COMPANY_KEYS) {
      const res = await visitorOn(site).get(`/api/reference-forms/public/${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.company).toBe(company);
    }
  });
});

describe('a browser request from another origin', () => {
  const preflight = (site: CompanyKey, origin: string) =>
    visitorOn(site)
      .options(LOGIN)
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

  it.each([
    ['yesdoc', 'https://app.yesdoc.test'],
    ['figo', 'https://app.figo.test'],
  ] as const)('is accepted with credentials from %s’s web address', async (company, webAddress) => {
    const res = await preflight(company, webAddress);

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(webAddress);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it.each(['https://app.unknown.test', 'http://app.figo.test', 'https://app.figo.test.evil.example'])(
    'is not accepted from %s',
    async (origin) => {
      const res = await preflight('figo', origin);

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  );
});
