
import { Hero } from "@/components/landing/Hero";
import { HowToUse } from "@/components/landing/HowToUse";
import { FeaturesShowcase } from "@/components/landing/FeaturesShowcase";
import { Gallery } from "@/components/landing/Gallery";
import { Testimonials } from "@/components/landing/Testimonials";

export default function LandingPage() {
  return (
    <>
      <Hero />
      <HowToUse />
      <FeaturesShowcase />
      <Gallery />
      <Testimonials />
    </>
  );
}
