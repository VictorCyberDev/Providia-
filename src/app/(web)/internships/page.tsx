import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export async function generateMetadata(): Promise<Metadata> { return taxonomyMetadata("internships"); }
export default function InternshipsPage() { return <TaxonomyHub taxonomy="internships" />; }
