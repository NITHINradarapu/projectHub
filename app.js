require("dotenv").config();


const express = require('express');
const app = express();
const port = process.env.PORT || 3000;

const methodOverride = require("method-override");

const mongoose = require("mongoose");

const session = require("express-session");
const MongoStore = require('connect-mongo');
const flash = require("connect-flash");
const ExpressError = require('./utils/ExpressError');
const path = require("path");
const ejsMate = require("ejs-mate");

const projectRoutes = require('./routes/projects');
const userRoutes = require('./routes/user');
const myEnrollmentsRoutes = require('./routes/my-enrollments');
const Project = require('./models/project');
const EnrollmentRequest = require('./models/enrollmentRequest');

const MONGO_URL = process.env.MONGO_URL;
// passport setup
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");
const LifetimeStats = require('./models/LifetimeStats');

// Initialize Lifecycle Stats if they don't exist
async function initStats() {
    try {
        const stats = await LifetimeStats.findOne({});
        if (!stats) {
            console.log("Initializing LifetimeStats...");
            const userCount = await User.countDocuments({});
            const projectCount = await Project.countDocuments({});
            const allTechStacks = await Project.distinct('techStack');

            await LifetimeStats.create({
                totalUsers: userCount,
                totalProjects: projectCount,
                totalTechStacks: allTechStacks.length,
                allTechStacks: allTechStacks
            });
            console.log("✓ LifetimeStats initialized");
        }
    } catch (err) {
        console.error("✗ Error initializing stats:", err.message);
    }
}


// Database connection
main().then(() => {
    console.log("✓ Connected to MongoDB");
}).catch((err) => {
    console.error("✗ MongoDB connection error:", err.message);
    process.exit(1); // Exit if database connection fails
});

async function initGuest() {
    try {
        const existing = await User.findByUsername('guest');
        if (!existing) {
            const guest = new User({ email: 'guest@projecthub.com', username: 'guest' });
            await User.register(guest, 'guest123');
            console.log("✓ Guest user created");
        }
    } catch (err) {
        console.error("✗ Error seeding guest user:", err.message);
    }
}

async function main() {
    await mongoose.connect(MONGO_URL);
    await initStats();
    await initGuest();
}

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

const sessionOptions = {
    store,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production'
    }
};

app.use(session(sessionOptions));
app.use(flash());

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
app.use('/', userRoutes);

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

    res.status(statusCode).render('error.ejs', { err });
});

app.listen(port, () => {
    console.log(`App is listening on port ${port}`);
})

