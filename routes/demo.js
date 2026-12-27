const express = require('express');
const router = express.Router();
const User = require('../models/user');
const { DEMO_ROLES, createDemoSandbox } = require('../utils/demoSandbox');
const wrapAsync = require('../utils/wrapAsync');

const LANDING_PAGE = {
    owner: '/projects/user/my-projects',
    applicant: '/projects'
};

// Start the demo as one of the two roles, or switch role inside a running demo
router.post('/:role', wrapAsync(async (req, res, next) => {
    const { role } = req.params;
    if (!DEMO_ROLES.includes(role)) {
        req.flash('error', 'Unknown demo role.');
        return res.redirect('/getting-started');
    }

    // Don't silently sign someone out of their own account
    if (req.user && !req.user.demoSandbox) {
        req.flash('error', 'Sign out of your account first to try the demo.');
        return res.redirect('/projects');
    }

    // Switching keeps the same sandbox, so an application sent as the
    // applicant is waiting for review after switching to the owner.
    let user = null;
    if (req.user) {
        user = await User.findOne({ demoSandbox: req.user.demoSandbox, demoRole: role });
    }
    if (!user) {
        user = (await createDemoSandbox())[role];
    }

    req.login(user, (err) => {
        if (err) return next(err);
        res.redirect(LANDING_PAGE[role]);
    });
}));

module.exports = router;
