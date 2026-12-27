const express = require("express");
const router = express.Router({ mergeParams: true }); // mergeParams to access :id from parent
const Message = require("../models/message");
const Project = require("../models/project");
const { isLoggedIn, isOwnerOrMember, validateIdParam } = require("../middleware");
const wrapAsync = require("../utils/wrapAsync");
const { demoFields } = require("../utils/demoSandbox");

router.param("messageId", validateIdParam("message"));

// GET /projects/:id/discussion - Show discussion page
const DISCUSSION_LIMIT = 30;
router.get(
  "/",
  isLoggedIn,
  isOwnerOrMember,
  wrapAsync(async (req, res) => {
    const { id } = req.params;

    const project = await Project.findById(id)
      .populate("owner")
      .populate("teamMembers.user");

    if (!project) {
      req.flash("error", "Project not found!");
      return res.redirect("/projects");
    }

    // Pagination
    const totalMessages = await Message.countDocuments({ project: id });
    const totalPages = Math.max(1, Math.ceil(totalMessages / DISCUSSION_LIMIT));
    let page = parseInt(req.query.page) || totalPages; // default to last page (newest)
    if (page < 1) page = 1;
    if (page > totalPages) page = totalPages;
    const skip = (page - 1) * DISCUSSION_LIMIT;

    const messages = await Message.find({ project: id })
      .populate("author")
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(DISCUSSION_LIMIT);

    res.render("listings/discussion.ejs", { project, messages, totalMessages, currentPage: page, totalPages });
  }),
);


// POST /projects/:id/discussion - Post a new message
router.post(
  "/",
  isLoggedIn,
  isOwnerOrMember,
  wrapAsync(async (req, res) => {
    const { id } = req.params;
    const { content } = req.body;

    if (typeof content !== "string" || !content.trim()) {
      req.flash("error", "Message cannot be empty!");
      return res.redirect(`/projects/${id}/discussion`);
    }

    if (content.length > 1000) {
      req.flash("error", "Message is too long (max 1000 characters)!");
      return res.redirect(`/projects/${id}/discussion`);
    }

    const newMessage = new Message({
      project: id,
      author: req.user._id,
      content: content.trim(),
      ...demoFields(req.user),
    });

    await newMessage.save();
    res.redirect(`/projects/${id}/discussion`);
  }),
);

// DELETE /projects/:id/discussion/:messageId - Delete own message
router.delete(
  "/:messageId",
  isLoggedIn,
  isOwnerOrMember,
  wrapAsync(async (req, res) => {
    const { id, messageId } = req.params;

    const message = await Message.findById(messageId);
    if (!message) {
      req.flash("error", "Message not found!");
      return res.redirect(`/projects/${id}/discussion`);
    }

    // Ensure the message belongs to the current project
    if (!message.project.equals(id)) {
      req.flash("error", "Unauthorized action!");
      return res.redirect(`/projects/${id}/discussion`);
    }

    // Only the author or project owner can delete a message
    const project = await Project.findById(id);
    const isProjectOwner = project && project.owner.equals(req.user._id);
    const isAuthor = message.author.equals(req.user._id);

    if (!isAuthor && !isProjectOwner) {
      req.flash("error", "You can only delete your own messages!");
      return res.redirect(`/projects/${id}/discussion`);
    }

    await Message.findByIdAndDelete(messageId);
    req.flash("success", "Message deleted.");
    res.redirect(`/projects/${id}/discussion`);
  }),
);

module.exports = router;
