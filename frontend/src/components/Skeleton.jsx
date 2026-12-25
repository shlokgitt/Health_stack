export function SkeletonBlock({ className = "" }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-lg bg-slate-200/70 ${className}`}
    />
  );
}

export function StatCardsSkeleton({ count = 4, className = "lg:grid-cols-4" }) {
  return (
    <div
      role="status"
      aria-label="Loading summary metrics"
      className={`grid grid-cols-2 gap-3 sm:gap-4 ${className}`}
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-xl border border-slate-200 border-t-4 border-t-slate-200 bg-white p-4 shadow-card sm:p-5"
        >
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="mt-3 h-7 w-16" />
          <SkeletonBlock className="mt-2.5 h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 6 }) {
  return (
    <div
      role="status"
      aria-label="Loading table data"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card"
    >
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }).map((_, index) => (
            <SkeletonBlock key={index} className="h-3 w-20" />
          ))}
        </div>
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div
            key={rowIndex}
            className="grid items-center gap-4 px-4 py-4"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }).map((__, colIndex) => (
              <SkeletonBlock
                key={colIndex}
                className={colIndex === 0 ? "h-4 w-3/4" : "h-3.5 w-16"}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 4, columns = "md:grid-cols-2" }) {
  return (
    <div
      role="status"
      aria-label="Loading cards"
      className={`grid gap-4 ${columns}`}
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2">
              <SkeletonBlock className="h-3 w-24" />
              <SkeletonBlock className="h-5 w-44" />
              <SkeletonBlock className="h-3.5 w-56" />
            </div>
            <SkeletonBlock className="h-6 w-20 rounded-full" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
          </div>
          <SkeletonBlock className="mt-4 h-16 w-full rounded-xl" />
          <SkeletonBlock className="mt-4 h-10 w-full rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function DirectoryGridSkeleton({ count = 6 }) {
  return (
    <div
      role="status"
      aria-label="Loading health centres"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-card"
        >
          <SkeletonBlock className="h-11 w-11 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonBlock className="h-4 w-3/4" />
            <SkeletonBlock className="h-3 w-1/2" />
          </div>
          <SkeletonBlock className="h-4 w-12" />
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading dashboard"
      className="space-y-8 p-4 sm:p-6 lg:p-8"
    >
      <div className="space-y-2.5">
        <SkeletonBlock className="h-3.5 w-32" />
        <SkeletonBlock className="h-8 w-64" />
        <SkeletonBlock className="h-4 w-full max-w-xl" />
      </div>

      <StatCardsSkeleton count={4} />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
        <div className="border-b border-slate-100 bg-slate-50 px-5 py-4">
          <SkeletonBlock className="h-5 w-52" />
          <SkeletonBlock className="mt-2 h-3 w-72" />
        </div>
        <div className="divide-y divide-slate-100">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center gap-4 px-5 py-4">
              <SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <SkeletonBlock className="h-4 w-48" />
                <SkeletonBlock className="h-3 w-72" />
              </div>
              <SkeletonBlock className="h-4 w-12" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <TableSkeleton rows={4} columns={3} />
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <SkeletonBlock className="h-3 w-28" />
          <SkeletonBlock className="h-6 w-52" />
          <SkeletonBlock className="h-14 w-full rounded-xl" />
          <SkeletonBlock className="h-14 w-full rounded-xl" />
          <SkeletonBlock className="h-14 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function AdminDashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading control tower"
      className="space-y-8 p-4 sm:p-6 lg:p-8"
    >
      <div className="rounded-2xl bg-slate-200/70 p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-2.5">
            <SkeletonBlock className="h-6 w-48 rounded-full bg-white/60" />
            <SkeletonBlock className="h-8 w-72 bg-white/60" />
            <SkeletonBlock className="h-4 w-96 max-w-full bg-white/60" />
          </div>
          <div className="flex gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-full bg-white/60" />
            <SkeletonBlock className="h-9 w-36 rounded-full bg-white/60" />
          </div>
        </div>
      </div>

      <StatCardsSkeleton count={4} />
      <TableSkeleton rows={4} columns={6} />

      <div className="grid gap-6 lg:grid-cols-2">
        <TableSkeleton rows={3} columns={3} />
        <TableSkeleton rows={3} columns={3} />
      </div>
    </div>
  );
}

export function MapSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading resilience map"
      className="p-4 sm:p-6 lg:p-8"
    >
      <div className="mb-6 space-y-2">
        <SkeletonBlock className="h-3.5 w-24" />
        <SkeletonBlock className="h-8 w-48" />
        <SkeletonBlock className="h-4 w-full max-w-lg" />
      </div>
      <div className="mb-5">
        <StatCardsSkeleton count={4} className="sm:grid-cols-4" />
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
        <SkeletonBlock className="h-[520px] w-full rounded-none" />
        <div className="flex gap-5 border-t border-slate-200 px-4 py-3">
          <SkeletonBlock className="h-4 w-16" />
          <SkeletonBlock className="h-4 w-20" />
          <SkeletonBlock className="h-4 w-16" />
        </div>
      </div>
    </div>
  );
}
