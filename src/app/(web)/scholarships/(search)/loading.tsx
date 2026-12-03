import { OpportunityCardSkeleton } from "@/components/opportunity/OpportunityCard";

export default function Loading() {
  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12" aria-busy="true" aria-label="Loading scholarships">
      <div className="skeleton mb-3 h-10 w-72 rounded-md" />
      <div className="skeleton mb-8 h-5 w-96 max-w-full rounded-md" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <OpportunityCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
