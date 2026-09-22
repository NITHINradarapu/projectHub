const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');

describe('Integration Tests', () => {
  // Ensure database connection is closed after tests complete
  afterAll(async () => {
    await mongoose.disconnect();
  });

  describe('GET /', () => {
    it('should redirect to /getting-started', async () => {
      const res = await request(app).get('/');
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('/getting-started');
    });
  });

  describe('GET /getting-started', () => {
    it('should render successfully with 200 status', async () => {
      const res = await request(app).get('/getting-started');
      expect(res.statusCode).toBe(200);
      expect(res.text).toContain('Project Hub');
    });
  });

  describe('GET /about', () => {
    it('should render the About Project page with 200 status and architecture highlights', async () => {
      const res = await request(app).get('/about');
      expect(res.statusCode).toBe(200);
      expect(res.text).toContain('Project Hub Architecture');
      expect(res.text).toContain('Key Engineering Challenges');
      expect(res.text).toContain('Recruiter 60-Second Evaluation Guide');
    });
  });

  // ───────── Auth Routes ─────────
  describe('Auth routes', () => {
    it('GET /signup should render the signup form (200)', async () => {
      const res = await request(app).get('/signup');
      expect(res.statusCode).toBe(200);
      expect(res.text.toLowerCase()).toContain('signup');
    });

    it('GET /login should render the login form (200)', async () => {
      const res = await request(app).get('/login');
      expect(res.statusCode).toBe(200);
      expect(res.text.toLowerCase()).toContain('login');
    });

    it('GET /logout should redirect (302)', async () => {
      const res = await request(app).get('/logout');
      expect(res.statusCode).toBe(302);
    });
  });

  // ───────── Projects Index ─────────
  describe('GET /projects', () => {
    it('should return 200 with project list', async () => {
      const res = await request(app).get('/projects');
      expect(res.statusCode).toBe(200);
    });

    it('should return 200 when using ?search= query param', async () => {
      const res = await request(app).get('/projects?search=react');
      expect(res.statusCode).toBe(200);
    });

    it('should return 200 when using ?filter=open query param', async () => {
      const res = await request(app).get('/projects?filter=open');
      expect(res.statusCode).toBe(200);
    });

    it('should return 200 when using ?filter=full query param', async () => {
      const res = await request(app).get('/projects?filter=full');
      expect(res.statusCode).toBe(200);
    });

    it('should return 200 when using ?sort=oldest query param', async () => {
      const res = await request(app).get('/projects?sort=oldest');
      expect(res.statusCode).toBe(200);
    });
  });

  // ───────── 404 Handling ─────────
  describe('404 handler', () => {
    it('should return 404 for completely unknown routes', async () => {
      const res = await request(app).get('/this-route-does-not-exist');
      expect(res.statusCode).toBe(404);
    });
  });

  // ───────── Project show with invalid ID ─────────
  describe('GET /projects/:id with bad ID', () => {
    it('should redirect when project is not found by valid ObjectId', async () => {
      const fakeId = new mongoose.Types.ObjectId().toString();
      const res = await request(app).get(`/projects/${fakeId}`);
      // Not found -> redirect to /projects
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('/projects');
    });
  });

  // ───────── Auth Guards ─────────
  describe('Protected routes redirect unauthenticated users', () => {
    it('GET /projects/new should redirect to /login', async () => {
      const res = await request(app).get('/projects/new');
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/login');
    });

    it('GET /my-enrollments should redirect to /login', async () => {
      const res = await request(app).get('/my-enrollments');
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/login');
    });

    it('GET /projects/user/my-projects should redirect to /login', async () => {
      const res = await request(app).get('/projects/user/my-projects');
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toContain('/login');
    });
  });

  // ───────── CSRF Enforcement ─────────
  describe('CSRF Enforcement', () => {
    it('should return 403 Forbidden on POST requests without a CSRF token', async () => {
      const res = await request(app)
        .post('/projects')
        .type('form')
        .send({
          title: 'Test Project',
          description: 'A test project description',
          githubLink: 'https://github.com/test/repo',
          liveLink: 'https://test.com',
          techStack: 'Node, Express, MongoDB'
        });
      expect(res.statusCode).toBe(403);
      expect(res.text).toContain('Invalid or missing CSRF token');
    });

    it('should allow POST requests when a valid CSRF token is provided in headers', async () => {
      // First, get the homepage or login page to initiate a session and get a CSRF token
      const agent = request.agent(app);
      const getRes = await agent.get('/login');
      expect(getRes.statusCode).toBe(200);
      
      // Extract CSRF token from the rendered HTML input: name="_csrf" value="..."
      const match = getRes.text.match(/name="_csrf" value="([^"]+)"/);
      const csrfToken = match ? match[1] : null;
      
      expect(csrfToken).not.toBeNull();

      // Submit a POST request with the CSRF token
      // We expect passport authentication or validation to intercept it next, not the CSRF middleware
      // e.g. POST /login with csrf token but incorrect credentials should fail authentication, not CSRF (returning 302 or rendering error, but not 403)
      const postRes = await agent
        .post('/login')
        .type('form')
        .send({
          _csrf: csrfToken,
          username: 'nonexistentuser',
          password: 'wrongpassword'
        });
      
      // Since credentials are wrong, passport will redirect to /login
      expect(postRes.statusCode).not.toBe(403);
    });
  });
});
