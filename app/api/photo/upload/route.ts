import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@vercel/kv";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { MAX_FILES, MAX_IMAGE, MAX_TOTAL, MAX_VIDEO, TYPES, isVideo, openBox, parsePath } from "@/lib/photoDrop";

export const runtime = "nodejs";

/**
 * 枚数と容量を先に押さえる。足し算はKVの中で1つずつ行われるので、同時に来ても上限を超えない。
 * 失敗してやり直した分も数えるが、上限に余裕があるので戻さない。
 */
async function reserve(box: string, size: number): Promise<boolean> {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("いまは受け取れません");
  const kv = createClient({ url, token });
  const files = await kv.incr(`photo:files:${box}`);
  if (files > MAX_FILES) return false;
  const bytes = await kv.incrby(`photo:bytes:${box}`, size);
  if (bytes <= MAX_TOTAL) return true;
  await kv.decrby(`photo:bytes:${box}`, size);
  return false;
}

// お客さんの写真・動画をBlobへ直接上げるための鍵を出す。合言葉なしで開く（middleware）。
// 出せるのは受付中の箱の、決まった形の置き場所への「新しく置く」鍵だけ。読む・消す・上書きはできない。
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as HandleUploadBody;
    const r = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const box = openBox();
        if (!box) throw new Error("受付は終わりました");
        const p = parsePath(pathname);
        if (!p || p.box !== box.id) throw new Error("置き場所が正しくありません");
        // 大きさは画面の申告。鍵の上限にそのまま使うので、少なく言うと上がらない
        const size = Number(clientPayload);
        if (!Number.isSafeInteger(size) || size <= 0 || size > (isVideo(p.ext) ? MAX_VIDEO : MAX_IMAGE))
          throw new Error("ファイルが大きすぎます");
        if (!(await reserve(box.id, size))) throw new Error("いっぱいになりました。スタッフに声をかけてください");
        return {
          allowedContentTypes: [TYPES[p.ext]],
          maximumSizeInBytes: size,
          validUntil: Math.min(Date.now() + 3600_000, Date.parse(box.until)),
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
