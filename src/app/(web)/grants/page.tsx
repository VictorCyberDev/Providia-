import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export function generateMetadata(): Metadata { return taxonomyMetadata("grants"); }
export default function GrantsPage() { return <TaxonomyHub taxonomy="grants" />; }
