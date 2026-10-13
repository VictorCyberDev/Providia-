import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export function generateMetadata(): Metadata { return taxonomyMetadata("fellowships"); }
export default function FellowshipsPage() { return <TaxonomyHub taxonomy="fellowships" />; }
