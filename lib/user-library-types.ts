export type LibraryAsset = { id: number; originalFilename: string; safeFilename: string; audioUrl: string; mimeType: string; byteSize: number; createdAt: string; released: boolean; coverArtUrl: string | null };

export type LibraryAgreement = { id: string; title: string; version: number; createdAt: string; downloadUrl: string };
