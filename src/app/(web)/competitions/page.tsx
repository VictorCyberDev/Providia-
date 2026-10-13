import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export function generateMetadata(): Metadata { return taxonomyMetadata("competitions"); }
export default function CompetitionsPage() { return <TaxonomyHub taxonomy="competitions" />; }
