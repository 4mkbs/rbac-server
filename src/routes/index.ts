import { Router } from "express";
import authRoutes from "./auth";
import userRoutes from "./users";
import projectRoutes from "./projects";
import auditLogRoutes from "./auditLogs";

const router: Router = Router();

// Mount routes
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/projects", projectRoutes);
router.use("/audit-logs", auditLogRoutes);

// Health check
router.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "API is running",
    timestamp: new Date().toISOString(),
  });
});

export default router;
