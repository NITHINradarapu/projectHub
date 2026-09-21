const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const projectSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      minlength: 3,
      maxlength: 100,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      minlength: 10,
      maxlength: 1000,
      trim: true,
    },
    techStack: {
      type: [String],
      required: true,
      validate: {
        validator: function (arr) {
          return arr.length > 0 && arr.length <= 20;
        },
        message:
          "Tech stack must have at least 1 item and no more than 20 items",
      },
    },
    date: {
      type: Date,
      required: true,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    maxTeamSize: {
      type: Number,
      default: 5,
      min: 1,
      max: 20,
    },
    teamMembers: [
      {
        user: {
          type: Schema.Types.ObjectId,
          ref: "User",
        },
        role: {
          type: String,
          enum: ["owner", "member"],
          default: "member",
        },
        joinedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
  },
  { timestamps: true },
); // Bug fix: adds createdAt / updatedAt automatically

// Text index for search functionality
projectSchema.index(
  {
    title: "text",
    description: "text",
    techStack: "text",
  },
  {
    weights: {
      title: 10, // Title matches rank highest
      techStack: 5, // Tech stack matches rank second
      description: 1, // Description matches rank last
    },
    name: "project_search_index",
  },
);

// Capture isNew before save completes — this.isNew is always false in post-save hooks
projectSchema.pre("save", function (next) {
  this._wasNew = this.isNew;
  next();
});

// Bug fix: use atomic $inc + $addToSet to prevent race conditions under concurrent writes.
projectSchema.post("save", async function (doc, next) {
  if (!this._wasNew) return next(); // Only track stats for newly created projects

  try {
    const LifetimeStats = mongoose.model("LifetimeStats");

    // Atomically increment totalProjects and add any new tech stacks
    await LifetimeStats.findOneAndUpdate(
      {},
      {
        $inc: { totalProjects: 1 },
        $addToSet: { allTechStacks: { $each: doc.techStack } },
      },
      { upsert: true, new: true },
    );

    // Sync totalTechStacks count after the atomic update
    const stats = await LifetimeStats.findOne({});
    if (stats) {
      await LifetimeStats.updateOne(
        {},
        { $set: { totalTechStacks: stats.allTechStacks.length } },
      );
    }
  } catch (err) {
    console.error("Error updating LifetimeStats (Project):", err.message);
  }
  next();
});

// Post findOneAndDelete hook to synchronize statistics when a project is deleted
projectSchema.post("findOneAndDelete", async function (doc, next) {
  if (doc) {
    try {
      const LifetimeStats = mongoose.model("LifetimeStats");
      
      // Atomically decrement totalProjects
      await LifetimeStats.findOneAndUpdate(
        {},
        { $inc: { totalProjects: -1 } },
        { upsert: true }
      );

      // Re-query and re-sync all unique tech stacks in the system to ensure correct lists/counts
      const ProjectModel = mongoose.model("Project");
      const allTechStacks = await ProjectModel.distinct("techStack");
      await LifetimeStats.findOneAndUpdate(
        {},
        {
          $set: {
            allTechStacks: allTechStacks,
            totalTechStacks: allTechStacks.length
          }
        },
        { upsert: true }
      );
    } catch (err) {
      console.error("Error updating LifetimeStats (Project Delete):", err.message);
    }
  }
  next();
});

const Project = mongoose.model("Project", projectSchema);

module.exports = Project;
