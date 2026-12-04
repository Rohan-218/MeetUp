import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { clerkMiddleware } from "@clerk/express";

import { handleClerkWebhook } from "./controllers/webhook.controller.js";
import meetingRouter from "./routes/meeting.routes.js";

const app = express();

const allowedOrigins = (
    process.env.ORIGINS || "http://localhost:5174"
)
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin.replace(/\/+$/, ""))) {
                return callback(null, true);
            }

            return callback(new Error(`Not allowed by CORS: ${origin}`));
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    })
);

app.use(
    "/api/clerk",
    express.raw({ type: "application/json" }),
    handleClerkWebhook
);

app.use(express.json());
app.use(cookieParser());
app.use(clerkMiddleware());

app.get("/", (req, res) => {
    res.status(200).send("API IS WORKING");
});

app.use("/api/meetings", meetingRouter);

app.use((err, _req, res, _next) => {
    console.error(`[Error] ${err.message}`);
    res.status(500).json({ error: err.message });
});

export default app;