import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export async function generateMetadata(): Promise<Metadata> { return taxonomyMetadata("fellowships"); }
export default async function FellowshipsPage() { return <TaxonomyHub taxonomy="fellowships" />; }
