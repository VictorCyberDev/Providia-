/** Home loading state (Dashboard 6.4): mirrors the real layout box for box, so nothing jumps. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your home" className="flex flex-col">
      <div className="mb-5 flex flex-col gap-1.5 pt-2 lg:pt-0">
        <div className="skeleton h-4 w-[45%] max-w-60 rounded-md" />
        <div className="skeleton h-9 w-[80%] max-w-96 rounded-md" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="skeleton h-[150px] rounded-[24px]" />
        <div className="skeleton h-[150px] rounded-[24px]" />
        <div className="skeleton col-span-2 h-[76px] rounded-[24px] lg:h-[150px]" />
      </div>
      <div className="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <div className="flex flex-col gap-3">
          <div className="skeleton h-[22px] w-[55%] max-w-72 rounded-md" />
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-2.5 rounded-lg bg-surface p-[18px] shadow-1">
              <div className="skeleton h-5 w-[40%] rounded-md" />
              <div className="skeleton h-[18px] w-[90%] rounded-md" />
              <div className="skeleton h-3.5 w-[70%] rounded-md" />
            </div>
          ))}
        </div>
        <div className="hidden flex-col gap-3 lg:flex">
          <div className="skeleton h-[22px] w-[70%] rounded-md" />
          <div className="skeleton h-[104px] rounded-lg" />
        </div>
      </div>
    </div>
  );
}
