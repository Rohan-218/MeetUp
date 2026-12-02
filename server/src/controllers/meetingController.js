import { sql } from "../config/db.js";

const generateMeetingId = () => {
	const chars = "abcdefghijklmnopqrstuvwxyz";
	const segment = (len) => Array.from({length: len},
		() => chars[Math.floor(Math.random() * chars.length)]).join("");
	return `${segment(3)}-${segment(3)}-${segment(3)}`;
};

// Create meeting
export const createMeeting = async (req, res) => {
	try {
		const { title } = req.body;
		const userId = req.user.id;

		// Fetch user details & plan
		const users = await sql`SELECT name, plan FROM users WHERE id = ${userId}`;
		const userPlan = users[0]?.plan || "free";

		// Check if the user has exceeded the meeting limit
		if (userPlan === "free") {
			const monthlyCountResult = await sql`
				SELECT COUNT(*) as count
				FROM meetings
				WHERE host_id = ${userId}
				AND created_at >= date_trunc('month', NOW())
			`;

			const monthlyCount = Number(monthlyCountResult[0]?.count || 0);

			if (monthlyCount >= 30) {
				return res.status(403).json({
					error: "Monthly limit reached. Free plan includes 30 meetings per month. Please upgrade to Premium for unlimited meeting!",
					limitReached: true,
					monthlyCount,
					limit: 30
				});
			}
		}

		let meetingId = generateMeetingId();

		// Ensure unique ID
		let existing = await sql`SELECT id FROM meetings WHERE meeting_id = ${meetingId}`;
		while (existing.length > 0) {
			meetingId = generateMeetingId();
			existing = await sql`SELECT id FROM meetings WHERE meeting_id = ${meetingId}`;
		}

		const [meeting] = await sql`
			INSERT INTO meetings(meeting_id, title, host_id, status)
			VALUES (${meetingId}, ${title || "Instant Meeting"}, ${userId}, 'active')
			RETURNING id, meeting_id, title, host_id, status, created_at
		`;

		const hostName = users[0]?.name || "Host";

		// Insert host into participants
		await sql`
			INSERT INTO meeting_participants (meeting_id, user_id, name)
			VALUES (${meeting.id}, ${userId}, ${hostName})
		`;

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
		res.status(500).json({ error: error.message });
	}
};

// Get meeting by id
export const getMeeting = async (req, res) => {
	try {
		const { meetingId } = req.params;

		const meetings = await sql`
			SELECT m.*, u.id as host_user_id, u.name as host_name, u.email as host_email
			FROM meetings m JOIN users u ON m.host_id = u.id
			WHERE m.meeting_id = ${meetingId}
		`;

		if (meetings.length === 0) {
			return res.status(404).json({ error : "Meeting not found" });
		}

		const meeting = meetings[0];

		if (meeting.status === "ended") {
			return res.status(400).json({ error: "This meeting has ended" });
		}

		return res.status(201).json({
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
		res.status(500).json({ error: error.message });
	}
};

// Get user's meeting sessions
export const getUserSessions = async (req, res) => {

};

// Get meeting session deatils by id
export const getSessionsDetails = async (req, res) => {

};

// Get plan & meetings statistics for user dashboard
export const getMeetingStats = async (req, res) => {

};