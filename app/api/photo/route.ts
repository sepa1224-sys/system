import { NextRequest, NextResponse } from "next/server";
import { del, getDownloadUrl, issueSignedToken, list, presignUrl } from "@vercel/blob";
import { PHOTO_BOXES, isVideo, parsePath } from "@/lib/photoDrop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// お客さんから届いた写真・動画の一覧と削除。店の人だけ（合言葉は middleware で確かめる）。
export async function GET(req: NextRequest) {
  try {
    const box = PHOTO_BOXES.find((b) => b.id === req.nextUrl.searchParams.get("box")) ?? PHOTO_BOXES[PHOTO_BOXES.length - 1];
    const blobs = [];
    let cursor: string | undefined;
    do {
      const r = await list({ prefix: `photo/${box.id}/`, limit: 1000, cursor });
      blobs.push(...r.blobs);
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    const validUntil = Date.now() + 6 * 3600_000;
    const token = blobs.length ? await issueSignedToken({ pathname: "*", operations: ["get"], validUntil }) : null;
    const items = [];
    for (const b of blobs) {
      const p = parsePath(b.pathname);
      if (!p || !token) continue;
      const { presignedUrl } = await presignUrl(token, { operation: "get", pathname: b.pathname, access: "private" });
      items.push({ path: b.pathname, at: p.at, ext: p.ext, video: isVideo(p.ext), size: b.size, url: presignedUrl, download: getDownloadUrl(presignedUrl) });
    }
    items.sort((a, b) => b.at - a.at);
    return NextResponse.json({ box: box.id, boxes: PHOTO_BOXES, items });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { path } = (await req.json()) as { path?: string };
    // 領収書なども同じBlobにあるので、写真の置き場所以外は絶対に消さない
    if (!path || !parsePath(path)) return NextResponse.json({ error: "置き場所が正しくありません" }, { status: 400 });
    await del(path);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
