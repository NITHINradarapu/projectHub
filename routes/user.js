const express = require('express');
const router = express.Router();
const User = require('../models/user');
const wrapAsync = require('../utils/wrapAsync');
const passport = require('passport');
const { saveRedirectUrl } = require('../middleware');
const { userSchema } = require('../schemas');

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

const LifetimeStats = require('../models/LifetimeStats');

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
        req.flash('error', e.message);
        res.redirect('/signup');
    }
}));

// Login - Show form
router.get('/login', (req, res) => {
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

// Guest Login - One-click login for interview demos
router.post('/guest-login', wrapAsync(async (req, res, next) => {
    const guestUser = await User.findByUsername('guest');
    if (!guestUser) {
        req.flash('error', 'Guest account is not available. Please sign up instead.');
        return res.redirect('/login');
    }
    req.login(guestUser, (err) => {
        if (err) {
            return next(err);
        }
        req.flash('success', 'Welcome! You\'re logged in as a Guest 👋');
        res.redirect('/projects');
    });
}));

// Logout
router.get('/logout', (req, res, next) => {
    req.logout((err) => {
        if (err) {
            return next(err);
        }
        req.flash('success', 'You have been logged out successfully!');
        res.redirect('/projects');
    });
});

module.exports = router;