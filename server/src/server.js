import "dotenv/config";
import { createServer } from "http";
import { Server } from "socket.io";

import app from "./app.js";
import { initDB } from "./config/db.js";
import { setupSocketIO } from "./socket.js";

const port = process.env.PORT || 3000;

const allowedOrigins = process.env.ORIGINS
    ?.split(",")
    .map((origin) => origin.trim()) || [];

const httpServer = createServer(app);

const io = new Server(httpServer, {
    cors: {
        origin: allowedOrigins,
        credentials: true,
        methods: ["GET", "POST"]
    }
});

setupSocketIO(io);

const startServer = async () => {
    try {
        await initDB();

        httpServer.listen(port, "0.0.0.0", () => {
            console.log(`Server is running on port: ${port}`);
        });
    } catch (err) {
        console.error("Failed to start server:", err.message);
        process.exit(1);
    }
};

startServer();

export { io };