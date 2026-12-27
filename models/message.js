const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const demoFieldsPlugin = require("./demoFields");

const messageSchema = new Schema(
  {
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    content: {
      type: String,
      required: true,
      minlength: 1,
      maxlength: 1000,
      trim: true,
    },
  },
  { timestamps: true },
);

// Efficient lookup: all messages for a project, sorted by time
messageSchema.index({ project: 1, createdAt: 1 });

messageSchema.plugin(demoFieldsPlugin);

const Message = mongoose.model("Message", messageSchema);

module.exports = Message;
