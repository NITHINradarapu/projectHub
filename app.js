require("dotenv").config();

// Validate required environment variables at startup
const requiredEnvVars = ['MONGO_URL', 'SESSION_SECRET'];
for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
        console.error(`FATAL: ${envVar} is not set. Check your .env file.`);
        process.exit(1);
    }
}


const express = require('express');
const app = express();
const port = process.env.PORT || 3000;

const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const morgan = require("morgan");
const { csrfProtection } = require("./middleware");

const methodOverride = require("method-override");

const mongoose = require("mongoose");


const session = require("express-session");
// connect-mongo v6 exports a namespace object, so MongoStore is a named export.
// (In v4/v5 the module itself carried .create(); requiring it directly now
// yields an object with no .create and the app crashes on boot.)
const { MongoStore } = require('connect-mongo');
const flash = require("connect-flash");
const ExpressError = require('./utils/ExpressError');
const path = require("path");
const ejsMate = require("ejs-mate");

const projectRoutes = require('./routes/projects');
const userRoutes = require('./routes/user');
const demoRoutes = require('./routes/demo');
const myEnrollmentsRoutes = require('./routes/my-enrollments');
const Project = require('./models/project');
const EnrollmentRequest = require('./models/enrollmentRequest');

const MONGO_URL = process.env.MONGO_URL;
// passport setup
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");
const LifetimeStats = require('./models/LifetimeStats');

// Recount LifetimeStats from the real data on every start. The model hooks keep
// it current while the app runs, but anything that bypasses them (deleting in
// Atlas, older versions of the hooks) used to leave the homepage numbers wrong
// for good. Demo data is not counted.
async function syncStats() {
    try {
        const real = { demoSandbox: null };
        const [totalUsers, totalProjects, allTechStacks] = await Promise.all([
            User.countDocuments(real),
            Project.countDocuments(real),
            Project.distinct('techStack', real)
        ]);
        await LifetimeStats.updateOne(
            {},
            { $set: { totalUsers, totalProjects, allTechStacks, totalTechStacks: allTechStacks.length } },
            { upsert: true }
        );
        console.log("✓ LifetimeStats synced");
    } catch (err) {
        console.error("✗ Error syncing stats:", err.message);
    }
}


// Database connection
main().then(() => {
    console.log("✓ Connected to MongoDB");
}).catch((err) => {
    console.error("✗ MongoDB connection error:", err.message);
    process.exit(1); // Exit if database connection fails
});

async function main() {
    await mongoose.connect(MONGO_URL);
    await syncStats();
}

app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// Configure helmet with custom CSP to support CDNs used in EJS templates
app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                // No 'unsafe-inline': all page scripts live in /public/js
                scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
                styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
                fontSrc: ["'self'", "https://cdn.jsdelivr.net", "https://fonts.gstatic.com"],
                imgSrc: ["'self'", "data:"],
                connectSrc: ["'self'"],
                objectSrc: ["'none'"],
                upgradeInsecureRequests: [],
            },
        },
    })
);

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 20, // Limit each IP to 20 requests per window
    message: "Too many attempts from this IP, please try again after 15 minutes",
    standardHeaders: true,
    legacyHeaders: false,
    // The integration tests log in far more than 20 times from one IP
    skip: () => process.env.NODE_ENV === 'test',
});
// Only count credential submissions, not visits to the login/signup pages
app.post("/login", authLimiter);
app.post("/signup", authLimiter);

// Starting a demo writes a set of sample documents, so cap it separately:
// a shared limit would let demo clicks lock someone out of /login.
app.use("/demo", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    message: "Too many demo sessions from this IP, please try again after 15 minutes",
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
}));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: true }));
app.use(methodOverride("_method"));
app.engine('ejs', ejsMate);
app.use(express.static(path.join(__dirname, '/public')));

// Session Configuration
const store = MongoStore.create({
    mongoUrl: MONGO_URL,
    touchAfter: 24 * 3600, // lazy update: only save session once per day unless data changes
});

store.on('error', (err) => {
    console.error('Session store error:', err.message);
});

// Exposed so tests can close the store's connection on teardown
app.set("sessionStore", store);

// Number of reverse proxies in front of the app (Render, Nginx, ...). Defaults to 1;
// set TRUST_PROXY=0 when clients connect directly, or X-Forwarded-For can be
// spoofed to dodge the login rate limit.
function parseTrustProxy(value) {
    if (value === undefined || value === "") return 1;
    if (value === "true") return true;
    if (value === "false") return false;
    if (/^\d+$/.test(value)) return Number(value);
    return value; // e.g. "loopback" or a list of proxy IPs
}
app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY));

// Secure cookies are only sent over HTTPS. Default to secure in production;
// COOKIE_SECURE=false allows plain-HTTP setups such as the local Docker stack.
const cookieSecure = process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === "true"
    : process.env.NODE_ENV === "production";

const sessionOptions = {
    store,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        httpOnly: true,
        secure: cookieSecure,
        sameSite: 'lax'
    }
};

app.use(session(sessionOptions));
app.use(flash());
app.use(csrfProtection);


// passport initialization
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// Flash messages middleware
app.use(async (req, res, next) => {
    // Set these first, always - even if there's an error later
    res.locals.success = req.flash('success');
    res.locals.error = req.flash('error');
    res.locals.currentUser = req.user;
    res.locals.pendingRequestsCount = 0;

    // Count pending enrollment requests for user's projects
    if (req.user) {
        try {
            const userProjects = await Project.find({ owner: req.user._id }).select('_id').lean();
            const projectIds = userProjects.map(p => p._id);
            const pendingCount = await EnrollmentRequest.countDocuments({
                project: { $in: projectIds },
                status: 'pending'
            });
            res.locals.pendingRequestsCount = pendingCount;
        } catch (err) {
            // Silent fail - pendingRequestsCount already set to 0
            console.error('Error counting pending requests:', err.message);
        }
    }

    next();
});

// Routes
app.get('/', (req, res) => {
    res.redirect("/getting-started");
});

app.use('/my-enrollments', myEnrollmentsRoutes);
app.use('/projects', projectRoutes);
app.use('/demo', demoRoutes);
app.use('/', userRoutes);

// Silently handle favicon requests (browsers request this automatically)
app.get('/favicon.ico', (req, res) => res.status(204).end());

// 404 Handler - Catch all unmatched routes
app.use((req, res, next) => {
    next(new ExpressError('Page Not Found', 404));
});

// Global Error Handler
app.use((err, req, res, next) => {
    const { statusCode = 500 } = err;
    if (!err.message) err.message = 'Something went wrong!';

    // Log error in development
    if (process.env.NODE_ENV !== 'production') {
        console.error('Error:', err.message);
        console.error('Stack:', err.stack);
    }

    // Ensure common layout variables are defined even if error occurs early
    res.locals.currentUser = req.user || null;
    res.locals.success = req.flash ? req.flash('success') : [];
    res.locals.error = req.flash ? req.flash('error') : [];
    res.locals.pendingRequestsCount = 0;
    res.locals.csrfToken = res.locals.csrfToken || (req.session && req.session.csrfToken) || '';

    // Don't leak internal error details (e.g. database messages) in production
    const message = statusCode >= 500 && process.env.NODE_ENV === 'production'
        ? 'Something went wrong!'
        : err.message;

    res.status(statusCode).render('error.ejs', { err, message });
});

if (require.main === module) {
    app.listen(port, () => {
        console.log(`App is listening on port ${port}`);
    });
}

module.exports = app;

