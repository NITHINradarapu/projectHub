# Project Hub

Project Hub is a collaborative web app where students can publish project ideas, request to join teams, manage memberships, and discuss work inside each project.

## Tech Stack

- Node.js
- Express 5
- MongoDB + Mongoose
- EJS + ejs-mate
- Passport (local strategy)
- Joi validation

## Core Features

- User authentication (signup, login, logout)
- Project CRUD with owner/member permissions
- Team enrollment workflow (request, accept/reject, status tracking)
- Team size limits are enforced when accepting members
- My Projects dashboard for project owners
- My Enrollments dashboard for applicants
- Team-only discussion board per project
- Project discovery with text search, filter (`all`, `open`, `full`), tech filter, and sorting (`newest`, `oldest`, `team-size`, `relevance`)
- Lifetime stats shown on the getting-started page

## Prerequisites

- Node.js 18+
- MongoDB running locally or remotely

## Installation

1. Clone the repository.
2. Install dependencies:

```bash
npm install
```

3. Create your environment file from the template:

```bash
copy .env.example .env
```

4. Update `.env` values (see below).
5. Start MongoDB.
6. Run the app:

```bash
npm run dev
```

Or:

```bash
npm start
```

7. Open `http://localhost:3000`.

## Environment Variables

From `.env.example`:

- `MONGO_URL` - MongoDB connection string
- `SESSION_SECRET` - session signing secret (change in production)
- `PORT` - server port value in env file
- `NODE_ENV` - app environment

Note: `app.js` currently binds to port `3000` directly, so `PORT` in `.env` is not yet used by the server startup line.

## Scripts

- `npm start` - start with Node
- `npm run dev` - start with Nodemon

## Routes Overview

### Auth and Landing

- `GET /` -> redirects to `/getting-started`
- `GET /getting-started`
- `GET /signup`
- `POST /signup`
- `GET /login`
- `POST /login`
- `GET /logout`

### Projects

- `GET /projects`
- `GET /projects/new`
- `POST /projects`
- `GET /projects/user/my-projects`
- `GET /projects/:id`
- `GET /projects/:id/edit`
- `PUT /projects/:id`
- `DELETE /projects/:id`

### Enrollments

- `POST /projects/:id/enroll`
- `GET /projects/:id/enrollment-requests`
- `POST /projects/:id/enrollment/:enrollId/accept`
- `POST /projects/:id/enrollment/:enrollId/reject`
- `DELETE /projects/:id/team-members/:userId`
- `GET /my-enrollments`

### Discussions

- `GET /projects/:id/discussion`
- `POST /projects/:id/discussion`
- `DELETE /projects/:id/discussion/:messageId`

## Validation Rules

- Project title: 3-100 chars
- Project description: 10-1000 chars
- Tech stack: 1-20 items
- Max team size: 1-20
- Signup username: 3-30 alphanumeric chars
- Signup email: valid email
- Signup password: 6-50 chars
- Enrollment message: up to 500 chars
- Enrollment skills: up to 10 skills, each up to 50 chars
- Discussion message: 1-1000 chars

## Project Structure

```text
PERSONALPROJECT/
|- app.js
|- middleware.js
|- schemas.js
|- models/
|- routes/
|- views/
|- public/
|- utils/
```

## License

ISC

## Author

Radarapu Nithin
