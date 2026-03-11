import React, { useState, useEffect } from "react";
import "./dashboard.css";
import Navbar from "../Navbar";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3002";

function formatPercent(value) {
  const numeric = Number(value || 0);
  return `${Math.round(numeric * 100)}%`;
}

function getRiskClass(riskLevel) {
  if (riskLevel === "high") {
    return "risk-high";
  }

  if (riskLevel === "medium") {
    return "risk-medium";
  }

  return "risk-low";
}

function getDetectionSummary(repo) {
  const detection = repo.copyDetection;
  if (!detection) {
    return (
      <p className="detection-muted">
        No detection report yet. Update or create this repository to generate
        one.
      </p>
    );
  }

  const summary = detection.summary || {};
  const checks = detection.checks || {};

  return (
    <div className="detection-block">
      <div className="risk-row">
        <span className={`risk-pill ${getRiskClass(summary.riskLevel)}`}>
          Copy Risk: {summary.riskLevel || "low"} ({summary.riskScore ?? 0})
        </span>
        <span className="detectability-pill">
          {summary.detectable ? "Detectable" : "Low signal"}
        </span>
      </div>

      {summary.likelySourceRepository?.name && (
        <p className="detection-muted">
          Likely source: {summary.likelySourceRepository.name}
        </p>
      )}

      <div className="signal-grid">
        <p>
          <strong>History:</strong>{" "}
          {checks.gitHistory?.detected ? "overlap found" : "no overlap"}
        </p>
        <p>
          <strong>Code:</strong>{" "}
          {formatPercent(checks.codeSimilarity?.maxTextSimilarity)} similar
        </p>
        <p>
          <strong>Exact lines:</strong>{" "}
          {formatPercent(checks.codeSimilarity?.maxExactLineOverlap)}
        </p>
        <p>
          <strong>AI semantic:</strong>{" "}
          {formatPercent(checks.aiSimilarity?.semanticSimilarity)}
        </p>
        <p>
          <strong>AST shape:</strong>{" "}
          {formatPercent(checks.aiSimilarity?.astShapeSimilarity)}
        </p>
      </div>

      {checks.githubSearch?.searchQueries?.[0] && (
        <p className="detection-muted">
          Search fingerprint: {checks.githubSearch.searchQueries[0]}
        </p>
      )}
    </div>
  );
}

const Dashboard = () => {
  const [repositories, setRepositories] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestedRepositories, setSuggestedRepositories] = useState([]);
  const [searchResults, setSearchResults] = useState([]);

  useEffect(() => {
    const userId = localStorage.getItem("userId");

    const enrichRepositoriesWithDetection = async (repoList) => {
      const enrichedList = await Promise.all(
        (repoList || []).map(async (repo) => {
          if (repo.copyDetection) {
            return repo;
          }

          try {
            const response = await fetch(
              `${API_BASE_URL}/repo/detection/${repo._id}/run`,
              {
                method: "POST",
              },
            );

            if (!response.ok) {
              return repo;
            }

            const data = await response.json();
            return { ...repo, copyDetection: data.copyDetection };
          } catch (err) {
            console.error("Error while running detection: ", err);
            return repo;
          }
        }),
      );

      return enrichedList;
    };

    const fetchRepositories = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/repo/user/${userId}`);
        const data = await response.json();
        const userRepos = Array.isArray(data.repositories)
          ? data.repositories
          : [];
        const enrichedRepos = await enrichRepositoriesWithDetection(userRepos);
        setRepositories(enrichedRepos);
      } catch (err) {
        console.error("Error while fetching repositories: ", err);
      }
    };

    const fetchSuggestedRepositories = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/repo/all`);
        const data = await response.json();
        const allRepos = Array.isArray(data) ? data : [];
        const enrichedRepos = await enrichRepositoriesWithDetection(allRepos);
        setSuggestedRepositories(enrichedRepos);
      } catch (err) {
        console.error("Error while fetching repositories: ", err);
      }
    };

    fetchRepositories();
    fetchSuggestedRepositories();
  }, []);

  useEffect(() => {
    if (searchQuery === "") {
      setSearchResults(repositories);
      return;
    }

    const filteredRepo = repositories.filter((repo) =>
      repo.name.toLowerCase().includes(searchQuery.toLowerCase()),
    );
    setSearchResults(filteredRepo);
  }, [searchQuery, repositories]);

  return (
    <>
      <Navbar />
      <section id="dashboard">
        <aside className="dashboard-column">
          <h3>Suggested Repositories</h3>
          {suggestedRepositories.map((repo) => (
            <div className="repo-card" key={repo._id}>
              <h4>{repo.name}</h4>
              <p>{repo.description || "No description"}</p>
              {getDetectionSummary(repo)}
            </div>
          ))}
        </aside>

        <main className="dashboard-main">
          <h2>Your Repositories</h2>
          <div id="search">
            <input
              type="text"
              value={searchQuery}
              placeholder="Search your repositories"
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {searchResults.map((repo) => (
            <div className="repo-card" key={repo._id}>
              <h4>{repo.name}</h4>
              <p>{repo.description || "No description"}</p>
              {getDetectionSummary(repo)}
            </div>
          ))}
        </main>

        <aside className="dashboard-column insights-panel">
          <h3>How Copying Gets Detected</h3>
          <ul>
            <li>Git history overlap with known commit hashes.</li>
            <li>Code similarity even after variable or formatting changes.</li>
            <li>Searchable fingerprints that match unique snippets online.</li>
            <li>Semantic and AST-style logic overlap detection.</li>
            <li>Human-review clues like comments, architecture, and bugs.</li>
          </ul>
        </aside>
      </section>
    </>
  );
};

export default Dashboard;
