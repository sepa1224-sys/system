import { NextRequest, NextResponse } from "next/server";
import { list } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { MAX_FILES, MAX_IMAGE, MAX_TOTAL, MAX_VIDEO, TYPES, isVideo, openBox, parsePath } from "@/lib/photoDrop";

export const runtime = "nodejs";

// お客さんの写真・動画をBlobへ直接上げるための鍵を出す。合言葉なしで開く（middleware）。
// 出せるのは受付中の箱の、決まった形の置き場所への「新しく置く」鍵だけ。読む・消す・上書きはできない。
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as HandleUploadBody;
    const r = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const box = openBox();
        if (!box) throw new Error("受付は終わりました");
        const p = parsePath(pathname);
        if (!p || p.box !== box.id) throw new Error("置き場所が正しくありません");
        const { blobs, hasMore } = await list({ prefix: `photo/${box.id}/`, limit: MAX_FILES });
        if (hasMore || blobs.length >= MAX_FILES || blobs.reduce((n, b) => n + b.size, 0) >= MAX_TOTAL)
          throw new Error("いっぱいになりました。スタッフに声をかけてください");
        return {
          allowedContentTypes: [TYPES[p.ext]],
          maximumSizeInBytes: isVideo(p.ext) ? MAX_VIDEO : MAX_IMAGE,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
