"use client";

// お客さんから届いた写真・動画（店の人用）。お客さんの入口は /e/photo。
import { useCallback, useEffect, useState } from "react";
import Nav from "@/components/Nav";

type Item = { path: string; at: number; ext: string; video: boolean; size: number; url: string; download: string };
type Box = { id: string; title: string };

const when = (ms: number) => new Date(ms).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`;

export default function Photos() {
  const [box, setBox] = useState("");
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async (id: string) => {
    setErr("");
    try {
      const res = await fetch(`/api/photo?box=${encodeURIComponent(id)}`, { cache: "no-store" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setItems(d.items); setBoxes(d.boxes); setBox(d.box);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "読み込めませんでした");
    }
  }, []);
  useEffect(() => { load(""); }, [load]);

  async function remove(it: Item) {
    if (!confirm("この写真・動画を消しますか？ 元には戻せません。")) return;
    const res = await fetch("/api/photo", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: it.path }) });
    if (res.ok) setItems((l) => l?.filter((x) => x.path !== it.path) ?? null);
    else setErr((await res.json()).error || "消せませんでした");
  }

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "24px 16px 64px" }}>
      <Nav />
      <h1 style={{ fontSize: 20, margin: "0 0 4px" }}>届いた写真・動画</h1>
      <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--muted)" }}>
        お客さんが店のQR（<a href="/e/photo" target="_blank" rel="noreferrer">/e/photo</a>）から送ったものです。
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
        {boxes.length > 1 && (
          <select aria-label="イベント" value={box} onChange={(e) => load(e.target.value)}>
            {boxes.map((b) => <option key={b.id} value={b.id}>{b.id} {b.title}</option>)}
          </select>
        )}
        <button onClick={() => load(box)}>更新</button>
        {items && <span style={{ fontSize: 13 }}>{items.length}件・{mb(items.reduce((n, i) => n + i.size, 0))}</span>}
      </div>
      {err && <p role="alert" style={{ color: "#c0392b" }}>{err}</p>}
      {!items && !err && <p>読み込み中…</p>}
      {items?.length === 0 && <p>まだ届いていません。</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12 }}>
        {items?.map((i) => (
          <div key={i.path}>
            {i.video ? (
              <video src={i.url} controls preload="metadata" playsInline style={{ width: "100%", height: 190, objectFit: "cover", borderRadius: 8, background: "#000" }} />
            ) : (
              <a href={i.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={i.url} alt={`${i.ext.toUpperCase()}の写真`} loading="lazy" style={{ display: "block", width: "100%", height: 190, objectFit: "cover", borderRadius: 8, background: "var(--line)" }} />
              </a>
            )}
            <div style={{ fontSize: 12, color: "var(--muted)", margin: "4px 0" }}>{when(i.at)}・{mb(i.size)}</div>
            <div style={{ display: "flex", gap: 12, fontSize: 13 }}>
              <a href={i.download}>保存</a>
              <button onClick={() => remove(i)} style={{ padding: 0, border: 0, background: "none", color: "#c0392b", fontSize: 13 }}>消す</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
