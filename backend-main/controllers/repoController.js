const mongoose = require("mongoose");
const Repository = require("../models/repoModel");
const {
  analyzeRepositoryAgainstCollection,
} = require("../utils/copyDetection");

function toStringArray(value) {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => String(item || "").trim())
      .filter((item) => item !== "");
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? [] : [trimmed];
  }

  return [String(value)];
}

function mergeUniqueStrings(existingValues, incomingValues) {
  return Array.from(
    new Set([
      ...toStringArray(existingValues),
      ...toStringArray(incomingValues),
    ]),
  );
}

async function refreshCopyDetection(repositoryDoc) {
  const otherRepositories = await Repository.find({
    _id: { $ne: repositoryDoc._id },
  }).lean();

  const detectionReport = analyzeRepositoryAgainstCollection(
    repositoryDoc.toObject(),
    otherRepositories,
  );

  repositoryDoc.copyDetection = detectionReport;
  await repositoryDoc.save();
  return detectionReport;
}

async function createRepository(req, res) {
  const {
    owner,
    name,
    issues,
    content,
    description,
    visibility,
    commitSignatures,
    filePaths,
    sourceMeta,
  } = req.body;

  try {
    if (!name) {
      return res.status(400).json({ error: "Repository name is required!" });
    }

    if (!mongoose.Types.ObjectId.isValid(owner)) {
      return res.status(400).json({ error: "Invalid User ID!" });
    }

    const newRepository = new Repository({
      name,
      description,
      visibility,
      owner,
      content: toStringArray(content),
      issues: Array.isArray(issues) ? issues : [],
      commitSignatures: mergeUniqueStrings([], commitSignatures),
      filePaths: mergeUniqueStrings([], filePaths),
      sourceMeta:
        sourceMeta && typeof sourceMeta === "object"
          ? {
              originUrl: sourceMeta.originUrl || "",
              attributionText: sourceMeta.attributionText || "",
              claimedAsOriginal:
                sourceMeta.claimedAsOriginal === undefined
                  ? true
                  : Boolean(sourceMeta.claimedAsOriginal),
            }
          : undefined,
    });

    const result = await newRepository.save();
    const detectionReport = await refreshCopyDetection(result);

    res.status(201).json({
      message: "Repository created!",
      repositoryID: result._id,
      copyDetection: detectionReport,
    });
  } catch (err) {
    console.error("Error during repository creation : ", err.message);
    res.status(500).send("Server error");
  }
}

async function getAllRepositories(req, res) {
  try {
    const repositories = await Repository.find({})
      .populate("owner")
      .populate("issues");

    res.json(repositories);
  } catch (err) {
    console.error("Error during fetching repositories : ", err.message);
    res.status(500).send("Server error");
  }
}

async function fetchRepositoryById(req, res) {
  const { id } = req.params;
  try {
    const repository = await Repository.findById(id)
      .populate("owner")
      .populate("issues");

    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    res.json(repository);
  } catch (err) {
    console.error("Error during fetching repository : ", err.message);
    res.status(500).send("Server error");
  }
}

async function fetchRepositoryByName(req, res) {
  const { name } = req.params;
  try {
    const repository = await Repository.findOne({ name })
      .populate("owner")
      .populate("issues");

    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    res.json(repository);
  } catch (err) {
    console.error("Error during fetching repository : ", err.message);
    res.status(500).send("Server error");
  }
}

async function fetchRepositoriesForCurrentUser(req, res) {
  console.log(req.params);
  const { userID } = req.params;

  try {
    const repositories = await Repository.find({ owner: userID });

    if (!repositories || repositories.length == 0) {
      return res.status(404).json({ error: "User Repositories not found!" });
    }
    console.log(repositories);
    res.json({ message: "Repositories found!", repositories });
  } catch (err) {
    console.error("Error during fetching user repositories : ", err.message);
    res.status(500).send("Server error");
  }
}

async function updateRepositoryById(req, res) {
  const { id } = req.params;
  const {
    content,
    description,
    visibility,
    commitSignatures,
    filePaths,
    sourceMeta,
  } = req.body;

  try {
    const repository = await Repository.findById(id);
    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    const incomingContent = toStringArray(content);
    if (incomingContent.length > 0) {
      repository.content.push(...incomingContent);
    }

    if (typeof description === "string") {
      repository.description = description;
    }

    if (typeof visibility === "boolean") {
      repository.visibility = visibility;
    }

    if (commitSignatures !== undefined) {
      repository.commitSignatures = mergeUniqueStrings(
        repository.commitSignatures,
        commitSignatures,
      );
    }

    if (filePaths !== undefined) {
      repository.filePaths = mergeUniqueStrings(
        repository.filePaths,
        filePaths,
      );
    }

    if (sourceMeta && typeof sourceMeta === "object") {
      repository.sourceMeta = {
        ...(repository.sourceMeta || {}),
        ...(sourceMeta.originUrl !== undefined
          ? { originUrl: String(sourceMeta.originUrl) }
          : {}),
        ...(sourceMeta.attributionText !== undefined
          ? { attributionText: String(sourceMeta.attributionText) }
          : {}),
        ...(sourceMeta.claimedAsOriginal !== undefined
          ? { claimedAsOriginal: Boolean(sourceMeta.claimedAsOriginal) }
          : {}),
      };
    }

    const updatedRepository = await repository.save();
    const detectionReport = await refreshCopyDetection(updatedRepository);

    res.json({
      message: "Repository updated successfully!",
      repository: updatedRepository,
      copyDetection: detectionReport,
    });
  } catch (err) {
    console.error("Error during updating repository : ", err.message);
    res.status(500).send("Server error");
  }
}

async function getCopyDetectionById(req, res) {
  const { id } = req.params;
  const shouldRefresh = req.query.refresh === "true";

  try {
    const repository = await Repository.findById(id);
    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    if (shouldRefresh || !repository.copyDetection) {
      await refreshCopyDetection(repository);
    }

    res.json({
      message: "Copy detection report fetched successfully!",
      repositoryID: repository._id,
      copyDetection: repository.copyDetection,
    });
  } catch (err) {
    console.error("Error during fetching copy detection : ", err.message);
    res.status(500).send("Server error");
  }
}

async function runCopyDetectionById(req, res) {
  const { id } = req.params;

  try {
    const repository = await Repository.findById(id);
    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    const detectionReport = await refreshCopyDetection(repository);

    res.json({
      message: "Copy detection refreshed successfully!",
      repositoryID: repository._id,
      copyDetection: detectionReport,
    });
  } catch (err) {
    console.error("Error during running copy detection : ", err.message);
    res.status(500).send("Server error");
  }
}

async function toggleVisibilityById(req, res) {
  const { id } = req.params;

  try {
    const repository = await Repository.findById(id);
    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    repository.visibility = !repository.visibility;

    const updatedRepository = await repository.save();

    res.json({
      message: "Repository visibility toggled successfully!",
      repository: updatedRepository,
    });
  } catch (err) {
    console.error("Error during toggling visibility : ", err.message);
    res.status(500).send("Server error");
  }
}

async function deleteRepositoryById(req, res) {
  const { id } = req.params;
  try {
    const repository = await Repository.findByIdAndDelete(id);
    if (!repository) {
      return res.status(404).json({ error: "Repository not found!" });
    }

    res.json({ message: "Repository deleted successfully!" });
  } catch (err) {
    console.error("Error during deleting repository : ", err.message);
    res.status(500).send("Server error");
  }
}

module.exports = {
  createRepository,
  getAllRepositories,
  fetchRepositoryById,
  fetchRepositoryByName,
  fetchRepositoriesForCurrentUser,
  updateRepositoryById,
  getCopyDetectionById,
  runCopyDetectionById,
  toggleVisibilityById,
  deleteRepositoryById,
};
