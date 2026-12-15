'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Check, Disc3, Headphones, Megaphone, Music2, Radio, Youtube } from 'lucide-react';
import { DetailPeek } from './detail-peek';
import s from './artist-services.module.css';

const goals = [{ key: 'all', label: 'All services' }, { key: 'create', label: 'Create & finish' }, { key: 'release', label: 'Release my music' }, { key: 'grow', label: 'Reach listeners' }] as const;
type Goal = typeof goals[number]['key'];

function serviceOptions(singleReleasePrice: number) {
  return [
    {
      id: 'distribution', name: 'Music distribution', Icon: Disc3, goals: ['release'],
      image: '/assets/services/artist-studio.webp', alt: 'An independent artist recording in a music studio', position: '70% 42%',
      category: 'Put your music out there', headline: 'Your next record. Out in the world.',
      body: 'Turn your finished track into your next release. Prepare your audio, artwork and credits, then follow its progress from review to store delivery.',
      benefits: ['Audio, artwork & metadata checks', 'Release progress in your workspace'],
      price: `₹${singleReleasePrice}`, priceLabel: 'Single releases from', priceNote: 'Base fee per single. Optional extras separate.',
      href: '/distribution/start', cta: 'Start my release',
      details: 'Upload your audio, artwork and credits, review the final bill and submit for quality checks. Active subscription coverage and any eligible first-release offer are checked at submission. Plans are also available for artists releasing regularly.',
      note: 'Rights, QC and store acceptance apply. HYMN’s lifetime royalty share is 10% one-time, 5% Half-Yearly, or 0% Yearly / Yearly+; the distribution partner’s share still applies. Store approval and release timing are not guaranteed.',
    },
    {
      id: 'mixing', name: 'Mixing & mastering', Icon: Headphones, goals: ['create'],
      image: '/assets/onboarding/hymn-music-engineer-onboarding.jpg', alt: 'A professional audio mixing console with illuminated faders', position: 'center',
      category: 'Give every detail its place', headline: 'The finish your track deserves.',
      body: 'Find an engineer who understands your sound. Listen to their work and choose the right person to bring balance, clarity and impact to your recording.',
      benefits: ['Compare engineers & their work', 'Agree on scope, revisions & delivery'],
      price: 'Your engineer. Your fit.', priceLabel: 'Projects priced by the engineer', priceNote: 'Review each profile for prices and availability.',
      href: '/studio?view=engineers', cta: 'Find my engineer',
      details: 'Compare engineer profiles, listen to their work and review delivery estimates, revisions and prices. Share source files privately and follow project delivery in your workspace.',
      note: 'Prices are set by each engineer. Bulk projects use one agreed scope. Any beat-customer offer is verified before checkout and does not stack with bulk discounts.',
    },
    {
      id: 'beats', name: 'Beats & licences', Icon: Music2, goals: ['create'],
      image: '/assets/onboarding/hymn-music-producer-onboarding.jpg', alt: 'A music producer working at a keyboard and laptop', position: 'center 45%',
      category: 'Start with a sound that moves you', headline: 'Find the beat. Make it yours.',
      body: 'Find the starting point for your next song. Explore the catalogue, play the previews and choose a licence that fits how you want to release.',
      benefits: ['Listen before you choose', 'Compare formats & usage rights'],
      price: 'Find your sound', priceLabel: 'Prices on each beat', priceNote: 'Your licence defines the formats and usage rights.',
      href: '/beat-store', cta: 'Explore the beats',
      details: 'Preview the catalogue and compare available licences. Your purchase agreement and downloads stay in your account so you can return to them when you need them.',
      note: 'Prices and usage limits belong to each listing. Non-exclusive licences do not include Content ID. Bulk offers apply only to eligible purchases.',
    },
    {
      id: 'playlists', name: 'Playlist reviews', Icon: Radio, goals: ['grow'],
      image: '/assets/playlist-images/previews/dusk-till-dawn-playlist-cover.webp', alt: 'Artwork from the HYMN playlist catalogue', position: 'center',
      category: 'Find people who listen closely', headline: 'A fresh pair of ears for your track.',
      body: 'Discover curators by sound and style. Submit your music for a listening review, get written feedback and follow the response from your account.',
      benefits: ['Choose a curator for your sound', 'Written feedback & review tracking'],
      price: '₹50', priceLabel: 'HYMN release reviews from', priceNote: 'Per track. External tracks ₹80; curator fees vary.',
      href: '/playlists', cta: 'Explore the playlists',
      details: 'Choose a curator and submit your track for an editorial listening review. HYMN release reviews cost ₹50 and external-track reviews cost ₹80. Independent curator fees are listing-specific.',
      note: 'You pay for listening and feedback. A review never guarantees playlist placement, streams or audience growth.',
    },
    {
      id: 'youtube', name: 'YouTube artist channel', Icon: Youtube, goals: ['release', 'grow'],
      image: '/assets/services/artist-video-session.webp', alt: 'A camera recording a singer performing an acoustic studio session', position: 'center 40%',
      category: 'Bring your artist presence together', headline: 'One home for your YouTube music.',
      body: 'Make sense of Official Artist Channel requirements. Prepare the release and ownership evidence you need, with HYMN assistance for your application.',
      benefits: ['Understand channel eligibility', 'Prepare your application evidence'],
      price: 'Start with eligibility', priceLabel: 'Official Artist Channel assistance', priceNote: 'Requirements and platform approval apply.',
      href: '/promotion/youtube-oac', cta: 'Check my requirements',
      details: 'Review the Official Artist Channel requirements and prepare qualifying release details, ownership evidence and channel information before requesting manual HYMN assistance.',
      note: 'Channel ownership, qualifying releases and platform requirements apply. Submission does not guarantee approval. This is application assistance, not a sale of platform approval.',
    },
    {
      id: 'marketing', name: 'Release marketing', Icon: Megaphone, goals: ['grow'],
      image: '/assets/promotion/community-concert.jpg', alt: 'Music fans with their hands raised at a concert', position: 'center',
      category: 'Give your release a considered rollout', headline: 'Good music needs a plan to meet people.',
      body: 'Bring your audience, release date and goals to the table. Work with HYMN to shape an approach around your music, your timeline and your budget.',
      benefits: ['Discuss your audience & goals', 'Agree on a tailored campaign scope'],
      price: 'Built around your release', priceLabel: 'Custom campaign scope', priceNote: 'Pricing and availability confirmed with the team.',
      href: '/consultation', cta: 'Plan my rollout',
      details: 'Talk through your audience, creative goals and release timeline. The team can help define a campaign scope and suggest relevant services before quoting.',
      note: 'Scope, pricing and availability are confirmed by the team. No guaranteed streams, audience growth or playlist placement.',
    },
  ];
}

export function ServicesCatalog({ singleReleasePrice }: { singleReleasePrice: number }) {
  const [goal, setGoal] = useState<Goal>('all');
  const services = serviceOptions(singleReleasePrice);
  const visible = services.filter(service => goal === 'all' || service.goals.includes(goal));
  return <section id="services-catalog" className={s.catalog} aria-labelledby="services-catalog-title">
    <div className={s.catalogHeading}><div><p className={s.sectionLabel}>A service for every stage</p><h2 id="services-catalog-title">What’s next for your music?</h2></div><p>Start where you are. Choose what moves you forward.</p></div>
    <div className={s.filters} role="group" aria-label="Find services by your goal">{goals.map(item => <button key={item.key} type="button" aria-pressed={goal === item.key} aria-controls="services-results" onClick={() => setGoal(item.key)}>{item.label}<span>{item.key === 'all' ? services.length : services.filter(service => service.goals.includes(item.key)).length}</span></button>)}</div>
    <p className={s.resultsCount} role="status" aria-live="polite">{goal === 'all' ? 'Explore all 6 services' : `${visible.length} services to ${goal === 'create' ? 'create and finish your track' : goal === 'release' ? 'release your music' : 'reach listeners'}`}</p>
    <div className={s.grid} id="services-results">{visible.map(service => <article key={service.id} className={s.card} data-service={service.id}>
      <div className={s.cardArt}><Image src={service.image} alt={service.alt} fill sizes="(max-width: 700px) 100vw, (max-width: 1200px) 45vw, 40vw" style={{ objectPosition: service.position }} /><div className={s.artShade} /><span className={s.artTitle}><service.Icon size={18} />{service.name}</span></div>
      <div className={s.cardBody}><p className={s.category}>{service.category}</p><h3>{service.headline}</h3><p className={s.body}>{service.body}</p>
        <ul className={s.benefits}>{service.benefits.map(benefit => <li key={benefit}><Check size={15} />{benefit}</li>)}</ul>
        <div className={s.price}><span>{service.priceLabel}</span><strong className={service.id === 'distribution' || service.id === 'playlists' ? s.numericPrice : undefined}>{service.price}{service.id === 'distribution' || service.id === 'playlists' ? <small> / {service.id === 'distribution' ? 'single' : 'track'}</small> : null}</strong><p>{service.priceNote}</p></div>
        <div className={s.cardActions}><Link href={service.href} prefetch={false} className={s.serviceCta}>{service.cta}<ArrowUpRight size={17} /></Link><DetailPeek title={service.name} label="Details" eyebrow="HYMN artist services" actionLabel={service.cta} actionHref={service.href} className={s.details}><p>{service.details}</p><h3>Before you begin</h3><p>{service.note}</p></DetailPeek></div>
        {service.id === 'playlists' ? <p className={s.reviewNote}>For listening & feedback. Placement and streams are not guaranteed.</p> : null}
      </div>
    </article>)}</div>
  </section>;
}
