import { BundleBuilder } from '@/components/bundle-builder';
import { publicPageMetadata } from '@/lib/seo';

export const metadata = publicPageMetadata('Music service bundles', 'Build your HYMN music package with distribution, playlist consideration and beat licensing. Request a personal quote and a team callback.', '/bundles');
export default function BundlesPage() { return <BundleBuilder />; }
