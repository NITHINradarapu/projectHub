const express = require('express');
const router = express.Router();
const User = require('../models/user');
const passport = require('passport');
const { saveRedirectUrl, isSafeRedirect } = require('../middleware');
const { userSchema } = require('../schemas');
const LifetimeStats = require('../models/LifetimeStats');
const wrapAsync = require('../utils/wrapAsync');

// Joi validation middleware for user signup
const validateUser = (req, res, next) => {
    const { error } = userSchema.validate(req.body);
    if (error) {
        const msg = error.details.map(el => el.message).join(', ');
        req.flash('error', msg);
        return res.redirect('/signup');
    }
    next();
};

// Getting Started Page
router.get('/getting-started', wrapAsync(async (req, res) => {
    let stats = await LifetimeStats.findOne({});
    if (!stats) {
        // Fallback if not initialized yet
        stats = {
            totalUsers: 0,
            totalProjects: 0,
            totalTechStacks: 0
        };
    }
    res.render('users/getting-started.ejs', { stats });
}));

// About the Project Page
router.get('/about', (req, res) => {
    res.render('users/about.ejs');
});

// Signup - Show form
router.get('/signup', (req, res) => {
    res.render('users/signup.ejs');
});

// Signup - Create new user
router.post('/signup', validateUser, wrapAsync(async (req, res, next) => {
    try {
        const { username, email, password } = req.body;
        const newUser = new User({ email, username });
        const registeredUser = await User.register(newUser, password);

        // Automatically log in after signup
        req.login(registeredUser, (err) => {
            if (err) {
                return next(err);
            }
            req.flash('success', 'Welcome to Project Hub!');
            res.redirect('/projects');
        });
    } catch (e) {
        // A duplicate email surfaces as a raw MongoDB E11000 error; don't show that to users
        const duplicateEmail = e.code === 11000 && e.keyPattern && e.keyPattern.email;
        req.flash('error', duplicateEmail ? 'An account with that email already exists.' : e.message);
        res.redirect('/signup');
    }
}));

// Login - Show form
router.get('/login', (req, res) => {
    // Links like "Sign In to Apply" pass ?returnTo=/projects/<id> so the user
    // comes back to that page after logging in
    const { returnTo } = req.query;
    if (isSafeRedirect(returnTo)) {
        req.session.redirectUrl = returnTo;
    }
    res.render('users/login.ejs');
});

// Login - Authenticate user
router.post('/login',
    saveRedirectUrl,
    passport.authenticate('local', {
        failureRedirect: '/login',
        failureFlash: true
    }),
    (req, res) => {
        req.flash('success', 'Welcome back!');
        const redirectUrl = res.locals.redirectUrl || '/projects';
        res.redirect(redirectUrl);
    }
);

// Logout (POST + CSRF token, so other sites can't log users out with a link or image)
router.post('/logout', (req, res, next) => {
    req.logout((err) => {
        if (err) {
            return next(err);
        }
        req.flash('success', 'You have been logged out successfully!');
        res.redirect('/projects');
    });
});

module.exports = router;