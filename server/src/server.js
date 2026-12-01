import "dotenv/config";
import app from "./app.js";
import { initDB } from "./config/db.js";

const port = process.env.PORT || 3000;

const startServer = async () => {
    try {
        await initDB();

        app.listen(port, "0.0.0.0", () => {
            console.log(`Server is running on port: ${port}`);
        });
    } catch (error) {
        console.error("Failed to start server:", error.message);
        process.exit(1);
    }
};

startServer();
