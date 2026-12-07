/**
 * 存档签名保管（第 9 步，前端最小接线）。
 *
 * 服务端每次保存成功后返回当次签发的签名（HMAC-SHA256，见 shared/save-signing.ts），
 * 前端把它存在 localStorage，下次保存时随请求出示；服务端用它验“上一次
 * 服务端签发的状态”，验不过（400）则提示重新登录后同步。
 * 签名本身不是密钥（只是服务端签发的状态摘要），存在本地无保密要求；
 * 密钥只在服务端环境变量里，绝不下发给前端。
 */

const SAVE_SIGNATURE_KEY = "qingyun_wendao_lu_save_signature_v1";

export function getStoredSaveSignature(): string | null {
  try {
    return window.localStorage.getItem(SAVE_SIGNATURE_KEY);
  } catch {
    return null;
  }
}

export function storeSaveSignature(signature: string | null | undefined): void {
  try {
    if (typeof signature === "string" && signature.length > 0) {
      window.localStorage.setItem(SAVE_SIGNATURE_KEY, signature);
    } else {
      window.localStorage.removeItem(SAVE_SIGNATURE_KEY);
    }
  } catch {
    // 本地存储不可用时静默：下次保存走服务端的一次性迁移宽容。
  }
}

export function clearStoredSaveSignature(): void {
  try {
    window.localStorage.removeItem(SAVE_SIGNATURE_KEY);
  } catch {
    // ignore
  }
}
