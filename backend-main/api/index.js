const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bodyParser = require("body-parser");
const dotenv = require("dotenv");

dotenv.config();

const mainRouter = require("../routes/main.router");

const app = express();

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(bodyParser.json());
app.use(express.json());

// Serverless-safe connection cache — reuse the connection across warm invocations.
let cachedConnection = null;

async function connectDB() {
  if (cachedConnection && mongoose.connection.readyState === 1) {
    return cachedConnection;
  }

  const mongoURI = (process.env.MONGODB_URI || "").trim();
  if (!mongoURI) {
    throw new Error("MONGODB_URI environment variable is not set");
  }

  if (mongoose.connection.readyState === 2) {
    // Already connecting — wait for it
    await new Promise((resolve, reject) => {
      mongoose.connection.once("connected", resolve);
      mongoose.connection.once("error", reject);
    });
    cachedConnection = mongoose.connection;
    return cachedConnection;
  }

  const conn = await mongoose.connect(mongoURI, {
    serverSelectionTimeoutMS: 8000,
    socketTimeoutMS: 10000,
  });

  cachedConnection = conn;
  return conn;
}

// Ensure DB is connected before every request
app.use(async (req, res, next) => {
  // Health route doesn't need DB
  if (req.path === "/health") {
    return next();
  }

  try {
    await connectDB();
    next();
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    res
      .status(503)
      .json({ error: "Database unavailable", detail: err.message });
  }
});

// Health-check — shows env var presence + Mongoose connection state
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mongoState: mongoose.connection.readyState,
    mongoURI: process.env.MONGODB_URI ? "set" : "missing",
    jwtSecret: process.env.JWT_SECRET_KEY ? "set" : "missing",
  });
});

app.use("/", mainRouter);

module.exports = app;
