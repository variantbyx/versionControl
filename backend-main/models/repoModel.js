const mongoose = require("mongoose");
const { Schema } = mongoose;

const RepositorySchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
    },
    description: {
      type: String,
    },
    content: [
      {
        type: String,
      },
    ],
    commitSignatures: [
      {
        type: String,
      },
    ],
    filePaths: [
      {
        type: String,
      },
    ],
    sourceMeta: {
      originUrl: {
        type: String,
      },
      attributionText: {
        type: String,
      },
      claimedAsOriginal: {
        type: Boolean,
        default: true,
      },
    },
    copyDetection: {
      type: Schema.Types.Mixed,
      default: null,
    },
    visibility: {
      type: Boolean,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    issues: [
      {
        type: Schema.Types.ObjectId,
        ref: "Issue",
      },
    ],
  },
  { timestamps: true },
);

const Repository = mongoose.model("Repository", RepositorySchema);
module.exports = Repository;
