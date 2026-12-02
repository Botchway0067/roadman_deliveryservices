import Cookies from "js-cookie";
import { api } from "./api";

const ACCESS = "roadman_access_token";
const REFRESH = "roadman_refresh_token";

export type AuthResponse = {
  access_token: string;
  refresh_token: string;
  token_type: string;
};

export async function login(email: string, password: string) {
  const { data } = await api.post<AuthResponse>("/auth/login", { email, password });
  Cookies.set(ACCESS, data.access_token, { sameSite: "lax", expires: 1 / 48 });
  Cookies.set(REFRESH, data.refresh_token, { sameSite: "lax", expires: 7 });
  return data;
}

export async function register(input: {
  email: string;
  full_name: string;
  password: string;
  phone?: string;
}) {
  const { data } = await api.post<AuthResponse>("/auth/register", input);
  Cookies.set(ACCESS, data.access_token, { sameSite: "lax", expires: 1 / 48 });
  Cookies.set(REFRESH, data.refresh_token, { sameSite: "lax", expires: 7 });
  return data;
}

export function logout() {
  Cookies.remove(ACCESS);
  Cookies.remove(REFRESH);
}

export function isLoggedIn() {
  return Boolean(Cookies.get(ACCESS));
}