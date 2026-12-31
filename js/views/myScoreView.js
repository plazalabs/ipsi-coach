/**
 * 내 성적 (#my) — Commit 2에서 본 구현 예정 (초기 연결)
 */
import { renderV2FooterStrip } from "./v2Shell.js";
export function renderMyScoreView() {
  return `<section class="v2-view" id="v2-my-root" aria-label="내 성적"><div class="v2-stub-body"><p>내 성적 화면 준비 중</p></div>${renderV2FooterStrip()}</section>`;
}
export function mountMyScoreView() {}
