import { MATCH_CHART_NODE_SETTINGS } from "../../MotionMatchConstants.js";
/**
 * MatchChartNode.ts
 *
 * The graph: a fixed -3–10 s window showing an unscored preparation preview,
 * the target curve, the tolerance band, and the student's recorded trace.
 *
 * ── Why the band is drawn ─────────────────────────────────────────────────────
 * The score is the fraction of samples inside this band, so the band is not
 * decoration — it is the scoring rule made visible. A student who scores 62 can
 * point at the stretch of their trace that left the shaded region. Widening the
 * tolerance in Preferences visibly widens the band, rather than quietly
 * inflating the number.
 *
 * The time axis never scrolls: the whole target is on screen before the run
 * starts, because the student has to know where they are going before they set
 * off.
 */

import { Multilink, type TReadOnlyProperty } from "scenerystack/axon";
import {
  AxisLine,
  ChartRectangle,
  ChartTransform,
  GridLineSet,
  LinePlot,
  TickLabelSet,
  TickMarkSet,
} from "scenerystack/bamboo";
import { Range, roundSymmetric, toFixed, Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { Orientation } from "scenerystack/phet-core";
import { Circle, Node, Path, Text } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";
import MotionMatchColors from "../../MotionMatchColors.js";
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  COUNTDOWN_S,
  DOT_PERIOD_S,
  POSITION_RANGE_M,
  POSITION_TICK_SPACING_M,
  RUN_DURATION_S,
  TIME_TICK_SPACING_S,
  VELOCITY_RANGE_MPS,
  VELOCITY_TICK_SPACING_MPS,
} from "../../MotionMatchConstants.js";
import { GraphMode } from "../model/GraphMode.js";
import type { MotionMatchModel } from "../model/MotionMatchModel.js";
import { samplesAtInterval, splitAtGaps } from "../model/motionMath.js";
import { MAXIMUM_SAMPLE_SPACING_S } from "../model/Trace.js";

/** Pixel insets reserved for the tick labels around the plot rectangle. */
const LEFT_INSET: number = MATCH_CHART_NODE_SETTINGS.LEFT_INSET;
const BOTTOM_INSET: number = MATCH_CHART_NODE_SETTINGS.BOTTOM_INSET;
const TOP_INSET: number = MATCH_CHART_NODE_SETTINGS.TOP_INSET;
const RIGHT_INSET: number = MATCH_CHART_NODE_SETTINGS.RIGHT_INSET;

const TICK_LABEL_FONT = new PhetFont(MATCH_CHART_NODE_SETTINGS.TICK_LABEL_FONT_SIZE);
const AXIS_LABEL_FONT = new PhetFont(MATCH_CHART_NODE_SETTINGS.AXIS_LABEL_FONT_SIZE);

/**
 * Points used to draw the target curve and the band. 200 over a 10 s window is
 * one point every 50 ms — the same rate the trace is sampled at, so the target
 * and a perfect trace are drawn with identical fidelity.
 */
const CURVE_SAMPLE_COUNT: number = MATCH_CHART_NODE_SETTINGS.CURVE_SAMPLE_COUNT;

/**
 * Whole numbers without a decimal point, fractions with `decimalPlaces` of them.
 * @internal Exported for unit tests; not part of the application API.
 */
export function formatTick(value: number, decimalPlaces: number): string {
  return Number.isInteger(value) ? String(value) : toFixed(value, decimalPlaces);
}

export class MatchChartNode extends Node {
  private readonly model: MotionMatchModel;
  private readonly chartTransform: ChartTransform;
  private readonly targetPlot: LinePlot;
  private readonly tracePlot: LinePlot;
  private readonly bandPath: Path;
  private readonly yTickMarks: TickMarkSet;
  private readonly yTickLabels: TickLabelSet;
  private readonly yGridLines: GridLineSet;
  /** Decimal places on a fractional y tick label; the velocity ticks need more. */
  private yTickDecimalPlaces: number = MATCH_CHART_NODE_SETTINGS.TICK_DECIMAL_PLACES;
  private readonly disposeMatchChartNode: () => void;

  public constructor(model: MotionMatchModel, showGraphPointsProperty: TReadOnlyProperty<boolean>) {
    super();
    this.model = model;

    const axes = StringManager.getInstance().getAxesStrings();

    const plotWidth = CHART_WIDTH - LEFT_INSET - RIGHT_INSET;
    const plotHeight = CHART_HEIGHT - TOP_INSET - BOTTOM_INSET;

    this.chartTransform = new ChartTransform({
      viewWidth: plotWidth,
      viewHeight: plotHeight,
      modelXRange: new Range(-COUNTDOWN_S, RUN_DURATION_S),
      modelYRange: POSITION_RANGE_M,
      // Bamboo's default puts +y downward in view space; a graph of position
      // needs larger values higher up.
      modelYRangeInverted: false,
    });

    const chartRectangle = new ChartRectangle(this.chartTransform, {
      fill: MotionMatchColors.chartBackgroundColorProperty,
      stroke: MotionMatchColors.chartBorderColorProperty,
      lineWidth: 1,
    });

    // Orientation.VERTICAL spaces marks along y, producing horizontal lines.
    this.yGridLines = new GridLineSet(this.chartTransform, Orientation.VERTICAL, POSITION_TICK_SPACING_M, {
      stroke: MotionMatchColors.chartGridColorProperty,
      lineWidth: MATCH_CHART_NODE_SETTINGS.Y_GRID_LINES_LINE_WIDTH,
    });
    const xGridLines = new GridLineSet(this.chartTransform, Orientation.HORIZONTAL, TIME_TICK_SPACING_S, {
      stroke: MotionMatchColors.chartGridColorProperty,
      lineWidth: MATCH_CHART_NODE_SETTINGS.X_GRID_LINES_LINE_WIDTH,
    });

    this.yTickMarks = new TickMarkSet(this.chartTransform, Orientation.VERTICAL, POSITION_TICK_SPACING_M, {
      edge: "min",
      stroke: MotionMatchColors.chartBorderColorProperty,
    });
    this.yTickLabels = new TickLabelSet(this.chartTransform, Orientation.VERTICAL, POSITION_TICK_SPACING_M, {
      edge: "min",
      createLabel: (value: number) =>
        new Text(formatTick(value, this.yTickDecimalPlaces), {
          font: TICK_LABEL_FONT,
          fill: MotionMatchColors.textColorProperty,
        }),
    });
    const xTickMarks = new TickMarkSet(this.chartTransform, Orientation.HORIZONTAL, TIME_TICK_SPACING_S, {
      edge: "min",
      stroke: MotionMatchColors.chartBorderColorProperty,
    });
    const xTickLabels = new TickLabelSet(this.chartTransform, Orientation.HORIZONTAL, TIME_TICK_SPACING_S, {
      edge: "min",
      createLabel: (value: number) =>
        new Text(formatTick(value, MATCH_CHART_NODE_SETTINGS.TICK_DECIMAL_PLACES), {
          font: TICK_LABEL_FONT,
          fill: MotionMatchColors.textColorProperty,
        }),
    });

    // Only meaningful in velocity mode, where v = 0 sits inside the range and
    // separates "moving away" from "coming back". In position mode the line
    // would land on the bottom edge and say nothing, so it is hidden there.
    const zeroAxis = new AxisLine(this.chartTransform, Orientation.HORIZONTAL, {
      stroke: MotionMatchColors.chartBorderColorProperty,
      lineWidth: 1,
      visible: false,
    });

    this.bandPath = new Path(null, { fill: MotionMatchColors.toleranceBandColorProperty });

    this.targetPlot = new LinePlot(this.chartTransform, [], {
      stroke: MotionMatchColors.targetCurveColorProperty,
      lineWidth: MATCH_CHART_NODE_SETTINGS.TARGET_PLOT_LINE_WIDTH,
      // Dashed as well as coloured, so the target stays distinguishable from
      // the student's trace without relying on colour.
      lineDash: [MATCH_CHART_NODE_SETTINGS.CONSTRUCTOR_LINE_DASH_DASH, 5],
    });

    this.tracePlot = new LinePlot(this.chartTransform, [], {
      stroke: MotionMatchColors.traceColorProperty,
      lineWidth: MATCH_CHART_NODE_SETTINGS.TRACE_PLOT_LINE_WIDTH,
    });

    const graphPoints = new Node({ visibleProperty: showGraphPointsProperty });

    const plotContainer = new Node({
      x: LEFT_INSET,
      y: TOP_INSET,
      children: [
        chartRectangle,
        xGridLines,
        this.yGridLines,
        zeroAxis,
        // Clipped so a trace that runs off the axis stops at the border instead
        // of drawing outside the chart and stretching the surrounding layout.
        new Node({
          clipArea: Shape.bounds(chartRectangle.bounds),
          children: [this.bandPath, this.targetPlot, this.tracePlot, graphPoints],
        }),
        this.yTickMarks,
        this.yTickLabels,
        xTickMarks,
        xTickLabels,
      ],
    });

    const xAxisLabel = new Text(axes.timeStringProperty, {
      font: AXIS_LABEL_FONT,
      fill: MotionMatchColors.textColorProperty,
    });
    const yAxisLabel = new Text(axes.positionStringProperty, {
      font: AXIS_LABEL_FONT,
      fill: MotionMatchColors.textColorProperty,
      rotation: -Math.PI / 2,
    });

    this.children = [plotContainer, xAxisLabel, yAxisLabel];

    // Axis labels follow their own text, which changes with locale and (for y)
    // with the graph mode, so reposition whenever their bounds change.
    const layOutLabels = () => {
      xAxisLabel.centerX = LEFT_INSET + plotWidth / 2;
      xAxisLabel.top = TOP_INSET + plotHeight + MATCH_CHART_NODE_SETTINGS.LAY_OUT_LABELS_TOP_OFFSET;
      yAxisLabel.centerY = TOP_INSET + plotHeight / 2;
      yAxisLabel.right = LEFT_INSET - MATCH_CHART_NODE_SETTINGS.LAY_OUT_LABELS_RIGHT_OFFSET;
    };
    xAxisLabel.boundsProperty.link(layOutLabels);
    yAxisLabel.boundsProperty.link(layOutLabels);

    let refreshGraphPoints: () => void = () => {
      // Installed below after the chart-mode listeners are configured.
    };

    // The y axis, the target and the band all follow the mode, and the target
    // also follows the profile. One multilink keeps them from drifting apart.
    const modeMultilink = Multilink.multilink([model.graphModeProperty, model.profileProperty], (mode) => {
      const isVelocity = mode === GraphMode.VELOCITY;
      this.chartTransform.setModelYRange(isVelocity ? VELOCITY_RANGE_MPS : POSITION_RANGE_M);

      const spacing = isVelocity ? VELOCITY_TICK_SPACING_MPS : POSITION_TICK_SPACING_M;
      this.yGridLines.setSpacing(spacing);
      this.yTickMarks.setSpacing(spacing);
      this.yTickLabels.setSpacing(spacing);
      // Labels are cached by value, so ones made for the other mode have to go.
      this.yTickDecimalPlaces = isVelocity
        ? MATCH_CHART_NODE_SETTINGS.VELOCITY_TICK_DECIMAL_PLACES
        : MATCH_CHART_NODE_SETTINGS.TICK_DECIMAL_PLACES;
      this.yTickLabels.invalidateTickLabelSet();

      zeroAxis.visible = isVelocity;
      yAxisLabel.stringProperty = isVelocity ? axes.velocityStringProperty : axes.positionStringProperty;

      this.updateTarget();
      this.updateTrace();
      refreshGraphPoints();
    });

    const traceListener = () => {
      this.updateTrace();
      refreshGraphPoints();
    };
    model.traceChangedProperty.link(traceListener);

    refreshGraphPoints = () => {
      for (const child of [...graphPoints.children]) {
        child.dispose();
      }
      graphPoints.removeAllChildren();
      // The same instants, in the same colors, as the motion diagram's dots.
      for (const sample of samplesAtInterval(model.getTraceSamples(), DOT_PERIOD_S)) {
        const index = roundSymmetric(sample.time / DOT_PERIOD_S);
        const point = this.chartTransform.modelToViewPosition(new Vector2(sample.time, sample.value));
        const color =
          MotionMatchColors.graphPointColorProperties[index % MotionMatchColors.graphPointColorProperties.length] ??
          MotionMatchColors.traceColorProperty;
        graphPoints.addChild(
          new Circle(MATCH_CHART_NODE_SETTINGS.CONSTRUCTOR_RADIUS, {
            center: point,
            fill: color,
            stroke: MotionMatchColors.chartBackgroundColorProperty,
          }),
        );
      }
    };
    model.graphModeProperty.link(refreshGraphPoints);

    // Widening the tolerance in Preferences has to widen the band on screen, or
    // the drawn rule and the scoring rule would disagree.
    const toleranceListener = () => this.updateTarget();
    model.positionToleranceProperty?.link(toleranceListener);

    this.disposeMatchChartNode = () => {
      modeMultilink.dispose();
      model.traceChangedProperty.unlink(traceListener);
      model.positionToleranceProperty?.unlink(toleranceListener);
      model.graphModeProperty.unlink(refreshGraphPoints);
      xAxisLabel.boundsProperty.unlink(layOutLabels);
      yAxisLabel.boundsProperty.unlink(layOutLabels);
      for (const pointNode of [...graphPoints.children]) {
        pointNode.dispose();
      }
      graphPoints.dispose();
      chartRectangle.dispose();
      xGridLines.dispose();
      this.yGridLines.dispose();
      zeroAxis.dispose();
      this.bandPath.dispose();
      this.targetPlot.dispose();
      this.tracePlot.dispose();
      this.yTickMarks.dispose();
      this.yTickLabels.dispose();
      xTickMarks.dispose();
      xTickLabels.dispose();
      plotContainer.dispose();
      xAxisLabel.dispose();
      yAxisLabel.dispose();
      this.chartTransform.dispose();
    };
  }

  /** Rebuilds the dashed target curve and the shaded tolerance band. */
  public updateTarget(): void {
    const target = this.model.getTargetFunction();
    const tolerance = this.model.getTolerance();

    const points: Vector2[] = [];
    const upper: Vector2[] = [];
    const lower: Vector2[] = [];

    for (let i = 0; i <= CURVE_SAMPLE_COUNT; i++) {
      const time = (RUN_DURATION_S * i) / CURVE_SAMPLE_COUNT;
      const value = target(time);
      points.push(new Vector2(time, value));
      upper.push(this.chartTransform.modelToViewPosition(new Vector2(time, value + tolerance)));
      lower.push(this.chartTransform.modelToViewPosition(new Vector2(time, value - tolerance)));
    }

    this.targetPlot.setDataSet(points);

    // The band is one closed ribbon: forward along the upper edge, back along
    // the lower one.
    const shape = new Shape();
    const first = upper[0];
    if (first !== undefined) {
      shape.moveToPoint(first);
      for (let i = 1; i < upper.length; i++) {
        const point = upper[i];
        if (point !== undefined) {
          shape.lineToPoint(point);
        }
      }
      for (let i = lower.length - 1; i >= 0; i--) {
        const point = lower[i];
        if (point !== undefined) {
          shape.lineToPoint(point);
        }
      }
      shape.close();
    }
    this.bandPath.shape = shape;
  }

  /** Redraws the student's trace from the model's current samples, broken where samples are missing. */
  public updateTrace(): void {
    const segments = splitAtGaps(this.model.getDisplayTraceSamples(), MAXIMUM_SAMPLE_SPACING_S);
    this.tracePlot.setDataSet(
      // A null lifts the pen.
      segments.flatMap((segment) => [...segment.map((sample) => new Vector2(sample.time, sample.value)), null]),
    );
  }

  public override dispose(): void {
    this.disposeMatchChartNode();
    super.dispose();
  }
}
