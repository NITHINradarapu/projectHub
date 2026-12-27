const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const demoFieldsPlugin = require("./demoFields");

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

// The flash middleware in app.js looks up a user's projects on every
// authenticated request; without this index that is a collection scan each time.
projectSchema.index({ owner: 1 });

projectSchema.plugin(demoFieldsPlugin);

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
// Using async hook style for Mongoose 9 compatibility (no next() callback needed)
projectSchema.pre("save", async function () {
  this._wasNew = this.isNew;
});

// Atomically add a project's tech stack to the stats (plus any extra $inc),
// then sync the totalTechStacks count.
async function recordTechStack(techStack, inc) {
  const LifetimeStats = mongoose.model("LifetimeStats");
  const update = { $addToSet: { allTechStacks: { $each: techStack || [] } } };
  if (inc) update.$inc = inc;
  await LifetimeStats.findOneAndUpdate({}, update, { upsert: true });

  // Recount server-side from the stored array. Reading the array back and
  // writing its length would race: two concurrent creates can both read the
  // pre-update value and then store the same stale count.
  // Mongoose 9 requires updatePipeline for an aggregation-pipeline update;
  // without it the call throws and the hook's catch swallows it, leaving
  // totalTechStacks permanently stale.
  await LifetimeStats.updateOne(
    {},
    [{ $set: { totalTechStacks: { $size: { $ifNull: ["$allTechStacks", []] } } } }],
    { updatePipeline: true },
  );
}

// Bug fix: use atomic $inc + $addToSet to prevent race conditions under concurrent writes.
// Using async hook style for Mongoose 9 compatibility (no next() callback needed)
projectSchema.post("save", async function (doc) {
  if (!this._wasNew) return; // Only track stats for newly created projects
  if (doc.demoSandbox) return; // Demo data is not counted

  try {
    await recordTechStack(doc.techStack, { totalProjects: 1 });
  } catch (err) {
    console.error("Error updating LifetimeStats (Project):", err.message);
  }
});

// Edits go through findByIdAndUpdate, which skips save hooks; pick up any
// technologies the edit introduced.
projectSchema.post("findOneAndUpdate", async function (doc) {
  if (!doc || doc.demoSandbox) return;
  // Skip updates that don't touch the tech stack (e.g. accepting a team member)
  const update = this.getUpdate() || {};
  if (!("techStack" in update) && !(update.$set && "techStack" in update.$set)) return;
  try {
    await recordTechStack(doc.techStack);
  } catch (err) {
    console.error("Error updating LifetimeStats (Project Update):", err.message);
  }
});

// Post findOneAndDelete hook to synchronize statistics when a project is deleted
// Using async hook style for Mongoose 9 compatibility (no next() callback needed)
projectSchema.post("findOneAndDelete", async function (doc) {
  if (doc && !doc.demoSandbox) {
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
      const allTechStacks = await ProjectModel.distinct("techStack", { demoSandbox: null });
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
});

const Project = mongoose.model("Project", projectSchema);

module.exports = Project;
