const express = require('express');
const router = express.Router();
const Project = require('../models/project');
const wrapAsync = require('../utils/wrapAsync');
const ExpressError = require('../utils/ExpressError');
const { projectSchema } = require('../schemas');
const { isLoggedIn, isOwner, isOwnerOrMember } = require('../middleware');
const EnrollmentRequest = require('../models/enrollmentRequest');
const enrollmentRoutes = require('./enrollments');

// Joi validation middleware
const validateProject = (req, res, next) => {
    const { error } = projectSchema.validate(req.body);
    if (error) {
        const msg = error.details.map(el => el.message).join(', ');
        req.flash('error', msg);
        return res.redirect(req.get('Referer') || '/projects/new');
    }
    next();
};

// READ - Index route that shows all projects 
router.get('/', wrapAsync(async (req, res) => {
    const { filter } = req.query;
    
    let allProjects = await Project.find({}).populate('owner');
    
    // Apply filters
    if (filter === 'open') {
        // Filter projects that are open for enrollment (not team full)
        allProjects = allProjects.filter(project => {
            const currentTeamSize = 1 + project.teamMembers.length;
            return currentTeamSize < project.maxTeamSize;
        });
    } else if (filter === 'full') {
        // Filter projects that are team full
        allProjects = allProjects.filter(project => {
            const currentTeamSize = 1 + project.teamMembers.length;
            return currentTeamSize >= project.maxTeamSize;
        });
    }
    
    // Add team status to each project
    allProjects = allProjects.map(project => {
        const currentTeamSize = 1 + project.teamMembers.length;
        return {
            ...project.toObject(),
            currentTeamSize,
            isTeamFull: currentTeamSize >= project.maxTeamSize
        };
    });
    
    res.render("listings/index.ejs", { allProjects, currentFilter: filter || 'all' });
}));

// My Projects - Show only current user's projects
router.get('/user/my-projects', isLoggedIn, wrapAsync(async (req, res) => {
    const myProjects = await Project.find({ owner: req.user._id }).populate('owner');
    
    // Get pending enrollment count for each project
    const projectsWithCounts = await Promise.all(myProjects.map(async (project) => {
        const pendingCount = await EnrollmentRequest.countDocuments({
            project: project._id,
            status: 'pending'
        });
        return {
            ...project.toObject(),
            pendingCount
        };
    }));
    
    res.render("listings/my-projects.ejs", { myProjects: projectsWithCounts });
}));

// NEW - Show form to create new project
router.get('/new', isLoggedIn, (req, res) => {
    res.render("listings/new.ejs");
});

// CREATE - Add new project to database
router.post('/', isLoggedIn, validateProject, wrapAsync(async (req, res) => {
    const projectData = req.body.project;
    // Convert comma-separated tech stack string to array
    if (projectData.techStack) {
        projectData.techStack = projectData.techStack.split(',').map(tech => tech.trim()).filter(tech => tech);
    }
    const newProject = new Project(projectData);
    newProject.owner = req.user._id;
    await newProject.save();
    req.flash('success', 'Project created successfully!');
    res.redirect("/projects");
}));

// Nest enrollment routes - handles /projects/:id/enroll, /projects/:id/enrollment-requests, etc.
router.use('/:id', enrollmentRoutes);

// SHOW - Display individual project
router.get('/:id', wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id)
        .populate('owner')
        .populate('teamMembers.user');
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    
    // Check if current user has an enrollment request
    let enrollmentRequest = null;
    if (req.user) {
        enrollmentRequest = await EnrollmentRequest.findOne({
            project: id,
            user: req.user._id
        });
    }
    
    // Calculate if team is full (owner + team members)
    const currentTeamSize = 1 + project.teamMembers.length; // 1 for owner
    const isTeamFull = currentTeamSize >= project.maxTeamSize;
    
    res.render("listings/show.ejs", { project, enrollmentRequest, isTeamFull });
}));

// EDIT - Show form to edit project
router.get('/:id/edit', isLoggedIn, isOwnerOrMember, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    if (!project) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    res.render("listings/edit.ejs", { project });
}));

// UPDATE - Update project in database
router.put('/:id', isLoggedIn, isOwnerOrMember, validateProject, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const projectData = req.body.project;
    
    // Prevent updating owner field
    delete projectData.owner;
    delete projectData.teamMembers;
    
    // Convert comma-separated tech stack string to array
    if (projectData.techStack) {
        projectData.techStack = projectData.techStack.split(',').map(tech => tech.trim()).filter(tech => tech);
    }
    
    const updatedProject = await Project.findByIdAndUpdate(id, projectData, {
        runValidators: true,
        new: true
    });
    
    if (!updatedProject) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    req.flash('success', 'Project updated successfully!');
    res.redirect(`/projects/${id}`);
}));

// DELETE - Remove project from database
router.delete('/:id', isLoggedIn, isOwner, wrapAsync(async (req, res) => {
    const { id } = req.params;
    
    // Delete associated enrollment requests first
    await EnrollmentRequest.deleteMany({ project: id });
    
    const deletedProject = await Project.findByIdAndDelete(id);
    if (!deletedProject) {
        req.flash('error', 'Project not found!');
        return res.redirect('/projects');
    }
    req.flash('success', 'Project deleted successfully!');
    res.redirect("/projects");
}));

module.exports = router;
