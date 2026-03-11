const crypto = require("crypto");

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "from",
  "this",
  "that",
  "with",
  "return",
  "const",
  "let",
  "var",
  "true",
  "false",
  "null",
  "undefined",
  "import",
  "export",
  "class",
  "function",
  "async",
  "await",
  "default",
  "new",
  "try",
  "catch",
  "finally",
  "while",
  "switch",
  "case",
  "break",
  "continue",
  "if",
  "else",
  "require",
  "module",
  "json",
]);

const COMMON_FUNCTION_NAMES = new Set([
  "init",
  "main",
  "handler",
  "create",
  "update",
  "delete",
  "get",
  "set",
  "map",
  "filter",
  "reduce",
  "fetch",
  "render",
  "load",
  "save",
]);

const COMMIT_HASH_REGEX = /\b[0-9a-f]{7,40}\b/gi;

function toStringArray(value) {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }

        if (item == null) {
          return "";
        }

        return JSON.stringify(item);
      })
      .filter((item) => item.trim() !== "");
  }

  if (typeof value === "string") {
    return value.trim() === "" ? [] : [value];
  }

  return [JSON.stringify(value)];
}

function toCodeBlob(content) {
  return toStringArray(content).join("\n");
}

function normalizePath(pathValue) {
  return String(pathValue || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .toLowerCase();
}

function normalizeTextForTokens(code) {
  return String(code || "")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, " ")
    .replace(/#.*$/gm, " ")
    .replace(/["'`][^"'`]{0,120}["'`]/g, " STR ")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, " ")
    .replace(/\b\d+\b/g, " NUM ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildTokenSet(code) {
  const normalized = normalizeTextForTokens(code);
  if (!normalized) {
    return new Set();
  }

  const tokens = normalized
    .split(" ")
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));

  return new Set(tokens);
}

function countMatches(value, regex) {
  const matches = String(value || "").match(regex);
  return matches ? matches.length : 0;
}

function sha1(value) {
  return crypto
    .createHash("sha1")
    .update(String(value || ""))
    .digest("hex");
}

function normalizeLine(line) {
  return String(line || "")
    .replace(/\s+/g, " ")
    .replace(/\b\d+\b/g, "0")
    .trim()
    .toLowerCase();
}

function extractSignificantLines(code) {
  const lines = String(code || "")
    .split(/\r?\n/g)
    .map((line) => line.trim())
    .filter((line) => {
      if (line.length < 20 || line.length > 180) {
        return false;
      }

      if (!/[a-zA-Z]/.test(line)) {
        return false;
      }

      if (
        line.startsWith("//") ||
        line.startsWith("*") ||
        line.startsWith("/*")
      ) {
        return false;
      }

      return true;
    });

  return Array.from(new Set(lines)).slice(0, 400);
}

function extractCommentLines(code) {
  const commentLines = [];
  const lines = String(code || "").split(/\r?\n/g);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("//") || line.startsWith("#")) {
      if (line.length > 8) {
        commentLines.push(line);
      }
    }
  }

  const blockComments = String(code || "").match(/\/\*[\s\S]*?\*\//g) || [];
  for (const blockComment of blockComments) {
    const parts = blockComment
      .split(/\r?\n/g)
      .map((part) => part.replace(/^\*+/, "").trim())
      .filter((part) => part.length > 8);

    commentLines.push(...parts);
  }

  return Array.from(new Set(commentLines)).slice(0, 200);
}

function extractBugMarkers(code) {
  const lines = String(code || "").split(/\r?\n/g);
  return Array.from(
    new Set(
      lines
        .map((line) => line.trim())
        .filter(
          (line) => /TODO|FIXME|HACK|BUG/i.test(line) && line.length <= 160,
        ),
    ),
  ).slice(0, 50);
}

function extractFunctionNames(code) {
  const names = new Set();
  const source = String(code || "");

  const patterns = [
    /\bfunction\s+([A-Za-z_][\w]*)/g,
    /\b(?:const|let|var)\s+([A-Za-z_][\w]*)\s*=\s*(?:async\s*)?\(/g,
    /\b(?:const|let|var)\s+([A-Za-z_][\w]*)\s*=\s*(?:async\s*)?[^=]*=>/g,
    /\bclass\s+([A-Za-z_][\w]*)/g,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(source)) !== null) {
      names.add(match[1]);
    }
  }

  return Array.from(names).slice(0, 300);
}

function buildKeywordBigramSet(code) {
  const keywords =
    String(code || "")
      .toLowerCase()
      .match(
        /\b(function|class|if|else|for|while|switch|case|try|catch|async|await|return|import|require|const|let|var|new)\b/g,
      ) || [];

  const bigrams = new Set();
  for (let index = 0; index < keywords.length - 1; index += 1) {
    bigrams.add(`${keywords[index]}:${keywords[index + 1]}`);
  }

  return bigrams;
}

function buildSemanticVector(code) {
  const source = String(code || "");
  return {
    loops: countMatches(source, /\b(for|while|do)\b/g),
    conditionals: countMatches(source, /\bif\b|\bswitch\b|\bcase\b/g),
    exceptions: countMatches(source, /\btry\b|\bcatch\b|\bthrow\b/g),
    async: countMatches(source, /\basync\b|\bawait\b|\.then\s*\(/g),
    declarations: countMatches(source, /\bfunction\b|=>|\bclass\b/g),
    imports: countMatches(source, /\bimport\b|\brequire\s*\(/g),
    collections: countMatches(
      source,
      /\.map\s*\(|\.filter\s*\(|\.reduce\s*\(|\.sort\s*\(/g,
    ),
    routing: countMatches(source, /\brouter\b|\bapp\.use\b|\bexpress\b/g),
    reactHooks: countMatches(
      source,
      /\buseState\b|\buseEffect\b|\buseMemo\b|\buseCallback\b/g,
    ),
  };
}

function cosineSimilarity(vectorA, vectorB) {
  const keys = new Set([...Object.keys(vectorA), ...Object.keys(vectorB)]);
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const key of keys) {
    const valueA = Number(vectorA[key] || 0);
    const valueB = Number(vectorB[key] || 0);
    dotProduct += valueA * valueB;
    normA += valueA * valueA;
    normB += valueB * valueB;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

function jaccardSimilarity(setA, setB) {
  const a = setA || new Set();
  const b = setB || new Set();

  if (a.size === 0 && b.size === 0) {
    return 0;
  }

  let intersectionCount = 0;
  for (const value of a) {
    if (b.has(value)) {
      intersectionCount += 1;
    }
  }

  const unionCount = a.size + b.size - intersectionCount;
  if (unionCount === 0) {
    return 0;
  }

  return intersectionCount / unionCount;
}

function overlapRatio(setA, setB) {
  const a = setA || new Set();
  const b = setB || new Set();

  if (a.size === 0 || b.size === 0) {
    return { ratio: 0, count: 0 };
  }

  let intersectionCount = 0;
  for (const value of a) {
    if (b.has(value)) {
      intersectionCount += 1;
    }
  }

  return {
    count: intersectionCount,
    ratio: intersectionCount / Math.min(a.size, b.size),
  };
}

function round(value, precision = 3) {
  const base = 10 ** precision;
  return Math.round(Number(value || 0) * base) / base;
}

function normalizeCommitHashes(values) {
  const hashes = new Set();
  const items = Array.isArray(values) ? values : [values];

  for (const item of items) {
    const text = String(item || "");
    const matches = text.match(COMMIT_HASH_REGEX) || [];

    for (const match of matches) {
      hashes.add(match.toLowerCase());
    }
  }

  return Array.from(hashes).slice(0, 400);
}

function safeStringId(value) {
  if (!value) {
    return "";
  }

  return String(value);
}

function buildRepositoryProfile(repository) {
  const contentBlob = toCodeBlob(repository.content);
  const tokenSet = buildTokenSet(contentBlob);
  const significantLines = extractSignificantLines(contentBlob);
  const lineHashMap = new Map();

  for (const line of significantLines) {
    lineHashMap.set(sha1(normalizeLine(line)), line);
  }

  const commentHashMap = new Map();
  for (const line of extractCommentLines(contentBlob)) {
    commentHashMap.set(sha1(normalizeLine(line)), line);
  }

  const bugMarkerHashMap = new Map();
  for (const marker of extractBugMarkers(contentBlob)) {
    bugMarkerHashMap.set(sha1(normalizeLine(marker)), marker);
  }

  const commitHashes = normalizeCommitHashes([
    ...(repository.commitSignatures || []),
    contentBlob,
  ]);

  const filePaths = toStringArray(repository.filePaths).map(normalizePath);

  return {
    id: safeStringId(repository._id || repository.id),
    owner: safeStringId(repository.owner),
    name: String(repository.name || ""),
    contentBlob,
    tokenSet,
    lineHashMap,
    commentHashMap,
    bugMarkerHashMap,
    functionNames: extractFunctionNames(contentBlob),
    filePathSet: new Set(filePaths),
    semanticVector: buildSemanticVector(contentBlob),
    keywordBigramSet: buildKeywordBigramSet(contentBlob),
    commitHashSet: new Set(commitHashes),
    sourceMeta: repository.sourceMeta || {},
  };
}

function compareProfiles(candidateProfile, referenceProfile) {
  const tokenSimilarity = jaccardSimilarity(
    candidateProfile.tokenSet,
    referenceProfile.tokenSet,
  );
  const lineOverlap = overlapRatio(
    new Set(candidateProfile.lineHashMap.keys()),
    new Set(referenceProfile.lineHashMap.keys()),
  );
  const semanticSimilarity = cosineSimilarity(
    candidateProfile.semanticVector,
    referenceProfile.semanticVector,
  );
  const astShapeSimilarity = jaccardSimilarity(
    candidateProfile.keywordBigramSet,
    referenceProfile.keywordBigramSet,
  );

  const historyOverlap = overlapRatio(
    candidateProfile.commitHashSet,
    referenceProfile.commitHashSet,
  );

  const sharedComments = overlapRatio(
    new Set(candidateProfile.commentHashMap.keys()),
    new Set(referenceProfile.commentHashMap.keys()),
  );

  const sharedBugMarkers = overlapRatio(
    new Set(candidateProfile.bugMarkerHashMap.keys()),
    new Set(referenceProfile.bugMarkerHashMap.keys()),
  );

  const candidateFunctionSet = new Set(
    candidateProfile.functionNames
      .map((name) => name.toLowerCase())
      .filter((name) => !COMMON_FUNCTION_NAMES.has(name)),
  );

  const referenceFunctionSet = new Set(
    referenceProfile.functionNames
      .map((name) => name.toLowerCase())
      .filter((name) => !COMMON_FUNCTION_NAMES.has(name)),
  );

  const sharedFunctionScaffold = overlapRatio(
    candidateFunctionSet,
    referenceFunctionSet,
  );

  const filePatternSimilarity = jaccardSimilarity(
    candidateProfile.filePathSet,
    referenceProfile.filePathSet,
  );

  let rawScore = 0;
  if (historyOverlap.count > 0) {
    rawScore += 45;
  }

  rawScore += tokenSimilarity * 22;
  rawScore += lineOverlap.ratio * 22;
  rawScore += semanticSimilarity * 16;
  rawScore += astShapeSimilarity * 10;
  rawScore += sharedComments.ratio * 4;
  rawScore += sharedBugMarkers.ratio * 4;
  rawScore += sharedFunctionScaffold.ratio * 4;
  rawScore += filePatternSimilarity * 3;

  const score = Math.min(100, rawScore);

  return {
    referenceRepo: {
      id: referenceProfile.id,
      name: referenceProfile.name,
      owner: referenceProfile.owner,
    },
    score: round(score, 2),
    tokenSimilarity: round(tokenSimilarity),
    exactLineOverlap: round(lineOverlap.ratio),
    matchingLineCount: lineOverlap.count,
    semanticSimilarity: round(semanticSimilarity),
    astShapeSimilarity: round(astShapeSimilarity),
    gitHistoryOverlap: {
      detected: historyOverlap.count > 0,
      overlapCount: historyOverlap.count,
      overlapRatio: round(historyOverlap.ratio),
      matchingCommitHashes: Array.from(candidateProfile.commitHashSet).filter(
        (hash) => referenceProfile.commitHashSet.has(hash),
      ),
    },
    humanSignals: {
      sharedComments: round(sharedComments.ratio),
      sharedCommentCount: sharedComments.count,
      sharedBugMarkers: round(sharedBugMarkers.ratio),
      sharedBugMarkerCount: sharedBugMarkers.count,
      sharedFunctionScaffold: round(sharedFunctionScaffold.ratio),
      sharedFunctionCount: sharedFunctionScaffold.count,
      sharedFilePattern: round(filePatternSimilarity),
    },
  };
}

function riskLevelFromScore(score) {
  if (score >= 70) {
    return "high";
  }

  if (score >= 40) {
    return "medium";
  }

  return "low";
}

function buildSearchQueries(candidateProfile, referenceProfiles) {
  const frequencyByHash = new Map();
  for (const referenceProfile of referenceProfiles) {
    for (const hash of referenceProfile.lineHashMap.keys()) {
      frequencyByHash.set(hash, (frequencyByHash.get(hash) || 0) + 1);
    }
  }

  const rankedCandidates = [];
  for (const [hash, line] of candidateProfile.lineHashMap.entries()) {
    const frequency = frequencyByHash.get(hash) || 0;
    rankedCandidates.push({ line, frequency });
  }

  rankedCandidates.sort((a, b) => {
    if (a.frequency !== b.frequency) {
      return a.frequency - b.frequency;
    }

    return b.line.length - a.line.length;
  });

  const uniqueQueries = [];
  for (const item of rankedCandidates) {
    if (item.line.length < 24) {
      continue;
    }

    uniqueQueries.push(`"${item.line.slice(0, 96)}"`);
    if (uniqueQueries.length >= 5) {
      break;
    }
  }

  return uniqueQueries;
}

function analyzeRepositoryAgainstCollection(
  candidateRepository,
  repositoryCollection,
) {
  const candidateProfile = buildRepositoryProfile(candidateRepository || {});
  const referenceProfiles = (repositoryCollection || [])
    .filter((repo) => {
      const refId = safeStringId(repo._id || repo.id);
      return refId !== "" && refId !== candidateProfile.id;
    })
    .map((repo) => buildRepositoryProfile(repo));

  const comparisons = referenceProfiles
    .map((referenceProfile) =>
      compareProfiles(candidateProfile, referenceProfile),
    )
    .sort((left, right) => right.score - left.score);

  const strongestMatch = comparisons[0] || null;

  const maxTokenSimilarity = strongestMatch
    ? strongestMatch.tokenSimilarity
    : 0;
  const maxExactLineOverlap = strongestMatch
    ? strongestMatch.exactLineOverlap
    : 0;
  const maxSemanticSimilarity = strongestMatch
    ? strongestMatch.semanticSimilarity
    : 0;
  const maxAstSimilarity = strongestMatch
    ? strongestMatch.astShapeSimilarity
    : 0;
  const gitHistoryDetected = comparisons.some(
    (comparison) => comparison.gitHistoryOverlap.detected,
  );

  const internalExactSnippetMatches = comparisons
    .filter(
      (comparison) =>
        comparison.matchingLineCount >= 3 || comparison.exactLineOverlap >= 0.2,
    )
    .slice(0, 5)
    .map((comparison) => ({
      repositoryId: comparison.referenceRepo.id,
      repositoryName: comparison.referenceRepo.name,
      overlapScore: comparison.exactLineOverlap,
      matchingLineCount: comparison.matchingLineCount,
    }));

  const attributionProvided = Boolean(
    candidateProfile.sourceMeta.originUrl ||
    candidateProfile.sourceMeta.attributionText,
  );

  const claimedAsOriginal =
    candidateProfile.sourceMeta.claimedAsOriginal === undefined
      ? true
      : Boolean(candidateProfile.sourceMeta.claimedAsOriginal);

  const rawRiskScore = strongestMatch ? strongestMatch.score : 0;
  const adjustedRiskScore = Math.max(
    0,
    rawRiskScore - (attributionProvided && !claimedAsOriginal ? 10 : 0),
  );

  const riskLevel = riskLevelFromScore(adjustedRiskScore);
  const detectable =
    adjustedRiskScore >= 35 ||
    gitHistoryDetected ||
    internalExactSnippetMatches.length > 0;

  const matchedHistoryHashes = strongestMatch
    ? strongestMatch.gitHistoryOverlap.matchingCommitHashes
    : [];

  return {
    summary: {
      detectable,
      riskScore: round(adjustedRiskScore, 2),
      riskLevel,
      likelySourceRepository: strongestMatch
        ? {
            id: strongestMatch.referenceRepo.id,
            name: strongestMatch.referenceRepo.name,
            owner: strongestMatch.referenceRepo.owner,
            matchScore: strongestMatch.score,
          }
        : null,
      attributionProvided,
      claimedAsOriginal,
      checkedAt: new Date().toISOString(),
    },
    checks: {
      gitHistory: {
        detected: gitHistoryDetected,
        matchedCommitHashCount: matchedHistoryHashes.length,
        matchedCommitHashes: matchedHistoryHashes.slice(0, 20),
        note: "Commit overlap is easiest to verify when original history is preserved.",
      },
      codeSimilarity: {
        maxTextSimilarity: maxTokenSimilarity,
        maxExactLineOverlap,
        strongestInternalMatches: comparisons.slice(0, 3).map((comparison) => ({
          repositoryId: comparison.referenceRepo.id,
          repositoryName: comparison.referenceRepo.name,
          score: comparison.score,
          tokenSimilarity: comparison.tokenSimilarity,
          exactLineOverlap: comparison.exactLineOverlap,
        })),
      },
      githubSearch: {
        searchQueries: buildSearchQueries(candidateProfile, referenceProfiles),
        internalExactSnippetMatches,
        note: "Quoted search queries can be used directly in GitHub code search.",
      },
      aiSimilarity: {
        semanticSimilarity: maxSemanticSimilarity,
        astShapeSimilarity: maxAstSimilarity,
        note: "Semantic and keyword-structure overlap flags logic-level copying.",
      },
      humanSignals: {
        strongestMatchSignals: strongestMatch
          ? strongestMatch.humanSignals
          : null,
        note: "Repeated comments, bug markers, and scaffolding are common manual-review clues.",
      },
      attribution: {
        sourceUrl: candidateProfile.sourceMeta.originUrl || null,
        attributionText: candidateProfile.sourceMeta.attributionText || null,
        policyHint:
          "Open-source reuse is acceptable when attribution is explicit and changes are substantial.",
      },
    },
  };
}

module.exports = {
  analyzeRepositoryAgainstCollection,
};
