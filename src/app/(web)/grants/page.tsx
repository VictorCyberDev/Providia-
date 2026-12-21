import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export async function generateMetadata(): Promise<Metadata> { return taxonomyMetadata("grants"); }
export default async function GrantsPage() { return <TaxonomyHub taxonomy="grants" />; }
