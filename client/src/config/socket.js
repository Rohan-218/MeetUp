import { io } from "socket.io-client";

const SOCKET_URL = window.location.hostname === "localhost"
    ? import.meta.env.VITE_BASE_URL || "http://localhost:3000"
    : import.meta.env.VITE_MOBILE_URL || "http://192.168.29.241:3000";

export const socket = io(SOCKET_URL ,{
   autoConnect: false,
   withCredentials: true 
});