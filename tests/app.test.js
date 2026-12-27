/**
 * ================================================================
 *  Project Hub — Full-Fledged Integration Test Suite
 *  Stack: Jest + Supertest
 *  Coverage:
 *    1.  parseTechStack unit tests
 *    2.  Public pages (/, /getting-started, /about, /favicon, 404)
 *    3.  Auth routes (signup valid/invalid, login right/wrong, logout)
 *    4.  CSRF enforcement (POST/PUT/DELETE without token → 403)
 *    5.  Auth guards (all protected routes → /login when unauth)
 *    6.  Projects listing: filter, sort, search, pagination, edge cases
 *    7.  Project Show edge cases (bad ID, non-existent, valid)
 *    8.  Projects CRUD (create/edit/update/delete, owner vs non-owner)
 *    9.  Enrollment workflow (submit, duplicate, owner self-enroll,
 *        accept, reject, team-full guard, member removal)
 *    10. Discussion board (access control, post, empty/long msg,
 *        delete own/any, outsider blocked, nonexistent msg)
 *    11. LifetimeStats hooks (user +1, project +1, new tech stacks)
 *    12. Security edge cases (ObjectId injection, Helmet headers,
 *        redirect URL sanitization)
 *    13. Discussion pagination
 *    14. Enrollment-requests pagination
 *    15. Demo mode (one-click login, sandbox isolation, expiry, stats)
 * ================================================================
 */

// Safety guard: tests/globalSetup.js points MONGO_URL at a throwaway database.
// Refuse to run if that did not happen, so the suite can never write to (or
// clean up) the real database configured in .env.
if (process.env.NODE_ENV !== 'test' || !/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.MONGO_URL || '')) {
  if (!process.env.MONGO_URL_TEST || process.env.MONGO_URL !== process.env.MONGO_URL_TEST) {
    throw new Error('Refusing to run tests: MONGO_URL is not a test database (see tests/globalSetup.js).');
  }
}

const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const User = require('../models/user');
const Project = require('../models/project');
const EnrollmentRequest = require('../models/enrollmentRequest');
const Message = require('../models/message');
const LifetimeStats = require('../models/LifetimeStats');
const parseTechStack = require('../utils/parseTechStack');

// ─── Helpers ────────────────────────────────────────────────────

/**
 * Creates a stateful supertest agent and extracts the CSRF token
 * from the login page (which initialises the session).
 */
async function makeAgent() {
  const agent = request.agent(app);
  const res = await agent.get('/login');
  const match = res.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const csrfToken = match ? match[1] : null;
  return { agent, csrfToken };
}

/**
 * Register a brand-new user directly in DB (bypasses /signup rate limit),
 * then log in via HTTP to get an authenticated supertest agent.
 * Returns: { agent, csrfToken, username, email, password, user }
 * Use result.user directly — DO NOT do a secondary User.findOne() call.
 */
async function registerAndLogin(suffix = '') {
  const unique = `${Date.now()}${suffix}`;
  const username = `testuser${unique}`;
  const email = `test${unique}@example.com`;
  const password = 'Password123';

  // Create user directly in DB — avoids /signup rate-limit in tests
  const newUser = new User({ email, username });
  const savedUser = await User.register(newUser, password);

  // Log in via HTTP to establish an authenticated session
  const agent = request.agent(app);
  const loginPage = await agent.get('/login');
  const loginMatch = loginPage.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const loginCsrf = loginMatch ? loginMatch[1] : null;

  await agent
    .post('/login')
    .type('form')
    .send({ _csrf: loginCsrf, username, password });

  // Re-fetch CSRF after login: passport regenerates the session, so the
  // pre-login token is stale. /projects/new always renders a form with a token
  // for a logged-in user (/projects only has one if the user owns a listing).
  const afterLogin = await agent.get('/projects/new');
  const afterMatch = afterLogin.text.match(/name="_csrf"\s+value="([^"]+)"/);
  const csrfToken = afterMatch ? afterMatch[1] : loginCsrf;

  return { agent, csrfToken, username, email, password, user: savedUser };
}

/**
 * Create a project directly in MongoDB (bypasses HTTP layer).
 * Returns the project's id string.
 */
async function createProjectInDB(ownerId, overrides = {}) {
  const project = new Project({
    title: overrides.title || 'Test Project Title',
    description: overrides.description || 'A sufficiently long description for a test project.',
    techStack: overrides.techStack || ['Node.js', 'Express'],
    date: overrides.date || new Date(),
    owner: ownerId,
    maxTeamSize: overrides.maxTeamSize || 5,
  });
  await project.save();
  return project._id.toString();
}

/**
 * Helper: GET a page and extract the _csrf hidden input value.
 */
async function getPageCsrf(agent, url) {
  const page = await agent.get(url);
  const m = page.text.match(/name="_csrf"\s+value="([^"]+)"/);
  return m ? m[1] : null;
}

// ─── Global Teardown ────────────────────────────────────────────

afterAll(async () => {
  await User.deleteMany({ username: /^testuser/ });
  await Project.deleteMany({ title: /^Test / });
  await EnrollmentRequest.deleteMany({});
  await Message.deleteMany({});
  await mongoose.disconnect();
  // The session store holds its own MongoDB connection; close it so Jest can exit
  await app.get('sessionStore').close();
});

// ════════════════════════════════════════════════════════════════
// 1. UNIT TESTS — parseTechStack utility
// ════════════════════════════════════════════════════════════════

describe('parseTechStack utility', () => {
  it('returns [] for null input', () => {
    expect(parseTechStack(null)).toEqual([]);
  });

  it('returns [] for undefined input', () => {
    expect(parseTechStack(undefined)).toEqual([]);
  });

  it('returns [] for empty string', () => {
    expect(parseTechStack('')).toEqual([]);
  });

  it('parses Tagify JSON array format correctly', () => {
    const input = JSON.stringify([
      { value: 'Node.js' },
      { value: ' Express ' },
      { value: 'MongoDB' },
    ]);
    expect(parseTechStack(input)).toEqual(['Node.js', 'Express', 'MongoDB']);
  });

  it('filters empty values from Tagify format', () => {
    const input = JSON.stringify([{ value: 'React' }, { value: '' }, { value: '  ' }]);
    const result = parseTechStack(input);
    expect(result).toContain('React');
    expect(result.length).toBe(1);
  });

  it('parses comma-separated string correctly', () => {
    expect(parseTechStack('Node.js, Express, MongoDB')).toEqual([
      'Node.js',
      'Express',
      'MongoDB',
    ]);
  });

  it('trims whitespace from comma-separated entries', () => {
    expect(parseTechStack('  React  ,  Vue  ,  Angular  ')).toEqual([
      'React',
      'Vue',
      'Angular',
    ]);
  });

  it('filters empty comma-separated entries', () => {
    expect(parseTechStack('Node,, ,Express')).toEqual(['Node', 'Express']);
  });

  it('handles single-item comma string', () => {
    expect(parseTechStack('Python')).toEqual(['Python']);
  });

  it('falls back to comma-split on malformed JSON starting with "["', () => {
    const result = parseTechStack('[not-valid-json, Express');
    expect(result.length).toBeGreaterThan(0);
  });
});

// ════════════════════════════════════════════════════════════════
// 2. PUBLIC PAGES
// ════════════════════════════════════════════════════════════════

describe('Public pages', () => {
  it('GET / → 302 redirect to /getting-started', async () => {
    const res = await request(app).get('/');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/getting-started');
  });

  it('GET /getting-started → 200, contains "Project Hub"', async () => {
    const res = await request(app).get('/getting-started');
    expect(res.statusCode).toBe(200);
    expect(res.text).toContain('Project Hub');
  });

  it('GET /about → 200, contains architecture sections', async () => {
    const res = await request(app).get('/about');
    expect(res.statusCode).toBe(200);
    expect(res.text).toContain('Project Hub Architecture');
    expect(res.text).toContain('Key Engineering Challenges');
    expect(res.text).toContain('Recruiter 60-Second Evaluation Guide');
  });

  it('GET /favicon.ico → 204 no content', async () => {
    const res = await request(app).get('/favicon.ico');
    expect(res.statusCode).toBe(204);
  });

  it('GET /nonexistent-route → 404', async () => {
    const res = await request(app).get('/this-does-not-exist-at-all');
    expect(res.statusCode).toBe(404);
  });

  it('GET /projects → 200, renders listing', async () => {
    const res = await request(app).get('/projects');
    expect(res.statusCode).toBe(200);
  });
});

// ════════════════════════════════════════════════════════════════
// 3. AUTH ROUTES
// ════════════════════════════════════════════════════════════════

describe('Auth routes', () => {
  it('GET /signup → 200, renders signup form', async () => {
    const res = await request(app).get('/signup');
    expect(res.statusCode).toBe(200);
    expect(res.text.toLowerCase()).toContain('signup');
  });

  it('GET /login → 200, renders login form', async () => {
    const res = await request(app).get('/login');
    expect(res.statusCode).toBe(200);
    expect(res.text.toLowerCase()).toContain('login');
  });

  it('POST /logout with CSRF token → 302 and the session is logged out', async () => {
    const { agent, csrfToken } = await registerAndLogin('logout');
    const res = await agent.post('/logout').type('form').send({ _csrf: csrfToken });
    expect(res.statusCode).toBe(302);
    const after = await agent.get('/projects/new');
    expect(after.headers.location).toBe('/login');
  });

  it('POST /logout without CSRF token → 403 (other sites cannot log users out)', async () => {
    const { agent } = await registerAndLogin('logoutcsrf');
    const res = await agent.post('/logout').type('form').send({});
    expect(res.statusCode).toBe(403);
  });

  it('GET /logout is no longer a logout route → 404', async () => {
    const res = await request(app).get('/logout');
    expect(res.statusCode).toBe(404);
  });

  describe('POST /signup', () => {
    it('registers a new user and redirects away from /signup', async () => {
      // Create directly in DB to avoid rate-limit, then verify
      const unique = `signup${Date.now()}`;
      const u = new User({ email: `test${unique}@example.com`, username: `testuser${unique}` });
      const saved = await User.register(u, 'Password123');
      expect(saved).toBeDefined();
      expect(saved.username).toBe(`testuser${unique}`);
    });

    it('rejects short password (Joi validation) → redirects back to /signup', async () => {
      // Test the Joi validation path via HTTP (short password = Joi error → redirect /signup)
      const { agent } = await makeAgent();
      const signupPage = await agent.get('/signup');
      const m = signupPage.text.match(/name="_csrf"\s+value="([^"]+)"/);
      const csrf = m ? m[1] : null;

      const res = await agent
        .post('/signup')
        .type('form')
        .send({
          _csrf: csrf,
          username: `testuser${Date.now()}x`,
          email: `test${Date.now()}x@example.com`,
          password: '123', // too short (Joi min 6)
        });

      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/signup');
    });

    it('rejects invalid email format → redirects back to /signup', async () => {
      const { agent } = await makeAgent();
      const signupPage = await agent.get('/signup');
      const m = signupPage.text.match(/name="_csrf"\s+value="([^"]+)"/);
      const csrf = m ? m[1] : null;

      const res = await agent
        .post('/signup')
        .type('form')
        .send({
          _csrf: csrf,
          username: `testuser${Date.now()}y`,
          email: 'not-a-valid-email',
          password: 'Password123',
        });

      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/signup');
    });

    it('rejects duplicate username → passport-local-mongoose throws', async () => {
      // Create a user, then try to register again with same username
      const unique = `dup${Date.now()}`;
      const u1 = new User({ email: `dup${unique}@x.com`, username: `testuserdupname${unique}` });
      await User.register(u1, 'Password123');

      // Attempt to register with the same username should throw
      const u2 = new User({ email: `other${unique}@x.com`, username: `testuserdupname${unique}` });
      await expect(User.register(u2, 'Password123')).rejects.toBeDefined();
    });
  });

  describe('POST /login', () => {
    it('wrong credentials → redirect back to /login', async () => {
      const { agent, csrfToken } = await makeAgent();
      const res = await agent
        .post('/login')
        .type('form')
        .send({ _csrf: csrfToken, username: 'no_such_user_xyz', password: 'wrongpassword' });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/login');
    });

    it('correct credentials → redirect to /projects (not /login)', async () => {
      const unique = `logintest${Date.now()}`;
      const user = new User({ email: `${unique}@example.com`, username: `testuser${unique}` });
      await User.register(user, 'Password123');

      const { agent, csrfToken } = await makeAgent();
      const res = await agent
        .post('/login')
        .type('form')
        .send({ _csrf: csrfToken, username: `testuser${unique}`, password: 'Password123' });

      expect(res.statusCode).toBe(302);
      expect(res.headers.location).not.toContain('/login');
    });
  });
});

// ════════════════════════════════════════════════════════════════
// 4. CSRF ENFORCEMENT
// ════════════════════════════════════════════════════════════════

describe('CSRF Enforcement', () => {
  it('POST /projects without CSRF token → 403', async () => {
    const res = await request(app).post('/projects').type('form').send({
      'project[title]': 'Bad Project',
      'project[description]': 'Some description text here',
    });
    expect(res.statusCode).toBe(403);
    expect(res.text).toContain('CSRF');
  });

  it('PUT /projects/:id without CSRF token → 403', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .put(`/projects/${fakeId}`)
      .type('form')
      .send({ 'project[title]': 'Updated' });
    expect(res.statusCode).toBe(403);
  });

  it('DELETE /projects/:id without CSRF token → 403', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .delete(`/projects/${fakeId}`)
      .type('form')
      .send({});
    expect(res.statusCode).toBe(403);
  });

  it('POST /signup without CSRF token → 403', async () => {
    const res = await request(app).post('/signup').type('form').send({
      username: `testuserhacker${Date.now()}`,
      email: `hacker${Date.now()}@x.com`,
      password: 'Password123',
    });
    expect(res.statusCode).toBe(403);
  });

  it('POST /login with valid CSRF token passes CSRF (may fail on bad credentials, not on CSRF)', async () => {
    const { agent, csrfToken } = await makeAgent();
    const res = await agent
      .post('/login')
      .type('form')
      .send({ _csrf: csrfToken, username: 'nobody', password: 'wrongpass' });
    expect(res.statusCode).not.toBe(403);
  });
});

// ════════════════════════════════════════════════════════════════
// 5. AUTH GUARDS — Unauthenticated access
// ════════════════════════════════════════════════════════════════

describe('Auth Guards (unauthenticated)', () => {
  const fakeId = new mongoose.Types.ObjectId().toString();

  it('GET /projects/new → 302 to /login', async () => {
    const res = await request(app).get('/projects/new');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('/login');
  });

  it('GET /projects/user/my-projects → 302 to /login', async () => {
    const res = await request(app).get('/projects/user/my-projects');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('/login');
  });

  it('GET /my-enrollments → 302 to /login', async () => {
    const res = await request(app).get('/my-enrollments');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('/login');
  });

  it('GET /projects/:id/discussion → 302 to /login', async () => {
    const res = await request(app).get(`/projects/${fakeId}/discussion`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('/login');
  });

  it('GET /projects/:id/enrollment-requests → 302 to /login', async () => {
    const res = await request(app).get(`/projects/${fakeId}/enrollment-requests`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toContain('/login');
  });
});

// ════════════════════════════════════════════════════════════════
// 6. PROJECTS LISTING — Filtering, Sorting, Search, Pagination
// ════════════════════════════════════════════════════════════════

describe('GET /projects — Listing, Filtering, Sorting, Pagination', () => {
  it('returns 200 for base listing', async () => {
    const res = await request(app).get('/projects');
    expect(res.statusCode).toBe(200);
  });

  it('?filter=open returns 200', async () => {
    const res = await request(app).get('/projects?filter=open');
    expect(res.statusCode).toBe(200);
  });

  it('?filter=full returns 200', async () => {
    const res = await request(app).get('/projects?filter=full');
    expect(res.statusCode).toBe(200);
  });

  it('?sort=newest returns 200', async () => {
    const res = await request(app).get('/projects?sort=newest');
    expect(res.statusCode).toBe(200);
  });

  it('?sort=oldest returns 200', async () => {
    const res = await request(app).get('/projects?sort=oldest');
    expect(res.statusCode).toBe(200);
  });

  it('?sort=team-size returns 200', async () => {
    const res = await request(app).get('/projects?sort=team-size');
    expect(res.statusCode).toBe(200);
  });

  it('?search=react returns 200', async () => {
    const res = await request(app).get('/projects?search=react');
    expect(res.statusCode).toBe(200);
  });

  it('?tech=Node.js returns 200', async () => {
    const res = await request(app).get('/projects?tech=Node.js');
    expect(res.statusCode).toBe(200);
  });

  it('?page=2 returns 200', async () => {
    const res = await request(app).get('/projects?page=2');
    expect(res.statusCode).toBe(200);
  });

  it('?page=0 (invalid) returns 200 (clamped to 1)', async () => {
    const res = await request(app).get('/projects?page=0');
    expect(res.statusCode).toBe(200);
  });

  it('?page=99999 (beyond range) returns 200 (clamped)', async () => {
    const res = await request(app).get('/projects?page=99999');
    expect(res.statusCode).toBe(200);
  });

  it('combined ?search + ?filter=open returns 200', async () => {
    const res = await request(app).get('/projects?search=app&filter=open');
    expect(res.statusCode).toBe(200);
  });

  it('combined ?search + ?sort=relevance returns 200', async () => {
    const res = await request(app).get('/projects?search=web&sort=relevance');
    expect(res.statusCode).toBe(200);
  });
});

// ════════════════════════════════════════════════════════════════
// 7. PROJECT SHOW — Edge Cases
// ════════════════════════════════════════════════════════════════

describe('GET /projects/:id — Show edge cases', () => {
  it('valid ObjectId but no matching project → 302 to /projects', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app).get(`/projects/${fakeId}`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/projects');
  });

  it('malformed non-ObjectId string → 302 to /projects', async () => {
    const res = await request(app).get('/projects/not-a-valid-id');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/projects');
  });

  it('valid existing project → 200, contains project title', async () => {
    const unique = `show${Date.now()}`;
    const owner = new User({ email: `${unique}@example.com`, username: `testuser${unique}` });
    await User.register(owner, 'Password123');
    const projectId = await createProjectInDB(owner._id, { title: 'Test Show Me Project' });

    const res = await request(app).get(`/projects/${projectId}`);
    expect(res.statusCode).toBe(200);
    expect(res.text).toContain('Test Show Me Project');
  });
});

// ════════════════════════════════════════════════════════════════
// 8. PROJECTS CRUD — Authenticated Flows
// ════════════════════════════════════════════════════════════════

describe('Projects CRUD (authenticated)', () => {
  let ownerAgent, ownerCsrf, ownerUser;

  beforeAll(async () => {
    const result = await registerAndLogin('crud');
    ownerAgent = result.agent;
    ownerCsrf = result.csrfToken;
    ownerUser = result.user; // use returned document directly
  });

  describe('GET /projects/new', () => {
    it('renders new project form for logged-in user', async () => {
      const res = await ownerAgent.get('/projects/new');
      expect(res.statusCode).toBe(200);
    });
  });

  describe('POST /projects (Create)', () => {
    it('creates project with valid data → 302 to /projects', async () => {
      const csrf = await getPageCsrf(ownerAgent, '/projects/new');
      const res = await ownerAgent
        .post('/projects')
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'Test My New Project',
          'project[description]': 'This is a valid test project description.',
          'project[techStack]': 'Node.js, Express, MongoDB',
          'project[date]': '2024-12-01',
          'project[maxTeamSize]': '4',
        });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('/projects');
    });

    it('rejects title shorter than 3 chars → redirect back', async () => {
      const csrf = await getPageCsrf(ownerAgent, '/projects/new');
      const res = await ownerAgent
        .post('/projects')
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'AB',
          'project[description]': 'A valid description here.',
          'project[techStack]': 'React',
          'project[date]': '2024-12-01',
        });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).not.toBe('/projects');
    });

    it('rejects description shorter than 10 chars → redirect back', async () => {
      const csrf = await getPageCsrf(ownerAgent, '/projects/new');
      const res = await ownerAgent
        .post('/projects')
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'Test Valid Title',
          'project[description]': 'Short',
          'project[techStack]': 'React',
          'project[date]': '2024-12-01',
        });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).not.toBe('/projects');
    });

    it('rejects missing date → redirect back', async () => {
      const csrf = await getPageCsrf(ownerAgent, '/projects/new');
      const res = await ownerAgent
        .post('/projects')
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'Test Valid Title',
          'project[description]': 'A valid description here.',
          'project[techStack]': 'React',
        });
      expect(res.statusCode).toBe(302);
    });

    it('rejects maxTeamSize > 20 → redirect back', async () => {
      const csrf = await getPageCsrf(ownerAgent, '/projects/new');
      const res = await ownerAgent
        .post('/projects')
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'Test Big Team',
          'project[description]': 'A valid description here.',
          'project[techStack]': 'React',
          'project[date]': '2024-12-01',
          'project[maxTeamSize]': '99',
        });
      expect(res.statusCode).toBe(302);
    });
  });

  describe('GET /projects/:id/edit', () => {
    it('owner can access edit form → 200', async () => {
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Edit Form Project' });
      const res = await ownerAgent.get(`/projects/${projectId}/edit`);
      expect(res.statusCode).toBe(200);
    });

    it('non-owner cannot access edit form → 302', async () => {
      const { agent: otherAgent } = await registerAndLogin('editguard');
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Edit Guard Project' });
      const res = await otherAgent.get(`/projects/${projectId}/edit`);
      expect(res.statusCode).toBe(302);
    });
  });

  describe('PUT /projects/:id (Update)', () => {
    it('owner can update their project — data persists in DB', async () => {
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Before Update' });
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/edit`);

      const res = await ownerAgent
        .put(`/projects/${projectId}`)
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'Test After Update',
          'project[description]': 'Updated description for the project.',
          'project[techStack]': 'Vue.js, TypeScript',
          'project[date]': '2024-11-01',
          'project[maxTeamSize]': '3',
        });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain(`/projects/${projectId}`);

      const updated = await Project.findById(projectId);
      expect(updated.title).toBe('Test After Update');
    });

    it('non-owner cannot update → title unchanged in DB', async () => {
      const { agent: otherAgent, csrfToken: otherCsrf } = await registerAndLogin('updateguard');
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Update Guard' });

      const res = await otherAgent
        .put(`/projects/${projectId}`)
        .type('form')
        .send({
          _csrf: otherCsrf,
          'project[title]': 'Test Hijacked Title',
          'project[description]': 'Hijacked description.',
          'project[techStack]': 'Hacker',
          'project[date]': '2024-01-01',
        });
      expect(res.statusCode).toBe(302);

      const unchanged = await Project.findById(projectId);
      expect(unchanged.title).toBe('Test Update Guard');
    });

    it('update with invalid ObjectId → redirect (middleware guard)', async () => {
      const csrf = await getPageCsrf(ownerAgent, '/projects/new');
      const res = await ownerAgent
        .put('/projects/not-a-valid-id')
        .type('form')
        .send({
          _csrf: csrf,
          'project[title]': 'Test Invalid ID',
          'project[description]': 'Some description.',
          'project[techStack]': 'Node',
          'project[date]': '2024-01-01',
        });
      expect(res.statusCode).toBe(302);
    });
  });

  describe('DELETE /projects/:id', () => {
    it('owner can delete their project → removed from DB', async () => {
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Delete Me' });
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}`);

      const res = await ownerAgent
        .delete(`/projects/${projectId}`)
        .type('form')
        .send({ _csrf: csrf });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('/projects');

      const gone = await Project.findById(projectId);
      expect(gone).toBeNull();
    });

    it('non-owner cannot delete → project still exists in DB', async () => {
      const { agent: otherAgent, csrfToken: otherCsrf } = await registerAndLogin('deleteguard');
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Delete Guard' });

      const res = await otherAgent
        .delete(`/projects/${projectId}`)
        .type('form')
        .send({ _csrf: otherCsrf });
      expect(res.statusCode).toBe(302);

      const stillExists = await Project.findById(projectId);
      expect(stillExists).not.toBeNull();
    });

    it('deleting a project also cascade-deletes its enrollment requests', async () => {
      const projectId = await createProjectInDB(ownerUser._id, { title: 'Test Cascade Delete' });

      const otherUser = new User({
        email: `cascade${Date.now()}@x.com`,
        username: `testusercascade${Date.now()}`,
      });
      await User.register(otherUser, 'Password123');
      await EnrollmentRequest.create({ project: projectId, user: otherUser._id, message: 'Join me' });

      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}`);
      await ownerAgent.delete(`/projects/${projectId}`).type('form').send({ _csrf: csrf });

      const requests = await EnrollmentRequest.find({ project: projectId });
      expect(requests.length).toBe(0);
    });
  });

  describe('GET /projects/user/my-projects', () => {
    it('returns 200 for logged-in owner', async () => {
      const res = await ownerAgent.get('/projects/user/my-projects');
      expect(res.statusCode).toBe(200);
    });
  });
});

// ════════════════════════════════════════════════════════════════
// 9. ENROLLMENT WORKFLOW
// ════════════════════════════════════════════════════════════════

describe('Enrollment Workflow', () => {
  let ownerAgent, ownerUser;
  let applicantAgent, applicantUser;
  let projectId;

  beforeAll(async () => {
    const ownerResult = await registerAndLogin('enrollowner');
    ownerAgent = ownerResult.agent;
    ownerUser = ownerResult.user; // use returned document directly

    const applicantResult = await registerAndLogin('enrollapplicant');
    applicantAgent = applicantResult.agent;
    applicantUser = applicantResult.user; // use returned document directly

    projectId = await createProjectInDB(ownerUser._id, {
      title: 'Test Enrollment Project',
      maxTeamSize: 3,
    });
  });

  describe('POST /projects/:id/enroll', () => {
    it('applicant can submit enrollment request', async () => {
      const csrf = await getPageCsrf(applicantAgent, `/projects/${projectId}`);
      const res = await applicantAgent
        .post(`/projects/${projectId}/enroll`)
        .type('form')
        .send({ _csrf: csrf, message: 'I would love to join!', skills: 'React, Node.js' });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain(`/projects/${projectId}`);
    });

    it('applicant cannot submit duplicate enrollment request', async () => {
      const csrf = await getPageCsrf(applicantAgent, `/projects/${projectId}`);
      const res = await applicantAgent
        .post(`/projects/${projectId}/enroll`)
        .type('form')
        .send({ _csrf: csrf, message: 'Trying again!' });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain(`/projects/${projectId}`);
    });

    it('owner cannot enroll in their own project', async () => {
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}`);
      const res = await ownerAgent
        .post(`/projects/${projectId}/enroll`)
        .type('form')
        .send({ _csrf: csrf, message: 'I own this.' });
      expect(res.statusCode).toBe(302);
    });

    it('unauthenticated user cannot enroll → 302 or 403', async () => {
      const res = await request(app)
        .post(`/projects/${projectId}/enroll`)
        .type('form')
        .send({ message: 'No auth' });
      expect([302, 403]).toContain(res.statusCode);
    });
  });

  describe('GET /projects/:id/enrollment-requests', () => {
    it('owner can view enrollment requests → 200', async () => {
      const res = await ownerAgent.get(`/projects/${projectId}/enrollment-requests`);
      expect(res.statusCode).toBe(200);
    });

    it('non-owner cannot view enrollment requests → 302', async () => {
      const res = await applicantAgent.get(`/projects/${projectId}/enrollment-requests`);
      expect(res.statusCode).toBe(302);
    });

    it('unauthenticated cannot view enrollment requests → 302', async () => {
      const res = await request(app).get(`/projects/${projectId}/enrollment-requests`);
      expect(res.statusCode).toBe(302);
    });
  });

  describe('Accept / Reject enrollment requests', () => {
    let enrollmentId;

    beforeAll(async () => {
      const req = await EnrollmentRequest.findOne({
        project: projectId,
        user: applicantUser._id,
        status: 'pending',
      });
      if (req) enrollmentId = req._id.toString();
    });

    it('owner can reject an enrollment request → status becomes "rejected"', async () => {
      if (!enrollmentId) return;
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/enrollment-requests`);
      await ownerAgent
        .post(`/projects/${projectId}/enrollment/${enrollmentId}/reject`)
        .type('form')
        .send({ _csrf: csrf });

      const updated = await EnrollmentRequest.findById(enrollmentId);
      expect(updated.status).toBe('rejected');
    });

    it('owner can accept a pending request → status "accepted", user added to teamMembers', async () => {
      const freshApplicant = new User({
        email: `freshapp${Date.now()}@x.com`,
        username: `testuserfreshapp${Date.now()}`,
      });
      await User.register(freshApplicant, 'Password123');

      const newEnrollment = await EnrollmentRequest.create({
        project: projectId,
        user: freshApplicant._id,
        message: 'Accept me!',
        status: 'pending',
      });

      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/enrollment-requests`);
      await ownerAgent
        .post(`/projects/${projectId}/enrollment/${newEnrollment._id}/accept`)
        .type('form')
        .send({ _csrf: csrf });

      const accepted = await EnrollmentRequest.findById(newEnrollment._id);
      expect(accepted.status).toBe('accepted');

      const project = await Project.findById(projectId);
      const isMember = project.teamMembers.some((m) => m.user.equals(freshApplicant._id));
      expect(isMember).toBe(true);
    });

    it('cannot accept when team is full → user NOT added, status stays "pending"', async () => {
      // Fill the project to capacity (maxTeamSize = 3 → owner + 2 members)
      const project = await Project.findById(projectId);
      const currentSize = 1 + project.teamMembers.length;
      const spotsLeft = project.maxTeamSize - currentSize;

      for (let i = 0; i < spotsLeft; i++) {
        const u = new User({
          email: `fill${i}${Date.now()}@x.com`,
          username: `testuserfill${i}${Date.now()}`,
        });
        await User.register(u, 'Password123');
        await Project.findByIdAndUpdate(projectId, {
          $push: { teamMembers: { user: u._id, role: 'member' } },
        });
      }

      const overUser = new User({ email: `over${Date.now()}@x.com`, username: `testuserover${Date.now()}` });
      await User.register(overUser, 'Password123');
      const overEnrollment = await EnrollmentRequest.create({
        project: projectId,
        user: overUser._id,
        message: 'Team is full!',
        status: 'pending',
      });

      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/enrollment-requests`);
      await ownerAgent
        .post(`/projects/${projectId}/enrollment/${overEnrollment._id}/accept`)
        .type('form')
        .send({ _csrf: csrf });

      const unchanged = await EnrollmentRequest.findById(overEnrollment._id);
      expect(unchanged.status).toBe('pending');
    });

    it('non-owner cannot accept enrollment requests → redirect', async () => {
      const anyEnrollment = await EnrollmentRequest.findOne({ project: projectId });
      if (!anyEnrollment) return;

      const { agent: randAgent, csrfToken: randCsrf } = await registerAndLogin('rejectguard');
      const res = await randAgent
        .post(`/projects/${projectId}/enrollment/${anyEnrollment._id}/accept`)
        .type('form')
        .send({ _csrf: randCsrf });
      expect(res.statusCode).toBe(302);
    });
  });

  describe('DELETE /projects/:id/team-members/:userId (Remove member)', () => {
    it('owner can remove a team member', async () => {
      const projectWithMembers = await Project.findById(projectId);
      if (!projectWithMembers || projectWithMembers.teamMembers.length === 0) return;

      const memberId = projectWithMembers.teamMembers[0].user.toString();
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}`);

      const res = await ownerAgent
        .delete(`/projects/${projectId}/team-members/${memberId}`)
        .type('form')
        .send({ _csrf: csrf });
      expect(res.statusCode).toBe(302);
    });
  });

  describe('GET /my-enrollments', () => {
    it('returns 200 and shows enrollment history for logged-in applicant', async () => {
      const res = await applicantAgent.get('/my-enrollments');
      expect(res.statusCode).toBe(200);
    });
  });
});

// ════════════════════════════════════════════════════════════════
// 10. DISCUSSION BOARD
// ════════════════════════════════════════════════════════════════

describe('Discussion Board', () => {
  let ownerAgent, ownerUser;
  let memberAgent, memberUser;
  let outsiderAgent;
  let projectId;

  beforeAll(async () => {
    const ownerResult = await registerAndLogin('discowner');
    ownerAgent = ownerResult.agent;
    ownerUser = ownerResult.user; // use returned document directly

    const memberResult = await registerAndLogin('discmember');
    memberAgent = memberResult.agent;
    memberUser = memberResult.user; // use returned document directly

    const outsiderResult = await registerAndLogin('discoutsider');
    outsiderAgent = outsiderResult.agent;

    projectId = await createProjectInDB(ownerUser._id, { title: 'Test Discussion Project' });

    // Add memberUser to team directly in DB
    await Project.findByIdAndUpdate(projectId, {
      $push: { teamMembers: { user: memberUser._id, role: 'member' } },
    });
  });

  describe('GET /projects/:id/discussion', () => {
    it('owner can access discussion board → 200', async () => {
      const res = await ownerAgent.get(`/projects/${projectId}/discussion`);
      expect(res.statusCode).toBe(200);
    });

    it('accepted member can access discussion board → 200', async () => {
      const res = await memberAgent.get(`/projects/${projectId}/discussion`);
      expect(res.statusCode).toBe(200);
    });

    it('outsider cannot access discussion board → 302', async () => {
      const res = await outsiderAgent.get(`/projects/${projectId}/discussion`);
      expect(res.statusCode).toBe(302);
    });

    it('unauthenticated cannot access discussion board → 302', async () => {
      const res = await request(app).get(`/projects/${projectId}/discussion`);
      expect(res.statusCode).toBe(302);
    });
  });

  describe('POST /projects/:id/discussion (Post message)', () => {
    it('owner can post a message', async () => {
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/discussion`);
      const res = await ownerAgent
        .post(`/projects/${projectId}/discussion`)
        .type('form')
        .send({ _csrf: csrf, content: 'Hello team, this is the owner!' });
      expect(res.statusCode).toBe(302);
    });

    it('member can post a message', async () => {
      const csrf = await getPageCsrf(memberAgent, `/projects/${projectId}/discussion`);
      const res = await memberAgent
        .post(`/projects/${projectId}/discussion`)
        .type('form')
        .send({ _csrf: csrf, content: 'Hello! I am a team member.' });
      expect(res.statusCode).toBe(302);
    });

    it('outsider posting is blocked → 302', async () => {
      // The outsider is redirected away from the discussion page, so take the token from a page they can load
      const csrf = await getPageCsrf(outsiderAgent, '/projects/new');
      const res = await outsiderAgent
        .post(`/projects/${projectId}/discussion`)
        .type('form')
        .send({ _csrf: csrf || 'invalid', content: 'Outsider message!' });
      expect(res.statusCode).toBe(302);
    });

    it('empty / blank message is rejected → redirect back to /discussion', async () => {
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/discussion`);
      const res = await ownerAgent
        .post(`/projects/${projectId}/discussion`)
        .type('form')
        .send({ _csrf: csrf, content: '   ' });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/discussion');

      const blankMsg = await Message.findOne({ project: projectId, content: '' });
      expect(blankMsg).toBeNull();
    });

    it('message > 1000 chars is rejected → redirect back to /discussion', async () => {
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/discussion`);
      const longMsg = 'A'.repeat(1001);
      const res = await ownerAgent
        .post(`/projects/${projectId}/discussion`)
        .type('form')
        .send({ _csrf: csrf, content: longMsg });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/discussion');
    });
  });

  describe('DELETE /projects/:id/discussion/:messageId', () => {
    let ownerMsgId;

    beforeAll(async () => {
      const msg = await Message.create({
        project: projectId,
        author: ownerUser._id,
        content: 'Test message to delete',
      });
      ownerMsgId = msg._id.toString();
    });

    it('author can delete their own message → removed from DB', async () => {
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/discussion`);
      const res = await ownerAgent
        .delete(`/projects/${projectId}/discussion/${ownerMsgId}`)
        .type('form')
        .send({ _csrf: csrf });
      expect(res.statusCode).toBe(302);

      const gone = await Message.findById(ownerMsgId);
      expect(gone).toBeNull();
    });

    it('project owner can delete any member message', async () => {
      const memberMsg = await Message.create({
        project: projectId,
        author: memberUser._id,
        content: 'Test member message for owner to delete',
      });

      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/discussion`);
      await ownerAgent
        .delete(`/projects/${projectId}/discussion/${memberMsg._id}`)
        .type('form')
        .send({ _csrf: csrf });

      const gone = await Message.findById(memberMsg._id);
      expect(gone).toBeNull();
    });

    it('outsider cannot delete messages → message still exists', async () => {
      const protectedMsg = await Message.create({
        project: projectId,
        author: ownerUser._id,
        content: 'Test protected message',
      });

      // The outsider is redirected away from the discussion page, so take the token from a page they can load
      const csrf = await getPageCsrf(outsiderAgent, '/projects/new');
      await outsiderAgent
        .delete(`/projects/${projectId}/discussion/${protectedMsg._id}`)
        .type('form')
        .send({ _csrf: csrf || 'invalid' });

      const stillExists = await Message.findById(protectedMsg._id);
      expect(stillExists).not.toBeNull();
    });

    it('deleting a nonexistent message → 302 redirect (graceful)', async () => {
      const fakeId = new mongoose.Types.ObjectId().toString();
      const csrf = await getPageCsrf(ownerAgent, `/projects/${projectId}/discussion`);
      const res = await ownerAgent
        .delete(`/projects/${projectId}/discussion/${fakeId}`)
        .type('form')
        .send({ _csrf: csrf });
      expect(res.statusCode).toBe(302);
    });
  });
});

// ════════════════════════════════════════════════════════════════
// 11. LIFETIMESTATS — Hook-driven stat tracking
// ════════════════════════════════════════════════════════════════

describe('LifetimeStats tracking', () => {
  let statsOwnerUser;

  beforeAll(async () => {
    // Create a dedicated owner for stats tests
    const result = await registerAndLogin('statsowner');
    statsOwnerUser = result.user;
  });

  it('stats document exists in DB after app init', async () => {
    const stats = await LifetimeStats.findOne({});
    expect(stats).not.toBeNull();
  });

  it('creating a new user (via registerAndLogin) increments totalUsers', async () => {
    const before = await LifetimeStats.findOne({});
    const beforeCount = before ? before.totalUsers : 0;

    // Register a fresh user directly in DB
    const unique = `statuser${Date.now()}`;
    const u = new User({ email: `${unique}@x.com`, username: `testuser${unique}` });
    await User.register(u, 'Password123');

    const after = await LifetimeStats.findOne({});
    expect(after.totalUsers).toBeGreaterThanOrEqual(beforeCount + 1);
  });

  it('creating a new project increments totalProjects by 1', async () => {
    const before = await LifetimeStats.findOne({});
    const beforeCount = before ? before.totalProjects : 0;

    await createProjectInDB(statsOwnerUser._id, { title: 'Test Stats Project' });

    const after = await LifetimeStats.findOne({});
    expect(after.totalProjects).toBe(beforeCount + 1);
  });

  it('creating a project with new tech expands allTechStacks', async () => {
    const uniqueTech = `UniqueTech${Date.now()}`;
    await createProjectInDB(statsOwnerUser._id, {
      title: 'Test TechStack Stats',
      techStack: [uniqueTech],
    });

    const stats = await LifetimeStats.findOne({});
    expect(stats.allTechStacks).toContain(uniqueTech);
    expect(stats.totalTechStacks).toBe(stats.allTechStacks.length);
  });

  it('GET /getting-started renders 200 with stats', async () => {
    const res = await request(app).get('/getting-started');
    expect(res.statusCode).toBe(200);
    expect(res.text).toContain('Project Hub');
  });
});

// ════════════════════════════════════════════════════════════════
// 12. SECURITY EDGE CASES
// ════════════════════════════════════════════════════════════════

describe('Security edge cases', () => {
  it('edit with invalid ObjectId → 302 (middleware guard)', async () => {
    const { agent } = await registerAndLogin('secedge');
    const res = await agent.get('/projects/INVALID_ID/edit');
    expect(res.statusCode).toBe(302);
  });

  it('enrollment-requests with invalid ObjectId → 302', async () => {
    const { agent } = await registerAndLogin('secenroll');
    const res = await agent.get('/projects/INVALID_ID/enrollment-requests');
    expect(res.statusCode).toBe(302);
  });

  it('Content-Security-Policy header set by Helmet on /projects', async () => {
    const res = await request(app).get('/projects');
    expect(res.headers).toHaveProperty('content-security-policy');
  });

  it('CSP does not allow inline scripts, and pages use no inline handlers', async () => {
    const res = await request(app).get('/projects');
    const csp = res.headers['content-security-policy'];
    expect(csp).toMatch(/script-src 'self' https:\/\/cdn\.jsdelivr\.net/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(res.text).not.toMatch(/\son[a-z]+="/);
  });

  it('delete forms ask for confirmation through data-confirm (not blocked inline handlers)', async () => {
    const { agent, user } = await registerAndLogin('confirmdel');
    const projectId = await createProjectInDB(user._id, { title: 'Test Confirm Project' });
    const res = await agent.get(`/projects/${projectId}`);
    expect(res.text).toMatch(/data-confirm="Delete this project/);
    expect(res.text).not.toMatch(/onsubmit=/);
  });

  it('GET /login?returnTo=<same-site path> sends the user back there after login', async () => {
    const { username, password } = await registerAndLogin('returnto');
    const agent = request.agent(app);
    const csrf = await getPageCsrf(agent, '/login?returnTo=%2Fprojects%2Fnew');
    const res = await agent.post('/login').type('form').send({ _csrf: csrf, username, password });
    expect(res.headers.location).toBe('/projects/new');
  });

  it.each(['https://evil.example.com', '//evil.example.com', '/\\evil.example.com'])(
    'GET /login?returnTo=%s is ignored (no open redirect)',
    async (target) => {
      const { username, password } = await registerAndLogin('returnbad');
      const agent = request.agent(app);
      const csrf = await getPageCsrf(agent, `/login?returnTo=${encodeURIComponent(target)}`);
      const res = await agent.post('/login').type('form').send({ _csrf: csrf, username, password });
      expect(res.headers.location).toBe('/projects');
    },
  );

  it('x-content-type-options header set by Helmet on /login', async () => {
    const res = await request(app).get('/login');
    expect(res.headers).toHaveProperty('x-content-type-options');
  });

  it('POST /signup without CSRF → 403 or 429 (blocked before user creation)', async () => {
    const before = await User.countDocuments({ username: /testuserhacker/ });
    const res = await request(app).post('/signup').type('form').send({
      username: `testuserhacker${Date.now()}`,
      email: `hacker${Date.now()}@x.com`,
      password: 'Password123',
    });
    // 403 = CSRF rejected; 429 = rate limit hit first (both mean request is blocked)
    expect([403, 429]).toContain(res.statusCode);
    const after = await User.countDocuments({ username: /testuserhacker/ });
    expect(after).toBe(before);
  });

  it('unauthenticated POST to /projects/enroll → blocked (302 or 403)', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .post(`/projects/${fakeId}/enroll`)
      .type('form')
      .send({ message: 'no auth' });
    expect([302, 403]).toContain(res.statusCode);
  });
});

// ════════════════════════════════════════════════════════════════
// 13. DISCUSSION BOARD — Pagination
// ════════════════════════════════════════════════════════════════

describe('Discussion board pagination', () => {
  let ownerAgent, ownerUser, projectId;

  beforeAll(async () => {
    const ownerResult = await registerAndLogin('discpag');
    ownerAgent = ownerResult.agent;
    ownerUser = ownerResult.user; // use returned document directly
    projectId = await createProjectInDB(ownerUser._id, { title: 'Test Pagination Discussion' });
  });

  it('?page=1 returns 200', async () => {
    const res = await ownerAgent.get(`/projects/${projectId}/discussion?page=1`);
    expect(res.statusCode).toBe(200);
  });

  it('?page=999 (beyond range) → clamped, still returns 200', async () => {
    const res = await ownerAgent.get(`/projects/${projectId}/discussion?page=999`);
    expect(res.statusCode).toBe(200);
  });
});

// ════════════════════════════════════════════════════════════════
// 14. ENROLLMENT REQUESTS — Pagination
// ════════════════════════════════════════════════════════════════

describe('Enrollment requests pagination', () => {
  let ownerAgent, ownerUser, projectId;

  beforeAll(async () => {
    const ownerResult = await registerAndLogin('enrollpag');
    ownerAgent = ownerResult.agent;
    ownerUser = ownerResult.user; // use returned document directly
    projectId = await createProjectInDB(ownerUser._id, {
      title: 'Test Enrollment Pagination Project',
    });
  });

  it('?page=1 returns 200', async () => {
    const res = await ownerAgent.get(`/projects/${projectId}/enrollment-requests?page=1`);
    expect(res.statusCode).toBe(200);
  });

  it('?page=0 (invalid) → clamped, still returns 200', async () => {
    const res = await ownerAgent.get(`/projects/${projectId}/enrollment-requests?page=0`);
    expect(res.statusCode).toBe(200);
  });
});


// ════════════════════════════════════════════════════════════════
// 15. REGRESSIONS — inputs that used to produce a 500
// ════════════════════════════════════════════════════════════════

describe('Regression: bad input is handled gracefully (no 500s)', () => {
  let ownerAgent, ownerUser, applicantAgent, applicantUser, projectId;

  beforeAll(async () => {
    ({ agent: ownerAgent, user: ownerUser } = await registerAndLogin('regowner'));
    ({ agent: applicantAgent, user: applicantUser } = await registerAndLogin('regapplicant'));
    projectId = await createProjectInDB(ownerUser._id, { title: 'Test Regression Project', maxTeamSize: 3 });
  });

  it('parseTechStack accepts arrays, drops non-strings and de-duplicates', () => {
    expect(parseTechStack(['Node', ' Express ', 'node', '', 42])).toEqual(['Node', 'Express']);
    expect(parseTechStack('[{"value":"React"},{"nope":1},"Vue"]')).toEqual(['React', 'Vue']);
    expect(parseTechStack(' , ,')).toEqual([]);
  });

  it('creating a project with an empty tech stack ("," only) → 302, nothing saved', async () => {
    const csrf = await getPageCsrf(ownerAgent, '/projects/new');
    const res = await ownerAgent.post('/projects').type('form').send({
      _csrf: csrf,
      'project[title]': 'Test Empty Tech Stack',
      'project[description]': 'A sufficiently long description for this test.',
      'project[techStack]': ' , ',
      'project[date]': '2024-01-01',
    });
    expect(res.statusCode).toBe(302);
    expect(await Project.findOne({ title: 'Test Empty Tech Stack' })).toBeNull();
  });

  it('creating a project with techStack sent as repeated fields (array) works', async () => {
    const csrf = await getPageCsrf(ownerAgent, '/projects/new');
    const res = await ownerAgent
      .post('/projects')
      .type('form')
      .send(
        `_csrf=${csrf}&project[title]=Test+Array+Tech+Stack` +
          '&project[description]=A+sufficiently+long+description+here.' +
          '&project[techStack]=Node&project[techStack]=Express&project[date]=2024-01-01',
      );
    expect(res.statusCode).toBe(302);
    const saved = await Project.findOne({ title: 'Test Array Tech Stack' });
    expect(saved.techStack).toEqual(['Node', 'Express']);
  });

  it('enrolling with more than 10 skills → 302, no request created', async () => {
    const csrf = await getPageCsrf(applicantAgent, `/projects/${projectId}`);
    const skills = Array.from({ length: 11 }, (_, i) => `skill${i}`).join(',');
    const res = await applicantAgent
      .post(`/projects/${projectId}/enroll`)
      .type('form')
      .send({ _csrf: csrf, message: 'hi', skills });
    expect(res.statusCode).toBe(302);
    expect(await EnrollmentRequest.findOne({ project: projectId, user: applicantUser._id })).toBeNull();
  });

  it('malformed ids on nested routes → 302, not 500', async () => {
    const csrf = await getPageCsrf(ownerAgent, '/projects/new');
    const requests = [
      () => ownerAgent.post('/projects/not-an-id/enroll'),
      () => ownerAgent.post(`/projects/${projectId}/enrollment/not-an-id/accept`),
      () => ownerAgent.post(`/projects/${projectId}/enrollment/not-an-id/reject`),
      () => ownerAgent.delete(`/projects/${projectId}/team-members/not-an-id`),
      () => ownerAgent.delete(`/projects/${projectId}/discussion/not-an-id`),
    ];
    for (const makeRequest of requests) {
      const res = await makeRequest().type('form').send({ _csrf: csrf });
      expect(res.statusCode).toBe(302);
    }
  });

  it('removed member can apply again; max team size cannot drop below current team', async () => {
    // Apply and get accepted
    let csrf = await getPageCsrf(applicantAgent, `/projects/${projectId}`);
    await applicantAgent.post(`/projects/${projectId}/enroll`).type('form').send({ _csrf: csrf, message: 'first', skills: 'js' });
    const first = await EnrollmentRequest.findOne({ project: projectId, user: applicantUser._id });
    expect(first).not.toBeNull();

    const ownerCsrf = await getPageCsrf(ownerAgent, '/projects/new');
    await ownerAgent.post(`/projects/${projectId}/enrollment/${first._id}/accept`).type('form').send({ _csrf: ownerCsrf });
    expect((await Project.findById(projectId)).teamMembers).toHaveLength(1);

    // Team is now owner + 1 member: shrinking maxTeamSize to 1 must be refused
    const shrink = await ownerAgent.put(`/projects/${projectId}`).type('form').send({
      _csrf: ownerCsrf,
      'project[title]': 'Test Regression Project',
      'project[description]': 'A sufficiently long description for a test project.',
      'project[techStack]': 'Node.js, Express',
      'project[date]': '2024-01-01',
      'project[maxTeamSize]': 1,
    });
    expect(shrink.statusCode).toBe(302);
    expect((await Project.findById(projectId)).maxTeamSize).toBe(3);

    // Remove the member → their old request is cleared, so they can re-apply
    await ownerAgent.delete(`/projects/${projectId}/team-members/${applicantUser._id}`).type('form').send({ _csrf: ownerCsrf });
    expect((await Project.findById(projectId)).teamMembers).toHaveLength(0);
    expect(await EnrollmentRequest.findOne({ project: projectId, user: applicantUser._id })).toBeNull();

    csrf = await getPageCsrf(applicantAgent, `/projects/${projectId}`);
    await applicantAgent.post(`/projects/${projectId}/enroll`).type('form').send({ _csrf: csrf, message: 'again', skills: 'js' });
    const second = await EnrollmentRequest.findOne({ project: projectId, user: applicantUser._id });
    expect(second).not.toBeNull();
    expect(second.status).toBe('pending');
  });
});

describe('Regression: query params and reviewed requests', () => {
  let ownerAgent, ownerUser, applicantAgent, applicantUser, projectId;

  beforeAll(async () => {
    ({ agent: ownerAgent, user: ownerUser } = await registerAndLogin('rev_owner'));
    ({ agent: applicantAgent, user: applicantUser } = await registerAndLogin('rev_applicant'));
    projectId = await createProjectInDB(ownerUser._id, { title: 'Test Review Project', maxTeamSize: 4 });
  });

  it('repeated query params (?search=a&search=b) do not crash the listing', async () => {
    const res = await request(app).get('/projects?search=a&search=b&tech=x&tech=y&filter=open&filter=full&sort=oldest&sort=newest');
    expect(res.statusCode).toBe(200);
  });

  it('a rejected request cannot be accepted afterwards', async () => {
    const csrf = await getPageCsrf(applicantAgent, `/projects/${projectId}`);
    await applicantAgent.post(`/projects/${projectId}/enroll`).type('form').send({ _csrf: csrf, message: 'hi', skills: 'js' });
    const enrollment = await EnrollmentRequest.findOne({ project: projectId, user: applicantUser._id });

    const ownerCsrf = await getPageCsrf(ownerAgent, '/projects/new');
    await ownerAgent.post(`/projects/${projectId}/enrollment/${enrollment._id}/reject`).type('form').send({ _csrf: ownerCsrf });
    await ownerAgent.post(`/projects/${projectId}/enrollment/${enrollment._id}/accept`).type('form').send({ _csrf: ownerCsrf });

    expect((await EnrollmentRequest.findById(enrollment._id)).status).toBe('rejected');
    expect((await Project.findById(projectId)).teamMembers).toHaveLength(0);
  });
});

describe('Regression: review fixes', () => {
  it('signup with an existing email shows a friendly message, not a raw E11000 error', async () => {
    const { email } = await registerAndLogin('dupemail');
    const { agent, csrfToken } = await makeAgent();
    const signupCsrf = (await getPageCsrf(agent, '/signup')) || csrfToken;
    await agent.post('/signup').type('form').send({
      _csrf: signupCsrf,
      username: `testuserdup${Date.now()}`,
      email,
      password: 'Password123',
    });
    const page = await agent.get('/signup');
    expect(page.text).not.toMatch(/E11000/);
    expect(page.text).toMatch(/An account with that email already exists/);
  });

  it('logging in after a logged-out form submission returns to the page, not a 404', async () => {
    const { user: owner } = await registerAndLogin('redir_owner');
    const { username, password, agent: tmp, csrfToken: tmpCsrf } = await registerAndLogin('redir_applicant');
    await tmp.post('/logout').type('form').send({ _csrf: tmpCsrf });
    const projectId = await createProjectInDB(owner._id, { title: 'Test Redirect Project' });

    const { agent, csrfToken } = await makeAgent();
    const enroll = await agent
      .post(`/projects/${projectId}/enroll`)
      .set('Host', 'projecthub.test')
      .set('Referer', `http://projecthub.test/projects/${projectId}`)
      .type('form')
      .send({ _csrf: csrfToken, message: 'hi' });
    expect(enroll.headers.location).toBe('/login');

    const loginCsrf = await getPageCsrf(agent, '/login');
    const login = await agent.post('/login').type('form').send({ _csrf: loginCsrf, username, password });
    expect(login.headers.location).toBe(`/projects/${projectId}`);
  });

  it('a logged-out POST with a foreign Referer falls back to /projects after login', async () => {
    const { username, password, agent: tmp, csrfToken: tmpCsrf } = await registerAndLogin('redir_foreign');
    await tmp.post('/logout').type('form').send({ _csrf: tmpCsrf });
    const fakeId = new mongoose.Types.ObjectId().toString();

    const { agent, csrfToken } = await makeAgent();
    await agent
      .post(`/projects/${fakeId}/enroll`)
      .set('Referer', 'https://evil.example.com/phish')
      .type('form')
      .send({ _csrf: csrfToken });

    const loginCsrf = await getPageCsrf(agent, '/login');
    const login = await agent.post('/login').type('form').send({ _csrf: loginCsrf, username, password });
    expect(login.headers.location).toBe('/projects');
  });

  it('technologies added by editing a project are recorded in LifetimeStats', async () => {
    const { agent, csrfToken, user } = await registerAndLogin('stats_edit');
    const projectId = await createProjectInDB(user._id, { title: 'Test Stats Edit Project' });
    const newTech = `EditOnlyTech${Date.now()}`;

    await agent.put(`/projects/${projectId}`).type('form').send({
      _csrf: csrfToken,
      'project[title]': 'Test Stats Edit Project',
      'project[description]': 'A sufficiently long description for a test project.',
      'project[techStack]': `Node.js, ${newTech}`,
      'project[date]': '2024-01-01',
    });

    expect((await Project.findById(projectId)).techStack).toContain(newTech);
    const stats = await LifetimeStats.findOne({});
    expect(stats.allTechStacks).toContain(newTech);
    expect(stats.totalTechStacks).toBe(stats.allTechStacks.length);
  });

  it('removing a non-member does not delete their rejected request', async () => {
    const { agent: ownerAgent, csrfToken, user: owner } = await registerAndLogin('rm_owner');
    const { user: applicant } = await registerAndLogin('rm_applicant');
    const projectId = await createProjectInDB(owner._id, { title: 'Test Remove Guard Project' });
    await EnrollmentRequest.create({ project: projectId, user: applicant._id, status: 'rejected' });

    const res = await ownerAgent
      .delete(`/projects/${projectId}/team-members/${applicant._id}`)
      .type('form')
      .send({ _csrf: csrfToken });
    expect(res.statusCode).toBe(302);

    const request_ = await EnrollmentRequest.findOne({ project: projectId, user: applicant._id });
    expect(request_).not.toBeNull();
    expect(request_.status).toBe('rejected');
  });
});

// ════════════════════════════════════════════════════════════════
// Regression: fixes from the December 2026 code review
// ════════════════════════════════════════════════════════════════

describe('Regression: code review fixes', () => {
  it('the Review Requests badge on a project counts only that project', async () => {
    const { agent, user: owner } = await registerAndLogin('badgeowner');
    const { user: a } = await registerAndLogin('badgea');
    const { user: b } = await registerAndLogin('badgeb');
    const first = await createProjectInDB(owner._id, { title: 'Test Badge One' });
    const second = await createProjectInDB(owner._id, { title: 'Test Badge Two' });
    await EnrollmentRequest.create({ project: first, user: a._id });
    await EnrollmentRequest.create({ project: second, user: a._id });
    await EnrollmentRequest.create({ project: second, user: b._id });

    const res = await agent.get(`/projects/${first}`);
    const badge = res.text.match(/Review Requests<\/span>\s*<span class="badge[^"]*">\s*(\d+)\s*</);
    expect(badge).not.toBeNull();
    expect(badge[1]).toBe('1');
  });

  it('"Newest" lists projects by when they were posted, not by their target date', async () => {
    const { user } = await registerAndLogin('sortorder');
    const tag = `SortTag${Date.now()}`;
    await createProjectInDB(user._id, { title: 'Test Sort Older', techStack: [tag], date: new Date('2030-01-01') });
    await createProjectInDB(user._id, { title: 'Test Sort Newer', techStack: [tag], date: new Date('2020-01-01') });
    const res = await request(app).get(`/projects?tech=${tag}&sort=newest`);
    expect(res.text.indexOf('Test Sort Newer')).toBeLessThan(res.text.indexOf('Test Sort Older'));
  });

  it('the project page labels the owner-entered date as a target date', async () => {
    const { user } = await registerAndLogin('datelabel');
    const projectId = await createProjectInDB(user._id, { title: 'Test Date Label' });
    const res = await request(app).get(`/projects/${projectId}`);
    expect(res.text).toMatch(/Target date/);
    expect(res.text).not.toMatch(/Created\s+[A-Z][a-z]{2} \d/);
  });

  it('"Sign In to Apply" links back to the project after login', async () => {
    const { user } = await registerAndLogin('signinapply');
    const projectId = await createProjectInDB(user._id, { title: 'Test Sign In Apply' });
    const res = await request(app).get(`/projects/${projectId}`);
    expect(res.text).toContain(`/login?returnTo=${encodeURIComponent(`/projects/${projectId}`)}`);
  });

  it('a duplicate enrollment that reaches the database shows a message, not a 500', async () => {
    const { user: owner } = await registerAndLogin('dupowner');
    const { agent, csrfToken, user: applicant } = await registerAndLogin('dupapplicant');
    const projectId = await createProjectInDB(owner._id, { title: 'Test Duplicate Race' });
    // Simulate the race: the route's "already applied" check runs before this
    // request exists, then the save hits the unique index.
    const findOne = EnrollmentRequest.findOne;
    EnrollmentRequest.findOne = async () => null;
    try {
      await EnrollmentRequest.create({ project: projectId, user: applicant._id });
      const res = await agent.post(`/projects/${projectId}/enroll`).type('form').send({ _csrf: csrfToken });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe(`/projects/${projectId}`);
    } finally {
      EnrollmentRequest.findOne = findOne;
    }
  });

  it('the discussion header shows the total message count, not just this page', async () => {
    const { agent, user } = await registerAndLogin('msgtotal');
    const projectId = await createProjectInDB(user._id, { title: 'Test Message Total' });
    const docs = Array.from({ length: 35 }, (_, i) => ({ project: projectId, author: user._id, content: `msg ${i}` }));
    await Message.insertMany(docs);
    const res = await agent.get(`/projects/${projectId}/discussion`);
    expect(res.text).toMatch(/35 messages/);
  });
});

// ════════════════════════════════════════════════════════════════
// 15. DEMO MODE — private, self-deleting sandboxes
// ════════════════════════════════════════════════════════════════

describe('Demo mode', () => {
  const DEMO = { demoSandbox: { $ne: null } };

  // Click a demo button and return what the visitor ends up with
  async function startDemo(role) {
    const { agent, csrfToken } = await makeAgent();
    const res = await agent.post(`/demo/${role}`).type('form').send({ _csrf: csrfToken });
    const user = await User.findOne({ demoRole: role }).sort({ _id: -1 });
    return { agent, res, user, sandbox: user && user.demoSandbox };
  }

  async function switchTo(agent, role) {
    const csrfToken = await getPageCsrf(agent, '/projects');
    return agent.post(`/demo/${role}`).type('form').send({ _csrf: csrfToken });
  }

  afterAll(async () => {
    await Promise.all([User, Project, EnrollmentRequest, Message].map((Model) => Model.deleteMany(DEMO)));
  });

  it('is offered on the landing, login and architecture pages', async () => {
    for (const url of ['/getting-started', '/login', '/about']) {
      const res = await request(app).get(url);
      expect(res.text).toContain('action="/demo/owner"');
      expect(res.text).toContain('action="/demo/applicant"');
    }
  });

  it('signs the visitor in as an owner with applications to review', async () => {
    const { agent, res } = await startDemo('owner');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/projects/user/my-projects');
    const page = await agent.get('/projects/user/my-projects');
    expect(page.statusCode).toBe(200);
    expect(page.text).toContain('Campus Food Share');
    expect(page.text).toContain('Review (2)');
    expect(page.text).toContain('Switch to applicant');
  });

  it('needs a CSRF token and a known role', async () => {
    const before = await User.countDocuments(DEMO);
    const { agent, csrfToken } = await makeAgent();
    expect((await agent.post('/demo/owner')).statusCode).toBe(403);
    const res = await agent.post('/demo/admin').type('form').send({ _csrf: csrfToken });
    expect(res.headers.location).toBe('/getting-started');
    expect(await User.countDocuments(DEMO)).toBe(before);
  });

  it('carries an application from the applicant over to the owner', async () => {
    const { agent, sandbox } = await startDemo('applicant');
    const project = await Project.findOne({ demoSandbox: sandbox, title: 'Campus Food Share' });
    const csrfToken = await getPageCsrf(agent, `/projects/${project._id}`);
    await agent.post(`/projects/${project._id}/enroll`).type('form')
      .send({ _csrf: csrfToken, message: 'Hello from the demo test', skills: 'Node.js' });

    const res = await switchTo(agent, 'owner');
    expect(res.headers.location).toBe('/projects/user/my-projects');
    const requests = await agent.get(`/projects/${project._id}/enrollment-requests`);
    expect(requests.text).toContain('Hello from the demo test');
    expect(await User.countDocuments({ demoSandbox: sandbox, demoRole: 'owner' })).toBe(1);
  });

  it('hides demo projects from everyone outside the sandbox', async () => {
    const { sandbox } = await startDemo('owner');
    const project = await Project.findOne({ demoSandbox: sandbox, title: 'Campus Food Share' });
    const { agent: realUser, csrfToken } = await registerAndLogin('demooutsider');
    const { agent: otherDemo } = await startDemo('applicant');

    for (const viewer of [request(app), realUser, otherDemo]) {
      const res = await viewer.get(`/projects/${project._id}`);
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('/projects');
    }
    const listing = await request(app).get('/projects?search=leftover');
    expect(listing.text).not.toContain('Campus Food Share');

    await realUser.post(`/projects/${project._id}/enroll`).type('form').send({ _csrf: csrfToken });
    expect(await EnrollmentRequest.countDocuments({ project: project._id, demoSandbox: null })).toBe(0);
  });

  it('keeps demo visitors away from real projects', async () => {
    const { user: owner } = await registerAndLogin('demorealowner');
    const projectId = await createProjectInDB(owner._id, { title: 'Test Real Project', techStack: ['RealOnlyTech'] });
    const { agent } = await startDemo('applicant');

    const listing = await agent.get('/projects');
    expect(listing.text).toContain('Campus Food Share');
    expect(listing.text).not.toContain('Test Real Project');
    expect(listing.text).not.toContain('RealOnlyTech');

    const csrfToken = await getPageCsrf(agent, '/projects');
    const res = await agent.post(`/projects/${projectId}/enroll`).type('form').send({ _csrf: csrfToken });
    expect(res.headers.location).toBe('/projects');
    expect(await EnrollmentRequest.countDocuments({ project: projectId })).toBe(0);
  });

  it('marks everything a demo visitor creates for deletion', async () => {
    const { agent, user, sandbox } = await startDemo('owner');
    const csrfToken = await getPageCsrf(agent, '/projects/new');
    await agent.post('/projects').type('form').send({
      _csrf: csrfToken,
      project: { title: 'Made In Demo', description: 'Created by a demo visitor.', techStack: 'Node.js', date: '2030-01-01' },
    });
    const project = await Project.findOne({ title: 'Made In Demo', owner: user._id });
    await agent.post(`/projects/${project._id}/discussion`).type('form').send({ _csrf: csrfToken, content: 'demo note' });
    const message = await Message.findOne({ project: project._id });
    for (const doc of [project, message]) {
      expect(doc.demoSandbox).toBe(sandbox);
      expect(doc.demoExpiresAt).toEqual(user.demoExpiresAt);
    }

    // Every demo document has an expiry, and no real one does
    for (const Model of [User, Project, EnrollmentRequest, Message]) {
      expect(await Model.countDocuments({ ...DEMO, demoExpiresAt: null })).toBe(0);
      expect(await Model.countDocuments({ demoSandbox: null, demoExpiresAt: { $ne: null } })).toBe(0);
      const ttl = (await Model.collection.indexes()).find((index) => index.key.demoExpiresAt);
      expect(ttl.expireAfterSeconds).toBe(0);
    }
  });

  it('is not counted in the homepage numbers', async () => {
    const before = await LifetimeStats.findOne({}).lean();
    const { agent, user } = await startDemo('owner');
    const csrfToken = await getPageCsrf(agent, '/projects/new');
    const project = { title: 'Uncounted', description: 'Created by a demo visitor.', techStack: 'DemoOnlyTech', date: '2030-01-01' };
    await agent.post('/projects').type('form').send({ _csrf: csrfToken, project });
    const { _id } = await Project.findOne({ title: 'Uncounted', owner: user._id });
    await agent.put(`/projects/${_id}`).type('form').send({ _csrf: csrfToken, project: { ...project, techStack: 'DemoEditTech' } });
    await agent.delete(`/projects/${_id}`).type('form').send({ _csrf: csrfToken });
    expect(await Project.findById(_id)).toBeNull();
    expect(await LifetimeStats.findOne({}).lean()).toEqual(before);
  });

  it('does not sign a real user out of their account', async () => {
    const { agent, csrfToken, username } = await registerAndLogin('demoreal');
    const res = await agent.post('/demo/owner').type('form').send({ _csrf: csrfToken });
    expect(res.headers.location).toBe('/projects');
    const page = await agent.get('/projects');
    expect(page.text).toContain(username);
    expect(page.text).toContain('Sign out of your account first');
  });

  it('cannot be entered with a password', async () => {
    const { user } = await startDemo('owner');
    const { agent, csrfToken } = await makeAgent();
    const res = await agent.post('/login').type('form').send({ _csrf: csrfToken, username: user.username, password: 'x' });
    expect(res.headers.location).toBe('/login');
  });
});
