
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dummyRemoteParticipants } from '../assets/asset';

const useWebRTC = (_roomId, user, onMeetingEnded, _enabled = true) => {

    const [localStream, setLocalStream] = useState(null);
    const [remoteUsers, setRemoteUsers] = useState(dummyRemoteParticipants);
    const [audioEnabled, setAudioEnabled] = useState(true);
    const [videoEnabled, setVideoEnabled] = useState(true);

    const localStreamRef = useRef(null);

    const initLocalStream = useCallback(async () => {
        try {
            if (navigator?.mediaDevices?.getUserMedia) {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: videoEnabled,
                    audio: audioEnabled
                });

                localStreamRef.current = stream;
                setLocalStream(stream);

                return stream;
            }
        } catch (_error) {
            console.error("Mock WebRTC: Running in camera preview fallback mode");
        }

        return null;
    }, []);

    useEffect(() => {
        initLocalStream();

        return () => {
            if (localStreamRef.current) {
                localStreamRef.current.getTracks().forEach((track) => {
                    track.stop();
                });

                localStreamRef.current = null;
            }
        };
    }, [initLocalStream]);

    const toggleAudio = async () => {
        const newState = !audioEnabled;
        setAudioEnabled(newState);

        if (newState) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    audio: true,
                    video: false
                });

                const audioTrack = stream.getAudioTracks()[0];

                if (audioTrack) {
                    if (localStreamRef.current) {
                        localStreamRef.current.addTrack(audioTrack);
                    } else {
                        localStreamRef.current = new MediaStream([audioTrack]);
                    }

                    setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
                }
            } catch (_error) {
                setAudioEnabled(false);
                console.log("Microphone permission denied");
            }
        } else {
            if (localStreamRef.current) {
                localStreamRef.current.getAudioTracks().forEach((track) => {
                    track.stop();
                    localStreamRef.current.removeTrack(track);
                });

                setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
            }
        }
    };

    const toggleVideo = async () => {
        const newState = !videoEnabled;
        setVideoEnabled(newState);

        if (newState) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: true,
                    audio: false
                });

                const videoTrack = stream.getVideoTracks()[0];

                if (videoTrack) {
                    if (localStreamRef.current) {
                        localStreamRef.current.addTrack(videoTrack);
                    } else {
                        localStreamRef.current = new MediaStream([videoTrack]);
                    }

                    setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
                }
            } catch (_error) {
                setVideoEnabled(false);
                console.log("Camera permission denied");
            }
        } else {
            if (localStreamRef.current) {
                localStreamRef.current.getVideoTracks().forEach((track) => {
                    track.stop();
                    localStreamRef.current.removeTrack(track);
                });

                setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
            }
        }
    };

    const endMeeting = useCallback(() => {
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => {
                track.stop();
            });

            localStreamRef.current = null;
            setLocalStream(null);
        }

        if (onMeetingEnded) {
            onMeetingEnded("Meeting ended");
        }
    }, [onMeetingEnded]);

    return {
        localStream,
        remoteUsers,
        audioEnabled,
        videoEnabled,
        toggleAudio,
        toggleVideo,
        endMeeting
    };
};

export default useWebRTC;