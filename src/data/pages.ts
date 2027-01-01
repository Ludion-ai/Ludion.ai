import type { MadeSlug } from '../made';

/**
 * 画面の形（worker/ssr.ts が決める）。
 * - soon：準備中のページ
 * - inside：中の画面（入口、ハブ、作る、商品）
 */
export type SiteView = 'soon' | 'inside';

/**
 * Worker が HTML に埋め込むページのデータ（worker/pages.ts）。ブラウザで取り直さない。
 * 人によって変わる情報は入れない。
 */
export type PageData =
  /** ログインの画面。使える手段はサイトの設定で決まる（Google とパスキーは workers.dev で使えない）。signupOpen は、新しい登録が開いているか */
  | { kind: 'login'; methods: { google: boolean; passkey: boolean }; signupOpen: boolean }
  /** handle を選ぶ画面。パスキーで新しく始められるか */
  | { kind: 'signup'; methods: { passkey: boolean } }
  /** 棚に並んでいる商品。空のこともある */
  | { kind: 'products'; products: Product[] }
  /** 入口。棚の先頭の商品（3つまで。なければ空） */
  | { kind: 'landing'; products: Product[] }
  /** ログインした人の場所（ハブ）。HTML は人によって変えない（棚は並べない） */
  | { kind: 'hub' }
  /** 頼んだ物の一覧と1件。本人だけの画面。HTML には、だれの物も入れない */
  | { kind: 'requests' }
  | { kind: 'request' }
  /** 作られた物の一覧と1件。中身は src/made.ts */
  | { kind: 'made' }
  | { kind: 'made-item'; slug: MadeSlug }
  | { kind: 'product'; product: Product }
  /** 運営の画面（/admin）。今のサイトの形（wrangler.jsonc の SITE_MODE） */
  | { kind: 'ops'; mode: 'soon' | 'live'; counts: { wants: number; listed: number; drafts: number } }
  | { kind: 'not-found' };

/** 棚に並んでいる商品（その言語で見せる形。worker/products.ts）。値段は目安で、注文の仕組みはない。 */
export interface Product {
  id: string;
  name: string;
  tagline: string | null;
  body: string | null;
  price_yen: number | null;
}

/** 運営が出し入れする商品（下書きも含む。両方の言語の文）。 */
export interface ProductDraft {
  id: string;
  name: string;
  tagline: string | null;
  body: string | null;
  price_yen: number | null;
  name_en: string | null;
  tagline_en: string | null;
  body_en: string | null;
  status: 'draft' | 'listed';
  sort: number;
}
