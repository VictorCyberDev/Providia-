/** Home loading state: mirrors the real layout box for box, so nothing jumps when content fades in. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your home" className="mx-auto flex max-w-[1040px] flex-col">
      <div className="mb-5 flex flex-col gap-2 pt-2 lg:pt-0">
        <div className="skeleton h-4 w-[40%] max-w-56 rounded-md" />
        <div className="skeleton h-9 w-[75%] max-w-96 rounded-md" />
      </div>
      <div className="mt-2 grid grid-cols-1 gap-10 lg:mt-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-14">
        <div className="flex flex-col gap-10">
          <div className="flex flex-col gap-3 rounded-xl bg-surface p-5 shadow-1 sm:p-6">
            <div className="skeleton h-3.5 w-40 rounded-md" />
            <div className="skeleton h-6 w-[60%] rounded-md" />
            <div className="skeleton mt-2 h-1.5 w-full rounded-full" />
            <div className="skeleton mt-5 h-11 w-full rounded-md" />
          </div>
          <div className="flex flex-col gap-3">
            <div className="skeleton h-6 w-40 rounded-md" />
            <div className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-1">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-2 px-5 py-4">
                  <div className="skeleton h-4 w-[70%] rounded-md" />
                  <div className="skeleton h-3 w-[40%] rounded-md" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="hidden flex-col gap-3 lg:flex">
          <div className="skeleton h-4 w-24 rounded-md" />
          <div className="skeleton h-4 w-full rounded-md" />
          <div className="skeleton h-4 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}
