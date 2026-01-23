import { Router } from "express";
import authRoutes from "./auth";
import userRoutes from "./users";
import projectRoutes from "./projects";
import { User, Project, Invite, AuditLog } from "../models";
import { UserRole, UserStatus, ProjectStatus } from "../types/enums";

const router = Router();

// Mount routes
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/projects", projectRoutes);

// Health check
router.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "API is running",
    timestamp: new Date().toISOString(),
  });
});

// Seed endpoint (for production setup - call once)
router.post("/seed", async (req, res) => {
  try {
    const { secretKey } = req.body;

    // Simple protection - require a secret key
    if (
      secretKey !== process.env.SEED_SECRET_KEY &&
      secretKey !== "initial-setup-key-2026"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid secret key",
      });
    }

    // Check if already seeded
    const existingAdmin = await User.findOne({ email: "admin@example.com" });
    if (existingAdmin) {
      return res.json({
        success: true,
        message: "Database already seeded",
      });
    }

    // Create admin user
    const admin = await User.create({
      name: "Admin User",
      email: "admin@example.com",
      password: "Admin@123",
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });

    // Create manager user
    const manager = await User.create({
      name: "Manager User",
      email: "manager@example.com",
      password: "Manager@123",
      role: UserRole.MANAGER,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });

    // Create staff user
    const staff = await User.create({
      name: "Staff User",
      email: "staff@example.com",
      password: "Staff@123",
      role: UserRole.STAFF,
      status: UserStatus.ACTIVE,
      invitedAt: new Date(),
    });

    // Create sample projects
    await Project.create([
      {
        name: "E-commerce Platform",
        description:
          "Building a modern e-commerce platform with React and Node.js",
        status: ProjectStatus.ACTIVE,
        createdBy: admin._id,
      },
      {
        name: "Mobile App Development",
        description: "Cross-platform mobile application using React Native",
        status: ProjectStatus.ACTIVE,
        createdBy: manager._id,
      },
      {
        name: "Data Analytics Dashboard",
        description: "Real-time analytics dashboard with data visualization",
        status: ProjectStatus.ACTIVE,
        createdBy: staff._id,
      },
    ]);

    res.json({
      success: true,
      message: "Database seeded successfully",
      data: {
        users: [
          { email: "admin@example.com", password: "Admin@123", role: "ADMIN" },
          {
            email: "manager@example.com",
            password: "Manager@123",
            role: "MANAGER",
          },
          { email: "staff@example.com", password: "Staff@123", role: "STAFF" },
        ],
      },
    });
  } catch (error) {
    console.error("Seed error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to seed database",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

export default router;
