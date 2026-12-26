import express, { Application } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import { config } from "./config";
import { connectDB } from "./config/database";
import routes from "./routes";
import { errorHandler, notFoundHandler, generalLimiter } from "./middleware";

const app: Application = express();

// Connect to MongoDB on cold start
const ensureDbConnected = async () => {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    await connectDB();
  }
};

// Security Middleware
app.use(helmet());

// CORS - only known frontends may read responses
app.use(cors({ origin: config.allowedOrigins, credentials: true }));

// Rate limiting
app.use(generalLimiter);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Trust proxy for rate limiting behind reverse proxy
app.set("trust proxy", 1);

// Ensure DB is connected before handling requests
app.use(async (req, res, next) => {
  try {
    await ensureDbConnected();
    next();
  } catch (error) {
    next(error);
  }
});

// API Routes
app.use("/api", routes);

// Root route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "RBAC Admin & Project Management System API",
    version: "1.0.0",
    docs: "/api/health",
  });
});

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
