import { getAuth } from "@clerk/express";
import { sql } from "../config/db.js";

export const protect = async (req, res, next) => {
    try {
        const auth = getAuth(req);
        const userId = auth?.userId;

        if (!userId) {
            return res.status(401).json({
                error: "Not authorized, authentication required"
            });
        }

        req.user = { id: userId };

        const userActivePlan = auth.has({ plan: "premium" })
            ? "premium"
            : "free";

        const users = await sql`
            SELECT plan FROM users WHERE id = ${userId}
        `;

        if (users.length === 0) {
            return res.status(404).json({
                error: "User profile not found"
            });
        }

        const userPlan = users[0].plan;

        if (userActivePlan !== userPlan) {
            await sql`
                UPDATE users
                SET plan = ${userActivePlan}
                WHERE id = ${userId}
            `;
        }

        next();
    } catch (error) {
        next(error);
    }
};