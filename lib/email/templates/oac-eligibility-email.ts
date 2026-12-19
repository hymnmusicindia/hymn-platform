import "server-only";
import { customerBrandText } from "@/lib/customer-message";
import { emailLayout, emailText } from "@/lib/email/email-templates";

export function oacEligibilityEmail(input: { userName: string; artistName: string; priceLabel: string; url: string; imageUrl: string }) {
  const title = `${input.artistName} is ready for an Official Artist Channel`;
  const preserveNames = [input.artistName];
  const model = {
    title,
    greeting: `Hi ${input.userName || "there"},`,
    body: `Your artist profile has five live songs distributed by HYMN, so you can now apply for a YouTube Official Artist Channel.`,
    heroImage: { url: input.imageUrl, alt: "YouTube Music artist channel and analytics preview" },
    ctaLabel: "Explore my OAC eligibility",
    ctaUrl: input.url,
    notice: "Eligibility lets you apply; YouTube and partner review decide whether an application is approved. Typical review takes 4–8 weeks after submission.",
    preserveNames,
    sections: [
      { title: "Bring your artist presence together", body: "YouTube brings subscribers and music content from your topic channel and existing artist channel together on your Official Artist Channel." },
      { title: "Reach your consolidated audience", body: "Subscribers can see your new music videos wherever they originally subscribed. You also get access to Insights for Artists in YouTube Studio to explore music performance across YouTube." },
      { title: "Current artist access pricing", body: `${input.priceLabel} A rejected application can be resubmitted for ₹80 after you correct the issue.` },
      { title: "What you need to apply", body: "A verified HYMN artist profile, five live songs distributed by HYMN, and the channel ID for a YouTube channel dedicated to this artist." }
    ]
  };
  const subject = customerBrandText("You can now apply for a YouTube Official Artist Channel", preserveNames);
  return { subject, html: emailLayout(model), text: emailText(model), preserveNames };
}
