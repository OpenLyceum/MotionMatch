import { PLAY_AREA_NODE_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * PlayAreaNode.ts
 *
 * The track the walker moves along: a 0–2 m strip with the motion sensor at the
 * origin, metre marks, and the figure itself.
 *
 * The two screens draw the same track. Only the figure differs — draggable on
 * the Simulation screen, sensor-driven on the other — so a student who has done
 * the mouse version recognises the sensor version immediately.
 */

import type { NumberProperty, TReadOnlyProperty } from "scenerystack/axon";
import { toFixed } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { StringUtils } from "scenerystack/phetcommon";
import {
  DragListener,
  KeyboardDragListener,
  KeyboardListener,
  Line,
  Node,
  Path,
  Rectangle,
  Text,
} from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import MotionMatchColors from "../../MotionMatchColors.js";
import { POSITION_RANGE_M, TRACK_HEIGHT, WALKER_HEIGHT } from "../../MotionMatchConstants.js";
import { LinearTransform } from "./LinearTransform.js";
import { MotionMatchHotkeyData, WALKING_SPEED_KEYS } from "./MotionMatchHotkeyData.js";
import { WalkerNode } from "./WalkerNode.js";

const TICK_LABEL_FONT = new PhetFont(PLAY_AREA_NODE_SETTINGS.TICK_LABEL_FONT_SIZE);

/** Pixels reserved at each end so the figure stays on the track at either limit. */
const EDGE_INSET: number = PLAY_AREA_NODE_SETTINGS.EDGE_INSET;

/** Baseline the figure stands on, measured from the top of the track. */
const GROUND_Y = TRACK_HEIGHT - 16;

/** Walking speeds for the arrow keys, in m/s, in the order of WALKING_SPEED_KEYS. */
const WALKING_SPEEDS_MPS: readonly number[] = PLAY_AREA_NODE_SETTINGS.WALKING_SPEEDS_MPS;
const DEFAULT_WALKING_SPEED_MPS =
  PLAY_AREA_NODE_SETTINGS.WALKING_SPEEDS_MPS[PLAY_AREA_NODE_SETTINGS.DEFAULT_WALKING_SPEED_INDEX];

const formatSpoken = (value: number) => toFixed(value, PLAY_AREA_NODE_SETTINGS.SPOKEN_DECIMAL_PLACES);

export type PlayAreaNodeOptions = {
  readonly width: number;
  /** Where the figure is, in metres from the sensor. */
  readonly positionProperty: TReadOnlyProperty<number>;
  /**
   * Present only on the Simulation screen: the same property, writable, so a
   * drag can move the figure. Its absence is what makes the sensor screen's
   * figure read-only.
   */
  readonly writablePositionProperty?: NumberProperty;
  readonly walkerAccessibleName: TReadOnlyProperty<string>;
  readonly walkerAccessibleHelpText: TReadOnlyProperty<string>;
  /** Called when a drag begins, so the screen can start the run. */
  readonly onDragStart?: () => void;
  /**
   * Whether the figure has a real position to stand at. On the sensor screen
   * there is none until the first echo comes back, and drawing the figure at 0 m
   * would park it inside the sensor and imply a measurement never taken.
   */
  readonly hasPositionProperty?: TReadOnlyProperty<boolean>;
};

export class PlayAreaNode extends Node {
  /** The figure, exposed so the ScreenView can put it in the pdomOrder. */
  public readonly walkerNode: WalkerNode;

  /** How fast the arrow keys walk the figure, in m/s. */
  private walkingSpeed: number = DEFAULT_WALKING_SPEED_MPS;

  private readonly disposePlayAreaNode: () => void;

  public constructor(providedOptions: PlayAreaNodeOptions) {
    super();

    const width = providedOptions.width;
    const transform = new LinearTransform(width, EDGE_INSET);
    const draggable = providedOptions.writablePositionProperty !== undefined;

    const track = new Rectangle(
      0,
      0,
      width,
      TRACK_HEIGHT,
      PLAY_AREA_NODE_SETTINGS.TRACK_CORNER_X,
      PLAY_AREA_NODE_SETTINGS.TRACK_CORNER_Y,
      {
        fill: MotionMatchColors.trackColorProperty,
      },
    );

    // Metre marks, labelled 0 through 2 — the same numbers as the chart's
    // position axis, so the two halves of the screen read as one system.
    const marks = new Node();
    for (let metres = POSITION_RANGE_M.min; metres <= POSITION_RANGE_M.max; metres += 1) {
      const x = transform.modelToViewX(metres);
      marks.addChild(
        new Line(x, GROUND_Y, x, GROUND_Y + 8, {
          stroke: MotionMatchColors.trackMarkColorProperty,
          lineWidth: 1,
        }),
      );
      marks.addChild(
        new Text(String(metres), {
          font: TICK_LABEL_FONT,
          fill: MotionMatchColors.trackMarkColorProperty,
          centerX: x,
          top: GROUND_Y + PLAY_AREA_NODE_SETTINGS.CONSTRUCTOR_TOP_OFFSET,
        }),
      );
    }

    const ground = new Line(0, GROUND_Y, width, GROUND_Y, {
      stroke: MotionMatchColors.trackMarkColorProperty,
      lineWidth: 1,
    });

    // The sensor sits at the origin and faces along the track, which is the
    // physical arrangement the activity sheet asks for.
    const sensorBody = new Rectangle(
      PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_X,
      PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_Y,
      PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_WIDTH,
      PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_HEIGHT,
      PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_CORNER_X,
      PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_CORNER_Y,
      {
        fill: MotionMatchColors.sensorBodyColorProperty,
        x: transform.modelToViewX(0),
        y: GROUND_Y - PLAY_AREA_NODE_SETTINGS.SENSOR_BODY_Y_OFFSET,
      },
    );
    const beam = new Path(
      new Shape()
        .moveTo(transform.modelToViewX(0) + 10, GROUND_Y - 14)
        .lineTo(width, GROUND_Y - 40)
        .lineTo(width, GROUND_Y + 12)
        .close(),
      { fill: MotionMatchColors.sensorBeamColorProperty },
    );

    this.walkerNode = new WalkerNode({
      accessibleName: providedOptions.walkerAccessibleName,
      accessibleHelpText: providedOptions.walkerAccessibleHelpText,
      draggable: draggable,
      ...(providedOptions.hasPositionProperty ? { visibleProperty: providedOptions.hasPositionProperty } : {}),
    });

    this.children = [track, beam, ground, marks, sensorBody, this.walkerNode];

    const positionListener = (metres: number) => {
      this.walkerNode.centerX = transform.modelToViewX(metres);
      this.walkerNode.top = GROUND_Y - WALKER_HEIGHT;
    };
    providedOptions.positionProperty.link(positionListener);

    const writable = providedOptions.writablePositionProperty;
    const listeners: { dispose(): void }[] = [];

    if (writable !== undefined) {
      const setFromViewX = (viewX: number) => {
        writable.value = POSITION_RANGE_M.constrainValue(transform.viewToModelX(viewX));
      };

      const dragListener = new DragListener({
        start: () => providedOptions.onDragStart?.(),
        drag: (event) => {
          setFromViewX(this.walkerNode.globalToParentPoint(event.pointer.point).x);
        },
      });
      this.walkerNode.addInputListener(dragListener);
      listeners.push(dragListener);

      // Keyboard parity: the figure is the sim's primary input, so it has to be
      // fully operable without a pointer. Locked to the one axis it can move on.
      const strings = StringManager.getInstance().getCommonA11yStrings();
      const announcePosition = () =>
        this.walkerNode.addAccessibleObjectResponse(
          StringUtils.fillIn(strings.walkerPositionStringProperty.value, { position: formatSpoken(writable.value) }),
        );

      const keyboardDragListener = new KeyboardDragListener({
        keyboardDragDirection: "leftRight",
        // The listener's speed is fixed once built, so it runs at 1 m/s and each
        // step is scaled by the walking speed in force.
        dragSpeed: transform.pixelsPerMetre,
        shiftDragSpeed: transform.pixelsPerMetre * PLAY_AREA_NODE_SETTINGS.SHIFT_SPEED_FACTOR,
        start: () => providedOptions.onDragStart?.(),
        drag: (_event, listener) => {
          writable.value = POSITION_RANGE_M.constrainValue(
            writable.value + (this.walkingSpeed * listener.modelDelta.x) / transform.pixelsPerMetre,
          );
        },
        end: announcePosition,
      });
      this.walkerNode.addInputListener(keyboardDragListener);
      listeners.push(keyboardDragListener);

      const walkingSpeedListener = new KeyboardListener({
        keyStringProperties: MotionMatchHotkeyData.WALKING_SPEED.keyStringProperties,
        fire: (_event, keysPressed) => {
          const speed = WALKING_SPEEDS_MPS[WALKING_SPEED_KEYS.indexOf(keysPressed)];
          if (speed !== undefined) {
            this.walkingSpeed = speed;
            this.walkerNode.addAccessibleObjectResponse(
              StringUtils.fillIn(strings.walkingSpeedStringProperty.value, { speed: formatSpoken(speed) }),
            );
          }
        },
        focus: announcePosition,
      });
      this.walkerNode.addInputListener(walkingSpeedListener);
      listeners.push(walkingSpeedListener);
    }

    this.disposePlayAreaNode = () => {
      providedOptions.positionProperty.unlink(positionListener);
      for (const listener of listeners) {
        listener.dispose();
      }
    };
  }

  public reset(): void {
    this.walkingSpeed = DEFAULT_WALKING_SPEED_MPS;
  }

  public override dispose(): void {
    this.disposePlayAreaNode();
    super.dispose();
  }
}
