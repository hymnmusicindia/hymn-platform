import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, Check, Headphones, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { PublicEntryProof } from '@/components/public-entry-experience';
import { ServicesCatalog } from '@/components/services-catalog';
import { publicPageMetadata } from '@/lib/seo';
import { distributionPlanCards } from '@/lib/distribution-plans';
import s from '@/components/artist-services.module.css';

export const metadata = publicPageMetadata('Artist & Music Services', 'Make your next record happen with HYMN. Explore distribution, beats, mixing and mastering, playlist reviews and release marketing. Clear choices, from idea to release.', '/services');
const single = distributionPlanCards.find(plan => plan.key === 'one_time')!;
const questions = [
  { question: 'Which service should I start with?', answer: 'If you are still writing, start with beats. If your recording needs its final polish, explore mixing and mastering. Have your final audio and cover ready? Start with distribution. For a release that is already out, explore playlist reviews, your YouTube artist channel or a marketing consultation.' },
  { question: 'Can I use one service without buying the others?', answer: 'Yes. Choose the service your project needs now. Each service has its own scope and pricing. If you need several services, the music plan builder helps you explore a combination before you commit.' },
  { question: 'What does the distribution price include?', answer: `The ₹${single.price} single-release base fee includes release submission, metadata review, and artwork and audio quality checks before delivery to the distribution partner. Optional services cost separately. Rights, QC and store acceptance apply. HYMN's lifetime royalty share is 10% on one-time releases, 5% on Half-Yearly releases and 0% on Yearly and Yearly+ releases; the distribution partner's share still applies.` },
  { question: 'Does a playlist review guarantee placement or streams?', answer: 'No. You pay for a listening and feedback service. Playlist reviews do not guarantee placement, streams or audience growth. Review the curator’s listing and terms before submitting your track.' },
  { question: 'How do I know the final price and delivery scope?', answer: 'Review the relevant service page or listing before purchasing. Beat licences set their own usage rights. Engineers set project prices, revisions and delivery estimates. Marketing scope and pricing are confirmed with the team. Platform approval and release dates remain subject to the relevant checks.' },
];

export default function ServicesPage() {
  return <main className={s.page}>
    <header className={s.hero}>
      <Image src="/assets/services/artist-studio.webp" alt="An artist at a studio microphone beside a mixing console" fill preload sizes="(max-width: 900px) 100vw, calc(100vw - 240px)" className={s.heroImage} />
      <div className={s.heroShade} />
      <div className={s.heroCopy}>
        <p className={s.heroLabel}><span />Artist services by HYMN</p>
        <h1>Make it.<br />Release it.<br />Make it heard.</h1>
        <p className={s.heroDescription}>You bring the music. Find the sound, the finishing touch and the release support to take it further.</p>
        <div className={s.heroActions}><a href="#services-catalog" className={s.heroPrimary}>Find your next step <ArrowDown size={17} /></a><Link href="/consultation" prefetch={false} className={s.heroSecondary}>Talk to HYMN <ArrowUpRight size={17} /></Link></div>
        <p className={s.heroNote}>For your first track. And everything that comes next.</p>
      </div>
      <div className={s.heroCaption}><span className={s.recordMark} aria-hidden="true"><i /></span><span>From the studio<br /><strong>to your next chapter.</strong></span></div>
    </header>
    <div className={s.assurances} aria-label="The HYMN approach">
      <div><ShieldCheck size={21} /><p><strong>Know what you’re paying for</strong><span>Clear scope before you commit.</span></p></div>
      <div><SlidersHorizontal size={21} /><p><strong>Choose what you need</strong><span>One service or a whole release plan.</span></p></div>
      <div><Headphones size={21} /><p><strong>Keep the music yours</strong><span>Review rights and terms at every step.</span></p></div>
    </div>
    <ServicesCatalog singleReleasePrice={single.price} />
    <section className={s.plan} aria-labelledby="release-plan-title">
      <div className={s.planPhoto}><Image src="/assets/promotion/record-rights.jpg" alt="A vinyl record on a turntable" fill sizes="(max-width: 700px) 100vw, 40vw" /><span>One record. A bigger picture.</span></div>
      <div className={s.planCopy}>
        <h2 id="release-plan-title">Think beyond<br />the upload.</h2>
        <p>A strong release starts before release day. Bring your sound, distribution and promotion into one considered plan.</p>
        <ul>{['Start with the services your track actually needs.', 'Check the scope, rights and price of each choice.', 'Build around your budget and release timeline.'].map(item => <li key={item}><Check size={16} />{item}</li>)}</ul>
        <div className={s.planActions}><Link prefetch={false} href="/bundles" className={s.primary}>Build my music plan <ArrowUpRight size={17} /></Link><Link prefetch={false} href="/consultation" className={s.textLink}>Help me choose <ArrowUpRight size={15} /></Link></div>
        <small>Each service has its own terms. Your selections and final costs are shown before purchase.</small>
      </div>
    </section>
    <section className={s.faq} aria-labelledby="services-faq-title"><div><h2 id="services-faq-title">A little clarity.<br />A better next step.</h2><p>Good decisions start with clear answers.</p><Link href="/consultation" prefetch={false} className={s.textLink}>Ask the HYMN team <ArrowUpRight size={16} /></Link></div><div className={s.questions}>{questions.map(({ question, answer }) => <details key={question}><summary>{question}<span data-disclosure-icon aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div></section>
    <div className={s.proof}><PublicEntryProof offer={false} /></div>
  </main>;
}
