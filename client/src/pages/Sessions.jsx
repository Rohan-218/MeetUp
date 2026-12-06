import { ArrowLeftIcon } from 'lucide-react';
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import EmptySessions from '../components/sessions/EmptySessions';
import SessionCard from '../components/sessions/SessionCard';
import SessionDetailModal from '../components/sessions/SessionDetailModal';
import api from '../config/api.js';
import Loader from '../components/Loader.jsx';
import { useAuth } from '@clerk/react';

const Sessions = () => {

    const [sessions, setSessions] = useState([]);
    const [selectedSession, setSelectedSessions] = useState(null);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    const {isLoaded, isSignedIn} = useAuth();

    useEffect(() => {
        const fetchSessions = async () => {
            if (!isLoaded || !isSignedIn) return;

            try {
                const res = await api("/api/meetings/sessions");
                setSessions(res.data.meetings || []);
            } catch (error) {
                toast.error("Failed to load meeting sessions");
                console.error("Error fetching sessions:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchSessions();
    }, [isLoaded, isSignedIn]);

    const openSessionDetails = async (sessionId) => {
        try {
            const res = await api.get(`api/meetings/sessions/${sessionId}`);
            setSelectedSessions(res.data.meeting);
        } catch (error) {
            toast.error("Failed to load session details");
            console.error("Error fetching session details:", error);
        } 
    };

    if (loading) {
        return <Loader text="Loading meeting history..." />
    }

    return (
        <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-12">
            {/* Page Title & Navigation Header */}
            <Link
                to="/dashboard"
                className="flex items-center text-sm gap-1 mb-4 text-slate-500 hover:text-slate-900 
                transition-colors"
            >
                <ArrowLeftIcon size={14} /> Go to Dashboard
            </Link>
            <div className="mb-8">
                <h1 className="text-3xl font-medium tracking-tight text-slate-900">Meeting sessions.</h1>
                <p className="text-sm text-slate-500 mt-1">
                    Review your past and active meeting history, participant logs, and chat transcripts.
                </p>
            </div>

            {/* Sessions Grid / Empty State */}
            {
                sessions.length === 0 ? (
                    <EmptySessions />
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {sessions.map((session) => (
                            <SessionCard
                                key={session.id}
                                session={session}
                                onOpenDetails={openSessionDetails}
                                onRejoin={(meetingId) => navigate(`/meeting/${meetingId}`)}
                            />
                        ))}
                    </div>
                )
            }

            {/* Session Detail Modal */}
            <SessionDetailModal
                session={selectedSession}
                onClose={() => setSelectedSessions(null)}
            />

        </main>
    );
};

export default Sessions;