import { Role } from '../src/models/User.model';
import UserModel from '../src/models/User.model';
import { loginAs } from './helpers/auth';

const ADD_CANDIDATE = '/api/candidates/add-candidate';

/** What the add Candidate form sends; unique per call so several can be added in one test. */
const newCandidate = async () => {
  const { user: consultant } = await loginAs(Role.CONSULTANT);
  const suffix = Math.random().toString(36).slice(2, 10);
  return {
    firstName: 'Amara',
    lastName: 'Okafor',
    email: `amara-${suffix}@example.com`,
    mobile: `07${Math.floor(Math.random() * 1e9).toString().padStart(9, '0')}`,
    consultant: consultant._id.toString(),
    appliedFor: 'Healthcare Assistant',
    location: 'Leeds',
  };
};

describe('adding a Candidate', () => {
  it.each(['yesdoc', 'figo'] as const)(
    'adds them to the Selected Company (%s) and returns their profile',
    async (company) => {
      const staff = (await loginAs(Role.ADMIN, {}, { company })).agent;
      const candidate = await newCandidate();

      const res = await staff.post(ADD_CANDIDATE).send(candidate);

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ email: candidate.email, company });

      const page = await staff.get(`/api/candidates/${res.body.data._id}`);
      expect(page.status).toBe(200);
      expect(page.body.data).toMatchObject({ email: candidate.email, company });

      const account = await UserModel.findById(res.body.data.user);
      expect(account).toMatchObject({ email: candidate.email, role: Role.CANDIDATE, company });
    }
  );
});
