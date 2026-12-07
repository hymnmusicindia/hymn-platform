import { Beat, Release } from "@/lib/types";

export const mainNav = [
  { href: "/", label: "Home" },
  { href: "/distribution", label: "Distribution" },
  { href: "/beat-store", label: "Beatstore" },
  { href: "/creator-tools", label: "Creator Tools" },
  { href: "/agreements", label: "Agreements" },
  { href: "/contact", label: "Contact" }
];

export const footerColumns = {
  artists: [
    { href: "/pricing", label: "Distribution Pricing" },
    { href: "/beat-store", label: "Browse Beats" },
    { href: "/music-distribution", label: "Music Distribution" },
    { href: "/studio", label: "Mixing & Mastering" },
    { href: "/services", label: "Artist Services" },
    { href: "/creator-tools", label: "Creator Tools" },
    { href: "/agreements", label: "Agreement Studio" },
    { href: "/login?role=customer", label: "Login / Signup" },
  ],
  producers: [
    { href: "/producer-login", label: "Sell Your Beats" },
    { href: "/agreements", label: "Create Music Agreements" },
    { href: "/beat-store", label: "Producer Marketplace" },
    { href: "/partnership-program", label: "Partnership Program" },
    { href: "/policies/producer-terms", label: "Producer Terms" }
  ],
  company: [
    { label: "Refer & earn", href: "/referrals" },
    { href: "/about", label: "About HYMN" },
    { href: "/mission", label: "Mission & Founder" },
    { href: "/contact", label: "Contact" },
    { href: "/blog", label: "Music Guides" },
    { href: "/services", label: "Services" },
    { href: "/privacy-policy", label: "Privacy Policy" },
    { href: "/terms-of-service", label: "Terms of Service" },
    { href: "/policies", label: "Policy Center" },
    { href: "/faq", label: "FAQ" }
  ]
};

export const platformTargets = ["Spotify", "Apple Music", "YouTube Music", "Instagram", "TikTok", "JioSaavn"];

export const services = [
  {
    title: "Distribution",
    body: "Submit releases, route metadata, and keep approval status visible from one clean flow."
  },
  {
    title: "Social Media Marketing",
    body: "Plan launch content, post-release momentum, and release-side growth support."
  },
  {
    title: "Playlisting",
    body: "Strengthen platform discovery with curated pitching and editorial-ready timing."
  }
];

export const sampleBeats: Beat[] = [
  {
    id: 1,
    producerId: 3,
    producerName: "HYMN Demo Producer",
    title: "Midnight Pressure",
    bpm: 142,
    genre: "Trap",
    mood: "Aggressive",
    price: 299,
    fileUrl: "/demo-previews/midnight-pressure.mp3",
    enabled: true,
    createdAt: "2026-03-20T11:20:00.000Z"
  },
  {
    id: 2,
    producerId: 3,
    producerName: "HYMN Demo Producer",
    title: "Velvet Signals",
    bpm: 96,
    genre: "R&B",
    mood: "Late Night",
    price: 349,
    fileUrl: "/demo-previews/velvet-signals.mp3",
    enabled: true,
    createdAt: "2026-03-20T11:40:00.000Z"
  },
  {
    id: 3,
    producerId: 3,
    producerName: "HYMN Demo Producer",
    title: "Concrete Echo",
    bpm: 148,
    genre: "Drill",
    mood: "Dark",
    price: 399,
    fileUrl: "/demo-previews/concrete-echo.mp3",
    enabled: true,
    createdAt: "2026-03-20T12:00:00.000Z"
  },
  {
    id: 4,
    producerId: 3,
    producerName: "HYMN Demo Producer",
    title: "Blue Flame",
    bpm: 88,
    genre: "Hip-Hop",
    mood: "Soulful",
    price: 249,
    fileUrl: "/demo-previews/blue-flame.mp3",
    enabled: true,
    createdAt: "2026-03-20T13:00:00.000Z"
  }
];

export const sampleReleases: Release[] = [
  {
    id: 1,
    userId: 1,
    artistName: "Aarav Flamez",
    trackName: "No Sleep For The Weak",
    releaseTitle: "No Sleep For The Weak",
    releaseType: "single",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    artworkUrl: "https://picsum.photos/1000/1000.jpg",
    language: "Hindi",
    releaseDate: "2026-04-15",
    platforms: ["Spotify", "Apple Music", "YouTube Music"],
    status: "under_review",
    createdAt: "2026-03-20T09:00:00.000Z"
  },
  {
    id: 2,
    userId: 1,
    artistName: "Aarav Flamez",
    releaseTitle: "Monsoon Tapes",
    trackName: "Monsoon Tapes",
    releaseType: "ep",
    audioUrl: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    artworkUrl: "https://picsum.photos/1000/1000.jpg",
    language: "Hindi",
    releaseDate: "2026-05-02",
    platforms: ["Spotify", "Apple Music", "Instagram", "TikTok"],
    status: "approved",
    createdAt: "2026-03-18T09:00:00.000Z"
  }
];

// vercel trigger 2
