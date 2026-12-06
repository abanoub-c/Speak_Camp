import {
  Home,
  Headphones,
  Repeat,
  Lightbulb,
  GraduationCap,
  LineChart,
  Tent,
  History,
  Store,
  User,
  Bell,
  Palette,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  section?: "main" | "practice" | "track";
}

export const PRIMARY_NAV: NavItem[] = [
  { href: "/today", label: "Today", icon: Home, section: "main" },
];

export const PRACTICE_NAV: NavItem[] = [
  { href: "/learn", label: "Daily Lesson", icon: Lightbulb, section: "practice" },
  { href: "/shadowing", label: "Shadowing", icon: Headphones, section: "practice" },
  { href: "/repeat-talk", label: "Repeat Talk", icon: Repeat, section: "practice" },
];

export const TRACK_NAV: NavItem[] = [
  { href: "/level-test", label: "Level Test", icon: GraduationCap, section: "track" },
  { href: "/progress", label: "Progress", icon: LineChart, section: "track" },
  { href: "/camps", label: "Camps", icon: Tent, section: "track" },
  { href: "/history", label: "History", icon: History, section: "track" },
  { href: "/shop", label: "Shop", icon: Store, section: "track" },
];

export const EXTRA_NAV = {
  profile: { href: "/profile", label: "Profile", icon: User },
  notifications: { href: "/notifications", label: "Notifications", icon: Bell },
  design: { href: "/design", label: "Design System", icon: Palette },
} as const;

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/today") {
    return pathname === "/today" || pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
