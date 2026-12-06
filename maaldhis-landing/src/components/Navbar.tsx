import { useState } from 'react';
import { Menu, X, ArrowRight } from 'lucide-react';
import { APP_CONFIG } from '../config';
import MaaldhisMark from './MaaldhisMark';

const NAV_LINKS = [
  { label: 'Solutions', href: '#solutions' },
  { label: 'Accounting', href: '#accounting' },
  { label: 'Multi-Store', href: '#multi-store' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-mist bg-ivory/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 h-20 flex items-center justify-between gap-6">
        <a href="#" className="shrink-0" aria-label="Maaldhis Home">
          <MaaldhisMark variant="dark" showTagline />
        </a>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-ink/80">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="hover:text-forest transition-colors"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Actions */}
        <div className="hidden md:flex items-center gap-3">
          <a
            href={APP_CONFIG.loginUrl}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-forest hover:bg-white border border-transparent hover:border-mist transition-all"
          >
            Sign In
          </a>
          <a
            href={APP_CONFIG.registerUrl}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-forest text-ivory hover:bg-ink shadow-sm flex items-center gap-2 transition-colors"
          >
            <span>Start Free</span>
            <ArrowRight size={15} className="text-brass" />
          </a>
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="md:hidden p-2 rounded-xl text-forest hover:bg-white border border-mist"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-mist bg-white px-6 py-5 space-y-3">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-semibold text-ink hover:text-forest"
            >
              {link.label}
            </a>
          ))}
          <div className="pt-4 border-t border-mist flex flex-col gap-2.5">
            <a
              href={APP_CONFIG.loginUrl}
              className="w-full py-2.5 text-center rounded-xl border border-mist text-sm font-semibold text-forest bg-ivory/60"
            >
              Sign In
            </a>
            <a
              href={APP_CONFIG.registerUrl}
              className="w-full py-2.5 text-center rounded-xl bg-forest text-ivory text-sm font-semibold"
            >
              Start Free
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
