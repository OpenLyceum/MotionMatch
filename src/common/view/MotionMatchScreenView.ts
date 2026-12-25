import { MOTION_MATCH_SCREEN_VIEW_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * MotionMatchScreenView.ts
 *
 * The one view both screens use.
 *
 * The Simulation screen and the Motion Sensor screen differ only in where
 * position comes from, so they share a view rather than each owning a
 * near-copy. Two options carry the whole difference: a writable position
 * property makes the walker draggable, and a sensor source adds the connection
 * panel. Everything else — chart, track, curve chooser, run controls — is
 * identical by construction, which is what makes a student's second screen feel
 * like the same activity with real hardware attached.
 */

import { BooleanProperty, type NumberProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { type EmptySelfOptions, optionize } from "scenerystack/phet-core";
import { HBox, Line, Node, Rectangle, type TColor, Text, VBox } from "scenerystack/scenery";
import { PhetFont, ResetAllButton } from "scenerystack/scenery-phet";
import { ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { Checkbox } from "scenerystack/sun";
import { FLAT_RESET_ALL_BUTTON_OPTIONS } from "../../common/MotionMatchButtonOptions.js";
import type { ScreenA11yStrings, SensorA11yStrings } from "../../i18n/StringManager.js";
import { StringManager } from "../../i18n/StringManager.js";
import MotionMatchColors from "../../MotionMatchColors.js";
import { CHART_WIDTH, SCREEN_VIEW_MARGIN } from "../../MotionMatchConstants.js";
import type { MotionMatchModel } from "../model/MotionMatchModel.js";
import type { MotionSensorSource } from "../model/MotionSensorSource.js";
import { MatchChartNode } from "./MatchChartNode.js";
import { MotionDiagramNode } from "./MotionDiagramNode.js";
import { PlayAreaNode } from "./PlayAreaNode.js";
import { ProfileControl } from "./ProfileControl.js";
import { RunControl } from "./RunControl.js";
import { ScoreCardNode } from "./ScoreCardNode.js";
import { SensorPanel } from "./SensorPanel.js";

const LEGEND_FONT = new PhetFont(MOTION_MATCH_SCREEN_VIEW_SETTINGS.LEGEND_FONT_SIZE);

type MotionMatchScreenViewSelfOptions = {
  readonly a11y: ScreenA11yStrings;
  /** Present on the Simulation screen only; makes the walker draggable. */
  readonly writablePositionProperty?: NumberProperty;
  /** Present on the Motion Sensor screen only; adds the connection panel. */
  readonly sensorSource?: MotionSensorSource;
  readonly sensorA11y?: SensorA11yStrings;
  readonly showDiagnosticsProperty?: TReadOnlyProperty<boolean>;
  readonly showMotionDescriptionsProperty: TReadOnlyProperty<boolean>;
};

export type MotionMatchScreenViewOptions = MotionMatchScreenViewSelfOptions & ScreenViewOptions;

export class MotionMatchScreenView extends ScreenView {
  private readonly chartNode: MatchChartNode;
  private readonly playAreaNode: PlayAreaNode;
  private readonly model: MotionMatchModel;
  private readonly showMotionDiagramProperty: BooleanProperty;
  private readonly showGraphPointsProperty: BooleanProperty;
  private readonly showVelocityVectorsProperty: BooleanProperty;
  private readonly writablePositionProperty: NumberProperty | undefined;
  private readonly disposeMotionMatchScreenView: () => void;

  public constructor(model: MotionMatchModel, providedOptions: MotionMatchScreenViewOptions) {
    const options = optionize<MotionMatchScreenViewOptions, EmptySelfOptions, ScreenViewOptions>()({}, providedOptions);
    super(options);

    const a11y = providedOptions.a11y;
    this.model = model;
    this.writablePositionProperty = providedOptions.writablePositionProperty;
    const strings = StringManager.getInstance();
    const legendStrings = strings.getLegendStrings();
    const showGraphPointsProperty = new BooleanProperty(false);
    const showVelocityVectorsProperty = new BooleanProperty(false);

    this.addChild(
      new Rectangle(0, 0, this.layoutBounds.width, this.layoutBounds.height, {
        fill: MotionMatchColors.backgroundColorProperty,
      }),
    );

    // The combo box's popup has to be added above everything else, so it gets
    // its own layer created before the controls that fill it.
    const comboBoxListParent = new Node();

    const chartNode = new MatchChartNode(model, showGraphPointsProperty);
    chartNode.left = SCREEN_VIEW_MARGIN;
    chartNode.top = SCREEN_VIEW_MARGIN;
    this.chartNode = chartNode;
    this.addChild(chartNode);

    // Dash pattern in the swatch matches the dash pattern on the chart, so the
    // legend is readable in greyscale and by a colour-blind student.
    const legend = new HBox({
      spacing: MOTION_MATCH_SCREEN_VIEW_SETTINGS.LEGEND_SPACING,
      children: [
        MotionMatchScreenView.createLegendEntry(
          legendStrings.targetStringProperty,
          MotionMatchColors.targetCurveColorProperty,
          [6, 4],
        ),
        MotionMatchScreenView.createLegendEntry(
          legendStrings.yoursStringProperty,
          MotionMatchColors.traceColorProperty,
          [],
        ),
      ],
      left: SCREEN_VIEW_MARGIN + MOTION_MATCH_SCREEN_VIEW_SETTINGS.LEGEND_LEFT_OFFSET,
      top: chartNode.bottom + MOTION_MATCH_SCREEN_VIEW_SETTINGS.LEGEND_TOP_OFFSET,
    });
    this.addChild(legend);

    const playAreaNode = new PlayAreaNode({
      width: CHART_WIDTH,
      positionProperty: model.source.positionProperty,
      ...(providedOptions.writablePositionProperty
        ? { writablePositionProperty: providedOptions.writablePositionProperty }
        : {}),
      walkerAccessibleName: a11y.controls.walkerStringProperty,
      walkerAccessibleHelpText: a11y.controls.walkerHelpStringProperty,
      ...(providedOptions.sensorSource
        ? { hasPositionProperty: providedOptions.sensorSource.hasPositionProperty }
        : {}),
    });
    playAreaNode.left = SCREEN_VIEW_MARGIN;
    playAreaNode.top = legend.bottom + MOTION_MATCH_SCREEN_VIEW_SETTINGS.CONSTRUCTOR_TOP_OFFSET;
    this.addChild(playAreaNode);
    this.playAreaNode = playAreaNode;

    // On the pointer-driven simulation screen, begin each selected challenge
    // at the target's exact position at t = 0. The sensor screen has no
    // writable position property, so this remains a simulation-only behavior.
    const syncWalkerToTarget = () => {
      if (providedOptions.writablePositionProperty) {
        providedOptions.writablePositionProperty.value = model.profileProperty.value.position(0);
      }
    };
    if (providedOptions.writablePositionProperty) {
      syncWalkerToTarget();
      model.profileProperty.lazyLink(syncWalkerToTarget);
    }

    const showMotionDiagramProperty = new BooleanProperty(false);
    this.showMotionDiagramProperty = showMotionDiagramProperty;
    this.showGraphPointsProperty = showGraphPointsProperty;
    this.showVelocityVectorsProperty = showVelocityVectorsProperty;
    const motionDiagramNode = new MotionDiagramNode(
      model,
      CHART_WIDTH,
      showMotionDiagramProperty,
      showVelocityVectorsProperty,
    );
    motionDiagramNode.left = SCREEN_VIEW_MARGIN;
    motionDiagramNode.top = playAreaNode.bottom + MOTION_MATCH_SCREEN_VIEW_SETTINGS.CONSTRUCTOR_TOP_OFFSET;
    this.addChild(motionDiagramNode);

    const profileControl = new ProfileControl({
      profileProperty: model.profileProperty,
      graphModeProperty: model.graphModeProperty,
      listParent: comboBoxListParent,
      comboBoxAccessibleName: a11y.controls.profileComboBoxStringProperty,
      comboBoxAccessibleHelpText: a11y.controls.profileComboBoxHelpStringProperty,
      graphModeAccessibleName: a11y.controls.graphModeRadioStringProperty,
      showMotionDescriptionsProperty: providedOptions.showMotionDescriptionsProperty,
    });

    const runControl = new RunControl(model, a11y);

    const motionDiagramCheckbox = new Checkbox(
      showMotionDiagramProperty,
      new Text(strings.getMotionDiagramStrings().showDiagramStringProperty, {
        font: LEGEND_FONT,
        fill: MotionMatchColors.textColorProperty,
        maxWidth: MOTION_MATCH_SCREEN_VIEW_SETTINGS.MOTION_DIAGRAM_CHECKBOX_MAX_WIDTH,
      }),
      { accessibleName: strings.getMotionDiagramStrings().showDiagramStringProperty },
    );
    const graphPointsCheckbox = new Checkbox(
      showGraphPointsProperty,
      new Text(strings.getMotionDiagramStrings().showGraphPointsStringProperty, {
        font: LEGEND_FONT,
        fill: MotionMatchColors.textColorProperty,
        maxWidth: MOTION_MATCH_SCREEN_VIEW_SETTINGS.GRAPH_POINTS_CHECKBOX_MAX_WIDTH,
      }),
      {
        accessibleName: strings.getMotionDiagramStrings().showGraphPointsStringProperty,
      },
    );
    const velocityVectorsCheckbox = new Checkbox(
      showVelocityVectorsProperty,
      new Text(strings.getMotionDiagramStrings().showVelocityVectorsStringProperty, {
        font: LEGEND_FONT,
        fill: MotionMatchColors.textColorProperty,
        maxWidth: MOTION_MATCH_SCREEN_VIEW_SETTINGS.VELOCITY_VECTORS_CHECKBOX_MAX_WIDTH,
      }),
      {
        accessibleName: strings.getMotionDiagramStrings().showVelocityVectorsStringProperty,
        enabledProperty: showMotionDiagramProperty,
      },
    );
    const motionDiagramControl = new VBox({
      align: "left",
      spacing: MOTION_MATCH_SCREEN_VIEW_SETTINGS.MOTION_DIAGRAM_CONTROL_SPACING,
      children: [
        motionDiagramCheckbox,
        new HBox({
          spacing: MOTION_MATCH_SCREEN_VIEW_SETTINGS.VELOCITY_VECTORS_INDENT_SPACING,
          children: [
            new Rectangle(0, 0, MOTION_MATCH_SCREEN_VIEW_SETTINGS.MOTION_DIAGRAM_CONTROL_WIDTH, 1, {
              fill: null,
              stroke: null,
              pickable: false,
            }),
            velocityVectorsCheckbox,
          ],
        }),
        // Not indented: it is about the graph, with or without the diagram.
        graphPointsCheckbox,
      ],
    });

    const sensorSource = providedOptions.sensorSource;
    const sensorA11y = providedOptions.sensorA11y;
    const showDiagnosticsProperty = providedOptions.showDiagnosticsProperty;
    const sensorPanel =
      sensorSource && sensorA11y && showDiagnosticsProperty
        ? new SensorPanel({
            source: sensorSource,
            a11y: sensorA11y,
            showDiagnosticsProperty: showDiagnosticsProperty,
          })
        : null;

    const controlColumn = new VBox({
      align: "left",
      spacing: MOTION_MATCH_SCREEN_VIEW_SETTINGS.CONTROL_COLUMN_SPACING,
      children: [profileControl, motionDiagramControl, runControl, ...(sensorPanel === null ? [] : [sensorPanel])],
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      top: SCREEN_VIEW_MARGIN,
    });
    this.addChild(controlColumn);

    const resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => {
        model.reset();
        this.reset();
      },
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });
    this.addChild(resetAllButton);

    const scoreCard = new ScoreCardNode(model);
    this.addChild(scoreCard);
    // The card is sized by its text, which changes with the score and the
    // language, so it is anchored by its corner every time its bounds change.
    const layOutScoreCard = () => {
      if (scoreCard.bounds.isFinite()) {
        scoreCard.rightBottom = resetAllButton.leftBottom.minusXY(
          MOTION_MATCH_SCREEN_VIEW_SETTINGS.SCORE_CARD_RIGHT_OFFSET,
          0,
        );
      }
    };
    scoreCard.localBoundsProperty.link(layOutScoreCard);

    this.addChild(comboBoxListParent);

    // Traversal order follows the task: choose a curve, start the run, move the
    // walker, connect hardware if there is any, reset last.
    this.addChild(
      new Node({
        pdomOrder: [
          profileControl.comboBox,
          profileControl.graphModeToggle,
          motionDiagramCheckbox,
          velocityVectorsCheckbox,
          graphPointsCheckbox,
          runControl.playPauseButton,
          runControl.tryAgainButton,
          ...(providedOptions.writablePositionProperty ? [playAreaNode.walkerNode] : []),
          ...(sensorPanel?.connectButton ? [sensorPanel.connectButton] : []),
          ...(sensorPanel?.connectUsbButton ? [sensorPanel.connectUsbButton] : []),
          ...(sensorPanel ? [sensorPanel.disconnectButton] : []),
          resetAllButton,
        ],
      }),
    );

    // The chart and the panels own their model listeners and tear them down
    // themselves; only this view's own links are undone here.
    this.disposeMotionMatchScreenView = () => {
      scoreCard.localBoundsProperty.unlink(layOutScoreCard);
      showMotionDiagramProperty.dispose();
      showGraphPointsProperty.dispose();
      showVelocityVectorsProperty.dispose();
      if (providedOptions.writablePositionProperty) {
        model.profileProperty.unlink(syncWalkerToTarget);
      }
    };
  }

  private static createLegendEntry(labelProperty: TReadOnlyProperty<string>, stroke: TColor, lineDash: number[]): Node {
    return new HBox({
      spacing: MOTION_MATCH_SCREEN_VIEW_SETTINGS.CREATE_LEGEND_ENTRY_SPACING,
      children: [
        new Line(0, 0, MOTION_MATCH_SCREEN_VIEW_SETTINGS.CREATE_LEGEND_ENTRY_END_X, 0, {
          stroke: stroke,
          lineWidth: MOTION_MATCH_SCREEN_VIEW_SETTINGS.CREATE_LEGEND_ENTRY_LINE_WIDTH,
          lineDash: lineDash,
        }),
        new Text(labelProperty, {
          font: LEGEND_FONT,
          fill: MotionMatchColors.textColorProperty,
          maxWidth: MOTION_MATCH_SCREEN_VIEW_SETTINGS.CREATE_LEGEND_ENTRY_MAX_WIDTH,
        }),
      ],
    });
  }

  /** Redraws the target when a preference changes its shape or its band. */
  public refreshTarget(): void {
    this.chartNode.updateTarget();
  }

  public reset(): void {
    this.chartNode.updateTarget();
    this.playAreaNode.reset();
    this.showMotionDiagramProperty.reset();
    this.showGraphPointsProperty.reset();
    this.showVelocityVectorsProperty.reset();
    if (this.writablePositionProperty) {
      this.writablePositionProperty.value = this.model.profileProperty.value.position(0);
    }
  }

  public override dispose(): void {
    this.disposeMotionMatchScreenView();
    super.dispose();
  }
}
