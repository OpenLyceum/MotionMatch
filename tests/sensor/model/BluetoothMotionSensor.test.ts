/**
 * The Bluetooth client against a mocked GATT server.
 *
 * What matters here is what is left behind: a read that never comes back must
 * not block the next one, and a dropped or closed link must leave no listener
 * on a BluetoothDevice the browser will hand out again.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BluetoothMotionSensor } from "../../../src/common/model/hardware/BluetoothMotionSensor.js";

const READ_ANSWER = new Uint8Array([0xc0, 0x00, 0x05, 0xe8, 0x03]);

/** An EventTarget that counts its listeners. */
class CountingTarget extends EventTarget {
  public listenerCount = 0;
  public override addEventListener(...args: Parameters<EventTarget["addEventListener"]>): void {
    this.listenerCount += 1;
    super.addEventListener(...args);
  }
  public override removeEventListener(...args: Parameters<EventTarget["removeEventListener"]>): void {
    this.listenerCount -= 1;
    super.removeEventListener(...args);
  }
}

class FakeCharacteristic extends CountingTarget {
  public value: DataView | null = null;
  public startNotifications = () => Promise.resolve(this);
  public stopNotifications = () => Promise.resolve(this);
  public writeValueWithoutResponse = () => Promise.resolve();
  public notify(packet: Uint8Array): void {
    this.value = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
    this.dispatchEvent(new Event("characteristicvaluechanged"));
  }
}

class FakeBluetoothDevice extends CountingTarget {
  public readonly name = "Motion 123-456>1";
  public readonly characteristic = new FakeCharacteristic();
  public readonly gatt = {
    connected: false,
    connect: () => {
      this.gatt.connected = true;
      return Promise.resolve(this.gatt);
    },
    disconnect: () => {
      this.gatt.connected = false;
    },
    getPrimaryService: () => Promise.resolve({ getCharacteristic: () => Promise.resolve(this.characteristic) }),
  };
}

describe("BluetoothMotionSensor", () => {
  let device: FakeBluetoothDevice;
  let onUnexpectedDisconnect: ReturnType<typeof vi.fn<() => void>>;
  let sensor: BluetoothMotionSensor;

  beforeEach(async () => {
    device = new FakeBluetoothDevice();
    vi.stubGlobal("navigator", { bluetooth: { requestDevice: () => Promise.resolve(device) } });
    onUnexpectedDisconnect = vi.fn<() => void>();
    sensor = new BluetoothMotionSensor(onUnexpectedDisconnect);
    await sensor.connect();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reads one echo time", async () => {
    const read = sensor.readEchoTime();
    await vi.advanceTimersByTimeAsync(0);
    device.characteristic.notify(READ_ANSWER);
    await expect(read).resolves.toBe(1000);
  });

  it("gives up on a silent device soon enough to read again within a run", async () => {
    const silent = expect(sensor.readEchoTime()).rejects.toThrow("Timed out");
    await vi.advanceTimersByTimeAsync(500);
    await silent;

    const next = sensor.readEchoTime();
    await vi.advanceTimersByTimeAsync(0);
    device.characteristic.notify(READ_ANSWER);
    await expect(next).resolves.toBe(1000);
  });

  it("leaves no listener and no link behind after a disconnect", async () => {
    await sensor.disconnect();
    expect(device.gatt.connected).toBe(false);
    expect(device.listenerCount).toBe(0);
    expect(device.characteristic.listenerCount).toBe(0);
  });

  it("reports a dropped link once, and can then be cleaned up", async () => {
    device.gatt.connected = false;
    device.dispatchEvent(new Event("gattserverdisconnected"));
    expect(onUnexpectedDisconnect).toHaveBeenCalledOnce();
    await sensor.disconnect();
    device.dispatchEvent(new Event("gattserverdisconnected"));
    expect(onUnexpectedDisconnect).toHaveBeenCalledOnce();
    expect(device.listenerCount).toBe(0);
    expect(device.characteristic.listenerCount).toBe(0);
  });
});
