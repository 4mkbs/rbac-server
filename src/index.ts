import app from "./app";
import { config } from "./config";
import { connectDB } from "./config/database";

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
