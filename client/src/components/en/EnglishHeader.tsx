import { Menu, User, LogOut, LayoutDashboard, Bell, Newspaper, Search } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useTheme } from "@/components/ThemeProvider";
import logoImage from "@assets/sabq-logo.png";

interface EnglishHeaderProps {
  user?: { name?: string | null; email?: string; role?: string; profileImageUrl?: string | null };
  onMenuClick?: () => void;
}

const DASHBOARD_ROLES = new Set(["editor", "admin", "superadmin", "system_admin", "chief_editor"]);

export function EnglishHeader({ user }: EnglishHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [location, navigate] = useLocation();
  const { toast } = useToast();
  const { theme, appTheme } = useTheme();

  const currentLogo = appTheme?.assets?.logoLight && theme === "light"
    ? appTheme.assets.logoLight
    : appTheme?.assets?.logoDark && theme === "dark"
    ? appTheme.assets.logoDark
    : logoImage;

  const canAccessDashboard = Boolean(user?.role && DASHBOARD_ROLES.has(user.role));

  const handleLogout = async () => {
    try {
      await apiRequest("/api/logout", { method: "POST" });
      toast({
        title: "Logged out",
        description: "See you soon",
      });
      navigate("/login");
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const getInitials = (name?: string, email?: string) => {
    if (name) {
      return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
    }
    if (email) {
      return email[0].toUpperCase();
    }
    return "S";
  };

  const mainSections = [
    { name: "News", href: "/en/news" },
    { name: "Categories", href: "/en/categories" },
    { name: "Moment by Moment", href: "/en/moment-by-moment" },
  ];

  const isSectionActive = (href: string) =>
    location === href || (href === "/en/categories" && location.startsWith("/en/category/"));

  const renderUserMenu = (isMobile: boolean) => {
    const suffix = isMobile ? "-mobile" : "";
    if (!user) {
      return isMobile ? (
        <Button
          size="icon"
          variant="ghost"
          aria-label="Login"
          data-testid="button-login-mobile"
          onClick={() => { window.location.href = "/login"; }}
        >
          <User className="h-5 w-5" aria-hidden="true" />
        </Button>
      ) : (
        <Button
          size="sm"
          data-testid="button-login"
          onClick={() => { window.location.href = "/login"; }}
        >
          Login
        </Button>
      );
    }

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Account menu"
            className="hover-elevate active-elevate-2"
            data-testid={`button-user-menu${suffix}`}
          >
            <Avatar className="h-8 w-8">
              <AvatarImage
                src={user.profileImageUrl || ""}
                alt={user.name || user.email || ""}
                className="object-cover"
              />
              <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                {getInitials(user.name || undefined, user.email)}
              </AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <div className="px-2 py-1.5">
            <p className="text-sm font-medium truncate">{user.name}</p>
            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          </div>
          <DropdownMenuSeparator />
          {canAccessDashboard && (
            <>
              <DropdownMenuItem asChild>
                <Link href="/en/dashboard" className="flex w-full items-center cursor-pointer" data-testid={`link-dashboard${suffix}`}>
                  <LayoutDashboard className="me-2 h-4 w-4" aria-hidden="true" />
                  Dashboard
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem asChild>
            <Link href="/en/daily-brief" className="flex w-full items-center cursor-pointer" data-testid={`link-daily-brief${suffix}`}>
              <Newspaper className="me-2 h-4 w-4" aria-hidden="true" />
              Daily Brief
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/en/profile" className="flex w-full items-center cursor-pointer" data-testid={`link-profile${suffix}`}>
              <User className="me-2 h-4 w-4" aria-hidden="true" />
              Profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/en/settings/notifications" className="flex w-full items-center cursor-pointer" data-testid={`link-notification-settings${suffix}`}>
              <Bell className="me-2 h-4 w-4" aria-hidden="true" />
              Notification Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={handleLogout}
            className="flex w-full items-center cursor-pointer"
            data-testid={`link-logout${suffix}`}
          >
            <LogOut className="me-2 h-4 w-4" aria-hidden="true" />
            Logout
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur-lg supports-[backdrop-filter]:bg-background/60">
      <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Logo */}
          <div className="flex items-center gap-3 shrink-0">
            <Link href="/en" aria-label="Sabq English Home" data-testid="link-home">
              <span className="flex items-center gap-2.5 hover-elevate active-elevate-2 rounded-md px-1.5 py-1.5 cursor-pointer">
                <img
                  src={currentLogo}
                  alt="SABQ"
                  className="h-9 sm:h-10 w-auto object-contain"
                  width={751}
                  height={681}
                  loading="eager"
                  decoding="async"
                />
              </span>
            </Link>
          </div>

          {/* Main Navigation - Center (Desktop) */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-2 lg:gap-4 flex-1 justify-center">
            {mainSections.map((section) => {
              const active = isSectionActive(section.href);
              return (
                <Link
                  key={section.name}
                  href={section.href}
                  aria-current={active ? "page" : undefined}
                  data-testid={`link-section-${section.name}`}
                  className={`relative px-3 py-2 text-sm rounded-md whitespace-nowrap transition-colors ${
                    active
                      ? "font-semibold text-primary bg-primary/10 after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary"
                      : "font-medium text-foreground/80 hover:text-primary hover:bg-muted/60"
                  }`}
                >
                  {section.name}
                </Link>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              asChild
              variant={location === "/en/search" ? "secondary" : "ghost"}
              size="icon"
              className="hover-elevate active-elevate-2"
            >
              <Link
                href="/en/search"
                aria-label="Search"
                aria-current={location === "/en/search" ? "page" : undefined}
                data-testid="link-search-desktop"
              >
                <Search className="h-5 w-5" aria-hidden="true" />
              </Link>
            </Button>

            <LanguageSwitcher />
            <ThemeToggle />

            <div className="hidden md:flex items-center">{renderUserMenu(false)}</div>
            <div className="md:hidden flex items-center gap-1">
              {renderUserMenu(true)}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Open menu"
                className="hover-elevate active-elevate-2"
                onClick={() => setMobileMenuOpen(true)}
                data-testid="button-menu"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Menu Sheet */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="w-[300px] sm:w-[360px]">
          <SheetHeader>
            <SheetTitle className="text-start">Menu</SheetTitle>
          </SheetHeader>
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5 mt-6">
            {mainSections.map((section) => {
              const active = isSectionActive(section.href);
              return (
                <Link
                  key={section.name}
                  href={section.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  data-testid={`link-mobile-${section.name}`}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-base transition-colors ${
                    active
                      ? "bg-primary/10 text-primary font-semibold border-s-2 border-primary"
                      : "font-medium text-foreground hover:bg-muted"
                  }`}
                >
                  {section.name}
                </Link>
              );
            })}
            <Link
              href="/en/search"
              aria-current={location === "/en/search" ? "page" : undefined}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-base transition-colors ${
                location === "/en/search"
                  ? "bg-primary/10 text-primary font-semibold border-s-2 border-primary"
                  : "font-medium text-foreground hover:bg-muted"
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </Link>
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}
