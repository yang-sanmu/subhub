// Sub-Store「组合订阅 AllNodes -> 脚本操作（内联脚本）」
// 使用方式：
// 1. 组合订阅 AllNodes 只直接勾选本地订阅 MyVPS（无远程限流风险，改完即时生效）。
// 2. 在 AllNodes 的操作流中添加「脚本操作 -> 脚本（内联代码）」，粘贴本文件。
//
// 核心能力：
// - 失败保留上次缓存：FSCloud / SSRSub 任一源拉取失败或返回空节点时，自动回退该源上次成功刷新的节点快照；
// - 客户端可见提示：失败时在节点列表顶部插入一条「⚠️ [来源] 刷新失败-沿用MM-DD HH:mm缓存」提示项（不参与自动测速/故障转移）；
// - 防多端连点限流：内置 10 分钟冷却窗口，依次刷新电脑/安卓/小火箭三端时，每家机场仅消耗 1 次刷新额度；
//   如需跳过冷却强制重拉，可在请求 URL 后临时追加 ?noCache=true 或在脚本参数传入 #force=1。

const REMOTE_SUBS = [
  { name: "FSCloud", tag: "FS" },
  { name: "SSRSub", tag: "SSR" },
];

// 10 分钟防连点冷却（毫秒），可在脚本参数中用 #cooldown=600 覆盖（单位：秒）
const COOLDOWN_MS =
  (Number($arguments?.cooldown) >= 0 ? Number($arguments.cooldown) : 600) * 1000;

function formatLocalTime(ts) {
  const d = new Date(ts + 8 * 3600 * 1000); // UTC+8
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function readSnapshot(key) {
  try {
    const raw =
      typeof $substore?.read === "function"
        ? $substore.read(key)
        : scriptResourceCache?.get?.(key);
    if (!raw) return null;
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && Array.isArray(parsed.proxies)) return parsed;
  } catch (e) {
    console.log(`[SubHub] 读取快照 ${key} 失败: ${e?.message || e}`);
  }
  return null;
}

function writeSnapshot(key, payload) {
  try {
    const serialized = JSON.stringify(payload);
    if (typeof $substore?.write === "function") {
      $substore.write(serialized, key);
    } else if (typeof scriptResourceCache?.set === "function") {
      scriptResourceCache.set(key, payload);
    }
  } catch (e) {
    console.log(`[SubHub] 写入快照 ${key} 失败: ${e?.message || e}`);
  }
}

function makeNoticeNode(text) {
  return {
    name: text,
    type: "ss",
    server: "127.0.0.1",
    port: 1,
    cipher: "aes-128-gcm",
    password: "subhub-notice-only",
  };
}

async function operator(proxies = [], targetPlatform, context) {
  const forceRefresh =
    Boolean($arguments?.force) ||
    Boolean($options?.noCache) ||
    Boolean($options?._req?.query?.noCache) ||
    Boolean($options?._req?.query?.force);

  const notices = [];
  const merged = [...proxies]; // 保留 MyVPS 自建节点在前

  for (const sub of REMOTE_SUBS) {
    const key = `subhub_snapshot_${sub.name}`;
    const snap = readSnapshot(key);
    const withinCooldown =
      !forceRefresh &&
      COOLDOWN_MS > 0 &&
      snap &&
      snap.proxies.length > 0 &&
      Date.now() - Number(snap.updatedAt || 0) < COOLDOWN_MS;

    if (withinCooldown) {
      console.log(
        `[SubHub] ${sub.name} 命中 ${Math.round(COOLDOWN_MS / 1000)}s 防连点冷却，复用 ${formatLocalTime(snap.updatedAt)} 缓存（${snap.proxies.length} 节点）`
      );
      merged.push(...snap.proxies);
      continue;
    }

    try {
      const fresh = await produceArtifact({
        type: "subscription",
        name: sub.name,
        produceType: "internal",
        noCache: true,
      });

      if (Array.isArray(fresh) && fresh.length > 0) {
        const now = Date.now();
        writeSnapshot(key, { updatedAt: now, proxies: fresh });
        console.log(
          `[SubHub] ${sub.name} 刷新成功，已更新快照（${fresh.length} 节点）`
        );
        merged.push(...fresh);
      } else {
        throw new Error("返回节点为空");
      }
    } catch (err) {
      const reason = err?.message || String(err);
      console.log(`[SubHub WARN] ${sub.name} 刷新失败: ${reason}`);

      if (snap && snap.proxies.length > 0) {
        const when = formatLocalTime(snap.updatedAt);
        console.log(
          `[SubHub WARN] ${sub.name} 已回退至 ${when} 上次缓存（${snap.proxies.length} 节点）`
        );
        notices.push(
          makeNoticeNode(`⚠️ [${sub.tag}] 刷新失败-沿用${when}缓存`)
        );
        merged.push(...snap.proxies);
      } else {
        notices.push(
          makeNoticeNode(`⚠️ [${sub.tag}] 刷新失败-尚无历史缓存`)
        );
      }
    }
  }

  // 自动重名兜底：防止单家机场偶发下发重名节点导致 Mihomo 报错拒绝加载
  const seenNames = new Map();
  const deduped = [...notices, ...merged].map((p) => {
    const base = String(p?.name ?? "Unnamed").trim();
    const count = (seenNames.get(base) || 0) + 1;
    seenNames.set(base, count);
    return count === 1 ? p : { ...p, name: `${base} #${count}` };
  });

  return deduped;
}
