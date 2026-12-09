// Sub-Store「文件管理 -> 脚本操作（内联脚本）」
// 作用：实时拉取组合订阅 AllNodes 并转换为 ClashMeta 格式，直接注入当前 Mihomo YAML 模板的 proxies 字段。
// 支持在请求 /api/file/MihomoAll 时透传 ?noCache=true 或 ?force=1 强制跳过 10 分钟防连点冷却。

async function operator(input, targetPlatform, context) {
  const forceRefresh =
    Boolean($options?._req?.query?.noCache) ||
    Boolean($options?._req?.query?.force) ||
    Boolean(input?.$options?._req?.query?.noCache) ||
    Boolean(input?.$options?._req?.query?.force);

  const rawYaml = await produceArtifact({
    type: "collection",
    name: "AllNodes",
    platform: "ClashMeta",
    noCache: forceRefresh,
  });

  const parsedNodes = ProxyUtils.yaml.safeLoad(rawYaml);
  const proxies = Array.isArray(parsedNodes?.proxies) ? parsedNodes.proxies : [];

  if (proxies.length === 0) {
    throw new Error("AllNodes 返回节点为空，已中止覆写以保护客户端原配置");
  }

  const baseContent = input?.$content ?? "";
  const config = ProxyUtils.yaml.safeLoad(baseContent);
  config.proxies = proxies;

  // 容错：若某个来源临时 0 有效节点，避免对应正则过滤组成为空组导致 Mihomo 加载报错
  const realProxies = proxies.filter((p) => !p.name.includes("⚠️"));
  const hasSelf = realProxies.some((p) => /\[自建\]/i.test(p.name));
  const hasFS = proxies.some((p) => /\[FS\]/i.test(p.name));
  const hasSSR = proxies.some((p) => /\[SSR\]/i.test(p.name));
  const hasRealAirport = realProxies.some((p) => /\[(FS|SSR)\]/i.test(p.name));
  const hasRelayCandidates = realProxies.some((p) => !/住宅/.test(p.name));
  const hasNotice = proxies.some((p) => p.name.includes("⚠️"));

  config["proxy-groups"] = config["proxy-groups"].map((g) => {
    if (g.name === "🚀 节点选择" && !hasNotice) {
      const { "include-all-proxies": _inc, filter: _flt, ...rest } = g;
      return rest;
    }
    if (g.name === "✈️ 住宅中转前置" && !hasRelayCandidates) {
      return { name: g.name, type: "select", proxies: ["DIRECT"] };
    }
    if (g.name === "🚀 自建专线" && !hasSelf) {
      return { name: g.name, type: "select", proxies: ["DIRECT"] };
    }
    if (g.name === "☁️ FSCloud" && !hasFS) {
      return { name: g.name, type: "select", proxies: ["DIRECT"] };
    }
    if (g.name === "📡 SSRSub" && !hasSSR) {
      return { name: g.name, type: "select", proxies: ["DIRECT"] };
    }
    if (g.name === "⚡ 机场自动" && !hasRealAirport) {
      return { name: g.name, type: "select", proxies: ["🚀 自建专线"] };
    }
    return g;
  });

  return {
    ...input,
    $content: ProxyUtils.yaml.safeDump(config),
  };
}
