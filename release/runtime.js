var __module = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/module.ts
  var module_exports = {};
  __export(module_exports, {
    catalog: () => catalog,
    identify: () => identify,
    refresh: () => refresh
  });

  // node_modules/haku-sdk/lib/chunk-M73TU4LD.js
  var sandboxUnavailableModules = [
    "assert",
    "async_hooks",
    "buffer",
    "child_process",
    "cluster",
    "crypto",
    "dgram",
    "diagnostics_channel",
    "dns",
    "domain",
    "events",
    "fs",
    "fs/promises",
    "http",
    "http2",
    "https",
    "inspector",
    "module",
    "net",
    "os",
    "path",
    "perf_hooks",
    "process",
    "querystring",
    "readline",
    "repl",
    "stream",
    "string_decoder",
    "sys",
    "timers",
    "tls",
    "trace_events",
    "tty",
    "url",
    "util",
    "v8",
    "vm",
    "wasi",
    "worker_threads",
    "zlib"
  ];
  var builtins = new RegExp(`^(node:.*|${sandboxUnavailableModules.map((name) => name.replace("/", "\\/")).join("|")})(\\/.*)?$`);
  function defineRuntimeModule(module) {
    return module;
  }

  // node_modules/haku-sdk/lib/extension.js
  function defineCapability(definition) {
    return definition;
  }

  // src/capabilities.ts
  var number = { type: "number" };
  var maybe = { type: "number", nullable: true };
  var flag = { type: "boolean" };
  var words = (maxLength) => ({ type: "string", maxLength });
  var object = (properties) => ({ type: "object", required: Object.keys(properties), properties });
  var list = (maxItems, properties) => ({ type: "array", maxItems, items: object(properties) });
  var most = { hours: 24, volumes: 16, drives: 24, tasks: 24 };
  var states = ["good", "warn", "bad", "busy", "idle"];
  var state = { type: "string", maxLength: 12, enum: [...states] };
  var nas = defineCapability({
    name: "satorusaka.synology.nas.v1",
    report: object({
      name: words(80),
      model: words(80),
      version: words(48),
      state,
      headline: words(48),
      detail: words(80),
      cpu: maybe,
      memory: maybe,
      used: maybe,
      temperature: maybe,
      down: words(16),
      up: words(16),
      uptime: words(16),
      update: words(48),
      day: list(most.hours, { cpu: number })
    }),
    actions: {}
  });
  var volume = { name: words(80), state, note: words(48), used: number, usedText: words(16), totalText: words(16), freeText: words(16), full: flag };
  var storage = defineCapability({
    name: "satorusaka.synology.storage.v1",
    report: object({ count: number, notice: words(64), ...volume, volumes: list(most.volumes, volume) }),
    actions: {}
  });
  var drives = defineCapability({
    name: "satorusaka.synology.drives.v1",
    report: object({
      count: number,
      state,
      headline: words(48),
      notice: words(64),
      drives: list(most.drives, { name: words(80), state, level: number, note: words(48), kind: words(16), temperature: maybe })
    }),
    actions: {}
  });
  var backups = defineCapability({
    name: "satorusaka.synology.backups.v1",
    report: object({
      count: number,
      state,
      headline: words(80),
      detail: words(48),
      notice: words(64),
      items: list(most.tasks, { name: words(80), state, note: words(48), next: words(48), percent: number })
    }),
    actions: {}
  });

  // src/dsm.ts
  var Refused = class extends Error {
    code;
    constructor(api, code) {
      super(`${api} answered with error ${code}`);
      this.code = code;
    }
  };
  var noPermission = 105;
  var isDenied = (error) => error instanceof Refused && error.code === noPermission;
  var forgotten = [106, 107, 119];
  var used = ["SYNO.API.Auth", "SYNO.DSM.Info", "SYNO.DSM.Network", "SYNO.Core.System", "SYNO.Core.System.Utilization", "SYNO.Storage.CGI.Storage", "SYNO.Core.ExternalDevice.Storage.USB", "SYNO.Core.Upgrade.Server", "SYNO.Backup.Task"];
  var apis;
  var server = (ctx) => (ctx.settings.address.includes("://") ? ctx.settings.address : `http://${ctx.settings.address}`).replace(/\/+$/, "");
  var query = (values) => Object.entries(values).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
  async function read(ctx, api, path, init) {
    const response = await ctx.fetch(`${server(ctx)}/webapi/${path}`, init);
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && location) {
      const { origin } = new URL(location, server(ctx));
      throw new Error(origin === new URL(server(ctx)).origin ? "There\u2019s no Synology NAS at this address." : `This address forwards to another. Use ${origin} instead.`);
    }
    const text = await response.text();
    if (response.status === 400 && /https port/i.test(text)) throw new Error("This port needs https:// in front of the address.");
    let answer;
    try {
      answer = JSON.parse(text);
    } catch {
    }
    if (typeof answer?.success !== "boolean") throw new Error(response.status >= 500 ? `The NAS answered ${response.status}.` : "There\u2019s no Synology NAS at this address.");
    if (!answer.success) throw new Refused(api, answer.error?.code ?? 100);
    return answer.data;
  }
  function known(ctx) {
    if (!apis) {
      const asking = read(ctx, "SYNO.API.Info", `query.cgi?${query({ api: "SYNO.API.Info", version: 1, method: "query", query: used.join(",") })}`);
      apis = asking;
      asking.catch(() => {
        apis = void 0;
      });
    }
    return apis;
  }
  var has = async (ctx, api) => api in await known(ctx);
  var forgetApis = () => {
    apis = void 0;
  };
  var reasons = {
    400: "The NAS doesn\u2019t know this user name or password.",
    401: "This account is turned off on the NAS.",
    402: "This account isn\u2019t allowed to sign in.",
    403: "This account uses 2-factor authentication. Use one without it.",
    404: "This account uses 2-factor authentication. Use one without it.",
    406: "The NAS wants 2-factor authentication for this account. Use one without it.",
    407: "The NAS has blocked Haku after too many sign-ins. Remove it in Control Panel \u203A Security \u203A Protection.",
    408: "This password has expired. Set a new password in DSM.",
    409: "This password has expired. Set a new password in DSM.",
    410: "This account must choose a new password in DSM first.",
    411: "This account is locked on the NAS."
  };
  var refusal;
  async function signIn(ctx) {
    const auth = (await known(ctx))["SYNO.API.Auth"];
    if (!auth) throw new Error("There\u2019s no Synology NAS at this address.");
    try {
      const found = await read(ctx, "SYNO.API.Auth", auth.path, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: `${query({ api: "SYNO.API.Auth", version: Math.min(auth.maxVersion, 7), method: "login", format: "sid", enable_syno_token: "yes", account: ctx.settings.account })}&passwd=${ctx.secret("password")}`
      });
      const session2 = { sid: found.sid, ...found.synotoken ? { token: found.synotoken } : {}, of: owner(ctx) };
      await ctx.store.set("session", session2);
      return session2;
    } catch (error) {
      const reason = error instanceof Refused ? reasons[error.code] : void 0;
      if (reason) throw refusal = ctx.keyRejected(reason);
      throw error;
    }
  }
  var owner = (ctx) => `${ctx.settings.account}@${server(ctx)}`;
  var session;
  function signedIn(ctx, ended) {
    if (refusal) throw refusal;
    const next = !session ? ctx.store.get("session").then((kept) => kept?.of === owner(ctx) ? kept : signIn(ctx)) : ended ? session.then((now) => now === ended ? signIn(ctx) : now) : session;
    if (next !== session) {
      session = next;
      next.catch(() => {
        if (session === next) session = void 0;
      });
    }
    return next;
  }
  async function call(ctx, api, version, method, params = {}) {
    const found = (await known(ctx))[api];
    if (!found) throw new Refused(api, 102);
    const ask = (session2) => read(ctx, api, `${found.path}?${query({ api, version: Math.max(found.minVersion, Math.min(found.maxVersion, version)), method, ...params, _sid: session2.sid, ...session2.token ? { SynoToken: session2.token } : {} })}`);
    const now = await signedIn(ctx);
    try {
      return await ask(now);
    } catch (error) {
      if (!(error instanceof Refused) || !forgotten.includes(error.code)) throw error;
      return ask(await signedIn(ctx, now));
    }
  }

  // src/health.ts
  var cut = (words2, length = 80) => (words2.length > length ? `${words2.slice(0, length - 1).trimEnd()}\u2026` : words2).replace(/[\p{Cc}\p{Cs}]/gu, " ");
  var plain = (word) => cut(word.charAt(0).toUpperCase() + word.slice(1).replaceAll("_", " ").toLowerCase(), 48);
  var order = ["bad", "warn", "busy", "good", "idle"];
  var worstFirst = (a, b) => order.indexOf(a.state) - order.indexOf(b.state);
  function sizeOf(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB", "PB"], step = bytes >= 1 ? Math.min(units.length - 1, Math.floor(Math.log2(bytes) / 10)) : 0;
    const amount = bytes / 1024 ** step;
    return `${Number(amount.toFixed(amount < 100 ? 1 : 0))} ${units[step]}`;
  }
  function rateOf(bytes) {
    const [amount, unit] = bytes >= 1e6 ? [bytes / 1e6, "MB/s"] : [bytes / 1e3, "KB/s"];
    return `${Number(amount.toFixed(amount < 10 ? 1 : 0))} ${unit}`;
  }
  function lookOf(status = "normal") {
    const is = (pattern) => pattern.test(status);
    if (is(/crash/)) return { state: "bad", note: "Crashed" };
    if (is(/critical/)) return { state: "bad", note: "Critical" };
    if (is(/fail/)) return { state: "bad", note: "Failing" };
    if (is(/read_?only/)) return { state: "bad", note: "Read-only" };
    if (is(/degrade/)) return { state: "warn", note: "Degraded" };
    if (is(/warning|attention|abnormal/)) return { state: "warn", note: "Needs a look" };
    if (is(/^not_?use/)) return { state: "good", note: "Not in use" };
    return { state: "good", note: is(/^(normal|safe|initialized|)$/) ? "Healthy" : plain(status) };
  }
  var nearlyFull = 90;
  function volumeReport({ name, state: state2, note, total, taken }) {
    const used2 = total ? Math.min(100, Math.round(taken / total * 1e3) / 10) : 0;
    return { name, state: state2, note, used: used2, usedText: sizeOf(taken), totalText: sizeOf(total), freeText: sizeOf(Math.max(0, total - taken)), full: used2 >= nearlyFull };
  }
  var volumeName = (id) => {
    const [number2] = /\d+$/.exec(id) ?? [];
    return number2 ? `Volume ${number2}` : cut(plain(id));
  };
  function volumesOf({ volumes = [], storagePools = [] }) {
    return volumes.map(({ id, status, pool_path, size }) => {
      const pool = storagePools.find((pool2) => pool_path !== void 0 && (pool2.pool_path === pool_path || pool2.id === pool_path));
      const [look2] = [lookOf(status), ...pool && lookOf(pool.status).state !== "good" ? [lookOf(pool.status)] : []].sort(worstFirst);
      return { id, name: volumeName(id), ...look2, total: Number(size?.total ?? 0), taken: Number(size?.used ?? 0), usb: false };
    }).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  }
  var listedVolumes = ({ vol_info = [] }) => volumesOf({ volumes: vol_info.map(({ name, status, total_size, used_size }) => ({ id: name, ...status ? { status } : {}, size: { total: total_size ?? 0, used: used_size ?? 0 } })) });
  var usbVolumes = ({ devices = [] }) => devices.map(({ dev_id, dev_title, status, partitions = [] }) => {
    const sum = (field) => partitions.reduce((sum2, partition) => sum2 + (partition[field] ?? 0), 0) * 1024 ** 2;
    return { id: dev_id, name: cut(dev_title || "USB disk"), ...lookOf(status), total: sum("total_size_mb"), taken: sum("used_size_mb"), usb: true };
  }).filter(({ total }) => total > 0);
  function drivesOf({ disks = [] }) {
    return [...disks].sort((a, b) => (a.container?.order ?? 0) - (b.container?.order ?? 0) || (a.num_id ?? 0) - (b.num_id ?? 0)).slice(0, most.drives).map((disk) => {
      const [look2] = [
        lookOf(disk.status),
        ...disk.overview_status && lookOf(disk.overview_status).state !== "good" ? [lookOf(disk.overview_status)] : []
      ].sort(worstFirst);
      const smart = disk.smart_status && !/^(normal|safe|unknown|not_?support.*)$/.test(disk.smart_status);
      const worry = disk.exceed_bad_sector_thr ? "Bad sectors" : disk.below_remain_life_thr ? "Near end of life" : smart ? "S.M.A.R.T. warning" : void 0;
      const shown = worry && look2.state !== "bad" ? { state: "warn", note: worry } : look2;
      return {
        id: disk.id,
        name: cut(disk.longName || disk.name || disk.id),
        ...shown,
        level: shown.state === "bad" ? 2 : shown.state === "warn" ? 1 : 0,
        kind: /nvme/i.test(disk.diskType ?? "") ? "NVMe" : disk.isSsd ? "SSD" : "HDD",
        temperature: disk.temp !== void 0 && disk.temp > 0 ? disk.temp : null
      };
    });
  }
  function drivesReport(drives2) {
    const [first, ...others] = drives2.filter(({ state: state2 }) => state2 !== "good");
    const [worst] = [...drives2].sort(worstFirst);
    return {
      count: drives2.length,
      state: worst?.state ?? "good",
      headline: !first ? "All healthy" : others.length ? `${others.length + 1} drives need a look` : cut(`${first.name} needs a look`, 48),
      notice: drives2.length ? "" : "No drives found",
      drives: drives2.map(({ id: _, ...drive }) => drive)
    };
  }
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function dayOf(time, today, inside = false) {
    const [, year, month, day, hour2, minute2] = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})/.exec(time ?? "") ?? [];
    if (minute2 === void 0) return "";
    const date = Date.UTC(Number(year), Number(month) - 1, Number(day)), days = Math.round((date - Date.parse(today)) / 864e5);
    const near = { "-1": "Yesterday", 0: "Today", 1: "Tomorrow" }[days];
    const words2 = near ? inside ? near.toLowerCase() : near : Math.abs(days) < 7 ? weekdays[new Date(date).getUTCDay()] : `${Number(day)} ${months[Number(month) - 1]}`;
    return `${words2} ${hour2.padStart(2, "0")}:${minute2}`;
  }
  function percentOf(value) {
    if (typeof value === "string") {
      try {
        return percentOf(JSON.parse(value));
      } catch {
        return void 0;
      }
    }
    if (typeof value === "number") return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : void 0;
    return value && typeof value === "object" && "progress" in value ? percentOf(value.progress) : void 0;
  }
  function backupOf({ task_id, name }, found, today) {
    const at = dayOf(found?.last_bkp_end_time || found?.last_bkp_time, today), when = dayOf(found?.last_bkp_end_time || found?.last_bkp_time, today, true), next = dayOf(found?.next_bkp_time, today, true);
    const percent = percentOf(found?.progress) ?? percentOf(found?.last_bkp_progress);
    const shown = (state3, note, percent2 = 0) => ({ name: cut(name || `Task ${task_id}`), state: state3, note: cut(note.trim(), 48), next: next ? `Next ${next}` : "No next run", percent: percent2, at });
    if (!found) return shown("idle", "No answer");
    const { state: state2 = "backupable", status = "none", last_bkp_result: result = "none" } = found;
    if (state2 === "error_detect") return shown("busy", "Checking", percent);
    if (/^(unauth|endofservice|broken)$/.test(state2)) return shown("bad", "Destination problem");
    if (status && status !== "none") return shown("busy", percent === void 0 ? "Running" : `${percent}%`, percent);
    if (state2 !== "backupable") return shown("warn", plain(state2));
    if (/^(done|success)$/.test(result)) return shown("good", at || "Done");
    if (result === "none" || result === "") return shown("idle", "Never run");
    if (result === "partial") return shown("warn", `Partly done ${when}`);
    if (result === "cancel" || result === "discard") return shown("warn", `Cancelled ${when}`);
    if (result === "suspend") return shown("warn", `Paused ${when}`);
    if (/^(backingup|resuming|version_deleting)$/.test(result)) return shown("idle", "Between runs");
    return shown("bad", `Failed ${when}`);
  }
  function backupsReport(backups3, latest) {
    const items = [...backups3].sort(worstFirst), [first] = items;
    const alike = items.filter(({ state: state2 }) => state2 === first?.state);
    const [headline, detail] = !first ? ["", ""] : first.state === "bad" || first.state === "warn" ? alike.length > 1 ? [`${alike.length} ${first.state === "bad" ? "failed" : "need a look"}`, `of ${items.length} backups`] : [`${first.name} ${first.state === "bad" ? "failed" : "needs a look"}`, first.at || first.note] : first.state === "busy" ? ["Backing up", first.name] : first.state === "good" ? ["All backed up", latest] : ["Not run yet", first.next];
    return {
      count: items.length,
      state: first?.state ?? "idle",
      headline: cut(headline),
      detail: cut(detail, 48),
      notice: first ? "" : "No backup tasks",
      items: items.map(({ at: _, ...item }) => item)
    };
  }
  var latestOf = (found, today) => dayOf(found.map((status) => status?.last_bkp_end_time ?? "").sort().at(-1), today);

  // src/module.ts
  var second = 1e3;
  var minute = 60 * second;
  var hour = 60 * minute;
  var patience = 8 * second;
  var within = (work) => Promise.race([work, new Promise((_, fail) => setTimeout(() => fail(new Error("No answer in time")), patience))]);
  function part(label, every, read2) {
    let asked = -Infinity, wait = 0, kept, denied = false, busy;
    async function ask(ctx) {
      asked = ctx.now();
      wait = every;
      try {
        kept = { at: asked, value: await within(read2(ctx)) };
        denied = false;
      } catch (error) {
        if (error === refusal) throw error;
        denied = isDenied(error);
        wait = denied ? hour : Math.min(every, 5 * minute);
        if (!denied) ctx.log("warn", `No ${label}: ${error.message}`);
      }
    }
    return async (ctx) => {
      if (ctx.now() - asked >= wait) busy = ask(ctx).finally(() => {
        busy = void 0;
      });
      await busy;
      return { denied, ...kept && !denied && ctx.now() - kept.at < every + hour ? { value: kept.value } : {} };
    };
  }
  var info = part("system details", 5 * minute, async (ctx) => {
    const about = await call(ctx, "SYNO.DSM.Info", 2, "getinfo").catch(async (error) => {
      if (!(error instanceof Refused)) throw error;
      const { model: model2, sys_temp, temperature_warning, up_time = "", firmware_ver } = await call(ctx, "SYNO.Core.System", 3, "info");
      const [hours2 = 0, minutes = 0] = up_time.split(":").map(Number);
      return { model: model2, temperature: sys_temp, temperature_warn: temperature_warning, uptime: hours2 * 3600 + minutes * 60, version_string: firmware_ver };
    });
    const network = await call(ctx, "SYNO.DSM.Network", 1, "list").catch(() => void 0);
    const model = cut(about.model || "Synology NAS");
    return {
      model,
      name: cut(network?.hostname || model),
      version: cut(/^DSM [\d.]+/.exec(about.version_string ?? "")?.[0] ?? about.version_string ?? "", 48),
      uptime: Number(about.uptime ?? 0),
      temperature: about.temperature || null,
      warm: about.temperature_warn ?? false
    };
  });
  var shelf = part("drives", 10 * minute, (ctx) => call(ctx, "SYNO.Storage.CGI.Storage", 1, "load_info"));
  var listed = part("volumes", 10 * minute, (ctx) => call(ctx, "SYNO.Core.System", 3, "info", { type: "storage" }));
  var usb = part("USB disks", 10 * minute, async (ctx) => await has(ctx, "SYNO.Core.ExternalDevice.Storage.USB") ? call(ctx, "SYNO.Core.ExternalDevice.Storage.USB", 1, "list") : {});
  var upgrade = part("update check", 6 * hour, async (ctx) => {
    if (!await has(ctx, "SYNO.Core.Upgrade.Server")) return "";
    const found = await call(ctx, "SYNO.Core.Upgrade.Server", 4, "check");
    const { available, version } = found.update ?? found;
    return available ? version ? cut(`DSM ${version.replace(/^DSM /, "")} is available`, 48) : "DSM update available" : "";
  });
  var backups2 = part("backups", 5 * minute, async (ctx) => {
    const tasks = ((await call(ctx, "SYNO.Backup.Task", 1, "list")).task_list ?? []).slice(0, most.tasks);
    const more = JSON.stringify(["last_bkp_time", "next_bkp_time", "last_bkp_result", "is_modified", "last_bkp_progress"]);
    return { tasks, found: await Promise.all(tasks.map(({ task_id }) => call(ctx, "SYNO.Backup.Task", 1, "status", { task_id, blOnline: "false", additional: more }).catch(() => void 0))) };
  });
  var hours;
  var saved = -Infinity;
  async function remember(ctx, cpu) {
    hours ??= await ctx.store.get("cpu") ?? {};
    const now = Math.floor(ctx.now() / hour), isNew = !(now in hours);
    const [sum, count] = hours[now] ?? [0, 0];
    hours[now] = [sum + cpu, count + 1];
    for (const at of Object.keys(hours)) if (Number(at) <= now - most.hours) delete hours[at];
    if (!isNew && ctx.now() - saved < 10 * minute) return;
    saved = ctx.now();
    await ctx.store.set("cpu", hours);
  }
  var lastDay = (ctx) => Array.from({ length: most.hours }, (_, index) => {
    const [sum, count] = hours?.[Math.floor(ctx.now() / hour) - most.hours + 1 + index] ?? [0, 0];
    return { cpu: count ? Math.round(sum / count) : 0 };
  });
  var load;
  function loadNow(ctx) {
    if (load && ctx.now() - load.at < 10 * second) return load.value;
    const reading = { at: ctx.now(), value: readLoad(ctx) };
    load = reading;
    reading.value.catch(() => {
      if (load === reading) load = void 0;
    });
    return reading.value;
  }
  async function readLoad(ctx) {
    try {
      const { cpu, memory, network } = await call(ctx, "SYNO.Core.System.Utilization", 1, "get");
      const total = network?.find(({ device }) => device === "total");
      const busy = cpu ? Math.min(100, Number(cpu.user_load ?? 0) + Number(cpu.system_load ?? 0) + Number(cpu.other_load ?? 0)) : null;
      if (busy !== null) await remember(ctx, busy);
      return { cpu: busy, memory: memory?.real_usage ?? null, down: total?.rx ?? null, up: total?.tx ?? null };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      ctx.log("warn", error.message);
      return { cpu: null, memory: null, down: null, up: null };
    }
  }
  async function look(ctx) {
    const [about, racked, plugged] = await Promise.all([info(ctx), shelf(ctx), usb(ctx)]);
    const own = racked.value ? volumesOf(racked.value) : racked.denied ? await listed(ctx).then(({ value }) => value && listedVolumes(value)) : void 0;
    return {
      info: about.value,
      volumes: own && [...own, ...usbVolumes(plugged.value ?? {})].slice(0, most.volumes),
      drives: racked.value ? drivesOf(racked.value) : void 0,
      denied: racked.denied
    };
  }
  var administrator = "Needs an administrator account";
  var noVolume = { name: "", state: "idle", note: "", used: 0, usedText: "", totalText: "", freeText: "", full: false };
  function storageReport(volumes) {
    const reports = volumes.map(volumeReport);
    const [first = noVolume] = [...reports].sort((a, b) => b.used - a.used);
    return { count: reports.length, notice: reports.length ? "" : "No volumes found", ...first, volumes: reports };
  }
  function nasReport(ctx, { info: info2, volumes, drives: drives2 }, load2, update) {
    const name = info2?.name ?? "Synology NAS";
    const [worst] = [...volumes ?? [], ...drives2 ?? [], ...info2?.warm ? [{ name: "Too warm", state: "warn", note: `${info2.temperature ?? ""}\xB0C` }] : []].filter(({ state: state2 }) => state2 !== "good").sort(worstFirst);
    const own = (volumes ?? []).filter(({ usb: usb2 }) => !usb2), total = own.reduce((sum, { total: total2 }) => sum + total2, 0);
    const up = Math.floor((info2?.uptime ?? 0) / 3600), days = Math.floor(up / 24);
    return {
      name,
      model: info2?.model ?? "",
      version: info2?.version ?? "",
      state: worst?.state ?? "good",
      // Without the drives, all that is known is that it answers.
      headline: worst ? cut(worst.name, 48) : drives2 ? "All healthy" : "Running",
      detail: worst?.note ?? name,
      cpu: load2.cpu,
      memory: load2.memory,
      used: total ? Math.round(own.reduce((sum, { taken }) => sum + taken, 0) / total * 100) : null,
      temperature: info2?.temperature ?? null,
      down: load2.down === null ? "\u2014" : rateOf(load2.down),
      up: load2.up === null ? "\u2014" : rateOf(load2.up),
      uptime: !info2 ? "" : days ? `Up ${days} ${days === 1 ? "day" : "days"}` : `Up ${up} h`,
      update,
      day: lastDay(ctx)
    };
  }
  var nasKey = "nas";
  var inMegabytes = (bytes) => bytes === null ? null : Math.round(bytes / 1e5) / 10;
  var sensors = [
    { key: "cpu", label: "CPU", icon: "memory", unit: "%", digits: 0, value: ({ cpu }) => cpu },
    { key: "memory", label: "Memory", icon: "memory_alt", unit: "%", digits: 0, value: ({ memory }) => memory },
    { key: "temperature", label: "Temperature", icon: "device_thermostat", unit: "\xB0C", digits: 0, deviceClass: "temperature", value: (_, info2) => info2?.temperature ?? null },
    { key: "down", label: "Receiving", icon: "arrow_downward", unit: "MB/s", digits: 1, value: ({ down }) => inMegabytes(down) },
    { key: "up", label: "Sending", icon: "arrow_upward", unit: "MB/s", digits: 1, value: ({ up }) => inMegabytes(up) }
  ];
  var told = "";
  var signature = ({ info: info2, volumes = [], drives: drives2 = [] }) => JSON.stringify([info2?.name, volumes.map(({ id, name }) => [id, name]), drives2.map(({ id, name }) => [id, name])]);
  var { identify, catalog, refresh } = defineRuntimeModule({
    identify: async (ctx) => await has(ctx, "SYNO.API.Auth") ? "Synology NAS" : null,
    async catalog(ctx) {
      forgetApis();
      await loadNow(ctx);
      const [found, withBackups] = await Promise.all([look(ctx), has(ctx, "SYNO.Backup.Task")]);
      told = signature(found);
      const numbers = (key, label, icon, more = []) => ({ key, label, icon, order: 1, partOf: nasKey, capabilities: [...more, "sensor.number.v1"] });
      return [
        { key: nasKey, label: found.info?.name ?? "Synology NAS", icon: "dns", order: 0, default: true, capabilities: [nas.name, storage.name, drives.name, ...withBackups ? [backups.name] : []] },
        ...sensors.map(({ key, label, icon }) => numbers(key, label, icon)),
        ...(found.volumes ?? []).map(({ id, name, usb: usb2 }) => numbers(`volume:${id}`, name, usb2 ? "usb" : "hard_drive", [storage.name])),
        ...(found.drives ?? []).map(({ id, name }) => numbers(`drive:${id}`, `${name} temperature`, "device_thermostat"))
      ];
    },
    async refresh(ctx, keys) {
      const whole = keys.includes(nasKey), withBackups = whole && await has(ctx, "SYNO.Backup.Task");
      const [now, found, update, saves] = await Promise.all([loadNow(ctx), look(ctx), whole ? upgrade(ctx) : void 0, withBackups ? backups2(ctx) : void 0]);
      if (found.info && (found.volumes || found.denied) && signature(found) !== told) await ctx.resources.reload();
      return keys.flatMap((key) => {
        const number2 = (value, unit, digits, deviceClass) => ({ key, capability: "sensor.number.v1", value: value === null || value === void 0 ? null : { value, unit, digits, ...deviceClass ? { deviceClass } : {} } });
        if (key === nasKey) {
          const today = ctx.time.date(ctx.now());
          const tasks = saves?.value?.tasks.map((task, index) => backupOf(task, saves.value.found[index], today));
          return [
            { key, capability: nas.name, value: nasReport(ctx, found, now, update?.value ?? "") },
            { key, capability: storage.name, value: found.volumes ? storageReport(found.volumes) : null },
            { key, capability: drives.name, value: found.drives ? drivesReport(found.drives) : found.denied ? { ...drivesReport([]), notice: administrator } : null },
            ...withBackups ? [{ key, capability: backups.name, value: tasks ? backupsReport(tasks, latestOf(saves.value.found, today)) : saves.denied ? { ...backupsReport([], ""), notice: administrator } : null }] : []
          ];
        }
        const sensor = sensors.find((sensor2) => sensor2.key === key);
        if (sensor) return [number2(sensor.value(now, found.info), sensor.unit, sensor.digits, sensor.deviceClass)];
        const volume2 = found.volumes?.find(({ id }) => key === `volume:${id}`);
        if (key.startsWith("volume:")) return [{ key, capability: storage.name, value: volume2 ? storageReport([volume2]) : null }, number2(volume2 && volumeReport(volume2).used, "%", 0)];
        return [number2(found.drives?.find(({ id }) => key === `drive:${id}`)?.temperature, "\xB0C", 0, "temperature")];
      });
    }
  });
  return __toCommonJS(module_exports);
})();
