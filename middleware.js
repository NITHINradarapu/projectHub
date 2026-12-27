const mongoose = require("mongoose");
const Project = require("./models/project");

// Path + query of the Referer when it points back at this site, else undefined
function sameOriginPath(req) {
  const referer = req.get("Referer");
  if (!referer) return undefined;
  try {
    const url = new URL(referer);
    if (url.host !== req.get("host")) return undefined;
    return url.pathname + url.search;
  } catch (e) {
    return undefined;
  }
}

module.exports.isLoggedIn = (req, res, next) => {
  if (!req.isAuthenticated()) {
    // Only GET URLs can be revisited after login; for form submissions
    // (e.g. POST /projects/:id/enroll) send the user back to the page they were on.
    req.session.redirectUrl =
      req.method === "GET" ? req.originalUrl : sameOriginPath(req);
    req.flash("error", "You must be logged in to access that page");
    return res.redirect("/login");
  }
  next();
};

// Prevent open redirects: only same-site paths like "/projects/123". Rejects
// "//evil.com" and "/\evil.com" (browsers treat a backslash like a slash).
module.exports.isSafeRedirect = (url) =>
  typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\");

// Where to send a user whose form submission was rejected: back to the page
// they came from when it is on this site, else the given fallback. Prevents a
// crafted Referer from turning a validation error into an off-site redirect.
module.exports.safeBackUrl = (req, fallback) => {
  const path = sameOriginPath(req);
  return path && module.exports.isSafeRedirect(path) ? path : fallback;
};

module.exports.saveRedirectUrl = (req, res, next) => {
  if (req.session.redirectUrl) {
    if (module.exports.isSafeRedirect(req.session.redirectUrl)) {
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

// router.param() callback factory: rejects malformed ObjectIds before any
// handler runs, so Mongoose never throws a CastError (which would be a 500).
module.exports.validateIdParam = (label) => (req, res, next, value, name) => {
  if (mongoose.Types.ObjectId.isValid(value)) return next();
  req.flash("error", `Invalid ${label} ID!`);
  // A bad project id has nowhere better to go than the listing
  if (name === "id" || !mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.redirect("/projects");
  }
  res.redirect(`/projects/${req.params.id}`);
};

// router.param() callback: demo projects exist only for the visitor whose
// sandbox they belong to, and demo visitors can't reach real projects. Runs for
// every /projects/:id route, so no single handler has to remember the check.
module.exports.hideOtherSandboxes = async (req, res, next, id) => {
  try {
    const project = await Project.findById(id).select("demoSandbox").lean();
    const viewerSandbox = (req.user && req.user.demoSandbox) || null;
    // A missing project is left to the handler, which has its own message
    if (!project || (project.demoSandbox || null) === viewerSandbox) return next();
    req.flash("error", "Project not found!");
    res.redirect("/projects");
  } catch (err) {
    next(err);
  }
};

const crypto = require("crypto");

// Constant-time comparison so the token can't be guessed byte by byte from timing
function tokensMatch(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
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
  if (!tokensMatch(userToken, req.session.csrfToken)) {
    const ExpressError = require("./utils/ExpressError");
    return next(new ExpressError("Invalid or missing CSRF token", 403));
  }

  next();
};

