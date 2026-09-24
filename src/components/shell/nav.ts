import { Compass, FolderLock, Home, LayoutList, UserRound, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

export const APP_NAV: NavItem[] = [
  { href: "/home", label: "Home", icon: Home, match: (p) => p === "/home" },
  { href: "/explore", label: "Explore", icon: Compass, match: (p) => p.startsWith("/explore") },
  { href: "/applications", label: "Applications", icon: LayoutList, match: (p) => p.startsWith("/applications") },
  { href: "/vault", label: "Vault", icon: FolderLock, match: (p) => p.startsWith("/vault") },
  { href: "/me", label: "Me", icon: UserRound, match: (p) => p.startsWith("/me") || p.startsWith("/tools") },
];
