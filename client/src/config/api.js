
import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_BASE_URL,
    withCredentials: true
});

api.interceptors.request.use(async (config) => {
    try {
        const session = window.Clerk?.session;

        if (session) {
            const token = await session.getToken();

            if (token) {
                config.headers.Authorization = `Bearer ${token}`;
            }
        }
    } catch (err) {
        console.error("Error getting Clerk token:", err);
        return Promise.reject(err);
    }

    return config;
});

export default api;