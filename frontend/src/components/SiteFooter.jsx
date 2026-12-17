import { Link } from "react-router-dom";

export default function SiteFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-slate-200 px-4 py-6 text-sm text-slate-500 sm:px-6 lg:px-8">
      <Link to="/privacy" className="transition hover:text-slate-900">
        Privacy Policy
      </Link>
      <Link to="/terms" className="transition hover:text-slate-900">
        Terms of Use
      </Link>
      <Link to="/contact" className="transition hover:text-slate-900">
        Contact Us
      </Link>
    </footer>
  );
}
