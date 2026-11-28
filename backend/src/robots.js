// Minimal robots.txt support: honours Allow/Disallow for our user agent or "*".
const cache = new Map();

function parse(text, agent) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (current && (key === 'allow' || key === 'disallow')) current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const a = agent.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((x) => x !== '*' && a.includes(x)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules);
}

function toRegex(p) {
  const anchored = p.endsWith('$');
  const body = (anchored ? p.slice(0, -1) : p).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`);
}

export function isAllowedByRules(rules, pathname) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // "Disallow:" with empty value allows everything
    if (toRegex(r.path).test(pathname) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) {
      best = r;
    }
  }
  return best ? best.allow : true;
}

export async function isAllowed(url, agent, fetchImpl = fetch) {
  const u = new URL(url);
  if (!cache.has(u.origin)) {
    let rules = [];
    try {
      const res = await fetchImpl(`${u.origin}/robots.txt`, { headers: { 'User-Agent': agent }, signal: AbortSignal.timeout(10000) });
      if (res.ok) rules = parse(await res.text(), agent);
      // 401/403 on robots.txt conventionally means "do not crawl".
      else if (res.status === 401 || res.status === 403) rules = [{ allow: false, path: '/' }];
    } catch {
      rules = [];
    }
    cache.set(u.origin, rules);
  }
  return isAllowedByRules(cache.get(u.origin), u.pathname + u.search);
}

export { parse as parseRobots };
