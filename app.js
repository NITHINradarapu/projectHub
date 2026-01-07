const express = require('express');
const app = express();
const port = 3000;
const methodOverride = require("method-override");
const mongoose = require("mongoose");
const session = require("express-session");
const flash = require("connect-flash");
const ExpressError = require('./utils/ExpressError');
const path = require("path");
const ejsMate = require("ejs-mate");

const projectRoutes = require('./routes/projects');
const userRoutes = require('./routes/user');
const enrollmentRoutes = require('./routes/enrollments');
const myEnrollmentsRoutes = require('./routes/my-enrollments');
const Project = require('./models/project');
const EnrollmentRequest = require('./models/enrollmentRequest');

const MONGO_URL = "mongodb://127.0.0.1:27017/projectHub";
// passport setup
const passport = require("passport");
const LocalStrategy = require("passport-local");
const User = require("./models/user.js");


// READ -> why the function is called before initialization
main().then(() => {
    console.log("connected to DB");
}).catch((err) => {
    console.log(err)
})
async function main(){
    await mongoose.connect(MONGO_URL);
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({extended:true}));
app.use(methodOverride("_method"));
app.engine('ejs', ejsMate);
app.use(express.static(path.join(__dirname, '/public')));

// Session Configuration
const sessionOptions = {
    secret: "mysupersecretcode",
    resave: false,
    saveUninitialized: true,
    cookie: {
        expires: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: true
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
    try {
        res.locals.success = req.flash('success');
        res.locals.error = req.flash('error');
        res.locals.currentUser = req.user;
        
        // Count pending enrollment requests for user's projects
        if (req.user) {
            try {
                const userProjects = await Project.find({ owner: req.user._id });
                const projectIds = userProjects.map(p => p._id);
                const pendingCount = await EnrollmentRequest.countDocuments({
                    project: { $in: projectIds },
                    status: 'pending'
                });
                res.locals.pendingRequestsCount = pendingCount;
            } catch (err) {
                res.locals.pendingRequestsCount = 0;
            }
        } else {
            res.locals.pendingRequestsCount = 0;
        }
        
        next();
    } catch (err) {
        next(err);
    }
});

// Routes
app.get('/', (req,res) => {
    res.redirect("/getting-started");
});

app.use('/my-enrollments', myEnrollmentsRoutes);
app.use('/projects', projectRoutes);
app.use('/projects/:id', enrollmentRoutes);
app.use('/', userRoutes);

// 404 Handler - Catch all unmatched routes
app.use((req, res, next) => {
    next(new ExpressError('Page Not Found', 404));
});

// Global Error Handler
app.use((err, req, res, next) => {
    const { statusCode = 500 } = err;
    if (!err.message) err.message = 'Something went wrong!';
    res.status(statusCode).render('error.ejs', { err });
});

//test route
// app.get('/test',async (req,res) => {
//     let sampleProject = new Project({
//         title:"Project 1",
//         description:"This is a sample project",
//         date:new Date()
//     });
//     await sampleProject.save();
//     console.log("sample was saved");
//     res.send("Sample tested");
// })

app.listen(port , () => {
    console.log(`App is listening on port ${port}`);
})

