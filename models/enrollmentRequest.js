const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const demoFieldsPlugin = require("./demoFields");

const enrollmentRequestSchema = new Schema(
  {
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    message: {
      type: String,
      default: "",
      maxlength: 500,
      trim: true,
    },
    skills: {
      type: [String],
      default: [],
      validate: {
        validator: function (arr) {
          return arr.length <= 10 && arr.every((skill) => skill.length <= 50);
        },
        message: "Maximum 10 skills, each up to 50 characters",
      },
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected"],
      default: "pending",
    },
  },
  { timestamps: true },
); // timestamps: true auto-generates createdAt / updatedAt

// Prevent duplicate enrollments for same user and project
enrollmentRequestSchema.index({ project: 1, user: 1 }, { unique: true });

// Bug fix: add a compound index on status + project to avoid full collection
// scans on the very common query: { project: id, status: 'pending' }
enrollmentRequestSchema.index({ status: 1, project: 1 });

enrollmentRequestSchema.plugin(demoFieldsPlugin);

const EnrollmentRequest = mongoose.model(
  "EnrollmentRequest",
  enrollmentRequestSchema,
);

module.exports = EnrollmentRequest;
