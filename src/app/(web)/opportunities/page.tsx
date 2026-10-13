import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export function generateMetadata(): Metadata { return taxonomyMetadata("opportunities"); }
export default function OpportunitiesPage() { return <TaxonomyHub taxonomy="opportunities" />; }
