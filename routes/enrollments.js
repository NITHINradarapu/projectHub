const express = require('express');
const router = express.Router({ mergeParams: true }); // mergeParams to access :id from parent route
const EnrollmentRequest = require('../models/enrollmentRequest');
const Project = require('../models/project');
const { isLoggedIn, isOwner, validateIdParam, safeBackUrl } = require('../middleware');
const { enrollmentSchema } = require('../schemas');
const wrapAsync = require('../utils/wrapAsync');
const { demoFields } = require('../utils/demoSandbox');

router.param('enrollId', validateIdParam('enrollment request'));
router.param('userId', validateIdParam('user'));

// Joi validation middleware for enrollment
const validateEnrollment = (req, res, next) => {
    const { error } = enrollmentSchema.validate(req.body);
    if (error) {
        const msg = error.details.map(el => el.message).join(', ');
        req.flash('error', msg);
        return res.redirect(safeBackUrl(req, `/projects/${req.params.id}`));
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
    
    // Check if user is the owner
    if (project.owner.equals(req.user._id)) {
        req.flash('error', 'You cannot enroll in your own project!');
        return res.redirect(`/projects/${id}`);
    }

    // Check if team is full
    const currentTeamSize = 1 + project.teamMembers.length; // 1 for owner
    if (currentTeamSize >= project.maxTeamSize) {
        req.flash('error', 'This project team is already full!');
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

    // Same limits as the model, reported as a flash message instead of a 500
    if (skills.length > 10 || skills.some(skill => skill.length > 50)) {
        req.flash('error', 'You can list at most 10 skills, each up to 50 characters.');
        return res.redirect(`/projects/${id}`);
    }
    
    const enrollmentRequest = new EnrollmentRequest({
        project: id,
        user: req.user._id,
        message: req.body.message || '',
        skills: skills,
        ...demoFields(req.user)
    });
    
    try {
        await enrollmentRequest.save();
    } catch (e) {
        // A double-click can send two requests at once; the unique index stops
        // the second one, which should read as "already applied", not a 500.
        if (e.code === 11000) {
            req.flash('error', 'You have already submitted an enrollment request for this project!');
            return res.redirect(`/projects/${id}`);
        }
        throw e;
    }
    req.flash('success', 'Enrollment request submitted successfully! Wait for the owner to review.');
    res.redirect(`/projects/${id}`);
}));

// View all enrollment requests for a project (owner only)
const ENROLLMENT_LIMIT = 10;
router.get('/enrollment-requests', isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }

    // Pagination
    const totalRequests = await EnrollmentRequest.countDocuments({ project: id, status: 'pending' });
    const totalPages = Math.max(1, Math.ceil(totalRequests / ENROLLMENT_LIMIT));
    let page = parseInt(req.query.page) || 1;
    if (page < 1) page = 1;
    if (page > totalPages) page = totalPages;
    const skip = (page - 1) * ENROLLMENT_LIMIT;
    
    const enrollmentRequests = await EnrollmentRequest.find({ 
        project: id,
        status: 'pending'
    }).populate('user').sort({ createdAt: -1 }).skip(skip).limit(ENROLLMENT_LIMIT);
    
    res.render('listings/enrollment-requests.ejs', { project, enrollmentRequests, currentPage: page, totalPages });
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

    // Only pending requests can be decided; otherwise a rejected/accepted one
    // could be flipped and leave the team out of sync with the request status.
    if (enrollmentRequest.status !== 'pending') {
        req.flash('error', 'This request has already been reviewed.');
        return res.redirect(`/projects/${id}/enrollment-requests`);
    }

    // Atomically add user to team ONLY if team is not full and user is not already a member.
    // This prevents race conditions where concurrent accepts could exceed maxTeamSize.
    const updatedProject = await Project.findOneAndUpdate(
        {
            _id: id,
            // Guard: current team size (owner + members) must be less than max
            $expr: { $lt: [{ $add: [1, { $size: "$teamMembers" }] }, "$maxTeamSize"] },
            // Guard: user must not already be a team member
            "teamMembers.user": { $ne: enrollmentRequest.user }
        },
        {
            $push: {
                teamMembers: {
                    user: enrollmentRequest.user,
                    role: 'member',
                    joinedAt: new Date()
                }
            }
        },
        { returnDocument: 'after' }
    );

    if (!updatedProject) {
        // Either project not found, team is full, or user is already a member
        const project = await Project.findById(id);
        if (!project) {
            req.flash('error', 'Project not found!');
            return res.redirect('/projects');
        }
        const alreadyMember = project.teamMembers.some(member =>
            member.user.equals(enrollmentRequest.user)
        );
        if (alreadyMember) {
            req.flash('error', 'User is already a team member!');
        } else {
            req.flash('error', 'Team is already full! Cannot accept more members.');
        }
        return res.redirect(`/projects/${id}/enrollment-requests`);
    }
    
    // Update status to accepted
    enrollmentRequest.status = 'accepted';
    await enrollmentRequest.save();
    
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

    // Only pending requests can be decided; otherwise a rejected/accepted one
    // could be flipped and leave the team out of sync with the request status.
    if (enrollmentRequest.status !== 'pending') {
        req.flash('error', 'This request has already been reviewed.');
        return res.redirect(`/projects/${id}/enrollment-requests`);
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
    
    // Only act on actual members; otherwise this would also wipe a
    // non-member's (e.g. rejected) request and let them re-apply.
    const isMember = project.teamMembers.some(member => member.user.equals(userId));
    if (!isMember) {
        req.flash('error', 'That user is not a member of this team.');
        return res.redirect(`/projects/${id}`);
    }

    project.teamMembers = project.teamMembers.filter(member =>
        !member.user.equals(userId)
    );

    await project.save();

    // Drop their old (accepted) request too: the unique project+user index
    // would otherwise block them from ever applying to this project again.
    await EnrollmentRequest.deleteOne({ project: id, user: userId });
    
    req.flash('success', 'Team member removed successfully.');
    res.redirect(`/projects/${id}`);
}));

module.exports = router;
