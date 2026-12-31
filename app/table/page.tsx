"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import Nav from "@/components/Nav";
import KdsPanel from "@/components/KdsPanel";
import StampIssue, { rememberStampAmount } from "@/components/StampIssue";
import { SET_WITH_DRINK, setDrinksInSeason, setNote } from "@/lib/setMenu";

type MenuItem = {
  id: string;
  name: string;
  category: string;
  variations: { id: string; name: string; price: number }[];
};
type OrderItem = { uid: string; name: string; qty: number; amount: number; catalog_object_id: string; note?: string; /** 値引き前の金額 */ gross?: number };
type Order = {
  id: string;
  ticket_name: string;
  state: string;
  version: number;
  total: number;
  /** 注文全体への値引き（円） */
  discount?: number;
  items: OrderItem[];
};
/** modifiers = ソイ変更のような追加料金。Squareにもこの形で送る */
type CartItem = {
  catalog_object_id: string;
  name: string;
  price: number;
  quantity: number;
  note?: string;
  modifiers?: { name: string; price: number }[];
};

/** ソイ変更の追加料金 */
const SOY_EXTRA = 50;

// 注文画面に出さないメニュー。
// ソイラテ・オーツラテはSquareのカタログに独立商品として残っているが、
// 実際はカフェラテのミルク変更オプション(+50円)なので、ここで隠す。

// Hot/Ice 選択可能なメニュー
/** 種類（味）を選ばせる商品。Squareに種類が2つ以上あれば自動でそうなる */
const needsVariantPick = (item: MenuItem) =>
  item.variations.length > 1 && !HOT_ICE_ITEMS.has(item.name);

const HOT_ICE_ITEMS = new Set([
  "コーヒー", "アメリカーノ", "カフェラテ",
  "抹茶ラテ", "チョコレートミルク", "ドリップコーヒー",
]);

// バリエーション選択が必要なメニュー
// 種類ボタンの色。名前に含まれる言葉で決める。
// 選択肢そのものはSquareの「種類」をそのまま使うので、
// メニュー編集画面で種類を足せば、ここを直さなくても注文画面に出る。
const VARIANT_COLORS: { key: string; color: string; bg: string }[] = [
  { key: "チョコ", color: "#5D4037", bg: "#EFEBE9" },
  { key: "抹茶", color: "#2E7D32", bg: "#E8F5E9" },
  { key: "ベリー", color: "#4A148C", bg: "#F3E5F5" },
  { key: "バニラ", color: "#8B6914", bg: "#FFF8E1" },
  { key: "プレーン", color: "#8B6914", bg: "#FFF8E1" },
  { key: "赤", color: "#8E2436", bg: "#FBE9EC" },
  { key: "白", color: "#6D6A4F", bg: "#F7F6EE" },
];
const variantStyle = (name: string) =>
  VARIANT_COLORS.find((v) => name.includes(v.key)) ?? { color: "#5b5750", bg: "#f2efe9" };


// 仕込み在庫管理対象
const STOCK_MANAGED = new Set(["ガーデンメルト", "クラシックメルト"]);

// ソイ変更可能なラテ系（+50円）
const SOY_ITEMS = new Set([
  "カフェラテ", "抹茶ラテ", "チョコレートミルク",
]);

// 座標はキッチンから見た向き（元の配置を左に90度回転した状態）
const TABLES = [
  // A: 壁側テーブル
  { id: "A1", label: "A1", area: "A", x: 8, y: 6, w: 14, h: 16 },
  { id: "A2", label: "A2", area: "A", x: 8, y: 24, w: 14, h: 16 },
  { id: "A3", label: "A3", area: "A", x: 8, y: 42, w: 14, h: 16 },
  { id: "A4", label: "A4", area: "A", x: 8, y: 60, w: 14, h: 16 },
  // B: 右壁ソファ（右側、上から）
  { id: "B1", label: "B1", area: "B", x: 26, y: 4, w: 12, h: 16 },
  { id: "B2", label: "B2", area: "B", x: 40, y: 4, w: 12, h: 16 },
  { id: "B3", label: "B3", area: "B", x: 54, y: 4, w: 12, h: 16 },
  { id: "B4", label: "B4", area: "B", x: 68, y: 4, w: 12, h: 16 },
  // C: 中央ソファ
  { id: "C1", label: "C1", area: "C", x: 32, y: 27, w: 12, h: 18 },
  { id: "C2", label: "C2", area: "C", x: 46, y: 27, w: 12, h: 18 },
  { id: "C3", label: "C3", area: "C", x: 60, y: 27, w: 12, h: 18 },
  { id: "C4", label: "C4", area: "C", x: 74, y: 27, w: 12, h: 18 },
  // T: 畳
  { id: "T1", label: "T1", area: "T", x: 52, y: 62, w: 34, h: 20 },
  // 2026-11-06 2階席（坂本さんの営業許可図面の配置から）。上の部屋に2卓とカウンター（2F-C）、下に2部屋
  { id: "2F-1", label: "2F-1", area: "2F", floor: "2F", x: 8, y: 12, w: 24, h: 22 },
  { id: "2F-2", label: "2F-2", area: "2F", floor: "2F", x: 35, y: 12, w: 24, h: 22 },
  // 2026-11-09 2F-Cと2F-3は1つの席で4組まで別々に会計できるよう、4つに分けた（坂本さん）。
  // 2F-C（カウンター）は縦に並べ、席名と金額を1行に出す
  { id: "2F-C-1", label: "2F-C-1", area: "2F", floor: "2F", x: 62, y: 6, w: 30, h: 7.8, row: true },
  { id: "2F-C-2", label: "2F-C-2", area: "2F", floor: "2F", x: 62, y: 15.4, w: 30, h: 7.8, row: true },
  { id: "2F-C-3", label: "2F-C-3", area: "2F", floor: "2F", x: 62, y: 24.8, w: 30, h: 7.8, row: true },
  { id: "2F-C-4", label: "2F-C-4", area: "2F", floor: "2F", x: 62, y: 34.2, w: 30, h: 7.8, row: true },
  { id: "2F-3-1", label: "2F-3-1", area: "2F", floor: "2F", x: 7, y: 59, w: 18, h: 16 },
  { id: "2F-3-2", label: "2F-3-2", area: "2F", floor: "2F", x: 27, y: 59, w: 18, h: 16 },
  { id: "2F-3-3", label: "2F-3-3", area: "2F", floor: "2F", x: 7, y: 77, w: 18, h: 16 },
  { id: "2F-3-4", label: "2F-3-4", area: "2F", floor: "2F", x: 27, y: 77, w: 18, h: 16 },
  { id: "2F-4", label: "2F-4", area: "2F", floor: "2F", x: 56, y: 62, w: 26, h: 24 },
] as { id: string; label: string; area: string; floor?: "2F"; x: number; y: number; w: number; h: number; row?: boolean }[];
const floorOf = (t: { floor?: "2F" }) => t.floor ?? "1F";

const fmt = (n: number) => `¥${n.toLocaleString()}`;

// 時間帯で昼/夜を自動判定（JST: 6:00-18:30=昼、18:30-6:00=夜）
function autoMode(): "day" | "night" {
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const h = jst.getUTCHours();
  const m = jst.getUTCMinutes();
  const mins = h * 60 + m;
  // 6:00 (360) 〜 18:30 (1110) = 昼
  return mins >= 360 && mins < 1110 ? "day" : "night";
}

// パーティモードで出す品目の決め方。
// 以前は盆踊りの参加費を商品名で直書きしていたが、イベントのたびに
// コードを直すことになるので、Squareのカテゴリで決める。
//
//   パーティ専用（普段の画面には出さない）… 参加費・ショット・スナック
//   パーティでも普段でも出す              … ビール・ハイボール・サワー・お茶割り・カクテル・ソフトドリンク・グッズ
//   それ以外（フード・カフェ・ワインなど）… 普段だけ
const PARTY_ONLY_CATEGORIES = new Set(["🎆 パーティ参加費", "🌵 テキーラ", "🍿 スナック"]);
// いま開いているイベントの料金。どの画面でも一番上に出す。終わったらSquareから消せば出なくなる
const EVENT_FEE = "🎆 カウントダウン";
const PARTY_SHARED_CATEGORIES = new Set([
  EVENT_FEE,
  "🍺 ビール", "🥃 ハイボール", "🍋 サワー", "🍵 お茶割り", "🍸 カクテル", "🥤 ソフトドリンク", "👕 グッズ",
]);
// カテゴリは違うがパーティメニューに載っているもの（モクテル）
const PARTY_SHARED_NAMES = new Set(["梅ライムソーダ", "柚子レモネード"]);
// 終わったイベントの参加費。Squareに残っているが、どの画面にも出さない。
// メニュー管理で「提供停止」にしたら、ここから消してよい。
const RETIRED_NAMES = new Set([
  "花火＋パーティ（飲み放題＋ビール1杯）",
  "花火＋パーティ（3杯）",
  "花火のみ",
  "パーティのみ（飲み放題＋ビール1杯）",
  "パーティのみ（ほろ酔い3杯）",
  "パーティのみ（ノンアル飲み放題）",
  "パーティのみ（入場のみ）",
]);
function showInParty(item: { name: string; category?: string }): boolean {
  if (RETIRED_NAMES.has(item.name)) return false;
  const c = item.category || "";
  return PARTY_ONLY_CATEGORIES.has(c) || PARTY_SHARED_CATEGORIES.has(c) || PARTY_SHARED_NAMES.has(item.name);
}
function showInNormal(item: { name: string; category?: string }): boolean {
  if (RETIRED_NAMES.has(item.name)) return false;
  return !PARTY_ONLY_CATEGORIES.has(item.category || "");
}

export default function TablePage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  // 大分類の並び。メニュー編集画面（/menu-admin）で決めた順がそのまま返ってくる
  const [catOrder, setCatOrder] = useState<string[]>([]);
  const [mode, setMode] = useState<"day" | "night">(autoMode());
  const [selected, setSelected] = useState<string | null>(null);
  // 夜の画面で開いているところ。1階・2階のフロアマップか、カウンター会計（店内かテイクアウトかを選ぶ）
  const [floor, setFloor] = useState<"1F" | "2F" | "counter">("1F");
  const [cart, setCart] = useState<CartItem[]>([]);
  // カウンター会計の値引き（円）。割引ボタンで足していく
  const [discount, setDiscount] = useState(0);
  // 会計ボタンの二度押し防止
  const submittingRef = useRef(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [hotIcePending, setHotIcePending] = useState<MenuItem | null>(null);
  // カウンター注文の最初の1品で「店内かテイクアウトか」を聞く。
  // 提供方法の切り替えが下のほうにあって押し忘れ、持ち帰りが店内（10%）で
  // 記録されることがあったため、最初に必ず選んでもらう。
  const [typePending, setTypePending] = useState<{ item: MenuItem; note?: string } | null>(null);
  const [typeChosen, setTypeChosen] = useState(false);
  const [variantPending, setVariantPending] = useState<MenuItem | null>(null);
  // ドリンクセット・フルセットで、ホットサンドを選んだあとにドリンクを選ぶところ
  const [drinkPending, setDrinkPending] = useState<{ item: MenuItem; hotsand: string } | null>(null);
  // 販売期間の外の商品名（セットのドリンクから外す）
  const [offSeason, setOffSeason] = useState<string[]>([]);
  const [soyPending, setSoyPending] = useState<{ item: MenuItem; note: string } | null>(null);
  const [payMode, setPayMode] = useState(false);
  // PayPayの会計画面（お客さんにQRと金額を見せる）
  const [paypayView, setPaypayView] = useState(false);
  // お客さんが席を移ったときの移動先。空なら移動UIを閉じている
  const [moveTo, setMoveTo] = useState<string | null>(null);
  // Squareに飛んだまま戻らないと注文が開いたまま残る。その確認中かどうか。
  const [checking, setChecking] = useState(false);
  // 同額の決済が見つからなかったとき、前後の決済を並べて選んでもらう
  const [cands, setCands] = useState<
    { id: string; amount: number; at: string; method: string; usedFor: string | null }[] | null
  >(null);
  const [tendered, setTendered] = useState("");
  const [paying, setPaying] = useState(false);
  const [payResult, setPayResult] = useState<{ change: number } | null>(null);
  const [squareAppId, setSquareAppId] = useState("");
  const [squareCallbackUrl, setSquareCallbackUrl] = useState("");
  // 夜でもテイクアウトを受けられるように、カウンター注文の画面を夜モードでも開けるようにする
  const [takeout, setTakeout] = useState(false);
  // 店内利用かテイクアウトか。伝票名になり、KDSにもこの名前で出る。
  const [orderType, setOrderType] = useState<"店内" | "テイクアウト" | "パーティ受付">("店内");
  // パーティモード：参加費だけを出す受付用の画面
  const [party, setParty] = useState(false);
  // 別会計：uid → 会計する個数。同じ品を2つ頼んでいても1つだけ選べる。
  // 空なら注文全体を会計する。
  const [splitSel, setSplitSel] = useState<Record<string, number>>({});
  const pickQty = (uid: string) => splitSel[uid] ?? 0;
  const setPickQty = (uid: string, n: number) =>
    setSplitSel((prev) => {
      const next = { ...prev };
      if (n <= 0) delete next[uid];
      else next[uid] = n;
      return next;
    });
  // 昼モード: カウンター注文のstate
  const [dayOrderId, setDayOrderId] = useState<string | null>(null);
  const [dayVersion, setDayVersion] = useState(0);
  const [dayTotal, setDayTotal] = useState(0);
  const [dayItems, setDayItems] = useState<{ uid: string; name: string; qty: number; amount: number }[]>([]);
  // 仕込み在庫
  const [stock, setStock] = useState<Record<string, number>>({});

  // 割引を付けた直後の金額。Squareの注文一覧は反映が10秒ほど遅れるので、
  // その間に定期更新で古い金額に戻され、古い金額で会計しないよう30秒はこちらを優先する
  const freshTotals = useRef<Record<string, { total: number; discount: number; version?: number; until: number }>>({});
  const applyFresh = (list: Order[]): Order[] =>
    list.map((o) => {
      const f = freshTotals.current[o.id];
      if (!f || Date.now() > f.until) return o;
      return { ...o, total: f.total, discount: f.discount, version: f.version ?? o.version };
    });

  const rememberFresh = (id: string, o?: { total?: number; discount?: number; version?: number }) => {
    if (!o || typeof o.total !== "number") return;
    freshTotals.current[id] = { total: o.total, discount: o.discount ?? 0, version: o.version, until: Date.now() + 30_000 };
    setOrders((prev) => applyFresh(prev));
  };

  // OPEN注文を取得
  const loadOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/square/order");
      const data = await res.json();
      if (res.ok) setOrders(applyFresh(data.orders || []));
    } catch {}
  }, []);

  // メニュー取得
  const loadMenu = useCallback(async () => {
    try {
      const res = await fetch("/api/square/menu");
      const data = await res.json();
      if (res.ok) {
        // 提供停止はサーバー側（メニュー編集画面で設定）で除いてある
        setMenu(data.items || []);
        setCatOrder(data.categoryOrder || []);
        setOffSeason(data.offSeason || []);
      }
    } catch {}
  }, []);

  // 在庫取得
  const loadStock = useCallback(async () => {
    try {
      const res = await fetch("/api/stock");
      const data = await res.json();
      if (res.ok) {
        const map: Record<string, number> = {};
        for (const item of data.items || []) map[item.name] = item.count;
        setStock(map);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadOrders();
    loadMenu();
    loadStock();
    // Square App ID取得
    fetch("/api/square/config")
      .then(r => r.json())
      .then(d => {
        setSquareAppId(d.appId || "");
        setSquareCallbackUrl(d.callbackUrl || "");
      })
      .catch(() => {});
    // Square POSからのコールバック検知。
    // callback_urlはDeveloper Dashboardに登録したURLと完全一致させる必要があるため、
    // クエリに注文IDを載せられない。遷移前にsessionStorageへ退避してある。
    const params = new URLSearchParams(window.location.search);
    let cardOrderId = params.get("card_order"); // 旧形式（クエリ付きcallback_url）の互換
    let posError = "";
    if (params.has("data")) {
      try {
        const d = JSON.parse(params.get("data") || "{}") as { error_code?: string };
        if (d.error_code) posError = d.error_code;
      } catch {
        /* パースできない場合はエラー扱いしない */
      }
      if (!cardOrderId) cardOrderId = sessionStorage.getItem("card_pending_order");
    }
    // Square POSから戻ってきた注文を閉じる。
    // 以前は戻ってきただけで閉じていた（決済したかを確かめていなかった）。
    // 別端末の注文を誤って閉じることがあったので、Squareに同じ金額の決済が
    // 実際にあるかを確かめてから閉じる。見つからなければ開いたままにして、
    // 「支払い確認」から手で閉じられるようにする。
    const finishCard = async (ids: string[]) => {
      window.history.replaceState({}, "", "/table");
      let closed = 0;
      let unpaid = 0;
      // 戻った直後は、Squareの決済一覧にまだ出ていないことがある（反映に数秒〜10秒かかる）。
      // 見つからなければ少し待って照合し直す
      const check = async (id: string) => {
        let d: any = {};
        for (let attempt = 0; attempt < 4; attempt++) {
          if (attempt > 0) await new Promise((res) => setTimeout(res, 4000));
          const r = await fetch("/api/square/check-paid", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ order_id: id }),
          });
          d = await r.json();
          if (d.closed || d.alreadyClosed) break;
        }
        return d;
      };
      for (const id of ids) {
        try {
          const d = await check(id);
          if (d.closed || d.alreadyClosed) {
            closed += 1;
            fetch(`/api/square/card-pending?order_id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
          } else {
            unpaid += 1;
          }
        } catch {
          unpaid += 1;
        }
      }
      sessionStorage.removeItem("card_pending_order");
      if (unpaid > 0) {
        setErr(
          closed > 0
            ? `カード決済の確認：${closed}件は閉じました。${unpaid}件は決済が見つからず開いたままです。「支払い確認」から閉じてください。`
            : "Squareに決済が見つかりませんでした。注文は開いたままです。決済できていれば「支払い確認」から閉じてください。",
        );
      }
      loadOrders();
    };

    // ホーム画面アプリから出てSafariに戻ったときは、端末の控えが無い。
    // サーバーの控えを見に行く。複数の注文が決済に出ているときは全部照合する
    // （どれが戻ってきたのかは分からないので、決済のある注文だけが閉まる）。
    const resolveOrderIds = async (): Promise<string[]> => {
      if (cardOrderId) return [cardOrderId];
      if (!params.has("data")) return [];
      try {
        const r = await fetch("/api/square/card-pending");
        const d = await r.json();
        const list: string[] = Array.isArray(d.pending) ? d.pending : d.orderId ? [d.orderId] : [];
        return list;
      } catch {
        return [];
      }
    };

    if (posError) {
      setErr(`カード決済に失敗しました（${posError}）`);
      const failedId = cardOrderId || sessionStorage.getItem("card_pending_order");
      sessionStorage.removeItem("card_pending_order");
      if (failedId) {
        fetch(`/api/square/card-pending?order_id=${encodeURIComponent(failedId)}`, { method: "DELETE" }).catch(() => {});
      }
      window.history.replaceState({}, "", "/table");
    } else if (params.has("data") || cardOrderId) {
      void resolveOrderIds().then((ids) => {
        if (!ids.length) return;
        void finishCard(ids);
      });
    }
    const iv = setInterval(loadOrders, 10000);
    // 画面に戻ってきたら取り直す。
    // ホーム画面アプリはバックグラウンドで止まるので、10秒おきの更新が動かず、
    // Squareから戻っても会計済みの注文が残って見えていた。
    const onWake = () => {
      if (document.visibilityState === "visible") loadOrders();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("pageshow", onWake);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pageshow", onWake);
    };
  }, [loadOrders, loadMenu]);

  // テーブルの注文を見つける
  const orderFor = (tableId: string) =>
    orders.find((o) => o.ticket_name === tableId);

  // テーブルタップ
  const tapTable = (tableId: string) => {
    setSelected(tableId);
    setSplitSel({});
    setCart([]);
    setErr("");
    setMsg("");
    setPayMode(false);
    setPayResult(null);
    setTendered("");
  };

  // 会計が済む・取り消すなどでカートが空に戻ったら、次の注文でもう一度聞く
  useEffect(() => {
    if (cart.length === 0) setTypeChosen(false);
  }, [cart.length]);

  const chooseType = (t: "店内" | "テイクアウト") => {
    const p = typePending;
    setOrderType(t);
    setTypeChosen(true);
    setTypePending(null);
    if (p) addToCart(p.item, p.note, true);
  };

  // カートに追加
  // typeOk: 店内かテイクアウトかを選んだ直後の呼び出し（この時点の状態はまだ古いので、聞き直さない）
  const addToCart = (item: MenuItem, tempNote?: string, typeOk = false) => {
    if (!typeOk && mode === "day" && !party && !takeout && cart.length === 0 && !typeChosen) {
      setTypePending({ item, note: tempNote });
      return;
    }
    // 選んだバリエーション（チョコ/抹茶/Hot/Ice等）に対応する価格・カタログIDを使う。
    // 以前は常に variations[0] を使っていたため、チョコ・抹茶を選んでも
    // プレーンの価格(¥400)とIDで登録されていた。
    // note は "Ice/ソイ" のように連結されることがあるので includes で判定する。
    // 名前が完全に一致するものを先に探す。「エスプレッソトニック」を選んだのに
    // 名前が含まれる「エスプレッソ」の種類で登録されてしまうのを防ぐため。
    const v =
      (tempNote ? item.variations.find((x) => x.name === tempNote) : undefined) ||
      (tempNote ? item.variations.find((x) => x.name && tempNote.includes(x.name)) : undefined) ||
      item.variations[0];
    if (!v) return;
    // Hot/Ice選択が必要
    if (HOT_ICE_ITEMS.has(item.name) && !tempNote) {
      setHotIcePending(item);
      return;
    }
    // 種類（味）の選択が必要
    if (needsVariantPick(item) && !tempNote) {
      setVariantPending(item);
      return;
    }
    const note = tempNote || undefined;
    // ソイ変更の+50円。
    // 以前はカートの表示だけ足していて、Squareには送っていなかったため
    // 実際の会計が50円安いままだった。追加料金としてSquareにも渡す。
    const isSoy = note?.includes("ソイ");
    const modifiers = isSoy ? [{ name: "ソイ変更", price: SOY_EXTRA }] : undefined;
    const price = isSoy ? v.price + SOY_EXTRA : v.price;
    setCart((prev) => {
      const exists = prev.find((c) => c.catalog_object_id === v.id && c.note === note);
      if (exists) {
        return prev.map((c) =>
          c.catalog_object_id === v.id && c.note === note ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { catalog_object_id: v.id, name: item.name, price, quantity: 1, note, modifiers }];
    });
  };

  const selectHotIce = (choice: "Hot" | "Ice") => {
    if (hotIcePending) {
      // ソイ変更可能ならソイ選択画面へ
      if (SOY_ITEMS.has(hotIcePending.name)) {
        setSoyPending({ item: hotIcePending, note: choice });
        setHotIcePending(null);
        return;
      }
      addToCart(hotIcePending, choice);
      setHotIcePending(null);
    }
  };

  const selectSoy = (isSoy: boolean) => {
    if (soyPending) {
      const note = isSoy ? `${soyPending.note}/ソイ` : soyPending.note;
      addToCart(soyPending.item, note);
      setSoyPending(null);
    }
  };

  const selectVariant = (choice: string) => {
    if (variantPending) {
      // ドリンクも選ぶセットは、続けてドリンクを選ぶ
      if (SET_WITH_DRINK.has(variantPending.name)) {
        setDrinkPending({ item: variantPending, hotsand: choice });
        setVariantPending(null);
        return;
      }
      addToCart(variantPending, choice);
      setVariantPending(null);
    }
  };

  const selectDrink = (drink: string) => {
    if (drinkPending) {
      addToCart(drinkPending.item, setNote(drinkPending.hotsand, drink));
      setDrinkPending(null);
    }
  };

  // カートから削除
  const removeFromCart = (catalogId: string, note?: string) => {
    setCart((prev) => {
      const item = prev.find((c) => c.catalog_object_id === catalogId && c.note === note);
      if (item && item.quantity > 1) {
        return prev.map((c) =>
          c.catalog_object_id === catalogId && c.note === note ? { ...c, quantity: c.quantity - 1 } : c
        );
      }
      return prev.filter((c) => !(c.catalog_object_id === catalogId && c.note === note));
    });
  };

  // 注文送信
  const submitOrder = async () => {
    if (!selected || !cart.length) return;
    setSending(true);
    setErr("");
    setMsg("");
    try {
      const existing = orderFor(selected);
      const items = cart.map((c) => ({
        catalog_object_id: c.catalog_object_id,
        quantity: c.quantity,
        note: c.note || undefined,
        name: c.name, // 消費税（店内10%/持ち帰り8%・酒類10%）の判定に使う
        modifiers: c.modifiers,
      }));

      let res;
      if (existing) {
        // 追加注文
        res = await fetch("/api/square/order", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            order_id: existing.id,
            items,
            version: existing.version,
          }),
        });
      } else {
        // 新規注文
        res = await fetch("/api/square/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ table: selected, items }),
        });
      }

      let data = await res.json();
      // 別の端末が同じ卓に先に追加していると version がずれて弾かれる。
      // 最新の注文を取り直して、1回だけやり直す。
      if (!res.ok && existing && /version/i.test(String(data.error || ""))) {
        const fresh = await fetch("/api/square/order").then((r) => r.json()).catch(() => null);
        const latest = (fresh?.orders || []).find((o: Order) => o.id === existing.id);
        if (latest) {
          res = await fetch("/api/square/order", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ order_id: latest.id, items, version: latest.version }),
          });
          data = await res.json();
        }
      }
      if (!res.ok) throw new Error(data.error || "送信失敗");

      setMsg(existing ? "追加注文を送りました" : "注文を送りました");
      setCart([]);
      await loadOrders();
      await loadStock();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSending(false);
    }
  };

  // 昼モード: カウンター注文送信 → 即会計
  const submitDayOrder = async (payMethod: "cash" | "card" | "paypay", tenderedAmt?: number) => {
    if (!cart.length) return;
    // 連打で同じ会計の注文が2つできていた（カードは片方しか閉じず、未会計が残る）
    if (submittingRef.current) return;
    submittingRef.current = true;
    setTimeout(() => { submittingRef.current = false; }, 8000);
    setSending(true);
    setErr("");
    setMsg("");
    try {
      const items = cart.map((c) => ({
        catalog_object_id: c.catalog_object_id,
        quantity: c.quantity,
        note: c.note || undefined,
        name: c.name, // 消費税（店内10%/持ち帰り8%・酒類10%）の判定に使う
        modifiers: c.modifiers,
      }));
      const total = Math.max(0, cart.reduce((s, c) => s + c.price * c.quantity, 0) - discount);
      // スタンプカードのQRの金額に使う（カードはSquareのアプリへ移るので、ここで覚えておく）
      rememberStampAmount(total);

      // 注文作成（ticket_name: "counter"）
      const orderRes = await fetch("/api/square/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table: orderType, orderType, items, discount: discount || undefined }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderData.error || "注文作成失敗");

      const orderId = orderData.order.id;

      if (payMethod === "card") {
        // カード: Square POSに飛ばす。
        // callback_urlは登録済みURLと完全一致が必要なのでクエリを付けず、注文IDは退避しておく。
        // ホーム画面アプリとSafariで入れ物が別なので、サーバーにも控える
        sessionStorage.setItem("card_pending_order", orderId);
        await fetch("/api/square/card-pending", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: orderId }),
        }).catch(() => {});
        const posData = {
          amount_money: { amount: total, currency_code: "JPY" },
          callback_url: squareCallbackUrl || `${window.location.origin}/table`,
          client_id: squareAppId,
          version: "1.3",
          notes: orderType,
          options: { supported_tender_types: ["CREDIT_CARD"] },
        };
        const encoded = encodeURIComponent(JSON.stringify(posData));
        window.location.href = `square-commerce-v1://payment/create?data=${encoded}`;
        return;
      }

      // 現金 or PayPay: APIで決済
      const payRes = await fetch("/api/square/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: orderId,
          amount: total,
          tendered: tenderedAmt || total,
          method: payMethod === "paypay" ? "paypay" : undefined,
        }),
      });
      const payData = await payRes.json();
      if (!payRes.ok) throw new Error(payData.error || "決済失敗");

      const change = payMethod === "cash" ? Math.max(0, (tenderedAmt || total) - total) : 0;
      setPayResult({ change });
      setCart([]);
      setDiscount(0);
      await loadStock();
    } catch (e: any) {
      setErr(e.message);
      // 失敗したときはすぐ押し直せるようにする
      submittingRef.current = false;
      setSending(false);
      return;
    } finally {
      // カードはSquareアプリへ切り替わるまで少し間がある。ここで押せる状態に戻すと
      // 切り替わる前に二度押しされ、同じ会計の注文が2つできる。戻ってくれば画面は読み直される
      if (payMethod !== "card") {
        submittingRef.current = false;
        setSending(false);
      } else {
        setTimeout(() => setSending(false), 8000);
      }
    }
  };

  const cartGross = cart.reduce((s, c) => s + c.price * c.quantity, 0);
  // 値引きはカウンター会計（昼・テイクアウト・パーティ）だけ。夜のテーブルは会計のときに付ける
  const counterMode = mode === "day" || takeout;
  const cartTotal = Math.max(0, cartGross - (counterMode ? discount : 0));
  // 会計。別会計で品目が選ばれていれば、その分を新しい注文に切り出してから会計する。
  // 元注文には残りの品目が残るので、続けて次の人の会計ができる。
  const settle = async (method: "cash" | "card" | "paypay", tenderedAmt?: number) => {
    const order = selected ? orders.find((o) => o.ticket_name === selected) : null;
    if (!order) return;
    // 選んだ個数だけを切り出す。全部選んでいれば普通の会計にする。
    const picked = order.items
      .map((i) => ({ item: i, qty: Math.min(splitSel[i.uid] ?? 0, i.qty) }))
      .filter((p) => p.qty > 0);
    const pickedQty = picked.reduce((s, p) => s + p.qty, 0);
    const totalQty = order.items.reduce((s, i) => s + i.qty, 0);
    const split = pickedQty > 0 && pickedQty < totalQty;
    let targetId = order.id;
    let amount = order.total;
    setPaying(true);
    setErr("");
    try {
      if (split) {
        amount = picked.reduce((sum, p) => sum + Math.round((p.item.amount / p.item.qty) * p.qty), 0);
        // 1) 選択分を新しい注文として作る
        const res = await fetch("/api/square/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            table: `${order.ticket_name}分`,
            items: picked.map((p) => ({
              catalog_object_id: p.item.catalog_object_id,
              quantity: p.qty,
              note: p.item.note,
              name: p.item.name, // 消費税の判定に使う
            })),
          }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "分割注文の作成に失敗");
        targetId = d.order.id;

        // 2) 元注文から選択分を外す。失敗したら作った注文を取り消して中断する
        const delRes = await fetch("/api/square/order", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            order_id: order.id,
            // 全部選んだ行は消し、一部だけの行は数量を減らして残す
            item_uids: picked.filter((p) => p.qty >= p.item.qty).map((p) => p.item.uid),
            keep: picked
              .filter((p) => p.qty < p.item.qty)
              .map((p) => ({ uid: p.item.uid, quantity: p.item.qty - p.qty })),
          }),
        });
        if (!delRes.ok) {
          const dd = await delRes.json().catch(() => ({}));
          await fetch("/api/square/pay", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ order_id: targetId, method: "card_close" }),
          }).catch(() => {});
          throw new Error(dd.error || "元の注文から品目を外せませんでした");
        }
      }

      rememberStampAmount(amount);
      if (method === "card") {
        if (!squareAppId) throw new Error("Square Application IDが未設定です");
        sessionStorage.setItem("card_pending_order", targetId);
        await fetch("/api/square/card-pending", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: targetId }),
        }).catch(() => {});
        const posData = {
          amount_money: { amount, currency_code: "JPY" },
          callback_url: squareCallbackUrl || `${window.location.origin}/table`,
          client_id: squareAppId,
          version: "1.3",
          notes: order.ticket_name || "",
          options: { supported_tender_types: ["CREDIT_CARD"] },
        };
        window.location.href = `square-commerce-v1://payment/create?data=${encodeURIComponent(JSON.stringify(posData))}`;
        return;
      }

      const payRes = await fetch("/api/square/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: targetId,
          amount,
          tendered: tenderedAmt || amount,
          method: method === "paypay" ? "paypay" : undefined,
        }),
      });
      const pd = await payRes.json();
      if (!payRes.ok) throw new Error(pd.error || "会計に失敗");
      setPayResult({ change: pd.payment?.change ?? (tenderedAmt || amount) - amount });
      setSplitSel({});
      setPayMode(false);
      setTendered("");
      await loadOrders();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setPaying(false);
    }
  };

  const currentOrder = selected ? orderFor(selected) : null;
  // 別会計で選ばれている品目。1つも選ばれていなければ注文全体が対象。
  const splitItems = currentOrder
    ? currentOrder.items
        .map((i) => ({ item: i, qty: Math.min(splitSel[i.uid] ?? 0, i.qty) }))
        .filter((p) => p.qty > 0)
    : [];
  const pickedQty = splitItems.reduce((s, p) => s + p.qty, 0);
  const orderQty = currentOrder ? currentOrder.items.reduce((s, i) => s + i.qty, 0) : 0;
  const isSplit = pickedQty > 0 && pickedQty < orderQty;
  const payTargetTotal = isSplit
    ? splitItems.reduce((s, p) => s + Math.round((p.item.amount / p.item.qty) * p.qty), 0)
    : currentOrder?.total ?? 0;

  return (
    <div className="tk-split">
    <div className="wrap">
      <header>
        <h1>🛎️ 注文</h1>
        <p>{party ? "🎉 パーティ 受付" : mode === "day" || takeout ? `カウンター注文（${orderType}）` : "テーブル注文"}</p>
      </header>
      <Nav />

      {/* スタンプカード。カード払いのあとや、あとから出したいときはここから */}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
        <StampIssue compact />
      </div>

      {/* 昼/夜 切替 */}
      <div className="sub-tabs" style={{ marginBottom: 12 }}>
        <button className={`sub-tab ${mode === "day" && !party ? "active" : ""}`} onClick={() => { setMode("day"); setParty(false); setTakeout(false); setOrderType("店内"); setSelected(null); setCart([]); setDiscount(0); setPayMode(false); setPaypayView(false); setPayResult(null); }}>
          ☀️ 昼（カウンター）
        </button>
        <button className={`sub-tab ${mode === "night" && !party ? "active" : ""}`} onClick={() => { setMode("night"); setParty(false); setCart([]); setDiscount(0); setPayMode(false); setPaypayView(false); setPayResult(null); }}>
          🌙 夜（テーブル）
        </button>
        <button className={`sub-tab ${party ? "active" : ""}`} onClick={() => { setMode("day"); setParty(true); setTakeout(false); setOrderType("パーティ受付"); setSelected(null); setCart([]); setDiscount(0); setPayMode(false); setPaypayView(false); setPayResult(null); }}>
          🎆 パーティ
        </button>
      </div>

      {/* 仕込み管理 */}
      {!party && (
      <div className="card" style={{ padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>🥪 仕込み在庫</span>
        </div>
        {[...STOCK_MANAGED].map((name) => {
          const count = stock[name] ?? 0;
          return (
            <div key={name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{name}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  onClick={async () => { await fetch("/api/stock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, delta: -1 }) }); loadStock(); }}
                  style={{ width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)", background: "#fff", fontSize: 18, fontWeight: 700, color: "#c0392b", cursor: "pointer" }}
                >−</button>
                <span style={{ fontSize: 22, fontWeight: 800, minWidth: 36, textAlign: "center", color: count === 0 ? "#c0392b" : "var(--ink)" }}>{count}</span>
                <button
                  onClick={async () => { await fetch("/api/stock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, delta: 1 }) }); loadStock(); }}
                  style={{ width: 32, height: 32, borderRadius: 8, border: "1px solid var(--line)", background: "#fff", fontSize: 18, fontWeight: 700, color: "var(--ok)", cursor: "pointer" }}
                >+</button>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* ===== 昼モード / 夜のテイクアウト ===== */}
      {(mode === "day" || takeout) && (
        <>
          {takeout && (
            <button
              onClick={() => { setTakeout(false); setFloor("1F"); setOrderType("店内"); setCart([]); setDiscount(0); setPayMode(false); setPaypayView(false); setPayResult(null); }}
              style={{
                width: "100%", padding: "10px 0", marginBottom: 10, borderRadius: 10,
                border: "1px solid var(--line)", background: "#fff", fontSize: 14,
                fontWeight: 700, cursor: "pointer",
              }}
            >
              ← テーブルに戻る
            </button>
          )}
          {/* 決済完了 */}
          {payResult && (
            <div className="card" style={{ textAlign: "center" }}>
              <div style={{ fontSize: 40, marginBottom: 8 }}>✅</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--ok)", marginBottom: 4 }}>会計完了</div>
              {payResult.change > 0 && (
                <div style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>お釣り: {fmt(payResult.change)}</div>
              )}
              <div style={{ marginTop: 12 }}><StampIssue /></div>
              <button className="primary" onClick={() => { setPayResult(null); setCart([]); setDiscount(0); setErr(""); setMsg(""); setPayMode(false); setTendered(""); }} style={{ marginTop: 16 }}>
                次の注文へ
              </button>
            </div>
          )}

          {!payResult && (
            <>
              {/* メニュー選択（カテゴリ別） — 夜と同じロジック */}
              {(() => {
                const validItems = menu.filter(item => {
                  const v = item.variations[0];
                  if (!v || v.price == null) return false;
                  // 参加費は普段のメニューには出さない
                  return party ? showInParty(item) : showInNormal(item);
                });
                const grouped: Record<string, MenuItem[]> = {};
                for (const item of validItems) {
                  const cat = item.category || "その他";
                  (grouped[cat] ??= []).push(item);
                }
                let cats = [
                  ...catOrder.filter(c => grouped[c]),
                  ...Object.keys(grouped).filter(c => !catOrder.includes(c)),
                ];
                // パーティ受付は参加費を先頭に出す。入口で最初に打つのがこれなので
                if (party) {
                  const fee = "🎆 パーティ参加費";
                  cats = [fee, ...cats.filter(c => c !== fee)].filter(c => grouped[c]);
                }
                if (grouped[EVENT_FEE]) cats = [EVENT_FEE, ...cats.filter(c => c !== EVENT_FEE)];

                return cats.map(cat => (
                  <div className="card" key={cat}>
                    <div className="cat-title">{cat}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {grouped[cat].map((item) => {
                        const v = item.variations[0];
                        const totalInCart = cart.filter((c) => c.catalog_object_id === v.id).reduce((s, c) => s + c.quantity, 0);
                        const hasHotIce = HOT_ICE_ITEMS.has(item.name);
                        const hasVariant = needsVariantPick(item);
                        const isStockManaged = STOCK_MANAGED.has(item.name);
                        const stockCount = isStockManaged ? (stock[item.name] ?? 0) : -1;
                        const soldOut = isStockManaged && stockCount <= 0;
                        return (
                          <button key={item.id} onClick={() => !soldOut && addToCart(item)} disabled={soldOut} style={{
                            flex: "1 1 calc(50% - 4px)", minWidth: 0, padding: "10px 8px", borderRadius: 10,
                            border: totalInCart ? "2px solid var(--accent)" : "1px solid var(--line)",
                            background: soldOut ? "#f0ede8" : totalInCart ? "var(--accent-weak)" : "var(--card)",
                            textAlign: "left", fontSize: 13, fontWeight: 600, cursor: soldOut ? "not-allowed" : "pointer", position: "relative",
                            opacity: soldOut ? 0.5 : 1,
                          }}>
                            <div style={{ marginBottom: 2 }}>
                              {item.name}
                              {hasHotIce && <span style={{ fontSize: 10, color: "var(--muted)", marginLeft: 4 }}>H/I</span>}
                              {hasVariant && <span style={{ fontSize: 10, color: "var(--muted)", marginLeft: 4 }}>味選択</span>}
                              {isStockManaged && (
                                <span style={{ fontSize: 10, marginLeft: 4, padding: "1px 5px", borderRadius: 4, fontWeight: 700, background: soldOut ? "#fde8e8" : "#e8f5e9", color: soldOut ? "#c0392b" : "var(--ok)" }}>
                                  {soldOut ? "売切" : `残${stockCount}`}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>{fmt(v.price)}</div>
                            {totalInCart > 0 && (
                              <span style={{
                                position: "absolute", top: -6, right: -6, background: "var(--accent)", color: "#fff",
                                borderRadius: "50%", width: 22, height: 22, display: "flex", alignItems: "center",
                                justifyContent: "center", fontSize: 12, fontWeight: 700,
                              }}>{totalInCart}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}

              {/* バリエーション選択 */}
              {variantPending && needsVariantPick(variantPending) && (
                <VariantPicker
                  item={variantPending}
                  stock={stock}
                  onPick={selectVariant}
                  onClose={() => setVariantPending(null)}
                />
              )}

              {/* セットのドリンク選択（ホットサンドを選んだあと） */}
              {drinkPending && (
                <VariantPicker
                  item={{
                    id: "set-drink",
                    name: `${drinkPending.item.name}（${drinkPending.hotsand}）のドリンク`,
                    category: "",
                    variations: setDrinksInSeason(offSeason, menu.map((m) => m.name)).map((n) => ({ id: `drink-${n}`, name: n, price: 0 })),
                  }}
                  stock={stock}
                  onPick={selectDrink}
                  onClose={() => setDrinkPending(null)}
                />
              )}

              {/* Hot/Ice選択 */}
              {hotIcePending && (
                <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 }} onClick={() => setHotIcePending(null)}>
                  <div className="card" style={{ width: 280, margin: 0 }} onClick={e => e.stopPropagation()}>
                    <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16, marginBottom: 12 }}>{hotIcePending.name}</div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button onClick={() => selectHotIce("Hot")} style={{ flex: 1, padding: "14px 0", borderRadius: 10, border: "2px solid #c0392b", background: "#fde8e8", color: "#c0392b", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>🔥 Hot</button>
                      <button onClick={() => selectHotIce("Ice")} style={{ flex: 1, padding: "14px 0", borderRadius: 10, border: "2px solid #2980b9", background: "#e8f4fd", color: "#2980b9", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>🧊 Ice</button>
                    </div>
                  </div>
                </div>
              )}

              {typePending && (
                <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 }} onClick={() => setTypePending(null)}>
                  <div className="card" role="dialog" aria-label="店内かテイクアウトか" style={{ width: 300, margin: 0 }} onClick={e => e.stopPropagation()}>
                    <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16, marginBottom: 4 }}>店内ですか？テイクアウトですか？</div>
                    <div style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>この注文の提供方法を選んでください</div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button onClick={() => chooseType("店内")} style={{ flex: 1, padding: "16px 0", borderRadius: 10, border: "2px solid var(--ok)", background: "#eaf6ec", color: "var(--ok)", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>🍽 店内</button>
                      <button onClick={() => chooseType("テイクアウト")} style={{ flex: 1, padding: "16px 0", borderRadius: 10, border: "2px solid #b5651d", background: "#fdf2e8", color: "#b5651d", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>🥡 テイクアウト</button>
                    </div>
                  </div>
                </div>
              )}

              {/* カート + 会計 */}
              {cart.length > 0 && (
                <div className="card" style={{ position: "sticky", bottom: 16 }}>
                  {cart.map((c) => (
                    <div key={`${c.catalog_object_id}_${c.note || ""}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", fontSize: 14 }}>
                      <span>
                        {c.name}
                        {c.note && <span style={{ fontSize: 11, marginLeft: 4, padding: "1px 6px", borderRadius: 4, background: c.note === "Hot" ? "#fde8e8" : c.note === "Ice" ? "#e8f4fd" : "#f0f0f0", color: c.note === "Hot" ? "#c0392b" : c.note === "Ice" ? "#2980b9" : "var(--ink)" }}>{c.note}</span>}
                        {" "}×{c.quantity}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span className="mono" style={{ fontWeight: 700 }}>{fmt(c.price * c.quantity)}</span>
                        <button onClick={() => removeFromCart(c.catalog_object_id, c.note)} style={{ width: 28, height: 28, borderRadius: 8, fontSize: 16, border: "1px solid var(--line)", background: "#fff", color: "#c0392b", padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
                      </div>
                    </div>
                  ))}
                  <DiscountRow
                    current={discount}
                    onAdd={(n) => setDiscount((d) => Math.min(d + n, cartGross))}
                    onClear={() => setDiscount(0)}
                  />
                  <div style={{ textAlign: "right", fontWeight: 700, fontSize: 18, marginTop: 6, paddingTop: 8, borderTop: "2px solid var(--line)" }}>
                    {discount > 0 && (
                      <span style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", marginRight: 8 }}>
                        {fmt(cartGross)} − {fmt(discount)} =
                      </span>
                    )}
                    {fmt(cartTotal)}
                  </div>
                  {err && <p className="err">{err}</p>}

                  {/* 店内 / テイクアウト（伝票名になりKDSに出る） */}
                  {!payMode && !party && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4, fontWeight: 600 }}>
                        提供方法
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        {(["店内", "テイクアウト"] as const).map((t) => (
                          <button
                            key={t}
                            onClick={() => setOrderType(t)}
                            style={{
                              flex: 1, padding: "12px 0", borderRadius: 10,
                              border: orderType === t ? "2px solid var(--ok)" : "1px solid var(--line)",
                              background: orderType === t ? "#eaf6ec" : "#fff",
                              color: orderType === t ? "var(--ok)" : "var(--ink)",
                              fontSize: 15, fontWeight: 700, cursor: "pointer",
                            }}
                          >
                            {t === "店内" ? "🍽 店内" : "🥡 テイクアウト"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* PayPay: お客さんにQRと金額を見せてから確定する */}
                  {paypayView && (
                    <CustomerView
                      method="paypay"
                      lines={cart.map((c) => ({ name: c.note ? `${c.name}（${c.note}）` : c.name, qty: c.quantity, amount: c.price * c.quantity }))}
                      discount={discount}
                      total={cartTotal}
                      onBack={() => setPaypayView(false)}
                    >
                      <button
                        disabled={sending}
                        onClick={async () => { await submitDayOrder("paypay"); setPaypayView(false); }}
                        style={{ width: "100%", padding: "16px 0", borderRadius: 12, background: "#e60020", color: "#fff", fontSize: 18, fontWeight: 800, border: "none", cursor: "pointer" }}
                      >
                        {sending ? "処理中..." : "PayPayで受け取った（会計を確定）"}
                      </button>
                    </CustomerView>
                  )}

                  {/* 現金会計モード */}
                  {payMode ? (
                    <CustomerView
                      method="cash"
                      lines={cart.map((c) => ({ name: c.note ? `${c.name}（${c.note}）` : c.name, qty: c.quantity, amount: c.price * c.quantity }))}
                      discount={discount}
                      total={cartTotal}
                      onBack={() => setPayMode(false)}
                    >
                    <div style={{ marginTop: 10 }}>
                      <label>お預かり金額</label>
                      <input type="number" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={String(cartTotal)} style={{ textAlign: "right", fontSize: 20, fontWeight: 700 }} autoFocus />
                      {tendered && Number(tendered) >= cartTotal && (
                        <div style={{ textAlign: "center", marginTop: 8, fontSize: 18, fontWeight: 700, color: "var(--accent)" }}>お釣り: {fmt(Number(tendered) - cartTotal)}</div>
                      )}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                        {[cartTotal, 500, 1000, 2000, 3000, 5000, 10000].map((amt) => (
                          <button key={amt} onClick={() => setTendered(String(amt))} style={{ flex: "1 1 calc(25% - 6px)", padding: "8px 0", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                            {amt === cartTotal ? "ぴったり" : `¥${amt.toLocaleString()}`}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                        <button className="ghost" onClick={() => setPayMode(false)} style={{ flex: 1 }}>戻る</button>
                        <button
                          disabled={sending || !tendered || Number(tendered) < cartTotal}
                          onClick={() => submitDayOrder("cash", Number(tendered))}
                          style={{ flex: 2, padding: "14px 0", borderRadius: 10, background: (!tendered || Number(tendered) < cartTotal) ? "#cbb9a8" : "var(--ok)", color: "#fff", fontSize: 16, fontWeight: 700, border: "none", cursor: "pointer" }}
                        >{sending ? "処理中..." : "現金で決済"}</button>
                      </div>
                    </div>
                    </CustomerView>
                  ) : (
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <button onClick={() => { setPayMode(true); setTendered(""); }} style={{ flex: 1, padding: "14px 0", borderRadius: 10, background: "var(--ok)", color: "#fff", fontSize: 15, fontWeight: 700, border: "none", cursor: "pointer" }}>💴 現金</button>
                      <button onClick={() => submitDayOrder("card")} disabled={!squareAppId || sending} style={{ flex: 1, padding: "14px 0", borderRadius: 10, background: "#2980b9", color: "#fff", fontSize: 15, fontWeight: 700, border: "none", cursor: "pointer" }}>💳 カード</button>
                      <button onClick={() => setPaypayView(true)} disabled={sending} style={{ flex: 1, padding: "14px 0", borderRadius: 10, background: "#e60020", color: "#fff", fontSize: 15, fontWeight: 700, border: "none", cursor: "pointer" }}>PayPay</button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ===== 夜モード ===== */}
      {mode === "night" && !takeout && (<>

      {/* 1階・2階・カウンター会計の切り替え。階には使用中の席の数も出す */}
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        {(["1F", "2F", "counter"] as const).map((f) => {
          const busy = f === "counter" ? 0 : TABLES.filter((t) => floorOf(t) === f && orderFor(t.id)).length;
          const on = floor === f;
          return (
            <button
              key={f}
              onClick={() => {
                setFloor(f);
                if (f === "counter") { setSelected(null); setCart([]); setDiscount(0); setPayMode(false); setPaypayView(false); setPayResult(null); }
              }}
              style={{
                flex: 1, padding: "10px 0", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer",
                border: on ? "2px solid var(--accent)" : "1px solid var(--line)",
                background: on ? "var(--accent-weak)" : "var(--card)", color: "var(--ink)",
                lineHeight: 1.3,
              }}
            >
              {f === "1F" ? "1階" : f === "2F" ? "2階" : "カウンター会計"}
              {busy > 0 && <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--muted)" }}>使用中 {busy}</span>}
            </button>
          );
        })}
      </div>

      {/* カウンター会計：その場で会計する。店内かテイクアウトかを先に選ぶ（税率が変わる） */}
      {floor === "counter" && (
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10, fontWeight: 600 }}>
            お店で食べますか？ 持ち帰りますか？
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            {(["店内", "テイクアウト"] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setTakeout(true); setOrderType(t); setSelected(null); setCart([]); setDiscount(0); setPayMode(false); setPaypayView(false); setPayResult(null); }}
                style={{
                  flex: 1, padding: "22px 0", borderRadius: 12,
                  border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)",
                  fontSize: 17, fontWeight: 800, cursor: "pointer",
                }}
              >
                {t === "店内" ? "🍽 店内" : "🥡 テイクアウト"}
              </button>
            ))}
          </div>
        </div>
      )}

      {floor !== "counter" && (<>
      {/* フロアマップ */}
      <div className="card" style={{ padding: 12, position: "relative", aspectRatio: "0.91", overflow: "hidden" }}>
        {floor === "2F" && (
          <>
            <div style={{ position: "absolute", left: "4%", top: "3%", width: "92%", height: "43%", border: "1px dashed var(--line)", borderRadius: 8 }} />
            <div style={{ position: "absolute", left: "40%", top: "49%", fontSize: 11, color: "var(--muted)" }}>廊下</div>
            <div style={{ position: "absolute", left: "2%", top: "52%", fontSize: 10.5, color: "var(--muted)" }}>⬇ 階段</div>
            <div style={{ position: "absolute", left: "4%", top: "56%", width: "44%", height: "40%", border: "1px dashed var(--line)", borderRadius: 8 }} />
            <div style={{ position: "absolute", left: "50%", top: "56%", width: "46%", height: "40%", border: "1px dashed var(--line)", borderRadius: 8 }} />
          </>
        )}
        {floor === "1F" && (<>
        {/* キッチン。レジはこの中の右上にある */}
        <div style={{
          position: "absolute", left: "16%", top: "84%", width: "44%", height: "14%",
          background: "#f0ede8", borderRadius: 8, fontSize: 12, color: "var(--muted)",
          border: "1px dashed var(--line)",
        }}>
          <span style={{ position: "absolute", left: 8, bottom: 6 }}>🍳 キッチン</span>
          <span style={{ position: "absolute", right: 6, top: 4, fontSize: 10.5 }}>💰 レジ</span>
        </div>

        {/* 入口 */}
        <div style={{
          position: "absolute", right: "1%", top: "60%", fontSize: 11, color: "var(--muted)",
          textAlign: "center",
        }}>
          入口 ▶
        </div>

        </>)}

        {/* テーブル */}
        {TABLES.filter((t) => floorOf(t) === floor).map((t) => {
          const order = orderFor(t.id);
          const isSelected = selected === t.id;
          const isOccupied = !!order;
          return (
            <button
              key={t.id}
              onClick={() => tapTable(t.id)}
              style={{
                position: "absolute",
                left: `${t.x}%`,
                top: `${t.y}%`,
                width: `${t.w}%`,
                height: `${t.h}%`,
                borderRadius: 10,
                border: isSelected ? "3px solid var(--accent)" : "2px solid var(--line)",
                background: isOccupied ? "var(--accent)" : "var(--card)",
                color: isOccupied ? "#fff" : "var(--ink)",
                display: "flex",
                flexDirection: t.row ? "row" : "column",
                alignItems: "center",
                justifyContent: "center",
                gap: t.row ? 6 : 0,
                cursor: "pointer",
                padding: 0,
                fontSize: t.id.length > 4 ? 13 : 14,
                fontWeight: 700,
                transition: "all 0.15s",
                boxShadow: isSelected ? "0 0 0 2px var(--accent-weak)" : "none",
              }}
            >
              {t.label}
              {isOccupied && (
                <span style={{ fontSize: 10, fontWeight: 500, marginTop: t.row ? 0 : 2 }}>
                  {fmt(order.total)}
                </span>
              )}
            </button>
          );
        })}

        {/* 畳だけラベルを残す。A/B/Cはテーブル名で分かるので出さない */}
        {floor === "1F" && (
          <div style={{ position: "absolute", left: "52%", top: "57%", fontSize: 10, color: "var(--muted)" }}>
            畳
          </div>
        )}
      </div>

      {/* 凡例 */}
      <div style={{ display: "flex", gap: 16, justifyContent: "center", fontSize: 12, color: "var(--muted)", marginBottom: 16 }}>
        <span>
          <span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 4, border: "2px solid var(--line)", background: "var(--card)", verticalAlign: "middle", marginRight: 4 }} />
          空席
        </span>
        <span>
          <span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 4, background: "var(--accent)", verticalAlign: "middle", marginRight: 4 }} />
          注文中
        </span>
      </div>

      </>)}

      {/* 選択中のテーブル */}
      {selected && (
        <>
          {/* 現在の注文 */}
          {currentOrder && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <div className="cat-title" style={{ marginBottom: 0 }}>{selected} の注文中</div>
                <div style={{ display: "flex", gap: 6 }}>
                <button
                  onClick={() => setMoveTo(moveTo === null ? "" : null)}
                  style={{
                    fontSize: 11, padding: "4px 10px", borderRadius: 6,
                    border: "1px solid var(--line)", background: "var(--card)",
                    cursor: "pointer", fontWeight: 600,
                  }}
                >
                  ↔ 席を移動・テーブルをまとめる
                </button>
                <button
                  onClick={async () => {
                    if (!currentOrder || checking) return;
                    setChecking(true); setErr("");
                    try {
                      const res = await fetch("/api/square/check-paid", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ order_id: currentOrder.id }),
                      });
                      const d = await res.json();
                      if (!res.ok) throw new Error(d.error);
                      if (d.paid === false && d.nearby?.length) {
                        // 「ない」で終わらせず、前後の決済を出して選べるようにする
                        setCands(d.nearby);
                      } else {
                        setCands(null);
                        alert(d.message);
                      }
                      if (d.closed || d.alreadyClosed) setSelected(null);
                      await loadOrders();
                    } catch (e: any) { setErr(e.message); }
                    finally { setChecking(false); }
                  }}
                  style={{
                    fontSize: 11, padding: "4px 10px", borderRadius: 6,
                    border: "1px solid var(--line)", background: "var(--card)",
                    cursor: "pointer", fontWeight: 600,
                    opacity: checking ? 0.5 : 1,
                  }}
                >
                  {checking ? "確認中…" : "🔍 会計を確認する"}
                </button>
                <button
                  onClick={async () => {
                    if (!confirm(`${selected} の注文を全てキャンセルしますか？`)) return;
                    try {
                      const res = await fetch("/api/square/order", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ order_id: currentOrder.id }),
                      });
                      const d = await res.json();
                      if (!res.ok) throw new Error(d.error);
                      setSelected(null);
                      await loadOrders();
                    } catch (e: any) { setErr(e.message); }
                  }}
                  style={{
                    fontSize: 11, padding: "4px 10px", borderRadius: 6,
                    border: "1px solid #e0b4b4", background: "#fde8e8", color: "#c0392b",
                    cursor: "pointer", fontWeight: 600,
                  }}
                >
                  全キャンセル
                </button>
                </div>
              </div>

              {/* 同額が無かったとき。前後の決済を並べて、目で見て選んでもらう */}
              {cands && (
                <div style={{ marginTop: 8, padding: 10, border: "1px solid #e0b4b4", borderRadius: 8, background: "#fff8f8" }}>
                  <div style={{ fontSize: 12, color: "#c0392b", marginBottom: 2, fontWeight: 700 }}>
                    ¥{(currentOrder?.total ?? 0).toLocaleString()} ちょうどの決済は見つかりませんでした
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 8 }}>
                    この注文の前後にあった決済です。この中に該当するものがあれば選んでください
                    （金額が違っていても閉じられます）。心当たりが無ければ、まだ会計が済んでいません。
                  </div>
                  {cands.length === 0 && (
                    <div style={{ fontSize: 12 }}>前後に決済が1件もありません。</div>
                  )}
                  {cands.map((c) => (
                    <div key={c.id} style={{
                      display: "flex", alignItems: "center", gap: 8,
                      padding: "5px 0", borderTop: "1px solid #f0dede", fontSize: 12,
                    }}>
                      <span className="mono" style={{ flex: "0 0 54px" }}>
                        {new Date(c.at).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" })}
                      </span>
                      <span style={{ flex: "0 0 72px", fontWeight: 700 }}>¥{c.amount.toLocaleString()}</span>
                      <span style={{ flex: 1, color: "var(--muted)", fontSize: 11 }}>
                        {c.method === "CARD" ? "カード" : c.method === "CASH" ? "現金" : c.method}
                        {c.usedFor && "・別の注文で使用済み"}
                      </span>
                      <button
                        disabled={!!c.usedFor || checking}
                        onClick={async () => {
                          if (!currentOrder) return;
                          if (!confirm(`¥${c.amount.toLocaleString()} の決済でこの注文を閉じます。`)) return;
                          setChecking(true); setErr("");
                          try {
                            const res = await fetch("/api/square/check-paid", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ order_id: currentOrder.id, payment_id: c.id }),
                            });
                            const d = await res.json();
                            if (!res.ok) throw new Error(d.error);
                            alert(d.message);
                            setCands(null);
                            if (d.closed) setSelected(null);
                            await loadOrders();
                          } catch (e: any) { setErr(e.message); }
                          finally { setChecking(false); }
                        }}
                        style={{
                          fontSize: 11, padding: "3px 8px", borderRadius: 6, flex: "0 0 auto",
                          border: "1px solid var(--line)", background: "var(--card)",
                          cursor: c.usedFor ? "not-allowed" : "pointer",
                          opacity: c.usedFor ? 0.4 : 1,
                        }}
                      >
                        これで閉じる
                      </button>
                    </div>
                  ))}
                  <button onClick={() => setCands(null)} style={{ fontSize: 11, marginTop: 8 }}>閉じる</button>
                </div>
              )}

              {/* 席の移動。空いているテーブルを選ぶとその席へ付け替える */}
              {moveTo !== null && (
                <div style={{ marginTop: 8, padding: 10, border: "1px solid var(--line)", borderRadius: 8 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
                    行き先の席を選んでください（{selected} → ?）<br />
                    空席なら席の移動、使用中の席を選ぶと注文をまとめます。
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {TABLES.filter((t) => t.id !== selected).map((t) => {
                      const there = orderFor(t.id);
                      return (
                        <button
                          key={t.id}
                          onClick={async () => {
                            if (!currentOrder) return;
                            if (there && !confirm(
                              `${selected} の注文を ${t.id} にまとめますか？\n` +
                              `会計は ${t.id} で1回になります。`,
                            )) return;
                            try {
                              const res = there
                                ? await fetch("/api/square/merge", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      from_order_id: currentOrder.id,
                                      to_order_id: there.id,
                                    }),
                                  })
                                : await fetch("/api/square/move", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      order_id: currentOrder.id,
                                      to: t.id,
                                    }),
                                  });
                              const d = await res.json();
                              if (!res.ok) throw new Error(d.error);
                              setMoveTo(null);
                              setSplitSel({});
                              setSelected(t.id);
                              await loadOrders();
                            } catch (e: any) { setErr(e.message); }
                          }}
                          style={{
                            fontSize: 13, fontWeight: 700, padding: "8px 14px",
                            border: there ? "1px solid #d9a441" : undefined,
                            background: there ? "#fdf4e3" : undefined,
                          }}
                        >
                          {t.id}{there ? `（まとめる ${fmt(there.total)}）` : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {currentOrder.items.map((item, i) => (
                <div key={i} className="result-row" style={{ alignItems: "center" }}>
                  {item.qty > 1 ? (
                    // 同じ品が複数あるときは「何個ぶん会計するか」を選ぶ
                    <span style={{ display: "flex", alignItems: "center", gap: 4, marginRight: 8, flexShrink: 0 }}>
                      <button
                        onClick={() => setPickQty(item.uid, pickQty(item.uid) - 1)}
                        disabled={pickQty(item.uid) <= 0}
                        style={{
                          width: 26, height: 26, borderRadius: 6, padding: 0, fontSize: 15,
                          border: "1px solid var(--line)", background: "#fff",
                          opacity: pickQty(item.uid) <= 0 ? 0.35 : 1, cursor: "pointer",
                        }}
                      >−</button>
                      <span className="mono" style={{ minWidth: 26, textAlign: "center", fontWeight: 700 }}>
                        {pickQty(item.uid)}
                      </span>
                      <button
                        onClick={() => setPickQty(item.uid, Math.min(item.qty, pickQty(item.uid) + 1))}
                        disabled={pickQty(item.uid) >= item.qty}
                        style={{
                          width: 26, height: 26, borderRadius: 6, padding: 0, fontSize: 15,
                          border: "1px solid var(--line)", background: "#fff",
                          opacity: pickQty(item.uid) >= item.qty ? 0.35 : 1, cursor: "pointer",
                        }}
                      >＋</button>
                    </span>
                  ) : (
                    <input
                      type="checkbox"
                      checked={pickQty(item.uid) > 0}
                      onChange={(e) => setPickQty(item.uid, e.target.checked ? 1 : 0)}
                      style={{ width: 20, height: 20, marginRight: 10, flexShrink: 0 }}
                    />
                  )}
                  <span style={{ flex: 1 }}>
                    {item.name}
                    {item.qty > 1 && <span style={{ color: "var(--muted)", marginLeft: 4 }}>×{item.qty}</span>}
                  </span>
                  <span className="mono" style={{ fontWeight: 700, marginRight: 8 }}>{fmt(item.amount)}</span>
                  <button
                    onClick={async () => {
                      if (!confirm(`${item.name} を削除しますか？`)) return;
                      try {
                        const res = await fetch("/api/square/order", {
                          method: "DELETE",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            order_id: currentOrder.id,
                            item_uid: item.uid,
                          }),
                        });
                        const d = await res.json();
                        if (!res.ok) throw new Error(d.error);
                        await loadOrders();
                        if (d.remaining === 0) setSelected(null);
                      } catch (e: any) { setErr(e.message); }
                    }}
                    style={{
                      width: 26, height: 26, borderRadius: 6, fontSize: 14,
                      border: "1px solid var(--line)", background: "#fff", color: "#c0392b",
                      padding: 0, display: "flex", alignItems: "center", justifyContent: "center",
                      cursor: "pointer", flexShrink: 0,
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <DiscountRow
                current={currentOrder.discount ?? 0}
                onAdd={async (n) => {
                  setErr("");
                  const r = await fetch("/api/square/order", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ order_id: currentOrder.id, discount: n }),
                  });
                  const d = await r.json().catch(() => ({}));
                  if (!r.ok) setErr(d.error || "割引を付けられませんでした");
                  else rememberFresh(currentOrder.id, d.order);
                }}
                onClear={async () => {
                  setErr("");
                  const r = await fetch("/api/square/order", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ order_id: currentOrder.id, clearDiscount: true }),
                  });
                  const d = await r.json().catch(() => ({}));
                  if (!r.ok) setErr(d.error || "割引を外せませんでした");
                  else rememberFresh(currentOrder.id, d.order);
                }}
              />
              <div style={{ textAlign: "right", fontWeight: 700, fontSize: 16, marginTop: 8, paddingTop: 8, borderTop: "2px solid var(--line)" }}>
                {(currentOrder.discount ?? 0) > 0 && (
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)", marginRight: 8 }}>
                    割引 −{fmt(currentOrder.discount ?? 0)}
                  </span>
                )}
                合計 {fmt(currentOrder.total)}
              </div>
              {pickedQty > 0 && (
                <div style={{
                  marginTop: 8, padding: "8px 10px", borderRadius: 8,
                  background: "#f4efe7", display: "flex", justifyContent: "space-between",
                  alignItems: "center", fontSize: 14, fontWeight: 700,
                }}>
                  <span>
                    別会計 {pickedQty}点
                    {!isSplit && <span style={{ color: "var(--muted)", fontWeight: 400 }}>（全部なので通常会計）</span>}
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {fmt(payTargetTotal)}
                    <button
                      onClick={() => setSplitSel({})}
                      style={{
                        border: "1px solid var(--line)", background: "#fff", borderRadius: 6,
                        fontSize: 12, padding: "4px 8px", cursor: "pointer", fontWeight: 600,
                      }}
                    >
                      選択解除
                    </button>
                  </span>
                </div>
              )}

              {/* 会計ボタン */}
              {!payMode && !payResult && (
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <button
                    onClick={() => { setPayMode(true); setTendered(""); }}
                    style={{
                      flex: 1, padding: "14px 0", borderRadius: 10,
                      background: "var(--ok)", color: "#fff", fontSize: 15, fontWeight: 700,
                      border: "none", cursor: "pointer",
                    }}
                  >
                    💴 現金
                  </button>
                  <button
                    onClick={() => settle("card")}
                    disabled={paying}
                    style={{
                      flex: 1, padding: "14px 0", borderRadius: 10,
                      background: "#2980b9", color: "#fff", fontSize: 15, fontWeight: 700,
                      border: "none", cursor: "pointer",
                    }}
                  >
                    💳 カード
                  </button>
                  <button
                    onClick={() => setPaypayView(true)}
                    disabled={paying}
                    style={{
                      flex: 1, padding: "14px 0", borderRadius: 10,
                      background: "#e60020", color: "#fff", fontSize: 15, fontWeight: 700,
                      border: "none", cursor: "pointer",
                    }}
                  >
                    PayPay
                  </button>
                </div>
              )}

              {/* PayPay: お客さんにQRと金額を見せてから確定する */}
              {paypayView && !payResult && (
                <CustomerView
                  method="paypay"
                  lines={isSplit
                        ? splitItems.map((p) => ({ name: p.item.note ? `${p.item.name}（${p.item.note}）` : p.item.name, qty: p.qty, amount: Math.round((p.item.amount / p.item.qty) * p.qty) }))
                        : (currentOrder?.items ?? []).map((i) => ({ name: i.note ? `${i.name}（${i.note}）` : i.name, qty: i.qty, amount: i.gross ?? i.amount }))}
                  discount={isSplit ? 0 : currentOrder?.discount ?? 0}
                  total={payTargetTotal}
                  onBack={() => setPaypayView(false)}
                >
                  <button
                    disabled={paying}
                    onClick={async () => { await settle("paypay"); setPaypayView(false); }}
                    style={{ width: "100%", padding: "16px 0", borderRadius: 12, background: "#e60020", color: "#fff", fontSize: 18, fontWeight: 800, border: "none", cursor: "pointer" }}
                  >
                    {paying ? "処理中..." : "PayPayで受け取った（会計を確定）"}
                  </button>
                </CustomerView>
              )}

              {/* 決済フロー */}
              {payMode && !payResult && (
                <CustomerView
                  method="cash"
                  lines={isSplit
                        ? splitItems.map((p) => ({ name: p.item.note ? `${p.item.name}（${p.item.note}）` : p.item.name, qty: p.qty, amount: Math.round((p.item.amount / p.item.qty) * p.qty) }))
                        : (currentOrder?.items ?? []).map((i) => ({ name: i.note ? `${i.name}（${i.note}）` : i.name, qty: i.qty, amount: i.gross ?? i.amount }))}
                  discount={isSplit ? 0 : currentOrder?.discount ?? 0}
                  total={payTargetTotal}
                  onBack={() => setPayMode(false)}
                >
                <div style={{ marginTop: 12, borderTop: "2px solid var(--line)", paddingTop: 12 }}>
                  <div style={{ textAlign: "center", fontSize: 24, fontWeight: 800, marginBottom: 12 }}>
                    {fmt(payTargetTotal)}
                  </div>
                  <label>お預かり金額</label>
                  <input
                    type="number"
                    value={tendered}
                    onChange={(e) => setTendered(e.target.value)}
                    placeholder={String(payTargetTotal)}
                    style={{ textAlign: "right", fontSize: 20, fontWeight: 700 }}
                    autoFocus
                  />
                  {tendered && Number(tendered) >= payTargetTotal && (
                    <div style={{ textAlign: "center", marginTop: 8, fontSize: 18, fontWeight: 700, color: "var(--accent)" }}>
                      お釣り: {fmt(Number(tendered) - payTargetTotal)}
                    </div>
                  )}
                  {tendered && Number(tendered) < payTargetTotal && (
                    <div style={{ textAlign: "center", marginTop: 8, fontSize: 13, color: "#c0392b" }}>
                      金額が不足しています
                    </div>
                  )}
                  {/* よく使う金額ボタン */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                    {[payTargetTotal, 500, 1000, 2000, 3000, 5000, 10000].map((amt) => (
                      <button
                        key={amt}
                        onClick={() => setTendered(String(amt))}
                        style={{
                          flex: "1 1 calc(25% - 6px)", padding: "8px 0", borderRadius: 8,
                          border: "1px solid var(--line)", background: "var(--card)",
                          fontSize: 13, fontWeight: 600, cursor: "pointer",
                        }}
                      >
                        {amt === payTargetTotal ? "ぴったり" : `¥${amt.toLocaleString()}`}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    <button
                      className="ghost"
                      onClick={() => setPayMode(false)}
                      style={{ flex: 1 }}
                    >
                      キャンセル
                    </button>
                    <button
                      disabled={paying || !tendered || Number(tendered) < payTargetTotal}
                      onClick={() => settle("cash", Number(tendered))}
                      style={{
                        flex: 2, padding: "14px 0", borderRadius: 10,
                        background: (!tendered || Number(tendered) < payTargetTotal) ? "#cbb9a8" : "var(--ok)",
                        color: "#fff", fontSize: 16, fontWeight: 700,
                        border: "none", cursor: "pointer",
                      }}
                    >
                      {paying ? "処理中..." : "現金で決済"}
                    </button>
                  </div>
                  {err && <p className="err">{err}</p>}
                </div>
                </CustomerView>
              )}

              {/* 決済完了 */}
              {payResult && (
                <div style={{ marginTop: 12, borderTop: "2px solid var(--line)", paddingTop: 12, textAlign: "center" }}>
                  <div style={{ fontSize: 40, marginBottom: 8 }}>✅</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "var(--ok)", marginBottom: 4 }}>
                    会計完了
                  </div>
                  {payResult.change > 0 && (
                    <div style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>
                      お釣り: {fmt(payResult.change)}
                    </div>
                  )}
                  <div style={{ marginTop: 12 }}><StampIssue /></div>
                  <button
                    className="primary"
                    onClick={() => {
                      setPayResult(null);
                      setSelected(null);
                      setCart([]);
                    }}
                    style={{ marginTop: 16 }}
                  >
                    閉じる
                  </button>
                </div>
              )}
            </div>
          )}

          {/* メニュー選択（カテゴリ別） */}
          {(() => {
            // 大分類はSquareのカテゴリをそのまま使う。
            // 並び順はメニュー編集画面で決めたもの（catOrder）。
            const validItems = menu.filter(item => {
              const v = item.variations[0];
              // 参加費はパーティモード専用なので、テーブル注文には出さない
              return v && v.price != null && showInNormal(item);
            });

            const grouped: Record<string, MenuItem[]> = {};
            for (const item of validItems) {
              const cat = item.category || "その他";
              (grouped[cat] ??= []).push(item);
            }
            let cats = [
              ...catOrder.filter(c => grouped[c]),
              ...Object.keys(grouped).filter(c => !catOrder.includes(c)),
            ];
            if (grouped[EVENT_FEE]) cats = [EVENT_FEE, ...cats.filter(c => c !== EVENT_FEE)];

            return cats.map(cat => (
              <div className="card" key={cat}>
                <div className="cat-title">
                  {cat}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {grouped[cat].map((item) => {
                    const v = item.variations[0];
                    const totalInCart = cart.filter((c) => c.catalog_object_id === v.id).reduce((s, c) => s + c.quantity, 0);
                    const hasHotIce = HOT_ICE_ITEMS.has(item.name);
                    const hasVariant = needsVariantPick(item);
                    const isStockManaged = STOCK_MANAGED.has(item.name);
                    const stockCount = isStockManaged ? (stock[item.name] ?? 0) : -1;
                    const soldOut = isStockManaged && stockCount <= 0;
                    return (
                      <button
                        key={item.id}
                        onClick={() => !soldOut && addToCart(item)}
                        disabled={soldOut}
                        style={{
                          flex: "1 1 calc(50% - 4px)",
                          minWidth: 0,
                          padding: "10px 8px",
                          borderRadius: 10,
                          border: totalInCart ? "2px solid var(--accent)" : "1px solid var(--line)",
                          background: soldOut ? "#f0ede8" : totalInCart ? "var(--accent-weak)" : "var(--card)",
                          textAlign: "left",
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: soldOut ? "not-allowed" : "pointer",
                          position: "relative",
                          opacity: soldOut ? 0.5 : 1,
                        }}
                      >
                        <div style={{ marginBottom: 2 }}>
                          {item.name}
                          {hasHotIce && <span style={{ fontSize: 10, color: "var(--muted)", marginLeft: 4 }}>H/I</span>}
                          {hasVariant && <span style={{ fontSize: 10, color: "var(--muted)", marginLeft: 4 }}>味選択</span>}
                          {isStockManaged && (
                            <span style={{ fontSize: 10, marginLeft: 4, padding: "1px 5px", borderRadius: 4, fontWeight: 700, background: soldOut ? "#fde8e8" : "#e8f5e9", color: soldOut ? "#c0392b" : "var(--ok)" }}>
                              {soldOut ? "売切" : `残${stockCount}`}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>{fmt(v.price)}</div>
                        {totalInCart > 0 && (
                          <span style={{
                            position: "absolute", top: -6, right: -6,
                            background: "var(--accent)", color: "#fff",
                            borderRadius: "50%", width: 22, height: 22,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 12, fontWeight: 700,
                          }}>
                            {totalInCart}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ));
          })()}

          {/* バリエーション選択 */}
          {variantPending && needsVariantPick(variantPending) && (
            <VariantPicker
              item={variantPending}
              stock={stock}
              onPick={selectVariant}
              onClose={() => setVariantPending(null)}
            />
          )}

          {/* セットのドリンク選択（ホットサンドを選んだあと） */}
          {drinkPending && (
            <VariantPicker
              item={{
                id: "set-drink",
                name: `${drinkPending.item.name}（${drinkPending.hotsand}）のドリンク`,
                category: "",
                variations: setDrinksInSeason(offSeason, menu.map((m) => m.name)).map((n) => ({ id: `drink-${n}`, name: n, price: 0 })),
              }}
              stock={stock}
              onPick={selectDrink}
              onClose={() => setDrinkPending(null)}
            />
          )}

          {/* Hot/Ice選択 */}
          {hotIcePending && (
            <div style={{
              position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
              display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100,
            }} onClick={() => setHotIcePending(null)}>
              <div className="card" style={{ width: 280, margin: 0 }} onClick={e => e.stopPropagation()}>
                <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16, marginBottom: 12 }}>
                  {hotIcePending.name}
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    onClick={() => selectHotIce("Hot")}
                    style={{
                      flex: 1, padding: "14px 0", borderRadius: 10,
                      border: "2px solid #c0392b", background: "#fde8e8",
                      color: "#c0392b", fontSize: 16, fontWeight: 700, cursor: "pointer",
                    }}
                  >
                    🔥 Hot
                  </button>
                  <button
                    onClick={() => selectHotIce("Ice")}
                    style={{
                      flex: 1, padding: "14px 0", borderRadius: 10,
                      border: "2px solid #2980b9", background: "#e8f4fd",
                      color: "#2980b9", fontSize: 16, fontWeight: 700, cursor: "pointer",
                    }}
                  >
                    🧊 Ice
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* カート */}
          {cart.length > 0 && (
            <div className="card" style={{ position: "sticky", bottom: 16 }}>
              {cart.map((c, idx) => (
                <div key={`${c.catalog_object_id}_${c.note || ""}`} style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "6px 0", fontSize: 14,
                }}>
                  <span>
                    {c.name}
                    {c.note && <span style={{
                      fontSize: 11, marginLeft: 4, padding: "1px 6px", borderRadius: 4,
                      background: c.note === "Hot" ? "#fde8e8" : "#e8f4fd",
                      color: c.note === "Hot" ? "#c0392b" : "#2980b9",
                    }}>{c.note}</span>}
                    {" "}×{c.quantity}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="mono" style={{ fontWeight: 700 }}>{fmt(c.price * c.quantity)}</span>
                    <button
                      onClick={() => removeFromCart(c.catalog_object_id, c.note)}
                      style={{
                        width: 28, height: 28, borderRadius: 8, fontSize: 16,
                        border: "1px solid var(--line)", background: "#fff", color: "#c0392b",
                        padding: 0, display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      −
                    </button>
                  </div>
                </div>
              ))}
              <div style={{ textAlign: "right", fontWeight: 700, fontSize: 16, marginTop: 6, paddingTop: 8, borderTop: "2px solid var(--line)" }}>
                {fmt(cartTotal)}
              </div>
              {err && <p className="err">{err}</p>}
              {msg && <p className="saved">{msg}</p>}
              <button
                className="primary"
                onClick={submitOrder}
                disabled={sending}
                style={{ marginTop: 10 }}
              >
                {sending ? (
                  <><span className="spinner" />送信中...</>
                ) : currentOrder ? (
                  `追加注文を送る（${fmt(cartTotal)}）`
                ) : (
                  `注文を送る（${fmt(cartTotal)}）`
                )}
              </button>
            </div>
          )}

          {/* 閉じるボタン */}
          <button
            className="ghost"
            onClick={() => { setSelected(null); setCart([]); setErr(""); setMsg(""); }}
            style={{ width: "100%", textAlign: "center", marginBottom: 24 }}
          >
            テーブル選択に戻る
          </button>
        </>
      )}

      </>)}

      {/* ソイ変更選択（昼夜共通） */}
      {soyPending && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 }} onClick={() => setSoyPending(null)}>
          <div className="card" style={{ width: 280, margin: 0 }} onClick={e => e.stopPropagation()}>
            <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16, marginBottom: 4 }}>{soyPending.item.name}</div>
            <div style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>{soyPending.note}</div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => selectSoy(false)} style={{ flex: 1, padding: "14px 0", borderRadius: 10, border: "2px solid var(--line)", background: "var(--card)", color: "var(--ink)", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
                🥛 通常
              </button>
              <button onClick={() => selectSoy(true)} style={{ flex: 1, padding: "14px 0", borderRadius: 10, border: "2px solid #8BC34A", background: "#F1F8E9", color: "#558B2F", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
                🌱 ソイ +¥50
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    <KdsSide />
    </div>
  );
}


/**
 * 割引の行。「−50」「−100」を押すたびに値引きが足される。「金額」で任意の額。
 * Squareはマイナス価格の商品を受け付けないので、商品ではなく注文全体の値引きとして付く。
 */
// 注文画面の右に出すキッチンの一覧。スマホは幅が足りないので出さない（今までどおり「🍳 キッチン」から開く）。
// 出していないときに裏で6秒ごとの読み込みが走らないよう、CSSで隠すのではなく部品ごと外す。
function KdsSide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 700px)");
    const f = () => setWide(q.matches);
    f();
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  if (!wide) return null;
  return (
    <aside className="tk-kds" aria-label="キッチン">
      <KdsPanel embedded />
    </aside>
  );
}

/**
 * 種類（味・セットのホットサンド・セットドリンクなど）を選ぶ画面。
 * 種類が多いと縦1列では画面からはみ出すので、7つ以上は2列にしてスクロールできるようにする。
 * 仕込み在庫が0のホットサンドは選べない（セットの中身として選ぶ場合も含む）。
 */
function VariantPicker({
  item,
  stock,
  onPick,
  onClose,
}: {
  item: MenuItem;
  stock: Record<string, number>;
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const many = item.variations.length > 6;
  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 12,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: many ? 380 : 300, maxWidth: "100%", maxHeight: "85vh", overflowY: "auto", margin: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ textAlign: "center", fontWeight: 700, fontSize: 16, marginBottom: 12 }}>{item.name}</div>
        <div style={{ display: "grid", gridTemplateColumns: many ? "1fr 1fr" : "1fr", gap: 8 }}>
          {item.variations.map((v) => {
            const st = variantStyle(v.name);
            const soldOut = STOCK_MANAGED.has(v.name) && (stock[v.name] ?? 0) <= 0;
            return (
              <button
                key={v.id}
                onClick={() => !soldOut && onPick(v.name)}
                disabled={soldOut}
                style={{
                  padding: many ? "10px 4px" : "12px 0", borderRadius: 10,
                  border: `2px solid ${st.color}`, background: st.bg, color: st.color,
                  fontSize: many ? 13 : 15, fontWeight: 700,
                  cursor: soldOut ? "not-allowed" : "pointer", opacity: soldOut ? 0.4 : 1,
                }}
              >
                {v.name}
                {soldOut ? (
                  <span style={{ fontSize: 11, marginLeft: 6 }}>売り切れ</span>
                ) : (
                  v.price != null && !many && (
                    <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 6 }}>¥{v.price.toLocaleString()}</span>
                  )
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function DiscountRow({
  current,
  onAdd,
  onClear,
}: {
  current: number;
  onAdd: (yen: number) => void | Promise<void>;
  onClear: () => void | Promise<void>;
}) {
  const btn = {
    padding: "6px 10px", borderRadius: 8, border: "1px solid #c9a227",
    background: "#fffaf0", color: "#8a6d00", fontSize: 13, fontWeight: 700, cursor: "pointer",
  } as const;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)" }}>🏷 割引</span>
      <button style={btn} onClick={() => onAdd(50)}>−50</button>
      <button style={btn} onClick={() => onAdd(100)}>−100</button>
      <button
        style={btn}
        onClick={() => {
          const v = prompt("値引きする金額（円）");
          const n = Math.round(Number(v));
          if (v && Number.isFinite(n) && n > 0) onAdd(n);
        }}
      >
        金額
      </button>
      {current > 0 && (
        <>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#c0392b" }}>−¥{current.toLocaleString()}</span>
          <button
            style={{ ...btn, border: "1px solid var(--line)", background: "#fff", color: "var(--muted)" }}
            onClick={() => onClear()}
          >
            取消
          </button>
        </>
      )}
    </div>
  );
}


/**
 * お客さんに見せる会計画面。明細と合計を大きく出す。
 * PayPayのときは店舗のQRコード（public/paypay-qr.png）も出す。
 * 下半分（children）はスタッフが操作する部分（お預かり金額・確定ボタン）。
 */
function CustomerView({
  method,
  lines,
  discount = 0,
  total,
  onBack,
  children,
}: {
  method: "cash" | "paypay";
  lines: { name: string; qty: number; amount: number }[];
  discount?: number;
  total: number;
  onBack: () => void;
  children?: React.ReactNode;
}) {
  const [qrOk, setQrOk] = useState(true);
  const yen = (n: number) => `¥${n.toLocaleString()}`;
  // カートの枠（position: sticky）の中に置くと重なり順がその枠に閉じ込められ、
  // 味選びの小窓などが上に重なる。ページ直下に出して必ず最前面にする
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 1000, background: "#fffdf8",
        overflowY: "auto", WebkitOverflowScrolling: "touch",
      }}
    >
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "20px 18px 32px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: method === "paypay" ? "#e60020" : "var(--ok)" }}>
            {method === "paypay" ? "PayPay でお支払い" : "💴 現金でお支払い"}
          </div>
          <button
            onClick={onBack}
            style={{ padding: "8px 14px", borderRadius: 10, border: "1px solid var(--line)", background: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}
          >
            ← 戻る
          </button>
        </div>

        {/* 明細 */}
        <div style={{ marginTop: 14, borderTop: "2px solid var(--ink)" }}>
          {lines.map((l, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid #eee", fontSize: 19 }}>
              <span style={{ fontWeight: 600 }}>
                {l.name}
                {l.qty > 1 && <span style={{ color: "var(--muted)", fontWeight: 500 }}> ×{l.qty}</span>}
              </span>
              <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{yen(l.amount)}</span>
            </div>
          ))}
          {discount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid #eee", fontSize: 19, color: "#c0392b" }}>
              <span style={{ fontWeight: 600 }}>割引</span>
              <span style={{ fontWeight: 700 }}>−{yen(discount)}</span>
            </div>
          )}
        </div>

        {/* 合計 */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 14 }}>
          <span style={{ fontSize: 20, fontWeight: 700 }}>合計</span>
          <span style={{ fontSize: 60, fontWeight: 800, letterSpacing: -1, lineHeight: 1 }}>{yen(total)}</span>
        </div>
        <div style={{ textAlign: "right", fontSize: 12, color: "var(--muted)", marginTop: 4 }}>（税込）</div>

        {/* PayPayのQR */}
        {method === "paypay" && (
          <div style={{ textAlign: "center", marginTop: 18 }}>
            {qrOk ? (
              <img
                src="/paypay-qr.png"
                alt="PayPay QRコード"
                onError={() => setQrOk(false)}
                style={{ width: "min(78vw, 320px)", height: "auto", border: "1px solid #eee", borderRadius: 12, background: "#fff" }}
              />
            ) : (
              <div style={{ padding: 20, borderRadius: 12, background: "#fde8e8", color: "#c0392b", fontSize: 14, fontWeight: 700 }}>
                PayPayのQRコード画像が未登録です（public/paypay-qr.png）
              </div>
            )}
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 10 }}>
              PayPayアプリで読み取り、<span style={{ color: "#e60020" }}>{yen(total)}</span> を入力してください
            </div>
          </div>
        )}

        {/* スタッフの操作 */}
        <div style={{ marginTop: 22 }}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
