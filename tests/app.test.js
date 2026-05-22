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
