export type Role = "customer" | "vendor" | "rider" | "admin";

export type User = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  phone?: string | null;
  phone_verified?: boolean;
  phone_verified_at?: string | null;
  email_verified?: boolean;
  email_verified_at?: string | null;
};

export const ROLE_HOME: Record<Role, string> = {
  customer: "/",
  vendor: "/vendor",
  rider: "/rider",
  admin: "/admin",
};

export const ROLE_LABEL: Record<Role, string> = {
  customer: "Customer",
  vendor: "Vendor",
  rider: "Rider",
  admin: "System admin",
};

export function isRole(value: unknown): value is Role {
  return value === "customer" || value === "vendor" || value === "rider" || value === "admin";
}

export function getRoleHome(role?: Role | null): string {
  return role ? ROLE_HOME[role] : "/login";
}

export function isSafeRolePath(pathname: string, role: Role): boolean {
  if (role === "customer") {
    return (
      pathname === "/" ||
      pathname === "/order" ||
      pathname.startsWith("/products/") ||
      pathname === "/checkout" ||
      pathname === "/orders" ||
      pathname.startsWith("/orders/") ||
      pathname === "/account"
    );
  }
  return pathname === ROLE_HOME[role] || pathname.startsWith(`${ROLE_HOME[role]}/`);
}
