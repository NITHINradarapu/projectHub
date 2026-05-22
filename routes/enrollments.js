const express = require('express');
const router = express.Router({ mergeParams: true }); // mergeParams to access :id from parent route
const EnrollmentRequest = require('../models/enrollmentRequest');
const Project = require('../models/project');
const wrapAsync = require('../utils/wrapAsync');
const { isLoggedIn, isOwner } = require('../middleware');
const { enrollmentSchema } = require('../schemas');

// Joi validation middleware for enrollment
const validateEnrollment = (req, res, next) => {
    const { error } = enrollmentSchema.validate(req.body);
    if (error) {
        const msg = error.details.map(el => el.message).join(', ');
        req.flash('error', msg);
        return res.redirect(req.get('Referer') || `/projects/${req.params.id}`);
    }
    next();
};

// Submit enrollment request
router.post('/enroll', isLoggedIn, validateEnrollment, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    
    // Check if team is full
    const currentTeamSize = 1 + project.teamMembers.length; // 1 for owner
    if (currentTeamSize >= project.maxTeamSize) {
        req.flash('error', 'This project team is already full!');
        return res.redirect(`/projects/${id}`);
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
    const skills = req.body.skills 
        ? req.body.skills.split(',').map(skill => skill.trim()).filter(skill => skill.length > 0)
        : [];
    
    const enrollmentRequest = new EnrollmentRequest({
        project: id,
        user: req.user._id,
        message: req.body.message || '',
        skills: skills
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
     
    // Ensure request belongs to the correct project
    if (!enrollmentRequest.project.equals(id)) {
        req.flash('error', 'Unauthorized action!');
        return res.redirect(`/projects/${id}`);
    }

    // Get project and check team size
    const project = await Project.findById(id);
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    
    // Check if team is full
    const currentTeamSize = 1 + project.teamMembers.length; // 1 for owner
    if (currentTeamSize >= project.maxTeamSize) {
        req.flash('error', 'Team is already full! Cannot accept more members.');
        return res.redirect(`/projects/${id}/enrollment-requests`);
    }
    
    // Check if user is not already in team
    const alreadyMember = project.teamMembers.some(member => 
        member.user.equals(enrollmentRequest.user)
    );
    
    if (alreadyMember) {
        req.flash('error', 'User is already a team member!');
        return res.redirect(`/projects/${id}/enrollment-requests`);
    }
    
    // Update status to accepted
    enrollmentRequest.status = 'accepted';
    await enrollmentRequest.save();
    
    // Add user to project team members
    project.teamMembers.push({
        user: enrollmentRequest.user,
        role: 'member',
        joinedAt: new Date()
    });
    await project.save();
    
    req.flash('success', 'Enrollment request accepted! User added to team.');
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
    
    // Ensure request belongs to the correct project
    if (!enrollmentRequest.project.equals(id)) {
        req.flash('error', 'Unauthorized action!');
        return res.redirect(`/projects/${id}`);
    }
    
    // Update status to rejected
    enrollmentRequest.status = 'rejected';
    await enrollmentRequest.save();
    
    req.flash('success', 'Enrollment request rejected.');
    res.redirect(`/projects/${id}/enrollment-requests`);
}));

// Remove team member (owner only)
router.delete('/team-members/:userId', isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    const { id, userId } = req.params;
    
    const project = await Project.findById(id);
    
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    
    // Remove team member
    project.teamMembers = project.teamMembers.filter(member => 
        !member.user.equals(userId)
    );
    
    await project.save();
    
    req.flash('success', 'Team member removed successfully.');
    res.redirect(`/projects/${id}`);
}));

module.exports = router;
