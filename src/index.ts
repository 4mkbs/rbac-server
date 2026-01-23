import express, { Application } from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config";
import { connectDB } from "./config/database";
import routes from "./routes";
import { errorHandler, notFoundHandler, generalLimiter } from "./middleware";

const app: Application = express();

// Connect to MongoDB on cold start
let isConnected = false;
const ensureDbConnected = async () => {
  if (!isConnected) {
    await connectDB();
    isConnected = true;
  }
};

// Security Middleware
app.use(helmet());

// CORS - allow multiple origins for production
const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:5173",
  config.frontendUrl,
  "https://rbac-client-xi.vercel.app",
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, etc.)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, true); // Allow all origins in production for now
    },
    credentials: true,
  })
);

// Rate limiting
app.use(generalLimiter);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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

// Start server only in non-serverless environment
if (process.env.NODE_ENV !== "production" || !process.env.VERCEL) {
  const startServer = async (): Promise<void> => {
    try {
      // Connect to MongoDB
      await connectDB();

      app.listen(config.port, () => {
        console.log(`🚀 Server running on port ${config.port}`);
        console.log(`📝 Environment: ${config.nodeEnv}`);
        console.log(`🔗 API URL: http://localhost:${config.port}/api`);
      });
    } catch (error) {
      console.error("Failed to start server:", error);
      process.exit(1);
    }
  };

  startServer();
}

// Export for Vercel serverless (both ESM and CommonJS)
export default app;
module.exports = app;
