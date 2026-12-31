// イベントの写真・動画の受け取り箱。
//
// お客さんは店のQR（/e/photo・合言葉なし）から上げるだけで、ほかの人の分は見えない。
// 店の人は /photos（合言葉あり）で見る・保存する・消す。
// 中身は画面からBlobへ直接上がる（関数を通すと4.5MBで止まるため）。
// 置き場所は photo/<箱のid>/<時刻ミリ秒>-<32桁>.<拡張子>。一覧はBlobの一覧をそのまま使い、KVには何も書かない。

export type PhotoBox = {
  id: string;
  title: string;
  /** 受け付ける期間。誰でも開けるページなので、開けっぱなしにしない */
  from: string;
  until: string;
};

/** 次のイベントで使うときは、ここに1つ足す。QRとURLは同じまま使える */
export const PHOTO_BOXES: PhotoBox[] = [
  { id: "2026-12-31", title: "COUNTDOWN PARTY", from: "2026-12-31T12:00:00+09:00", until: "2027-01-04T00:00:00+09:00" },
];

export function openBox(now = Date.now()): PhotoBox | null {
  return PHOTO_BOXES.find((b) => now >= Date.parse(b.from) && now < Date.parse(b.until)) ?? null;
}

/** 受け取る種類。SVGやHTMLは中に仕掛けを入れられるので受け取らない */
export const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  webm: "video/webm",
  "3gp": "video/3gpp",
};

export const MAX_IMAGE = 50 * 1024 * 1024;
export const MAX_VIDEO = 1024 * 1024 * 1024;
/** 1つの箱の上限。いたずらで上げ続けられたときの歯止め */
export const MAX_FILES = 1000;
export const MAX_TOTAL = 50 * 1024 * 1024 * 1024;

export const isVideo = (ext: string) => (TYPES[ext] ?? "").startsWith("video/");

/** ファイル名か種類から拡張子を決める。受け取れない種類なら null */
export function extOf(name: string, type: string): string | null {
  const byName = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if (byName && TYPES[byName]) return byName;
  return Object.keys(TYPES).find((k) => TYPES[k] === type) ?? null;
}

/** 置き場所が決まりどおりかを見て、箱のidと拡張子を返す */
export function parsePath(pathname: string): { box: string; at: number; ext: string } | null {
  const m = /^photo\/([0-9a-z-]{1,40})\/(\d{13})-[0-9a-f]{32}\.([a-z0-9]{3,4})$/.exec(pathname);
  if (!m || !TYPES[m[3]]) return null;
  return { box: m[1], at: Number(m[2]), ext: m[3] };
}
