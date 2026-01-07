const express = require('express');
const router = express.Router();
const EnrollmentRequest = require('../models/enrollmentRequest');
const wrapAsync = require('../utils/wrapAsync');
const { isLoggedIn } = require('../middleware');

// My Enrollments - Show user's enrollment requests across all projects
router.get('/', isLoggedIn, wrapAsync(async (req, res) => {
    const enrollments = await EnrollmentRequest.find({ user: req.user._id })
        .populate('project')
        .sort({ createdAt: -1 }); // Sort by newest first
    
    res.render('listings/my-enrollments.ejs', { enrollments });
}));

module.exports = router;
