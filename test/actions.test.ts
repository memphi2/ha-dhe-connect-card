import { describe, expect, it, vi } from "vitest";
import {
  adjustWaterHeaterTemperature,
  callEntityService,
  callWeatherService,
  waterHeaterTemperatureSettings,
  selectOption,
  setMediaVolume,
  setNumberValue,
  setWaterHeaterTemperature,
} from "../src/actions";
import type { HomeAssistant } from "../src/types";

describe("actions", () => {
  it("shares water-heater defaults between rendering and relative actions", async () => {
    expect(waterHeaterTemperatureSettings(undefined)).toEqual({ target: 38, min: 20, max: 60, step: 0.5 });
    const hass = mockHass();
    await adjustWaterHeaterTemperature(hass, "water_heater.dhe", undefined, 0.5);
    expect(hass.callService).toHaveBeenCalledWith("water_heater", "set_temperature", {
      entity_id: "water_heater.dhe", temperature: 38.5,
    });
  });

  it("reads the water-heater target attribute and uses its service domain", async () => {
    const hass = mockHass();
    const state = { state: "electric", attributes: { target_temperature: 41, min_temp: 30, max_temp: 50, target_temp_step: 0.5 } };
    expect(waterHeaterTemperatureSettings(state)).toEqual({ target: 41, min: 30, max: 50, step: 0.5 });
    await adjustWaterHeaterTemperature(hass, "water_heater.dhe", state, 0.5);
    expect(hass.callService).toHaveBeenCalledWith("water_heater", "set_temperature", {
      entity_id: "water_heater.dhe", temperature: 41.5,
    });
  });

  it("normalizes invalid water-heater bounds and steps consistently", () => {
    expect(waterHeaterTemperatureSettings({ state: "electric", attributes: { min_temp: 60, max_temp: 20, target_temp_step: 0 } }))
      .toEqual({ target: 38, min: 20, max: 60, step: 0.5 });
  });

  it.each([[60, 59.8], [20, 20.2]])("does not round %s outside device bounds", async (target, expected) => {
    const hass = mockHass();
    await setWaterHeaterTemperature(hass, "water_heater.dhe", {
      state: "electric", attributes: { min_temp: 20.2, max_temp: 59.8, target_temp_step: 0.5 },
    }, target);
    expect(hass.callService).toHaveBeenCalledWith("water_heater", "set_temperature", {
      entity_id: "water_heater.dhe", temperature: expected,
    });
  });

  it("rounds and clamps water-heater setpoints", async () => {
    const hass = mockHass();
    await adjustWaterHeaterTemperature(
      hass,
      "water_heater.dhe",
      {
        state: "electric",
        attributes: { temperature: 59.8, min_temp: 20, max_temp: 60, target_temp_step: 0.5 },
      },
      1,
    );
    expect(hass.callService).toHaveBeenCalledWith("water_heater", "set_temperature", {
      entity_id: "water_heater.dhe",
      temperature: 60,
    });
  });

  it("ignores invalid water-heater setpoint input", async () => {
    const hass = mockHass();
    await setWaterHeaterTemperature(hass, "water_heater.dhe", undefined, Number.NaN);
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("rounds number values to the entity step", async () => {
    const hass = mockHass();
    await setNumberValue(
      hass,
      "number.dhe",
      { state: "4", attributes: { min: 4, max: 15, step: 0.5 } },
      "4.74",
    );
    expect(hass.callService).toHaveBeenCalledWith("number", "set_value", {
      entity_id: "number.dhe",
      value: 4.5,
    });
  });

  it("ignores blank number input instead of coercing it to zero", async () => {
    const hass = mockHass();
    await setNumberValue(hass, "number.dhe", { state: "4", attributes: {} }, "");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("drops empty weather fields and casts numeric fields", async () => {
    const hass = mockHass();
    await callWeatherService(hass, "add_weather_favorite", {
      name: "Berlin",
      country_id: "34",
      result_number: "1",
      location_id: "",
    });
    expect(hass.callService).toHaveBeenCalledWith(
      "stiebel_dhe_connect",
      "add_weather_favorite",
      {
        name: "Berlin",
        country_id: 34,
        result_number: 1,
      },
    );
  });

  it("limits search weather payloads to the integration service schema", async () => {
    const hass = mockHass();
    await callWeatherService(
      hass,
      "search_weather_location",
      {
        name: "Berlin",
        country_id: "34",
        result_number: "7",
        location_id: "ignored",
      },
      "entry-a",
    );
    expect(hass.callService).toHaveBeenCalledWith(
      "stiebel_dhe_connect",
      "search_weather_location",
      {
        entry_id: "entry-a",
        name: "Berlin",
        country_id: 34,
      },
    );
  });

  it("drops invalid numeric weather fields", async () => {
    const hass = mockHass();
    await callWeatherService(hass, "select_weather_location", {
      name: "Berlin",
      country_id: "not-a-number",
      result_number: "also-bad",
      location_id: "location-id",
    });
    expect(hass.callService).toHaveBeenCalledWith(
      "stiebel_dhe_connect",
      "select_weather_location",
      {
        name: "Berlin",
        location_id: "location-id",
      },
    );
  });

  it("does not call unsupported weather services", async () => {
    const hass = mockHass();
    await callWeatherService(hass, "delete_everything", {
      name: "Berlin",
    });
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("ignores invalid media volume input", async () => {
    const hass = mockHass();
    await setMediaVolume(hass, "media_player.dhe", "not-a-number");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("ignores malformed entity ids in generic service calls", async () => {
    const hass = mockHass();
    await callEntityService(hass, "invalid_entity_id", "turn_on");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("trims entity ids before calling Home Assistant services", async () => {
    const hass = mockHass();
    await callEntityService(hass, "  switch.kettle  ", "toggle");
    expect(hass.callService).toHaveBeenCalledWith(
      "switch",
      "toggle",
      { entity_id: "switch.kettle" },
    );
  });

  it("ignores only truly empty select options", async () => {
    const hass = mockHass();
    await selectOption(hass, "select.dhe", "");
    expect(hass.callService).not.toHaveBeenCalled();
  });

  it("preserves select options exactly before calling Home Assistant", async () => {
    const hass = mockHass();
    await selectOption(hass, "select.dhe", " eco ");
    expect(hass.callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.dhe",
      option: " eco ",
    });
  });
});

function mockHass(): HomeAssistant {
  return {
    states: {},
    callService: vi.fn(async () => undefined),
  };
}
