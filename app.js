const express = require('express');
const app = express();
const port = 3000;
const methodOverride = require("method-override");
const mongoose = require("mongoose");

const MONGO_URL = "mongodb://127.0.0.1:27017/projectHub";
const Project = require("./models/project");
const path = require("path");
const ejsMate = require("ejs-mate");

// READ -> why the function is called before initialization
main().then(() => {
    console.log("connected to DB");
}).catch((err) => {
    console.log(err)
})
async function main(){
    await mongoose.connect(MONGO_URL);
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({extended:true}));
app.use(methodOverride("_method"));
app.engine('ejs', ejsMate);
app.use(express.static(path.join(__dirname, '/public')));

// Home route
app.get('/', (req,res) => {
    res.redirect("/projects");
})

// READ - Index route that shows all projects 
app.get('/projects', async (req, res) => {
    const allProjects = await Project.find({});
    res.render("listings/index.ejs", { allProjects });
});

// NEW - Show form to create new project
app.get('/projects/new', (req, res) => {
    res.render("listings/new.ejs");
});

// CREATE - Add new project to database
app.post('/projects', async (req, res) => {
    const projectData = req.body.project;
    // Convert comma-separated tech stack string to array
    if (projectData.techStack) {
        projectData.techStack = projectData.techStack.split(',').map(tech => tech.trim()).filter(tech => tech);
    }
    const newProject = new Project(projectData);
    await newProject.save();
    res.redirect("/projects");
});

// SHOW - Display individual project
app.get('/projects/:id', async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    res.render("listings/show.ejs", { project });
});

// EDIT - Show form to edit project
app.get('/projects/:id/edit', async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    res.render("listings/edit.ejs", { project });
});

// UPDATE - Update project in database
app.put('/projects/:id', async (req, res) => {
    const { id } = req.params;
    const projectData = req.body.project;
    // Convert comma-separated tech stack string to array
    if (projectData.techStack) {
        projectData.techStack = projectData.techStack.split(',').map(tech => tech.trim()).filter(tech => tech);
    }
    await Project.findByIdAndUpdate(id, projectData);
    res.redirect(`/projects/${id}`);
});

// DELETE - Remove project from database
app.delete('/projects/:id', async (req, res) => {
    const { id } = req.params;
    await Project.findByIdAndDelete(id);
    res.redirect("/projects");
})


//test route
// app.get('/test',async (req,res) => {
//     let sampleProject = new Project({
//         title:"Project 1",
//         description:"This is a sample project",
//         date:new Date()
//     });
//     await sampleProject.save();
//     console.log("sample was saved");
//     res.send("Sample tested");
// })

app.listen(port , () => {
    console.log(`App is listening on port ${port}`);
})

