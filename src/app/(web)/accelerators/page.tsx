import type { Metadata } from "next";
import { TaxonomyHub, taxonomyMetadata } from "@/components/web/TaxonomyHub";

export async function generateMetadata(): Promise<Metadata> { return taxonomyMetadata("accelerators"); }
export default function AcceleratorsPage() { return <TaxonomyHub taxonomy="accelerators" />; }
