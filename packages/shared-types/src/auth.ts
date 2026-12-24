import type { Permission, RoleCode } from "./roles";

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roleCodes: RoleCode[];
  permissions: Permission[];
}

export interface AuthTokens {
  accessToken: string;
}

export interface LoginResponse {
  user: AuthUser;
  accessToken: string;
}

export interface MeResponse {
  user: AuthUser;
}
