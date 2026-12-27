# Project Hub 🚀

Project Hub is a collaborative workspace and discovery platform where students and developers can pitch project ideas, form teams, manage enrollment requests, and communicate inside secure, team-only discussion boards.

---

## 📌 Table of Contents

- [Problem It Solves](#-problem-it-solves)
- [Current Status](#-current-status)
- [Tech Stack](#-tech-stack)
- [Key Features](#-key-features)
- [Architecture Decisions](#-architecture-decisions)
- [Database Design](#-database-design)
- [Authentication & Security](#-authentication--security)
- [API Endpoints Overview](#-api-endpoints-overview)
- [Challenges Faced & Solutions](#-challenges-faced--solutions)
- [Installation & Local Setup](#-installation--local-setup)
- [Running with Docker 🐳](#-running-with-docker-)
- [Testing Suite](#-testing-suite)
- [License & Author](#-license--author)

---

## 💡 Problem It Solves

In academic environments, hackathons, and developer bootcamps, finding collaborators for side projects is chaotic. Pitching ideas on messaging platforms like Slack or Discord is unstructured—pitches get buried, team size constraints are ignored, and there is no centralized way to track who is working on what.

**Project Hub** bridges this gap by offering:

- A structured project directory with advanced filtering and full-text search.
- A formalized request-and-approval workflow for team joining.
- A private workspace (discussion board) for accepted members to align on tasks without leaving the platform.

---

## ⚡ Current Status

- **Status:** `Completed / Production Ready`
- **Live Demo:** [Project Hub on Render](https://projecthub-n9qq.onrender.com/). Click **Demo as project owner** or **Demo as applicant** to look around with sample data, no account needed.
- **Build & Tests:** Passing integration tests covering authentication, route routing, and CSRF protection.
- **Deployment:** Hosted on Render with a cloud MongoDB instance.

---

## 🛠️ Tech Stack

### Backend

- **Runtime:** Node.js (v20+)
- **Framework:** Express 5 (leveraging advanced routing features, path param handling, and robust error management)
- **Validation:** Joi (schema-based object validation for projects, user registrations, and enrollments)
- **Task Wrapping:** Custom asynchronous wrappers (`wrapAsync`) to catch and forward unhandled exceptions to global handlers.

### Frontend

- **Templating Engine:** EJS (Embedded JavaScript) with `ejs-mate` for structural layout injection and blocks
- **Styling:** Bootstrap 5 plus a custom CSS design system (CSS variables for colour, type and spacing)
- **Integrations:** Tagify for tech-stack tag input; CDN assets are version-pinned with Subresource Integrity hashes

### Database

- **Engine:** MongoDB (NoSQL Document Store)
- **ODM:** Mongoose (v9+)
- **Session Store:** Connect Mongo (`connect-mongo` for database-backed session persistence)

### Security & Middleware

- **Security Headers:** Helmet.js (with custom Content Security Policy configuration for external CDNs)
- **Brute-Force Protection:** Express Rate Limit on login and signup submissions
- **State Security:** Custom cryptographically secure session-linked CSRF token protection
- **Redirect Security:** Relative-path sanitizers to prevent open-redirect vulnerabilities

### Testing

- **Testing Suite:** Jest + Supertest (integration testing suite)

---

## 🌟 Key Features

1. **Robust Authentication Workflow:** Secure login, signup, and logout powered by Passport.js using the Local Strategy. Credentials are safe, salted, and hashed using PBKDF2.
2. **Project Lifecycle Management (CRUD):** Complete project management where owners can create, view, update, and delete projects. Handles tag-based inputs (tech stacks) cleanly.
3. **Advanced Search & Discovery:**
   - **Full-Text Natural Language Search:** Custom MongoDB Text Index with field weights (`title: 10`, `techStack: 5`, `description: 1`) to provide relevance-based matching.
   - **Dynamic Filters:** Drill down listings by team status (`All`, `Open` - spots available, `Full` - capacity reached) and specific technology tags.
   - **Multi-criteria Sorting:** Sort listings dynamically by Relevance, Newest, Oldest, or Maximum Team Size.
   - **Server-Side Pagination:** Streamlined database-level offsets (6 projects per page) preventing heavy data payloads.
4. **Team Enrollment Workflow:**
   - Applicants apply to join a project with custom messages and a list of up to 10 skills.
   - Double-application protection ensures a user can apply only once per project.
   - Project owners see a live count badge of pending enrollment requests across all their projects.
   - Automatic team-capacity validation checks if spots are still available prior to accepting new members.
5. **Private Team Discussions:** A secure discussion board nested under each project. Only the project owner and accepted team members can access this area, write posts, and view history. Message deletion is strictly limited to the author or the project owner.
6. **Dynamic Aggregated Statistics:** An interactive "Getting Started" page presenting platform stats (Total Users, Total Projects, and Unique Technologies) kept in sync with atomic updates in Mongoose middleware hooks and recounted on every start.
7. **One-Click Demo:** Visitors can try the app as a project owner or an applicant without signing up. Each visitor gets a private copy of the sample data, can switch roles to see both sides of an application, and everything is deleted after 24 hours.

---

## 📐 Architecture Decisions

- **MVC Structural Pattern:** The codebase is decoupled into Models (Mongoose schemas), Views (EJS template files), and Controllers/Routes (Express routers), maximizing maintainability.
- **Nested Routing:** Leveraged Express's `mergeParams: true` capability to cleanly nest enrollment and discussion routes under the parent project route.
  - _Example:_ `/projects/:id/enrollment-requests` inherits the `:id` parameter seamlessly.
- **Database-Level Array Operations:** Rather than loading large document arrays into server memory to check team sizes, Project Hub checks capacity directly inside MongoDB queries using `$expr`, `$size`, and `$add`.
- **Mitigation of N+1 Query Problems:** The user dashboard (`/user/my-projects`) uses a MongoDB Aggregation Pipeline to query all pending enrollment requests for all owned projects in a single database round-trip, avoiding multiple sequential queries.
- **Isolated, Self-Deleting Demo Data:** Every demo document carries a sandbox id and an expiry date. One `router.param` check on `/projects/:id` keeps demo and real projects apart on every route, and MongoDB TTL indexes delete expired data, so there is no cleanup job.

---

## 🗄️ Database Design

The schema is built on **4 collections** (plus the session store) with strategic indexes to optimize query speed and enforce data integrity.

```mermaid
erDiagram
    USER ||--o{ PROJECT : "owns"
    USER ||--o{ ENROLLMENT-REQUEST : "submits"
    USER ||--o{ MESSAGE : "writes"
    PROJECT ||--o{ ENROLLMENT-REQUEST : "receives"
    PROJECT ||--o{ MESSAGE : "contains"

    PROJECT {
        ObjectId id PK
        String title
        String description
        String Array techStack
        Date date
        ObjectId owner FK
        Number maxTeamSize
        Object Array teamMembers
    }

    USER {
        ObjectId id PK
        String username
        String email
        String hash
        String salt
    }

    ENROLLMENT-REQUEST {
        ObjectId id PK
        ObjectId project FK
        ObjectId user FK
        String message
        String Array skills
        String status
        Date createdAt
    }

    MESSAGE {
        ObjectId id PK
        ObjectId project FK
        ObjectId author FK
        String content
        Date createdAt
    }

    LIFETIME-STATS {
        ObjectId id PK
        Number totalUsers
        Number totalProjects
        Number totalTechStacks
        String Array allTechStacks
    }
```

### Strategic Indexes Implemented

- **Full-Text Index:** Created on `Project` (`{ title: "text", description: "text", techStack: "text" }`) with custom weights for advanced search.
- **Unique Compound Index:** Configured on `EnrollmentRequest` (`{ project: 1, user: 1 }`) to enforce at the database level that no user can apply to the same project twice.
- **Query Optimization Index:** Created on `EnrollmentRequest` (`{ status: 1, project: 1 }`) to speed up pending request listings for project owners.
- **Discussion Chronology Index:** Configured on `Message` (`{ project: 1, createdAt: 1 }`) to fetch and display channel discussions efficiently in chronological order.

---

## 🔒 Authentication & Security

- **Passport Local Authentication:** Manages signup, login, and logout. Passwords are automatically hashed and salted (using PBKDF2) before hitting the database.
- **Session-Based State Security (CSRF):** Implemented a custom cryptographically secure CSRF middleware. State-changing requests (`POST`, `PUT`, `DELETE`) are verified against a random session token submitted in the request body (`_csrf`) or header (`x-csrf-token`).
- **HTTP Header Protection:** Powered by `helmet()`, injecting Content Security Policies (CSP), HSTS, and X-Content-Type-Options to protect clients from XSS and clickjacking.
- **Brute-Force & Rate Limiting:** Enforces an `express-rate-limit` on the `/login` and `/signup` routes (max 20 attempts per 15 minutes per IP) to mitigate brute-force credential stuffing.
- **Open-Redirect Protection:** Sanitizes redirect targets in the post-login middleware (`saveRedirectUrl`). Ensures the target URL starts with a single `/` and not `//`, preventing attackers from hijacking redirects to malicious domains.
- **Object ID Casting Guard:** Validates parameters against `mongoose.Types.ObjectId.isValid()` within middleware, preventing Mongoose casting errors from crashing the Node.js runtime on malicious or malformed query requests.

---

## 🔌 API Endpoints Overview

| Method     | Endpoint                                    | Description                                          | Access Guard                   |
| :--------- | :------------------------------------------ | :--------------------------------------------------- | :----------------------------- |
| **GET**    | `/getting-started`                          | Landing page showing platform stats                  | Public                         |
| **GET**    | `/signup` \| `/login`                       | Render authentication forms                          | Public                         |
| **POST**   | `/signup` \| `/login`                       | Handle registration and authentication               | Public (Rate Limited)          |
| **POST**   | `/demo/:role`                               | Start the demo as `owner` or `applicant`, or switch  | Public (Rate Limited)          |
| **POST**   | `/logout`                                   | Log user out and destroy session                     | Authenticated (CSRF)           |
| **GET**    | `/projects`                                 | View, search, sort, and paginate projects            | Public                         |
| **POST**   | `/projects`                                 | Create a new project                                 | Authenticated Users            |
| **GET**    | `/projects/new`                             | Form to create a new project                         | Authenticated Users            |
| **GET**    | `/projects/user/my-projects`                | Dashboard of owned projects + pending request counts | Authenticated Users            |
| **GET**    | `/projects/:id`                             | Detailed project view & team status                  | Public                         |
| **GET**    | `/projects/:id/edit`                        | Form to modify project details                       | Project Owner Only             |
| **PUT**    | `/projects/:id`                             | Update project details                               | Project Owner Only             |
| **DELETE** | `/projects/:id`                             | Delete project and clean up enrollments              | Project Owner Only             |
| **POST**   | `/projects/:id/enroll`                      | Submit a request to join a project team              | Authenticated Users            |
| **GET**    | `/projects/:id/enrollment-requests`         | View pending joining requests                        | Project Owner Only             |
| **POST**   | `/projects/:id/enrollment/:enrollId/accept` | Accept request and add applicant to team             | Project Owner Only             |
| **POST**   | `/projects/:id/enrollment/:enrollId/reject` | Reject joining request                               | Project Owner Only             |
| **DELETE** | `/projects/:id/team-members/:userId`        | Discard/Remove a member from the team                | Project Owner Only             |
| **GET**    | `/my-enrollments`                           | Dashboard showing current user's applications        | Authenticated Users            |
| **GET**    | `/projects/:id/discussion`                  | Fetch private team discussions                       | Project Owner / Member         |
| **POST**   | `/projects/:id/discussion`                  | Post discussion message                              | Project Owner / Member         |
| **DELETE** | `/projects/:id/discussion/:messageId`       | Delete discussion post                               | Message Author / Project Owner |

---

## 🏆 Challenges Faced & Solutions

### 1. Race Conditions in Aggregated Platform Statistics

- **The Challenge:** To display stats on `/getting-started`, the app tracks counts in a `LifetimeStats` document. In high-concurrency environments (e.g. multiple concurrent signups), read-then-write updates like `stats.totalUsers = count` led to stale counts and overwritten totals.
- **The Solution:** Leveraged MongoDB's atomic updates using `$inc` (for counting) and `$addToSet` (for adding unique items to arrays) inside Mongoose post-save/delete middleware hooks (`findOneAndUpdate`). This guarantees that increments are executed as a single atomic operation directly inside the database engine.

### 2. The N+1 Query Problem on the Owner Dashboard

- **The Challenge:** The dashboard needs to display all projects owned by the user, along with the count of pending joining requests for _each_ project. Performing a query to fetch the projects, and then running a loop to run `EnrollmentRequest.countDocuments()` for each project ID, caused massive database overhead (N+1 database round-trips).
- **The Solution:** Implemented a single Mongoose Aggregation Pipeline (`EnrollmentRequest.aggregate`) using `$match` to select requests belonging to the user's projects, followed by `$group` to aggregate and sum counts by `project`. This reduced N database operations down to one highly efficient query.

### 3. Open Redirect Vulnerability in Authenticated Route Redirection

- **The Challenge:** The platform uses a session variable `redirectUrl` to redirect users back to the page they were trying to access before being prompted to log in. However, if an attacker passed an absolute external URL (e.g. `http://malicious-site.com`), the application would redirect the user outside the ecosystem, facilitating phishing attacks.
- **The Solution:** Added strict validation inside the `saveRedirectUrl` middleware. The target URL is inspected to ensure it is relative (begins with a single `/` and does not begin with `//`), preventing absolute external redirection while safely routing relative application paths.

### 4. CSRF Protection Blocking Automated Integration Tests

- **The Challenge:** Adding custom session-based CSRF protection broke Jest integration tests. Since POST requests from `supertest` lacked a valid session-matched token, the server rejected them with a `403 Forbidden` error.
- **The Solution:** Set up the test suite to use a stateful agent (`request.agent(app)`) to persist cookies. The test first makes a `GET` request to `/login` to initialize the session, parses the rendered HTML using regular expressions to extract the CSRF token, and then passes the token along with the request payload in subsequent test POSTs.

---

## 🚀 Installation & Local Setup

### Prerequisites

- Node.js (v20 or higher)
- MongoDB running locally or remotely

### Steps

1. **Clone the Repository:**

   ```bash
   git clone https://github.com/NITHINradarapu/projectHub.git
   cd projectHub
   ```

2. **Install Dependencies:**

   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Create a `.env` file in the root directory:

   ```bash
   cp .env.example .env
   ```

   Update the variables inside `.env`:

   ```env
   MONGO_URL=mongodb://localhost:27017/projecthub
   SESSION_SECRET=your_super_secret_session_key
   PORT=3000
   NODE_ENV=development
   ```

4. **Run the Database:**
   Ensure your local MongoDB instance is active:

   ```bash
   mongod
   ```

5. **Start the Application:**
   For development (hot-reloading via Nodemon):

   ```bash
   npm run dev
   ```

   For production:

   ```bash
   npm start
   ```

6. **Access the App:**
   Open [http://localhost:3000](http://localhost:3000) in your web browser.

---

## 🐳 Running with Docker

You can run Project Hub completely containerized with Docker & Docker Compose (no local Node.js or MongoDB installation required).

### Option A: Complete Stack (App + Local MongoDB)

Create a `.env` file with a `SESSION_SECRET` first (`cp .env.example .env`, then change the value). Compose refuses to start without one, so the app never runs with a publicly known secret.

Start both the Project Hub application and a MongoDB database container with a single command:

```bash
docker compose up --build
```

- Web App: [http://localhost:3000](http://localhost:3000)
- Database: Automatically created and stored in a persistent Docker volume (`mongo-data`).

To run in the background (detached mode):
```bash
docker compose up -d
```

To stop containers:
```bash
docker compose down
```

### Option B: Development Mode (Hot Reloading)

To develop inside Docker with live file reloading (via Nodemon volume mounts):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

### Option C: Build & Run App Only (e.g. Using MongoDB Atlas)

If using Dockerfile directly with an external database:

```bash
# Build the Docker image
docker build -t projecthub .

# Run the container
docker run -p 3000:3000 \
  -e MONGO_URL="your_mongodb_connection_string" \
  -e SESSION_SECRET="your_session_secret" \
  projecthub
```

---

## 🧪 Testing Suite

The project includes integration tests covering routing, redirect validations, and security middlewares.

Run the test suite using Jest:

```bash
npm test
```

The tests never touch the database in `.env`. By default they start a temporary local `mongod` with an empty data directory and remove it afterwards, so MongoDB must be installed (set `MONGOD_BIN` if `mongod` is not on your `PATH`). To use an existing disposable database instead, set `MONGO_URL_TEST`.

---

## 📄 License & Author

- **License:** ISC
- **Author:** [Radarapu Nithin](https://github.com/NITHINradarapu)
