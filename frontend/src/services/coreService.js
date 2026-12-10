import api from "./api";

export function getOrganizations() {
  return api.get("core/organizations/");
}

export function getBranches() {
  return api.get("core/branches/");
}
