// 暗い画面から結果の画面へ移るときの「幕」。移る側が下ろし、結果の側が開く。
let pending = false;

export function dropCurtain(): void {
  pending = true;
}
export function isCurtainPending(): boolean {
  return pending;
}
export function clearCurtain(): void {
  pending = false;
}
