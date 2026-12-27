# Project Hub — working notes

Collaborative platform where users pitch project ideas, form teams via
enrollment requests, and talk in team-only discussion boards.

## Stack

Node 20/22 · Express 5 · MongoDB + Mongoose 9 · EJS + ejs-mate layouts ·
Passport (passport-local-mongoose) · Bootstrap 5 + Bootstrap Icons via CDN.
Server-rendered throughout — there is no client framework and no JSON API.

## Commands

```bash
npm run dev     # nodemon
npm start       # node app.js
npm test        # jest --runInBand (144 integration tests)
```

### Running the tests

`tests/globalSetup.js` gives the suite a throwaway database. It either:

- uses `MONGO_URL_TEST` as-is, or
- spawns a temporary `mongod` on a free port (set `MONGOD_BIN` if it is not on
  `PATH`).

**With no `mongod` installed and no `MONGO_URL_TEST`, the suite cannot run.**
Either install MongoDB locally or point it at a disposable database:

```bash
MONGO_URL_TEST=mongodb://127.0.0.1:27017/projecthub_test npm test
```

`tests/app.test.js` refuses to start unless `MONGO_URL` is a localhost URL or
matches `MONGO_URL_TEST`, so it can never write to the database in `.env`.
Keep that guard.

## Layout

```
app.js          middleware stack, session, passport, error handler
middleware.js   isLoggedIn, isOwner, isOwnerOrMember, validateIdParam,
                csrfProtection, isSafeRedirect, safeBackUrl
schemas.js      Joi request schemas
models/         project, user, enrollmentRequest, message, LifetimeStats,
                demoFields (plugin)
routes/         projects (+ nested enrollments, discussions), user,
                my-enrollments, demo
utils/          demoSandbox.js holds the demo's sample data
views/          EJS; layouts/boilerplate wraps nearly every page
public/js/app.js  ALL page behaviour (see CSP note)
```

`routes/enrollments.js` and `routes/discussions.js` mount under
`/projects/:id` with `mergeParams: true`, so `req.params.id` is the project.

## Conventions

- Every async handler is wrapped in `wrapAsync(...)`; errors go to the global
  handler in `app.js`. Do not add bare `async` route callbacks.
- Mutating routes are guarded by `isLoggedIn` + `isOwner` / `isOwnerOrMember`.
  Adding a route that writes means adding a guard.
- `router.param('id', validateIdParam('project'))` rejects malformed ObjectIds
  before any handler, so Mongoose never throws a CastError as a 500. Any new
  `:someId` param needs the same registration.
- User-facing failures are `req.flash('error', ...)` + a redirect, not a thrown
  error. Reserve `ExpressError` for genuine 4xx/5xx.
- Redirect targets must pass `isSafeRedirect`, or use `safeBackUrl(req, fallback)`
  when sending a user back after a rejected form. Never redirect to a raw
  `Referer`.
- Demo mode: demo documents have `demoSandbox` + `demoExpiresAt` (TTL). A new
  query that lists projects or users must filter on `demoSandbox` (`null` for
  real data), and a new route that creates documents must spread
  `demoFields(req.user)`, or demo data leaks or never expires.
- Validation is layered: Joi in `schemas.js`, then Mongoose schema validators.
  Keep the two in step — a Joi limit without the model limit turns bad input
  into a 500.

## Gotchas

- **CSP forbids inline scripts.** `app.js` sets `scriptSrc: 'self' + jsdelivr`
  with no `unsafe-inline`. Page behaviour goes in `public/js/app.js`; an inline
  `<script>` or `onclick=` will be silently blocked.
- **CSRF is hand-rolled** in `middleware.js`, token in `req.session.csrfToken`.
  Every non-GET form needs `<input type="hidden" name="_csrf" value="<%= csrfToken %>">`.
  Logout is a POST for this reason.
- **Jest needs `--experimental-vm-modules`.** The mongodb driver (7.9+) loads
  `os` with a dynamic `import()`. Jest runs code in a `vm` context, where
  dynamic import is disabled unless Node gets that flag; the driver squashes
  the resulting rejection, so the handshake metadata silently comes out `{}`
  and the server rejects the connection with *Missing required sub-document
  'driver' in the client metadata document*. That is why `npm test` invokes
  jest through `node --experimental-vm-modules` rather than directly. The app
  itself is unaffected — it only bites under Jest.
- **connect-mongo v6 exports a namespace.** Use `const { MongoStore } = require('connect-mongo')`.
  `require('connect-mongo').create` is v4/v5 and throws on boot.
- **`LifetimeStats` is a single denormalised document** maintained by post-save /
  post-findOneAndUpdate / post-findOneAndDelete hooks in `models/project.js` and
  `models/user.js`. `this.isNew` is always false in a post-save hook, hence the
  `_wasNew` flag set in pre-save. Mongoose 9 hooks are async-style — no `next()`.
- **Pipeline updates need `updatePipeline: true` on Mongoose 9.** Passing an
  aggregation pipeline array to `updateOne`/`updateMany` without it throws
  *Cannot pass an array to query updates*. Inside the LifetimeStats hooks the
  `catch` swallows that, so the symptom is a silently stale counter rather
  than an error.
- **Line endings are CRLF** in the working tree. On a Linux checkout set
  `git config core.autocrlf true`, or every file shows as fully modified.
- The global flash middleware in `app.js` runs two queries on **every**
  authenticated request. Keep it cheap, and keep the `Project.owner` index.

## Known scaling limits

Not worth fixing yet, but worth knowing:

- `/projects` calls `Project.distinct('techStack')` on every load — a full scan.
  `LifetimeStats.allTechStacks` already holds the same data.
- `/my-enrollments` is the one list route with no pagination.
- `MongoStore` opens its own connection pool rather than reusing mongoose's.
