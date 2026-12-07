import React, { useState} from "react";
import { CULTIVATION_PATHS} from "../data/cultivationData";
import { AccountSession, CultivationPathId, PlayerState, ThemeMode} from "../types/game";
import { LogIn, LogOut, Moon, RefreshCw, RotateCcw, Sun, UserCheck, Volume2, VolumeX} from "lucide-react";

interface SettingsPanelProps {
state: PlayerState;
session: AccountSession | null;
sessionNotice?: string | null;
theme: ThemeMode;
soundEnabled: boolean;
onToggleTheme: () => void;
onToggleSound: () => void;
onRerollSpiritRoot: () => string;
onSwitchPath: (pathId: CultivationPathId) => string;
onResetGame: () => void;
onLogout: () => Promise<void>;
onOpenAccountModal: () => void;
}

// 设置页：账号管理 + 洗髓池重抽灵根 + 道途转修（原在丹器行囊的储物袋底部，现统一收归此处）。
export const SettingsPanel: React.FC<SettingsPanelProps> = ({
state,
session,
sessionNotice = null,
theme,
soundEnabled,
onToggleTheme,
onToggleSound,
onRerollSpiritRoot,
onSwitchPath,
onResetGame,
onLogout,
onOpenAccountModal,
}) => {
const [notice, setNotice] = useState<string | null>(null);
const [confirmReset, setConfirmReset] = useState(false);
const [logoutBusy, setLogoutBusy] = useState(false);
const [logoutMessage, setLogoutMessage] = useState<string | null>(null);

return (
<div className="space-y-6">
{notice && (
<div className="px-4 py-3 text-xs bg-[#EFEAE0] dark:bg-[#191B1E] border border-stone-900/15 dark:border-stone-100/15 rounded-md">
{notice}
</div>
)}

{/* Account Management */}
<div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-4">
<div className="flex items-center justify-between border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
<h3 className="text-sm font-semibold">账号管理</h3>
<span className="text-xs text-stone-500 dark:text-stone-400">云端仙牒 · 专属存档</span>
</div>

{!session && sessionNotice && (
<div className="px-3.5 py-2.5 text-xs rounded-md border bg-[#A32C24]/10 border-[#A32C24]/30 text-[#A32C24] dark:text-[#E06C5E]">
{sessionNotice}
</div>
)}

{logoutMessage && (
<div className="px-3.5 py-2.5 text-xs rounded-md border bg-[#2D5A4C]/10 border-[#2D5A4C]/30 text-[#2D5A4C] dark:text-[#6EC2A3]">
{logoutMessage}
</div>
)}

{session? (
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
: "已开启云端自动同步，进度将自动保存"}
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
disabled={logoutBusy}
onClick={async () => {
setLogoutBusy(true);
await onLogout();
setLogoutMessage("已退出当前账号，请重新登录。");
setLogoutBusy(false);
}}
className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-stone-600 dark:text-stone-300 hover:text-[#A32C24] dark:hover:text-[#E06C5E] disabled:opacity-45"
>
<LogOut className="w-3.5 h-3.5" />
退出登录
</button>
</div>
</div>
): (
<div className="flex flex-wrap items-center justify-between gap-3">
<p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
尚未登录账号。登录后方可开局修行，存档专属存入云端。
</p>
<button
type="button"
onClick={onOpenAccountModal}
className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-medium bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 rounded-md hover:opacity-90 whitespace-nowrap"
>
<LogIn className="w-3.5 h-3.5" />
登录 / 注册账号
</button>
</div>
)}
</div>

{/* Preferences: Theme & Sound */}
<div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-4">
<div className="flex items-center justify-between border-b border-stone-900/10 dark:border-stone-100/10 pb-3">
<h3 className="text-sm font-semibold">偏好设置</h3>
<span className="text-xs text-stone-500 dark:text-stone-400">素笺 / 玄墨 · 雅音</span>
</div>
<div className="flex items-center gap-3">
<button
type="button"
onClick={onToggleTheme}
className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap"
>
{theme === "light" ? (
<>
<Moon className="w-3.5 h-3.5" />
玄墨夜色
</>
) : (
<>
<Sun className="w-3.5 h-3.5" />
素笺宣纸
</>
)}
</button>
<button
type="button"
onClick={onToggleSound}
className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs border border-stone-900/15 dark:border-stone-100/15 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 transition-colors whitespace-nowrap"
>
{soundEnabled ? (
<>
<Volume2 className="w-3.5 h-3.5" />
雅音开
</>
) : (
<>
<VolumeX className="w-3.5 h-3.5" />
静音
</>
)}
</button>
</div>
</div>

{/* Spirit Root Wash & Path Switch */}
<div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
<div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg flex flex-col justify-between space-y-4">
<div className="space-y-3">
<h3 className="text-sm font-semibold">洗髓池 · 重抽灵根</h3>
<p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
当前灵根：。若觉资质平庸，可耗费{" "}
<span className="font-num">260</span> 灵石入洗髓池重塑灵根命格；亦或兵解重修、重塑道体。
</p>
<button
type="button"
disabled={state.spiritStones < 260}
onClick={() => setNotice(onRerollSpiritRoot())}
className="inline-flex items-center gap-2 px-4 py-2 min-h-[38px] text-xs font-medium border border-stone-900/20 dark:border-stone-100/20 rounded-md hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40 disabled:cursor-not-allowed"
>
<RefreshCw className="w-3.5 h-3.5" />
<span>
耗费 <span className="font-num">260</span> 灵石洗髓重测
</span>
</button>
</div>

<div className="pt-3 border-t border-stone-900/10 dark:border-stone-100/10 flex flex-wrap items-center justify-between gap-2">
{!confirmReset? (
<button
type="button"
onClick={() => setConfirmReset(true)}
className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] text-xs font-medium text-[#A32C24] dark:text-[#E06C5E] border border-[#A32C24]/30 rounded-md hover:bg-[#A32C24]/10 whitespace-nowrap"
>
<RotateCcw className="w-3.5 h-3.5" />
兵解重修
</button>
): (
<div className="flex items-center gap-2">
<button
type="button"
onClick={onResetGame}
className="px-3.5 py-2 min-h-[36px] text-xs font-medium bg-[#A32C24] text-stone-50 rounded-md whitespace-nowrap"
>
确认重入轮回
</button>
<button
type="button"
onClick={() => setConfirmReset(false)}
className="px-3 py-2 text-xs text-stone-500"
>
取消
</button>
</div>
)}
</div>
</div>

<div className="p-5 bg-[#FAF7F0] dark:bg-[#191B1E] border border-stone-900/10 dark:border-stone-100/10 rounded-lg space-y-3">
<div className="flex items-center justify-between">
<h3 className="text-sm font-semibold">道途转修 · 改换流派</h3>
<span className="text-xs text-stone-500 dark:text-stone-400">
每次 <span className="font-num">280</span> 灵石
</span>
</div>
<p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
可随时在剑修、琴修、阵修、符修、丹修、体修间改弦易辙，并重塑本命法宝器型。
</p>
<div className="grid grid-cols-3 gap-2">
{CULTIVATION_PATHS.map((p) => {
const isCur = state.cultivationPath === p.id;
return (
<button
key={p.id}
type="button"
disabled={isCur || state.spiritStones < 280}
onClick={() => setNotice(onSwitchPath(p.id))}
className={`py-2 px-2 text-xs rounded-md border transition-colors ${
isCur
? "bg-[#A32C24] dark:bg-[#C84B3C] text-stone-50 border-transparent"
: "border-stone-900/20 dark:border-stone-100/20 hover:bg-stone-900/5 dark:hover:bg-stone-100/5 disabled:opacity-40"
}`}
>
{p.name}
{isCur? "·当前": ""}
</button>
);
})}
</div>
</div>
</div>
</div>
);
};
