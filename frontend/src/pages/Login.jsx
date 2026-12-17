import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SiteFooter from "../components/SiteFooter.jsx";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = location.state?.from;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      await login(username, password);
      navigate(
        returnTo
          ? {
              pathname: returnTo.pathname,
              search: returnTo.search,
              hash: returnTo.hash,
            }
          : "/",
        { replace: true }
      );
    } catch (err) {
      setError(
        err.response?.data?.error || "Failed to login. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gray-50 px-4 pb-24 pt-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-7 shadow-apple sm:p-10">
        <div className="text-center">
          <Link to="/" className="mx-auto flex w-fit items-center gap-3">
            <img src="/favicon.svg" alt="" className="h-11 w-11" />
            <span className="text-lg font-semibold tracking-tight text-slate-900">
              Health Help
            </span>
          </Link>
          <p className="mt-8 text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Official access
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-gray-900">
            Sign in to continue
          </h1>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Use your authorized health official account to access operational
            tools.
          </p>
        </div>

        {location.state?.reason === "official" && (
          <div
            role="alert"
            className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
          >
            This feature is for authorized health officials. Sign in with
            your official account to continue.
          </div>
        )}

        <Link
          to="/"
          className="mx-auto mt-5 block w-fit rounded-full px-4 py-2 text-sm font-medium text-indigo-600 transition hover:bg-indigo-50"
        >
          ← Return to public demo
        </Link>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="block text-sm font-medium text-gray-700"
              >
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                className="mt-2 block w-full appearance-none border border-gray-300 bg-slate-50 px-5 py-3 text-gray-900 placeholder-gray-500 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-100 sm:text-sm"
                placeholder="e.g. phc001"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-gray-700"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                className="mt-2 block w-full appearance-none border border-gray-300 bg-slate-50 px-5 py-3 text-gray-900 placeholder-gray-500 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-100 sm:text-sm"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={isLoading}
              className="group relative flex w-full justify-center rounded-full border border-transparent bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-70"
            >
              {isLoading ? "Signing in..." : "Sign in"}
            </button>
          </div>
        </form>
      </div>
      <div className="absolute inset-x-0 bottom-0">
        <SiteFooter />
      </div>
    </div>
  );
}
