import { sql } from "../config/db.js";
import { randomBytes } from "crypto";

const generateMeetingId = () => {
    const chars = "abcdefghijklmnopqrstuvwxyz";
    const bytes = randomBytes(9);

    const id = Array.from(bytes, (byte) =>
        chars[byte % chars.length]
    ).join("");

    return `${id.slice(0, 3)}-${id.slice(3, 6)}-${id.slice(6, 9)}`;
};

const FREE_MEETING_LIMIT = 30;
const FREE_MAX_PARTICIPANTS = 10;
const PREMIUM_MAX_PARTICIPANTS = 100;

// Create meeting
export const createMeeting = async (req, res) => {
    try {
        const { title } = req.body;
        const userId = req.user.id;

        // Validate meeting title
        if (title !== undefined && typeof title !== "string") {
            return res.status(400).json({
                error: "Meeting title must be a string"
            });
        }

        const meetingTitle = title?.trim() || "Instant Meeting";

        if (meetingTitle.length > 255) {
            return res.status(400).json({
                error: "Meeting title cannot exceed 255 characters"
            });
        }

        // Fetch user details and plan
        const [user] = await sql`
            SELECT name, plan
            FROM users
            WHERE id = ${userId}
        `;

        if (!user) {
            return res.status(404).json({
                error: "User not found"
            });
        }

        const userPlan = user.plan?.toLowerCase() || "free";

        // Check monthly meeting limit
        if (userPlan === "free") {
            const [monthlyCountResult] = await sql`
                SELECT COUNT(*) AS count
                FROM meetings
                WHERE host_id = ${userId}
                AND created_at >= date_trunc('month', NOW())
            `;

            const monthlyCount = Number(monthlyCountResult.count);

            if (monthlyCount >= FREE_MEETING_LIMIT) {
                return res.status(403).json({
                    error: "Monthly limit reached. Free plan includes 30 meetings per month. Please upgrade to Premium for unlimited meetings.",
                    limitReached: true,
                    monthlyCount,
                    limit: FREE_MEETING_LIMIT
                });
            }
        }

        // Create meeting and insert host as participant atomically
        let meeting;
        let attempts = 0;
        const maxAttempts = 3;

        while (attempts < maxAttempts) {
            const meetingId = generateMeetingId();

            try {
                const [createdMeeting] = await sql`
                    WITH new_meeting AS (
                        INSERT INTO meetings (
                            meeting_id,
                            title,
                            host_id,
                            status
                        )
                        VALUES (
                            ${meetingId},
                            ${meetingTitle},
                            ${userId},
                            'active'
                        )
                        RETURNING id, meeting_id, title, host_id, status, created_at
                    ),
                    host_participant AS (
                        INSERT INTO meeting_participants (
                            meeting_id,
                            user_id,
                            name
                        )
                        SELECT
                            id,
                            ${userId},
                            ${user.name || "Host"}
                        FROM new_meeting
                        RETURNING id
                    )
                    SELECT *
                    FROM new_meeting
                `;

                meeting = createdMeeting;
                break;

            } catch (error) {
                // Retry only if meeting ID already exists
                if (
                    error.code === "23505" &&
                    error.constraint === "meetings_meeting_id_key" &&
                    attempts < maxAttempts - 1
                ) {
                    attempts++;
                    continue;
                }

                throw error;
            }
        }

        if (!meeting) {
            throw new Error("Unable to generate a unique meeting ID");
        }

        return res.status(201).json({
            meeting: {
                id: meeting.id,
                meetingId: meeting.meeting_id,
                title: meeting.title,
                status: meeting.status,
                host: meeting.host_id,
                createdAt: meeting.created_at
            }
        });

    } catch (error) {
        console.error("Error creating meeting:", error);
        return res.status(500).json({
            error: "Internal server error",
            message: error.message
        });
    }
};

// Get meeting by id
export const getMeeting = async (req, res) => {
    try {
        const { meetingId } = req.params;

        const [meeting] = await sql`
            SELECT
                m.*,
                u.id AS host_user_id,
                u.name AS host_name,
                u.email AS host_email
            FROM meetings m
            JOIN users u ON m.host_id = u.id
            WHERE m.meeting_id = ${meetingId}
        `;

        if (!meeting) {
            return res.status(404).json({
                error: "Meeting not found"
            });
        }

        if (meeting.status === "ended") {
            return res.status(400).json({
                error: "This meeting has ended"
            });
        }

        return res.status(200).json({
            meeting: {
                id: meeting.id,
                meetingId: meeting.meeting_id,
                title: meeting.title,
                status: meeting.status,
                createdAt: meeting.created_at,
                host: {
                    id: meeting.host_user_id,
                    name: meeting.host_name,
                    email: meeting.host_email
                }
            }
        });

    } catch (error) {
        console.error("Error fetching meeting:", error);
        return res.status(500).json({
            error: "Internal server error",
            message: error.message
        });
    }
};

// Get user's meeting sessions
export const getUserSessions = async (req, res) => {
    try {
        const userId = req.user.id;

        // Fetch meetings with participants and messages
        const meetings = await sql`
            SELECT
                m.id,
                m.meeting_id,
                m.title,
                m.status,
                m.created_at,
                m.ended_at,
                m.host_id,
                u.name AS host_name,
                u.email AS host_email,

                COALESCE(
                    (
                        SELECT json_agg(
                            json_build_object(
                                'user',
                                CASE
                                    WHEN mp.user_id IS NOT NULL
                                    THEN json_build_object(
                                        'id', mp.user_id,
                                        'email', pu.email
                                    )
                                    ELSE NULL
                                END,
                                'name', mp.name,
                                'joinedAt', mp.joined_at,
                                'leftAt', mp.left_at
                            )
                            ORDER BY mp.joined_at ASC
                        )
                        FROM meeting_participants mp
                        LEFT JOIN users pu ON mp.user_id = pu.id
                        WHERE mp.meeting_id = m.id
                    ),
                    '[]'::json
                ) AS participants,

                COALESCE(
                    (
                        SELECT json_agg(
                            json_build_object(
                                'id', msg.id,
                                'sender', msg.sender_id,
                                'senderName', msg.sender_name,
                                'text', msg.text,
                                'timestamp', msg.timestamp
                            )
                            ORDER BY msg.timestamp ASC
                        )
                        FROM meeting_messages msg
                        WHERE msg.meeting_id = m.id
                    ),
                    '[]'::json
                ) AS messages

            FROM meetings m
            JOIN users u ON m.host_id = u.id
            WHERE
                m.host_id = ${userId}
                OR EXISTS (
                    SELECT 1
                    FROM meeting_participants mp
                    WHERE mp.meeting_id = m.id
                    AND mp.user_id = ${userId}
                )
            ORDER BY m.created_at DESC
        `;

        const formattedMeetings = meetings.map((m) => ({
            id: m.id,
            meetingId: m.meeting_id,
            title: m.title,
            status: m.status,
            createdAt: m.created_at,
            endedAt: m.ended_at,
            host: {
                id: m.host_id,
                name: m.host_name,
                email: m.host_email
            },
            participants: m.participants,
            messages: m.messages
        }));

        return res.status(200).json({
            meetings: formattedMeetings
        });

    } catch (error) {
        console.error("Error fetching user sessions:", error);
        return res.status(500).json({
            error: "Internal server error",
            message: error.message
        });
    }
};

// Get meeting session details by id
export const getSessionsDetails = async (req, res) => {
    try {
        const { meetingId } = req.params;
        const userId = req.user.id;

        const [meeting] = await sql`
            SELECT
                m.id,
                m.meeting_id,
                m.title,
                m.status,
                m.created_at,
                m.ended_at,
                m.host_id,
                u.name AS host_name,
                u.email AS host_email
            FROM meetings m
            JOIN users u ON m.host_id = u.id
            WHERE m.meeting_id = ${meetingId}
        `;

        if (!meeting) {
            return res.status(404).json({
                error: "Meeting not found"
            });
        }

        const isHost = meeting.host_id === userId;

        if (!isHost) {
            const [participant] = await sql`
                SELECT id
                FROM meeting_participants
                WHERE meeting_id = ${meeting.id}
                AND user_id = ${userId}
                LIMIT 1
            `;

            if (!participant) {
                return res.status(403).json({
                    error: "You are not authorized to access this meeting"
                });
            }
        }

        const [details] = await sql`
            SELECT
                COALESCE(
                    (
                        SELECT json_agg(
                            json_build_object(
                                'user',
                                CASE
                                    WHEN mp.user_id IS NOT NULL
                                    THEN json_build_object(
                                        'id', mp.user_id,
                                        'email', pu.email
                                    )
                                    ELSE NULL
                                END,
                                'name', mp.name,
                                'joinedAt', mp.joined_at,
                                'leftAt', mp.left_at
                            )
                            ORDER BY mp.joined_at ASC
                        )
                        FROM meeting_participants mp
                        LEFT JOIN users pu ON mp.user_id = pu.id
                        WHERE mp.meeting_id = ${meeting.id}
                    ),
                    '[]'::json
                ) AS participants,

                COALESCE(
                    (
                        SELECT json_agg(
                            json_build_object(
                                'id', msg.id,
                                'sender', msg.sender_id,
                                'senderName', msg.sender_name,
                                'text', msg.text,
                                'timestamp', msg.timestamp
                            )
                            ORDER BY msg.timestamp ASC
                        )
                        FROM meeting_messages msg
                        WHERE msg.meeting_id = ${meeting.id}
                    ),
                    '[]'::json
                ) AS messages
        `;

        const formattedMeeting = {
            id: meeting.id,
            meetingId: meeting.meeting_id,
            title: meeting.title,
            status: meeting.status,
            createdAt: meeting.created_at,
            endedAt: meeting.ended_at,
            host: {
                id: meeting.host_id,
                name: meeting.host_name,
                email: meeting.host_email
            },
            participants: details.participants,
            messages: details.messages
        };

        return res.status(200).json({
            meeting: formattedMeeting
        });

    } catch (error) {
        console.error("Error fetching meeting details:", error);

        return res.status(500).json({
            error: "Internal server error"
        });
    }
};

// Get plan and meetings statistics for user dashboard
export const getMeetingStats = async (req, res) => {
    try {
        const userId = req.user.id;

        const [stats] = await sql`
            SELECT
                u.plan,
                COUNT(m.id) AS total_meetings,

                COUNT(m.id) FILTER (
                    WHERE m.created_at >= date_trunc('month', NOW())
                ) AS monthly_count,

                COUNT(m.id) FILTER (
                    WHERE m.status = 'active'
                ) AS active_meetings,

                COUNT(m.id) FILTER (
                    WHERE m.status = 'ended'
                ) AS completed_meetings

            FROM users u
            LEFT JOIN meetings m ON m.host_id = u.id
            WHERE u.id = ${userId}
            GROUP BY u.id, u.plan
        `;

        if (!stats) {
            return res.status(404).json({
                error: "User not found"
            });
        }

        const userPlan = stats.plan?.toLowerCase() || "free";

        const monthlyCount = Number(stats.monthly_count);
        const monthlyLimit = userPlan === "premium"
            ? null
            : FREE_MEETING_LIMIT;

        return res.status(200).json({
            stats: {
                userPlan,
                totalMeetings: Number(stats.total_meetings),
                monthlyCount,
                monthlyLimit,
                remainingMeetings: monthlyLimit === null
                    ? null
                    : Math.max(0, monthlyLimit - monthlyCount),
                activeMeetings: Number(stats.active_meetings),
                completedMeetings: Number(stats.completed_meetings),
                maxParticipants: userPlan === "premium"
                    ? PREMIUM_MAX_PARTICIPANTS
                    : FREE_MAX_PARTICIPANTS
            }
        });

    } catch (error) {
        console.error("Error fetching meeting statistics:", error);
        return res.status(500).json({
            error: "Internal server error",
            message: error.message
        });
    }
};