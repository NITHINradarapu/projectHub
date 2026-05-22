const mongoose = require("mongoose");
const Project = require("./models/project"); // Bug fix: require at module scope, not inside each function

module.exports.isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    req.session.redirectUrl = req.originalUrl;
    req.flash("error", "You must be logged in to access that page");
    return res.redirect("/login");
  }
  next();
};

module.exports.saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) {
    // Prevent open redirect vulnerabilities by ensuring the URL is relative (starts with / and not //)
    const isRelative = req.session.redirectUrl.startsWith('/') && !req.session.redirectUrl.startsWith('//');
    if (isRelative) {
      res.locals.redirectUrl = req.session.redirectUrl;
    }
    delete req.session.redirectUrl;
  }
  next();
};

module.exports.isOwner = async (req, res, next) => {
  try {
    if (!req.user) {
      req.flash("error", "You must be logged in to access that page");
      return res.redirect("/login");
    }

    const { id } = req.params;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.flash("error", "Invalid project ID!");
      return res.redirect("/projects");
    }

    const project = await Project.findById(id);
    if (!project) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }
    if (!project.owner.equals(req.user._id)) {
      req.flash("error", "You don't have permission to do that!");
      return res.redirect(`/projects/${id}`);
    }
    next();
  } catch (err) {
    next(err);
  }
};

module.exports.isOwnerOrMember = async (req, res, next) => {
  try {
    if (!req.user) {
      req.flash("error", "You must be logged in to access that page");
      return res.redirect("/login");
    }

    const { id } = req.params;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.flash("error", "Invalid project ID!");
      return res.redirect("/projects");
    }

    const project = await Project.findById(id);
    if (!project) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }

    // Check if user is owner
    const isOwner = project.owner.equals(req.user._id);

    // Check if user is team member
    const isMember = project.teamMembers.some((member) =>
      member.user.equals(req.user._id),
    );

    if (!isOwner && !isMember) {
      req.flash("error", "You must be a team member to access this!");
      return res.redirect(`/projects/${id}`);
    }
    next();
  } catch (err) {
    next(err);
  }
};

const crypto = require("crypto");
module.exports.csrfProtection = (req, res, next) => {
  // Ensure the session has a CSRF token
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString("hex");
  }

  // Expose token to templates
  res.locals.csrfToken = req.session.csrfToken;

  // Safe methods do not require CSRF verification
  const safeMethods = ["GET", "HEAD", "OPTIONS"];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  // Verify token for state-changing requests
  const userToken = (req.body && req.body._csrf) || req.headers["x-csrf-token"];
  if (!userToken || userToken !== req.session.csrfToken) {
    const ExpressError = require("./utils/ExpressError");
    return next(new ExpressError("Invalid or missing CSRF token", 403));
  }

  next();
};

