import Link from "next/link";

type NavKey = "workspace" | "runs" | "settings";

type SiteHeaderProps = {
  active: NavKey;
  subtitle?: string;
};

const NAV_ITEMS: { key: NavKey; href: string; label: string }[] = [
  { key: "workspace", href: "/", label: "Workspace" },
  { key: "runs", href: "/runs", label: "Runs" },
  { key: "settings", href: "/settings", label: "Settings" },
];

export function SiteHeader({
  active,
  subtitle = "Side-by-side blind comparison for audio-capable language models",
}: SiteHeaderProps) {
  return (
    <header className="mast">
      <div className="brand-lockup">
        <div className="brand-row">
          <Link href="/" className="brand">
            Oyente
          </Link>
          <span className="brand-index">ears-as-a-service.app</span>
        </div>
        <div className="meta">{subtitle}</div>
      </div>
      <nav className="nav" aria-label="Primary">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className="nav-link"
            aria-current={active === item.key ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
