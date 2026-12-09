import { request } from "./api/client";

const ACCESS_TOKEN_KEY = "access_token";
const REFRESH_TOKEN_KEY = "refresh_token";

export function hasStoredToken() {
  return Boolean(localStorage.getItem(ACCESS_TOKEN_KEY));
}

export function logout() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function getCurrentOwner() {
  return request("/users/me/");
}

export async function registerOwner({ first_name, last_name, email, password }) {
  const data = await request("/users/register/", {
    method: "POST",
    body: JSON.stringify({ first_name, last_name, email, password }),
  });
  return data.user;
}

export async function login(email, password) {
  const tokens = await request("/auth/token/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access);
  if (tokens.refresh) {
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh);
  }

  try {
    return await getCurrentOwner();
  } catch (error) {
    logout();
    throw error;
  }
}
