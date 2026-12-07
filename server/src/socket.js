import { sql } from "./config/db.js";
import { verifyToken } from "@clerk/backend";

const rooms = new Map();

const allowedOrigins = process.env.ORIGINS
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean) || [];

const FREE_MAX_PARTICIPANTS = 10;
const PREMIUM_MAX_PARTICIPANTS = 100;
const MAX_MESSAGE_LENGTH = 5000;

// Authenticate Socket.IO connection using Clerk
export function setupSocketIO(io) {
    io.use(async (socket, next) => {
        try {
            const authToken = socket.handshake.auth?.token;

            const cookieHeader = socket.handshake.headers.cookie || "";
            const sessionCookie = cookieHeader
                .split(";")
                .map((cookie) => cookie.trim())
                .find((cookie) => cookie.startsWith("__session="))
                ?.split("=")
                .slice(1)
                .join("=");

            const authorizationHeader =
                socket.handshake.headers.authorization;

            const bearerToken = authorizationHeader?.startsWith("Bearer ")
                ? authorizationHeader.slice(7)
                : null;

            const token = authToken || sessionCookie || bearerToken;

            if (!token) {
                return next(new Error("Authentication required"));
            }

            if (!process.env.CLERK_SECRET_KEY) {
                throw new Error("CLERK_SECRET_KEY is not configured");
            }

            const verifyOptions = {
                secretKey: process.env.CLERK_SECRET_KEY
            };

            if (allowedOrigins.length > 0) {
                verifyOptions.authorizedParties = allowedOrigins;
            }

            const verifiedToken = await verifyToken(token, verifyOptions);

            if (!verifiedToken.sub) {
                return next(new Error("Invalid authentication token"));
            }

            const [user] = await sql`
                SELECT id, name
                FROM users
                WHERE id = ${verifiedToken.sub}
            `;

            if (!user) {
                return next(new Error("User profile not found"));
            }

            socket.data.user = {
                id: user.id,
                name: user.name
            };

            next();

        } catch (err) {
            console.error("Socket authentication error:", err.message);
            next(new Error("Authentication failed"));
        }
    });

    io.on("connection", (socket) => {
        const authenticatedUser = socket.data.user;

        let currentRoomId = null;
        let currentUser = null;

        // Remove participant from room
        const leaveRoom = async (roomId) => {
            if (!roomId) return;

            const roomParticipants = rooms.get(roomId);

            if (!roomParticipants) {
                socket.leave(roomId);
                return;
            }

            const participant = roomParticipants.get(socket.id);

            if (!participant) {
                socket.leave(roomId);
                return;
            }

            roomParticipants.delete(socket.id);

            // Check whether another socket of the same user is still connected
            const hasOtherSocket = Array.from(roomParticipants.values())
                .some((user) => user.userId === participant.userId);

            if (!hasOtherSocket) {
                await sql`
                    UPDATE meeting_participants
                    SET left_at = NOW()
                    WHERE meeting_id = (
                        SELECT id
                        FROM meetings
                        WHERE meeting_id = ${roomId}
                    )
                    AND user_id = ${participant.userId}
                    AND left_at IS NULL
                `;
            }

            socket.to(roomId).emit("user-left", {
                socketId: socket.id,
                user: participant
            });

            socket.leave(roomId);

            if (roomParticipants.size === 0) {
                rooms.delete(roomId);
            }
        };

        // Join meeting room
        socket.on("join-room", async ({
            roomId,
            audioEnabled = true,
            videoEnabled = true
        } = {}) => {
            try {
                if (typeof roomId !== "string" || !roomId.trim()) {
                    return socket.emit("join-error", {
                        message: "Invalid meeting ID"
                    });
                }

                // Leave previous room if switching meetings
                if (currentRoomId) {
                    await leaveRoom(currentRoomId);
                    currentRoomId = null;
                    currentUser = null;
                }

                // Verify meeting from database
                const [meeting] = await sql`
                    SELECT
                        id,
                        meeting_id,
                        host_id,
                        status
                    FROM meetings
                    WHERE meeting_id = ${roomId}
                `;

                if (!meeting) {
                    return socket.emit("meeting-ended", {
                        message: "Meeting not found."
                    });
                }

                if (meeting.status === "ended") {
                    return socket.emit("meeting-ended", {
                        message: "Meeting has already ended."
                    });
                }

                // Fetch host plan
                const [host] = await sql`
                    SELECT plan
                    FROM users
                    WHERE id = ${meeting.host_id}
                `;

                const hostPlan = host?.plan?.toLowerCase() || "free";

                const maxParticipants = hostPlan === "premium"
                    ? PREMIUM_MAX_PARTICIPANTS
                    : FREE_MAX_PARTICIPANTS;

                if (!rooms.has(roomId)) {
                    rooms.set(roomId, new Map());
                }

                const roomParticipants = rooms.get(roomId);

                // Check whether this user already has an active socket
                const alreadyConnected = Array.from(roomParticipants.values())
                    .some((participant) =>
                        participant.userId === authenticatedUser.id
                    );

                const connectedUsers = new Set(
                    Array.from(roomParticipants.values())
                        .map((participant) => participant.userId)
                );

                // Enforce participant limit
                if (
                    !alreadyConnected &&
                    connectedUsers.size >= maxParticipants
                ) {
                    if (roomParticipants.size === 0) {
                        rooms.delete(roomId);
                    }

                    return socket.emit("meeting-ended", {
                        message: `Meeting capacity limit reached. Maximum ${maxParticipants} participants allowed on the ${hostPlan.toUpperCase()} plan.`
                    });
                }

                const isHost = meeting.host_id === authenticatedUser.id;

                currentUser = {
                    socketId: socket.id,
                    userId: authenticatedUser.id,
                    userName: authenticatedUser.name || "Anonymous",
                    isHost,
                    audioEnabled: Boolean(audioEnabled),
                    videoEnabled: Boolean(videoEnabled)
                };

                // Save or update participant record
                const [existingParticipant] = await sql`
                    SELECT id
                    FROM meeting_participants
                    WHERE meeting_id = ${meeting.id}
                    AND user_id = ${authenticatedUser.id}
                    LIMIT 1
                `;

                if (existingParticipant) {
                    await sql`
                        UPDATE meeting_participants
                        SET
                            name = ${currentUser.userName},
                            joined_at = NOW(),
                            left_at = NULL
                        WHERE id = ${existingParticipant.id}
                    `;
                } else {
                    await sql`
                        INSERT INTO meeting_participants (
                            meeting_id,
                            user_id,
                            name,
                            joined_at
                        )
                        VALUES (
                            ${meeting.id},
                            ${authenticatedUser.id},
                            ${currentUser.userName},
                            NOW()
                        )
                    `;
                }

                // Get existing participants before adding the newcomer
                const existingUsers = Array.from(roomParticipants.values());

                socket.join(roomId);

                roomParticipants.set(socket.id, currentUser);

                currentRoomId = roomId;

                // Send existing participants to newcomer
                socket.emit("all-users", existingUsers);

                // Notify existing participants
                socket.to(roomId).emit("user-joined", currentUser);

            } catch (err) {
                console.error("Error joining room:", err);

                socket.emit("join-error", {
                    message: "Failed to join meeting."
                });
            }
        });

        // WebRTC signaling: Offer
        socket.on("offer", ({
            targetSocketId,
            sdp
        } = {}) => {
            try {
                if (!currentRoomId || !rooms.has(currentRoomId)) return;

                const roomParticipants = rooms.get(currentRoomId);

                if (
                    !roomParticipants.has(socket.id) ||
                    !roomParticipants.has(targetSocketId)
                ) {
                    return;
                }

                io.to(targetSocketId).emit("offer", {
                    callerSocketId: socket.id,
                    sdp,
                    callerUser: roomParticipants.get(socket.id)
                });

            } catch (err) {
                console.error("Error sending WebRTC offer:", err);
            }
        });

        // WebRTC signaling: Answer
        socket.on("answer", ({
            targetSocketId,
            sdp
        } = {}) => {
            try {
                if (!currentRoomId || !rooms.has(currentRoomId)) return;

                const roomParticipants = rooms.get(currentRoomId);

                if (
                    !roomParticipants.has(socket.id) ||
                    !roomParticipants.has(targetSocketId)
                ) {
                    return;
                }

                io.to(targetSocketId).emit("answer", {
                    responderSocketId: socket.id,
                    sdp
                });

            } catch (err) {
                console.error("Error sending WebRTC answer:", err);
            }
        });

        // WebRTC signaling: ICE candidate
        socket.on("ice-candidate", ({
            targetSocketId,
            candidate
        } = {}) => {
            try {
                if (!currentRoomId || !rooms.has(currentRoomId)) return;

                const roomParticipants = rooms.get(currentRoomId);

                if (
                    !roomParticipants.has(socket.id) ||
                    !roomParticipants.has(targetSocketId)
                ) {
                    return;
                }

                io.to(targetSocketId).emit("ice-candidate", {
                    senderSocketId: socket.id,
                    candidate
                });

            } catch (err) {
                console.error("Error sending ICE candidate:", err);
            }
        });

        // Toggle audio
        socket.on("toggle-audio", ({ audioEnabled } = {}) => {
            if (!currentRoomId || !rooms.has(currentRoomId)) return;

            if (typeof audioEnabled !== "boolean") return;

            const roomParticipants = rooms.get(currentRoomId);
            const participant = roomParticipants.get(socket.id);

            if (!participant) return;

            participant.audioEnabled = audioEnabled;

            socket.to(currentRoomId).emit("user-toggled-audio", {
                socketId: socket.id,
                audioEnabled
            });
        });

        // Toggle video
        socket.on("toggle-video", ({ videoEnabled } = {}) => {
            if (!currentRoomId || !rooms.has(currentRoomId)) return;

            if (typeof videoEnabled !== "boolean") return;

            const roomParticipants = rooms.get(currentRoomId);
            const participant = roomParticipants.get(socket.id);

            if (!participant) return;

            participant.videoEnabled = videoEnabled;

            socket.to(currentRoomId).emit("user-toggled-video", {
                socketId: socket.id,
                videoEnabled
            });
        });

        // Send chat message
        socket.on("send-message", async ({ message } = {}) => {
            try {
                if (!currentRoomId || !rooms.has(currentRoomId)) return;

                const roomParticipants = rooms.get(currentRoomId);

                if (!roomParticipants.has(socket.id)) return;

                if (typeof message?.text !== "string") return;

                const messageText = message.text.trim();

                if (
                    !messageText ||
                    messageText.length > MAX_MESSAGE_LENGTH
                ) {
                    return;
                }

                const [meeting] = await sql`
                    SELECT id, status
                    FROM meetings
                    WHERE meeting_id = ${currentRoomId}
                `;

                if (!meeting || meeting.status === "ended") return;

                const [savedMessage] = await sql`
                    INSERT INTO meeting_messages (
                        meeting_id,
                        sender_id,
                        sender_name,
                        text,
                        timestamp
                    )
                    VALUES (
                        ${meeting.id},
                        ${authenticatedUser.id},
                        ${currentUser.userName},
                        ${messageText},
                        NOW()
                    )
                    RETURNING id, timestamp
                `;

                io.to(currentRoomId).emit("receive-message", {
                    id: savedMessage.id,
                    senderId: authenticatedUser.id,
                    senderName: currentUser.userName,
                    text: messageText,
                    timestamp: savedMessage.timestamp,
                    senderSocketId: socket.id
                });

            } catch (err) {
                console.error("Error sending chat message:", err);
            }
        });

        // Host ends meeting
        socket.on("end-meeting", async ({ roomId } = {}) => {
            try {
                if (!currentRoomId || roomId !== currentRoomId) return;

                if (!rooms.has(currentRoomId)) return;

                const [meeting] = await sql`
                    SELECT id, host_id, status
                    FROM meetings
                    WHERE meeting_id = ${currentRoomId}
                `;

                if (!meeting) {
                    return socket.emit("end-meeting-error", {
                        message: "Meeting not found."
                    });
                }

                if (meeting.host_id !== authenticatedUser.id) {
                    return socket.emit("end-meeting-error", {
                        message: "Only the host can end this meeting."
                    });
                }

                if (meeting.status === "ended") {
                    return socket.emit("meeting-ended", {
                        message: "Meeting has already ended."
                    });
                }

                await sql`
                    UPDATE meetings
                    SET
                        status = 'ended',
                        ended_at = NOW()
                    WHERE id = ${meeting.id}
                `;

                await sql`
                    UPDATE meeting_participants
                    SET left_at = NOW()
                    WHERE meeting_id = ${meeting.id}
                    AND left_at IS NULL
                `;

                socket.to(currentRoomId).emit("meeting-ended", {
                    message: "The meeting has been ended by the host."
                });

                rooms.delete(currentRoomId);

                io.in(currentRoomId).socketsLeave(currentRoomId);

                currentRoomId = null;
                currentUser = null;

            } catch (err) {
                console.error("Error ending meeting:", err);

                socket.emit("end-meeting-error", {
                    message: "Failed to end meeting."
                });
            }
        });

        // Handle participant disconnection
        socket.on("disconnect", async () => {
            try {
                if (currentRoomId) {
                    await leaveRoom(currentRoomId);
                }

                console.log(
                    `Socket disconnected: ${socket.id}`
                );

            } catch (err) {
                console.error("Error handling socket disconnect:", err);
            }
        });
    });
}