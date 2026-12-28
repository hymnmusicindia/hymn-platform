import { NextRequest, NextResponse } from "next/server";
import { requireAdminPermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type ArtistRow = {
  id: number;
  name: string;
  avatar: string | null;
  releaseCount: number;
  songCount: number;
  lifetimeEarnings: string;
  currency: string;
  earningsByCurrency: Array<{ currency: string; amount: string }>;
};

async function requireRoyaltyAdmin() {
  const admin = await requireAdminPermission("royalties.import");
  return "error" in admin ? admin.error : null;
}

export async function GET(request: NextRequest) {
  const denied = await requireRoyaltyAdmin();
  if (denied) return denied;

  const artistIdValue = request.nextUrl.searchParams.get("artistId");
  const trackIdValue = request.nextUrl.searchParams.get("trackId");
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const artistId = artistIdValue ? Number(artistIdValue) : null;
  const trackId = trackIdValue ? Number(trackIdValue) : null;
  if (artistIdValue && (!Number.isSafeInteger(artistId) || Number(artistId) <= 0)) return NextResponse.json({ error: "Invalid artist ID." }, { status: 400 });
  if (trackIdValue && (!Number.isSafeInteger(trackId) || Number(trackId) <= 0 || !artistId)) return NextResponse.json({ error: "A valid artist and track ID are required." }, { status: 400 });

  if (artistId && trackId) {
    const records = await prisma.$queryRaw<Array<{
      id: number; statementMonth: Date; salesMonth: Date | null; platform: string; territory: string | null; salesType: string | null;
      quantity: number; currency: string; grossRevenue: string; reportedNet: string; artistEarnings: string;statementId:number;sourceLineNumber:number|null;allocatedAmount:string;heldAmount:string;commissionAmount:string;allocationRecorded:boolean;
    }>>`
      WITH artist_rows AS (
        SELECT li.id, li.statement_id AS "statementId", li.source_line_number AS "sourceLineNumber", COALESCE(SUM(a.allocated_amount),0)::text AS "allocatedAmount", COALESCE(SUM(a.held_amount),0)::text AS "heldAmount", COALESCE(SUM(a.commission_amount),0)::text AS "commissionAmount", COUNT(a.id)>0 AS "allocationRecorded", li.statement_month AS "statementMonth", li.sales_month AS "salesMonth", li.platform, li.territory,
          li.sales_type AS "salesType", li.quantity, COALESCE(MAX(a.currency), rs.currency) AS currency,
          li.gross_revenue::text AS "grossRevenue", li.net_revenue::text AS "reportedNet",
          CASE WHEN COUNT(a.id) > 0 THEN SUM(a.allocated_amount + a.held_amount)::text ELSE li.net_revenue::text END AS "artistEarnings"
        FROM royalty_line_items li
        JOIN royalty_statements rs ON rs.id = li.statement_id AND rs.provider ILIKE 'DireNote%' AND rs.status = 'imported' AND rs.rolled_back_at IS NULL
        LEFT JOIN royalty_allocations a ON a.royalty_line_item_id = li.id AND a.user_id = ${artistId}
        WHERE li.track_id = ${trackId}
          AND (a.id IS NOT NULL OR (li.user_id = ${artistId} AND NOT EXISTS (SELECT 1 FROM royalty_allocations any_a WHERE any_a.royalty_line_item_id = li.id)))
        GROUP BY li.id, rs.currency
      )
      SELECT id, "statementId", "sourceLineNumber", "allocatedAmount", "heldAmount", "commissionAmount", "allocationRecorded", "statementMonth", "salesMonth", platform, territory, "salesType", quantity, currency, "grossRevenue", "reportedNet", "artistEarnings"
      FROM artist_rows ORDER BY "statementMonth" DESC, "salesMonth" DESC NULLS LAST, id DESC
    `;
    const track = await prisma.track.findFirst({
      where: {
        id: trackId,
        OR: [
          { release: { userId: artistId } },
          { royaltyLineItems: { some: { allocations: { some: { userId: artistId } } } } }
        ]
      },
      select: { id: true, title: true, isrc: true, trackNumber: true, release: { select: { id: true, title: true, artistName: true, artworkUrl: true } } }
    });
    if (!track) return NextResponse.json({ error: "Track not found in this artist catalogue." }, { status: 404 });
    return NextResponse.json({ track, records });
  }

  if (artistId) {
    const artist = await prisma.user.findUnique({ where: { id: artistId }, select: { id: true, name: true, avatar: true } });
    if (!artist) return NextResponse.json({ error: "Artist not found." }, { status: 404 });
    const tracks = await prisma.$queryRaw<Array<{
      releaseId: number; releaseTitle: string; artistName: string; artworkUrl: string | null; releaseDate: Date | null; releaseStatus: string;
      trackId: number; trackTitle: string; trackNumber: number | null; isrc: string | null; earnings: string; reportRows: number; currency: string;
      earningsByCurrency: Array<{ currency: string; amount: string }>;
    }>>`
      WITH artist_rows AS (
        SELECT li.id, li.track_id, COALESCE(MAX(a.currency), rs.currency) AS currency,
          CASE WHEN COUNT(a.id) > 0 THEN SUM(a.allocated_amount + a.held_amount) ELSE li.net_revenue END AS artist_earnings
        FROM royalty_line_items li
        JOIN royalty_statements rs ON rs.id = li.statement_id AND rs.provider ILIKE 'DireNote%' AND rs.status = 'imported' AND rs.rolled_back_at IS NULL
        LEFT JOIN royalty_allocations a ON a.royalty_line_item_id = li.id AND a.user_id = ${artistId}
        WHERE a.id IS NOT NULL OR (li.user_id = ${artistId} AND NOT EXISTS (SELECT 1 FROM royalty_allocations any_a WHERE any_a.royalty_line_item_id = li.id))
        GROUP BY li.id, rs.currency
      ), track_currency_earnings AS (
        SELECT track_id, currency, SUM(artist_earnings) AS earnings, COUNT(*)::int AS report_rows
        FROM artist_rows GROUP BY track_id, currency
      ), track_earnings AS (
        SELECT track_id, jsonb_agg(jsonb_build_object('currency', currency, 'amount', earnings::text) ORDER BY currency) AS earnings_by_currency,
          SUM(report_rows)::int AS report_rows
        FROM track_currency_earnings GROUP BY track_id
      )
      SELECT r.id AS "releaseId", r.title AS "releaseTitle", r.artist_name AS "artistName", r.artwork_url AS "artworkUrl",
        r.release_date AS "releaseDate", r.status::text AS "releaseStatus", t.id AS "trackId", t.title AS "trackTitle",
        t.track_number AS "trackNumber", t.isrc, '0'::text AS earnings,
        COALESCE(te.report_rows, 0)::int AS "reportRows", 'INR'::text AS currency,
        COALESCE(te.earnings_by_currency, '[]'::jsonb) AS "earningsByCurrency"
      FROM releases r
      JOIN tracks t ON t.release_id = r.id
      LEFT JOIN track_earnings te ON te.track_id = t.id
      WHERE r.user_id = ${artistId} AND r.archived_at IS NULL
        OR EXISTS (SELECT 1 FROM royalty_line_items li JOIN royalty_statements rs ON rs.id = li.statement_id
          JOIN royalty_allocations a ON a.royalty_line_item_id = li.id
          WHERE li.track_id = t.id AND a.user_id = ${artistId} AND rs.provider ILIKE 'DireNote%' AND rs.status = 'imported' AND rs.rolled_back_at IS NULL)
      ORDER BY r.release_date DESC NULLS LAST, r.created_at DESC, t.track_number ASC NULLS LAST, t.id ASC
    `;
    return NextResponse.json({ artist, tracks });
  }

  const artists = await prisma.$queryRaw<ArtistRow[]>`
    WITH catalogue AS (
      SELECT r.user_id, COUNT(DISTINCT r.id)::int AS release_count, COUNT(DISTINCT t.id)::int AS song_count
      FROM releases r LEFT JOIN tracks t ON t.release_id = r.id
      WHERE r.archived_at IS NULL GROUP BY r.user_id
    ), artist_rows AS (
      SELECT a.user_id, a.currency, SUM(a.allocated_amount + a.held_amount) AS amount
      FROM royalty_allocations a JOIN royalty_line_items li ON li.id = a.royalty_line_item_id
      JOIN royalty_statements rs ON rs.id = li.statement_id
      WHERE rs.provider ILIKE 'DireNote%' AND rs.status = 'imported' AND rs.rolled_back_at IS NULL
      GROUP BY a.user_id, a.currency
      UNION ALL
      SELECT li.user_id, rs.currency, SUM(li.net_revenue) AS amount
      FROM royalty_line_items li JOIN royalty_statements rs ON rs.id = li.statement_id
      WHERE rs.provider ILIKE 'DireNote%' AND rs.status = 'imported' AND rs.rolled_back_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM royalty_allocations a WHERE a.royalty_line_item_id = li.id)
      GROUP BY li.user_id, rs.currency
    ), currency_earnings AS (
      SELECT user_id, currency, SUM(amount) AS lifetime_earnings FROM artist_rows GROUP BY user_id, currency
    ), earnings AS (
      SELECT user_id,
        jsonb_agg(jsonb_build_object('currency', currency, 'amount', lifetime_earnings::text) ORDER BY currency) AS balances,
        CASE WHEN COUNT(*) = 1 THEN MAX(lifetime_earnings)::text ELSE '0' END AS lifetime_earnings,
        CASE WHEN COUNT(*) = 1 THEN MAX(currency) ELSE 'MULTI' END AS currency
      FROM currency_earnings GROUP BY user_id
    )
    SELECT u.id, u.name, u.avatar, COALESCE(c.release_count, 0)::int AS "releaseCount",
      COALESCE(c.song_count, 0)::int AS "songCount", COALESCE(e.lifetime_earnings, '0')::text AS "lifetimeEarnings",
      COALESCE(e.currency, 'INR') AS currency, COALESCE(e.balances, '[]'::jsonb) AS "earningsByCurrency"
    FROM users u LEFT JOIN catalogue c ON c.user_id = u.id LEFT JOIN earnings e ON e.user_id = u.id
    WHERE (COALESCE(c.song_count, 0) > 0 OR e.user_id IS NOT NULL)
      AND (${q} = '' OR u.name ILIKE '%' || ${q} || '%' OR u.id::text = ${q})
    ORDER BY COALESCE(e.lifetime_earnings::numeric, 0) DESC, u.name ASC LIMIT 250
  `;
  return NextResponse.json({ artists });
}
