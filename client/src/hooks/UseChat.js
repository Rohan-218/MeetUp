import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "../config/socket";

const useChat = (roomId, user, isChatOpen) => {
    const [messages, setMessages] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);

    const isChatOpenRef = useRef(isChatOpen);

    useEffect(() => {
        isChatOpenRef.current = isChatOpen;

        if (isChatOpen) {
            setUnreadCount(0);
        }
    }, [isChatOpen]);

    useEffect(() => {
        if (!roomId) return;

        const handleReceiveMessage = (message) => {
            setMessages((prev) => [...prev, message]);

            if (!isChatOpenRef.current) {
                setUnreadCount((prev) => prev + 1);
            }
        };

        socket.on("receive-message", handleReceiveMessage);

        return () => {
            socket.off("receive-message", handleReceiveMessage);
        };
    }, [roomId]);

    const sendMessage = useCallback(
        (text) => {
            if (!text.trim() || !user) return;

            const message = {
                id: Date.now().toString(),
                text: text.trim(),
                senderName: user.name || user.fullName || "You",
                senderId: user.id,
                time: new Date().toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                }),
            };

            socket.emit("send-message", { roomId, message });
        },
        [roomId, user]
    );

    return {
        messages,
        sendMessage,
        unreadCount
    };
};

export default useChat;