/**
 * Without a calculated advice adlar_simulated_target follows the current setpoint. It used to keep the setpoint from
 * the start, which looked like an advice and could be many degrees too high for anyone who controls the heat pump
 * outside this app. It must never become null: a null tag gives an error in Advanced Flow.
 */

'use strict';

/* eslint-disable mocha/handle-done-callback -- node:test passes a context, not a completion callback. */

const { test } = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'homey') return { Device: class {} };
  return originalLoad.call(this, request, parent, isMain);
};

const { AdaptiveControlService } = require('../../.homeybuild/lib/aurora3/services/adaptive-control-service');
const Aurora3Device = require('../../.homeybuild/drivers/intelligent-heatpump-modbus/device');

Module._load = originalLoad;

const ADVICE = 'adlar_simulated_target';

function createDevice({ enabled = true, settings = {} } = {}) {
  const store = { adaptive_control_enabled: enabled, adaptive_last_target: 45, adaptive_last_dps4: 45 };
  const capabilities = {
    target_temperature: 40,
    'target_temperature.indoor': 20,
    'measure_temperature.indoor': 20,
    'measure_temperature.outlet': 38,
    [ADVICE]: 45,
  };
  const device = {
    advice: [],
    capabilities,
    store,
    recommendations: 0,
    getName: () => 'Heat pump',
    getSetting: (key) => settings[key] ?? null,
    getSettings: () => settings,
    setSettings: async (values) => {
      Object.assign(settings, values);
    },
    getStoreValue: (key) => store[key] ?? null,
    setStoreValue: async (key, value) => {
      store[key] = value;
    },
    getCapabilityValue: (key) => capabilities[key] ?? null,
    hasCapability: (key) => key in capabilities,
    setCapabilityValue: async (key, value) => {
      if (key === ADVICE) device.advice.push(value);
      capabilities[key] = value;
    },
    getOutdoorTemperatureWithFallback: () => 5,
    log: () => {},
    error: () => {},
    homey: {
      __: (key) => key,
      i18n: { getLanguage: () => 'en' },
      clock: { getTimezone: () => 'UTC' },
      geolocation: { getLatitude: () => 52, getLongitude: () => 5 },
      setInterval: () => ({}),
      clearInterval: () => {},
      setTimeout: () => ({}),
      clearTimeout: () => {},
      notifications: { createNotification: async () => {} },
      flow: {
        getDeviceTriggerCard: (id) => ({
          trigger: async () => {
            if (id.startsWith('temperature_adjustment_recommended')) device.recommendations += 1;
          },
        }),
      },
    },
  };
  return device;
}

async function start(options) {
  const device = createDevice(options);
  const service = new AdaptiveControlService({ device, logger: () => {} });
  service.externalTemperature.isConfigured = () => true;
  service.externalTemperature.getIndoorTemperature = () => device.capabilities['measure_temperature.indoor'];
  device.staleness = 'fresh';
  service.externalTemperature.getIndoorStaleness = () => device.staleness;
  service.weatherForecast.startUpdates = () => {};
  await service.initialize();
  return { device, service };
}

const POSITIONAL = { settings: { adaptive_control_mode: 'positional_manual' } }; // default curve: 35 °C at 5 °C outside

test('Aurora III: while adaptive control is off the value follows the setpoint', async () => {
  const { device, service } = await start({ enabled: false });
  assert.strictEqual(device.capabilities[ADVICE], 40, 'not the stored 45');
  device.capabilities.target_temperature = 30;
  await service.showSetpointWithoutAdvice();
  assert.strictEqual(device.capabilities[ADVICE], 30);
  device.capabilities.target_temperature = null;
  await service.showSetpointWithoutAdvice();
  assert.strictEqual(device.capabilities[ADVICE], 30, 'never null');
});

test('Aurora III: a calculated advice stays when the setpoint changes, and ends when control stops', async () => {
  const { device, service } = await start(POSITIONAL);
  await service.executeControlCycle();
  assert.strictEqual(device.capabilities[ADVICE], 35);
  device.capabilities.target_temperature = 30;
  await service.showSetpointWithoutAdvice();
  assert.strictEqual(device.capabilities[ADVICE], 35);
  await service.stop();
  assert.strictEqual(device.capabilities[ADVICE], 30);
});

for (const missing of ['measure_temperature.indoor', 'target_temperature.indoor', 'error']) {
  test(`Aurora III: a cycle without a calculation (${missing}) drops the previous advice`, async () => {
    const { device, service } = await start(POSITIONAL);
    await service.executeControlCycle();
    const { recommendations } = device;
    const original = service._getControlParams;
    if (missing === 'error') {
      service._getControlParams = () => {
        throw new Error('test');
      };
    } else device.capabilities[missing] = null;
    device.capabilities.target_temperature = 30;
    await service.executeControlCycle();
    assert.strictEqual(device.capabilities[ADVICE], 30);

    service._getControlParams = original;
    device.capabilities['measure_temperature.indoor'] = 20;
    device.capabilities['target_temperature.indoor'] = 20;
    await service.executeControlCycle();
    assert.strictEqual(device.capabilities[ADVICE], 35);
    assert.strictEqual(device.recommendations, recommendations, 'the same advice is not reported again');
  });
}

test('Aurora III: an unchanged indoor temperature drops the classic advice, not the curve', async () => {
  const classic = await start();
  classic.device.staleness = 'stale';
  classic.device.capabilities.target_temperature = 30;
  await classic.service.executeControlCycle();
  assert.strictEqual(classic.device.capabilities[ADVICE], 30);

  const positional = await start(POSITIONAL);
  positional.device.staleness = 'stale';
  positional.device.advice.length = 0;
  await positional.service.executeControlCycle();
  await positional.service.executeControlCycle();
  assert.deepStrictEqual([...new Set(positional.device.advice)], [35], 'no setpoint in between');
});

const settle = () => new Promise((resolve) => {
  setImmediate(resolve);
});

test('Aurora III: a setpoint changed outside the app reaches the value through the snapshot', async () => {
  const { device, service } = await start({ enabled: false });
  const instance = Object.assign(Object.create(Aurora3Device.prototype), device, {
    logger: { debug: () => {}, info: () => {} },
    coordinator: { getAdaptiveControl: () => service },
  });
  instance.applyModbusSnapshot({
    sourcePollGroup: 'medium',
    control: {
      on: true, heatingSetpointC: 31, coolingSetpointC: 18, dhwSetpointC: 50, floorSetpointC: 28, mode: 1,
    },
    status: { activeFaults: [] },
    sensors: {},
  });
  await settle();
  assert.strictEqual(device.capabilities.target_temperature, 31);
  assert.strictEqual(device.capabilities[ADVICE], 31);
});
