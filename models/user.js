const mongoose = require("mongoose");
const Schema = mongoose.Schema;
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
    // username and password fields are added automatically by passport-local-mongoose
  },
  { timestamps: true },
); // Bug fix: adds createdAt / updatedAt automatically

UserSchema.plugin(passportLocalMongoose);

// Bug fix: use atomic $inc to update totalUsers — eliminates race conditions
// under concurrent signups. upsert: true ensures the doc is created if missing.
UserSchema.post("save", async function (doc, next) {
  if (!this.isNew) return next(); // Only count on new user creation, not profile updates

  try {
    const LifetimeStats = mongoose.model("LifetimeStats");
    await LifetimeStats.findOneAndUpdate(
      {},
      { $inc: { totalUsers: 1 } },
      { upsert: true, new: true },
    );
  } catch (err) {
    console.error("Error updating LifetimeStats (User):", err.message);
  }
  next();
});

module.exports = mongoose.model("User", UserSchema);
