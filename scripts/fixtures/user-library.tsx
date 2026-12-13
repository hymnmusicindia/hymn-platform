import React from 'react';
import { createRoot } from 'react-dom/client';
import { UserLibrary } from '../../components/user-library';
const assets = Array.from({ length: 24 }, (_, index) => ({ id: index + 1, originalFilename: index === 0 ? 'Only Feelings.wav' : `Master ${String(index + 1).padStart(2, '0')}.wav`, safeFilename: `master-${index + 1}.wav`, audioUrl: `/api/assets/${index + 1}/download?filename=master-${index + 1}.wav`, mimeType: 'audio/wav', byteSize: 34000000, createdAt: new Date(Date.UTC(2026, 9, 28 - index)).toISOString(), released: index === 0, coverArtUrl: null }));
const purchases = [{ id: 2, userId: 1, beatId: 3, beatTitle: 'Tairna', producerName: 'gxrry.flac', licenseType: 'mp3' as const, purchasedAt: '2026-10-29T09:00:00Z', licenseUrl: '/licenses/2', hasAccess: true, createdAt: '2026-10-29', updatedAt: '2026-10-29' }];
const params = new URLSearchParams(location.search);
const usedBytes = assets.reduce((sum, asset) => sum + asset.byteSize, 0), limitBytes = 1024 * 1024 * 1024;
createRoot(document.getElementById('root')!).render(<UserLibrary agreements={[{id:'11111111-1111-4111-8111-111111111111',title:'Nightfall music agreement',version:2,createdAt:'2026-12-13T10:00:00Z',downloadUrl:'/api/agreements/11111111-1111-4111-8111-111111111111/pdf?version=2'}]} assets={assets} purchases={purchases} storage={{ usedBytes, limitBytes, percent: usedBytes / limitBytes * 100, remainingBytes: limitBytes - usedBytes, plan: 'yearly' }} initialView={params.get('view') === 'purchases' ? 'purchases' : 'all'} errors={{ files: false, purchases: params.has('error') }}/>);
