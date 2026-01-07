const express = require('express');
const router = express.Router();
const User = require('../models/user');
const wrapAsync = require('../utils/wrapAsync');
const passport = require('passport');
const { saveRedirectUrl } = require('../middleware');

// Getting Started Page
router.get('/getting-started', (req, res) => {
    res.render('users/getting-started.ejs');
});

// Signup - Show form
router.get('/signup', (req, res) => {
    res.render('users/signup.ejs');
});

// Signup - Create new user
router.post('/signup', wrapAsync(async (req, res) => {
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