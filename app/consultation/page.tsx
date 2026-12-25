import type { Metadata } from "next";
import { ConsultationPortal } from "@/components/consultation-portal";

export const metadata: Metadata = {
  title: "Music Career & A&R Consultation | HYMN Music",
  description: "Get free service guidance or request an A&R consultation at ₹600 per hour to plan your next move in music.",
  robots: { index: true, follow: true }
};

export default function ConsultationPage() {
  return <ConsultationPortal />;
}
