import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { clerkMiddleware } from "@clerk/express";

import { handleClerkWebhook } from "./controllers/webhook.controller.js";
import meetingRouter from "./routes/meeting.routes.js";

const app = express();

const allowedOrigins = process.env.ORIGINS.split(",");

app.use(
    cors({
        origin: allowedOrigins,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    }),
);

app.use(
    "/api/clerk",
    express.raw({ type: "application/json" }),
    handleClerkWebhook,
);

app.use(express.json());
app.use(cookieParser());
app.use(clerkMiddleware());

app.get("/", (req, res) => {
    res.status(200).send("API IS WORKING");
});

app.use("/api/meetings", meetingRouter);

export default app;
