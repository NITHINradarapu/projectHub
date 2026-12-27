const express = require("express");
const router = express.Router();
const Project = require("../models/project");
const { projectSchema } = require("../schemas");
const { isLoggedIn, isOwner, validateIdParam, hideOtherSandboxes, safeBackUrl } = require("../middleware");
const EnrollmentRequest = require("../models/enrollmentRequest");
const Message = require("../models/message");
const enrollmentRoutes = require("./enrollments");
const discussionRoutes = require("./discussions");
const parseTechStack = require("../utils/parseTechStack");
const { demoFields } = require("../utils/demoSandbox");
const wrapAsync = require("../utils/wrapAsync");

// Joi validation middleware
const validateProject = (req, res, next) => {
  const { error } = projectSchema.validate(req.body);
  if (error) {
    const msg = error.details.map((el) => el.message).join(", ");
    req.flash("error", msg);
    return res.redirect(safeBackUrl(req, "/projects/new"));
  }

  // Normalise the tech stack here so create and update share the same rules,
  // and bad input becomes a flash message instead of a Mongoose error (500).
  const techStack = parseTechStack(req.body.project.techStack);
  let techError = null;
  if (techStack.length === 0) {
    techError = "Please add at least one technology to the tech stack";
  } else if (techStack.length > 20) {
    techError = "Tech stack can have at most 20 items";
  } else if (techStack.some((t) => t.length > 50)) {
    techError = "Each tech stack item must be 50 characters or fewer";
  }
  if (techError) {
    req.flash("error", techError);
    return res.redirect(safeBackUrl(req, "/projects/new"));
  }
  req.body.project.techStack = techStack;
  next();
};

// Reject malformed project ids for every /projects/:id route (including the
// nested enrollment and discussion routers) before any handler runs.
router.param("id", validateIdParam("project"));
router.param("id", hideOtherSandboxes);

// READ - Index route that shows all projects
router.get(
  "/",
  wrapAsync(async (req, res) => {
    // Query params can arrive as arrays (?search=a&search=b); only accept strings
    const str = (v) => (typeof v === "string" ? v : "");
    const filter = str(req.query.filter);
    const search = str(req.query.search);
    const tech = str(req.query.tech);
    const sort = str(req.query.sort);

    // --- Build MongoDB query ---
    // Demo visitors browse their own sandbox; everyone else sees real projects.
    // null also matches documents without the field.
    const visible = { demoSandbox: (req.user && req.user.demoSandbox) || null };
    let query = { ...visible };

    // Full-text search
    if (search && search.trim()) {
      query.$text = { $search: search.trim() };
    }

    // Tech stack filter (case-insensitive match)
    if (tech && tech.trim()) {
      query.techStack = {
        $regex: new RegExp(
          `^${tech.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i",
        ),
      };
    }

    // Apply status filter at query level using size aggregations
    if (filter === "open") {
      query.$expr = {
        $lt: [
          { $add: [1, { $size: { $ifNull: ["$teamMembers", []] } }] },
          "$maxTeamSize"
        ]
      };
    } else if (filter === "full") {
      query.$expr = {
        $gte: [
          { $add: [1, { $size: { $ifNull: ["$teamMembers", []] } }] },
          "$maxTeamSize"
        ]
      };
    }

    // --- Build sort order ---
    // Newest/oldest follow when a project was posted. `date` is the owner's
    // target date and can be far in the future, so it isn't used for ordering.
    // _id is used instead of createdAt because it also exists on older documents.
    let sortOption = { _id: -1 }; // default: newest first
    if (search && search.trim() && (!sort || sort === "relevance")) {
      // Sort by text relevance score when searching
      sortOption = { score: { $meta: "textScore" }, _id: -1 };
    } else if (sort === "oldest") {
      sortOption = { _id: 1 };
    } else if (sort === "team-size") {
      sortOption = { maxTeamSize: -1, _id: -1 };
    } else if (sort === "newest") {
      sortOption = { _id: -1 };
    }

    // --- Pagination ---
    let page = parseInt(req.query.page) || 1;
    if (page < 1) page = 1;
    const limit = 6; // 6 projects per page

    const totalProjects = await Project.countDocuments(query);
    const totalPages = Math.ceil(totalProjects / limit) || 1;
    if (page > totalPages) page = totalPages;
    const skip = (page - 1) * limit;

    // --- Execute query ---
    let projectQuery = Project.find(query).populate("owner");

    // Add text score projection for relevance sorting
    if (search && search.trim()) {
      projectQuery = projectQuery.select({ score: { $meta: "textScore" } });
    }

    let allProjects = await projectQuery.sort(sortOption).skip(skip).limit(limit);

    // Add computed team status to each project
    allProjects = allProjects.map((project) => {
      const currentTeamSize = 1 + project.teamMembers.length;
      return {
        ...project.toObject(),
        currentTeamSize,
        isTeamFull: currentTeamSize >= project.maxTeamSize,
      };
    });

    // --- Gather all unique tech stacks for filter pills ---
    const allTechStacks = await Project.distinct("techStack", visible);
    // Sort alphabetically, filter out empty strings
    const techOptions = allTechStacks
      .filter((t) => t && t.trim())
      .sort((a, b) => a.localeCompare(b));

    res.render("listings/index.ejs", {
      allProjects,
      currentFilter: filter || "all",
      searchQuery: search || "",
      currentTech: tech || "",
      currentSort: (sort && (sort !== "relevance" || search.trim())) ? sort : (search.trim() ? "relevance" : "newest"),
      techOptions,
      totalResults: totalProjects,
      currentPage: page,
      totalPages: totalPages
    });
  }),
);

// My Projects - Show only current user's projects
router.get(
  "/user/my-projects",
  isLoggedIn,
  wrapAsync(async (req, res) => {
    const myProjects = await Project.find({ owner: req.user._id }).populate(
      "owner",
    );

    const projectIds = myProjects.map(p => p._id);

    // Aggregate pending enrollment counts for all user's projects in a single database round-trip
    const pendingCounts = await EnrollmentRequest.aggregate([
      {
        $match: {
          project: { $in: projectIds },
          status: "pending"
        }
      },
      {
        $group: {
          _id: "$project",
          count: { $sum: 1 }
        }
      }
    ]);

    // Map project ID strings to their respective counts
    const countMap = {};
    pendingCounts.forEach(item => {
      countMap[item._id.toString()] = item.count;
    });

    const projectsWithCounts = myProjects.map(project => {
      return {
        ...project.toObject(),
        pendingCount: countMap[project._id.toString()] || 0
      };
    });

    res.render("listings/my-projects.ejs", { myProjects: projectsWithCounts });
  }),
);

// NEW - Show form to create new project
router.get("/new", isLoggedIn, (req, res) => {
  res.render("listings/new.ejs");
});

// CREATE - Add new project to database
router.post(
  "/",
  isLoggedIn,
  validateProject,
  wrapAsync(async (req, res) => {
    const projectData = req.body.project; // techStack already parsed by validateProject
    const newProject = new Project(projectData);
    newProject.owner = req.user._id;
    newProject.set(demoFields(req.user));
    await newProject.save();
    req.flash("success", "Project created successfully!");
    res.redirect("/projects");
  }),
);

// SHOW - Display individual project
router.get(
  "/:id",
  wrapAsync(async (req, res) => {
    const { id } = req.params;

    const project = await Project.findById(id)
      .populate("owner")
      .populate("teamMembers.user");
    if (!project) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }

    // Check if current user has an enrollment request
    let enrollmentRequest = null;
    // Pending requests for THIS project (the navbar count covers all projects)
    let projectPendingCount = 0;
    if (req.user) {
      if (project.owner && project.owner._id.equals(req.user._id)) {
        projectPendingCount = await EnrollmentRequest.countDocuments({
          project: id,
          status: "pending",
        });
      } else {
        enrollmentRequest = await EnrollmentRequest.findOne({
          project: id,
          user: req.user._id,
        });
      }
    }

    // Calculate if team is full (owner + team members)
    const currentTeamSize = 1 + project.teamMembers.length; // 1 for owner
    const isTeamFull = currentTeamSize >= project.maxTeamSize;

    res.render("listings/show.ejs", { project, enrollmentRequest, isTeamFull, projectPendingCount });
  }),
);

// Nest enrollment routes - handles /projects/:id/enroll, /projects/:id/enrollment-requests, etc.
router.use("/:id", enrollmentRoutes);

// Nest discussion routes - handles /projects/:id/discussion
router.use("/:id/discussion", discussionRoutes);

// EDIT - Show form to edit project
router.get(
  "/:id/edit",
  isLoggedIn,
  isOwner,
  wrapAsync(async (req, res) => {
    const { id } = req.params;
    const project = await Project.findById(id);
    if (!project) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }
    res.render("listings/edit.ejs", { project });
  }),
);

// UPDATE - Update project in database
router.put(
  "/:id",
  isLoggedIn,
  isOwner,
  validateProject,
  wrapAsync(async (req, res) => {
    const { id } = req.params;
    const projectData = req.body.project;

    // Prevent updating owner field
    delete projectData.owner;
    delete projectData.teamMembers;

    // The team can't be shrunk below the people already on it (owner + members)
    if (projectData.maxTeamSize !== undefined) {
      const existing = await Project.findById(id).select("teamMembers");
      const currentTeamSize = existing ? 1 + existing.teamMembers.length : 1;
      if (Number(projectData.maxTeamSize) < currentTeamSize) {
        req.flash(
          "error",
          `Max team size can't be less than the current team (${currentTeamSize}). Remove members first.`,
        );
        return res.redirect(`/projects/${id}/edit`);
      }
    }

    const updatedProject = await Project.findByIdAndUpdate(id, projectData, {
      runValidators: true,
      returnDocument: 'after',
    });

    if (!updatedProject) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }
    req.flash("success", "Project updated successfully!");
    res.redirect(`/projects/${id}`);
  }),
);

// DELETE - Remove project from database
router.delete(
  "/:id",
  isLoggedIn,
  isOwner,
  wrapAsync(async (req, res) => {
    const { id } = req.params;

    // Delete associated enrollment requests and discussion messages first
    await EnrollmentRequest.deleteMany({ project: id });
    await Message.deleteMany({ project: id });

    const deletedProject = await Project.findByIdAndDelete(id);
    if (!deletedProject) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }
    req.flash("success", "Project deleted successfully!");
    res.redirect("/projects");
  }),
);

module.exports = router;
