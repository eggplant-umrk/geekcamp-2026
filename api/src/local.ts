// 手元とテストだけ。デプロイしない。
// X-Debug-User-Id で利用者を切り替えられる app。本番の入り口は index.ts（ヘッダーを見ない）。
import { buildApp } from "./index";

export default buildApp({ allowDebugUser: true });
