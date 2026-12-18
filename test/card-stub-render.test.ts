import { describe, expect, it } from "vitest";
import { DheConnectCard, entity, registry } from "./helpers/card";

describe("DheConnectCard stub config rendering", () => {
  it("does not use water heater entities as stub config anchors", () => {
    const config = DheConnectCard.getStubConfig({
      states: {
        "water_heater.disabled_dhe": entity("electric"),
        "water_heater.hidden_dhe": entity("electric"),
        "water_heater.enabled_dhe": entity("electric"),
      },
      entities: {
        "water_heater.disabled_dhe": { disabled_by: "user" },
        "water_heater.hidden_dhe": { hidden_by: "user" },
        "water_heater.enabled_dhe": registry("dev-a", "water_heating"),
      },
      callService: async () => undefined,
    });

    expect(config.device_id).toBe("dev-a");
    expect("entity" in config).toBe(false);
  });

  it("prefers discovered DHE water heater entities in the stub config", () => {
    const config = DheConnectCard.getStubConfig({
      states: {
        "water_heater.living_room": entity("electric"),
        "water_heater.dhe_connect_durchlauferhitzer": entity("electric"),
      },
      entities: {
        "water_heater.living_room": { platform: "generic_thermostat" },
        "water_heater.dhe_connect_durchlauferhitzer": {
          device_id: "dev-b",
          platform: "stiebel_dhe_connect",
          translation_key: "water_heating",
        },
      },
      callService: async () => undefined,
    });

    expect(config.device_id).toBe("dev-b");
    expect("entity" in config).toBe(false);
  });
});
