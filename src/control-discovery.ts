import { ENTITY_DEFINITIONS } from "./catalog";
import { definitionAliases, prepareEntityIdentity } from "./entity-matching";
import { objectIdFromEntityId } from "./format";
import { INTEGRATION_DOMAIN, type EntityDomain, type HassRegistryEntity } from "./types";

type Registry = Record<string, HassRegistryEntity>;
type Candidates = Partial<Record<EntityDomain, string[]>>;

const controls = ENTITY_DEFINITIONS.filter(d =>
  !["sensor", "binary_sensor", "water_heater"].includes(d.domain));
const catalog = new Map([...new Set(controls.map(d => d.domain))].map(domain => [
  domain, controls.filter(d => d.domain === domain)
    .sort((a, b) => b.key.length - a.key.length)
    .map(d => ({ key: d.key, aliases: definitionAliases(d) })),
]));

export function selectHeater(ids: string[], registry: Registry, device: string | null, override?: string) {
  const plausible = ids.filter(id => {
    const entry = registry[id];
    if (entry?.platform && entry.platform !== INTEGRATION_DOMAIN) return false;
    return entry?.platform === INTEGRATION_DOMAIN ||
      (device && entry?.device_id === device && entry.translation_key === "water_heating") ||
      /dhe|stiebel/.test(objectIdFromEntityId(id));
  });
  const owned = device ? plausible.filter(id => registry[id]?.device_id === device) : [];
  const pool = owned.length ? owned : plausible;
  const id = override ?? (pool.length === 1 ? pool[0] : undefined);
  return { id, ambiguous: !id && pool.length > 1 };
}

// Classify each candidate once. A duplicate binding is unresolved, never
// settled by insertion order or a friendly-name score.
export function discoverControls(ids: Candidates, registry: Registry, device?: string, prefix?: string) {
  const bindings = new Map<string, string | undefined>();
  for (const [domain, definitions] of catalog) {
    const suffixKey = (value: string) => definitions.find(d =>
      value === d.key || value.endsWith(`_${d.key}`))?.key;
    for (const id of ids[domain] ?? []) {
      const entry = registry[id];
      if (entry?.platform && entry.platform !== INTEGRATION_DOMAIN) continue;
      const owned = Boolean(device && device === entry?.device_id);
      if (!owned && entry?.device_id) continue;
      const { translationKey, uniqueId, objectId } = prepareEntityIdentity(id, entry);
      const prefixed = prefix && definitions.find(d =>
        d.aliases.some(alias => objectId === `${prefix}_${alias}`))?.key;
      const uniqueKey = suffixKey(uniqueId);
      if (translationKey && uniqueKey && translationKey !== uniqueKey) continue;
      const key = translationKey || uniqueKey || (owned && suffixKey(objectId)) || prefixed;
      if (!key || !definitions.some(d => d.key === key) || (!owned && key !== prefixed)) continue;
      bindings.set(key, bindings.has(key) ? undefined : id);
    }
  }
  return bindings;
}
