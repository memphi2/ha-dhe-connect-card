import { describe, expect, it, vi } from "vitest";
import { normalizeConfig } from "../src/config";
import { discoverEntities } from "../src/discovery";
import * as discoveryModule from "../src/discovery";
import { DiscoveryCache } from "../src/discovery-cache";
import type { HomeAssistant } from "../src/types";
import { INTEGRATION_DOMAIN } from "../src/types";

describe("discoverEntities", () => {
  it("uses the longest canonical key only for owned controls after an independent heater rename", () => {
    const entries = {
      "water_heater.kitchen": { device_id: "a", translation_key: "water_heating" },
      "switch.dhe_connect_eco_mode": { device_id: "a", platform: INTEGRATION_DOMAIN },
      "button.dhe_connect_delete_temperature_memory_3": { device_id: "a" },
      "switch.unowned_child_safety_active": {},
      "switch.foreign_brush_timer_active": { device_id: "b" },
    };
    const hass = {
      states: Object.fromEntries(Object.keys(entries).map(id => [id, state("on")])),
      entities: entries, callService: async () => undefined,
    };
    expect(discoverEntities(hass, normalizeConfig({ device_id: "a" })).entityIds).toEqual({
      water_heating: "water_heater.kitchen", eco_mode: "switch.dhe_connect_eco_mode",
      delete_temperature_memory_3: "button.dhe_connect_delete_temperature_memory_3",
    });
  });
  it("keeps the heater and eco control after a rename with HA display-registry fields only", () => {
    const config = normalizeConfig({ device_id: "bath" });
    const eco = "switch.dhe_connect_eco_mode";
    for (const heater of ["water_heater.dhe_connect", "water_heater.bathroom"]) {
      const hass: HomeAssistant = {
        states: { [heater]: state("electric"), [eco]: state("off") },
        entities: {
          [heater]: { device_id: "bath", platform: INTEGRATION_DOMAIN, translation_key: "water_heating" },
          [eco]: { device_id: "bath", platform: INTEGRATION_DOMAIN, translation_key: "eco_mode" },
        },
        callService: async () => undefined,
      };
      expect(discoverEntities(hass, config).entityIds).toMatchObject({
        water_heating: heater, eco_mode: eco,
      });
    }
  });
  it("binds automatic controls to one heater and respects the registered setting after a rename", () => {
    const entities = {
      "water_heater.dhe_a": registry("a", "water_heating"),
      "water_heater.dhe_b": registry("b", "water_heating"),
      "switch.eco": registry("a", "eco_mode"),
      "switch.safety": registry("b", "child_safety_active"),
      "number.dhe_a_water_price": registry("a", "child_safety_temperature_limit", { translation_key: null }),
    };
    const hass = {
      states: Object.fromEntries(Object.keys(entities).map(id => [id, state("1")])),
      entities, callService: async () => undefined,
    };
    expect(discoverEntities(hass, normalizeConfig({})).entityIds).toEqual({});
    expect(discoverEntities(hass, normalizeConfig({ device_id: "a" })).entityIds).toEqual({
      water_heating: "water_heater.dhe_a", eco_mode: "switch.eco",
      child_safety_temperature_limit: "number.dhe_a_water_price",
    });
  });
  it("does not choose between two plausible price controls", () => {
    const hass: HomeAssistant = {
      states: { "water_heater.dhe": state("electric"), "number.dhe_strompreis": state("1"),
        "number.dhe_electricity_price": state("2") },
      callService: async () => undefined,
    };
    expect(discoverEntities(hass, normalizeConfig({})).entityIds.electricity_price).toBeUndefined();
  });
  it("honors an explicit heater override", () => {
    const hass: HomeAssistant = {
      states: { "water_heater.a": state("electric"), "water_heater.b": state("electric"), "sensor.a_power": state("5") },
      entities: { "water_heater.a": registry("a", "water_heating"), "water_heater.b": registry("b", "water_heating"),
        "sensor.a_power": registry("a", "power") },
      callService: async () => undefined,
    };
    const result = discoverEntities(hass, normalizeConfig({ device_id: "a", entities: { water_heating: "water_heater.b" } }));
    expect(result.entityIds.water_heating).toBe("water_heater.b");
  });

  it("ignores an unrelated boiler but not a second plausible DHE when inferring the prefix", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.boiler": state("electric"),
        "water_heater.dhe_a": state("electric"),
        "sensor.dhe_a_power": state("4"),
        "number.dhe_a_strompreis": state("1"),
        "number.dhe_a_wasserpreis": state("2"),
        "number.dhe_a_co2_emission_factor": state("3"),
      },
      callService: async () => undefined,
    };
    const config = normalizeConfig({ device_id: "a", entities: { power: "sensor.removed" } });
    const single = discoverEntities(hass, config);
    expect(single.entityIds).toMatchObject({
      electricity_price: "number.dhe_a_strompreis", water_price: "number.dhe_a_wasserpreis",
      co2_emission: "number.dhe_a_co2_emission_factor",
    });
    hass.states["water_heater.dhe_b"] = state("off");
    const ambiguous = discoverEntities(hass, config);
    expect(ambiguous.entityIds.electricity_price).toBeUndefined();
  });
  it("does not bind another heater's savings inputs when the base lacks a registry entry", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_a": state("electric"),
        "number.dhe_b_electricity_price": state("1"),
        "number.dhe_a_water_price": state("2"),
      },
      entities: { "number.dhe_b_electricity_price": registry("b", "electricity_price") },
      callService: async () => undefined,
    };
    const result = discoverEntities(hass, normalizeConfig({ entities: { water_heating: "water_heater.dhe_a" } }));
    expect(result.entityIds.electricity_price).toBeUndefined();
    expect(result.entityIds.water_price).toBe("number.dhe_a_water_price");
  });
  it.each(["electricity_price", "water_price", "co2_emission"])(
    "does not substitute an unrelated number for missing %s unless explicitly selected",
    (key) => {
      const bare = `number.${key}`;
      const foreign = `number.dhe_bath_${key}`;
      const hass: HomeAssistant = {
        states: { "water_heater.dhe_bath": state("electric"), [bare]: state("1"), [foreign]: state("2") },
        entities: {
          "water_heater.dhe_bath": registry("bath", "water_heating"),
          [foreign]: { platform: "template" },
        },
        callService: async () => undefined,
      };
      expect(discoverEntities(hass, normalizeConfig({ device_id: "bath" })).entityIds[key]).toBeUndefined();
      expect(discoverEntities(hass, normalizeConfig({ device_id: "bath", entities: { [key]: bare } }))
        .entityIds[key]).toBe(bare);
    },
  );
  it("resolves the v2.1 water heater and new savings inputs by translation key", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect": state("electric"),
        "number.dhe_electricity_price": state("0.32"),
        "number.dhe_water_price": state("4.2"),
        "number.dhe_co2_emission": state("0.12"),
      },
      entities: {
        "water_heater.dhe_connect": registry("dev-a", "water_heating"),
        "number.dhe_electricity_price": registry("dev-a", "electricity_price"),
        "number.dhe_water_price": registry("dev-a", "water_price"),
        "number.dhe_co2_emission": registry("dev-a", "co2_emission"),
      },
      callService: async () => undefined,
    };
    const discovered = discoverEntities(hass, normalizeConfig({ device_id: "dev-a" }));
    expect(discovered.baseEntity).toBe("water_heater.dhe_connect");
    expect(discovered.entityIds.electricity_price).toBe("number.dhe_electricity_price");
    expect(discovered.entityIds.water_price).toBe("number.dhe_water_price");
    expect(discovered.entityIds.co2_emission).toBe("number.dhe_co2_emission");
  });

  it("ignores a stale climate override after the integration changes domain", () => {
    const hass: HomeAssistant = {
      states: {
        "climate.old_setpoint": state("unavailable"),
        "water_heater.dhe_connect": state("electric"),
      },
      entities: {
        "water_heater.dhe_connect": registry("dev-a", "water_heating"),
      },
      callService: async () => undefined,
    };
    const discovered = discoverEntities(hass, normalizeConfig({
      device_id: "dev-a",
      entities: { water_heating: "climate.old_setpoint" },
    }));
    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect");
  });
  it("normalizes candidate names once per discovery and observes subsequent changes", () => {
    const friendlyName = vi.fn(() => "Current water flow");
    const hass: HomeAssistant = {
      states: Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [
        `sensor.unrelated_${index}`, state("1"),
      ])),
      callService: async () => undefined,
    };
    hass.states["sensor.custom"] = { state: "2", attributes: { get friendly_name() { return friendlyName(); } } };
    const config = normalizeConfig({});
    expect(discoverEntities(hass, config).entityIds.water_flow).toBe("sensor.custom");
    expect(friendlyName).toHaveBeenCalledTimes(1);
    friendlyName.mockReturnValue("Unrelated metric");
    expect(discoverEntities(hass, config).entityIds.water_flow).toBeUndefined();
    expect(friendlyName).toHaveBeenCalledTimes(2);
  });

  it("uses registry device and translation keys for translated entity ids", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.dhe_connect_verbindungsstatus": state("connected"),
        "sensor.dhe_connect_wasserfluss": state("4.2"),
        "switch.dhe_connect_eco": state("on"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_verbindungsstatus": registry("dev-a", "connection_state"),
        "sensor.dhe_connect_wasserfluss": registry("dev-a", "water_flow"),
        "switch.dhe_connect_eco": registry("dev-a", "eco_mode"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({}));

    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_durchlauferhitzer");
    expect(discovered.entityIds.connection_state).toBe("sensor.dhe_connect_verbindungsstatus");
    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_wasserfluss");
    expect(discovered.entityIds.eco_mode).toBe("switch.dhe_connect_eco");
    expect(discovered.deviceId).toBe("dev-a");
    expect(discovered.configEntryId).toBe("entry-a");
  });

  it("does not discover entities explicitly hidden by config", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.dhe_connect_wasserfluss": state("4.2"),
        "sensor.dhe_connect_innen": state("48.0"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_wasserfluss": registry("dev-a", "water_flow"),
        "sensor.dhe_connect_innen": registry("dev-a", "inlet_temperature"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({
        hide_entities: ["water_flow"],
      }),
    );

    expect(discovered.entityIds.water_flow).toBeUndefined();
    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_durchlauferhitzer");
    expect(discovered.entityIds.inlet_temperature).toBe("sensor.dhe_connect_innen");
  });

  it("honors explicit overrides before discovery", () => {
    const hass: HomeAssistant = {
      states: {
        "sensor.custom_flow": state("3.3"),
        "sensor.dhe_connect_water_flow": state("1.1"),
      },
      entities: {
        "sensor.custom_flow": registry("dev-a", "water_flow", { disabled_by: "user" }),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({ entities: { water_flow: "sensor.custom_flow" } }),
    );

    expect(discovered.entityIds.water_flow).toBe("sensor.custom_flow");
  });

  it("ignores explicit overrides with the wrong domain and falls back to discovery", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.not_a_switch": state("on"),
        "switch.dhe_connect_eco": state("on"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.not_a_switch": registry("dev-a", "eco_mode"),
        "switch.dhe_connect_eco": registry("dev-a", "eco_mode"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({
        entities: { eco_mode: "sensor.not_a_switch" },
      }),
    );

    expect(discovered.entityIds.eco_mode).toBe("switch.dhe_connect_eco");
  });

  it("does not discover registered entities from another configured device", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_a": state("electric"),
        "sensor.dhe_connect_a_water_flow": state("4.2"),
        "sensor.dhe_connect_b_water_flow": state("9.9"),
      },
      entities: {
        "water_heater.dhe_connect_a": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_a_water_flow": registry("dev-a", "unrelated_water_flow"),
        "sensor.dhe_connect_b_water_flow": registry("dev-b", "water_flow"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({}));

    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_a_water_flow");
  });

  it("uses the configured device as the discovery scope", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_a": state("electric"),
        "water_heater.dhe_connect_b": state("electric"),
        "sensor.dhe_connect_a_water_flow": state("4.2"),
        "sensor.dhe_connect_b_water_flow": state("9.9"),
      },
      entities: {
        "water_heater.dhe_connect_a": registry("dev-a", "water_heating"),
        "water_heater.dhe_connect_b": registry("dev-b", "water_heating"),
        "sensor.dhe_connect_a_water_flow": registry("dev-a", "water_flow"),
        "sensor.dhe_connect_b_water_flow": registry("dev-b", "water_flow"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({ device_id: "dev-b" }));

    expect(discovered.deviceId).toBe("dev-b");
    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_b");
    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_b_water_flow");
  });

  it("resolves an unambiguous device ID split by Home Assistant 2026.8", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_water_heater": state("electric"),
        "sensor.dhe_connect_water_flow": state("4.2"),
      },
      entities: {
        "water_heater.dhe_connect_water_heater": registry("split-dhe-device", "water_heating"),
        "sensor.dhe_connect_water_flow": registry("split-dhe-device", "water_flow"),
      },
      devices: {
        "pre-2026-8-composite-device": {
          id: "pre-2026-8-composite-device",
          name: "Formerly merged device",
        },
        "split-dhe-device": { id: "split-dhe-device", name: "DHE Connect" },
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({ device_id: "pre-2026-8-composite-device" }),
    );

    expect(discovered.deviceId).toBe("split-dhe-device");
    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_water_heater");
    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_water_flow");
  });

  it("does not guess between multiple DHE devices after a device split", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_a": state("electric"),
      },
      entities: {
        "water_heater.dhe_connect_a": registry("split-dhe-a", "water_heating"),
        // A temporarily inactive second DHE must still keep migration ambiguous.
        "water_heater.dhe_connect_b": registry("split-dhe-b", "water_heating"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({ device_id: "pre-2026-8-composite-device" }),
    );

    expect(discovered.deviceId).toBe("pre-2026-8-composite-device");
    expect(discovered.entityIds.water_heating).toBeUndefined();
  });

  it("skips disabled and hidden registry entities during automatic discovery", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.dhe_connect_disabled_water_flow": state("9.9"),
        "sensor.dhe_connect_water_flow": state("4.2"),
        "switch.dhe_connect_hidden_eco": state("on"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_disabled_water_flow": registry("dev-a", "water_flow", {
          disabled_by: "user",
        }),
        "sensor.dhe_connect_water_flow": registry("dev-a", "water_flow"),
        "switch.dhe_connect_hidden_eco": registry("dev-a", "eco_mode", {
          hidden_by: "user",
        }),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({}));

    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_water_flow");
    expect(discovered.entityIds.eco_mode).toBeUndefined();
  });

  it("keeps diagnostic registry fallbacks even when entities are integration-disabled", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.dhe_connect_connection_state": state("connected"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_connection_state": registry("dev-a", "connection_state"),
        "sensor.dhe_connect_nominal_power": registry("dev-a", "nominal_power", {
          disabled_by: "integration",
        }),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({ device_id: "dev-a" }));

    expect(discovered.entityIds.connection_state).toBe("sensor.dhe_connect_connection_state");
    expect(discovered.entityIds.nominal_power).toBe("sensor.dhe_connect_nominal_power");
  });

  it("does not reuse one enabled same-device sensor for unrelated inactive keys", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.dhe_connect_aktueller_stromverbrauch": state("11"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_aktueller_stromverbrauch": registry("dev-a", "power"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({}));

    expect(discovered.entityIds.power).toBe("sensor.dhe_connect_aktueller_stromverbrauch");
    expect(discovered.entityIds.water_flow).toBeUndefined();
    expect(discovered.entityIds.inlet_temperature).toBeUndefined();
    expect(discovered.entityIds.outlet_temperature).toBeUndefined();
    expect(discovered.entityIds.energy_consumption_total).toBeUndefined();
  });

  it("falls back cleanly when HA states are temporarily malformed", () => {
    const hass = {
      states: null,
      entities: {
        "water_heater.dhe": registry("dev-a", "water_heating"),
      },
      callService: async () => undefined,
    } as unknown as HomeAssistant;

    const discovered = discoverEntities(hass, normalizeConfig({ device_id: "dev-a" }));

    expect(discovered.entityIds).toEqual({});
    expect(discovered.deviceId).toBe("dev-a");
  });

  it("discovers the base water heater entity without a configured entity anchor", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
        "sensor.dhe_connect_wasserfluss": state("4.2"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
        "sensor.dhe_connect_wasserfluss": registry("dev-a", "water_flow"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({}));

    expect(discovered.baseEntity).toBe("water_heater.dhe_connect_durchlauferhitzer");
    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_durchlauferhitzer");
    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_wasserfluss");
  });

  it("falls back to discovery when the explicit water heating override is stale", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
      },
      entities: {
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({ entities: { water_heating: "water_heater.old_dhe" } }),
    );

    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_durchlauferhitzer");
  });

  it("falls back to discovery when the explicit water heating override has the wrong domain", () => {
    const hass: HomeAssistant = {
      states: {
        "sensor.not_a_climate": state("electric"),
        "water_heater.dhe_connect_durchlauferhitzer": state("electric"),
      },
      entities: {
        "sensor.not_a_climate": registry("dev-a", "water_heating"),
        "water_heater.dhe_connect_durchlauferhitzer": registry("dev-a", "water_heating"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(
      hass,
      normalizeConfig({ entities: { water_heating: "sensor.not_a_climate" } }),
    );

    expect(discovered.entityIds.water_heating).toBe("water_heater.dhe_connect_durchlauferhitzer");
  });

  it("falls back to key suffixes without registry metadata", () => {
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe_connect_setpoint": state("electric"),
        "sensor.dhe_connect_water_flow": state("4.7"),
        "number.dhe_connect_bath_fill_target_volume": state("120"),
      },
      callService: async () => undefined,
    };

    const discovered = discoverEntities(hass, normalizeConfig({}));

    expect(discovered.entityIds.water_flow).toBe("sensor.dhe_connect_water_flow");
    expect(discovered.entityIds.bath_fill_target_volume).toBe(
      "number.dhe_connect_bath_fill_target_volume",
    );
  });
});

describe("DiscoveryCache", () => {
  it("shares the unsorted state projection across card instances", () => {
    const ownKeys = vi.fn(Reflect.ownKeys);
    const states = new Proxy<HomeAssistant["states"]>(Object.fromEntries(Array.from({ length: 10000 }, (_, index) =>
      [`sensor.fixture_${index}`, state("1")])), { ownKeys });
    const hass: HomeAssistant = { states, callService: async () => undefined };
    const discover = vi.spyOn(discoveryModule, "discoverEntities")
      .mockReturnValue({ entityIds: {}, definitions: [] });
    try {
      new DiscoveryCache().get(hass, normalizeConfig({}));
      new DiscoveryCache().get(hass, normalizeConfig({}));
      expect(ownKeys).toHaveBeenCalledOnce();
    } finally {
      discover.mockRestore();
    }
  });

  it("detects added and removed states without a registry update", () => {
    const config = normalizeConfig({ device_id: "dev-a" });
    const hass: HomeAssistant = {
      states: { "water_heater.dhe": state("electric") },
      entities: {
        "water_heater.dhe": registry("dev-a", "water_heating"),
        "sensor.power": registry("dev-a", "power"),
      },
      callService: async () => undefined,
    };
    const cache = new DiscoveryCache();
    expect(cache.get(hass, config).entityIds.power).toBeUndefined();
    hass.states = { ...hass.states, "sensor.power": state("1") };
    expect(cache.get(hass, config).entityIds.power).toBe("sensor.power");
    hass.states = { "water_heater.dhe": state("electric") };
    expect(cache.get(hass, config).entityIds.power).toBeUndefined();
  });

  it("skips redundant discovery when HA references and config are unchanged", () => {
    const config = normalizeConfig({ device_id: "dev-a" });
    const hass: HomeAssistant = {
      states: {
        "water_heater.dhe": state("electric"),
        "sensor.power": state("10"),
      },
      entities: {
        "water_heater.dhe": registry("dev-a", "water_heating"),
        "sensor.power": registry("dev-a", "power"),
      },
      callService: async () => undefined,
    };
    const cache = new DiscoveryCache();
    const discoverSpy = vi.spyOn(discoveryModule, "discoverEntities");
    try {
      const first = cache.get(hass, config);
      const second = cache.get(hass, config);

      expect(second).toBe(first);
      expect(discoverSpy).toHaveBeenCalledTimes(1);
    } finally {
      discoverSpy.mockRestore();
    }
  });

  it("reuses discovery across HA state updates when registry shape is unchanged", () => {
    const config = normalizeConfig({ device_id: "dev-a" });
    const firstHass: HomeAssistant = {
      states: {
        "water_heater.dhe": state("electric"),
        "sensor.power": state("10"),
      },
      entities: {
        "water_heater.dhe": registry("dev-a", "water_heating"),
        "sensor.power": registry("dev-a", "power"),
      },
      callService: async () => undefined,
    };
    const secondHass: HomeAssistant = {
      ...firstHass,
      states: {
        "water_heater.dhe": state("electric"),
        "sensor.power": state("12"),
      },
    };
    const cache = new DiscoveryCache();

    const first = cache.get(firstHass, config);
    const second = cache.get(secondHass, config);

    expect(second).toBe(first);
  });

  it("refreshes discovery when HA registry shape changes", () => {
    const config = normalizeConfig({ device_id: "dev-a" });
    const firstHass: HomeAssistant = {
      states: {
        "water_heater.dhe": state("electric"),
      },
      entities: {
        "water_heater.dhe": registry("dev-a", "water_heating"),
      },
      callService: async () => undefined,
    };
    const secondHass: HomeAssistant = {
      ...firstHass,
      states: {
        ...firstHass.states,
        "sensor.power": state("12"),
      },
      entities: {
        ...firstHass.entities,
        "sensor.power": registry("dev-a", "power"),
      },
    };
    const cache = new DiscoveryCache();

    const first = cache.get(firstHass, config);
    const second = cache.get(secondHass, config);

    expect(second).not.toBe(first);
    expect(second.entityIds.power).toBe("sensor.power");
  });

  it("keeps cache hits when registry/state key order changes only", () => {
    const config = normalizeConfig({ device_id: "dev-a" });
    const firstHass: HomeAssistant = {
      states: {
        "water_heater.dhe": state("electric"),
        "sensor.power": state("10"),
      },
      entities: {
        "water_heater.dhe": registry("dev-a", "water_heating"),
        "sensor.power": registry("dev-a", "power"),
      },
      callService: async () => undefined,
    };
    const secondHass: HomeAssistant = {
      ...firstHass,
      states: {
        "sensor.power": state("10"),
        "water_heater.dhe": state("electric"),
      },
      entities: {
        "sensor.power": registry("dev-a", "power"),
        "water_heater.dhe": registry("dev-a", "water_heating"),
      },
    };
    const cache = new DiscoveryCache();

    const first = cache.get(firstHass, config);
    const second = cache.get(secondHass, config);

    expect(second).toBe(first);
  });
});

function state(value: string) {
  return { state: value, attributes: {} };
}

function registry(
  deviceId: string,
  translationKey: string,
  overrides: Partial<NonNullable<HomeAssistant["entities"]>[string]> = {},
) {
  return {
    config_entry_id: "entry-a",
    device_id: deviceId,
    platform: INTEGRATION_DOMAIN,
    translation_key: translationKey,
    unique_id: `${INTEGRATION_DOMAIN}_entry_${translationKey}`,
    ...overrides,
  };
}
