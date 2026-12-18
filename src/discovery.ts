import { ENTITY_DEFINITIONS } from "./catalog";
import { discoverControls, selectHeater } from "./control-discovery";
import { definitionAliases, identityScore, prepareEntityIdentity } from "./entity-matching";
import { objectIdFromEntityId, slugify } from "./format";
import type {
  DiscoveredEntities,
  EntityDefinition,
  EntityDomain,
  EntityKey,
  HassRegistryEntity,
  HomeAssistant,
  NormalizedDheConnectCardConfig,
} from "./types";
import { INTEGRATION_DOMAIN } from "./types";

type DiscoveryCandidates = Partial<Record<EntityDomain, string[]>>;
interface PreparedCandidate {
  entityId: string;
  objectId: string;
  identity: ReturnType<typeof prepareEntityIdentity>;
  friendlyName: string;
  registryScore: number;
}
const CATALOG_ALIASES = new Map(
  ENTITY_DEFINITIONS.map((definition) => [definition, definitionAliases(definition)]),
);
const DISCOVERY_DOMAIN_SET = new Set<EntityDomain>(
  ENTITY_DEFINITIONS.map((definition) => definition.domain),
);

export function discoverEntities(
  hass: HomeAssistant,
  config: NormalizedDheConnectCardConfig,
): DiscoveredEntities {
  const states = stateMap(hass);
  const hiddenEntityKeys = new Set(config.hide_entities);
  const configuredDeviceId = resolveConfiguredDeviceId(hass, states, config.device_id);
  const discoveryCandidates = collectDiscoveryCandidates(hass, states, configuredDeviceId);
  const heaterOverride = existingEntity(states, explicitEntity(config, "water_heating", "water_heater"), "water_heater");
  const explicitBase = heaterOverride && matchesConfiguredDevice(hass, heaterOverride, configuredDeviceId)
    ? heaterOverride : undefined;
  const registry = hass.entities ?? {};
  const { id: baseEntity, ambiguous } = selectHeater(discoveryCandidates.water_heater ?? [], registry, configuredDeviceId, explicitBase);
  const baseRegistry = registryEntry(hass, baseEntity);
  const deviceId = configuredDeviceId ?? baseRegistry?.device_id ?? undefined;
  const basePrefixes = baseEntity ? prefixesForBaseEntity(baseEntity) : [];
  // Unlike display matching, never shorten a device-specific name to a shared brand prefix.
  const devicePrefix = baseEntity &&
    (!baseRegistry?.platform || baseRegistry.platform === INTEGRATION_DOMAIN)
    ? objectIdFromEntityId(baseEntity).replace(/_(setpoint|water_heating|durchlauferhitzer)$/, "")
    : undefined;
  const entityIds: Record<EntityKey, string> = {};
  const registryFallbackByKey = registryFallbackMap(hass, deviceId ?? null);
  const domainCandidates =
    (deviceId ?? null) === configuredDeviceId
      ? discoveryCandidates
      : collectDiscoveryCandidates(hass, states, deviceId ?? null);
  const controls = discoverControls(domainCandidates, registry, deviceId, devicePrefix);
  const preparedCandidates: Partial<Record<EntityDomain, PreparedCandidate[]>> = {};
  for (const domain of ["sensor", "binary_sensor"] as const) {
    preparedCandidates[domain] = (domainCandidates[domain] ?? []).map((entityId) => {
      const registry = registryEntry(hass, entityId);
      const friendlyName = friendlyNameForEntity(states, entityId);
      return {
        entityId,
        objectId: objectIdFromEntityId(entityId),
        identity: prepareEntityIdentity(entityId, registry),
        friendlyName: typeof friendlyName === "string" ? slugify(friendlyName) : "",
        registryScore: (registry?.platform === INTEGRATION_DOMAIN ? 20 : 0) +
          (deviceId && registry?.device_id === deviceId ? 50 : 0),
      };
    });
  }

  // Resolve control identities before display matching. A missing result here
  // is final: friendly names and diagnostic fallbacks cannot authorize writes.
  const heater = heaterOverride ?? baseEntity;
  if (heater && !hiddenEntityKeys.has("water_heating")) entityIds.water_heating = heater;
  for (const definition of ENTITY_DEFINITIONS) {
    if (hiddenEntityKeys.has(definition.key)) {
      continue;
    }
    if (definition.key === "water_heating") continue;
    const explicit = explicitEntity(config, definition.key, definition.domain);
    const explicitEntityId = existingEntity(states, explicit, definition.domain);
    if (explicitEntityId) {
      entityIds[definition.key] = explicitEntityId;
      continue;
    }
    if (ambiguous) continue;
    const candidates = preparedCandidates[definition.domain] ?? [];
    if (definition.domain !== "sensor" && definition.domain !== "binary_sensor") {
      const id = controls.get(definition.key);
      if (id) entityIds[definition.key] = id;
      continue;
    }
    const discovered = discoverEntityForDefinition(
      definition,
      basePrefixes,
      candidates,
    );
    if (discovered) {
      entityIds[definition.key] = discovered;
      continue;
    }
    if (definition.diagnostic) {
      const registryFallback = registryFallbackByKey.get(definition.key);
      if (registryFallback) {
        entityIds[definition.key] = registryFallback;
      }
    }
  }
  const configEntryId =
    baseRegistry?.config_entry_id ??
    Object.values(entityIds)
      .map((entityId) => registryEntry(hass, entityId)?.config_entry_id)
      .find((entryId): entryId is string => typeof entryId === "string" && entryId.length > 0);

  return {
    baseEntity,
    ambiguousHeater: ambiguous,
    configEntryId,
    deviceId: deviceId ?? undefined,
    entityIds,
    definitions: ENTITY_DEFINITIONS,
  };
}

function explicitEntity(
  config: NormalizedDheConnectCardConfig,
  key: EntityKey,
  domain: EntityDomain,
): string | undefined {
  const direct = config.entities[key];
  if (typeof direct === "string") {
    return direct;
  }
  const domainValue = config.entities[domain];
  if (typeof domainValue === "string" && key === domain) {
    return domainValue;
  }
  if (domainValue && typeof domainValue === "object") {
    const nested = domainValue[key];
    if (typeof nested === "string") {
      return nested;
    }
  }
  return undefined;
}

/**
 * Home Assistant 2026.8 can split a formerly merged device into one device per
 * config entry. A Lovelace config can therefore retain an ID which no longer
 * appears in the frontend registry. Resolve only the unambiguous one-device
 * case; a multi-device installation must remain explicitly configured.
 */
function resolveConfiguredDeviceId(
  hass: HomeAssistant,
  states: Record<string, unknown>,
  configuredDeviceId: string | undefined,
): string | null {
  if (!configuredDeviceId || configuredDeviceOwnsActiveDheEntity(hass, states, configuredDeviceId)) {
    return configuredDeviceId ?? null;
  }
  const candidates = registeredDheDeviceIds(hass);
  const [candidate] = candidates;
  return candidates.size === 1 && candidate ? candidate : configuredDeviceId;
}

function configuredDeviceOwnsActiveDheEntity(
  hass: HomeAssistant,
  states: Record<string, unknown>,
  deviceId: string,
): boolean {
  return Object.entries(hass.entities ?? {}).some(
    ([entityId, registry]) =>
      registry?.platform === INTEGRATION_DOMAIN &&
      registry.device_id === deviceId &&
      Boolean(states[entityId]) &&
      isAutoDiscoverable(hass, entityId),
  );
}

function registeredDheDeviceIds(hass: HomeAssistant): Set<string> {
  const deviceIds = new Set<string>();
  for (const registry of Object.values(hass.entities ?? {})) {
    if (registry?.platform !== INTEGRATION_DOMAIN || !registry.device_id) {
      continue;
    }
    deviceIds.add(registry.device_id);
  }
  return deviceIds;
}

function discoverEntityForDefinition(
  definition: EntityDefinition,
  basePrefixes: string[],
  candidates: readonly PreparedCandidate[],
): string | undefined {
  let best: { entityId: string; score: number } | undefined;
  const aliases = CATALOG_ALIASES.get(definition)!;
  for (const candidate of candidates) {
    const { entityId } = candidate;
    const score = entityScore(candidate, aliases, basePrefixes);
    if (score <= 0) {
      continue;
    }
    if (!best || score > best.score || (score === best.score && entityId < best.entityId)) {
      best = { entityId, score };
    }
  }
  return best?.entityId;
}

function entityScore(
  candidate: PreparedCandidate,
  aliases: readonly string[],
  basePrefixes: string[],
): number {
  const { objectId, identity, friendlyName, registryScore } = candidate;
  let semanticScore = identityScore(aliases, identity);
  if (
    basePrefixes.some((prefix) =>
      aliases.some((alias) => objectId === `${prefix}_${alias}`),
    )
  ) {
    semanticScore += 25;
  }

  if (friendlyName && aliases.some((alias) => friendlyName.includes(alias))) {
    semanticScore += 15;
  }
  return semanticScore > 0 ? registryScore + semanticScore : 0;
}

function registryEntry(
  hass: HomeAssistant,
  entityId: string | undefined,
): HassRegistryEntity | undefined {
  if (!entityId) {
    return undefined;
  }
  return hass.entities?.[entityId];
}

function existingEntity(
  states: Record<string, unknown>,
  entityId: string | undefined,
  domain?: EntityDomain,
): string | undefined {
  if (!entityId || !states[entityId]) {
    return undefined;
  }
  if (domain && !entityId.startsWith(`${domain}.`)) {
    return undefined;
  }
  return entityId;
}

function matchesConfiguredDevice(
  hass: HomeAssistant,
  entityId: string,
  deviceId: string | null | undefined,
): boolean {
  if (!deviceId) {
    return true;
  }
  const registry = registryEntry(hass, entityId);
  return !registry?.device_id || registry.device_id === deviceId;
}

function isAutoDiscoverable(hass: HomeAssistant, entityId: string): boolean {
  const registry = registryEntry(hass, entityId);
  return !registry?.disabled_by && !registry?.hidden_by && registry?.hidden !== true;
}

function friendlyNameForEntity(states: Record<string, unknown>, entityId: string): unknown {
  const state = states[entityId];
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    return undefined;
  }
  const attributes = (state as { attributes?: unknown }).attributes;
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) {
    return undefined;
  }
  return (attributes as { friendly_name?: unknown }).friendly_name;
}

function stateMap(hass: HomeAssistant): Record<string, unknown> {
  return hass.states && typeof hass.states === "object" && !Array.isArray(hass.states)
    ? hass.states
    : {};
}

function collectDiscoveryCandidates(
  hass: HomeAssistant,
  states: Record<string, unknown>,
  deviceId: string | null,
): DiscoveryCandidates {
  const candidates: DiscoveryCandidates = {};
  for (const entityId of Object.keys(states)) {
    const domain = entityDomainFromEntityId(entityId);
    if (!domain) {
      continue;
    }
    if (!isAutoDiscoverable(hass, entityId)) {
      continue;
    }
    if (!matchesConfiguredDevice(hass, entityId, deviceId)) {
      continue;
    }
    (candidates[domain] ??= []).push(entityId);
  }
  return candidates;
}

function entityDomainFromEntityId(entityId: string): EntityDomain | undefined {
  const [domain] = entityId.split(".", 1);
  return domain && DISCOVERY_DOMAIN_SET.has(domain as EntityDomain)
    ? (domain as EntityDomain)
    : undefined;
}

function registryFallbackMap(
  hass: HomeAssistant,
  deviceId: string | null,
): Map<EntityKey, string> {
  const fallbackByKey = new Map<EntityKey, string>();
  const registry = hass.entities ?? {};
  for (const [entityId, entry] of Object.entries(registry)) {
    const domain = entityDomainFromEntityId(entityId);
    if (!domain || !matchesConfiguredDevice(hass, entityId, deviceId)) {
      continue;
    }
    if (entry?.hidden === true || entry?.hidden_by || entry?.disabled_by === "user") {
      continue;
    }
    const key = registryEntityKey(entityId, domain, entry);
    if (!key) {
      continue;
    }
    const current = fallbackByKey.get(key);
    if (!current || entityId < current) {
      fallbackByKey.set(key, entityId);
    }
  }
  return fallbackByKey;
}

function registryEntityKey(
  entityId: string,
  domain: EntityDomain,
  entry: HassRegistryEntity | undefined,
): EntityKey | undefined {
  const translationKey =
    typeof entry?.translation_key === "string" && entry.translation_key.trim()
      ? entry.translation_key.trim()
      : undefined;
  if (
    translationKey &&
    ENTITY_DEFINITIONS.some(
      (definition) => definition.domain === domain && definition.key === translationKey,
    )
  ) {
    return translationKey;
  }
  const uniqueId = typeof entry?.unique_id === "string" ? entry.unique_id : "";
  if (!uniqueId) {
    return undefined;
  }
  for (const definition of ENTITY_DEFINITIONS) {
    if (definition.domain !== domain) {
      continue;
    }
    if (uniqueId.endsWith(`_${definition.key}`) || entityId.endsWith(`_${definition.key}`)) {
      return definition.key;
    }
  }
  return undefined;
}

function prefixesForBaseEntity(entityId: string): string[] {
  const objectId = objectIdFromEntityId(entityId);
  const parts = objectId.split("_").filter(Boolean);
  const prefixes = new Set<string>();
  if (parts.length > 1) {
    prefixes.add(parts.slice(0, -1).join("_"));
  }
  if (parts.length > 2) {
    prefixes.add(parts.slice(0, -2).join("_"));
  }
  prefixes.add(objectId.replace(/_(setpoint|water_heating|durchlauferhitzer)$/, ""));
  return [...prefixes].filter(Boolean);
}
