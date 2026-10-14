import { Compass, FolderLock, Home, LayoutList, UserRound, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

export const APP_NAV: NavItem[] = [
  { href: "/app", label: "Home", icon: Home, match: (p) => p === "/app" || p.startsWith("/app/routines") },
  { href: "/app/explore", label: "Explore", icon: Compass, match: (p) => p.startsWith("/app/explore") || p.startsWith("/app/s/") },
  { href: "/app/applications", label: "Funding", icon: LayoutList, match: (p) => p.startsWith("/app/applications") || p.startsWith("/app/letters") },
  { href: "/app/vault", label: "Vault", icon: FolderLock, match: (p) => p.startsWith("/app/vault") || p.startsWith("/app/passport") },
  { href: "/app/me", label: "Me", icon: UserRound, match: (p) => p.startsWith("/app/me") || p.startsWith("/app/tools") || p.startsWith("/app/notifications") || p.startsWith("/app/plan") || p.startsWith("/app/help") || p.startsWith("/app/support") || p.startsWith("/app/whats-new") },
];
