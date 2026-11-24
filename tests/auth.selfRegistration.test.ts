import request from 'supertest';
import { Role } from '../src/models/User.model';
import { loginAs } from './helpers/auth';
import { getTestServer } from './helpers/server';

const REGISTER = '/api/auth/register';

/** What the removed endpoint used to accept to create a Candidate account and profile. */
const selfRegistration = {
  firstName: 'Amara',
  lastName: 'Okafor',
  email: 'amara.okafor@example.com',
  mobile: '07123456789',
  password: 'Password123!',
  role: Role.CANDIDATE,
};

describe('self-registration', () => {
  it('is not found for a visitor with no session', async () => {
    const res = await request(getTestServer()).post(REGISTER).send(selfRegistration);

    expect(res.status).toBe(404);
  });

  it.each([Role.CANDIDATE, Role.CONSULTANT, Role.COMPLIANCE, Role.ADMIN])(
    'is not found for a logged-in %s',
    async (role) => {
      const { agent } = await loginAs(role);

      const res = await agent.post(REGISTER).send(selfRegistration);

      expect(res.status).toBe(404);
    }
  );

  // The removed endpoint wrote in a transaction, which the standalone in-memory test DB can't host,
  // so this one only tells a restored endpoint apart on a replica set. The 404s above catch it here.
  it('leaves no account to log in with and no Candidate for staff to find', async () => {
    const staff = (await loginAs(Role.ADMIN)).agent;

    await staff.post(REGISTER).send(selfRegistration);

    const login = await request(getTestServer())
      .post('/api/auth/login')
      .send({ email: selfRegistration.email, password: selfRegistration.password });
    expect(login.status).toBe(401);

    const search = await staff.get('/api/candidates/search').query({ q: selfRegistration.email });
    expect(search.status).toBe(200);
    expect(search.body.data).toEqual([]);
  });
});
