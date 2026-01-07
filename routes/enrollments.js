const express = require('express');
const router = express.Router({ mergeParams: true }); // mergeParams to access :id from parent route
const EnrollmentRequest = require('../models/enrollmentRequest');
const Project = require('../models/project');
const wrapAsync = require('../utils/wrapAsync');
const { isLoggedIn, isOwner } = require('../middleware');

// Submit enrollment request
router.post('/enroll', isLoggedIn, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    
    // Check if user is the owner
    if (project.owner.equals(req.user._id)) {
        req.flash('error', 'You cannot enroll in your own project!');
        return res.redirect(`/projects/${id}`);
    }
    
    // Check if already enrolled
    const existingRequest = await EnrollmentRequest.findOne({
        project: id,
        user: req.user._id
    });
    
    if (existingRequest) {
        req.flash('error', 'You have already submitted an enrollment request for this project!');
        return res.redirect(`/projects/${id}`);
    }
    
    // Create enrollment request
    const enrollmentRequest = new EnrollmentRequest({
        project: id,
        user: req.user._id,
        message: req.body.message || ''
    });
    
    await enrollmentRequest.save();
    req.flash('success', 'Enrollment request submitted successfully! Wait for the owner to review.');
    res.redirect(`/projects/${id}`);
}));

// View all enrollment requests for a project (owner only)
router.get('/enrollment-requests', isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    
    const enrollmentRequests = await EnrollmentRequest.find({ 
        project: id,
        status: 'pending'
    }).populate('user');
    
    res.render('listings/enrollment-requests.ejs', { project, enrollmentRequests });
}));

// Accept enrollment request
router.post('/enrollment/:enrollId/accept', isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    const { id, enrollId } = req.params;
    
    const enrollmentRequest = await EnrollmentRequest.findById(enrollId);
    
    if (!enrollmentRequest) {
        req.flash('error', 'Enrollment request not found!');
        return res.redirect(`/projects/${id}`);
    }
    
    // Update status to accepted
    enrollmentRequest.status = 'accepted';
    await enrollmentRequest.save();
    
    req.flash('success', 'Enrollment request accepted!');
    res.redirect(`/projects/${id}/enrollment-requests`);
}));

// Reject enrollment request
router.post('/enrollment/:enrollId/reject', isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    const { id, enrollId } = req.params;
    
    const enrollmentRequest = await EnrollmentRequest.findById(enrollId);
    
    if (!enrollmentRequest) {
        req.flash('error', 'Enrollment request not found!');
        return res.redirect(`/projects/${id}`);
    }
    
    // Update status to rejected
    enrollmentRequest.status = 'rejected';
    await enrollmentRequest.save();
    
    req.flash('success', 'Enrollment request rejected.');
    res.redirect(`/projects/${id}/enrollment-requests`);
}));

module.exports = router;
