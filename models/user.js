const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const demoFieldsPlugin = require("./demoFields");
const passportLocalMongoose =
  require("passport-local-mongoose").default ||
  require("passport-local-mongoose");

const UserSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email address"],
    },
    // Set on the two demo accounts a visitor can sign in as
    demoRole: {
      type: String,
      enum: ["owner", "applicant"],
    },
    // username and password fields are added automatically by passport-local-mongoose
  },
  { timestamps: true },
); // Bug fix: adds createdAt / updatedAt automatically

UserSchema.plugin(passportLocalMongoose);
UserSchema.plugin(demoFieldsPlugin);

// Capture isNew before save completes — this.isNew is always false in post-save hooks
// Using async hook style for Mongoose 9 compatibility (no next() callback needed)
UserSchema.pre("save", async function () {
  this._wasNew = this.isNew;
});

// Bug fix: use atomic $inc to update totalUsers — eliminates race conditions
// under concurrent signups. upsert: true ensures the doc is created if missing.
// Using async hook style for Mongoose 9 compatibility (no next() callback needed)
UserSchema.post("save", async function () {
  if (!this._wasNew) return; // Only count on new user creation, not profile updates

  try {
    const LifetimeStats = mongoose.model("LifetimeStats");
    await LifetimeStats.findOneAndUpdate(
      {},
      { $inc: { totalUsers: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
  } catch (err) {
    console.error("Error updating LifetimeStats (User):", err.message);
  }
});

module.exports = mongoose.model("User", UserSchema);
