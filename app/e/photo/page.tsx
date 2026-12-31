import type { Metadata } from "next";
import { openBox } from "@/lib/photoDrop";
import PhotoDrop from "@/components/PhotoDrop";

export const dynamic = "force-dynamic";
const TITLE = "flat. 写真・動画を送る";
export const metadata: Metadata = {
  title: TITLE,
  description: "イベントの写真と動画をここから送れます",
  openGraph: { title: TITLE, description: "イベントの写真と動画をここから送れます" },
  robots: { index: false },
};

// 店に貼ったQRの行き先。イベントが変わってもURLは変えない（受付中の箱は lib/photoDrop.ts）
export default function Page() {
  const box = openBox();
  return <PhotoDrop box={box && { id: box.id, title: box.title }} />;
}
