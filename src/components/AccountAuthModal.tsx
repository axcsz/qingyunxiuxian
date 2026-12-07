import React, { useState } from "react";
import { REALM_STAGES } from "../data/cultivationData";
import { AccountSession, PlayerState, ThemeMode } from "../types/game";
import { storeSaveSignature } from "../utils/saveSignature";
import {
  LogIn,
  LogOut,
  Moon,
  Sun,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";

interface AccountAuthModalProps {
  session: AccountSession | null;
  currentState: PlayerState | null;
  embedded?: boolean;
  theme?: ThemeMode;
  sessionNotice?: string | null;
  onToggleTheme?: () => void;
  onAuthSuccess: (
    session: AccountSession,
    remoteState: PlayerState | null,
    mode: "login" | "register"
  ) => string;
  onLogout: () => Promise<void>;
  onClose?: () => void;
}

export const AccountAuthModal: React.FC<AccountAuthModalProps> = ({
  session,
  currentState,
  embedded = false,
  theme = "light",
  sessionNotice = null,
  onToggleTheme,
  onAuthSuccess,
  onLogout,
  onClose,
}) => {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!/^[a-zA-Z0-9_\u4e00-\u9fa5-]{3,24}$/.test(cleanUser)) {
      setIsError(true);
      setMessage("账号须为 3-24 位中文、字母、数字、下划线或短横线。");
      return;
    }
    if (password.length < 6 || password.length > 64) {
      setIsError(true);
      setMessage("密码长度须在 6 至 64 位之间。");
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      setIsError(true);
      setMessage("两次输入的密码不一致，请重新核对。");
      return;
    }

    setBusy(true);
    setMessage(null);
    setIsError(false);

    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const realmInfo = currentState
        ? REALM_STAGES[currentState.realmIndex] ?? REALM_STAGES[0]
        : null;
      const bodyPayload =
        mode === "register" && currentState
          ? {
              username: cleanUser,
              password,
              initialState: currentState,
              realmName: realmInfo ? `${realmInfo.major}${realmInfo.minor}` : "",
            }
          : { username: cleanUser, password };

      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await resp.json()) as {
        error?: string;
        token?: string;
        username?: string;
        hasSave?: boolean;
        updatedAt?: number;
        expiresAt?: number;
        state?: PlayerState | null;
        signature?: string | null;
      };

      if (!resp.ok || !data.token || !data.username) {
        setIsError(true);
        setMessage(data.error || "操作失败，请稍后重试。");
        return;
      }

      // 第 9 步存档签名：登录/注册成功时服务端随响应签发当次签名，
      // 前端保管并在下次保存时出示（见 src/utils/saveSignature.ts）。
      storeSaveSignature(data.signature ?? null);

      const nextSession: AccountSession = {
        username: data.username,
        token: data.token,
        lastSyncedAt: data.hasSave ? data.updatedAt ?? Date.now() : null,
        expiresAt: data.expiresAt ?? Date.now() + 24 * 60 * 60 * 1000,
      };
      const summary = onAuthSuccess(nextSession, data.state ?? null, mode);
      setIsError(false);
      setMessage(summary);
      setPassword("");
      setConfirmPassword("");
    } catch {
      setIsError(true);
      setMessage("云端玉简暂未连通，请稍后重试。");
    } finally {
      setBusy(false);
    }
  };

  const cardBody = (
    <div className="w-full max-w-md bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-lg overflow-hidden shadow-xl">
      <div className="px-5 py-4 border-b border-stone-900/10 dark:border-stone-100/10 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-calligraphy text-2xl">
            {embedded ? "入山验牒 · 道友登录" : "道友玉简 · 云端账号"}
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            登录个人仙牒账号后方可开局修行，存档专属存入 D1 与 KV
          </p>
        </div>
        {!embedded && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 rounded-md"
            aria-label="关闭账号弹窗"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-5 space-y-5">
        {!session && !message && sessionNotice && (
          <div className="px-3.5 py-2.5 text-xs rounded-md border bg-[#A32C24]/10 border-[#A32C24]/30 text-[#A32C24] dark:text-[#E06C5E]">
            {sessionNotice}
          </div>
        )}

        {message && (
          <div
            className={`px-3.5 py-2.5 text-xs rounded-md border ${
              isError
                ? "bg-[#A32C24]/10 border-[#A32C24]/30 text-[#A32C24] dark:text-[#E06C5E]"
                : "bg-[#2D5A4C]/10 border-[#2D5A4C]/30 text-[#2D5A4C] dark:text-[#6EC2A3]"
            }`}
          >
            {message}
          </div>
        )}

        {session ? (
          <div className="space-y-4">
            <div className="p-4 bg-[#EFEAE0]/70 dark:bg-[#111214]/70 border border-stone-900/10 dark:border-stone-100/10 rounded-md space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-[#2D5A4C] dark:text-[#6EC2A3]">
                  <UserCheck className="w-4 h-4" />
                  当前账号：{session.username}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 font-num">
                {session.lastSyncedAt
                  ? `已开启自动同步 · 最近保存：${new Date(session.lastSyncedAt).toLocaleString()}`
                  : "已开启云端自动同步（D1 与 KV），进度将自动保存"}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                超过 1 天未登录将自动退出账户；登录期间活动自动顺延 1 天有效期。
              </p>
            </div>

            <div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex items-center justify-between gap-3">
              <span className="text-xs text-stone-500 dark:text-stone-400">
                角色进度全自动实时同步至云端
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await onLogout();
                  setMessage("已退出当前账号，请重新登录。");
                  setIsError(false);
                  setBusy(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-stone-600 dark:text-stone-300 hover:text-[#A32C24] dark:hover:text-[#E06C5E]"
              >
                <LogOut className="w-3.5 h-3.5" />
                退出登录
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-center gap-1 p-1 bg-[#EFEAE0] dark:bg-[#111214] rounded-md border border-stone-900/10 dark:border-stone-100/10">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setMessage(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-sm transition-colors ${
                  mode === "login"
                    ? "bg-[#FAF7F0] dark:bg-[#191B1E] text-stone-900 dark:text-stone-100 shadow-xs"
                    : "text-stone-600 dark:text-stone-400"
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                账号登录
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setMessage(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-sm transition-colors ${
                  mode === "register"
                    ? "bg-[#FAF7F0] dark:bg-[#191B1E] text-stone-900 dark:text-stone-100 shadow-xs"
                    : "text-stone-600 dark:text-stone-400"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                注册新账号
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs text-stone-600 dark:text-stone-400 mb-1"
                >
                  账号名（3-24 位中文/字母/数字）
                </label>
                <input
                  id="auth-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  maxLength={24}
                  autoComplete="username"
                  placeholder="如 qingmo_01 或 清墨道长"
                  className="w-full px-3.5 py-2 min-h-[40px] text-xs bg-transparent border border-stone-900/20 dark:border-stone-100/20 rounded-md focus:outline-none focus:border-[#A32C24] dark:focus:border-[#C84B3C]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs text-stone-600 dark:text-stone-400 mb-1"
                >
                  账号密码（至少 6 位）
                </label>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={64}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  placeholder="请输入密码"
                  className="w-full px-3.5 py-2 min-h-[40px] text-xs bg-transparent border border-stone-900/20 dark:border-stone-100/20 rounded-md focus:outline-none focus:border-[#A32C24] dark:focus:border-[#C84B3C]"
                />
              </div>

              {mode === "register" && (
                <div>
                  <label
                    htmlFor="auth-password-confirm"
                    className="block text-xs text-stone-600 dark:text-stone-400 mb-1"
                  >
                    确认密码
                  </label>
                  <input
                    id="auth-password-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    maxLength={64}
                    autoComplete="new-password"
                    placeholder="请再次输入密码"
                    className="w-full px-3.5 py-2 min-h-[40px] text-xs bg-transparent border border-stone-900/20 dark:border-stone-100/20 rounded-md focus:outline-none focus:border-[#A32C24] dark:focus:border-[#C84B3C]"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 min-h-[42px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 disabled:opacity-45"
            >
              {busy
                ? "玉简验证中…"
                : mode === "login"
                  ? "登录并进入仙途"
                  : "注册账号并踏入仙途"}
            </button>
          </form>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div className="min-h-screen flex flex-col justify-between px-4 sm:px-6 py-6 md:px-12 lg:px-16 max-w-5xl mx-auto">
        <header className="flex items-center justify-between gap-4 pb-5 border-b border-stone-900/10 dark:border-stone-100/10">
          <span className="font-calligraphy text-2xl tracking-wider whitespace-nowrap shrink-0">
            青云问道录
          </span>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === "light" ? "玄墨夜色" : "素笺宣纸"}
            </button>
          )}
        </header>

        <main className="my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <div className="ink-seal inline-block px-3 py-1 text-xs font-calligraphy text-[#A32C24] dark:text-[#E06C5E] tracking-widest">
              云端仙牒 · D1 与 KV 专属存档
            </div>
            <h1 className="font-calligraphy text-4xl sm:text-5xl tracking-wide leading-tight text-balance">
              一纸素笺问长生，半砚浓墨入太虚
            </h1>
            <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400 max-w-md">
              十境五十二重修行境界、人妖魔三族六流派、百草丹炉炼丹、护道法装锻造与五大上古遗址勘探。请先注册或登录个人账号，你的每一重境缘皆独立封存于云端。
            </p>
          </div>
          <div className="lg:col-span-6 flex justify-center lg:justify-end">{cardBody}</div>
        </main>

        <footer className="pt-4 border-t border-stone-900/10 dark:border-stone-100/10 text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-between gap-2">
          <span>账号密码验证 · 自动同步云端（超过1天未登录自动退出）</span>
          <span>素笺 / 玄墨双境切换</span>
        </footer>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      {cardBody}
    </div>
  );
};
