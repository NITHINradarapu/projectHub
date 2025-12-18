const express = require('express');
const router = express.Router();
const Project = require('../models/project');
const wrapAsync = require('../utils/wrapAsync');
const ExpressError = require('../utils/ExpressError');
const { projectSchema } = require('../schemas');

// Joi validation middleware
const validateProject = (req, res, next) => {
    const { error } = projectSchema.validate(req.body);
    if (error) {
        const msg = error.details.map(el => el.message).join(', ');
        throw new ExpressError(msg, 400);
    }
    next();
};

// READ - Index route that shows all projects 
router.get('/', wrapAsync(async (req, res) => {
    const allProjects = await Project.find({});
    res.render("listings/index.ejs", { allProjects });
}));

// NEW - Show form to create new project
router.get('/new', (req, res) => {
    res.render("listings/new.ejs");
});

// CREATE - Add new project to database
router.post('/', validateProject, wrapAsync(async (req, res) => {
    const projectData = req.body.project;
    // Convert comma-separated tech stack string to array
    if (projectData.techStack) {
        projectData.techStack = projectData.techStack.split(',').map(tech => tech.trim()).filter(tech => tech);
    }
    const newProject = new Project(projectData);
    await newProject.save();
    res.redirect("/projects");
}));

// SHOW - Display individual project
router.get('/:id', wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    if (!project) {
        throw new ExpressError('Project not found', 404);
    }
    res.render("listings/show.ejs", { project });
}));

// EDIT - Show form to edit project
router.get('/:id/edit', wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    if (!project) {
        throw new ExpressError('Project not found', 404);
    }
    res.render("listings/edit.ejs", { project });
}));

// UPDATE - Update project in database
router.put('/:id', validateProject, wrapAsync(async (req, res) => {
    const { id } = req.params;
    const projectData = req.body.project;
    // Convert comma-separated tech stack string to array
    if (projectData.techStack) {
        projectData.techStack = projectData.techStack.split(',').map(tech => tech.trim()).filter(tech => tech);
    }
    const updatedProject = await Project.findByIdAndUpdate(id, projectData);
    if (!updatedProject) {
        throw new ExpressError('Project not found', 404);
    }
    res.redirect(`/projects/${id}`);
}));

// DELETE - Remove project from database
router.delete('/:id', wrapAsync(async (req, res) => {
    const { id } = req.params;
    const deletedProject = await Project.findByIdAndDelete(id);
    if (!deletedProject) {
        throw new ExpressError('Project not found', 404);
    }
    res.redirect("/projects");
}));

module.exports = router;
