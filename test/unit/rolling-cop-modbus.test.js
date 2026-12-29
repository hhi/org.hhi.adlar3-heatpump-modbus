/**
 * Average COP from reading to capability, for Aurora III.
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const START = Date.UTC(2026, 11, 20, 11);

const { ModbusCOPService } = require('../../.homeybuild/lib/aurora3/services/modbus-cop-service');

const waterFlow = { value: 1.2, unit: 'm³/h' };
const heatingMode = 'Heat';
const coolingMode = 'Cool';
const start = (context, settings = {}, externalPower = 1200) => {
  const clock = { now: START };
  context.mock.method(Date, 'now', () => clock.now);
  const capabilities = { adlar_external_power: externalPower };
  const store = {};
  const heat = { wh: 0 };
  const service = new ModbusCOPService({
    onHeat: (wh) => {
      heat.wh += wh;
    },
    device: {
      homey: { __: (key) => key },
      log: () => {},
      hasCapability: () => true,
      getSetting: (key) => ({ cop_calculation_enabled: true, ...settings })[key],
      getCapabilityValue: (key) => capabilities[key] ?? null,
      getStoreValue: (key) => store[key],
      setStoreValue: async (key, value) => {
        store[key] = structuredClone(value);
      },
      triggerFlowCard: async () => {},
    },
  });
  const run = async (minutes, {
    inlet = 30, outlet = 35, frequency = 45, defrosting = false, modeName = heatingMode, step = 5, flow = waterFlow,
  } = {}) => {
    for (let passed = 0; passed < minutes * 60; passed += step) {
      await service.processSnapshot({ // eslint-disable-line no-await-in-loop
        power: {},
        status: { defrosting, compressorOn: frequency > 0 },
        control: { modeName },
        sensors: {
          waterFlow: flow,
          retourTE1: { value: inlet },
          aanvoerTA: { value: outlet },
          compRunningFreq: { value: frequency },
        },
      }, (id, value) => {
        capabilities[id] = value;
      });
      clock.now += step * 1000;
    }
  };
  return {
    capabilities, run, service, heat,
  };
};

test('Aurora III: heating, defrosting, standstill and cooling in the daily COP', async (context) => {
  const { capabilities, run } = start(context);
  await run(55);
  await run(1);
  const heating = capabilities.adlar_cop_daily;
  assert.ok(Math.abs(heating - 5.81) < 0.02, String(heating));

  await run(10, { inlet: 30, outlet: 28, defrosting: true });
  await run(6, { frequency: 0 });
  const withDefrost = capabilities.adlar_cop_daily;
  assert.ok(withDefrost < heating - 1, String(withDefrost));

  await run(16 * 60, { frequency: 0, step: 10 });
  assert.equal(capabilities.adlar_cop_daily, withDefrost);
  await run(60, { inlet: 12, outlet: 7, modeName: coolingMode });
  assert.equal(capabilities.adlar_cop_daily, withDefrost);
  await run(9 * 60, { frequency: 0, step: 10 });
  assert.equal(capabilities.adlar_cop_daily, null);
  assert.equal(capabilities.adlar_cop_weekly, null);
});

test('Aurora III: a long reading interval set by the user counts in full', async (context) => {
  const { run, service } = start(context, { poll_superfast_s: 120 });
  await run(60, { step: 120 });
  await run(2, { frequency: 0, step: 120 });
  assert.equal(service.getRollingCOPCalculator().getDailyCOP().runtimeHours, 1);
});

test('Aurora III: SCOP follows the COP over the whole hour, not that just after a start', async (context) => {
  const { capabilities, run } = start(context);
  capabilities.adlar_external_ambient = 5;
  /* eslint-disable no-await-in-loop */
  for (let cycle = 0; cycle < 8; cycle++) {
    await run(1, { outlet: 31 });
    await run(39, { outlet: 35 });
    await run(50, { frequency: 0 });
  }
  /* eslint-enable no-await-in-loop */
  await run(6, { frequency: 0 });
  assert.ok(capabilities.adlar_cop_daily > 5, String(capabilities.adlar_cop_daily));
  assert.ok(Math.abs(capabilities.adlar_scop - capabilities.adlar_cop_daily) < 0.1,
    `SCOP ${capabilities.adlar_scop}, daily COP ${capabilities.adlar_cop_daily}`);
});

test('Aurora III: heat output and delivered heat', async (context) => {
  const { capabilities, run, heat } = start(context);
  await run(60);
  assert.equal(capabilities.adlar_thermal_power, 7); // 20 L/min × 5 °C
  const heating = heat.wh;
  assert.ok(Math.abs(heating - 6970) < 30, String(heating));

  await run(5, { inlet: 30, outlet: 28, defrosting: true });
  assert.equal(capabilities.adlar_thermal_power, 0);
  await run(1, { frequency: 0 });
  assert.equal(capabilities.adlar_thermal_power, 0);
  const net = heat.wh;
  assert.ok(net < heating - 200, String(net)); // defrosting took heat from the water

  await run(60, { inlet: 12, outlet: 7, modeName: coolingMode });
  assert.equal(capabilities.adlar_thermal_power, 7);
  await run(5, { flow: null });
  assert.equal(capabilities.adlar_thermal_power, null);
  assert.equal(heat.wh, net); // cooling does not count, nor does a missing flow
});

test('Aurora III: a gap in the measurements adds at most one minute of heat', async (context) => {
  const { run, heat } = start(context);
  await run(5, { step: 300 });
  await run(5, { step: 300 });
  assert.ok(Math.abs(heat.wh - 6970 / 60) < 1, String(heat.wh));
});

// The counter must follow the heat output sensor, whatever happens to the COP
for (const [name, settings, externalPower] of [
  ['with the defaults', {}, 1200],
  ['with the COP calculation off', { cop_calculation_enabled: false }, 1200],
  ['without a power measurement', {}, null],
  ['with a power meter that reports 0 W', {}, 0],
  ['with a COP above the maximum', {}, 200],
]) {
  test(`Aurora III: delivered heat follows the heat output ${name}`, async (context) => {
    const { capabilities, run, heat } = start(context, settings, externalPower);
    let expected = 0;
    for (const [minutes, outlet] of [[60, 35], [30, 32], [90, 36]]) {
      await run(minutes, { outlet }); // eslint-disable-line no-await-in-loop
      expected += (capabilities.adlar_thermal_power * 1000 * minutes) / 60;
    }
    assert.ok(expected > 15000, String(expected));
    assert.ok(Math.abs(heat.wh - expected) < expected * 0.01, `${heat.wh} instead of ${expected}`);
  });
}
