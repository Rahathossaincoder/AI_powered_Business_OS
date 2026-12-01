import api from "./api";

const ACCESS_TOKEN_KEY = "access_token";
const REFRESH_TOKEN_KEY = "refresh_token";

export function hasStoredToken() {
  return Boolean(localStorage.getItem(ACCESS_TOKEN_KEY));
}

export function logout() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export async function getCurrentOwner() {
  const { data } = await api.get("users/me/");
  return data;
}

export async function getRegistrationStatus() {
  const { data } = await api.get("users/register/");
  return Boolean(data?.can_register);
}

export async function registerOwner({ first_name, last_name, email, password }) {
  const { data } = await api.post("users/register/", {
    first_name,
    last_name,
    email,
    password,
  });

  return data.user;
}

export async function login(email, password) {
  const { data: tokens } = await api.post("token/", { email, password });

  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access);
  if (tokens.refresh) {
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh);
  }

  try {
    // Verify that the signed-in account passes the backend IsOwner permission.
    return await getCurrentOwner();
  } catch (error) {
    logout();
    if (error.response?.status === 403) {
      throw new Error("Access denied. Only the application owner can sign in.");
    }
    throw new Error(
      error.response?.data?.detail || "Unable to verify owner permissions."
    );
  }
}

