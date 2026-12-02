import axios from "axios";
import Cookies from "js-cookie";
import { notifyAuthChange } from "./auth-events";

export const api = axios.create({
  baseURL:
    process.env.NODE_ENV === "development"
      ? "/api/v1"
      : process.env.NEXT_PUBLIC_API_URL ?? "/api/v1",
  headers: { "Content-Type": "application/json" },
});

// Attach JWT from cookie on every request
api.interceptors.request.use((config) => {
  const token = Cookies.get("roadman_access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Basic 401 handling — redirect to login
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err?.response?.status === 401) {
      Cookies.remove("roadman_access_token");
      Cookies.remove("roadman_refresh_token");
      notifyAuthChange();
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
        const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
        const loginUrl = new URL(`/login?next=${next}`, window.location.origin);
        window.location.assign(loginUrl.href);
      }
    }
    return Promise.reject(err);
  }
);