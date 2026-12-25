import { SENSOR_PANEL_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * SensorPanel.ts
 *
 * The Motion Sensor screen's connection control: status, Connect / Disconnect, and
 * whatever went wrong.
 *
 * ── Two rules carried over from RadioactivityAndStatistics ────────────────────
 * 1. The status is a coloured dot **and** a text label. Colour alone never
 *    carries the meaning.
 * 2. When a transport is unavailable there is **no** Connect button for it,
 *    rather than a disabled one — and when neither works, a sentence saying why
 *    and what to do instead. A greyed-out button invites clicking and explains
 *    nothing.
 *
 * ── One button per transport ──────────────────────────────────────────────────
 * Bluetooth and USB reach the same sensor, and the browser demands a user
 * gesture either way, so the choice is the click itself rather than a setting
 * made beforehand. Each button is shown only where its API exists.
 */

import type { TReadOnlyProperty } from "scenerystack/axon";
import { DerivedProperty, PatternStringProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { Circle, HBox, RichText, Text, VBox } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { RectangularPushButton } from "scenerystack/sun";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS, LIGHT_SURFACE_TEXT_FILL } from "../../common/MotionMatchButtonOptions.js";
import { MotionMatchPanel } from "../../common/MotionMatchPanel.js";
import type { SensorA11yStrings } from "../../i18n/StringManager.js";
import { StringManager } from "../../i18n/StringManager.js";
import MotionMatchColors from "../../MotionMatchColors.js";
import { CONTROL_PANEL_WIDTH } from "../../MotionMatchConstants.js";
import { ConnectionState } from "../model/ConnectionState.js";
import {
  type MotionSensorSource,
  SensorError,
  SensorTransport,
  type SensorTransportValue,
} from "../model/MotionSensorSource.js";
import { BluetoothStatus, getBluetoothStatus, isWebUsbAvailable } from "../model/transportSupport.js";

const LABEL_FONT = new PhetFont(SENSOR_PANEL_SETTINGS.LABEL_FONT_SIZE);
const MESSAGE_FONT = new PhetFont(SENSOR_PANEL_SETTINGS.MESSAGE_FONT_SIZE);

export type SensorPanelOptions = {
  readonly source: MotionSensorSource;
  readonly a11y: SensorA11yStrings;
  /** Whether to show the raw reading; from Preferences → Simulation. */
  readonly showDiagnosticsProperty: TReadOnlyProperty<boolean>;
};

export class SensorPanel extends MotionMatchPanel {
  /** Null when Web Bluetooth is unavailable, so there is nothing to focus. */
  public readonly connectButton: RectangularPushButton | null;

  /** Null when WebUSB is unavailable. */
  public readonly connectUsbButton: RectangularPushButton | null;

  public readonly disconnectButton: RectangularPushButton;

  private readonly disposeSensorPanel: () => void;

  public constructor(providedOptions: SensorPanelOptions) {
    const source = providedOptions.source;
    const a11y = providedOptions.a11y;
    const strings = StringManager.getInstance();
    const sensorStrings = strings.getSensorStrings();

    const status = getBluetoothStatus();
    const bluetoothAvailable = status === BluetoothStatus.AVAILABLE;
    const usbAvailable = isWebUsbAvailable();

    const statusTextProperty = new DerivedProperty(
      [
        source.connectionStateProperty,
        sensorStrings.statusDisconnectedStringProperty,
        sensorStrings.statusConnectingStringProperty,
        sensorStrings.statusConnectedStringProperty,
        sensorStrings.statusErrorStringProperty,
      ],
      (state, disconnected, connecting, connected, errored) => {
        switch (state) {
          case ConnectionState.CONNECTING:
            return connecting;
          case ConnectionState.CONNECTED:
            return connected;
          case ConnectionState.ERROR:
            return errored;
          default:
            return disconnected;
        }
      },
    );

    const statusColorProperty = new DerivedProperty(
      [
        source.connectionStateProperty,
        MotionMatchColors.statusDisconnectedColorProperty,
        MotionMatchColors.statusConnectingColorProperty,
        MotionMatchColors.statusConnectedColorProperty,
        MotionMatchColors.statusErrorColorProperty,
      ],
      (state, disconnected, connecting, connected, errored) => {
        switch (state) {
          case ConnectionState.CONNECTING:
            return connecting;
          case ConnectionState.CONNECTED:
            return connected;
          case ConnectionState.ERROR:
            return errored;
          default:
            return disconnected;
        }
      },
    );

    const statusText = new Text(statusTextProperty, {
      font: LABEL_FONT,
      fill: MotionMatchColors.textColorProperty,
      maxWidth: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.STATUS_ROW_MAX_WIDTH_OFFSET,
    });
    const statusDot = new Circle(SENSOR_PANEL_SETTINGS.STATUS_DOT_RADIUS, { fill: statusColorProperty });
    const statusRow = new HBox({
      spacing: SENSOR_PANEL_SETTINGS.STATUS_ROW_SPACING,
      children: [statusDot, statusText],
    });

    const isDisconnectedProperty = new DerivedProperty(
      [source.connectionStateProperty],
      (state) => state !== ConnectionState.CONNECTED,
    );
    const isConnectedProperty = new DerivedProperty(
      [source.connectionStateProperty],
      (state) => state === ConnectionState.CONNECTED,
    );

    const buttonLabels: Text[] = [];
    const createConnectButton = (
      transport: SensorTransportValue,
      labelProperty: TReadOnlyProperty<string>,
      accessibleNameProperty: TReadOnlyProperty<string>,
    ) => {
      const label = new Text(labelProperty, {
        font: LABEL_FONT,
        fill: LIGHT_SURFACE_TEXT_FILL,
      });
      buttonLabels.push(label);
      return new RectangularPushButton({
        ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
        content: label,
        // Deliberately not async: the browser must still see this call stack
        // as part of the user gesture, and connect() reports failure through
        // Properties rather than by rejecting.
        listener: () => {
          source.connect(transport).catch(() => undefined);
        },
        accessibleName: accessibleNameProperty,
        visibleProperty: isDisconnectedProperty,
      });
    };

    const connectButton = bluetoothAvailable
      ? createConnectButton(
          SensorTransport.BLUETOOTH,
          sensorStrings.connectBluetoothStringProperty,
          a11y.controls.connectBluetoothButtonStringProperty,
        )
      : null;

    const connectUsbButton = usbAvailable
      ? createConnectButton(
          SensorTransport.USB,
          sensorStrings.connectUsbStringProperty,
          a11y.controls.connectUsbButtonStringProperty,
        )
      : null;

    const disconnectLabel = new Text(sensorStrings.disconnectStringProperty, {
      font: LABEL_FONT,
      fill: LIGHT_SURFACE_TEXT_FILL,
    });
    buttonLabels.push(disconnectLabel);
    const disconnectButton = new RectangularPushButton({
      ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
      content: disconnectLabel,
      listener: () => {
        source.disconnect().catch(() => undefined);
      },
      accessibleName: a11y.controls.disconnectButtonStringProperty,
      visibleProperty: isConnectedProperty,
    });

    const deviceNameProperty = new DerivedProperty([source.deviceNameProperty], (name) => name ?? "");
    const hasDeviceNameProperty = new DerivedProperty([source.deviceNameProperty], (name) => name !== null);
    const deviceNameText = new Text(deviceNameProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.textColorProperty,
      visibleProperty: hasDeviceNameProperty,
      maxWidth: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.DEVICE_NAME_TEXT_MAX_WIDTH_OFFSET,
    });

    // Every failure gets a localized sentence. The browser's own error text is
    // English and often a raw DOMException message, so it is left to diagnostics.
    const errorTextProperty = new DerivedProperty(
      [
        source.errorProperty,
        sensorStrings.connectFailedStringProperty,
        sensorStrings.notRespondingStringProperty,
        sensorStrings.lostConnectionStringProperty,
      ],
      (error, connectFailed, notResponding, lostConnection) => {
        switch (error) {
          case SensorError.CONNECT_FAILED:
            return connectFailed;
          case SensorError.NOT_RESPONDING:
            return notResponding;
          case SensorError.DISCONNECTED:
            return lostConnection;
          default:
            return "";
        }
      },
    );
    const hasErrorProperty = new DerivedProperty([source.errorProperty], (error) => error !== null);
    const errorText = new RichText(errorTextProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.statusErrorColorProperty,
      visibleProperty: hasErrorProperty,
      lineWrap: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.ERROR_TEXT_LINE_WRAP_OFFSET,
    });

    // Only when neither transport is reachable: with one of them working there
    // is a button to press, and a sentence about the other would be noise.
    const unavailableText = new RichText(
      status === BluetoothStatus.INSECURE_CONTEXT
        ? sensorStrings.unavailableInsecureStringProperty
        : sensorStrings.unavailableBrowserStringProperty,
      {
        font: MESSAGE_FONT,
        fill: MotionMatchColors.textColorProperty,
        visible: !(bluetoothAvailable || usbAvailable),
        lineWrap: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.UNAVAILABLE_TEXT_LINE_WRAP_OFFSET,
      },
    );

    const formattedPositionProperty = new DerivedProperty([source.sensorPositionProperty], (metres) =>
      StringUtils.toFixedLTR(metres, 3),
    );
    const rawPositionProperty = new PatternStringProperty(sensorStrings.rawPositionPatternStringProperty, {
      position: formattedPositionProperty,
    });
    const diagnosticsText = new Text(rawPositionProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.textColorProperty,
      visibleProperty: providedOptions.showDiagnosticsProperty,
      maxWidth: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.DIAGNOSTICS_TEXT_MAX_WIDTH_OFFSET,
    });

    // Verbatim device output, for telling a real zero reading (nothing in front
    // of the sensor) apart from a device that is answering nothing at all.
    const measurementListText = new Text(source.measurementListProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.textColorProperty,
      visibleProperty: providedOptions.showDiagnosticsProperty,
      maxWidth: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.MEASUREMENT_LIST_TEXT_MAX_WIDTH_OFFSET,
    });
    const rawReadingText = new Text(source.diagnosticsProperty, {
      font: MESSAGE_FONT,
      fill: MotionMatchColors.textColorProperty,
      visibleProperty: providedOptions.showDiagnosticsProperty,
      maxWidth: CONTROL_PANEL_WIDTH - SENSOR_PANEL_SETTINGS.RAW_READING_TEXT_MAX_WIDTH_OFFSET,
    });

    const content = new VBox({
      align: "left",
      spacing: SENSOR_PANEL_SETTINGS.CONSTRUCTOR_SPACING,
      preferredWidth: CONTROL_PANEL_WIDTH - 24,
      stretch: true,
      children: [
        statusRow,
        deviceNameText,
        ...(connectButton === null ? [] : [connectButton]),
        ...(connectUsbButton === null ? [] : [connectUsbButton]),
        disconnectButton,
        unavailableText,
        errorText,
        diagnosticsText,
        measurementListText,
        rawReadingText,
      ],
    });

    super(content, { minWidth: CONTROL_PANEL_WIDTH });

    this.connectButton = connectButton;
    this.connectUsbButton = connectUsbButton;
    this.disconnectButton = disconnectButton;

    this.disposeSensorPanel = () => {
      connectButton?.dispose();
      connectUsbButton?.dispose();
      disconnectButton.dispose();
      for (const label of buttonLabels) {
        label.dispose();
      }
      statusDot.dispose();
      statusText.dispose();
      statusRow.dispose();
      deviceNameText.dispose();
      unavailableText.dispose();
      errorText.dispose();
      diagnosticsText.dispose();
      measurementListText.dispose();
      rawReadingText.dispose();
      content.dispose();
      for (const property of [
        statusTextProperty,
        statusColorProperty,
        isDisconnectedProperty,
        isConnectedProperty,
        deviceNameProperty,
        hasDeviceNameProperty,
        errorTextProperty,
        hasErrorProperty,
        rawPositionProperty,
        formattedPositionProperty,
      ]) {
        property.dispose();
      }
    };
  }

  public override dispose(): void {
    this.disposeSensorPanel();
    super.dispose();
  }
}
