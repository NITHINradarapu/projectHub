const express = require("express");
const router = express.Router({ mergeParams: true }); // mergeParams to access :id from parent
const Message = require("../models/message");
const Project = require("../models/project");
const wrapAsync = require("../utils/wrapAsync");
const { isLoggedIn, isOwnerOrMember } = require("../middleware");

// GET /projects/:id/discussion - Show discussion page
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

    const messages = await Message.find({ project: id })
      .populate("author")
      .sort({ createdAt: 1 });

    res.render("listings/discussion.ejs", { project, messages });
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

    if (!content || !content.trim()) {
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
