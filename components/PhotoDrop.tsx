"use client";

// お客さんが写真・動画を送る画面（/e/photo）。選んだらすぐ送り始める。
import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { MAX_IMAGE, MAX_VIDEO, TYPES, extOf, isVideo } from "@/lib/photoDrop";

type Item = { key: string; file: File; pct: number; state: "wait" | "send" | "done" | "error"; err?: string };

const Y = "#eaff00";
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export default function PhotoDrop({ box }: { box: { id: string; title: string } | null }) {
  const [items, setItems] = useState<Item[]>([]);
  const queue = useRef<Item[]>([]);
  const running = useRef(0);

  const busy = items.some((i) => i.state === "wait" || i.state === "send");
  const done = items.filter((i) => i.state === "done").length;
  const failed = items.filter((i) => i.state === "error");

  // 送っている途中で閉じようとしたら確かめる
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [busy]);

  const patch = (key: string, p: Partial<Item>) => setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function send(it: Item) {
    const ext = extOf(it.file.name, it.file.type);
    try {
      if (!ext) throw new Error("この種類のファイルは送れません");
      if (it.file.size > (isVideo(ext) ? MAX_VIDEO : MAX_IMAGE)) throw new Error(isVideo(ext) ? "動画は1GBまでです" : "写真は50MBまでです");
      patch(it.key, { state: "send", pct: 0, err: undefined });
      await upload(`photo/${box!.id}/${Date.now()}-${newId()}.${ext}`, it.file, {
        access: "private",
        handleUploadUrl: "/api/photo/upload",
        contentType: TYPES[ext],
        clientPayload: String(it.file.size),
        multipart: it.file.size > 8 * 1024 * 1024,
        onUploadProgress: (p) => patch(it.key, { pct: Math.round(p.percentage) }),
      });
      patch(it.key, { state: "done", pct: 100 });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      patch(it.key, { state: "error", err: /[ぁ-ん]/.test(m) ? m : "送れませんでした。電波のいい所でもう一度" });
    }
  }

  // 店のWi-Fiに一度に集中しないよう、1人2つずつ送る
  function pump() {
    while (running.current < 2 && queue.current.length) {
      const it = queue.current.shift()!;
      running.current++;
      send(it).finally(() => { running.current--; pump(); });
    }
  }

  function add(files: File[]) {
    const next = files.map((file): Item => ({ key: newId(), file, pct: 0, state: "wait" }));
    setItems((l) => [...l, ...next]);
    queue.current.push(...next);
    pump();
  }

  function retry() {
    for (const i of failed) patch(i.key, { state: "wait", err: undefined });
    queue.current.push(...failed);
    pump();
  }

  return (
    <main style={{ minHeight: "100dvh", background: "#110d09", color: "#fff", padding: "40px 20px 60px" }}>
      <div style={{ maxWidth: 440, margin: "0 auto" }}>
        <p style={{ margin: 0, color: Y, fontWeight: 800, letterSpacing: ".04em" }}>flat.{box ? ` ${box.title}` : ""}</p>
        {!box ? (
          <h1 style={{ fontSize: 24, lineHeight: 1.5 }}>いまは写真を受け付けていません</h1>
        ) : (
          <>
            <h1 style={{ fontSize: 28, lineHeight: 1.4, margin: "10px 0 8px" }}>写真と動画を送る</h1>
            <p style={{ margin: "0 0 24px", fontSize: 15, lineHeight: 1.8, color: "#d8d4cc" }}>
              何枚でも選べます。届いた写真を見られるのはお店のスタッフだけです。<br />
              Send as many as you like. Only flat. staff can see them.
            </p>
            <label style={{ display: "block", background: Y, color: "#110d09", textAlign: "center", fontWeight: 800, fontSize: 18, padding: "20px 12px", borderRadius: 12, cursor: "pointer" }}>
              {items.length ? "もっと選ぶ / Add more" : "写真・動画を選ぶ / Choose"}
              <input type="file" accept="image/*,video/*" multiple
                style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
                onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
            </label>

            {items.length > 0 && (
              <div role="status" style={{ marginTop: 24, fontSize: 17, fontWeight: 800 }}>
                {busy ? `送っています… ${done} / ${items.length}` : failed.length ? `${done}件 届きました。${failed.length}件 送れませんでした` : `${done}件 届きました。ありがとう！`}
                {busy && <div style={{ fontSize: 13, fontWeight: 400, color: "#d8d4cc", marginTop: 4 }}>終わるまで、この画面を開いたままにしてください / Please keep this page open</div>}
              </div>
            )}
            {!busy && failed.length > 0 && (
              <button onClick={retry} style={{ marginTop: 12, width: "100%", padding: 14, borderRadius: 12, border: `2px solid ${Y}`, background: "transparent", color: Y, fontWeight: 800, fontSize: 16 }}>
                もう一度送る / Retry
              </button>
            )}
            <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0" }}>
              {items.map((i) => (
                <li key={i.key} style={{ padding: "10px 0", borderTop: "1px solid #3a342c", fontSize: 14 }}>
                  <div style={{ display: "flex", gap: 12, justifyContent: "space-between" }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.file.name}</span>
                    <span style={{ flex: "none", color: i.state === "done" ? Y : "#d8d4cc" }}>
                      {i.state === "done" ? "届きました" : i.state === "send" ? `${i.pct}%` : i.state === "wait" ? "待っています" : "失敗"}
                    </span>
                  </div>
                  {i.err && <div style={{ color: "#ffb4a2", marginTop: 2 }}>{i.err}</div>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
